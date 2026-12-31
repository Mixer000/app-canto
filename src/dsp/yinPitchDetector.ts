import type { PitchFrame } from '../types/studio'

const MIN_VOCAL_HZ = 65 // ~C2 (bajo profundo)
const MAX_VOCAL_HZ = 1050 // ~C6 (soprano aguda)
const FRAME_DURATION_SEC = 0.042 // 42 ms (~2.7 periodos a 65 Hz)
const HOP_DURATION_SEC = 0.01 // 10 ms (100 frames por segundo)
const YIN_DEFAULT_THRESHOLD = 0.16

/**
 * Filtro biquad Butterworth de 2º orden (pasa-altos o pasa-bajos) para acondicionar la voz humana
 * eliminando componente DC, golpes de aire graves (< 60 Hz) y sibilancia aguda (> 1400 Hz).
 */
function applyBiquadFilter(
  input: Float32Array,
  sampleRate: number,
  cutoffHz: number,
  type: 'highpass' | 'lowpass',
): Float32Array {
  const output = new Float32Array(input.length)
  const omega = (2 * Math.PI * cutoffHz) / sampleRate
  const sinW = Math.sin(omega)
  const cosW = Math.cos(omega)
  const alpha = sinW / Math.SQRT2 // Q = 1 / sqrt(2) (Butterworth)

  let b0: number
  let b1: number
  let b2: number
  if (type === 'highpass') {
    b0 = (1 + cosW) / 2
    b1 = -(1 + cosW)
    b2 = (1 + cosW) / 2
  } else {
    b0 = (1 - cosW) / 2
    b1 = 1 - cosW
    b2 = (1 - cosW) / 2
  }

  const a0 = 1 + alpha
  const a1 = -2 * cosW
  const a2 = 1 - alpha

  const nb0 = b0 / a0
  const nb1 = b1 / a0
  const nb2 = b2 / a0
  const na1 = a1 / a0
  const na2 = a2 / a0

  let x1 = 0
  let x2 = 0
  let y1 = 0
  let y2 = 0

  for (let i = 0; i < input.length; i++) {
    const x0 = input[i]
    const y0 = nb0 * x0 + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2
    output[i] = y0
    x2 = x1
    x1 = x0
    y2 = y1
    y1 = y0
  }

  return output
}

export function freqToMidiFloat(freqHz: number): number {
  return 69 + 12 * Math.log2(freqHz / 440)
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12)
}

/**
 * Extrae el contorno continuo de frecuencia fundamental (F0) de una señal vocal monofónica
 * utilizando el algoritmo YIN (De Cheveigné & Kawahara) con interpolación parabólica.
 */
export function extractPitchFrames(
  monoSamples: Float32Array,
  sampleRate: number,
  onProgress?: (percent: number) => void,
): PitchFrame[] {
  if (monoSamples.length === 0 || sampleRate <= 0) {
    return []
  }

  // Pre-acondicionamiento vocal: pasa-banda 60 Hz – 1450 Hz para aislar F0 y primeros armónicos
  const hpFiltered = applyBiquadFilter(monoSamples, sampleRate, 60, 'highpass')
  const conditioned = applyBiquadFilter(hpFiltered, sampleRate, 1450, 'lowpass')

  const frameSize = Math.max(256, Math.round(sampleRate * FRAME_DURATION_SEC))
  const hopSize = Math.max(64, Math.round(sampleRate * HOP_DURATION_SEC))
  const tauMin = Math.max(2, Math.floor(sampleRate / MAX_VOCAL_HZ))
  const tauMax = Math.min(Math.floor(frameSize / 2), Math.ceil(sampleRate / MIN_VOCAL_HZ))

  if (conditioned.length < frameSize || tauMax <= tauMin) {
    return []
  }

  const windowSize = frameSize - tauMax
  const diff = new Float32Array(tauMax + 1)
  const cmndf = new Float32Array(tauMax + 1)
  const frames: PitchFrame[] = []

  const totalFrames = Math.floor((conditioned.length - frameSize) / hopSize) + 1
  const progressStep = Math.max(1, Math.floor(totalFrames / 25))

  for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
    const startOffset = frameIdx * hopSize
    // Tiempo centrado en la mitad de la ventana de análisis para alineación exacta con el audio
    const centerTime = (startOffset + windowSize * 0.5) / sampleRate

    // 1. Calcular energía RMS (sobre señal original sin pasa-bajos para medir nivel real) y ZCR
    let sumSq = 0
    let zeroCrossings = 0
    let prevSample = monoSamples[startOffset]
    for (let i = 0; i < frameSize; i++) {
      const raw = monoSamples[startOffset + i]
      sumSq += raw * raw
      if ((raw >= 0 && prevSample < 0) || (raw < 0 && prevSample >= 0)) {
        zeroCrossings++
      }
      prevSample = raw
    }
    const rms = Math.sqrt(sumSq / frameSize)
    const zcrRateHz = (zeroCrossings * sampleRate) / (2 * frameSize)

    // Si la energía es prácticamente nula o es fricativa pura de muy alta frecuencia, ahorrar cómputo YIN
    if (rms < 1e-4 || zcrRateHz > 2800) {
      frames.push({
        time: centerTime,
        freqHz: null,
        midiFloat: null,
        rms,
        confidence: 0,
      })
      if (onProgress && frameIdx % progressStep === 0) {
        onProgress(Math.round((frameIdx / totalFrames) * 100))
      }
      continue
    }

    // 2. Función de diferencia cuadrática YIN: d(tau)
    diff[0] = 0
    for (let tau = 1; tau <= tauMax; tau++) {
      let sum = 0
      for (let i = 0; i < windowSize; i++) {
        const delta = conditioned[startOffset + i] - conditioned[startOffset + i + tau]
        sum += delta * delta
      }
      diff[tau] = sum
    }

    // 3. Cumulative Mean Normalized Difference Function: d'(tau)
    cmndf[0] = 1
    let runningSum = 0
    for (let tau = 1; tau <= tauMax; tau++) {
      runningSum += diff[tau]
      cmndf[tau] = runningSum > 0 ? (diff[tau] * tau) / runningSum : 1
    }

    // 4. Búsqueda del primer mínimo bajo el umbral absoluto (evita errores de sub-octava)
    let bestTau = -1
    for (let tau = tauMin; tau <= tauMax; tau++) {
      if (cmndf[tau] < YIN_DEFAULT_THRESHOLD) {
        while (tau + 1 <= tauMax && cmndf[tau + 1] < cmndf[tau]) {
          tau++
        }
        bestTau = tau
        break
      }
    }

    // Si no bajó de YIN_DEFAULT_THRESHOLD, buscar el mínimo global en rango vocal por si el usuario sube sensibilidad
    if (bestTau === -1) {
      let minVal = Infinity
      let minIdx = -1
      for (let tau = tauMin; tau <= tauMax; tau++) {
        if (cmndf[tau] < minVal) {
          minVal = cmndf[tau]
          minIdx = tau
        }
      }
      if (minIdx !== -1 && minVal < 0.55) {
        bestTau = minIdx
      }
    }

    if (bestTau === -1) {
      frames.push({
        time: centerTime,
        freqHz: null,
        midiFloat: null,
        rms,
        confidence: 0,
      })
    } else {
      // 5. Interpolación parabólica alrededor de bestTau para precisión sub-muestra (< 1 cent)
      let refinedTau = bestTau
      if (bestTau > tauMin && bestTau < tauMax) {
        const s0 = cmndf[bestTau - 1]
        const s1 = cmndf[bestTau]
        const s2 = cmndf[bestTau + 1]
        const denom = 2 * (2 * s1 - s2 - s0)
        if (Math.abs(denom) > 1e-9) {
          const adjustment = (s2 - s0) / denom
          if (Math.abs(adjustment) < 1) {
            refinedTau = bestTau + adjustment
          }
        }
      }

      const freqHz = sampleRate / refinedTau
      const aperiodicity = Math.max(0, Math.min(1, cmndf[bestTau]))
      const confidence = Math.max(0, Math.min(1, 1 - aperiodicity))

      if (freqHz >= MIN_VOCAL_HZ && freqHz <= MAX_VOCAL_HZ && confidence > 0.35) {
        frames.push({
          time: centerTime,
          freqHz,
          midiFloat: freqToMidiFloat(freqHz),
          rms,
          confidence,
        })
      } else {
        frames.push({
          time: centerTime,
          freqHz: null,
          midiFloat: null,
          rms,
          confidence: 0,
        })
      }
    }

    if (onProgress && frameIdx % progressStep === 0) {
      onProgress(Math.round((frameIdx / totalFrames) * 100))
    }
  }

  if (onProgress) {
    onProgress(100)
  }

  return frames
}

/**
 * Mezcla todos los canales de un AudioBuffer a un único Float32Array monofónico.
 */
export function mixAudioBufferToMono(audioBuffer: AudioBuffer): Float32Array {
  const numChannels = audioBuffer.numberOfChannels
  const length = audioBuffer.length
  if (numChannels === 1) {
    return new Float32Array(audioBuffer.getChannelData(0))
  }

  const mono = new Float32Array(length)
  const scale = 1 / numChannels
  for (let ch = 0; ch < numChannels; ch++) {
    const channelData = audioBuffer.getChannelData(ch)
    for (let i = 0; i < length; i++) {
      mono[i] += channelData[i] * scale
    }
  }
  return mono
}
