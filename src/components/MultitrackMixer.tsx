import {
  ChevronDown,
  ChevronUp,
  Download,
  Gauge,
  Headphones,
  Pause,
  Piano,
  Play,
  Repeat,
  SkipBack,
  Sliders,
  Target,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import type {
  InterfaceMode,
  LoopRange,
  MixerState,
  PlaybackSpeed,
  TrackId,
} from '../types/studio'

interface MultitrackMixerProps {
  interfaceMode: InterfaceMode;
  hasPlayableContent: boolean;
  hasVocalBuffer: boolean;
  hasHarmonyNotes: boolean;
  isPlaying: boolean;
  durationSec: number;
  playbackSpeed: PlaybackSpeed;
  loopRange: LoopRange;
  mixerState: MixerState;
  getPlayheadSec: () => number;
  onSeek: (songSeconds: number) => void;
  onTogglePlay: () => void;
  onStop: () => void;
  onPlaybackSpeedChange: (speed: PlaybackSpeed) => void;
  onLoopRangeChange: (nextLoop: LoopRange) => void;
  onMixerChange: (nextMixer: MixerState) => void;
  onExportMidi: () => void;
}

const SPEED_OPTIONS: ReadonlyArray<{
  speed: PlaybackSpeed;
  label: string;
  proLabel: string;
}> = [
  { speed: 0.75, label: 'Lento (0.75x)', proLabel: '0.75x' },
  { speed: 0.85, label: 'Un poco lento (0.85x)', proLabel: '0.85x' },
  { speed: 1.0, label: 'Normal (1x)', proLabel: '1.0x' },
]

interface TrackDescriptor {
  id: TrackId;
  title: string;
  proTitle: string;
  subtitle: string;
  proSubtitle: string;
  accentClass: string;
  sliderClass: string;
}

const TRACK_DESCRIPTORS: readonly TrackDescriptor[] = [
  {
    id: 'leadVocal',
    title: 'Tu voz grabada',
    proTitle: 'Tu voz original',
    subtitle: 'Lo que tú cantaste',
    proSubtitle: 'Audio vocal WSOLA con pitch constante',
    accentClass: 'bg-cyan-400',
    sliderClass: 'studio-slider',
  },
  {
    id: 'harmonyPiano',
    title: 'Piano — Segunda voz',
    proTitle: 'Piano — Segunda voz',
    subtitle: 'La armonía para acompañar tu voz',
    proSubtitle: 'Armonía diatónica calculada (Salamander)',
    accentClass: 'bg-amber-400',
    sliderClass: 'studio-slider studio-slider-amber',
  },
  {
    id: 'leadPiano',
    title: 'Piano — Tu misma voz',
    proTitle: 'Piano — Voz principal',
    subtitle: 'Toca tus mismas notas para revisar si afinaste bien',
    proSubtitle: 'Melodía base en piano (guía de afinación / composición)',
    accentClass: 'bg-slate-400',
    sliderClass: 'studio-slider',
  },
] as const

function formatSimpleTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

function formatStudioClock(sec: number): string {
  const safe = Math.max(0, sec)
  const mins = Math.floor(safe / 60)
  const secs = Math.floor(safe % 60)
  const centis = Math.floor((safe % 1) * 100)
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`
}

function dbToPercent(db: number): number {
  if (db <= -36) return 0
  return Math.max(0, Math.min(100, Math.round(((db + 36) / 40) * 100)))
}

function percentToDb(pct: number): number {
  if (pct <= 0) return -48
  return Number((-36 + (pct / 100) * 40).toFixed(1))
}

export function MultitrackMixer({
  interfaceMode,
  hasPlayableContent,
  hasVocalBuffer,
  hasHarmonyNotes,
  isPlaying,
  durationSec,
  playbackSpeed,
  loopRange,
  mixerState,
  getPlayheadSec,
  onSeek,
  onTogglePlay,
  onStop,
  onPlaybackSpeedChange,
  onLoopRangeChange,
  onMixerChange,
  onExportMidi,
}: MultitrackMixerProps) {
  const [, setClockTick] = useState(0)
  const [showIndividualMixer, setShowIndividualMixer] = useState(false)

  const isPro = interfaceMode === 'pro'

  useEffect(() => {
    if (!isPlaying) return
    const interval = window.setInterval(() => {
      setClockTick((t) => t + 1)
    }, 50)
    return () => window.clearInterval(interval)
  }, [isPlaying])

  const currentSec = hasPlayableContent ? getPlayheadSec() : 0

  const anySolo = (Object.keys(mixerState) as TrackId[]).some(
    (k) => mixerState[k].solo,
  )

  const activeQuickPreset: 'both' | 'harmonyOnly' | 'tuningCheck' | 'custom' =
    anySolo
      ? 'custom'
      : !mixerState.leadVocal.muted &&
          !mixerState.harmonyPiano.muted &&
          mixerState.leadPiano.muted
        ? 'both'
        : mixerState.leadVocal.muted &&
            !mixerState.harmonyPiano.muted &&
            mixerState.leadPiano.muted
          ? 'harmonyOnly'
          : !mixerState.leadVocal.muted &&
              mixerState.harmonyPiano.muted &&
              !mixerState.leadPiano.muted
            ? 'tuningCheck'
            : 'custom'

  const applyQuickPreset = (preset: 'both' | 'harmonyOnly' | 'tuningCheck') => {
    if (preset === 'both') {
      onMixerChange({
        leadVocal: { ...mixerState.leadVocal, muted: false, solo: false },
        harmonyPiano: { ...mixerState.harmonyPiano, muted: false, solo: false },
        leadPiano: {
          ...mixerState.leadPiano,
          muted: hasVocalBuffer,
          solo: false,
        },
      })
    } else if (preset === 'harmonyOnly') {
      onMixerChange({
        leadVocal: { ...mixerState.leadVocal, muted: true, solo: false },
        harmonyPiano: { ...mixerState.harmonyPiano, muted: false, solo: false },
        leadPiano: { ...mixerState.leadPiano, muted: true, solo: false },
      })
    } else {
      onMixerChange({
        leadVocal: { ...mixerState.leadVocal, muted: false, solo: false },
        harmonyPiano: { ...mixerState.harmonyPiano, muted: true, solo: false },
        leadPiano: { ...mixerState.leadPiano, muted: false, solo: false },
      })
    }
  }

  const updateTrack = (
    trackId: TrackId,
    patch: Partial<MixerState[TrackId]>,
  ) => {
    onMixerChange({
      ...mixerState,
      [trackId]: {
        ...mixerState[trackId],
        ...patch,
      },
    })
  }

  const handleMarkLoopStart = () => {
    const now = Number(getPlayheadSec().toFixed(2))
    const nextEnd =
      loopRange.end > now + 0.35
        ? loopRange.end
        : Math.min(
            durationSec,
            Number((now + Math.min(2.5, durationSec - now)).toFixed(2)),
          )
    onLoopRangeChange({
      enabled: nextEnd - now >= 0.3,
      start: now,
      end: Math.max(now + 0.3, nextEnd),
    })
  }

  const handleMarkLoopEnd = () => {
    const now = Number(getPlayheadSec().toFixed(2))
    const nextStart =
      now > loopRange.start + 0.35
        ? loopRange.start
        : Math.max(0, Number((now - 2.0).toFixed(2)))
    onLoopRangeChange({
      enabled: now - nextStart >= 0.3,
      start: nextStart,
      end: Math.max(nextStart + 0.3, now),
    })
  }

  if (isPro) {
    /* ================= INTERFAZ MODO PRO (CONSOLA MULTIPISTA ESTUDIO) ================= */
    return (
      <section
        className="studio-panel rounded-2xl p-4 sm:p-6 space-y-5"
        aria-label="Mezclador multipista de estudio y herramientas de práctica"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-100 uppercase tracking-wide flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              5. Mezclador Multipista, Transporte y Exportación MIDI
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Sincronización sample-accurate entre tu voz, Piano 2da Voz y Piano Voz Principal (barra espaciadora = Play/Pausa).
            </p>
          </div>

          <button
            id="btn-export-midi"
            type="button"
            disabled={!hasHarmonyNotes}
            onClick={onExportMidi}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-xs font-bold transition-colors disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-4 h-4 text-amber-300" />
            Exportar 2da Voz (.mid)
          </button>
        </div>

        {/* Barra de Transporte Studio: Play/Stop + Reloj 00:00.00 + Seek + Velocidad WSOLA + Loop A-B */}
        <div className="studio-inset rounded-xl p-3.5 space-y-3.5">
          <div className="flex flex-col lg:flex-row lg:items-center gap-3.5">
            <div className="flex items-center gap-2 shrink-0">
              <button
                id="btn-transport-play"
                type="button"
                disabled={!hasPlayableContent}
                onClick={onTogglePlay}
                className={`px-5 py-2.5 rounded-xl font-bold text-sm flex items-center gap-2 transition-colors disabled:opacity-40 cursor-pointer shadow ${
                  isPlaying
                    ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                    : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                }`}
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-4 h-4 fill-current" />
                    Pausar
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    Reproducir
                  </>
                )}
              </button>

              <button
                id="btn-transport-stop"
                type="button"
                disabled={!hasPlayableContent}
                onClick={() => {
                  onStop()
                  setClockTick((t) => t + 1)
                }}
                className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 disabled:opacity-40 cursor-pointer"
                title="Detener y volver al inicio (o punto A del Loop)"
              >
                <SkipBack className="w-4 h-4" />
              </button>

              <div className="px-3 py-2 rounded-lg bg-[#07090e] border border-slate-800 font-mono-num text-xs sm:text-sm">
                <span className="text-cyan-300 font-bold">
                  {formatStudioClock(currentSec)}
                </span>
                <span className="text-slate-600 mx-1.5">/</span>
                <span className="text-slate-400">
                  {formatStudioClock(durationSec)}
                </span>
              </div>
            </div>

            <div className="flex-1 flex items-center gap-2">
              <input
                id="slider-main-progress"
                type="range"
                min={0}
                max={Math.max(0.1, Number(durationSec.toFixed(2)))}
                step={0.02}
                disabled={!hasPlayableContent}
                value={Math.min(durationSec, currentSec)}
                onChange={(e) => {
                  onSeek(Number(e.target.value))
                  setClockTick((t) => t + 1)
                }}
                aria-label="Posición de tiempo en segundos"
                className="w-full studio-slider"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
            {/* Velocidad con preservación de pitch WSOLA */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400 flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5 text-cyan-400" />
                Velocidad (Pitch constante):
              </span>
              <div
                className="inline-flex rounded-lg bg-[#090b10] p-0.5 border border-slate-800"
                role="group"
                aria-label="Velocidad de reproducción"
              >
                {SPEED_OPTIONS.map((item) => (
                  <button
                    key={item.speed}
                    id={`btn-speed-${String(item.speed).replace('.', '_')}`}
                    type="button"
                    disabled={!hasPlayableContent}
                    onClick={() => onPlaybackSpeedChange(item.speed)}
                    className={`px-2.5 py-1 rounded-md text-xs font-mono-num font-bold transition-colors disabled:opacity-40 cursor-pointer ${
                      playbackSpeed === item.speed
                        ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {item.proLabel}
                  </button>
                ))}
              </div>
            </div>

            {/* Loop A-B de precisión */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                id="btn-toggle-loop"
                type="button"
                disabled={!hasPlayableContent || durationSec < 0.4}
                onClick={() => {
                  const validSpan = loopRange.end - loopRange.start >= 0.3
                  onLoopRangeChange({
                    enabled: !loopRange.enabled,
                    start: validSpan ? loopRange.start : 0,
                    end: validSpan
                      ? loopRange.end
                      : Number(
                          Math.min(durationSec, Math.max(1, durationSec)).toFixed(2),
                        ),
                  })
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors disabled:opacity-40 cursor-pointer ${
                  loopRange.enabled
                    ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                    : 'bg-[#090b10] border-slate-800 text-slate-300 hover:border-slate-600'
                }`}
              >
                <Repeat className="w-3.5 h-3.5 text-amber-400" />
                Loop A-B {loopRange.enabled ? 'ON' : 'OFF'}
              </button>

              <div className="flex items-center gap-1.5 text-xs">
                <button
                  id="btn-loop-set-a"
                  type="button"
                  disabled={!hasPlayableContent}
                  onClick={handleMarkLoopStart}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-mono-num disabled:opacity-40 cursor-pointer"
                  title="Capturar punto A en el segundo actual"
                >
                  A: {loopRange.start.toFixed(2)}s
                </button>
                <span className="text-slate-500">→</span>
                <button
                  id="btn-loop-set-b"
                  type="button"
                  disabled={!hasPlayableContent}
                  onClick={handleMarkLoopEnd}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-mono-num disabled:opacity-40 cursor-pointer"
                  title="Capturar punto B en el segundo actual"
                >
                  B: {loopRange.end.toFixed(2)}s
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 3 Canales de Mezcla siempre visibles con Mute (M), Solo (S) y Fader en dB */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {TRACK_DESCRIPTORS.map((track) => {
            const state = mixerState[track.id]
            const isAudible = anySolo ? state.solo : !state.muted
            const dbDisplay =
              state.volumeDb <= -47
                ? '-∞ dB'
                : `${state.volumeDb > 0 ? '+' : ''}${state.volumeDb.toFixed(1)} dB`

            return (
              <div
                key={track.id}
                className={`studio-inset rounded-xl p-3.5 flex flex-col justify-between gap-3 border transition-all ${
                  isAudible
                    ? 'border-slate-800/90 opacity-100'
                    : 'border-slate-900 opacity-60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className={`w-2 h-8 rounded-full shrink-0 mt-0.5 ${track.accentClass}`}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-100 truncate">
                        {track.proTitle}
                      </p>
                      <p className="text-[11px] text-slate-400 leading-snug">
                        {track.proSubtitle}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      id={`btn-mute-${track.id}`}
                      type="button"
                      onClick={() => updateTrack(track.id, { muted: !state.muted })}
                      aria-pressed={state.muted}
                      title="Mute (Silenciar pista)"
                      className={`w-7 h-7 rounded-md text-xs font-extrabold border transition-colors cursor-pointer ${
                        state.muted
                          ? 'bg-rose-500 border-rose-400 text-white'
                          : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                      }`}
                    >
                      M
                    </button>
                    <button
                      id={`btn-solo-${track.id}`}
                      type="button"
                      onClick={() => updateTrack(track.id, { solo: !state.solo })}
                      aria-pressed={state.solo}
                      title="Solo (Escuchar únicamente esta pista)"
                      className={`w-7 h-7 rounded-md text-xs font-extrabold border transition-colors cursor-pointer ${
                        state.solo
                          ? 'bg-amber-400 border-amber-300 text-slate-950'
                          : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                      }`}
                    >
                      S
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  {isAudible ? (
                    <Volume2 className="w-4 h-4 text-slate-400 shrink-0" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                  <input
                    id={`slider-vol-${track.id}`}
                    type="range"
                    min={-36}
                    max={4}
                    step={0.5}
                    value={Math.max(-36, Math.min(4, state.volumeDb))}
                    onChange={(e) => {
                      const val = Number(e.target.value)
                      updateTrack(track.id, {
                        volumeDb: val <= -36 ? -48 : val,
                      })
                    }}
                    aria-label={`Volumen en dB de ${track.proTitle}`}
                    className={`flex-1 ${track.sliderClass}`}
                  />
                  <span className="font-mono-num text-xs text-slate-300 w-14 text-right">
                    {dbDisplay}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      </section>
    )
  }

  /* ================= INTERFAZ MODO FÁCIL (REPRODUCTOR SENCILLO) ================= */
  return (
    <section
      className="studio-panel rounded-2xl p-5 sm:p-6 space-y-5"
      aria-label="Reproductor para escuchar y practicar tu segunda voz"
    >
      <div className="flex flex-col md:flex-row md:items-center gap-4">
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            id="btn-transport-play"
            type="button"
            disabled={!hasPlayableContent}
            onClick={onTogglePlay}
            className={`flex-1 md:flex-initial min-w-[200px] min-h-[54px] px-6 py-3 rounded-xl font-bold text-base flex items-center justify-center gap-2.5 transition-colors disabled:opacity-40 cursor-pointer shadow-md ${
              isPlaying
                ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
            }`}
          >
            {isPlaying ? (
              <>
                <Pause className="w-5 h-5 fill-current" />
                Pausar
              </>
            ) : (
              <>
                <Play className="w-5 h-5 fill-current" />
                Escuchar ahora
              </>
            )}
          </button>

          <button
            id="btn-transport-stop"
            type="button"
            disabled={!hasPlayableContent}
            onClick={() => {
              onStop()
              setClockTick((t) => t + 1)
            }}
            className="min-h-[54px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
            title="Volver al principio de la grabación"
          >
            <SkipBack className="w-4 h-4" />
            <span className="hidden sm:inline">Inicio</span>
          </button>
        </div>

        <div className="flex-1 studio-inset rounded-xl px-4 py-3 flex items-center gap-3">
          <span className="font-mono-num text-xs sm:text-sm text-cyan-300 w-10">
            {formatSimpleTime(currentSec)}
          </span>
          <input
            id="slider-main-progress"
            type="range"
            min={0}
            max={Math.max(0.1, Number(durationSec.toFixed(2)))}
            step={0.05}
            disabled={!hasPlayableContent}
            value={Math.min(durationSec, currentSec)}
            onChange={(e) => {
              onSeek(Number(e.target.value))
              setClockTick((t) => t + 1)
            }}
            aria-label="Posición de reproducción"
            className="flex-1 studio-slider"
          />
          <span className="font-mono-num text-xs sm:text-sm text-slate-400 w-10 text-right">
            {formatSimpleTime(durationSec)}
          </span>
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-xs sm:text-sm font-semibold text-slate-300">
          ¿Qué quieres escuchar mientras practicas?
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            id="btn-preset-both"
            type="button"
            onClick={() => applyQuickPreset('both')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
              activeQuickPreset === 'both'
                ? 'bg-cyan-500/15 border-cyan-400/60'
                : 'bg-[#0b0d13] border-slate-800 hover:border-slate-600'
            }`}
          >
            <Headphones
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                activeQuickPreset === 'both' ? 'text-cyan-300' : 'text-slate-400'
              }`}
            />
            <div>
              <p className="text-sm font-bold text-slate-100">
                Mi voz + Segunda voz
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                Escucha cómo armoniza el piano junto a ti
              </p>
            </div>
          </button>

          <button
            id="btn-preset-harmony-only"
            type="button"
            onClick={() => applyQuickPreset('harmonyOnly')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
              activeQuickPreset === 'harmonyOnly'
                ? 'bg-amber-500/15 border-amber-400/60'
                : 'bg-[#0b0d13] border-slate-800 hover:border-slate-600'
            }`}
          >
            <Piano
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                activeQuickPreset === 'harmonyOnly'
                  ? 'text-amber-300'
                  : 'text-slate-400'
              }`}
            />
            <div>
              <p className="text-sm font-bold text-slate-100">
                Solo la segunda voz
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                Oye únicamente el piano para aprender tu parte
              </p>
            </div>
          </button>

          <button
            id="btn-preset-tuning-check"
            type="button"
            onClick={() => applyQuickPreset('tuningCheck')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
              activeQuickPreset === 'tuningCheck'
                ? 'bg-emerald-500/15 border-emerald-400/60'
                : 'bg-[#0b0d13] border-slate-800 hover:border-slate-600'
            }`}
          >
            <Target
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                activeQuickPreset === 'tuningCheck'
                  ? 'text-emerald-300'
                  : 'text-slate-400'
              }`}
            />
            <div>
              <p className="text-sm font-bold text-slate-100">
                Revisar mi afinación
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                Tu voz con el piano tocando tus mismas notas
              </p>
            </div>
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs sm:text-sm font-medium text-slate-300">
            Velocidad:
          </span>
          <div
            className="inline-flex rounded-xl bg-[#0b0d13] p-1 border border-slate-800"
            role="group"
            aria-label="Velocidad para practicar"
          >
            {SPEED_OPTIONS.map((item) => (
              <button
                key={item.speed}
                id={`btn-speed-${String(item.speed).replace('.', '_')}`}
                type="button"
                disabled={!hasPlayableContent}
                onClick={() => onPlaybackSpeedChange(item.speed)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer ${
                  playbackSpeed === item.speed
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/35'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="btn-toggle-loop"
            type="button"
            disabled={!hasPlayableContent || durationSec < 0.5}
            onClick={() => {
              const validSpan = loopRange.end - loopRange.start >= 0.3
              onLoopRangeChange({
                enabled: !loopRange.enabled,
                start: validSpan ? loopRange.start : 0,
                end: validSpan
                  ? loopRange.end
                  : Number(
                      Math.min(durationSec, Math.max(1, durationSec)).toFixed(2),
                    ),
              })
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer ${
              loopRange.enabled
                ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                : 'bg-[#0b0d13] border-slate-800 text-slate-300 hover:border-slate-600'
            }`}
          >
            <Repeat className="w-3.5 h-3.5 text-amber-400" />
            {loopRange.enabled ? 'Repitiendo tramo (Activo)' : 'Repetir una parte'}
          </button>

          {loopRange.enabled && (
            <>
              <button
                id="btn-loop-set-a"
                type="button"
                onClick={handleMarkLoopStart}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 cursor-pointer"
              >
                Marcar inicio ({loopRange.start.toFixed(1)}s)
              </button>
              <button
                id="btn-loop-set-b"
                type="button"
                onClick={handleMarkLoopEnd}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 cursor-pointer"
              >
                Marcar fin ({loopRange.end.toFixed(1)}s)
              </button>
            </>
          )}
        </div>
      </div>

      <div className="pt-2 border-t border-slate-800/80">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            id="btn-toggle-individual-volumes"
            type="button"
            aria-expanded={showIndividualMixer}
            onClick={() => setShowIndividualMixer((v) => !v)}
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-300 hover:text-white py-1 cursor-pointer"
          >
            <Sliders className="w-4 h-4 text-cyan-400" />
            <span>Ajustar volúmenes por separado</span>
            {showIndividualMixer ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>

          <button
            id="btn-export-midi"
            type="button"
            disabled={!hasHarmonyNotes}
            onClick={onExportMidi}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-amber-400" />
            Guardar segunda voz (.mid)
          </button>
        </div>

        {showIndividualMixer && (
          <div className="mt-3.5 grid grid-cols-1 md:grid-cols-3 gap-3">
            {TRACK_DESCRIPTORS.map((track) => {
              const state = mixerState[track.id]
              const isAudible = anySolo ? state.solo : !state.muted
              const volumePct = dbToPercent(state.volumeDb)

              return (
                <div
                  key={track.id}
                  className={`studio-inset rounded-xl p-3.5 flex flex-col justify-between gap-3 transition-opacity ${
                    isAudible ? 'opacity-100' : 'opacity-60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={`w-2 h-8 rounded-full shrink-0 mt-0.5 ${track.accentClass}`}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-100 truncate">
                          {track.title}
                        </p>
                        <p className="text-xs text-slate-400 leading-snug">
                          {track.subtitle}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      id={`btn-mute-${track.id}`}
                      type="button"
                      onClick={() =>
                        updateTrack(track.id, { muted: !state.muted })
                      }
                      aria-pressed={state.muted}
                      className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        state.muted
                          ? 'bg-rose-500/20 border-rose-500/50 text-rose-200'
                          : 'bg-slate-900 border-slate-700/80 text-slate-300 hover:text-white'
                      }`}
                    >
                      {state.muted ? 'Silenciado (Activar)' : 'Silenciar'}
                    </button>
                    <button
                      id={`btn-solo-${track.id}`}
                      type="button"
                      onClick={() =>
                        updateTrack(track.id, { solo: !state.solo })
                      }
                      aria-pressed={state.solo}
                      className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        state.solo
                          ? 'bg-amber-400 border-amber-300 text-slate-950'
                          : 'bg-slate-900 border-slate-700/80 text-slate-300 hover:text-white'
                      }`}
                    >
                      Solo esta
                    </button>
                  </div>

                  <div className="flex items-center gap-2.5">
                    {isAudible ? (
                      <Volume2 className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : (
                      <VolumeX className="w-4 h-4 text-rose-400 shrink-0" />
                    )}
                    <input
                      id={`slider-vol-${track.id}`}
                      type="range"
                      min={0}
                      max={100}
                      step={2}
                      value={volumePct}
                      onChange={(e) =>
                        updateTrack(track.id, {
                          volumeDb: percentToDb(Number(e.target.value)),
                        })
                      }
                      aria-label={`Volumen de ${track.title}`}
                      className={`flex-1 ${track.sliderClass}`}
                    />
                    <span className="font-mono-num text-xs text-slate-300 w-10 text-right">
                      {volumePct}%
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
