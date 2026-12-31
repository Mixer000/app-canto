import {
  CheckCircle2,
  FileAudio,
  Loader2,
  Mic,
  PenTool,
  RefreshCw,
  Sparkles,
  Square,
  Upload,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { LiveMicTelemetry } from '../audio/micRecorder'
import type { AnalysisProgress, InterfaceMode } from '../types/studio'

interface AudioInputPanelProps {
  interfaceMode: InterfaceMode;
  hasAudio: boolean;
  isRecording: boolean;
  micTelemetry: LiveMicTelemetry | null;
  analysisProgress: AnalysisProgress | null;
  sourceLabel: string | null;
  audioDurationSec: number;
  errorMessage: string | null;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onUploadFile: (file: File) => void;
  onLoadDemoVocal: () => void;
  onStartBlankCanvas: () => void;
}

function formatFriendlyTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  return `${mins}:${String(secs).padStart(2, '0')}`
}

function formatProTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  const tenths = Math.floor((seconds % 1) * 10)
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`
}

export function AudioInputPanel({
  interfaceMode,
  hasAudio,
  isRecording,
  micTelemetry,
  analysisProgress,
  sourceLabel,
  audioDurationSec,
  errorMessage,
  onStartRecording,
  onStopRecording,
  onUploadFile,
  onLoadDemoVocal,
  onStartBlankCanvas,
}: AudioInputPanelProps) {
  const [isDragging, setIsDragging] = useState(false)
  const [showFullRecorderWhenLoaded, setShowFullRecorderWhenLoaded] =
    useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null)

  const isPro = interfaceMode === 'pro'
  const isAnalyzing =
    analysisProgress !== null && analysisProgress.stage !== 'ready'

  // Dibujar forma de onda del micrófono en tiempo real
  useEffect(() => {
    const canvas = waveCanvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = window.devicePixelRatio || 1
    const rect = canvas.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return

    canvas.width = Math.round(rect.width * dpr)
    canvas.height = Math.round(rect.height * dpr)
    ctx.scale(dpr, dpr)

    const w = rect.width
    const h = rect.height
    ctx.clearRect(0, 0, w, h)

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(0, h / 2)
    ctx.lineTo(w, h / 2)
    ctx.stroke()

    if (!isRecording || !micTelemetry) return

    const wave = micTelemetry.waveform
    ctx.strokeStyle = '#22d3ee'
    ctx.lineWidth = 2.2
    ctx.beginPath()
    for (let i = 0; i < wave.length; i++) {
      const x = (i / (wave.length - 1)) * w
      const y =
        h / 2 + Math.max(-0.9, Math.min(0.9, wave[i] * 2.4)) * (h * 0.42)
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
  }, [isRecording, micTelemetry, isPro])

  const handleFileList = (files: FileList | null) => {
    if (!files || files.length === 0) return
    onUploadFile(files[0])
    setShowFullRecorderWhenLoaded(false)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const levelPercent = micTelemetry
    ? Math.max(0, Math.min(100, ((micTelemetry.db + 60) / 60) * 100))
    : 0

  const friendlyLevelHint = !micTelemetry
    ? 'Preparando micrófono…'
    : levelPercent < 22
      ? 'Escuchando… canta cerca del micrófono'
      : levelPercent > 90
        ? '¡Muy fuerte! Aléjate un poquito del micrófono'
        : '¡Se escucha muy bien! Sigue cantando tranquilo'

  const showCompactLoadedBar =
    !isPro &&
    hasAudio &&
    !isRecording &&
    !isAnalyzing &&
    !showFullRecorderWhenLoaded

  return (
    <section
      className="studio-panel rounded-2xl p-4 sm:p-6"
      aria-label="Entrada de audio vocal"
    >
      <input
        ref={fileInputRef}
        id="input-upload-audio"
        type="file"
        accept=".wav,.mp3,.m4a,.aac,.ogg,.flac,audio/*"
        className="hidden"
        onChange={(e) => handleFileList(e.target.files)}
      />

      {isPro ? (
        /* ================= INTERFAZ MODO PRO (ESTUDIO COMPLETO) ================= */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-100 uppercase tracking-wide flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-cyan-400" />
                1. Captura Vocal / Fuente de Audio
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Graba a capella, sube un take WAV/MP3/M4A o abre un lienzo en blanco para escribir notas directamente en el piano.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {sourceLabel && (
                <span className="text-xs font-mono-num px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700/80 text-cyan-300">
                  {sourceLabel}
                  {audioDurationSec > 0 ? ` · ${audioDurationSec.toFixed(2)}s` : ''}
                </span>
              )}
              <button
                id="btn-pro-blank-canvas"
                type="button"
                disabled={isRecording || isAnalyzing}
                onClick={onStartBlankCanvas}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors disabled:opacity-40 cursor-pointer"
                title="Empezar sin audio para escribir una melodía directo en el Piano Roll"
              >
                <PenTool className="w-3.5 h-3.5 text-amber-400" />
                Lienzo en blanco (Piano)
              </button>
              <button
                id="btn-load-demo-vocal"
                type="button"
                disabled={isRecording || isAnalyzing}
                onClick={onLoadDemoVocal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-xs font-semibold text-amber-200 transition-colors disabled:opacity-40 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                Cargar voz de prueba
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
            {/* Cabina de grabación con osciloscopio y medidor dBFS */}
            <div className="lg:col-span-7 studio-inset rounded-xl p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5">
              {isRecording ? (
                <button
                  id="btn-stop-mic-record"
                  type="button"
                  onClick={onStopRecording}
                  className="sm:w-44 py-3 px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0 shadow-md"
                >
                  <Square className="w-4 h-4 fill-current" />
                  Detener y analizar
                </button>
              ) : (
                <button
                  id="btn-start-mic-record"
                  type="button"
                  disabled={isAnalyzing}
                  onClick={onStartRecording}
                  className="sm:w-44 py-3 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-40 cursor-pointer shrink-0 shadow-md"
                >
                  <Mic className="w-4 h-4" />
                  Grabar micrófono
                </button>
              )}

              <div className="flex-1 flex flex-col gap-1.5 min-w-0">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400 flex items-center gap-1.5">
                    {isRecording ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                        <span className="text-rose-300 font-semibold">REC</span>
                      </>
                    ) : (
                      <span>Monitor de entrada</span>
                    )}
                  </span>
                  <div className="flex items-center gap-3 font-mono-num">
                    <span className="text-slate-400">
                      {micTelemetry ? `${micTelemetry.db.toFixed(1)} dB` : '-∞ dB'}
                    </span>
                    <span
                      id="mic-recording-timer"
                      className={isRecording ? 'text-rose-300 font-bold' : 'text-slate-300'}
                    >
                      {micTelemetry ? formatProTimer(micTelemetry.elapsedSec) : '00:00.0'}
                    </span>
                  </div>
                </div>

                <div className="h-11 w-full rounded-lg bg-[#080a0f] border border-slate-800/90 overflow-hidden">
                  <canvas
                    ref={waveCanvasRef}
                    className="w-full h-full block"
                    aria-label="Osciloscopio de entrada vocal"
                  />
                </div>

                <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-75 ${
                      levelPercent > 88
                        ? 'bg-rose-400'
                        : levelPercent > 25
                          ? 'bg-emerald-400'
                          : 'bg-cyan-400'
                    }`}
                    style={{ width: `${levelPercent}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Zona Drag & Drop Studio */}
            <div
              id="audio-dropzone"
              onDragOver={(e) => {
                e.preventDefault()
                if (!isAnalyzing && !isRecording) setIsDragging(true)
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setIsDragging(false)
                if (isAnalyzing || isRecording) return
                handleFileList(e.dataTransfer.files)
              }}
              onClick={() => {
                if (!isAnalyzing && !isRecording) fileInputRef.current?.click()
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !isAnalyzing && !isRecording) {
                  e.preventDefault()
                  fileInputRef.current?.click()
                }
              }}
              className={`lg:col-span-5 rounded-xl p-3.5 border border-dashed transition-all flex items-center gap-3.5 cursor-pointer ${
                isDragging
                  ? 'border-cyan-400 bg-cyan-500/10'
                  : 'border-slate-700/90 bg-[#0b0d13] hover:border-cyan-500/50 hover:bg-slate-900/70'
              } ${isAnalyzing || isRecording ? 'opacity-50 pointer-events-none' : ''}`}
            >
              <div className="w-10 h-10 rounded-xl bg-slate-800/90 border border-slate-700 flex items-center justify-center shrink-0">
                <FileAudio className="w-5 h-5 text-cyan-400" />
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-semibold text-slate-100">
                  Arrastra un take vocal o haz clic para importar
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  WAV, MP3, M4A, FLAC u OGG · Voz monofónica limpia (a capella)
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : showCompactLoadedBar ? (
        /* ================= MODO FÁCIL: BARRA COMPACTA CARGADA ================= */
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <p className="text-sm sm:text-base font-semibold text-slate-100 truncate">
                Tu grabación ya está lista ({Math.max(1, Math.round(audioDurationSec))} seg)
              </p>
              <p className="text-xs text-slate-400 truncate">
                {sourceLabel} — Ahora puedes escuchar tu segunda voz abajo
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              id="btn-record-again"
              type="button"
              onClick={onStartRecording}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Grabar otra vez
            </button>

            <button
              id="btn-upload-another"
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-medium text-sm transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4 text-cyan-400" />
              Subir otro audio
            </button>
          </div>
        </div>
      ) : (
        /* ================= MODO FÁCIL: FLUJO GUIADO 1-2-3 ================= */
        <div className="space-y-5">
          {!isRecording && !hasAudio && (
            <div className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-slate-100">
                ¿Cómo funciona? Es muy fácil:
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-sm">
                <div className="rounded-xl bg-[#0b0d13] border border-slate-800/90 px-3.5 py-3 flex items-center gap-3">
                  <span className="w-7 h-7 rounded-full bg-cyan-500/20 text-cyan-300 font-bold text-xs flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span className="text-slate-200">
                    <strong>Canta un pedacito</strong> solo con tu voz (sin música)
                  </span>
                </div>
                <div className="rounded-xl bg-[#0b0d13] border border-slate-800/90 px-3.5 py-3 flex items-center gap-3">
                  <span className="w-7 h-7 rounded-full bg-amber-500/20 text-amber-300 font-bold text-xs flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span className="text-slate-200">
                    <strong>La app descubre el tono</strong> y arma la segunda voz
                  </span>
                </div>
                <div className="rounded-xl bg-[#0b0d13] border border-slate-800/90 px-3.5 py-3 flex items-center gap-3">
                  <span className="w-7 h-7 rounded-full bg-emerald-500/20 text-emerald-300 font-bold text-xs flex items-center justify-center shrink-0">
                    3
                  </span>
                  <span className="text-slate-200">
                    <strong>Escucha el piano</strong> junto a tu voz para practicar
                  </span>
                </div>
              </div>
            </div>
          )}

          {isRecording ? (
            <div className="studio-inset rounded-2xl p-5 sm:p-6 space-y-4 text-center">
              <div className="flex items-center justify-center gap-2.5">
                <span className="w-3 h-3 rounded-full bg-rose-500 animate-ping" />
                <span className="text-base sm:text-lg font-bold text-slate-100">
                  Grabando tu voz…{' '}
                  <span
                    id="mic-recording-timer"
                    className="font-mono-num text-rose-300 ml-1"
                  >
                    {micTelemetry
                      ? formatFriendlyTimer(micTelemetry.elapsedSec)
                      : '0:00'}
                  </span>
                </span>
              </div>

              <div className="max-w-lg mx-auto space-y-2">
                <div className="h-16 w-full rounded-xl bg-[#080a0f] border border-slate-800 overflow-hidden">
                  <canvas
                    ref={waveCanvasRef}
                    className="w-full h-full block"
                    aria-label="Movimiento de tu voz en el micrófono"
                  />
                </div>
                <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-75 rounded-full ${
                      levelPercent > 88
                        ? 'bg-rose-400'
                        : levelPercent > 22
                          ? 'bg-emerald-400'
                          : 'bg-cyan-400'
                    }`}
                    style={{ width: `${levelPercent}%` }}
                  />
                </div>
                <p className="text-sm text-cyan-200 font-medium">
                  {friendlyLevelHint}
                </p>
              </div>

              <div className="pt-2">
                <button
                  id="btn-stop-mic-record"
                  type="button"
                  onClick={() => {
                    setShowFullRecorderWhenLoaded(false)
                    onStopRecording()
                  }}
                  className="w-full sm:w-auto min-w-[280px] py-4 px-7 rounded-2xl bg-rose-500 hover:bg-rose-400 text-white font-bold text-base inline-flex items-center justify-center gap-2.5 transition-colors cursor-pointer shadow-lg"
                >
                  <Square className="w-5 h-5 fill-current" />
                  Terminé de cantar — Crear segunda voz
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
              <div className="md:col-span-7 studio-inset rounded-2xl p-5 flex flex-col justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="text-base sm:text-lg font-bold text-slate-100">
                    Opción A: Cantar ahora con el micrófono
                  </h3>
                  <p className="text-sm text-slate-400">
                    Ideal para cantar una frase o el coro de tu canción en un lugar tranquilo.
                  </p>
                </div>

                <button
                  id="btn-start-mic-record"
                  type="button"
                  disabled={isAnalyzing}
                  onClick={onStartRecording}
                  className="w-full min-h-[58px] py-3.5 px-6 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-base flex items-center justify-center gap-3 transition-colors disabled:opacity-40 cursor-pointer shadow-md"
                >
                  <Mic className="w-5 h-5" />
                  Tocar aquí para grabar mi voz
                </button>
              </div>

              <div className="md:col-span-5 flex flex-col gap-3">
                <div
                  id="audio-dropzone"
                  onDragOver={(e) => {
                    e.preventDefault()
                    if (!isAnalyzing) setIsDragging(true)
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault()
                    setIsDragging(false)
                    if (isAnalyzing) return
                    handleFileList(e.dataTransfer.files)
                  }}
                  onClick={() => {
                    if (!isAnalyzing) fileInputRef.current?.click()
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && !isAnalyzing) {
                      e.preventDefault()
                      fileInputRef.current?.click()
                    }
                  }}
                  className={`flex-1 rounded-2xl p-4 border border-dashed transition-all flex items-center gap-3.5 cursor-pointer ${
                    isDragging
                      ? 'border-cyan-400 bg-cyan-500/10'
                      : 'border-slate-700 bg-[#0b0d13] hover:border-slate-500 hover:bg-slate-900/70'
                  } ${isAnalyzing ? 'opacity-50 pointer-events-none' : ''}`}
                >
                  <div className="w-11 h-11 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
                    <FileAudio className="w-5 h-5 text-cyan-400" />
                  </div>
                  <div className="text-left">
                    <p className="text-sm font-semibold text-slate-100">
                      Opción B: Subir un audio grabado
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Toca aquí para elegir una nota de voz del celular o archivo MP3 / WAV / M4A
                    </p>
                  </div>
                </div>

                <button
                  id="btn-load-demo-vocal"
                  type="button"
                  disabled={isAnalyzing}
                  onClick={onLoadDemoVocal}
                  className="w-full py-3 px-4 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-sm font-semibold text-amber-200 flex items-center justify-center gap-2 transition-colors disabled:opacity-40 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  ¿Quieres ver cómo funciona? Prueba con un ejemplo
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Barra de progreso durante análisis */}
      {isAnalyzing && analysisProgress && (
        <div
          id="analysis-progress-banner"
          className="mt-4 rounded-xl bg-slate-900 border border-cyan-500/35 p-4 flex flex-col gap-2.5"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-2.5 text-cyan-200 font-semibold">
              <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
              {analysisProgress.message}
            </span>
            <span className="font-mono-num text-slate-300 text-xs">
              {analysisProgress.percent}%
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-cyan-400 transition-all duration-150 rounded-full"
              style={{ width: `${analysisProgress.percent}%` }}
            />
          </div>
        </div>
      )}

      {/* Mensaje de error */}
      {errorMessage && (
        <div
          id="audio-error-alert"
          role="alert"
          className="mt-4 rounded-xl bg-rose-950/60 border border-rose-500/40 px-4 py-3 text-sm text-rose-200"
        >
          {errorMessage}
        </div>
      )}
    </section>
  )
}
