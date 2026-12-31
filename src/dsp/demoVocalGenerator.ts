import { midiToFreq } from './yinPitchDetector'

interface DemoPhraseNote {
  midi: number;
  startSec: number;
  durationSec: number;
}

/**
 * Sintetiza una frase vocal a capella realista con pulso glotal + vibrato humano (5.3 Hz)
 * + banco de 3 resonadores de formantes vocálicos (/a/ abierta cálida) en Sol Mayor (G Major).
 *
 * Se devuelve como PCM puro para pasar exactamente por el mismo pipeline DSP YIN y Krumhansl-Schmuckler
 * que cualquier grabación real de micrófono.
 */
export function generateDemoVocalPcm(sampleRate = 44100): Float32Array {
  // Melodía expresiva en Sol Mayor (G Major: Sol4 - La4 - Si4 - Re5 - Do5 - Si4 - La4 - Sol4)
  const melody: DemoPhraseNote[] = [
    { midi: 67, startSec: 0.25, durationSec: 0.52 }, // Sol4 (G4)
    { midi: 69, startSec: 0.82, durationSec: 0.52 }, // La4  (A4)
    { midi: 71, startSec: 1.39, durationSec: 0.78 }, // Si4  (B4)
    { midi: 74, startSec: 2.24, durationSec: 0.65 }, // Re5  (D5)
    { midi: 72, startSec: 2.94, durationSec: 0.55 }, // Do5  (C5)
    { midi: 71, startSec: 3.54, durationSec: 0.55 }, // Si4  (B4)
    { midi: 69, startSec: 4.14, durationSec: 0.62 }, // La4  (A4)
    { midi: 67, startSec: 4.82, durationSec: 1.05 }, // Sol4 (G4)
  ]

  const totalDurationSec = 6.2
  const totalSamples = Math.round(totalDurationSec * sampleRate)
  const glottalSignal = new Float32Array(totalSamples)

  let phase = 0

  for (const note of melody) {
    const startSample = Math.round(note.startSec * sampleRate)
    const endSample = Math.min(
      totalSamples,
      Math.round((note.startSec + note.durationSec) * sampleRate),
    )
    const baseFreq = midiToFreq(note.midi)
    const noteLenSamples = endSample - startSample

    for (let i = startSample; i < endSample; i++) {
      const localIdx = i - startSample
      const localTime = localIdx / sampleRate

      // Vibrato progresivo natural: entra tras 140 ms con ±0.22 semitonos a 5.3 Hz
      const vibratoDepth = Math.min(1, Math.max(0, (localTime - 0.14) / 0.22)) * 0.22
      const instantMidi =
        note.midi + vibratoDepth * Math.sin(2 * Math.PI * 5.3 * localTime)
      const instantFreq = baseFreq * Math.pow(2, (instantMidi - note.midi) / 12)

      phase += instantFreq / sampleRate
      if (phase >= 1) phase -= 1

      // Pulso glotal de Rosenberg (apertura suave 45%, cierre rápido 18% -> rico en armónicos vocales)
      let pulse = 0
      if (phase < 0.45) {
        pulse = 0.5 * (1 - Math.cos((Math.PI * phase) / 0.45))
      } else if (phase < 0.63) {
        pulse = Math.cos((Math.PI * (phase - 0.45)) / (2 * 0.18))
      }

      // Envolvente ADSR vocal suave
      const attackSamples = Math.min(noteLenSamples * 0.25, 0.045 * sampleRate)
      const releaseSamples = Math.min(noteLenSamples * 0.3, 0.075 * sampleRate)
      let env = 1
      if (localIdx < attackSamples) {
        env = localIdx / Math.max(1, attackSamples)
      } else if (localIdx > noteLenSamples - releaseSamples) {
        env = (noteLenSamples - localIdx) / Math.max(1, releaseSamples)
      }

      // Ligera aspiración (breathiness) humana
      const breath = (Math.random() * 2 - 1) * 0.012 * env
      glottalSignal[i] += (pulse - 0.28) * env * 0.65 + breath
    }
  }

  // Banco paralelo de 3 resonadores de formantes para vocal /a/ (F1=750Hz, F2=1180Hz, F3=2600Hz)
  const applyFormantResonator = (
    input: Float32Array,
    centerHz: number,
    bandwidthHz: number,
    gain: number,
  ): Float32Array => {
    const out = new Float32Array(input.length)
    const r = Math.exp((-Math.PI * bandwidthHz) / sampleRate)
    const theta = (2 * Math.PI * centerHz) / sampleRate
    const a1 = -2 * r * Math.cos(theta)
    const a2 = r * r
    const b0 = (1 - r) * Math.sqrt(1 - 2 * r * Math.cos(2 * theta) + r * r)

    let y1 = 0
    let y2 = 0
    for (let i = 0; i < input.length; i++) {
      const y0 = b0 * input[i] - a1 * y1 - a2 * y2
      out[i] = y0 * gain
      y2 = y1
      y1 = y0
    }
    return out
  }

  const f1 = applyFormantResonator(glottalSignal, 750, 90, 1.0)
  const f2 = applyFormantResonator(glottalSignal, 1180, 110, 0.58)
  const f3 = applyFormantResonator(glottalSignal, 2600, 150, 0.22)

  const output = new Float32Array(totalSamples)
  let peak = 1e-4
  for (let i = 0; i < totalSamples; i++) {
    // Mezclar fundamental glotal directa + formantes resonantes para timbre cálido y F0 nítida
    const sample = glottalSignal[i] * 0.42 + f1[i] + f2[i] + f3[i]
    output[i] = sample
    if (Math.abs(sample) > peak) {
      peak = Math.abs(sample)
    }
  }

  const norm = 0.82 / peak
  for (let i = 0; i < totalSamples; i++) {
    output[i] *= norm
  }

  return output
}

export function createDemoVocalAudioBuffer(
  audioContext: BaseAudioContext,
): AudioBuffer {
  const sampleRate = audioContext.sampleRate
  const pcm = generateDemoVocalPcm(sampleRate)
  const buffer = audioContext.createBuffer(1, pcm.length, sampleRate)
  buffer.copyToChannel(new Float32Array(pcm), 0)
  return buffer
}
