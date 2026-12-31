import { describe, expect, it } from 'vitest'
import { generateDemoVocalPcm } from '../dsp/demoVocalGenerator'
import {
  DEFAULT_DETECTION_SETTINGS,
  segmentPitchFramesToNotes,
} from '../dsp/noteSegmenter'
import { timeStretchMonoSamplesWSOLA } from '../dsp/wsolaTimeStretch'
import { extractPitchFrames, midiToFreq } from '../dsp/yinPitchDetector'
import { estimateKeyKrumhanslSchmuckler } from '../music/keyEstimator'
import { buildHarmonyMidiBytes } from '../music/midiExport'
import { computeHarmonyNotes, isMidiInScale } from '../music/theory'
import type { DetectedNote } from '../types/studio'

describe('Armonía Studio — Motor DSP YIN, Teoría Musical y Sincronización', () => {
  it('detecta con precisión las 8 notas de la voz sintetizada con formantes y vibrato, y estima Sol Mayor', () => {
    const sampleRate = 44100
    const pcm = generateDemoVocalPcm(sampleRate)
    const frames = extractPitchFrames(pcm, sampleRate)
    const notes = segmentPitchFramesToNotes(frames, DEFAULT_DETECTION_SETTINGS)

    expect(notes.length).toBe(8)
    expect(notes.map((n) => n.midi)).toEqual([67, 69, 71, 74, 72, 71, 69, 67])

    // Verificar salida estrictamente monofónica (sin superposición temporal)
    for (let i = 1; i < notes.length; i++) {
      const prevEnd = notes[i - 1].startTime + notes[i - 1].duration
      expect(notes[i].startTime).toBeGreaterThanOrEqual(prevEnd - 1e-4)
    }

    // Estimación automática de tonalidad Krumhansl-Schmuckler -> Sol Mayor (root = 7, mode = major)
    const estimated = estimateKeyKrumhanslSchmuckler(notes)
    expect(estimated.key).toEqual({ root: 7, mode: 'major' })
    expect(estimated.correlation).toBeGreaterThan(0.75)
  })

  it('fusiona micro-silencios (< 60 ms) del mismo tono MIDI y descarta notas basura (< 80 ms)', () => {
    const sampleRate = 22050
    const totalSamples = sampleRate * 2
    const signal = new Float32Array(totalSamples)
    const freqA4 = midiToFreq(69) // 440 Hz (La4)
    const freqC5 = midiToFreq(72)

    // Nota 1: La4 durante 250 ms (0.10s..0.35s), micro-silencio de 35 ms, y otra vez La4 durante 250 ms (0.385s..0.635s)
    // Nota basura: Do5 durante apenas 40 ms (1.00s..1.04s) -> debe descartarse (< 80 ms)
    for (let i = 0; i < totalSamples; i++) {
      const t = i / sampleRate
      if ((t >= 0.1 && t <= 0.35) || (t >= 0.385 && t <= 0.635)) {
        signal[i] = 0.6 * Math.sin(2 * Math.PI * freqA4 * t)
      } else if (t >= 1.0 && t <= 1.04) {
        signal[i] = 0.6 * Math.sin(2 * Math.PI * freqC5 * t)
      }
    }

    const frames = extractPitchFrames(signal, sampleRate)
    const notes = segmentPitchFramesToNotes(frames, DEFAULT_DETECTION_SETTINGS)

    expect(notes.length).toBe(1)
    expect(notes[0].midi).toBe(69)
    expect(notes[0].duration).toBeGreaterThan(0.48)
  })

  it('calcula intervalos diatónicos y cumple la regla crítica cuando una nota cae fuera de la escala', () => {
    const cMajor = { root: 0 as const, mode: 'major' as const }
    const leadNotes: DetectedNote[] = [
      // Do4 (en escala) -> 3ra arriba = Mi4 (64), 3ra abajo = La3 (57), 5ta arriba = Sol4 (67), 5ta abajo (-3 gr) = Sol3 (55)
      {
        id: 'n1',
        midi: 60,
        midiFloatMean: 60.0,
        startTime: 0,
        duration: 0.5,
        confidence: 0.95,
      },
      // Re4 (en escala) -> 3ra arriba en Do Mayor debe ser Fa4 (65, 3ra menor diatónica), NO Fa#4 (66)
      {
        id: 'n2',
        midi: 62,
        midiFloatMean: 62.0,
        startTime: 0.6,
        duration: 0.5,
        confidence: 0.95,
      },
      // Fa#4 (66, FUERA de Do Mayor, ligeramente tirando a Sol4 con 66.25) -> debe cuantizar a Sol4 (67) y su 3ra arriba ser Si4 (71)
      {
        id: 'n3',
        midi: 66,
        midiFloatMean: 66.25,
        startTime: 1.2,
        duration: 0.5,
        confidence: 0.9,
      },
    ]

    const thirdsUp = computeHarmonyNotes(leadNotes, cMajor, 'third_up')
    expect(thirdsUp[0].midi).toBe(64) // Mi4
    expect(thirdsUp[1].midi).toBe(65) // Fa4 (diatónica)
    expect(thirdsUp[2].wasOutOfScale).toBe(true)
    expect(thirdsUp[2].snappedSourceMidi).toBe(67) // Cuantizó a Sol4
    expect(thirdsUp[2].midi).toBe(71) // Si4 (100% dentro de Do Mayor)
    expect(thirdsUp.every((h) => isMidiInScale(h.midi, cMajor))).toBe(true)

    const thirdsDown = computeHarmonyNotes([leadNotes[0]], cMajor, 'third_down')
    expect(thirdsDown[0].midi).toBe(57) // La3 (-2 grados)

    const fifthsUp = computeHarmonyNotes([leadNotes[0]], cMajor, 'fifth_up')
    expect(fifthsUp[0].midi).toBe(67) // Sol4 (+4 grados)

    const fifthsDown = computeHarmonyNotes([leadNotes[0]], cMajor, 'fifth_down')
    expect(fifthsDown[0].midi).toBe(55) // Sol3 (-3 grados)

    // Ajuste manual de -1 semitono sobre nota específica
    const withManual = computeHarmonyNotes([leadNotes[0]], cMajor, 'third_up', {
      n1: -1,
    })
    expect(withManual[0].midi).toBe(63) // Mib4
  })

  it('WSOLA cambia la velocidad a 0.75x sin alterar la afinación (pitch preservation)', () => {
    const sampleRate = 22050
    const durationSec = 0.8
    const input = new Float32Array(Math.round(sampleRate * durationSec))
    const targetMidi = 64 // Mi4 (~329.63 Hz)
    const freq = midiToFreq(targetMidi)
    for (let i = 0; i < input.length; i++) {
      input[i] = 0.7 * Math.sin((2 * Math.PI * freq * i) / sampleRate)
    }

    const stretched = timeStretchMonoSamplesWSOLA(input, sampleRate, 0.75)
    expect(stretched.length).toBeCloseTo(input.length / 0.75, -2)

    const frames = extractPitchFrames(stretched, sampleRate)
    const notes = segmentPitchFramesToNotes(frames, DEFAULT_DETECTION_SETTINGS)
    expect(notes.length).toBe(1)
    expect(notes[0].midi).toBe(targetMidi) // Exactamente Mi4, 0 semitonos de desviación
  })

  it('genera un binario Standard MIDI File (.mid) válido con cabeceras MThd y MTrk', () => {
    const key = { root: 7 as const, mode: 'major' as const }
    const harmony = computeHarmonyNotes(
      [
        {
          id: 'm1',
          midi: 67,
          midiFloatMean: 67,
          startTime: 0.25,
          duration: 0.5,
          confidence: 0.92,
        },
      ],
      key,
      'third_up',
    )

    const bytes = buildHarmonyMidiBytes(harmony, key)
    const headerTag = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3])
    const trackTag = String.fromCharCode(
      bytes[14],
      bytes[15],
      bytes[16],
      bytes[17],
    )
    expect(headerTag).toBe('MThd')
    expect(trackTag).toBe('MTrk')
    // Fin de pista SMF: FF 2F 00
    expect(bytes[bytes.length - 3]).toBe(0xff)
    expect(bytes[bytes.length - 2]).toBe(0x2f)
    expect(bytes[bytes.length - 1]).toBe(0x00)
  })

  it('distingue automáticamente entre tónicas relativas (Do Mayor vs La Menor) según la resolución melódica', () => {
    const aMinorPhrase: DetectedNote[] = [
      { id: 'a1', midi: 69, midiFloatMean: 69, startTime: 0, duration: 0.6, confidence: 0.95 }, // La4
      { id: 'a2', midi: 72, midiFloatMean: 72, startTime: 0.6, duration: 0.5, confidence: 0.95 }, // Do5
      { id: 'a3', midi: 71, midiFloatMean: 71, startTime: 1.1, duration: 0.4, confidence: 0.95 }, // Si4
      { id: 'a4', midi: 76, midiFloatMean: 76, startTime: 1.5, duration: 0.5, confidence: 0.95 }, // Mi5
      { id: 'a5', midi: 69, midiFloatMean: 69, startTime: 2.0, duration: 0.9, confidence: 0.95 }, // La4 (reposo)
    ]

    const cMajorPhrase: DetectedNote[] = [
      { id: 'c1', midi: 60, midiFloatMean: 60, startTime: 0, duration: 0.6, confidence: 0.95 }, // Do4
      { id: 'c2', midi: 64, midiFloatMean: 64, startTime: 0.6, duration: 0.5, confidence: 0.95 }, // Mi4
      { id: 'c3', midi: 67, midiFloatMean: 67, startTime: 1.1, duration: 0.5, confidence: 0.95 }, // Sol4
      { id: 'c4', midi: 65, midiFloatMean: 65, startTime: 1.6, duration: 0.4, confidence: 0.95 }, // Fa4
      { id: 'c5', midi: 60, midiFloatMean: 60, startTime: 2.0, duration: 0.9, confidence: 0.95 }, // Do4 (reposo)
    ]

    expect(estimateKeyKrumhanslSchmuckler(aMinorPhrase).key).toEqual({
      root: 9,
      mode: 'minor',
    })
    expect(estimateKeyKrumhanslSchmuckler(cMajorPhrase).key).toEqual({
      root: 0,
      mode: 'major',
    })
  })

  it('diagnostica desafinación en la escala (notas fuera de escala, cents bajos/altos y desajuste de escala) y limpia al corregir la nota base', async () => {
    const { analyzeVocalTuning } = await import('../music/tuningAnalyzer')
    const { snapMidiToScale } = await import('../music/theory')

    const cMajor = { root: 0 as const, mode: 'major' as const }
    const gMajor = { root: 7 as const, mode: 'major' as const }

    // Frase con: Do4 afinado, Mi4 calado (-28 ct), Fa#4 fuera de Do Mayor, Sol4 subido (+26 ct)
    const sungNotes: DetectedNote[] = [
      { id: 't1', midi: 60, midiFloatMean: 60.01, startTime: 0, duration: 0.5, confidence: 0.95 },
      { id: 't2', midi: 64, midiFloatMean: 63.72, startTime: 0.5, duration: 0.5, confidence: 0.95 },
      { id: 't3', midi: 66, midiFloatMean: 65.88, startTime: 1.0, duration: 0.6, confidence: 0.92 },
      { id: 't4', midi: 67, midiFloatMean: 67.26, startTime: 1.6, duration: 0.5, confidence: 0.94 },
    ]

    const report = analyzeVocalTuning(sungNotes, [], cMajor, null, 'latin')
    expect(report.outOfScaleCount).toBe(1)
    expect(report.flatNotesCount).toBe(1)
    expect(report.sharpNotesCount).toBe(1)
    expect(report.noteDiagnostics['t3'].issueType).toBe('out_of_scale')
    expect(report.noteDiagnostics['t3'].nearestScaleMidi).toBe(65) // Fa4 (más cercano a 65.88)
    expect(report.tips.length).toBeGreaterThanOrEqual(2)

    // Si el usuario mueve la nota base t3 a Fa4 (65), ya queda dentro de la escala
    const snapped = snapMidiToScale(66, 65.88, cMajor)
    expect(snapped).toBe(65)
    const fixedNotes = sungNotes.map((n) =>
      n.id === 't3' ? { ...n, originalMidi: n.midi, midi: snapped } : n,
    )
    const fixedReport = analyzeVocalTuning(fixedNotes, [], cMajor, null, 'latin')
    expect(fixedReport.outOfScaleCount).toBe(0)
    expect(fixedReport.noteDiagnostics['t3'].issueType).toBe('ok')

    // Detectar desajuste global cuando el usuario pone Do# Mayor pero cantó claramente en Sol Mayor
    const cSharpMajor = { root: 1 as const, mode: 'major' as const }
    const gPhrase: DetectedNote[] = [
      { id: 'g1', midi: 67, midiFloatMean: 67, startTime: 0, duration: 0.6, confidence: 0.95 },
      { id: 'g2', midi: 69, midiFloatMean: 69, startTime: 0.6, duration: 0.5, confidence: 0.95 },
      { id: 'g3', midi: 71, midiFloatMean: 71, startTime: 1.1, duration: 0.5, confidence: 0.95 },
      { id: 'g4', midi: 67, midiFloatMean: 67, startTime: 1.6, duration: 0.8, confidence: 0.95 },
    ]
    const estG = estimateKeyKrumhanslSchmuckler(gPhrase)
    expect(estG.key).toEqual(gMajor)
    const mismatchReport = analyzeVocalTuning(gPhrase, [], cSharpMajor, estG, 'latin')
    expect(mismatchReport.scaleMismatchWarning).toBe(true)
    expect(mismatchReport.recommendedKey).toEqual(gMajor)
  })
})

