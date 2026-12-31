import type {
  DetectedNote,
  KeyEstimationResult,
  KeySignature,
  PitchClass,
  ScaleMode,
} from '../types/studio'
import { ALL_PITCH_CLASSES, getScalePitchClasses } from './theory'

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

function computeCadenceAnchorScore(
  notes: DetectedNote[],
  root: PitchClass,
  mode: ScaleMode,
): number {
  const firstPc = ((notes[0].midi % 12) + 12) % 12
  const lastNote = notes[notes.length - 1]
  const lastPc = ((lastNote.midi % 12) + 12) % 12

  // Encontrar también la nota de mayor duración en la frase
  let longestNote = notes[0]
  for (const n of notes) {
    if (n.duration > longestNote.duration) {
      longestNote = n
    }
  }
  const longestPc = ((longestNote.midi % 12) + 12) % 12

  const thirdPc = (root + (mode === 'major' ? 4 : 3)) % 12
  const fifthPc = (root + 7) % 12

  let score = 0
  // En melodías vocales, la nota final de frase resuelve con mucha frecuencia en la tónica (o tríada tónica)
  if (lastPc === root) score += 0.6
  else if (lastPc === thirdPc || lastPc === fifthPc) score += 0.25

  // Nota inicial de frase en tónica o dominante/mediante
  if (firstPc === root) score += 0.25
  else if (firstPc === fifthPc || firstPc === thirdPc) score += 0.12

  // Nota más larga sostenida en tónica
  if (longestPc === root) score += 0.15

  return Math.min(1, score)
}

/**
 * Estima automáticamente la tónica (0..11) y el modo (Mayor / Menor natural) de una canción cantada
 * combinando:
 * 1. Correlación de Krumhansl-Schmuckler ponderada por duración y confianza.
 * 2. Cobertura diatónica de las 7 notas de la escala candidata.
 * 3. Resolución cadencial melódica (nota final, inicial y nota de reposo más larga) para distinguir
 *    con alta precisión entre tonalidades relativas (ej. Do Mayor vs La Menor, Sol Mayor vs Mi Menor).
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
  let totalWeight = 0

  for (let i = 0; i < notes.length; i++) {
    const note = notes[i]
    const pc = ((note.midi % 12) + 12) % 12
    const cadenceBoost = i === notes.length - 1 ? 1.3 : i === 0 ? 1.12 : 1.0
    const w = note.duration * Math.max(0.4, note.confidence) * cadenceBoost
    pitchClassWeights[pc] += w
    totalWeight += w
  }

  const candidates: Array<{ key: KeySignature; correlation: number }> = []

  for (const root of ALL_PITCH_CLASSES) {
    const rotated = new Array<number>(12)
    for (let i = 0; i < 12; i++) {
      rotated[i] = pitchClassWeights[(root + i) % 12]
    }

    for (const mode of ['major', 'minor'] as ScaleMode[]) {
      const profile = mode === 'major' ? KS_MAJOR_PROFILE : KS_MINOR_PROFILE
      const ksCorr = Math.max(0, pearsonCorrelation(rotated, profile))

      const candidateKey: KeySignature = { root, mode }
      const scalePcs = getScalePitchClasses(candidateKey)
      let inScaleWeight = 0
      for (const pc of scalePcs) {
        inScaleWeight += pitchClassWeights[pc]
      }
      const diatonicCoverage =
        totalWeight > 0 ? inScaleWeight / totalWeight : 0
      const cadenceScore = computeCadenceAnchorScore(notes, root, mode)

      // Puntuación combinada normalizada 0..1
      const combinedScore =
        ksCorr * 0.56 + diatonicCoverage * 0.28 + cadenceScore * 0.16

      candidates.push({
        key: candidateKey,
        correlation: combinedScore,
      })
    }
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
