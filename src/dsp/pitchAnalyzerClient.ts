import type { PitchFrame } from '../types/studio'
import type { PitchWorkerRequest, PitchWorkerResponse } from './pitchWorker'
import { extractPitchFrames, mixAudioBufferToMono } from './yinPitchDetector'

let requestCounter = 0

/**
 * Ejecuta el detector YIN en un Web Worker dedicado para mantener la UI fluida a 60fps.
 * Si el entorno no soporta Workers (ej. tests), hace fallback transparente en el hilo actual.
 */
export async function analyzeAudioBufferPitch(
  audioBuffer: AudioBuffer,
  onProgress?: (percent: number) => void,
): Promise<PitchFrame[]> {
  const monoSamples = mixAudioBufferToMono(audioBuffer)
  const sampleRate = audioBuffer.sampleRate

  if (typeof Worker === 'undefined') {
    return extractPitchFrames(monoSamples, sampleRate, onProgress)
  }

  return new Promise<PitchFrame[]>((resolve, reject) => {
    let worker: Worker
    try {
      worker = new Worker(new URL('./pitchWorker.ts', import.meta.url), {
        type: 'module',
      })
    } catch {
      // Fallback directo si falla la instanciación del módulo Worker
      try {
        const frames = extractPitchFrames(monoSamples, sampleRate, onProgress)
        resolve(frames)
      } catch (e) {
        reject(e)
      }
      return
    }

    const reqId = ++requestCounter

    worker.onmessage = (event: MessageEvent<PitchWorkerResponse>) => {
      const msg = event.data
      if (msg.id !== reqId) return

      if (msg.type === 'progress') {
        onProgress?.(msg.percent)
      } else if (msg.type === 'result') {
        worker.terminate()
        resolve(msg.frames)
      } else if (msg.type === 'error') {
        worker.terminate()
        reject(new Error(msg.error))
      }
    }

    worker.onerror = (err) => {
      worker.terminate()
      try {
        const fallbackCopy = mixAudioBufferToMono(audioBuffer)
        const frames = extractPitchFrames(fallbackCopy, sampleRate, onProgress)
        resolve(frames)
      } catch {
        reject(new Error(err.message || 'Error en el Worker de detección vocal'))
      }
    }

    const transferableSamples = new Float32Array(monoSamples)
    const request: PitchWorkerRequest = {
      id: reqId,
      monoSamples: transferableSamples,
      sampleRate,
    }
    worker.postMessage(request, [transferableSamples.buffer])
  })
}
