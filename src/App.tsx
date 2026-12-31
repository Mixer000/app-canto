import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { VocalMicRecorder, type LiveMicTelemetry } from './audio/micRecorder'
import { INITIAL_MIXER_STATE, StudioAudioEngine } from './audio/studioEngine'
import { AudioInputPanel } from './components/AudioInputPanel'
import { HarmonyControls } from './components/HarmonyControls'
import { HeaderBar } from './components/HeaderBar'
import { MultitrackMixer } from './components/MultitrackMixer'
import { PianoRoll } from './components/PianoRoll'
import { createDemoVocalAudioBuffer } from './dsp/demoVocalGenerator'
import {
  DEFAULT_DETECTION_SETTINGS,
  segmentPitchFramesToNotes,
} from './dsp/noteSegmenter'
import { analyzeAudioBufferPitch } from './dsp/pitchAnalyzerClient'
import { estimateKeyKrumhanslSchmuckler } from './music/keyEstimator'
import { downloadHarmonyMidiFile } from './music/midiExport'
import {
  computeHarmonyNotes,
  HARMONY_INTERVAL_OPTIONS,
} from './music/theory'
import type {
  AnalysisProgress,
  DetectionSettings,
  HarmonyIntervalType,
  KeySignature,
  LoopRange,
  MixerState,
  NotationSystem,
  PianoEngineStatus,
  PitchFrame,
  PlaybackSpeed,
  TonicSelectionMode,
} from './types/studio'

export function App() {
  const engineRef = useRef<StudioAudioEngine | null>(null)
  const recorderRef = useRef<VocalMicRecorder | null>(null)

  const [pianoStatus, setPianoStatus] = useState<PianoEngineStatus>('loading')
  const [notation, setNotation] = useState<NotationSystem>('latin')

  // Estado de entrada vocal y análisis DSP
  const [isRecording, setIsRecording] = useState(false)
  const [micTelemetry, setMicTelemetry] = useState<LiveMicTelemetry | null>(null)
  const [analysisProgress, setAnalysisProgress] =
    useState<AnalysisProgress | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const [sourceLabel, setSourceLabel] = useState<string | null>(null)
  const [audioDurationSec, setAudioDurationSec] = useState(0)
  const [pitchFrames, setPitchFrames] = useState<PitchFrame[]>([])

  // Configuración de detección, modo de tónica (Automática vs Manual) y segunda voz
  const [detectionSettings, setDetectionSettings] = useState<DetectionSettings>(
    DEFAULT_DETECTION_SETTINGS,
  )
  const [tonicMode, setTonicMode] = useState<TonicSelectionMode>('auto')
  const [manualKey, setManualKey] = useState<KeySignature>({
    root: 0,
    mode: 'major',
  })
  const [harmonyInterval, setHarmonyInterval] =
    useState<HarmonyIntervalType>('third_up')
  const [manualOffsets, setManualOffsets] = useState<Record<string, number>>({})

  // Estado del transporte y mezclador multipista
  const [isPlaying, setIsPlaying] = useState(false)
  const [playbackSpeed, setPlaybackSpeed] = useState<PlaybackSpeed>(1.0)
  const [mixerState, setMixerState] = useState<MixerState>(INITIAL_MIXER_STATE)
  const [loopRange, setLoopRange] = useState<LoopRange>({
    enabled: false,
    start: 0,
    end: 4,
  })
  const [, setSeekTick] = useState(0)

  // Inicializar motor de audio + precarga de muestras de piano
  useEffect(() => {
    const engine = new StudioAudioEngine({
      onPianoStatusChange: (status) => setPianoStatus(status),
      onPlaybackEnded: () => setIsPlaying(false),
    })
    engine.preloadPiano()
    engineRef.current = engine
    recorderRef.current = new VocalMicRecorder()

    return () => {
      recorderRef.current?.cancel()
      engine.dispose()
      engineRef.current = null
    }
  }, [])

  // Segmentación vocal reactiva e instantánea (< 5 ms) al mover sliders de "Ajustes finos"
  const leadNotes = useMemo(
    () => segmentPitchFramesToNotes(pitchFrames, detectionSettings),
    [pitchFrames, detectionSettings],
  )

  // Estimación automática reactiva de la tónica de la canción cada vez que hay notas detectadas
  const estimatedKey = useMemo(
    () => (leadNotes.length > 0 ? estimateKeyKrumhanslSchmuckler(leadNotes) : null),
    [leadNotes],
  )

  // Si está en modo Automático, usar la tónica detectada sola; si está en Manual, respetar la ingresada por el usuario
  const activeKey: KeySignature = useMemo(() => {
    if (tonicMode === 'auto' && estimatedKey && leadNotes.length > 0) {
      return estimatedKey.key
    }
    return manualKey
  }, [tonicMode, estimatedKey, leadNotes.length, manualKey])

  // Cálculo reactivo de la segunda voz diatónica + ajustes manuales por nota
  const harmonyNotes = useMemo(
    () =>
      computeHarmonyNotes(leadNotes, activeKey, harmonyInterval, manualOffsets),
    [leadNotes, activeKey, harmonyInterval, manualOffsets],
  )

  // Mantener transporte sincronizado cada vez que cambian las notas o la armonía
  useEffect(() => {
    engineRef.current?.setNotes(leadNotes, harmonyNotes)
  }, [leadNotes, harmonyNotes])

  const processDecodedAudioBuffer = useCallback(
    async (buffer: AudioBuffer, label: string) => {
      const engine = engineRef.current
      if (!engine) return

      engine.stop()
      setIsPlaying(false)
      setErrorMessage(null)

      setAnalysisProgress({
        stage: 'detecting',
        percent: 8,
        message: 'Extrayendo la frecuencia fundamental de tu voz…',
      })

      const frames = await analyzeAudioBufferPitch(buffer, (pct) => {
        setAnalysisProgress({
          stage: 'detecting',
          percent: Math.max(10, Math.min(88, Math.round(8 + pct * 0.8))),
          message: 'Analizando contorno vocal y filtrando respiraciones…',
        })
      })

      setAnalysisProgress({
        stage: 'segmenting',
        percent: 94,
        message: 'Segmentando notas y detectando la tónica de la canción…',
      })

      const segmented = segmentPitchFramesToNotes(frames, detectionSettings)

      setManualOffsets({})
      setPitchFrames(frames)
      setSourceLabel(label)
      setAudioDurationSec(buffer.duration)

      // Si el usuario estaba en modo automático, sincronizar también manualKey como punto de partida si luego edita
      if (tonicMode === 'auto' && segmented.length > 0) {
        const autoResult = estimateKeyKrumhanslSchmuckler(segmented)
        setManualKey(autoResult.key)
      }

      const initialLoop: LoopRange = {
        enabled: false,
        start: 0,
        end: Number(
          Math.min(buffer.duration, Math.max(1, buffer.duration)).toFixed(2),
        ),
      }
      setLoopRange(initialLoop)

      engine.loadVocalBuffer(buffer)
      engine.setLoopRange(initialLoop)

      setAnalysisProgress({
        stage: 'ready',
        percent: 100,
        message: 'Análisis completado',
      })

      if (segmented.length === 0) {
        setErrorMessage(
          'No se detectaron notas claras en el audio. Prueba cantar más cerca del micrófono o subir la "Sensibilidad vocal" en Ajustes finos.',
        )
      }
    },
    [detectionSettings, tonicMode],
  )

  const handleTonicModeChange = useCallback(
    (nextMode: TonicSelectionMode) => {
      if (nextMode === 'manual') {
        setManualKey(activeKey)
      }
      setTonicMode(nextMode)
    },
    [activeKey],
  )

  const handleManualKeySelect = useCallback((nextKey: KeySignature) => {
    setTonicMode('manual')
    setManualKey(nextKey)
    void engineRef.current?.auditionTonicChord(nextKey.root, nextKey.mode)
  }, [])

  const handleAuditionTonic = useCallback((key: KeySignature) => {
    void engineRef.current?.auditionTonicChord(key.root, key.mode)
  }, [])

  const handleStartRecording = async () => {
    const engine = engineRef.current
    const recorder = recorderRef.current
    if (!engine || !recorder) return

    engine.stop()
    setIsPlaying(false)
    setErrorMessage(null)

    try {
      await engine.ensureAudioUnlocked()
      await recorder.start((telemetry) => {
        setMicTelemetry(telemetry)
      })
      setIsRecording(true)
    } catch (err) {
      setIsRecording(false)
      setMicTelemetry(null)
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'No se pudo acceder al micrófono. Revisa los permisos del navegador.',
      )
    }
  }

  const handleStopRecording = async () => {
    const engine = engineRef.current
    const recorder = recorderRef.current
    if (!engine || !recorder) return

    setIsRecording(false)
    setMicTelemetry(null)
    setAnalysisProgress({
      stage: 'decoding',
      percent: 5,
      message: 'Decodificando grabación del micrófono…',
    })

    try {
      const buffer = await recorder.stop(engine.getRawAudioContext())
      await processDecodedAudioBuffer(buffer, 'Grabación de micrófono')
    } catch (err) {
      setAnalysisProgress(null)
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Error al procesar la grabación del micrófono.',
      )
    }
  }

  const handleUploadFile = async (file: File) => {
    const engine = engineRef.current
    if (!engine) return

    const validExt = /\.(wav|mp3|m4a|aac|ogg|flac|webm)$/i.test(file.name)
    if (!file.type.startsWith('audio/') && !validExt) {
      setErrorMessage(
        'Formato no compatible. Por favor sube un archivo de audio WAV, MP3 o M4A.',
      )
      return
    }

    engine.stop()
    setIsPlaying(false)
    setErrorMessage(null)
    setAnalysisProgress({
      stage: 'decoding',
      percent: 5,
      message: `Decodificando "${file.name}"…`,
    })

    try {
      await engine.ensureAudioUnlocked()
      const arrayBuf = await file.arrayBuffer()
      const audioBuffer = await engine
        .getRawAudioContext()
        .decodeAudioData(arrayBuf)
      await processDecodedAudioBuffer(audioBuffer, file.name)
    } catch {
      setAnalysisProgress(null)
      setErrorMessage(
        'No fue posible decodificar este archivo de audio. Asegúrate de que sea un MP3, WAV o M4A válido.',
      )
    }
  }

  const handleLoadDemoVocal = async () => {
    const engine = engineRef.current
    if (!engine) return

    try {
      await engine.ensureAudioUnlocked()
      setAnalysisProgress({
        stage: 'decoding',
        percent: 5,
        message: 'Generando frase vocal a capella con formantes reales…',
      })
      const demoBuffer = createDemoVocalAudioBuffer(engine.getRawAudioContext())
      await processDecodedAudioBuffer(demoBuffer, 'Voz de ejemplo (a capella)')
    } catch (err) {
      setAnalysisProgress(null)
      setErrorMessage(
        err instanceof Error ? err.message : 'Error al generar la voz de prueba.',
      )
    }
  }

  const handleTogglePlay = useCallback(async () => {
    const engine = engineRef.current
    if (!engine || audioDurationSec <= 0) return

    if (engine.isPlaying()) {
      engine.pause()
      setIsPlaying(false)
    } else {
      await engine.play()
      setIsPlaying(true)
    }
  }, [audioDurationSec])

  const handleStop = useCallback(() => {
    engineRef.current?.stop()
    setIsPlaying(false)
    setSeekTick((t) => t + 1)
  }, [])

  const handleSeek = useCallback((songSeconds: number) => {
    engineRef.current?.seekToSongTime(songSeconds)
    setSeekTick((t) => t + 1)
  }, [])

  const handlePlaybackSpeedChange = (speed: PlaybackSpeed) => {
    setPlaybackSpeed(speed)
    engineRef.current?.setPlaybackSpeed(speed)
  }

  const handleLoopRangeChange = (nextLoop: LoopRange) => {
    setLoopRange(nextLoop)
    engineRef.current?.setLoopRange(nextLoop)
  }

  const handleMixerChange = (nextMixer: MixerState) => {
    setMixerState(nextMixer)
    engineRef.current?.setMixerState(nextMixer)
  }

  const handleAdjustHarmonySemitone = useCallback(
    (noteId: string, deltaSemitones: number) => {
      setManualOffsets((prev) => {
        const current = prev[noteId] ?? 0
        const nextVal = Math.max(-12, Math.min(12, current + deltaSemitones))
        const copy = { ...prev }
        if (nextVal === 0) {
          delete copy[noteId]
        } else {
          copy[noteId] = nextVal
        }

        // Audicionar en el piano la nueva altura resultante
        const baseNote = harmonyNotes.find((n) => n.sourceNoteId === noteId)
        if (baseNote) {
          const targetMidi = Math.max(
            24,
            Math.min(108, baseNote.diatonicHarmonyMidi + nextVal),
          )
          void engineRef.current?.auditionHarmonyMidi(targetMidi, 0.32)
        }
        return copy
      })
    },
    [harmonyNotes],
  )

  const handleResetSingleHarmonyNote = useCallback(
    (noteId: string) => {
      setManualOffsets((prev) => {
        const copy = { ...prev }
        delete copy[noteId]
        return copy
      })
      const baseNote = harmonyNotes.find((n) => n.sourceNoteId === noteId)
      if (baseNote) {
        void engineRef.current?.auditionHarmonyMidi(
          baseNote.diatonicHarmonyMidi,
          0.32,
        )
      }
    },
    [harmonyNotes],
  )

  const handleAuditionMidi = useCallback((midi: number) => {
    void engineRef.current?.auditionHarmonyMidi(midi, 0.35)
  }, [])

  const handleExportMidi = () => {
    if (harmonyNotes.length === 0) return
    const intervalMeta = HARMONY_INTERVAL_OPTIONS.find(
      (o) => o.id === harmonyInterval,
    )
    downloadHarmonyMidiFile(
      harmonyNotes,
      activeKey,
      intervalMeta?.shortLabel ?? '2da',
    )
  }

  // Barra espaciadora para Play / Pause rápido como en un DAW real
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (
        tag === 'INPUT' ||
        tag === 'SELECT' ||
        tag === 'TEXTAREA' ||
        tag === 'BUTTON'
      ) {
        return
      }
      if (audioDurationSec > 0 && !isRecording) {
        e.preventDefault()
        void handleTogglePlay()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [audioDurationSec, isRecording, handleTogglePlay])

  const getPlayheadSec = useCallback(
    () => engineRef.current?.getCurrentSongTimeSec() ?? 0,
    [],
  )

  const manualEditCount = Object.keys(manualOffsets).length
  const outOfScaleCount = useMemo(
    () => harmonyNotes.filter((n) => n.wasOutOfScale).length,
    [harmonyNotes],
  )

  return (
    <div className="min-h-screen flex flex-col bg-[#0f1117] text-slate-100">
      <HeaderBar
        notation={notation}
        onNotationChange={setNotation}
        pianoStatus={pianoStatus}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        <AudioInputPanel
          isRecording={isRecording}
          micTelemetry={micTelemetry}
          analysisProgress={analysisProgress}
          sourceLabel={sourceLabel}
          audioDurationSec={audioDurationSec}
          errorMessage={errorMessage}
          onStartRecording={() => void handleStartRecording()}
          onStopRecording={() => void handleStopRecording()}
          onUploadFile={(file) => void handleUploadFile(file)}
          onLoadDemoVocal={() => void handleLoadDemoVocal()}
        />

        <HarmonyControls
          activeKey={activeKey}
          tonicMode={tonicMode}
          estimatedKey={estimatedKey}
          notation={notation}
          harmonyInterval={harmonyInterval}
          detectionSettings={detectionSettings}
          detectedNotesCount={leadNotes.length}
          manualEditCount={manualEditCount}
          outOfScaleCount={outOfScaleCount}
          hasPitchFrames={pitchFrames.length > 0}
          onTonicModeChange={handleTonicModeChange}
          onManualKeySelect={handleManualKeySelect}
          onAuditionTonic={handleAuditionTonic}
          onHarmonyIntervalChange={setHarmonyInterval}
          onDetectionSettingsChange={setDetectionSettings}
          onResetManualEdits={() => setManualOffsets({})}
        />

        <PianoRoll
          leadNotes={leadNotes}
          harmonyNotes={harmonyNotes}
          pitchFrames={pitchFrames}
          durationSec={audioDurationSec}
          activeKey={activeKey}
          notation={notation}
          loopRange={loopRange}
          isPlaying={isPlaying}
          getPlayheadSec={getPlayheadSec}
          onSeek={handleSeek}
          onAdjustHarmonySemitone={handleAdjustHarmonySemitone}
          onResetSingleHarmonyNote={handleResetSingleHarmonyNote}
          onAuditionMidi={handleAuditionMidi}
        />

        <MultitrackMixer
          hasAudio={audioDurationSec > 0}
          hasHarmonyNotes={harmonyNotes.length > 0}
          isPlaying={isPlaying}
          durationSec={audioDurationSec}
          playbackSpeed={playbackSpeed}
          loopRange={loopRange}
          mixerState={mixerState}
          getPlayheadSec={getPlayheadSec}
          onTogglePlay={() => void handleTogglePlay()}
          onStop={handleStop}
          onPlaybackSpeedChange={handlePlaybackSpeedChange}
          onLoopRangeChange={handleLoopRangeChange}
          onMixerChange={handleMixerChange}
          onExportMidi={handleExportMidi}
        />
      </main>

      <footer className="border-t border-slate-800/70 py-4 px-4 sm:px-6 text-center text-xs text-slate-500">
        Armonía Studio — Estudio interactivo de armonía vocal y segundas voces diatónicas
      </footer>
    </div>
  )
}

export default App
