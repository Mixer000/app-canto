import type {
  DetectedNote,
  HarmonyIntervalType,
  HarmonyNote,
  KeySignature,
  NotationSystem,
  PitchClass,
} from '../types/studio'

export const MAJOR_SCALE_INTERVALS = [0, 2, 4, 5, 7, 9, 11] as const
export const NATURAL_MINOR_SCALE_INTERVALS = [0, 2, 3, 5, 7, 8, 10] as const

/** Jerarquía de estabilidad tonal por grado de la escala (0..6) para desempatar cromatismos equidistantes */
const DEGREE_STABILITY_WEIGHT = [7, 3, 5, 4, 6, 2, 1] as const

const TONE_SHARP_NAMES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const

const AMERICAN_SHARP_NAMES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const

const AMERICAN_FLAT_NAMES = [
  'C',
  'Db',
  'D',
  'Eb',
  'E',
  'F',
  'Gb',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
] as const

const LATIN_SHARP_NAMES = [
  'Do',
  'Do#',
  'Re',
  'Re#',
  'Mi',
  'Fa',
  'Fa#',
  'Sol',
  'Sol#',
  'La',
  'La#',
  'Si',
] as const

const LATIN_FLAT_NAMES = [
  'Do',
  'Reb',
  'Re',
  'Mib',
  'Mi',
  'Fa',
  'Solb',
  'Sol',
  'Lab',
  'La',
  'Sib',
  'Si',
] as const

/** Etiquetas amigables para selectores de Tónica (con bemoles habituales en canto: Mib, Lab, Sib) */
const ROOT_SELECTOR_LATIN = [
  'Do',
  'Do# / Reb',
  'Re',
  'Mib',
  'Mi',
  'Fa',
  'Fa#',
  'Sol',
  'Lab',
  'La',
  'Sib',
  'Si',
] as const

const ROOT_SELECTOR_AMERICAN = [
  'C',
  'C# / Db',
  'D',
  'Eb',
  'E',
  'F',
  'F#',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
] as const

export interface HarmonyIntervalMeta {
  id: HarmonyIntervalType;
  label: string;
  proLabel: string;
  shortLabel: string;
  degreeShift: number;
  description: string;
  proDescription: string;
}

export const HARMONY_INTERVAL_OPTIONS: readonly HarmonyIntervalMeta[] = [
  {
    id: 'third_up',
    label: 'Segunda voz aguda',
    proLabel: '3ra arriba (+2 grados)',
    shortLabel: '+3ra',
    degreeShift: 2,
    description: 'Tercera arriba — la más clásica y fácil de cantar',
    proDescription: 'Tercera diatónica superior (+3M / +3m según grado)',
  },
  {
    id: 'third_down',
    label: 'Segunda voz grave',
    proLabel: '3ra abajo (-2 grados)',
    shortLabel: '-3ra',
    degreeShift: -2,
    description: 'Tercera abajo — acompañamiento cálido por debajo',
    proDescription: 'Tercera diatónica inferior (-3M / -3m según grado)',
  },
  {
    id: 'fifth_up',
    label: 'Armonía alta abierta',
    proLabel: '5ta arriba (+4 grados)',
    shortLabel: '+5ta',
    degreeShift: 4,
    description: 'Quinta arriba — sonido amplio ideal para estribillos',
    proDescription: 'Quinta diatónica superior (+4 grados de escala)',
  },
  {
    id: 'fifth_down',
    label: 'Armonía grave de apoyo',
    proLabel: '5ta abajo (-3 grados)',
    shortLabel: '-5ta',
    degreeShift: -3,
    description: 'Quinta abajo — da cuerpo grave sin chocar con tu voz',
    proDescription: 'Cuarta/Quinta inferior de soporte (-3 grados)',
  },
  {
    id: 'octave_up',
    label: 'Misma melodía aguda',
    proLabel: 'Octava arriba (+8va)',
    shortLabel: '+8va',
    degreeShift: 7,
    description: 'Octava arriba — tus mismas notas pero más altas',
    proDescription: 'Doblaje exacto 12 semitonos arriba (+7 grados)',
  },
  {
    id: 'octave_down',
    label: 'Misma melodía grave',
    proLabel: 'Octava abajo (-8va)',
    shortLabel: '-8va',
    degreeShift: -7,
    description: 'Octava abajo — tus mismas notas pero más graves',
    proDescription: 'Doblaje grave 12 semitonos abajo (-7 grados)',
  },
] as const

export const ALL_PITCH_CLASSES: readonly PitchClass[] = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
] as const

export function prefersFlats(key?: KeySignature): boolean {
  if (!key) return false
  if (key.mode === 'major') {
    // F(5), Bb(10), Eb(3), Ab(8), Db(1), Gb(6)
    return [1, 3, 5, 6, 8, 10].includes(key.root)
  }
  // D min(2), G min(7), C min(0), F min(5), Bb min(10), Eb min(3)
  return [0, 2, 3, 5, 7, 10].includes(key.root)
}

export function getRootDisplayName(
  pitchClass: PitchClass,
  notation: NotationSystem,
): string {
  return notation === 'latin'
    ? ROOT_SELECTOR_LATIN[pitchClass]
    : ROOT_SELECTOR_AMERICAN[pitchClass]
}

export function formatKeySignature(
  key: KeySignature,
  notation: NotationSystem,
): string {
  const flat = prefersFlats(key)
  const table =
    notation === 'latin'
      ? flat
        ? LATIN_FLAT_NAMES
        : LATIN_SHARP_NAMES
      : flat
        ? AMERICAN_FLAT_NAMES
        : AMERICAN_SHARP_NAMES
  const modeLabel = key.mode === 'major' ? 'Mayor' : 'Menor'
  return `${table[key.root]} ${modeLabel}`
}

export function formatMidiNoteName(
  midi: number,
  notation: NotationSystem,
  key?: KeySignature,
  includeOctave = true,
): string {
  const safeMidi = Math.max(0, Math.min(127, Math.round(midi)))
  const pc = ((safeMidi % 12) + 12) % 12
  const octave = Math.floor(safeMidi / 12) - 1
  const flat = prefersFlats(key)
  const table =
    notation === 'latin'
      ? flat
        ? LATIN_FLAT_NAMES
        : LATIN_SHARP_NAMES
      : flat
        ? AMERICAN_FLAT_NAMES
        : AMERICAN_SHARP_NAMES

  return includeOctave ? `${table[pc]}${octave}` : table[pc]
}

/** Nombre científico estándar con sostenidos para Tone.Sampler (ej. "C4", "F#4") */
export function midiToToneNoteName(midi: number): string {
  const safeMidi = Math.max(12, Math.min(108, Math.round(midi)))
  const pc = ((safeMidi % 12) + 12) % 12
  const octave = Math.floor(safeMidi / 12) - 1
  return `${TONE_SHARP_NAMES[pc]}${octave}`
}

export function getScalePitchClasses(key: KeySignature): number[] {
  const intervals =
    key.mode === 'major' ? MAJOR_SCALE_INTERVALS : NATURAL_MINOR_SCALE_INTERVALS
  return intervals.map((semitones) => (key.root + semitones) % 12)
}

export function isMidiInScale(midi: number, key: KeySignature): boolean {
  const pc = ((Math.round(midi) % 12) + 12) % 12
  return getScalePitchClasses(key).includes(pc)
}

interface ScaleLadderEntry {
  midi: number;
  degreeInOctave: number; // 0..6
}

/**
 * Construye la escalera completa de notas MIDI pertenecientes a la escala diatónica elegida
 * desde C0 (MIDI 12) hasta B8 (MIDI 119), en orden estrictamente ascendente.
 */
function buildDiatonicScaleLadder(key: KeySignature): ScaleLadderEntry[] {
  const intervals =
    key.mode === 'major' ? MAJOR_SCALE_INTERVALS : NATURAL_MINOR_SCALE_INTERVALS
  const entries: ScaleLadderEntry[] = []

  for (let octaveBase = 0; octaveBase <= 120; octaveBase += 12) {
    for (let deg = 0; deg < intervals.length; deg++) {
      const midi = octaveBase + key.root + intervals[deg]
      if (midi >= 12 && midi <= 119) {
        entries.push({ midi, degreeInOctave: deg })
      }
    }
  }

  entries.sort((a, b) => a.midi - b.midi)
  // Eliminar posibles duplicados por bordes de octava
  const unique: ScaleLadderEntry[] = []
  for (const item of entries) {
    if (unique.length === 0 || unique[unique.length - 1].midi !== item.midi) {
      unique.push(item)
    }
  }
  return unique
}

export function getDegreeShiftForInterval(intervalType: HarmonyIntervalType): number {
  const found = HARMONY_INTERVAL_OPTIONS.find((opt) => opt.id === intervalType)
  return found ? found.degreeShift : 2
}

/**
 * Regla crítica:
 * Encuentra el índice en la escalera diatónica más cercano a la nota cantada.
 * Si la nota cantada cae fuera de la escala (ej. cromatismo o ligera desafinación),
 * desempata usando el promedio continuo de pitch (midiFloatMean) y la estabilidad tonal del grado.
 */
function findNearestScaleLadderIndex(
  midi: number,
  midiFloatMean: number,
  ladder: ScaleLadderEntry[],
): number {
  let bestIdx = 0
  let bestScore = Infinity

  for (let i = 0; i < ladder.length; i++) {
    const entry = ladder[i]
    const intDist = Math.abs(entry.midi - midi)
    const floatDist = Math.abs(entry.midi - midiFloatMean)
    // Priorizar menor distancia en semitonos enteros, luego cercanía al pitch continuo real, luego peso tonal
    const tonalBonus = DEGREE_STABILITY_WEIGHT[entry.degreeInOctave] * 0.001
    const score = intDist * 10 + floatDist - tonalBonus

    if (score < bestScore) {
      bestScore = score
      bestIdx = i
    }
  }

  return bestIdx
}

/**
 * Devuelve la nota MIDI perteneciente a la escala elegida más cercana a la nota dada.
 */
export function snapMidiToScale(
  midi: number,
  midiFloatMean: number,
  key: KeySignature,
): number {
  const ladder = buildDiatonicScaleLadder(key)
  const idx = findNearestScaleLadderIndex(midi, midiFloatMean, ladder)
  return ladder[idx]?.midi ?? midi
}

/**
 * Calcula la segunda voz diatónica para cada nota principal detectada, aplicando
 * cuantización previa a la escala elegida y respetando cualquier ajuste manual (+/- semitonos) por nota.
 */
export function computeHarmonyNotes(
  leadNotes: DetectedNote[],
  key: KeySignature,
  intervalType: HarmonyIntervalType,
  manualOffsets: Record<string, number> = {},
): HarmonyNote[] {
  if (leadNotes.length === 0) return []

  const ladder = buildDiatonicScaleLadder(key)
  const degreeShift = getDegreeShiftForInterval(intervalType)

  return leadNotes.map((note) => {
    const nearestIdx = findNearestScaleLadderIndex(
      note.midi,
      note.midiFloatMean,
      ladder,
    )
    const snappedEntry = ladder[nearestIdx]
    const wasOutOfScale = snappedEntry.midi !== note.midi

    const targetLadderIdx = Math.max(
      0,
      Math.min(ladder.length - 1, nearestIdx + degreeShift),
    )
    const diatonicHarmonyMidi = ladder[targetLadderIdx].midi
    const manualOffset = manualOffsets[note.id] ?? 0
    const finalMidi = Math.max(24, Math.min(108, diatonicHarmonyMidi + manualOffset))

    return {
      sourceNoteId: note.id,
      sourceMidi: note.midi,
      snappedSourceMidi: snappedEntry.midi,
      wasOutOfScale,
      diatonicHarmonyMidi,
      manualSemitoneOffset: manualOffset,
      midi: finalMidi,
      startTime: note.startTime,
      duration: note.duration,
      confidence: note.confidence,
    }
  })
}

export function getScaleNotesSummary(
  key: KeySignature,
  notation: NotationSystem,
): string[] {
  const pcs = getScalePitchClasses(key)
  const flat = prefersFlats(key)
  const table =
    notation === 'latin'
      ? flat
        ? LATIN_FLAT_NAMES
        : LATIN_SHARP_NAMES
      : flat
        ? AMERICAN_FLAT_NAMES
        : AMERICAN_SHARP_NAMES
  return pcs.map((pc) => table[pc])
}
