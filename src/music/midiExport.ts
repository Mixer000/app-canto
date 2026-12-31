import type { HarmonyNote, KeySignature } from '../types/studio'
import { formatKeySignature } from './theory'

const TICKS_PER_QUARTER_NOTE = 480
const DEFAULT_BPM = 120 // a 120 BPM, 1 negra = 0.5 s -> 960 ticks por segundo exactos

function encodeVariableLengthQuantity(value: number): number[] {
  let v = Math.max(0, Math.round(value))
  const bytes = [v & 0x7f]
  while ((v >>= 7) > 0) {
    bytes.unshift((v & 0x7f) | 0x80)
  }
  return bytes
}

function writeAscii(str: string): number[] {
  const bytes: number[] = []
  for (let i = 0; i < str.length; i++) {
    bytes.push(str.charCodeAt(i) & 0x7f)
  }
  return bytes
}

function writeUint32BE(val: number): number[] {
  return [
    (val >>> 24) & 0xff,
    (val >>> 16) & 0xff,
    (val >>> 8) & 0xff,
    val & 0xff,
  ]
}

function writeUint16BE(val: number): number[] {
  return [(val >>> 8) & 0xff, val & 0xff]
}

interface MidiTimelineEvent {
  tick: number;
  priority: number; // NoteOff antes que NoteOn en el mismo tick
  data: number[];
}

/**
 * Codifica las notas de la segunda voz en un archivo binario Standard MIDI File (SMF Formato 0)
 * con programa Acoustic Grand Piano (GM #1) y marcas de tiempo exactas en segundos.
 */
export function buildHarmonyMidiBytes(
  harmonyNotes: HarmonyNote[],
  key: KeySignature,
): Uint8Array {
  const microsecondsPerQuarter = Math.round(60_000_000 / DEFAULT_BPM) // 500,000 us
  const ticksPerSecond = (TICKS_PER_QUARTER_NOTE * DEFAULT_BPM) / 60 // 960 ticks/sec

  const trackBytes: number[] = []

  // Meta Event: Nombre de pista
  const trackName = `Armonia Studio - 2da Voz (${formatKeySignature(key, 'american')})`
  const nameBytes = writeAscii(trackName)
  trackBytes.push(0x00, 0xff, 0x03, ...encodeVariableLengthQuantity(nameBytes.length), ...nameBytes)

  // Meta Event: Set Tempo (120 BPM para equivalencia exacta de segundos)
  trackBytes.push(
    0x00,
    0xff,
    0x51,
    0x03,
    (microsecondsPerQuarter >>> 16) & 0xff,
    (microsecondsPerQuarter >>> 8) & 0xff,
    microsecondsPerQuarter & 0xff,
  )

  // Program Change: Canal 0 -> Acoustic Grand Piano (0)
  trackBytes.push(0x00, 0xc0, 0x00)

  const timelineEvents: MidiTimelineEvent[] = []

  for (const note of harmonyNotes) {
    const startTick = Math.max(0, Math.round(note.startTime * ticksPerSecond))
    const durationTicks = Math.max(12, Math.round(note.duration * ticksPerSecond))
    const endTick = startTick + durationTicks
    const midiPitch = Math.max(0, Math.min(127, Math.round(note.midi)))
    const velocity = Math.max(55, Math.min(115, Math.round(70 + note.confidence * 35)))

    timelineEvents.push({
      tick: startTick,
      priority: 1,
      data: [0x90, midiPitch, velocity], // Note On canal 0
    })

    timelineEvents.push({
      tick: endTick,
      priority: 0,
      data: [0x80, midiPitch, 0x40], // Note Off canal 0
    })
  }

  timelineEvents.sort((a, b) =>
    a.tick !== b.tick ? a.tick - b.tick : a.priority - b.priority,
  )

  let currentTick = 0
  for (const ev of timelineEvents) {
    const delta = Math.max(0, ev.tick - currentTick)
    trackBytes.push(...encodeVariableLengthQuantity(delta), ...ev.data)
    currentTick = ev.tick
  }

  // Meta Event: End of Track
  trackBytes.push(0x00, 0xff, 0x2f, 0x00)

  // Cabecera MThd (Formato 0, 1 pista, 480 TPQN) + Chunk MTrk
  const headerBytes = [
    ...writeAscii('MThd'),
    ...writeUint32BE(6),
    ...writeUint16BE(0),
    ...writeUint16BE(1),
    ...writeUint16BE(TICKS_PER_QUARTER_NOTE),
  ]

  const mtrkHeader = [
    ...writeAscii('MTrk'),
    ...writeUint32BE(trackBytes.length),
  ]

  return new Uint8Array([...headerBytes, ...mtrkHeader, ...trackBytes])
}

export function downloadHarmonyMidiFile(
  harmonyNotes: HarmonyNote[],
  key: KeySignature,
  intervalShortLabel: string,
): void {
  const bytes = buildHarmonyMidiBytes(harmonyNotes, key)
  const blobBuffer = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(blobBuffer).set(bytes)
  const blob = new Blob([blobBuffer], { type: 'audio/midi' })
  const url = URL.createObjectURL(blob)

  const keySlug = formatKeySignature(key, 'american')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9#-]/g, '')
  const filename = `armonia-studio-2da-voz-${keySlug}-${intervalShortLabel.replace(/[^a-zA-Z0-9+-]/g, '')}.mid`

  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  setTimeout(() => URL.revokeObjectURL(url), 2500)
}
