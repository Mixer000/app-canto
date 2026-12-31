import type { DetectedNote, DetectionSettings, PitchFrame } from '../types/studio'

export const DEFAULT_DETECTION_SETTINGS: DetectionSettings = {
  minConfidence: 0.72,
  minDurationMs: 80,
  mergeGapMs: 60,
  noiseGateDb: -36,
  vibratoToleranceSemitones: 0.68,
}

interface RawSegment {
  startTime: number;
  endTime: number;
  midiSumWeighted: number;
  weightSum: number;
  confidenceSum: number;
  frameCount: number;
  midiRounded: number;
}

function medianOfSorted(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) * 0.5
}

/**
 * Convierte un contorno de frames YIN en una lista limpia y monofónica de notas cantadas,
 * aplicando puerta de ruido adaptativa, estabilización de vibrato, fusión de micro-silencios
 * y filtro de duración mínima para voz humana.
 */
export function segmentPitchFramesToNotes(
  frames: PitchFrame[],
  settings: DetectionSettings = DEFAULT_DETECTION_SETTINGS,
): DetectedNote[] {
  if (frames.length < 2) {
    return []
  }

  const hopSec =
    frames.length > 1 ? Math.max(0.005, frames[1].time - frames[0].time) : 0.01

  // 1. Calcular el percentil 95 de energía RMS para una puerta de ruido adaptativa al volumen del cantante
  const nonZeroRms = frames.map((f) => f.rms).filter((r) => r > 1e-4)
  if (nonZeroRms.length === 0) {
    return []
  }
  nonZeroRms.sort((a, b) => a - b)
  const peakRefRms = nonZeroRms[Math.min(nonZeroRms.length - 1, Math.floor(nonZeroRms.length * 0.95))]
  const rmsGateThreshold = Math.max(
    1.5e-4,
    peakRefRms * Math.pow(10, settings.noiseGateDb / 20),
  )

  // 2. Filtrar frames con voz válida según sensibilidad (minConfidence) y puerta de energía
  const voicedMidi: Array<number | null> = frames.map((frame) => {
    if (
      frame.midiFloat === null ||
      frame.rms < rmsGateThreshold ||
      frame.confidence < settings.minConfidence
    ) {
      return null
    }
    return frame.midiFloat
  })

  // 3. Filtro de mediana deslizante (5 frames = 50 ms) para suprimir saltos espurios de octava en ataques
  const smoothedMidi: Array<number | null> = new Array(frames.length).fill(null)
  const halfWin = 2
  for (let i = 0; i < frames.length; i++) {
    if (voicedMidi[i] === null) continue
    const neighbors: number[] = []
    for (let k = Math.max(0, i - halfWin); k <= Math.min(frames.length - 1, i + halfWin); k++) {
      const val = voicedMidi[k]
      if (val !== null) {
        neighbors.push(val)
      }
    }
    if (neighbors.length >= 2) {
      smoothedMidi[i] = medianOfSorted(neighbors)
    }
  }

  // 4. Segmentación con histéresis anti-vibrato
  const rawSegments: RawSegment[] = []
  let active: RawSegment | null = null
  let pendingTransitionCount = 0

  const finalizeActive = () => {
    if (!active) return
    const meanMidi = active.midiSumWeighted / Math.max(1e-6, active.weightSum)
    active.midiRounded = Math.round(meanMidi)
    rawSegments.push(active)
    active = null
    pendingTransitionCount = 0
  }

  for (let i = 0; i < frames.length; i++) {
    const midiVal = smoothedMidi[i]
    const frame = frames[i]

    if (midiVal === null) {
      finalizeActive()
      continue
    }

    const frameStart = Math.max(0, frame.time - hopSec * 0.5)
    const frameEnd = frame.time + hopSec * 0.5
    const weight = Math.max(0.05, frame.confidence * Math.sqrt(frame.rms))

    if (!active) {
      active = {
        startTime: frameStart,
        endTime: frameEnd,
        midiSumWeighted: midiVal * weight,
        weightSum: weight,
        confidenceSum: frame.confidence,
        frameCount: 1,
        midiRounded: Math.round(midiVal),
      }
      continue
    }

    const currentMean = active.midiSumWeighted / Math.max(1e-6, active.weightSum)
    const diffSemitones = Math.abs(midiVal - currentMean)

    if (diffSemitones <= settings.vibratoToleranceSemitones) {
      // Sigue dentro de la misma nota (incluyendo vibrato natural vocal)
      active.endTime = frameEnd
      active.midiSumWeighted += midiVal * weight
      active.weightSum += weight
      active.confidenceSum += frame.confidence
      active.frameCount += 1
      pendingTransitionCount = 0
    } else {
      // Posible cambio de nota: exigir al menos 2 frames consecutivos fuera de la banda para evitar glissandos de 10 ms
      const nextMidi = i + 1 < frames.length ? smoothedMidi[i + 1] : null
      const nextAlsoMoved =
        nextMidi !== null && Math.abs(nextMidi - currentMean) > settings.vibratoToleranceSemitones

      if (nextAlsoMoved || pendingTransitionCount >= 1) {
        finalizeActive()
        active = {
          startTime: frameStart,
          endTime: frameEnd,
          midiSumWeighted: midiVal * weight,
          weightSum: weight,
          confidenceSum: frame.confidence,
          frameCount: 1,
          midiRounded: Math.round(midiVal),
        }
      } else {
        pendingTransitionCount++
        active.endTime = frameEnd
      }
    }
  }
  finalizeActive()

  if (rawSegments.length === 0) {
    return []
  }

  const mergeGapSec = settings.mergeGapMs / 1000
  const minDurationSec = settings.minDurationMs / 1000

  // Helper de fusión de notas consecutivas con el mismo MIDI separadas por micro-silencios (< mergeGapMs)
  const mergeConsecutiveSameMidi = (segments: RawSegment[]): RawSegment[] => {
    if (segments.length <= 1) return segments
    const merged: RawSegment[] = [{ ...segments[0] }]
    for (let i = 1; i < segments.length; i++) {
      const prev = merged[merged.length - 1]
      const curr = segments[i]
      const gap = curr.startTime - prev.endTime

      if (curr.midiRounded === prev.midiRounded && gap <= mergeGapSec) {
        prev.endTime = Math.max(prev.endTime, curr.endTime)
        prev.midiSumWeighted += curr.midiSumWeighted
        prev.weightSum += curr.weightSum
        prev.confidenceSum += curr.confidenceSum
        prev.frameCount += curr.frameCount
        prev.midiRounded = Math.round(prev.midiSumWeighted / Math.max(1e-6, prev.weightSum))
      } else {
        merged.push({ ...curr })
      }
    }
    return merged
  }

  // 5. Paso 1 de fusión -> descartar micro-ruidos muy breves (< 35 ms) -> Paso 2 de fusión -> filtro final minDurationMs
  const pass1 = mergeConsecutiveSameMidi(rawSegments)
  const withoutGlitches = pass1.filter((seg) => seg.endTime - seg.startTime >= Math.min(0.035, minDurationSec))
  const pass2 = mergeConsecutiveSameMidi(withoutGlitches)
  const validSegments = pass2.filter((seg) => seg.endTime - seg.startTime >= minDurationSec)

  // 6. Forzar salida estrictamente monofónica sin solapamientos y generar IDs deterministas
  const notes: DetectedNote[] = []
  for (let i = 0; i < validSegments.length; i++) {
    const seg = validSegments[i]
    let startTime = seg.startTime
    let endTime = seg.endTime

    if (notes.length > 0) {
      const prev = notes[notes.length - 1]
      const prevEnd = prev.startTime + prev.duration
      if (startTime < prevEnd) {
        startTime = prevEnd
      }
    }

    const duration = endTime - startTime
    if (duration < minDurationSec * 0.8) {
      continue
    }

    const midiFloatMean = seg.midiSumWeighted / Math.max(1e-6, seg.weightSum)
    const confidence = Math.max(0, Math.min(1, seg.confidenceSum / Math.max(1, seg.frameCount)))

    notes.push({
      id: `note_${i}_${Math.round(startTime * 1000)}`,
      midi: seg.midiRounded,
      startTime: Number(startTime.toFixed(4)),
      duration: Number(duration.toFixed(4)),
      confidence: Number(confidence.toFixed(3)),
      midiFloatMean: Number(midiFloatMean.toFixed(3)),
    })
  }

  return notes
}
