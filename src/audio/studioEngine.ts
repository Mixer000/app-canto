import * as Tone from 'tone'
import { timeStretchAudioBuffer } from '../dsp/wsolaTimeStretch'
import { midiToToneNoteName } from '../music/theory'
import type {
  DetectedNote,
  HarmonyNote,
  LoopRange,
  MixerState,
  PianoEngineStatus,
  PlaybackSpeed,
  TrackId,
} from '../types/studio'

const SALAMANDER_BASE_URL = 'https://tonejs.github.io/audio/salamander/'

const SALAMANDER_SAMPLE_MAP: Record<string, string> = {
  A1: 'A1.mp3',
  C2: 'C2.mp3',
  'D#2': 'Ds2.mp3',
  'F#2': 'Fs2.mp3',
  A2: 'A2.mp3',
  C3: 'C3.mp3',
  'D#3': 'Ds3.mp3',
  'F#3': 'Fs3.mp3',
  A3: 'A3.mp3',
  C4: 'C4.mp3',
  'D#4': 'Ds4.mp3',
  'F#4': 'Fs4.mp3',
  A4: 'A4.mp3',
  C5: 'C5.mp3',
  'D#5': 'Ds5.mp3',
  'F#5': 'Fs5.mp3',
  A5: 'A5.mp3',
  C6: 'C6.mp3',
}

export const INITIAL_MIXER_STATE: MixerState = {
  leadVocal: { volumeDb: 0, muted: false, solo: false },
  harmonyPiano: { volumeDb: -1, muted: false, solo: false },
  leadPiano: { volumeDb: -3, muted: true, solo: false }, // Muteado por defecto según requerimiento
}

function dbToGain(db: number): number {
  if (db <= -48) return 0
  return Math.pow(10, db / 20)
}

function createFallbackPianoSynth(): Tone.PolySynth {
  const synth = new Tone.PolySynth(Tone.Synth, {
    oscillator: {
      type: 'triangle8',
    },
    envelope: {
      attack: 0.008,
      decay: 0.45,
      sustain: 0.22,
      release: 0.65,
    },
  })
  synth.maxPolyphony = 12
  return synth
}

/**
 * Motor de reproducción multipista sample-accurate basado en Tone.js.
 *
 * Garantiza 0 ms de desfase entre:
 * 1. Voz original (Tone.Player sincronizado al Transport con buffers WSOLA por velocidad)
 * 2. Piano — Segunda voz (Tone.Sampler Salamander Grand Piano + PolySynth fallback)
 * 3. Piano — Voz principal (independiente en volumen, Mute y Solo)
 */
export class StudioAudioEngine {
  private initialized = false
  private pianoStatus: PianoEngineStatus = 'loading'
  private onPianoStatusChange?: (status: PianoEngineStatus) => void
  private onPlaybackEnded?: () => void

  private vocalGain: Tone.Gain | null = null
  private harmonyGain: Tone.Gain | null = null
  private leadPianoGain: Tone.Gain | null = null

  private vocalPlayer: Tone.Player | null = null
  private harmonySampler: Tone.Sampler | null = null
  private leadSampler: Tone.Sampler | null = null
  private harmonyFallbackSynth: Tone.PolySynth | null = null
  private leadFallbackSynth: Tone.PolySynth | null = null

  private originalBuffer: AudioBuffer | null = null
  private stretchedBufferCache = new Map<PlaybackSpeed, AudioBuffer>()
  private notesMaxEndSec = 0

  private leadNotes: DetectedNote[] = []
  private harmonyNotes: HarmonyNote[] = []
  private mixerState: MixerState = structuredClone(INITIAL_MIXER_STATE)
  private playbackSpeed: PlaybackSpeed = 1.0
  private loopRange: LoopRange = { enabled: false, start: 0, end: 0 }

  private scheduledEventIds: number[] = []

  constructor(callbacks?: {
    onPianoStatusChange?: (status: PianoEngineStatus) => void;
    onPlaybackEnded?: () => void;
  }) {
    this.onPianoStatusChange = callbacks?.onPianoStatusChange
    this.onPlaybackEnded = callbacks?.onPlaybackEnded
  }

  /** Inicia la carga del piano Salamander en segundo plano para que esté listo al instante */
  preloadPiano(): void {
    if (this.initialized) return
    this.initialized = true

    this.vocalGain = new Tone.Gain(1).toDestination()
    this.harmonyGain = new Tone.Gain(dbToGain(-1)).toDestination()
    this.leadPianoGain = new Tone.Gain(0).toDestination()

    // Sintetizadores limpios listos desde el milisegundo 0 como respaldo inmediato
    this.harmonyFallbackSynth = createFallbackPianoSynth().connect(this.harmonyGain)
    this.leadFallbackSynth = createFallbackPianoSynth().connect(this.leadPianoGain)

    let harmonyLoaded = false
    let leadLoaded = false
    let settled = false

    const markFallback = () => {
      if (settled) return
      settled = true
      this.pianoStatus = 'fallback-synth'
      this.onPianoStatusChange?.('fallback-synth')
    }

    const checkBothLoaded = () => {
      if (settled) return
      if (harmonyLoaded && leadLoaded) {
        settled = true
        this.pianoStatus = 'salamander'
        this.onPianoStatusChange?.('salamander')
      }
    }

    const timeoutId = window.setTimeout(() => {
      if (!settled) {
        markFallback()
      }
    }, 9000)

    try {
      this.harmonySampler = new Tone.Sampler({
        urls: SALAMANDER_SAMPLE_MAP,
        baseUrl: SALAMANDER_BASE_URL,
        release: 0.85,
        onload: () => {
          harmonyLoaded = true
          checkBothLoaded()
          if (settled) window.clearTimeout(timeoutId)
        },
        onerror: () => {
          window.clearTimeout(timeoutId)
          markFallback()
        },
      }).connect(this.harmonyGain)

      this.leadSampler = new Tone.Sampler({
        urls: SALAMANDER_SAMPLE_MAP,
        baseUrl: SALAMANDER_BASE_URL,
        release: 0.85,
        onload: () => {
          leadLoaded = true
          checkBothLoaded()
          if (settled) window.clearTimeout(timeoutId)
        },
        onerror: () => {
          window.clearTimeout(timeoutId)
          markFallback()
        },
      }).connect(this.leadPianoGain)
    } catch {
      window.clearTimeout(timeoutId)
      markFallback()
    }

    this.applyMixerGains()
  }

  async ensureAudioUnlocked(): Promise<void> {
    this.preloadPiano()
    if (Tone.getContext().state !== 'running') {
      await Tone.start()
    }
  }

  getRawAudioContext(): BaseAudioContext {
    this.preloadPiano()
    return Tone.getContext().rawContext
  }

  getPianoStatus(): PianoEngineStatus {
    return this.pianoStatus
  }

  getDurationSec(): number {
    const bufDur = this.originalBuffer ? this.originalBuffer.duration : 0
    return Math.max(bufDur, this.notesMaxEndSec)
  }

  /**
   * Carga una nueva grabación o archivo vocal decodificado y prepara el reproductor sincronizado.
   */
  loadVocalBuffer(buffer: AudioBuffer): void {
    this.preloadPiano()
    this.stop()

    this.originalBuffer = buffer
    this.stretchedBufferCache.clear()
    this.stretchedBufferCache.set(1.0, buffer)

    this.rebuildVocalPlayerForCurrentSpeed()
    this.rescheduleAllEvents()
  }

  /**
   * Limpia la grabación vocal para trabajar en modo composición pura sobre el Piano Roll.
   */
  clearVocalBuffer(): void {
    this.stop()
    if (this.vocalPlayer) {
      try {
        this.vocalPlayer.unsync()
        this.vocalPlayer.dispose()
      } catch {
        // ignore
      }
      this.vocalPlayer = null
    }
    this.originalBuffer = null
    this.stretchedBufferCache.clear()
    this.rescheduleAllEvents()
  }

  setNotes(leadNotes: DetectedNote[], harmonyNotes: HarmonyNote[]): void {
    this.leadNotes = leadNotes
    this.harmonyNotes = harmonyNotes
    let maxEnd = 0
    for (const n of leadNotes) {
      if (n.startTime + n.duration > maxEnd) maxEnd = n.startTime + n.duration
    }
    for (const h of harmonyNotes) {
      if (h.startTime + h.duration > maxEnd) maxEnd = h.startTime + h.duration
    }
    this.notesMaxEndSec = maxEnd > 0 ? Number((maxEnd + 0.15).toFixed(3)) : 0
    this.releaseAllPianoVoices()
    this.rescheduleAllEvents()
  }

  setMixerState(nextMixer: MixerState): void {
    this.mixerState = structuredClone(nextMixer)
    this.applyMixerGains()
  }

  setLoopRange(loop: LoopRange): void {
    this.loopRange = { ...loop }
    this.applyTransportLoop()
  }

  setPlaybackSpeed(speed: PlaybackSpeed): void {
    if (this.playbackSpeed === speed) return

    const transport = Tone.getTransport()
    const wasPlaying = transport.state === 'started'
    const currentSongSec = this.getCurrentSongTimeSec()

    if (wasPlaying) {
      transport.pause()
      this.releaseAllPianoVoices()
    }

    this.playbackSpeed = speed
    this.rebuildVocalPlayerForCurrentSpeed()
    this.rescheduleAllEvents()
    this.applyTransportLoop()

    transport.seconds = Math.max(0, currentSongSec / this.playbackSpeed)

    if (wasPlaying) {
      transport.start()
    }
  }

  async play(): Promise<void> {
    const duration = this.getDurationSec()
    if (duration <= 0) return
    await this.ensureAudioUnlocked()

    const transport = Tone.getTransport()
    const currentSongSec = this.getCurrentSongTimeSec()

    // Si estaba al final de la pista, reiniciar desde 0 (o desde Loop A si el loop está activo)
    if (currentSongSec >= duration - 0.03) {
      const restartSongSec = this.loopRange.enabled ? this.loopRange.start : 0
      transport.seconds = restartSongSec / this.playbackSpeed
    } else if (
      this.loopRange.enabled &&
      (currentSongSec < this.loopRange.start || currentSongSec >= this.loopRange.end)
    ) {
      transport.seconds = this.loopRange.start / this.playbackSpeed
    }

    transport.start()
  }

  pause(): void {
    const transport = Tone.getTransport()
    if (transport.state === 'started') {
      transport.pause()
    }
    this.releaseAllPianoVoices()
  }

  stop(): void {
    const transport = Tone.getTransport()
    transport.stop()
    transport.seconds = this.loopRange.enabled
      ? this.loopRange.start / this.playbackSpeed
      : 0
    this.releaseAllPianoVoices()
  }

  seekToSongTime(songSeconds: number): void {
    const duration = this.getDurationSec()
    const clamped = Math.max(0, Math.min(duration, songSeconds))
    const transport = Tone.getTransport()
    this.releaseAllPianoVoices()
    transport.seconds = clamped / this.playbackSpeed
  }

  isPlaying(): boolean {
    return Tone.getTransport().state === 'started'
  }

  /**
   * Devuelve la posición exacta actual en segundos de la canción original (1.0x),
   * derivada directamente del reloj del AudioContext de Tone.Transport.
   */
  getCurrentSongTimeSec(): number {
    const duration = this.getDurationSec()
    if (duration <= 0) return 0
    const songTime = Tone.getTransport().seconds * this.playbackSpeed
    return Math.max(0, Math.min(duration, songTime))
  }

  private triggerAuditionNote(
    noteName: string,
    durationSec: number,
    startTime: number,
    velocity: number,
  ): void {
    const anySolo = (Object.keys(this.mixerState) as TrackId[]).some(
      (id) => this.mixerState[id].solo,
    )
    const harmonyAudible = anySolo
      ? this.mixerState.harmonyPiano.solo
      : !this.mixerState.harmonyPiano.muted
    const leadPianoAudible = anySolo
      ? this.mixerState.leadPiano.solo
      : !this.mixerState.leadPiano.muted

    if (harmonyAudible) {
      if (this.pianoStatus === 'salamander' && this.harmonySampler?.loaded) {
        this.harmonySampler.triggerAttackRelease(noteName, durationSec, startTime, velocity)
      } else {
        this.harmonyFallbackSynth?.triggerAttackRelease(
          noteName,
          durationSec,
          startTime,
          velocity * 0.88,
        )
      }
      return
    }

    if (leadPianoAudible) {
      if (this.pianoStatus === 'salamander' && this.leadSampler?.loaded) {
        this.leadSampler.triggerAttackRelease(noteName, durationSec, startTime, velocity)
      } else {
        this.leadFallbackSynth?.triggerAttackRelease(
          noteName,
          durationSec,
          startTime,
          velocity * 0.88,
        )
      }
      return
    }

    // Si ambas pistas de piano están muteadas, usar un synth temporal directo para que la audición nunca falle
    const directSynth = createFallbackPianoSynth().toDestination()
    directSynth.triggerAttackRelease(noteName, durationSec, startTime, velocity * 0.78)
    window.setTimeout(() => {
      try {
        directSynth.dispose()
      } catch {
        // ignore
      }
    }, Math.ceil((durationSec + 1.2) * 1000))
  }

  /**
   * Reproduce una nota corta de audición en el piano (funciona incluso si alguna pista está muteada).
   */
  async auditionHarmonyMidi(midi: number, durationSec = 0.35): Promise<void> {
    await this.ensureAudioUnlocked()
    const noteName = midiToToneNoteName(midi)
    this.triggerAuditionNote(noteName, durationSec, Tone.now(), 0.82)
  }

  /**
   * Reproduce el acorde de tónica (fundamental + 3ra + 5ta ligeramente arpegiado) para que
   * el cantante pueda confirmar de oído la tónica detectada o afinarse antes de grabar.
   */
  async auditionTonicChord(rootPitchClass: number, mode: 'major' | 'minor'): Promise<void> {
    await this.ensureAudioUnlocked()
    const baseMidi = 60 + (((rootPitchClass % 12) + 12) % 12) // Octava central cómoda (Do4..Si4)
    const rootMidi = baseMidi > 67 ? baseMidi - 12 : baseMidi
    const thirdOffset = mode === 'major' ? 4 : 3
    const chordMidis = [rootMidi, rootMidi + thirdOffset, rootMidi + 7]

    const now = Tone.now()
    chordMidis.forEach((midi, idx) => {
      const noteName = midiToToneNoteName(midi)
      const startAt = now + idx * 0.06
      this.triggerAuditionNote(
        noteName,
        0.9,
        startAt,
        idx === 0 ? 0.85 : 0.68,
      )
    })
  }

  private rebuildVocalPlayerForCurrentSpeed(): void {
    if (!this.originalBuffer || !this.vocalGain) return

    if (this.vocalPlayer) {
      try {
        this.vocalPlayer.unsync()
        this.vocalPlayer.dispose()
      } catch {
        // ignore disposal warnings
      }
      this.vocalPlayer = null
    }

    let targetBuffer = this.stretchedBufferCache.get(this.playbackSpeed)
    if (!targetBuffer) {
      targetBuffer = timeStretchAudioBuffer(
        this.originalBuffer,
        this.getRawAudioContext(),
        this.playbackSpeed,
      )
      this.stretchedBufferCache.set(this.playbackSpeed, targetBuffer)
    }

    const toneBuf = new Tone.ToneAudioBuffer(targetBuffer)
    this.vocalPlayer = new Tone.Player({
      url: toneBuf,
      loop: false,
      fadeIn: 0.005,
      fadeOut: 0.008,
    }).connect(this.vocalGain)

    // Sincronizar muestra a muestra con el inicio del Tone.Transport
    this.vocalPlayer.sync().start(0)
  }

  private applyTransportLoop(): void {
    const transport = Tone.getTransport()
    const duration = this.getDurationSec()
    if (
      this.loopRange.enabled &&
      duration > 0 &&
      this.loopRange.end - this.loopRange.start >= 0.25
    ) {
      const wallStart = Math.max(0, this.loopRange.start / this.playbackSpeed)
      const wallEnd = Math.min(
        duration / this.playbackSpeed,
        this.loopRange.end / this.playbackSpeed,
      )
      transport.setLoopPoints(wallStart, wallEnd)
      transport.loop = true
    } else {
      transport.loop = false
    }
  }

  private rescheduleAllEvents(): void {
    const transport = Tone.getTransport()

    for (const id of this.scheduledEventIds) {
      transport.clear(id)
    }
    this.scheduledEventIds = []

    const totalSongDuration = this.getDurationSec()
    if (totalSongDuration <= 0) return

    const speed = this.playbackSpeed

    // Programar Piano — Segunda voz
    for (const hNote of this.harmonyNotes) {
      const wallStart = hNote.startTime / speed
      const wallDur = Math.max(0.05, hNote.duration / speed)
      const noteName = midiToToneNoteName(hNote.midi)
      const velocity = Math.max(0.5, Math.min(0.92, 0.58 + hNote.confidence * 0.32))

      const evId = transport.schedule((audioTime) => {
        if (this.pianoStatus === 'salamander' && this.harmonySampler?.loaded) {
          this.harmonySampler.triggerAttackRelease(noteName, wallDur, audioTime, velocity)
        } else {
          this.harmonyFallbackSynth?.triggerAttackRelease(
            noteName,
            wallDur,
            audioTime,
            velocity * 0.85,
          )
        }
      }, wallStart)

      this.scheduledEventIds.push(evId)
    }

    // Programar Piano — Voz principal
    for (const lNote of this.leadNotes) {
      const wallStart = lNote.startTime / speed
      const wallDur = Math.max(0.05, lNote.duration / speed)
      const noteName = midiToToneNoteName(lNote.midi)
      const velocity = Math.max(0.48, Math.min(0.88, 0.55 + lNote.confidence * 0.3))

      const evId = transport.schedule((audioTime) => {
        if (this.pianoStatus === 'salamander' && this.leadSampler?.loaded) {
          this.leadSampler.triggerAttackRelease(noteName, wallDur, audioTime, velocity)
        } else {
          this.leadFallbackSynth?.triggerAttackRelease(
            noteName,
            wallDur,
            audioTime,
            velocity * 0.85,
          )
        }
      }, wallStart)

      this.scheduledEventIds.push(evId)
    }

    // Evento de fin de pista (si el loop A-B no está activo)
    const wallTotalDuration = totalSongDuration / speed
    const endId = transport.schedule(() => {
      if (!this.loopRange.enabled) {
        Tone.getDraw().schedule(() => {
          this.stop()
          this.onPlaybackEnded?.()
        }, Tone.now())
      }
    }, wallTotalDuration + 0.04)

    this.scheduledEventIds.push(endId)
  }

  private applyMixerGains(): void {
    const anySolo = (Object.keys(this.mixerState) as TrackId[]).some(
      (id) => this.mixerState[id].solo,
    )

    const effectiveGain = (id: TrackId): number => {
      const state = this.mixerState[id]
      if (anySolo) {
        return state.solo ? dbToGain(state.volumeDb) : 0
      }
      if (state.muted) return 0
      return dbToGain(state.volumeDb)
    }

    const rampSec = 0.025
    this.vocalGain?.gain.rampTo(effectiveGain('leadVocal'), rampSec)
    this.harmonyGain?.gain.rampTo(effectiveGain('harmonyPiano'), rampSec)
    this.leadPianoGain?.gain.rampTo(effectiveGain('leadPiano'), rampSec)
  }

  private releaseAllPianoVoices(): void {
    try {
      this.harmonySampler?.releaseAll()
      this.leadSampler?.releaseAll()
      this.harmonyFallbackSynth?.releaseAll()
      this.leadFallbackSynth?.releaseAll()
    } catch {
      // ignore if sampler is still loading
    }
  }

  dispose(): void {
    this.stop()
    for (const id of this.scheduledEventIds) {
      Tone.getTransport().clear(id)
    }
    this.scheduledEventIds = []
    this.vocalPlayer?.dispose()
    this.harmonySampler?.dispose()
    this.leadSampler?.dispose()
    this.harmonyFallbackSynth?.dispose()
    this.leadFallbackSynth?.dispose()
    this.vocalGain?.dispose()
    this.harmonyGain?.dispose()
    this.leadPianoGain?.dispose()
  }
}
