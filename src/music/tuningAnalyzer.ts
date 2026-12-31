import type {
  DetectedNote,
  KeyEstimationResult,
  KeySignature,
  NotationSystem,
  NoteTuningDiagnostic,
  PitchFrame,
  TuningImprovementTip,
  TuningIssueType,
  VocalTuningReport,
} from '../types/studio'
import {
  formatKeySignature,
  formatMidiNoteName,
  isMidiInScale,
  snapMidiToScale,
} from './theory'

const FLAT_THRESHOLD_CENTS = -18
const SHARP_THRESHOLD_CENTS = 18
const UNSTABLE_SPREAD_CENTS = 34
const END_DROP_CENTS = -24

function mean(values: number[]): number {
  if (values.length === 0) return 0
  let sum = 0
  for (const v of values) sum += v
  return sum / values.length
}

function stdDev(values: number[], avg: number): number {
  if (values.length < 2) return 0
  let sq = 0
  for (const v of values) {
    const d = v - avg
    sq += d * d
  }
  return Math.sqrt(sq / values.length)
}

/**
 * Analiza la afinación vocal nota por nota frente a la escala elegida (activeKey)
 * y al contorno continuo F0 (pitchFrames), detectando notas fuera de escala,
 * tendencias caladas (bajas), subidas (altas), caídas de aire al final de frase
 * o desajuste entre la escala puesta por el usuario y lo que realmente cantó.
 */
export function analyzeVocalTuning(
  leadNotes: DetectedNote[],
  pitchFrames: PitchFrame[],
  activeKey: KeySignature,
  estimatedKey: KeyEstimationResult | null,
  notation: NotationSystem,
): VocalTuningReport {
  const keyName = formatKeySignature(activeKey, notation)

  if (leadNotes.length === 0) {
    return {
      overallScore: 100,
      totalNotes: 0,
      sungNotesCount: 0,
      inScaleCount: 0,
      outOfScaleCount: 0,
      flatNotesCount: 0,
      sharpNotesCount: 0,
      unstableNotesCount: 0,
      meanCentsOffset: 0,
      scaleMismatchWarning: false,
      recommendedKey: null,
      headline: 'Sin notas para evaluar todavía',
      summary:
        'Graba una melodía o escribe notas en el Piano Roll para analizar la afinación en la escala.',
      tips: [],
      noteDiagnostics: {},
      flaggedNotes: [],
    }
  }

  const noteDiagnostics: Record<string, NoteTuningDiagnostic> = {}
  const flaggedNotes: NoteTuningDiagnostic[] = []

  let inScaleCount = 0
  let outOfScaleCount = 0
  let flatNotesCount = 0
  let sharpNotesCount = 0
  let unstableNotesCount = 0
  let endDropNotesCount = 0
  let sungNotesCount = 0

  let weightedCentsSum = 0
  let sungDurationSum = 0
  let weightedScoreSum = 0
  let totalDurationSum = 0
  let outOfScaleDurationSum = 0

  for (const note of leadNotes) {
    const isManualNote = note.source === 'manual'
    const wasEditedPitch =
      note.originalMidi !== undefined && note.originalMidi !== note.midi
    const inChosenScale = isMidiInScale(note.midi, activeKey)
    const nearestScaleMidi = snapMidiToScale(
      note.midi,
      wasEditedPitch || isManualNote ? note.midi : note.midiFloatMean,
      activeKey,
    )

    if (inChosenScale) {
      inScaleCount++
    } else {
      outOfScaleCount++
      outOfScaleDurationSum += note.duration
    }

    const noteName = formatMidiNoteName(note.midi, notation, activeKey, true)
    const targetName = formatMidiNoteName(
      nearestScaleMidi,
      notation,
      activeKey,
      true,
    )

    let centsOffset: number | null = null
    let endDriftCents: number | null = null
    let spreadCents: number | null = null

    if (!isManualNote && !wasEditedPitch) {
      sungNotesCount++
      centsOffset = Math.max(
        -50,
        Math.min(50, Math.round((note.midiFloatMean - note.midi) * 100)),
      )
      weightedCentsSum += centsOffset * note.duration
      sungDurationSum += note.duration

      // Extraer frames YIN internos de esta nota para medir estabilidad y caída de apoyo
      if (pitchFrames.length > 0 && note.duration >= 0.14) {
        const margin = Math.min(0.025, note.duration * 0.12)
        const t0 = note.startTime + margin
        const t1 = note.startTime + note.duration - margin
        const noteMidis: number[] = []
        for (let i = 0; i < pitchFrames.length; i++) {
          const f = pitchFrames[i]
          if (f.time < t0) continue
          if (f.time > t1) break
          if (
            f.midiFloat !== null &&
            f.confidence >= 0.55 &&
            Math.abs(f.midiFloat - note.midi) <= 1.2
          ) {
            noteMidis.push(f.midiFloat)
          }
        }

        if (noteMidis.length >= 6) {
          const avgMidi = mean(noteMidis)
          spreadCents = Math.round(stdDev(noteMidis, avgMidi) * 100)

          const third = Math.max(2, Math.floor(noteMidis.length / 3))
          const midSlice = noteMidis.slice(third, third * 2)
          const endSlice = noteMidis.slice(noteMidis.length - third)
          if (midSlice.length > 0 && endSlice.length > 0) {
            endDriftCents = Math.round((mean(endSlice) - mean(midSlice)) * 100)
            if (endDriftCents <= END_DROP_CENTS) {
              endDropNotesCount++
            }
          }
        }
      }
    }

    let issueType: TuningIssueType = 'ok'
    let label = 'Afinada en escala'
    let advice = `La nota ${noteName} está dentro de ${keyName}.`

    if (!inChosenScale) {
      issueType = 'out_of_scale'
      const semitoneDiff = nearestScaleMidi - note.midi
      const dirWord = semitoneDiff > 0 ? 'subir' : 'bajar'
      label = `Fuera de ${keyName} → ${targetName}`
      advice = isManualNote
        ? `${noteName} no pertenece a ${keyName}. Cámbiala a ${targetName} (${dirWord} ${Math.abs(semitoneDiff)} semitono) para mantener armonía diatónica pura.`
        : `Cantaste ${noteName}, que está fuera de ${keyName}. Deberías ${dirWord} ${Math.abs(semitoneDiff)} semitono hacia ${targetName} (o revisar si tu canción está en otra escala).`
    } else if (centsOffset !== null && centsOffset <= FLAT_THRESHOLD_CENTS) {
      issueType = 'flat'
      flatNotesCount++
      label = `Baja / calada (${centsOffset} ct)`
      advice =
        endDriftCents !== null && endDriftCents <= END_DROP_CENTS
          ? `${noteName} empieza cerca pero cae ${Math.abs(endDriftCents)} cents al final. Mantén el apoyo abdominal y el flujo de aire hasta terminar la nota.`
          : `${noteName} quedó ${Math.abs(centsOffset)} cents por debajo del centro. Eleva suavemente el paladar blando y piensa la nota desde arriba al entrar.`
    } else if (centsOffset !== null && centsOffset >= SHARP_THRESHOLD_CENTS) {
      issueType = 'sharp'
      sharpNotesCount++
      label = `Alta / subida (+${centsOffset} ct)`
      advice = `${noteName} quedó +${centsOffset} cents por encima del centro. Relaja mandíbula y cuello y evita empujar con exceso de aire.`
    } else if (
      (spreadCents !== null && spreadCents >= UNSTABLE_SPREAD_CENTS) ||
      (endDriftCents !== null && endDriftCents <= -28)
    ) {
      issueType = 'unstable'
      unstableNotesCount++
      label =
        endDriftCents !== null && endDriftCents <= -28
          ? `Se cae al final (${endDriftCents} ct)`
          : `Oscilación (±${spreadCents} ct)`
      advice = `La altura de ${noteName} oscila o cae al sostenerla. Practica sostener esta nota con aire constante escuchando el piano guía.`
    }

    // Puntaje individual de la nota (0..100)
    let noteScore = 100
    if (!inChosenScale) {
      noteScore = 25
    } else if (centsOffset !== null) {
      const absCents = Math.abs(centsOffset)
      const centsPenalty = Math.max(0, (absCents - 5) * 1.15)
      const stabilityPenalty =
        spreadCents !== null && spreadCents > 26
          ? Math.min(18, (spreadCents - 26) * 0.7)
          : 0
      noteScore = Math.max(42, Math.min(100, 100 - centsPenalty - stabilityPenalty))
    }

    weightedScoreSum += noteScore * note.duration
    totalDurationSum += note.duration

    const diag: NoteTuningDiagnostic = {
      noteId: note.id,
      startTime: note.startTime,
      duration: note.duration,
      midi: note.midi,
      isManualNote,
      wasEditedPitch,
      inChosenScale,
      nearestScaleMidi,
      centsOffset,
      endDriftCents,
      spreadCents,
      issueType,
      label,
      advice,
    }

    noteDiagnostics[note.id] = diag
    if (issueType !== 'ok') {
      flaggedNotes.push(diag)
    }
  }

  const overallScore =
    totalDurationSum > 0
      ? Math.max(0, Math.min(100, Math.round(weightedScoreSum / totalDurationSum)))
      : 100

  const meanCentsOffset =
    sungDurationSum > 0 ? Math.round(weightedCentsSum / sungDurationSum) : 0

  // Verificar si la escala elegida contradice claramente las notas cantadas
  const outOfScaleRatio =
    totalDurationSum > 0 ? outOfScaleDurationSum / totalDurationSum : 0

  let recommendedKey: KeySignature | null = null
  let scaleMismatchWarning = false

  if (
    estimatedKey &&
    (estimatedKey.key.root !== activeKey.root ||
      estimatedKey.key.mode !== activeKey.mode)
  ) {
    const inEstimatedCount = leadNotes.filter((n) =>
      isMidiInScale(n.midi, estimatedKey.key),
    ).length

    if (
      (outOfScaleRatio >= 0.28 || outOfScaleCount >= 2) &&
      inEstimatedCount > inScaleCount
    ) {
      scaleMismatchWarning = true
      recommendedKey = estimatedKey.key
    }
  } else if (outOfScaleRatio >= 0.35 && outOfScaleCount >= 2) {
    scaleMismatchWarning = true
  }

  // Construir recomendaciones accionables ("Cómo mejorarlo")
  const tips: TuningImprovementTip[] = []

  if (scaleMismatchWarning && recommendedKey) {
    const recName = formatKeySignature(recommendedKey, notation)
    tips.push({
      id: 'tip-scale-mismatch',
      title: `La escala elegida (${keyName}) no coincide con lo que cantaste`,
      detail: `${outOfScaleCount} de ${leadNotes.length} notas caen fuera de ${keyName}, pero encajan mucho mejor en ${recName}. Si buscabas cantar en ${keyName}, escucha primero su acorde base para ubicar tu oído; si no sabías el tono, cambia la escala a ${recName}.`,
      actionLabel: `Cambiar escala a ${recName}`,
      actionType: 'switch_recommended_key',
    })
  }

  if (outOfScaleCount > 0) {
    tips.push({
      id: 'tip-out-of-scale',
      title:
        outOfScaleCount === 1
          ? `Tienes 1 nota fuera de la escala de ${keyName}`
          : `Tienes ${outOfScaleCount} notas fuera de la escala de ${keyName}`,
      detail:
        'En el Piano Roll verás marcadas en rosado las notas que se salieron de la escala. Puedes arrastrarlas al grado correcto para escuchar cómo debe sonar, o corregirlas con un clic y practicar encima con el piano guía.',
      actionLabel: `Afinar ${outOfScaleCount === 1 ? 'nota' : `${outOfScaleCount} notas`} a ${keyName}`,
      actionType: 'snap_all_to_scale',
    })
  }

  if (flatNotesCount > 0 || meanCentsOffset <= -12) {
    tips.push({
      id: 'tip-flat-support',
      title:
        endDropNotesCount > 0
          ? 'Tus notas tienden a calarse (bajarse) al final de las frases'
          : 'Tendencia ligeramente baja (calada) en la afinación',
      detail:
        'Respira bajo hacia las costillas antes de la frase, mantén un sostén abdominal firme hasta cortar la sílaba y levanta ligeramente el paladar blando (como inicio de bostezo) junto con los pómulos para que la nota no pierda altura.',
      actionLabel: 'Practicar lento (0.75x) con Piano Guía',
      actionType: 'enable_tuning_guide',
    })
  }

  if (sharpNotesCount > 0 || meanCentsOffset >= 12) {
    tips.push({
      id: 'tip-sharp-relax',
      title: 'Algunas notas están subidas (+cents por encima del tono)',
      detail:
        'Cantar pasado hacia arriba suele venir de exceso de empuje de aire o tensión en cuello y mandíbula al buscar notas agudas. Baja un 15% el volumen vocal, suelta la mandíbula y deja que la nota resuene sin forzar la garganta.',
      actionLabel: 'Escuchar acorde de referencia',
      actionType: 'audition_tonic',
    })
  }

  if (unstableNotesCount > 0 && tips.length < 4) {
    tips.push({
      id: 'tip-stability',
      title: 'Mejora la estabilidad en notas largas',
      detail:
        'Piensa la altura exacta un instante antes de atacar la vocal para no entrar deslizando desde abajo ("scooping") y dosifica el aire como un hilo continuo.',
      actionLabel: 'Activar Piano — Voz principal',
      actionType: 'enable_tuning_guide',
    })
  }

  if (tips.length === 0) {
    tips.push({
      id: 'tip-great-tuning',
      title: '¡Excelente afinación dentro de la escala!',
      detail: `Tus notas están centradas y respetan la escala de ${keyName}. Prueba silenciar tu voz y cantar encima de la segunda voz del piano a velocidad normal.`,
    })
  }

  // Titular y resumen claros
  let headline = `Afinación sólida en ${keyName} (${overallScore}%)`
  let summary = `De ${leadNotes.length} notas, ${inScaleCount} están dentro de ${keyName}.`

  if (scaleMismatchWarning) {
    headline = `Desajuste con la escala ${keyName} (${overallScore}%)`
    summary = recommendedKey
      ? `Varias notas chocan con ${keyName}. Tu melodía suena más cercana a ${formatKeySignature(recommendedKey, notation)}.`
      : `${outOfScaleCount} de ${leadNotes.length} notas se salen de ${keyName}. Escucha el acorde base y revisa las notas marcadas.`
  } else if (outOfScaleCount > 0) {
    headline = `Atención: ${outOfScaleCount} ${outOfScaleCount === 1 ? 'nota fuera' : 'notas fuera'} de ${keyName} (${overallScore}%)`
    summary = `Revisa las notas resaltadas en rosado para ajustar tu entonación a la escala elegida.`
  } else if (flatNotesCount + sharpNotesCount + unstableNotesCount > 0) {
    const microCount = flatNotesCount + sharpNotesCount + unstableNotesCount
    headline = `En escala ${keyName}, con ${microCount} ${microCount === 1 ? 'nota' : 'notas'} por centrar (${overallScore}%)`
    summary = `Elegiste las notas correctas de la escala, pero conviene pulir pequeños desvíos de afinación (${meanCentsOffset > 0 ? `+${meanCentsOffset}` : meanCentsOffset} ct promedio).`
  }

  return {
    overallScore,
    totalNotes: leadNotes.length,
    sungNotesCount,
    inScaleCount,
    outOfScaleCount,
    flatNotesCount,
    sharpNotesCount,
    unstableNotesCount,
    meanCentsOffset,
    scaleMismatchWarning,
    recommendedKey,
    headline,
    summary,
    tips,
    noteDiagnostics,
    flaggedNotes,
  }
}
