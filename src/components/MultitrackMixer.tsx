import {
  ChevronDown,
  ChevronUp,
  Download,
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
  LoopRange,
  MixerState,
  PlaybackSpeed,
  TrackId,
} from '../types/studio'

interface MultitrackMixerProps {
  hasAudio: boolean;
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
}> = [
  { speed: 0.75, label: 'Lento (0.75x)' },
  { speed: 0.85, label: 'Un poco lento (0.85x)' },
  { speed: 1.0, label: 'Normal (1x)' },
]

interface TrackDescriptor {
  id: TrackId;
  title: string;
  subtitle: string;
  accentClass: string;
  sliderClass: string;
}

const TRACK_DESCRIPTORS: readonly TrackDescriptor[] = [
  {
    id: 'leadVocal',
    title: 'Tu voz grabada',
    subtitle: 'Lo que tú cantaste',
    accentClass: 'bg-cyan-400',
    sliderClass: 'studio-slider',
  },
  {
    id: 'harmonyPiano',
    title: 'Piano — Segunda voz',
    subtitle: 'La armonía para acompañar tu voz',
    accentClass: 'bg-amber-400',
    sliderClass: 'studio-slider studio-slider-amber',
  },
  {
    id: 'leadPiano',
    title: 'Piano — Tu misma voz',
    subtitle: 'Toca tus mismas notas para revisar si afinaste bien',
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

/** Convierte -36..+4 dB a un porcentaje amigable 0%..100% para personas no técnicas */
function dbToPercent(db: number): number {
  if (db <= -36) return 0
  return Math.max(0, Math.min(100, Math.round(((db + 36) / 40) * 100)))
}

function percentToDb(pct: number): number {
  if (pct <= 0) return -48
  return Number((-36 + (pct / 100) * 40).toFixed(1))
}

export function MultitrackMixer({
  hasAudio,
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

  useEffect(() => {
    if (!isPlaying) return
    const interval = window.setInterval(() => {
      setClockTick((t) => t + 1)
    }, 60)
    return () => window.clearInterval(interval)
  }, [isPlaying])

  const currentSec = hasAudio ? getPlayheadSec() : 0

  const anySolo = (Object.keys(mixerState) as TrackId[]).some(
    (k) => mixerState[k].solo,
  )

  // Detectar cuál de los 3 modos rápidos de escucha está activo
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
        leadPiano: { ...mixerState.leadPiano, muted: true, solo: false },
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

  return (
    <section
      className="studio-panel rounded-2xl p-5 sm:p-6 space-y-5"
      aria-label="Reproductor para escuchar y practicar tu segunda voz"
    >
      {/* 1. Botón grande de Escuchar + Barra de progreso familiar */}
      <div className="flex flex-col md:flex-row md:items-center gap-4">
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            id="btn-transport-play"
            type="button"
            disabled={!hasAudio}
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
            disabled={!hasAudio}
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

        {/* Barra de tiempo tipo reproductor sencillo */}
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
            disabled={!hasAudio}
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

      {/* 2. Tres botones claros: ¿Qué quieres escuchar? */}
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

      {/* 3. Velocidad para practicar + Repetir un pedacito difícil */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
        {/* Velocidad */}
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
                disabled={!hasAudio}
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

        {/* Repetir un tramo (Loop A-B amigable) */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            id="btn-toggle-loop"
            type="button"
            disabled={!hasAudio || durationSec < 0.5}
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
                title="Toca mientras escuchas para marcar dónde empieza la repetición"
              >
                Marcar inicio ({loopRange.start.toFixed(1)}s)
              </button>
              <button
                id="btn-loop-set-b"
                type="button"
                onClick={handleMarkLoopEnd}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 cursor-pointer"
                title="Toca mientras escuchas para marcar dónde termina la repetición"
              >
                Marcar fin ({loopRange.end.toFixed(1)}s)
              </button>
            </>
          )}
        </div>
      </div>

      {/* 4. Panel desplegable para volúmenes individuales (0-100%, Silenciar, Solo) y descargar MIDI */}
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

                  {/* Controles claros: Silenciar y Solo */}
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

                  {/* Volumen en porcentaje simple 0% - 100% */}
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
