import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { VocalMicRecorder, type LiveMicTelemetry } from './audio/micRecorder'
import { INITIAL_MIXER_STATE, StudioAudioEngine } from './audio/studioEngine'
import { AudioInputPanel } from './components/AudioInputPanel'
import { HarmonyControls } from './components/HarmonyControls'
import { HeaderBar } from './components/HeaderBar'
import { MultitrackMixer } from './components/MultitrackMixer'
import { PianoRoll } from './components/PianoRoll'
import { TuningCoachPanel } from './components/TuningCoachPanel'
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
  isMidiInScale,
  snapMidiToScale,
} from './music/theory'
import { analyzeVocalTuning } from './music/tuningAnalyzer'
import type {
  AnalysisProgress,
  DetectedNote,
  DetectionSettings,
  HarmonyIntervalType,
  InterfaceMode,
  KeySignature,
  LoopRange,
  MixerState,
  NotationSystem,
  NoteTuningDiagnostic,
  PianoEngineStatus,
  PitchFrame,
  PlaybackSpeed,
  TonicSelectionMode,
  TuningTipActionType,
} from './types/studio'

const INTERFACE_MODE_STORAGE_KEY = 'armonia_studio_interface_mode'

function readInitialInterfaceMode(): InterfaceMode {
  try {
    return window.localStorage.getItem(INTERFACE_MODE_STORAGE_KEY) === 'pro'
      ? 'pro'
      : 'simple'
  } catch {
    return 'simple'
  }
}

export function App() {
  const engineRef = useRef<StudioAudioEngine | null>(null)
  const recorderRef = useRef<VocalMicRecorder | null>(null)

  const [interfaceMode, setInterfaceMode] = useState<InterfaceMode>(
    readInitialInterfaceMode,
  )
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

  // Notas base editables por el usuario en Modo Pro + pila Undo
  const [customLeadNotes, setCustomLeadNotes] = useState<DetectedNote[] | null>(
    null,
  )
  const [baseUndoStack, setBaseUndoStack] = useState<DetectedNote[][]>([])
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null)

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

  const handleInterfaceModeChange = useCallback((mode: InterfaceMode) => {
    setInterfaceMode(mode)
    try {
      window.localStorage.setItem(INTERFACE_MODE_STORAGE_KEY, mode)
    } catch {
      // ignore storage errors
    }
  }, [])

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

  // Segmentación vocal reactiva desde los frames YIN
  const detectedLeadNotes = useMemo(
    () => segmentPitchFramesToNotes(pitchFrames, detectionSettings),
    [pitchFrames, detectionSettings],
  )

  // Si el usuario editó o escribió notas base en el Piano Roll, usar su lista; si no, usar las detectadas
  const leadNotes = customLeadNotes ?? detectedLeadNotes

  // Estimación automática reactiva de la tónica
  const estimatedKey = useMemo(
    () => (leadNotes.length > 0 ? estimateKeyKrumhanslSchmuckler(leadNotes) : null),
    [leadNotes],
  )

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

  // Diagnóstico vocal nota por nota frente a la escala activa
  const tuningReport = useMemo(
    () =>
      analyzeVocalTuning(
        leadNotes,
        pitchFrames,
        activeKey,
        estimatedKey,
        notation,
      ),
    [leadNotes, pitchFrames, activeKey, estimatedKey, notation],
  )

  // Duración total reproducible (cubre tanto la grabación vocal como notas escritas más allá o sin grabación)
  const maxNoteEndSec = useMemo(
    () =>
      leadNotes.reduce(
        (maxVal, n) => Math.max(maxVal, n.startTime + n.duration),
        0,
      ),
    [leadNotes],
  )

  const playableDurationSec = useMemo(
    () =>
      Math.max(
        audioDurationSec,
        maxNoteEndSec > 0 ? Number((maxNoteEndSec + 0.15).toFixed(3)) : 0,
      ),
    [audioDurationSec, maxNoteEndSec],
  )

  const hasPlayableContent = playableDurationSec > 0

  // Mantener transporte sincronizado cada vez que cambian las notas o la armonía
  useEffect(() => {
    engineRef.current?.setNotes(leadNotes, harmonyNotes)
  }, [leadNotes, harmonyNotes])

  const pushUndoSnapshot = useCallback((snapshot: DetectedNote[]) => {
    const copy = snapshot.map((n) => ({ ...n }))
    setBaseUndoStack((prev) => [...prev.slice(-29), copy])
  }, [])

  const handleBeginBaseNoteGesture = useCallback(() => {
    pushUndoSnapshot(leadNotes)
  }, [leadNotes, pushUndoSnapshot])

  const handleUpdateBaseNote = useCallback(
    (
      noteId: string,
      patch: { midi?: number; startTime?: number; duration?: number },
      recordUndo = false,
    ) => {
      if (recordUndo) {
        pushUndoSnapshot(leadNotes)
      }
      setCustomLeadNotes((prev) => {
        const current = prev ?? detectedLeadNotes
        const updated = current.map((n) => {
          if (n.id !== noteId) return n
          const nextMidi =
            patch.midi !== undefined
              ? Math.max(24, Math.min(102, Math.round(patch.midi)))
              : n.midi
          const nextStart =
            patch.startTime !== undefined
              ? Math.max(0, Number(patch.startTime.toFixed(4)))
              : n.startTime
          const nextDur =
            patch.duration !== undefined
              ? Math.max(0.08, Number(patch.duration.toFixed(4)))
              : n.duration

          return {
            ...n,
            midi: nextMidi,
            startTime: nextStart,
            duration: nextDur,
            originalMidi:
              patch.midi !== undefined ? (n.originalMidi ?? n.midi) : n.originalMidi,
            midiFloatMean:
              n.source === 'manual' && patch.midi !== undefined
                ? nextMidi
                : n.midiFloatMean,
          }
        })
        updated.sort((a, b) => a.startTime - b.startTime)
        return updated
      })
    },
    [detectedLeadNotes, leadNotes, pushUndoSnapshot],
  )

  const handleAddBaseNote = useCallback(
    (input: { midi: number; startTime: number; duration: number }): string => {
      pushUndoSnapshot(leadNotes)
      const newId = `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
      const safeMidi = Math.max(24, Math.min(102, Math.round(input.midi)))
      const newNote: DetectedNote = {
        id: newId,
        midi: safeMidi,
        startTime: Math.max(0, Number(input.startTime.toFixed(4))),
        duration: Math.max(0.08, Number(input.duration.toFixed(4))),
        confidence: 0.92,
        midiFloatMean: safeMidi,
        source: 'manual',
      }

      setCustomLeadNotes((prev) => {
        const current = prev ?? detectedLeadNotes
        const next = [...current, newNote]
        next.sort((a, b) => a.startTime - b.startTime)
        return next
      })

      // Si está escribiendo notas sin audio vocal grabado, activar el Piano — Voz principal para que escuche su melodía + 2da voz
      if (audioDurationSec <= 0 && mixerState.leadPiano.muted) {
        const nextMixer: MixerState = {
          ...mixerState,
          leadPiano: { ...mixerState.leadPiano, muted: false },
        }
        setMixerState(nextMixer)
        engineRef.current?.setMixerState(nextMixer)
      }

      return newId
    },
    [
      audioDurationSec,
      detectedLeadNotes,
      leadNotes,
      mixerState,
      pushUndoSnapshot,
    ],
  )

  const handleDeleteBaseNote = useCallback(
    (noteId: string) => {
      pushUndoSnapshot(leadNotes)
      setCustomLeadNotes((prev) => {
        const current = prev ?? detectedLeadNotes
        return current.filter((n) => n.id !== noteId)
      })
      setManualOffsets((prev) => {
        if (!(noteId in prev)) return prev
        const copy = { ...prev }
        delete copy[noteId]
        return copy
      })
    },
    [detectedLeadNotes, leadNotes, pushUndoSnapshot],
  )

  const handleSnapSingleBaseNoteToScale = useCallback(
    (noteId: string) => {
      const target = leadNotes.find((n) => n.id === noteId)
      if (!target) return
      const snappedMidi = snapMidiToScale(
        target.midi,
        target.source === 'manual' ? target.midi : target.midiFloatMean,
        activeKey,
      )
      handleUpdateBaseNote(noteId, { midi: snappedMidi }, true)
      void engineRef.current?.auditionHarmonyMidi(snappedMidi, 0.35)
    },
    [activeKey, handleUpdateBaseNote, leadNotes],
  )

  const handleSnapAllOutOfScaleNotes = useCallback(() => {
    const hasAnyOut = leadNotes.some((n) => !isMidiInScale(n.midi, activeKey))
    if (!hasAnyOut) return

    pushUndoSnapshot(leadNotes)
    setCustomLeadNotes((prev) => {
      const current = prev ?? detectedLeadNotes
      return current.map((n) => {
        if (isMidiInScale(n.midi, activeKey)) return n
        const snapped = snapMidiToScale(
          n.midi,
          n.source === 'manual' ? n.midi : n.midiFloatMean,
          activeKey,
        )
        return {
          ...n,
          originalMidi: n.originalMidi ?? n.midi,
          midi: snapped,
          midiFloatMean: n.source === 'manual' ? snapped : n.midiFloatMean,
        }
      })
    })
  }, [activeKey, detectedLeadNotes, leadNotes, pushUndoSnapshot])

  const handleUndoBaseEdit = useCallback(() => {
    setBaseUndoStack((prev) => {
      if (prev.length === 0) return prev
      const previousSnapshot = prev[prev.length - 1]
      setCustomLeadNotes(previousSnapshot)
      return prev.slice(0, -1)
    })
  }, [])

  const handleResetBaseNotesToDetected = useCallback(() => {
    setCustomLeadNotes(null)
    setBaseUndoStack([])
    setSelectedNoteId(null)
  }, [])

  const handleDetectionSettingsChange = useCallback(
    (nextSettings: DetectionSettings) => {
      setDetectionSettings(nextSettings)
      setCustomLeadNotes(null)
      setBaseUndoStack([])
    },
    [],
  )

  const handleStartBlankCanvas = useCallback(() => {
    const engine = engineRef.current
    engine?.clearVocalBuffer()
    setIsPlaying(false)
    setErrorMessage(null)
    setAnalysisProgress(null)
    setPitchFrames([])
    setAudioDurationSec(0)
    setSourceLabel('Composición en Piano')
    setCustomLeadNotes([])
    setBaseUndoStack([])
    setManualOffsets({})
    setSelectedNoteId(null)

    const composeMixer: MixerState = {
      leadVocal: { ...INITIAL_MIXER_STATE.leadVocal, muted: false },
      harmonyPiano: { ...INITIAL_MIXER_STATE.harmonyPiano, muted: false },
      leadPiano: { ...INITIAL_MIXER_STATE.leadPiano, muted: false, volumeDb: -2 },
    }
    setMixerState(composeMixer)
    engine?.setMixerState(composeMixer)
  }, [])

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
        message: 'Escuchando tu voz…',
      })

      const frames = await analyzeAudioBufferPitch(buffer, (pct) => {
        setAnalysisProgress({
          stage: 'detecting',
          percent: Math.max(10, Math.min(88, Math.round(8 + pct * 0.8))),
          message: 'Reconociendo las notas que cantaste…',
        })
      })

      setAnalysisProgress({
        stage: 'segmenting',
        percent: 94,
        message: 'Buscando el tono de tu canción…',
      })

      const segmented = segmentPitchFramesToNotes(frames, detectionSettings)

      setCustomLeadNotes(null)
      setBaseUndoStack([])
      setSelectedNoteId(null)
      setManualOffsets({})
      setPitchFrames(frames)
      setSourceLabel(label)
      setAudioDurationSec(buffer.duration)

      // Si venía del modo composición sin voz, volver a dejar leadPiano muteado por defecto para que escuche su voz real + 2da voz
      setMixerState(INITIAL_MIXER_STATE)
      engine.setMixerState(INITIAL_MIXER_STATE)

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
        message: '¡Listo! Tu segunda voz está preparada',
      })

      if (segmented.length === 0) {
        setErrorMessage(
          'No logramos escuchar notas claras. Intenta cantar un poco más fuerte, más cerca del micrófono y en un lugar sin ruido.',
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
          : 'No pudimos usar tu micrófono. Cuando el navegador lo pregunte, toca "Permitir".',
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
      message: 'Preparando tu grabación…',
    })

    try {
      const buffer = await recorder.stop(engine.getRawAudioContext())
      await processDecodedAudioBuffer(buffer, 'Grabación de micrófono')
    } catch (err) {
      setAnalysisProgress(null)
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Algo salió mal con la grabación. Intenta grabar otra vez.',
      )
    }
  }

  const handleUploadFile = async (file: File) => {
    const engine = engineRef.current
    if (!engine) return

    const validExt = /\.(wav|mp3|m4a|aac|ogg|flac|webm)$/i.test(file.name)
    if (!file.type.startsWith('audio/') && !validExt) {
      setErrorMessage(
        'Ese archivo no es un audio que podamos abrir. Prueba con una canción en formato MP3, WAV o M4A.',
      )
      return
    }

    engine.stop()
    setIsPlaying(false)
    setErrorMessage(null)
    setAnalysisProgress({
      stage: 'decoding',
      percent: 5,
      message: 'Abriendo tu audio…',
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
        'No pudimos abrir este audio. Prueba con otro archivo MP3, WAV o M4A.',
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
        message: 'Preparando el ejemplo…',
      })
      const demoBuffer = createDemoVocalAudioBuffer(engine.getRawAudioContext())
      await processDecodedAudioBuffer(demoBuffer, 'Canción de ejemplo')
    } catch (err) {
      setAnalysisProgress(null)
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'No pudimos preparar el ejemplo. Intenta otra vez.',
      )
    }
  }

  const handleTogglePlay = useCallback(async () => {
    const engine = engineRef.current
    if (!engine || !hasPlayableContent) return

    if (engine.isPlaying()) {
      engine.pause()
      setIsPlaying(false)
    } else {
      await engine.play()
      setIsPlaying(true)
    }
  }, [hasPlayableContent])

  const handleStop = useCallback(() => {
    engineRef.current?.stop()
    setIsPlaying(false)
    setSeekTick((t) => t + 1)
  }, [])

  const handleSeek = useCallback((songSeconds: number) => {
    engineRef.current?.seekToSongTime(songSeconds)
    setSeekTick((t) => t + 1)
  }, [])

  const handlePlaybackSpeedChange = useCallback((speed: PlaybackSpeed) => {
    setPlaybackSpeed(speed)
    engineRef.current?.setPlaybackSpeed(speed)
  }, [])

  const handleLoopRangeChange = (nextLoop: LoopRange) => {
    setLoopRange(nextLoop)
    engineRef.current?.setLoopRange(nextLoop)
  }

  const handleMixerChange = useCallback((nextMixer: MixerState) => {
    setMixerState(nextMixer)
    engineRef.current?.setMixerState(nextMixer)
  }, [])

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

  const handleInspectFlaggedNote = useCallback(
    (diag: NoteTuningDiagnostic) => {
      setSelectedNoteId(diag.noteId)
      handleSeek(diag.startTime)
      void engineRef.current?.auditionHarmonyMidi(diag.nearestScaleMidi, 0.5)
    },
    [handleSeek],
  )

  const handleExecuteTipAction = useCallback(
    (action: TuningTipActionType) => {
      if (action === 'switch_recommended_key' && tuningReport.recommendedKey) {
        handleManualKeySelect(tuningReport.recommendedKey)
      } else if (action === 'snap_all_to_scale') {
        handleSnapAllOutOfScaleNotes()
      } else if (action === 'enable_tuning_guide') {
        handlePlaybackSpeedChange(0.75)
        handleMixerChange({
          leadVocal: { ...mixerState.leadVocal, muted: false, solo: false },
          harmonyPiano: { ...mixerState.harmonyPiano, muted: true, solo: false },
          leadPiano: { ...mixerState.leadPiano, muted: false, solo: false },
        })
      } else if (action === 'audition_tonic') {
        handleAuditionTonic(activeKey)
      }
    },
    [
      activeKey,
      handleAuditionTonic,
      handleManualKeySelect,
      handleMixerChange,
      handlePlaybackSpeedChange,
      handleSnapAllOutOfScaleNotes,
      mixerState,
      tuningReport.recommendedKey,
    ],
  )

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

  // Barra espaciadora para Play / Pause rápido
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
      if (hasPlayableContent && !isRecording) {
        e.preventDefault()
        void handleTogglePlay()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [hasPlayableContent, isRecording, handleTogglePlay])

  const getPlayheadSec = useCallback(
    () => engineRef.current?.getCurrentSongTimeSec() ?? 0,
    [],
  )

  const manualEditCount = Object.keys(manualOffsets).length
  const isPro = interfaceMode === 'pro'

  const mixerNode = (
    <MultitrackMixer
      interfaceMode={interfaceMode}
      hasPlayableContent={hasPlayableContent}
      hasVocalBuffer={audioDurationSec > 0}
      hasHarmonyNotes={harmonyNotes.length > 0}
      isPlaying={isPlaying}
      durationSec={playableDurationSec}
      playbackSpeed={playbackSpeed}
      loopRange={loopRange}
      mixerState={mixerState}
      getPlayheadSec={getPlayheadSec}
      onTogglePlay={() => void handleTogglePlay()}
      onStop={handleStop}
      onSeek={handleSeek}
      onPlaybackSpeedChange={handlePlaybackSpeedChange}
      onLoopRangeChange={handleLoopRangeChange}
      onMixerChange={handleMixerChange}
      onExportMidi={handleExportMidi}
    />
  )

  const harmonyControlsNode = (
    <HarmonyControls
      interfaceMode={interfaceMode}
      activeKey={activeKey}
      tonicMode={tonicMode}
      estimatedKey={estimatedKey}
      notation={notation}
      harmonyInterval={harmonyInterval}
      detectionSettings={detectionSettings}
      detectedNotesCount={leadNotes.length}
      manualEditCount={manualEditCount}
      outOfScaleCount={tuningReport.outOfScaleCount}
      hasPitchFrames={pitchFrames.length > 0}
      onTonicModeChange={handleTonicModeChange}
      onManualKeySelect={handleManualKeySelect}
      onAuditionTonic={handleAuditionTonic}
      onHarmonyIntervalChange={setHarmonyInterval}
      onDetectionSettingsChange={handleDetectionSettingsChange}
      onResetManualEdits={() => setManualOffsets({})}
    />
  )

  const tuningCoachNode =
    leadNotes.length > 0 &&
    (isPro ||
      tuningReport.flaggedNotes.length > 0 ||
      tuningReport.scaleMismatchWarning) ? (
      <TuningCoachPanel
        interfaceMode={interfaceMode}
        report={tuningReport}
        activeKey={activeKey}
        notation={notation}
        selectedNoteId={selectedNoteId}
        onInspectFlaggedNote={handleInspectFlaggedNote}
        onSnapSingleNoteToScale={handleSnapSingleBaseNoteToScale}
        onExecuteTipAction={handleExecuteTipAction}
      />
    ) : null

  const pianoRollNode = (
    <PianoRoll
      interfaceMode={interfaceMode}
      leadNotes={leadNotes}
      harmonyNotes={harmonyNotes}
      pitchFrames={pitchFrames}
      noteDiagnostics={tuningReport.noteDiagnostics}
      durationSec={playableDurationSec}
      activeKey={activeKey}
      notation={notation}
      loopRange={loopRange}
      isPlaying={isPlaying}
      selectedNoteId={selectedNoteId}
      hasCustomBaseEdits={customLeadNotes !== null}
      canUndoBaseEdits={baseUndoStack.length > 0}
      hasDetectedAudioNotes={detectedLeadNotes.length > 0}
      getPlayheadSec={getPlayheadSec}
      onSelectNoteId={setSelectedNoteId}
      onSeek={handleSeek}
      onBeginBaseNoteGesture={handleBeginBaseNoteGesture}
      onUpdateBaseNote={handleUpdateBaseNote}
      onAddBaseNote={handleAddBaseNote}
      onDeleteBaseNote={handleDeleteBaseNote}
      onSnapSingleBaseNoteToScale={handleSnapSingleBaseNoteToScale}
      onSnapAllOutOfScaleNotes={handleSnapAllOutOfScaleNotes}
      onUndoBaseEdit={handleUndoBaseEdit}
      onResetBaseNotesToDetected={handleResetBaseNotesToDetected}
      onAdjustHarmonySemitone={handleAdjustHarmonySemitone}
      onResetSingleHarmonyNote={handleResetSingleHarmonyNote}
      onAuditionMidi={handleAuditionMidi}
    />
  )

  return (
    <div className="min-h-screen flex flex-col bg-[#0f1117] text-slate-100">
      <HeaderBar
        interfaceMode={interfaceMode}
        onInterfaceModeChange={handleInterfaceModeChange}
        notation={notation}
        onNotationChange={setNotation}
        pianoStatus={pianoStatus}
      />

      <main
        className={`flex-1 ${
          isPro ? 'max-w-7xl' : 'max-w-5xl'
        } w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5 sm:space-y-6 transition-all`}
      >
        <AudioInputPanel
          interfaceMode={interfaceMode}
          hasAudio={hasPlayableContent}
          isRecording={isRecording}
          micTelemetry={micTelemetry}
          analysisProgress={analysisProgress}
          sourceLabel={sourceLabel}
          audioDurationSec={playableDurationSec}
          errorMessage={errorMessage}
          onStartRecording={() => void handleStartRecording()}
          onStopRecording={() => void handleStopRecording()}
          onUploadFile={(file) => void handleUploadFile(file)}
          onLoadDemoVocal={() => void handleLoadDemoVocal()}
          onStartBlankCanvas={handleStartBlankCanvas}
        />

        {isPro ? (
          /* En Modo Pro toda la estación de trabajo DAW está abierta para editar o escribir desde cero */
          <>
            {harmonyControlsNode}
            {tuningCoachNode}
            {pianoRollNode}
            {mixerNode}
          </>
        ) : hasPlayableContent ? (
          /* En Modo Fácil el flujo guiado muestra primero el reproductor tras grabar */
          <>
            {mixerNode}
            {tuningCoachNode}
            {harmonyControlsNode}
            {pianoRollNode}
          </>
        ) : null}
      </main>

      <footer className="border-t border-slate-800/70 py-4 px-4 sm:px-6 text-center text-xs text-slate-500">
        {isPro
          ? 'Armonía Studio PRO — Edición de notas vocales, composición en Piano Roll y diagnóstico de afinación diatónica'
          : 'Armonía Studio — Canta, escucha y aprende tu segunda voz'}
      </footer>
    </div>
  )
}

export default App
