import {
  Download,
  Gauge,
  Pause,
  Play,
  Repeat,
  SkipBack,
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
  onTogglePlay: () => void;
  onStop: () => void;
  onPlaybackSpeedChange: (speed: PlaybackSpeed) => void;
  onLoopRangeChange: (nextLoop: LoopRange) => void;
  onMixerChange: (nextMixer: MixerState) => void;
  onExportMidi: () => void;
}

const SPEED_OPTIONS: readonly PlaybackSpeed[] = [0.75, 0.85, 1.0] as const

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
    title: 'Tu voz original',
    subtitle: 'Grabación vocal (WSOLA sin cambio de tono)',
    accentClass: 'bg-cyan-400',
    sliderClass: 'studio-slider',
  },
  {
    id: 'harmonyPiano',
    title: 'Piano — Segunda voz',
    subtitle: 'Armonía diatónica calculada',
    accentClass: 'bg-amber-400',
    sliderClass: 'studio-slider studio-slider-amber',
  },
  {
    id: 'leadPiano',
    title: 'Piano — Voz principal',
    subtitle: 'Guía para verificar tu afinación (muteado por defecto)',
    accentClass: 'bg-slate-400',
    sliderClass: 'studio-slider',
  },
] as const

function formatClock(sec: number): string {
  const safe = Math.max(0, sec)
  const mins = Math.floor(safe / 60)
  const secs = Math.floor(safe % 60)
  const centis = Math.floor((safe % 1) * 100)
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`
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
  onTogglePlay,
  onStop,
  onPlaybackSpeedChange,
  onLoopRangeChange,
  onMixerChange,
  onExportMidi,
}: MultitrackMixerProps) {
  const [, setClockTick] = useState(0)

  useEffect(() => {
    if (!isPlaying) return
    const interval = window.setInterval(() => {
      setClockTick((t) => t + 1)
    }, 50)
    return () => window.clearInterval(interval)
  }, [isPlaying])

  const anySolo = (Object.keys(mixerState) as TrackId[]).some(
    (k) => mixerState[k].solo,
  )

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
        : Math.min(durationSec, Number((now + Math.min(2.5, durationSec - now)).toFixed(2)))
    onLoopRangeChange({
      enabled: nextEnd - now >= 0.3,
      start: now,
      end: Math.max(now + 0.3, nextEnd),
    })
  }

  const handleMarkLoopEnd = () => {
    const now = Number(getPlayheadSec().toFixed(2))
    const nextStart =
      now > loopRange.start + 0.35 ? loopRange.start : Math.max(0, Number((now - 2.0).toFixed(2)))
    onLoopRangeChange({
      enabled: now - nextStart >= 0.3,
      start: nextStart,
      end: Math.max(nextStart + 0.3, now),
    })
  }

  return (
    <section
      className="studio-panel rounded-xl p-4 sm:p-5 space-y-5"
      aria-label="Mezclador multipista y herramientas de práctica"
    >
      {/* Fila superior: Transporte + Velocidad + Loop A-B + Exportar MIDI */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
        {/* Controles Play / Stop + Timecode */}
        <div className="flex items-center gap-2.5">
          <button
            id="btn-transport-play"
            type="button"
            disabled={!hasAudio}
            onClick={onTogglePlay}
            className={`px-4 py-2.5 rounded-lg font-semibold text-sm flex items-center gap-2 transition-colors disabled:opacity-40 cursor-pointer shadow-sm ${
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
            disabled={!hasAudio}
            onClick={() => {
              onStop()
              setClockTick((t) => t + 1)
            }}
            className="p-2.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-700/80 text-slate-200 disabled:opacity-40 cursor-pointer"
            title="Volver al inicio"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <div className="studio-inset px-3 py-2 rounded-lg font-mono-num text-xs sm:text-sm text-slate-200">
            <span className="text-cyan-300">{formatClock(hasAudio ? getPlayheadSec() : 0)}</span>
            <span className="text-slate-500 mx-1">/</span>
            <span className="text-slate-400">{formatClock(durationSec)}</span>
          </div>
        </div>

        {/* Selector de Velocidad con preservación de afinación */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-400 flex items-center gap-1">
            <Gauge className="w-3.5 h-3.5 text-cyan-400" />
            Velocidad:
          </span>
          <div
            className="inline-flex rounded-lg bg-[#0b0d13] p-1 border border-slate-800"
            role="group"
            aria-label="Velocidad de práctica manteniendo afinación"
          >
            {SPEED_OPTIONS.map((spd) => (
              <button
                key={spd}
                id={`btn-speed-${String(spd).replace('.', '_')}`}
                type="button"
                disabled={!hasAudio}
                onClick={() => onPlaybackSpeedChange(spd)}
                className={`px-2.5 py-1 rounded-md font-mono-num text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer ${
                  playbackSpeed === spd
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Mantiene la afinación original (WSOLA pitch preservation)"
              >
                {spd.toFixed(2).replace('.00', '.0')}x
              </button>
            ))}
          </div>
        </div>

        {/* Controles Loop A-B */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            id="btn-toggle-loop"
            type="button"
            disabled={!hasAudio || durationSec < 0.5}
            onClick={() => {
              const validSpan = loopRange.end - loopRange.start >= 0.3
              onLoopRangeChange({
                enabled: !loopRange.enabled,
                start: validSpan ? loopRange.start : 0,
                end: validSpan ? loopRange.end : Number(Math.min(durationSec, Math.max(1, durationSec * 0.5)).toFixed(2)),
              })
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer ${
              loopRange.enabled
                ? 'bg-amber-500/20 border-amber-400/60 text-amber-300'
                : 'bg-[#0b0d13] border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
            Loop A–B
          </button>

          <button
            id="btn-loop-set-a"
            type="button"
            disabled={!hasAudio}
            onClick={handleMarkLoopStart}
            className="px-2 py-1.5 rounded-md bg-slate-800/90 hover:bg-slate-700 border border-slate-700/80 font-mono-num text-[11px] text-slate-300 disabled:opacity-40 cursor-pointer"
            title="Fijar inicio del bucle (A) en la posición actual"
          >
            A: {loopRange.start.toFixed(1)}s
          </button>

          <button
            id="btn-loop-set-b"
            type="button"
            disabled={!hasAudio}
            onClick={handleMarkLoopEnd}
            className="px-2 py-1.5 rounded-md bg-slate-800/90 hover:bg-slate-700 border border-slate-700/80 font-mono-num text-[11px] text-slate-300 disabled:opacity-40 cursor-pointer"
            title="Fijar fin del bucle (B) en la posición actual"
          >
            B: {loopRange.end.toFixed(1)}s
          </button>
        </div>

        {/* Exportar Segunda Voz a MIDI (.mid) */}
        <button
          id="btn-export-midi"
          type="button"
          disabled={!hasHarmonyNotes}
          onClick={onExportMidi}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-amber-400" />
          Exportar 2da voz (.mid)
        </button>
      </div>

      {/* Consola de mezcla de 3 pistas */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            5. Mezclador Multipista Sincronizado
          </h2>
          {anySolo && (
            <span className="text-xs text-amber-300 font-medium">
              Modo SOLO activo en consola
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {TRACK_DESCRIPTORS.map((track) => {
            const state = mixerState[track.id]
            const isAudible = anySolo ? state.solo : !state.muted

            return (
              <div
                key={track.id}
                className={`studio-inset rounded-xl p-3.5 flex flex-col justify-between gap-3 transition-opacity ${
                  isAudible ? 'opacity-100' : 'opacity-65'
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
                      <p className="text-[11px] text-slate-400 leading-snug">
                        {track.subtitle}
                      </p>
                    </div>
                  </div>

                  {/* Botones M (Mute) y S (Solo) */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      id={`btn-mute-${track.id}`}
                      type="button"
                      onClick={() =>
                        updateTrack(track.id, { muted: !state.muted })
                      }
                      aria-pressed={state.muted}
                      title="Silenciar pista (Mute)"
                      className={`w-7 h-7 rounded-md font-mono-num text-xs font-bold border transition-colors cursor-pointer ${
                        state.muted
                          ? 'bg-rose-500/25 border-rose-500/60 text-rose-300'
                          : 'bg-slate-900 border-slate-700/80 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      M
                    </button>
                    <button
                      id={`btn-solo-${track.id}`}
                      type="button"
                      onClick={() =>
                        updateTrack(track.id, { solo: !state.solo })
                      }
                      aria-pressed={state.solo}
                      title="Escuchar pista en solitario (Solo)"
                      className={`w-7 h-7 rounded-md font-mono-num text-xs font-bold border transition-colors cursor-pointer ${
                        state.solo
                          ? 'bg-amber-400 border-amber-300 text-slate-950'
                          : 'bg-slate-900 border-slate-700/80 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      S
                    </button>
                  </div>
                </div>

                {/* Fader de volumen en dB */}
                <div className="flex items-center gap-2.5 pt-1">
                  {isAudible ? (
                    <Volume2 className="w-4 h-4 text-slate-400 shrink-0" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                  <input
                    id={`slider-vol-${track.id}`}
                    type="range"
                    min={-36}
                    max={6}
                    step={0.5}
                    value={state.volumeDb}
                    onChange={(e) =>
                      updateTrack(track.id, { volumeDb: Number(e.target.value) })
                    }
                    aria-label={`Volumen de ${track.title}`}
                    className={`flex-1 ${track.sliderClass}`}
                  />
                  <span className="font-mono-num text-xs text-slate-300 w-14 text-right">
                    {state.volumeDb > 0
                      ? `+${state.volumeDb.toFixed(1)}`
                      : state.volumeDb.toFixed(1)}{' '}
                    dB
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
