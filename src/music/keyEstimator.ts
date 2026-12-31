import type {
  DetectedNote,
  KeyEstimationResult,
  KeySignature,
  PitchClass,
} from '../types/studio'
import { ALL_PITCH_CLASSES } from './theory'

/**
 * Perfiles cognitivos de estabilidad tonal de Krumhansl-Schmuckler (Krumhansl, 1990)
 * para las 12 clases de altura relativas a la tónica.
 */
const KS_MAJOR_PROFILE = [
  6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88,
] as const

const KS_MINOR_PROFILE = [
  6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17,
] as const

function pearsonCorrelation(x: readonly number[], y: readonly number[]): number {
  const n = x.length
  let sumX = 0
  let sumY = 0
  for (let i = 0; i < n; i++) {
    sumX += x[i]
    sumY += y[i]
  }
  const meanX = sumX / n
  const meanY = sumY / n

  let num = 0
  let denX = 0
  let denY = 0
  for (let i = 0; i < n; i++) {
    const dx = x[i] - meanX
    const dy = y[i] - meanY
    num += dx * dy
    denX += dx * dx
    denY += dy * dy
  }

  const denom = Math.sqrt(denX * denY)
  if (denom < 1e-12) return 0
  return num / denom
}

/**
 * Estima la tonalidad (tónica + modo Mayor / Menor natural) de una melodía cantada
 * correlacionando el histograma de duraciones ponderadas por confianza con los 24 perfiles
 * de Krumhansl-Schmuckler, con un ligero refuerzo musical a la nota inicial y final de frase.
 */
export function estimateKeyKrumhanslSchmuckler(
  notes: DetectedNote[],
): KeyEstimationResult {
  if (notes.length === 0) {
    const fallbackKey: KeySignature = { root: 0, mode: 'major' }
    return {
      key: fallbackKey,
      correlation: 0,
      alternatives: [{ key: fallbackKey, correlation: 0 }],
    }
  }

  const pitchClassWeights = new Array<number>(12).fill(0)

  for (let i = 0; i < notes.length; i++) {
    const note = notes[i]
    const pc = ((note.midi % 12) + 12) % 12
    // Ponderar por duración * confianza; ligero peso extra a la nota final de reposo cadencial
    const cadenceBoost = i === notes.length - 1 ? 1.25 : i === 0 ? 1.1 : 1.0
    pitchClassWeights[pc] += note.duration * Math.max(0.4, note.confidence) * cadenceBoost
  }

  const candidates: Array<{ key: KeySignature; correlation: number }> = []

  for (const root of ALL_PITCH_CLASSES) {
    // Rotar el histograma para que índice 0 corresponda a `root`
    const rotated = new Array<number>(12)
    for (let i = 0; i < 12; i++) {
      rotated[i] = pitchClassWeights[(root + i) % 12]
    }

    const majorCorr = pearsonCorrelation(rotated, KS_MAJOR_PROFILE)
    const minorCorr = pearsonCorrelation(rotated, KS_MINOR_PROFILE)

    candidates.push({
      key: { root: root as PitchClass, mode: 'major' },
      correlation: majorCorr,
    })
    candidates.push({
      key: { root: root as PitchClass, mode: 'minor' },
      correlation: minorCorr,
    })
  }

  candidates.sort((a, b) => b.correlation - a.correlation)
  const best = candidates[0]

  return {
    key: best.key,
    correlation: Number(Math.max(0, Math.min(1, best.correlation)).toFixed(3)),
    alternatives: candidates.slice(0, 3).map((c) => ({
      key: c.key,
      correlation: Number(Math.max(0, Math.min(1, c.correlation)).toFixed(3)),
    })),
  }
}
