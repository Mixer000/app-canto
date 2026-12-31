export interface LiveMicTelemetry {
  /** Nivel RMS normalizado 0..1 */
  rms: number;
  /** Nivel aproximado en dBFS (-60..0) */
  db: number;
  /** Muestras en dominio del tiempo (-1..1) para dibujar la onda en vivo */
  waveform: Float32Array;
  /** Segundos transcurridos de grabación */
  elapsedSec: number;
}

/**
 * Grabador vocal de estudio en el navegador.
 * Desactiva autoGainControl, noiseSuppression y echoCancellation para capturar el canto
 * limpio sin recortes artificiales de colas vocales, y entrega un AudioBuffer decodificado al detener.
 */
export class VocalMicRecorder {
  private stream: MediaStream | null = null
  private mediaRecorder: MediaRecorder | null = null
  private audioCtx: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private sourceNode: MediaStreamAudioSourceNode | null = null
  private chunks: Blob[] = []
  private rafId: number | null = null
  private startPerfMs = 0
  private timeDomainData: Float32Array<ArrayBuffer> = new Float32Array(256)

  async start(onTelemetry: (telemetry: LiveMicTelemetry) => void): Promise<void> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Tu navegador no soporta acceso al micrófono (getUserMedia).')
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1,
        },
      })
    } catch {
      // Fallback con constraints simples por compatibilidad con dispositivos móviles estrictos
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    }

    this.audioCtx = new AudioContext()
    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume()
    }

    this.sourceNode = this.audioCtx.createMediaStreamSource(this.stream)
    this.analyser = this.audioCtx.createAnalyser()
    this.analyser.fftSize = 512
    this.analyser.smoothingTimeConstant = 0.4
    this.sourceNode.connect(this.analyser)
    this.timeDomainData = new Float32Array(this.analyser.fftSize)

    const preferredMimeTypes = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4',
      'audio/ogg;codecs=opus',
    ]
    const selectedMime = preferredMimeTypes.find((mime) =>
      typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime),
    )

    this.chunks = []
    this.mediaRecorder = selectedMime
      ? new MediaRecorder(this.stream, { mimeType: selectedMime })
      : new MediaRecorder(this.stream)

    this.mediaRecorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data)
      }
    }

    this.startPerfMs = performance.now()
    this.mediaRecorder.start(100)

    const tick = () => {
      if (!this.analyser) return
      this.analyser.getFloatTimeDomainData(this.timeDomainData)
      let sumSq = 0
      for (let i = 0; i < this.timeDomainData.length; i++) {
        const s = this.timeDomainData[i]
        sumSq += s * s
      }
      const rms = Math.sqrt(sumSq / this.timeDomainData.length)
      const db = Math.max(-60, Math.min(0, 20 * Math.log10(Math.max(1e-4, rms))))
      const elapsedSec = (performance.now() - this.startPerfMs) / 1000

      // Enviar copia de 128 puntos diezmados para renderizado ligero en Canvas
      const downsampled = new Float32Array(128)
      const step = Math.floor(this.timeDomainData.length / 128)
      for (let i = 0; i < 128; i++) {
        downsampled[i] = this.timeDomainData[i * step]
      }

      onTelemetry({
        rms,
        db,
        waveform: downsampled,
        elapsedSec,
      })

      this.rafId = requestAnimationFrame(tick)
    }

    this.rafId = requestAnimationFrame(tick)
  }

  async stop(decodeContext: BaseAudioContext): Promise<AudioBuffer> {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }

    const recorder = this.mediaRecorder
    if (!recorder) {
      this.cleanup()
      throw new Error('No hay una grabación activa.')
    }

    const audioBlob = await new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        const mimeType = recorder.mimeType || 'audio/webm'
        resolve(new Blob(this.chunks, { type: mimeType }))
      }
      recorder.onerror = () => {
        reject(new Error('Error al finalizar la captura del micrófono.'))
      }
      if (recorder.state !== 'inactive') {
        recorder.stop()
      } else {
        resolve(new Blob(this.chunks, { type: recorder.mimeType || 'audio/webm' }))
      }
    })

    this.cleanup()

    if (audioBlob.size === 0) {
      throw new Error('La grabación está vacía. Verifica los permisos de tu micrófono.')
    }

    const arrayBuffer = await audioBlob.arrayBuffer()
    return await decodeContext.decodeAudioData(arrayBuffer)
  }

  cancel(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      this.mediaRecorder.stop()
    }
    this.cleanup()
  }

  private cleanup(): void {
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect()
      } catch {
        // ignore
      }
      this.sourceNode = null
    }
    this.analyser = null
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop()
      }
      this.stream = null
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {})
      this.audioCtx = null
    }
    this.mediaRecorder = null
    this.chunks = []
  }
}
