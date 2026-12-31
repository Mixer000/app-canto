import { FileAudio, Loader2, Mic, Sparkles, Square, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { LiveMicTelemetry } from '../audio/micRecorder'
import type { AnalysisProgress } from '../types/studio'

interface AudioInputPanelProps {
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
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  const tenths = Math.floor((seconds % 1) * 10)
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`
}

export function AudioInputPanel({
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
}: AudioInputPanelProps) {
  const [isDragging, setIsDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null)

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

    // Línea central de reposo
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, h / 2)
    ctx.lineTo(w, h / 2)
    ctx.stroke()

    if (!isRecording || !micTelemetry) return

    const wave = micTelemetry.waveform
    ctx.strokeStyle = '#22d3ee'
    ctx.lineWidth = 2
    ctx.beginPath()
    for (let i = 0; i < wave.length; i++) {
      const x = (i / (wave.length - 1)) * w
      const y = h / 2 + Math.max(-0.92, Math.min(0.92, wave[i] * 2.2)) * (h * 0.44)
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
  }, [isRecording, micTelemetry])

  const handleFileList = (files: FileList | null) => {
    if (!files || files.length === 0) return
    const file = files[0]
    onUploadFile(file)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const levelPercent = micTelemetry
    ? Math.max(0, Math.min(100, ((micTelemetry.db + 60) / 60) * 100))
    : 0

  return (
    <section className="studio-panel rounded-xl p-4 sm:p-5" aria-label="Entrada de audio vocal">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
        <div className="flex items-center gap-2.5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            1. Captura de Voz Principal
          </h2>
          {sourceLabel && !isRecording && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-cyan-500/10 border border-cyan-500/25 text-cyan-300 text-xs font-medium">
              <FileAudio className="w-3.5 h-3.5" />
              <span className="truncate max-w-[200px] sm:max-w-xs">{sourceLabel}</span>
              <span className="font-mono-num text-cyan-200/80">
                ({audioDurationSec.toFixed(1)}s)
              </span>
            </span>
          )}
        </div>

        <button
          id="btn-load-demo-vocal"
          type="button"
          disabled={isRecording || isAnalyzing}
          onClick={onLoadDemoVocal}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700/90 border border-slate-700/80 text-xs font-medium text-amber-300 transition-colors disabled:opacity-40 cursor-pointer"
          title="Sintetiza una melodía vocal realista y la pasa por el detector YIN para probar la app de inmediato"
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          Probar con voz de ejemplo
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Grabación directa con micrófono */}
        <div className="lg:col-span-6 studio-inset rounded-xl p-3.5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-slate-100">
                Micrófono en directo
              </p>
              <p className="text-xs text-slate-400">
                Canta tu melodía limpia a capella (sin pista de fondo)
              </p>
            </div>
            <span
              id="mic-recording-timer"
              className={`font-mono-num text-sm px-2.5 py-1 rounded-md border ${
                isRecording
                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                  : 'bg-slate-900 border-slate-800 text-slate-400'
              }`}
            >
              {isRecording && micTelemetry
                ? formatTimer(micTelemetry.elapsedSec)
                : '00:00.0'}
            </span>
          </div>

          {/* Osciloscopio + medidor de nivel */}
          <div className="space-y-1.5">
            <div className="h-12 w-full rounded-lg bg-[#080a0f] border border-slate-800/90 overflow-hidden relative">
              <canvas
                ref={waveCanvasRef}
                className="w-full h-full block"
                aria-label="Forma de onda del micrófono en vivo"
              />
              {!isRecording && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <span className="text-[11px] text-slate-500">
                    Señal en espera — pulsa Grabar para activar el micrófono
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-400 w-10">Nivel</span>
              <div className="flex-1 h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
                <div
                  className={`h-full transition-all duration-75 rounded-full ${
                    levelPercent > 88
                      ? 'bg-rose-400'
                      : levelPercent > 65
                        ? 'bg-amber-400'
                        : 'bg-cyan-400'
                  }`}
                  style={{ width: `${isRecording ? levelPercent : 0}%` }}
                />
              </div>
              <span className="font-mono-num text-[11px] text-slate-400 w-14 text-right">
                {isRecording && micTelemetry
                  ? `${Math.round(micTelemetry.db)} dB`
                  : '-∞ dB'}
              </span>
            </div>
          </div>

          <div>
            {!isRecording ? (
              <button
                id="btn-start-mic-record"
                type="button"
                disabled={isAnalyzing}
                onClick={onStartRecording}
                className="w-full py-2.5 px-4 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-40 cursor-pointer shadow-sm"
              >
                <Mic className="w-4 h-4" />
                Grabar desde micrófono
              </button>
            ) : (
              <button
                id="btn-stop-mic-record"
                type="button"
                onClick={onStopRecording}
                className="w-full py-2.5 px-4 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer animate-pulse"
              >
                <Square className="w-4 h-4 fill-current" />
                Detener y detectar notas
              </button>
            )}
          </div>
        </div>

        {/* Zona Drag & Drop para subir archivo de audio */}
        <div
          id="audio-dropzone"
          onDragOver={(e) => {
            e.preventDefault()
            if (!isRecording && !isAnalyzing) setIsDragging(true)
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setIsDragging(false)
            if (isRecording || isAnalyzing) return
            handleFileList(e.dataTransfer.files)
          }}
          onClick={() => {
            if (!isRecording && !isAnalyzing) {
              fileInputRef.current?.click()
            }
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !isRecording && !isAnalyzing) {
              e.preventDefault()
              fileInputRef.current?.click()
            }
          }}
          className={`lg:col-span-6 rounded-xl p-4 border border-dashed transition-all flex flex-col items-center justify-center text-center gap-2.5 min-h-[168px] cursor-pointer ${
            isDragging
              ? 'border-cyan-400 bg-cyan-500/10'
              : 'border-slate-700/80 bg-[#0b0d13] hover:border-slate-500 hover:bg-slate-900/60'
          } ${isRecording || isAnalyzing ? 'opacity-50 pointer-events-none' : ''}`}
        >
          <input
            ref={fileInputRef}
            id="input-upload-audio"
            type="file"
            accept=".wav,.mp3,.m4a,.aac,.ogg,.flac,audio/*"
            className="hidden"
            onChange={(e) => handleFileList(e.target.files)}
          />
          <div className="w-10 h-10 rounded-full bg-slate-800/90 border border-slate-700/70 flex items-center justify-center">
            <Upload className="w-4 h-4 text-cyan-400" />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-100">
              Arrastra tu archivo de voz aquí o haz clic para explorar
            </p>
            <p className="text-xs text-slate-400 mt-0.5">
              Formatos compatibles: WAV, MP3, M4A (grabación vocal sin instrumentos)
            </p>
          </div>
        </div>
      </div>

      {/* Estado de carga claro durante análisis DSP */}
      {isAnalyzing && analysisProgress && (
        <div
          id="analysis-progress-banner"
          className="mt-3.5 rounded-lg bg-slate-900/95 border border-cyan-500/30 p-3 flex flex-col gap-2"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 text-cyan-300 font-medium">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {analysisProgress.message}
            </span>
            <span className="font-mono-num text-slate-300">
              {analysisProgress.percent}%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-cyan-400 transition-all duration-150 rounded-full"
              style={{ width: `${analysisProgress.percent}%` }}
            />
          </div>
        </div>
      )}

      {/* Mensaje de error claro si falla micrófono o archivo */}
      {errorMessage && (
        <div
          id="audio-error-alert"
          role="alert"
          className="mt-3.5 rounded-lg bg-rose-950/50 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200"
        >
          {errorMessage}
        </div>
      )}
    </section>
  )
}
