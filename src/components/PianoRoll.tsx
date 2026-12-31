import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Eraser,
  Maximize2,
  MousePointer,
  Pencil,
  Piano,
  Plus,
  RotateCcw,
  Trash2,
  Undo2,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  formatKeySignature,
  formatMidiNoteName,
  isMidiInScale,
} from '../music/theory'
import type {
  DetectedNote,
  HarmonyNote,
  InterfaceMode,
  KeySignature,
  LoopRange,
  NotationSystem,
  NoteTuningDiagnostic,
  PianoRollTool,
  PitchFrame,
} from '../types/studio'

interface PianoRollProps {
  interfaceMode: InterfaceMode;
  leadNotes: DetectedNote[];
  harmonyNotes: HarmonyNote[];
  pitchFrames: PitchFrame[];
  noteDiagnostics: Record<string, NoteTuningDiagnostic>;
  durationSec: number;
  activeKey: KeySignature;
  notation: NotationSystem;
  loopRange: LoopRange;
  isPlaying: boolean;
  selectedNoteId: string | null;
  hasCustomBaseEdits: boolean;
  canUndoBaseEdits: boolean;
  hasDetectedAudioNotes: boolean;
  getPlayheadSec: () => number;
  onSelectNoteId: (noteId: string | null) => void;
  onSeek: (songSeconds: number) => void;
  onBeginBaseNoteGesture: () => void;
  onUpdateBaseNote: (
    noteId: string,
    patch: { midi?: number; startTime?: number; duration?: number },
    recordUndo?: boolean,
  ) => void;
  onAddBaseNote: (note: {
    midi: number;
    startTime: number;
    duration: number;
  }) => string;
  onDeleteBaseNote: (noteId: string) => void;
  onSnapSingleBaseNoteToScale: (noteId: string) => void;
  onSnapAllOutOfScaleNotes: () => void;
  onUndoBaseEdit: () => void;
  onResetBaseNotesToDetected: () => void;
  onAdjustHarmonySemitone: (noteId: string, deltaSemitones: number) => void;
  onResetSingleHarmonyNote: (noteId: string) => void;
  onAuditionMidi: (midi: number) => void;
}

const KEY_GUTTER_WIDTH = 62
const RULER_HEIGHT = 28
const CANVAS_HEIGHT = 400

type SelectedLayer = 'base' | 'harmony';

type DragInteraction =
  | { kind: 'scrub' }
  | {
      kind: 'move-base';
      noteId: string;
      startClientX: number;
      startClientY: number;
      initialStartTime: number;
      initialMidi: number;
      lastAuditionedMidi: number;
      movedYet: boolean;
    }
  | {
      kind: 'resize-base';
      noteId: string;
      startClientX: number;
      initialDuration: number;
      movedYet: boolean;
    }
  | {
      kind: 'draw-base';
      noteId: string;
      anchorStartTime: number;
    };

const STEP_DURATION_OPTIONS = [
  { label: 'Corta (0.25s)', sec: 0.25 },
  { label: 'Media (0.45s)', sec: 0.45 },
  { label: 'Larga (0.75s)', sec: 0.75 },
  { label: 'Sostenida (1.2s)', sec: 1.2 },
] as const

const WHITE_SEMITONES_IN_OCTAVE = [0, 2, 4, 5, 7, 9, 11] as const
const BLACK_KEY_SPECS: ReadonlyArray<{ semitone: number; leftPercent: number }> = [
  { semitone: 1, leftPercent: 14.285 * 1 },
  { semitone: 3, leftPercent: 14.285 * 2 },
  { semitone: 6, leftPercent: 14.285 * 4 },
  { semitone: 8, leftPercent: 14.285 * 5 },
  { semitone: 10, leftPercent: 14.285 * 6 },
]

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

export function PianoRoll({
  interfaceMode,
  leadNotes,
  harmonyNotes,
  pitchFrames,
  noteDiagnostics,
  durationSec,
  activeKey,
  notation,
  loopRange,
  isPlaying,
  selectedNoteId,
  hasCustomBaseEdits,
  canUndoBaseEdits,
  hasDetectedAudioNotes,
  getPlayheadSec,
  onSelectNoteId,
  onSeek,
  onBeginBaseNoteGesture,
  onUpdateBaseNote,
  onAddBaseNote,
  onDeleteBaseNote,
  onSnapSingleBaseNoteToScale,
  onSnapAllOutOfScaleNotes,
  onUndoBaseEdit,
  onResetBaseNotesToDetected,
  onAdjustHarmonySemitone,
  onResetSingleHarmonyNote,
  onAuditionMidi,
}: PianoRollProps) {
  const isPro = interfaceMode === 'pro'

  const viewportRef = useRef<HTMLDivElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const dragRef = useRef<DragInteraction | null>(null)

  const [viewportWidth, setViewportWidth] = useState(860)
  const [zoomMultiplier, setZoomMultiplier] = useState(1)
  const [scrollLeft, setScrollLeft] = useState(0)
  const [tool, setTool] = useState<PianoRollTool>('select')
  const [selectedLayer, setSelectedLayer] = useState<SelectedLayer>('base')
  const [hoverCursor, setHoverCursor] = useState<string>('crosshair')

  // Teclado virtual de piano para escribir notas directamente
  const [showPianoWriter, setShowPianoWriter] = useState(false)
  const [pianoWriteEnabled, setPianoWriteEnabled] = useState(true)
  const [pianoBaseOctave, setPianoBaseOctave] = useState(4) // Do4..Si5 por defecto
  const [stepDurationSec, setStepDurationSec] = useState(0.45)

  // Rango vertical MIDI dinámico adaptado a las notas principal + segunda voz (con margen amplio en Modo Pro para editar/dibujar)
  const { minMidi, maxMidi } = useMemo(() => {
    if (leadNotes.length === 0 && harmonyNotes.length === 0) {
      return { minMidi: 53, maxMidi: 77 } // Fa3 a Fa5 por defecto
    }
    let minVal = 127
    let maxVal = 0
    for (const n of leadNotes) {
      if (n.midi < minVal) minVal = n.midi
      if (n.midi > maxVal) maxVal = n.midi
    }
    for (const h of harmonyNotes) {
      if (h.midi < minVal) minVal = h.midi
      if (h.midi > maxVal) maxVal = h.midi
    }
    const margin = isPro ? 5 : 3
    const paddedMin = Math.max(24, minVal - margin)
    const paddedMax = Math.min(
      102,
      Math.max(paddedMin + (isPro ? 18 : 14), maxVal + margin),
    )
    return { minMidi: paddedMin, maxMidi: paddedMax }
  }, [leadNotes, harmonyNotes, isPro])

  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const updateSize = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0) {
        setViewportWidth(rect.width)
      }
    }
    updateSize()
    const observer = new ResizeObserver(updateSize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const selectedBaseNote = useMemo(
    () => leadNotes.find((n) => n.id === selectedNoteId) ?? null,
    [leadNotes, selectedNoteId],
  )

  const selectedHarmonyNote = useMemo(
    () => harmonyNotes.find((n) => n.sourceNoteId === selectedNoteId) ?? null,
    [harmonyNotes, selectedNoteId],
  )

  const activeLayer: SelectedLayer = isPro ? selectedLayer : 'harmony'

  // Atajos de teclado en Modo Fácil y Modo Pro
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return

      if (isPro && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (canUndoBaseEdits) {
          e.preventDefault()
          onUndoBaseEdit()
        }
        return
      }

      if (isPro && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key.toLowerCase() === 'v') {
          setTool('select')
          return
        }
        if (e.key.toLowerCase() === 'b') {
          setTool('draw')
          return
        }
        if (e.key.toLowerCase() === 'e') {
          setTool('erase')
          return
        }
      }

      if (!selectedNoteId) return

      if (activeLayer === 'base' && isPro && selectedBaseNote) {
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          const nextMidi = Math.min(102, selectedBaseNote.midi + 1)
          onUpdateBaseNote(selectedBaseNote.id, { midi: nextMidi }, true)
          onAuditionMidi(nextMidi)
        } else if (e.key === 'ArrowDown') {
          e.preventDefault()
          const nextMidi = Math.max(24, selectedBaseNote.midi - 1)
          onUpdateBaseNote(selectedBaseNote.id, { midi: nextMidi }, true)
          onAuditionMidi(nextMidi)
        } else if (e.key === 'ArrowRight' && e.shiftKey) {
          e.preventDefault()
          onUpdateBaseNote(
            selectedBaseNote.id,
            { duration: Number((selectedBaseNote.duration + 0.08).toFixed(3)) },
            true,
          )
        } else if (e.key === 'ArrowLeft' && e.shiftKey) {
          e.preventDefault()
          onUpdateBaseNote(
            selectedBaseNote.id,
            {
              duration: Math.max(
                0.08,
                Number((selectedBaseNote.duration - 0.08).toFixed(3)),
              ),
            },
            true,
          )
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault()
          onDeleteBaseNote(selectedBaseNote.id)
          onSelectNoteId(null)
        } else if (e.key === 'Escape') {
          onSelectNoteId(null)
        }
      } else {
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          onAdjustHarmonySemitone(selectedNoteId, 1)
        } else if (e.key === 'ArrowDown') {
          e.preventDefault()
          onAdjustHarmonySemitone(selectedNoteId, -1)
        } else if (e.key === 'Escape') {
          onSelectNoteId(null)
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    isPro,
    canUndoBaseEdits,
    onUndoBaseEdit,
    selectedNoteId,
    activeLayer,
    selectedBaseNote,
    onUpdateBaseNote,
    onAuditionMidi,
    onDeleteBaseNote,
    onSelectNoteId,
    onAdjustHarmonySemitone,
  ])

  // En Modo Pro damos al menos 8 segundos de lienzo (y margen extra al final para seguir escribiendo notas)
  const effectiveDuration = isPro
    ? Math.max(8, durationSec + 1.5)
    : Math.max(3, durationSec)
  const timelineAvailableWidth = Math.max(
    200,
    viewportWidth - KEY_GUTTER_WIDTH - 16,
  )
  const basePxPerSec = timelineAvailableWidth / effectiveDuration
  const pxPerSec = basePxPerSec * zoomMultiplier
  const virtualContentWidth = Math.max(
    viewportWidth,
    Math.ceil(KEY_GUTTER_WIDTH + effectiveDuration * pxPerSec + 24),
  )

  const totalRows = maxMidi - minMidi + 1
  const canvasHeight = isPro ? CANVAS_HEIGHT : 360
  const gridHeight = canvasHeight - RULER_HEIGHT
  const rowHeight = gridHeight / totalRows

  const outOfScaleBaseCount = useMemo(
    () =>
      leadNotes.filter((n) => {
        const d = noteDiagnostics[n.id]
        return d ? !d.inChosenScale : !isMidiInScale(n.midi, activeKey)
      }).length,
    [leadNotes, noteDiagnostics, activeKey],
  )

  const renderFrame = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = window.devicePixelRatio || 1
    const targetW = Math.round(viewportWidth * dpr)
    const targetH = Math.round(canvasHeight * dpr)
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }

    ctx.save()
    ctx.scale(dpr, dpr)
    ctx.clearRect(0, 0, viewportWidth, canvasHeight)

    const playheadSec = getPlayheadSec()

    // 1. Filas horizontales de notas (en escala vs fuera de escala)
    for (let i = 0; i < totalRows; i++) {
      const midi = maxMidi - i
      const y = RULER_HEIGHT + i * rowHeight
      const inScale = isMidiInScale(midi, activeKey)
      const isTonic = ((midi % 12) + 12) % 12 === activeKey.root

      if (isTonic) {
        ctx.fillStyle = '#162030'
      } else if (inScale) {
        ctx.fillStyle = '#111622'
      } else {
        ctx.fillStyle = '#0a0d14'
      }
      ctx.fillRect(KEY_GUTTER_WIDTH, y, viewportWidth - KEY_GUTTER_WIDTH, rowHeight)

      ctx.strokeStyle = isTonic
        ? 'rgba(34, 211, 238, 0.16)'
        : 'rgba(148, 163, 184, 0.07)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(KEY_GUTTER_WIDTH, y + rowHeight)
      ctx.lineTo(viewportWidth, y + rowHeight)
      ctx.stroke()
    }

    // 2. Región sombreada de Loop A-B
    if (loopRange.enabled && loopRange.end > loopRange.start) {
      const xA = KEY_GUTTER_WIDTH + loopRange.start * pxPerSec - scrollLeft
      const xB = KEY_GUTTER_WIDTH + loopRange.end * pxPerSec - scrollLeft
      const clampedStart = Math.max(KEY_GUTTER_WIDTH, xA)
      const clampedEnd = Math.min(viewportWidth, xB)
      if (clampedEnd > clampedStart) {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.08)'
        ctx.fillRect(
          clampedStart,
          RULER_HEIGHT,
          clampedEnd - clampedStart,
          gridHeight,
        )
      }
      for (const markerX of [xA, xB]) {
        if (markerX >= KEY_GUTTER_WIDTH && markerX <= viewportWidth) {
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.65)'
          ctx.setLineDash([4, 4])
          ctx.beginPath()
          ctx.moveTo(markerX, RULER_HEIGHT)
          ctx.lineTo(markerX, canvasHeight)
          ctx.stroke()
          ctx.setLineDash([])
        }
      }
    }

    // 3. Líneas verticales de tiempo
    const timeStep = pxPerSec > 130 ? 0.5 : pxPerSec > 55 ? 1 : 2
    const firstVisibleSec =
      Math.floor(scrollLeft / pxPerSec / timeStep) * timeStep
    const lastVisibleSec =
      Math.ceil((scrollLeft + viewportWidth) / pxPerSec / timeStep) * timeStep

    for (
      let t = Math.max(0, firstVisibleSec);
      t <= lastVisibleSec;
      t += timeStep
    ) {
      const x = KEY_GUTTER_WIDTH + t * pxPerSec - scrollLeft
      if (x < KEY_GUTTER_WIDTH || x > viewportWidth) continue
      const isWholeSec = Math.abs(t - Math.round(t)) < 1e-4
      ctx.strokeStyle = isWholeSec
        ? 'rgba(148, 163, 184, 0.15)'
        : 'rgba(148, 163, 184, 0.06)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(x, RULER_HEIGHT)
      ctx.lineTo(x, canvasHeight)
      ctx.stroke()
    }

    // 4. Curva continua de afinación real cantada (contorno F0 YIN)
    if (pitchFrames.length > 1) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(
        KEY_GUTTER_WIDTH,
        RULER_HEIGHT,
        viewportWidth - KEY_GUTTER_WIDTH,
        gridHeight,
      )
      ctx.clip()

      ctx.strokeStyle = 'rgba(34, 211, 238, 0.44)'
      ctx.lineWidth = 1.5
      let penDown = false
      for (let i = 0; i < pitchFrames.length; i++) {
        const frame = pitchFrames[i]
        if (frame.midiFloat === null || frame.confidence < 0.55) {
          if (penDown) {
            ctx.stroke()
            penDown = false
          }
          continue
        }
        const x = KEY_GUTTER_WIDTH + frame.time * pxPerSec - scrollLeft
        if (x < KEY_GUTTER_WIDTH - 20 || x > viewportWidth + 20) {
          if (penDown) {
            ctx.stroke()
            penDown = false
          }
          continue
        }
        const y = RULER_HEIGHT + (maxMidi - frame.midiFloat + 0.5) * rowHeight
        if (!penDown) {
          ctx.beginPath()
          ctx.moveTo(x, y)
          penDown = true
        } else {
          ctx.lineTo(x, y)
        }
      }
      if (penDown) {
        ctx.stroke()
      }
      ctx.restore()
    }

    // Clip del área de notas
    ctx.save()
    ctx.beginPath()
    ctx.rect(
      KEY_GUTTER_WIDTH,
      RULER_HEIGHT,
      viewportWidth - KEY_GUTTER_WIDTH,
      gridHeight,
    )
    ctx.clip()

    const notePadY = Math.max(1.2, rowHeight * 0.1)
    const noteBoxH = Math.max(10, rowHeight - notePadY * 2)

    // 5. Notas de la Segunda Voz (Ámbar / Dorado)
    // En Modo Pro, si el usuario está editando una nota base, dibujamos las notas base encima para que sus bordes sean fáciles de agarrar
    const drawHarmonyNotes = () => {
      for (const hNote of harmonyNotes) {
        const x = KEY_GUTTER_WIDTH + hNote.startTime * pxPerSec - scrollLeft
        const w = Math.max(10, hNote.duration * pxPerSec)
        if (x + w < KEY_GUTTER_WIDTH || x > viewportWidth) continue

        const rowIdx = maxMidi - hNote.midi
        const y = RULER_HEIGHT + rowIdx * rowHeight + notePadY
        const isSelected =
          hNote.sourceNoteId === selectedNoteId && activeLayer === 'harmony'
        const isPlayingNow =
          playheadSec >= hNote.startTime &&
          playheadSec <= hNote.startTime + hNote.duration

        drawRoundedRect(ctx, x, y, w, noteBoxH, 4)
        ctx.fillStyle = isSelected
          ? 'rgba(251, 191, 36, 0.96)'
          : isPlayingNow
            ? 'rgba(245, 158, 11, 0.95)'
            : 'rgba(217, 119, 6, 0.84)'
        ctx.fill()

        ctx.lineWidth = isSelected ? 2.2 : isPlayingNow ? 1.8 : 1.1
        ctx.strokeStyle = isSelected
          ? '#ffffff'
          : isPlayingNow
            ? '#fef3c7'
            : '#fbbf24'
        ctx.stroke()

        if (w >= 24) {
          const baseName = formatMidiNoteName(
            hNote.midi,
            notation,
            activeKey,
            true,
          )
          const offsetSuffix =
            hNote.manualSemitoneOffset !== 0
              ? ` (${hNote.manualSemitoneOffset > 0 ? '+' : ''}${hNote.manualSemitoneOffset})`
              : ''
          const label = w >= 54 ? `${baseName}${offsetSuffix}` : baseName
          ctx.fillStyle = '#1c1204'
          ctx.font = '700 10.5px "JetBrains Mono", monospace'
          ctx.textBaseline = 'middle'
          ctx.fillText(label, x + 5, y + noteBoxH / 2 + 0.5, w - 8)
        }
      }
    }

    // 6. Notas Base / Voz Principal (Cian — o Rosado/Coral en Modo Pro si hay desafinación o fuera de escala)
    const drawBaseNotes = () => {
      for (const note of leadNotes) {
        const x = KEY_GUTTER_WIDTH + note.startTime * pxPerSec - scrollLeft
        const w = Math.max(10, note.duration * pxPerSec)
        if (x + w < KEY_GUTTER_WIDTH || x > viewportWidth) continue

        const diag = noteDiagnostics[note.id]
        const isOutOfScale = diag
          ? !diag.inChosenScale
          : !isMidiInScale(note.midi, activeKey)
        const hasMicroDetune =
          isPro &&
          !isOutOfScale &&
          diag !== undefined &&
          (diag.issueType === 'flat' ||
            diag.issueType === 'sharp' ||
            diag.issueType === 'unstable')

        // En Modo Pro, si la nota está fuera de la escala, dibujar una guía punteada suave en la fila de la escala sugerida
        if (isPro && isOutOfScale && diag && diag.nearestScaleMidi !== note.midi) {
          const targetRow = maxMidi - diag.nearestScaleMidi
          const targetY = RULER_HEIGHT + targetRow * rowHeight + notePadY
          ctx.save()
          ctx.setLineDash([4, 3])
          drawRoundedRect(ctx, x, targetY, w, noteBoxH, 4)
          ctx.strokeStyle = 'rgba(52, 211, 153, 0.65)'
          ctx.lineWidth = 1.3
          ctx.stroke()
          ctx.restore()
        }

        const rowIdx = maxMidi - note.midi
        const y = RULER_HEIGHT + rowIdx * rowHeight + notePadY
        const isSelected =
          isPro && note.id === selectedNoteId && activeLayer === 'base'
        const isPlayingNow =
          playheadSec >= note.startTime &&
          playheadSec <= note.startTime + note.duration

        drawRoundedRect(ctx, x, y, w, noteBoxH, 4)

        if (isPro && isOutOfScale) {
          ctx.fillStyle = isSelected
            ? 'rgba(244, 63, 94, 0.95)'
            : 'rgba(225, 29, 72, 0.84)'
        } else if (isSelected) {
          ctx.fillStyle = 'rgba(34, 211, 238, 0.96)'
        } else if (isPlayingNow) {
          ctx.fillStyle = 'rgba(34, 211, 238, 0.92)'
        } else {
          ctx.fillStyle = 'rgba(8, 145, 178, 0.82)'
        }
        ctx.fill()

        ctx.lineWidth = isSelected ? 2.3 : isOutOfScale && isPro ? 1.8 : 1.1
        ctx.strokeStyle = isSelected
          ? '#ffffff'
          : isPro && isOutOfScale
            ? '#fda4af'
            : hasMicroDetune
              ? '#fb923c'
              : isPlayingNow
                ? '#ecfeff'
                : '#22d3ee'
        ctx.stroke()

        // Asa derecha de redimensión de duración en Modo Pro
        if (isPro && w >= 18) {
          const handleX = x + w - 4
          ctx.fillStyle = isSelected
            ? 'rgba(15, 23, 42, 0.7)'
            : 'rgba(255, 255, 255, 0.45)'
          ctx.fillRect(handleX, y + 2.5, 2, Math.max(4, noteBoxH - 5))
        }

        if (w >= 24) {
          const baseName = formatMidiNoteName(
            note.midi,
            notation,
            activeKey,
            true,
          )
          let suffix = ''
          if (isPro && isOutOfScale && diag) {
            const targetShort = formatMidiNoteName(
              diag.nearestScaleMidi,
              notation,
              activeKey,
              false,
            )
            suffix = w >= 66 ? ` !→${targetShort}` : ' !'
          } else if (
            isPro &&
            hasMicroDetune &&
            diag?.centsOffset !== null &&
            diag?.centsOffset !== undefined &&
            w >= 58
          ) {
            suffix = ` (${diag.centsOffset > 0 ? '+' : ''}${diag.centsOffset}ct)`
          }

          ctx.fillStyle =
            isPro && isOutOfScale
              ? '#fff1f2'
              : isSelected || isPlayingNow
                ? '#042f2e'
                : '#ecfeff'
          ctx.font = '700 10.5px "JetBrains Mono", monospace'
          ctx.textBaseline = 'middle'
          ctx.fillText(
            `${baseName}${suffix}`,
            x + 5,
            y + noteBoxH / 2 + 0.5,
            w - 10,
          )
        }
      }
    }

    if (isPro && activeLayer === 'base') {
      drawHarmonyNotes()
      drawBaseNotes()
    } else {
      drawBaseNotes()
      drawHarmonyNotes()
    }

    ctx.restore()

    // 7. Regla superior de tiempo (Timeline Ruler)
    ctx.fillStyle = '#0d1018'
    ctx.fillRect(
      KEY_GUTTER_WIDTH,
      0,
      viewportWidth - KEY_GUTTER_WIDTH,
      RULER_HEIGHT,
    )
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(KEY_GUTTER_WIDTH, RULER_HEIGHT)
    ctx.lineTo(viewportWidth, RULER_HEIGHT)
    ctx.stroke()

    if (loopRange.enabled && loopRange.end > loopRange.start) {
      const xA = KEY_GUTTER_WIDTH + loopRange.start * pxPerSec - scrollLeft
      const xB = KEY_GUTTER_WIDTH + loopRange.end * pxPerSec - scrollLeft
      const cA = Math.max(KEY_GUTTER_WIDTH, xA)
      const cB = Math.min(viewportWidth, xB)
      if (cB > cA) {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.25)'
        ctx.fillRect(cA, 0, cB - cA, RULER_HEIGHT)
      }
    }

    ctx.fillStyle = '#94a3b8'
    ctx.font = '500 10px "JetBrains Mono", monospace'
    ctx.textBaseline = 'middle'
    for (
      let t = Math.max(0, firstVisibleSec);
      t <= lastVisibleSec;
      t += timeStep
    ) {
      const x = KEY_GUTTER_WIDTH + t * pxPerSec - scrollLeft
      if (x < KEY_GUTTER_WIDTH + 4 || x > viewportWidth - 18) continue
      ctx.fillText(
        `${Number.isInteger(t) ? t : t.toFixed(1)}s`,
        x + 3,
        RULER_HEIGHT / 2,
      )
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)'
      ctx.beginPath()
      ctx.moveTo(x, RULER_HEIGHT - 6)
      ctx.lineTo(x, RULER_HEIGHT)
      ctx.stroke()
    }

    // 8. Columna lateral fija de teclado y nombres de nota
    ctx.fillStyle = '#0c0f17'
    ctx.fillRect(0, 0, KEY_GUTTER_WIDTH, canvasHeight)

    for (let i = 0; i < totalRows; i++) {
      const midi = maxMidi - i
      const y = RULER_HEIGHT + i * rowHeight
      const pc = ((midi % 12) + 12) % 12
      const isBlackKey = [1, 3, 6, 8, 10].includes(pc)
      const inScale = isMidiInScale(midi, activeKey)
      const isTonic = pc === activeKey.root

      ctx.fillStyle = isTonic
        ? 'rgba(34, 211, 238, 0.16)'
        : isBlackKey
          ? '#090b11'
          : '#131825'
      ctx.fillRect(0, y, KEY_GUTTER_WIDTH - 1, rowHeight)

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)'
      ctx.beginPath()
      ctx.moveTo(0, y + rowHeight)
      ctx.lineTo(KEY_GUTTER_WIDTH, y + rowHeight)
      ctx.stroke()

      if (rowHeight >= 10.5 || isTonic || pc === 0) {
        ctx.fillStyle = isTonic
          ? '#67e8f9'
          : inScale
            ? '#cbd5e1'
            : '#64748b'
        ctx.font = isTonic
          ? '700 10px "JetBrains Mono", monospace'
          : '500 9.5px "JetBrains Mono", monospace'
        ctx.textBaseline = 'middle'
        const keyLabel = formatMidiNoteName(midi, notation, activeKey, true)
        ctx.fillText(keyLabel, 6, y + rowHeight / 2 + 0.5)
      }
    }

    ctx.fillStyle = '#0a0d14'
    ctx.fillRect(0, 0, KEY_GUTTER_WIDTH, RULER_HEIGHT)
    ctx.fillStyle = '#64748b'
    ctx.font = '600 9.5px "Inter", sans-serif'
    ctx.textBaseline = 'middle'
    ctx.fillText('PIANO', 10, RULER_HEIGHT / 2)

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)'
    ctx.beginPath()
    ctx.moveTo(KEY_GUTTER_WIDTH, 0)
    ctx.lineTo(KEY_GUTTER_WIDTH, canvasHeight)
    ctx.stroke()

    // 9. Cabezal de reproducción (Playhead)
    const playheadX = KEY_GUTTER_WIDTH + playheadSec * pxPerSec - scrollLeft
    if (playheadX >= KEY_GUTTER_WIDTH && playheadX <= viewportWidth) {
      ctx.strokeStyle = '#f8fafc'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(playheadX, RULER_HEIGHT)
      ctx.lineTo(playheadX, canvasHeight)
      ctx.stroke()

      ctx.fillStyle = '#22d3ee'
      ctx.beginPath()
      ctx.moveTo(playheadX - 6, 4)
      ctx.lineTo(playheadX + 6, 4)
      ctx.lineTo(playheadX, RULER_HEIGHT - 2)
      ctx.closePath()
      ctx.fill()
    }

    ctx.restore()
  }, [
    viewportWidth,
    canvasHeight,
    getPlayheadSec,
    totalRows,
    maxMidi,
    rowHeight,
    activeKey,
    loopRange,
    pxPerSec,
    scrollLeft,
    gridHeight,
    pitchFrames,
    leadNotes,
    harmonyNotes,
    noteDiagnostics,
    notation,
    selectedNoteId,
    activeLayer,
    isPro,
  ])

  useEffect(() => {
    renderFrame()
    if (!isPlaying) return

    let rafId = 0
    const loop = () => {
      const scroller = scrollRef.current
      if (scroller && zoomMultiplier > 1.05) {
        const playheadPx = getPlayheadSec() * pxPerSec
        const visibleSpan = viewportWidth - KEY_GUTTER_WIDTH
        if (playheadPx > scroller.scrollLeft + visibleSpan - 36) {
          scroller.scrollLeft = Math.max(0, playheadPx - 48)
        } else if (playheadPx < scroller.scrollLeft) {
          scroller.scrollLeft = Math.max(0, playheadPx - 24)
        }
      }
      renderFrame()
      rafId = requestAnimationFrame(loop)
    }
    rafId = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(rafId)
  }, [
    isPlaying,
    renderFrame,
    zoomMultiplier,
    getPlayheadSec,
    pxPerSec,
    viewportWidth,
  ])

  const clientPointToTimeline = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    return {
      localX: clientX - rect.left,
      localY: clientY - rect.top,
    }
  }

  const localPointToTimeAndMidi = (localX: number, localY: number) => {
    const timeSec = Math.max(0, (localX - KEY_GUTTER_WIDTH + scrollLeft) / pxPerSec)
    const rowIdx = Math.floor((localY - RULER_HEIGHT) / rowHeight)
    const midi = Math.max(minMidi, Math.min(maxMidi, maxMidi - rowIdx))
    return { timeSec, midi }
  }

  const seekFromLocalX = (localX: number) => {
    const timelinePx = Math.max(0, localX - KEY_GUTTER_WIDTH + scrollLeft)
    const maxSeek = Math.max(durationSec, effectiveDuration)
    const targetSec = Math.max(0, Math.min(maxSeek, timelinePx / pxPerSec))
    onSeek(targetSec)
    requestAnimationFrame(renderFrame)
  }

  const findHitBaseNote = (
    localX: number,
    localY: number,
  ): { note: DetectedNote; onResizeEdge: boolean } | null => {
    if (localX < KEY_GUTTER_WIDTH || localY < RULER_HEIGHT) return null
    const clickTime = (localX - KEY_GUTTER_WIDTH + scrollLeft) / pxPerSec
    const clickRowFloat = (localY - RULER_HEIGHT) / rowHeight
    const clickMidiFloat = maxMidi - clickRowFloat + 0.5

    for (let i = leadNotes.length - 1; i >= 0; i--) {
      const note = leadNotes[i]
      const noteLeftPx = KEY_GUTTER_WIDTH + note.startTime * pxPerSec - scrollLeft
      const noteWidthPx = Math.max(10, note.duration * pxPerSec)
      const noteRightPx = noteLeftPx + noteWidthPx
      const minWTime = Math.max(note.duration, 12 / pxPerSec)

      if (
        clickTime >= note.startTime - 0.02 &&
        clickTime <= note.startTime + minWTime + 0.03 &&
        Math.abs(clickMidiFloat - note.midi) <= 0.68
      ) {
        const edgeThresholdPx = Math.min(11, Math.max(6, noteWidthPx * 0.3))
        const onResizeEdge = Math.abs(localX - noteRightPx) <= edgeThresholdPx
        return { note, onResizeEdge }
      }
    }
    return null
  }

  const findClickedHarmonyNote = (
    localX: number,
    localY: number,
  ): HarmonyNote | null => {
    if (localX < KEY_GUTTER_WIDTH || localY < RULER_HEIGHT) return null
    const clickTime = (localX - KEY_GUTTER_WIDTH + scrollLeft) / pxPerSec
    const clickRowFloat = (localY - RULER_HEIGHT) / rowHeight
    const clickMidiFloat = maxMidi - clickRowFloat + 0.5

    for (let i = harmonyNotes.length - 1; i >= 0; i--) {
      const hNote = harmonyNotes[i]
      const minWTime = Math.max(hNote.duration, 12 / pxPerSec)
      if (
        clickTime >= hNote.startTime - 0.02 &&
        clickTime <= hNote.startTime + minWTime + 0.02 &&
        Math.abs(clickMidiFloat - hNote.midi) <= 0.68
      ) {
        return hNote
      }
    }
    return null
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = clientPointToTimeline(e.clientX, e.clientY)
    if (!pt) return

    // 1. Clic en el teclado lateral izquierdo: audicionar o insertar en Modo Pro si está en herramienta Dibujar
    if (pt.localX < KEY_GUTTER_WIDTH && pt.localY >= RULER_HEIGHT) {
      const rowIdx = Math.floor((pt.localY - RULER_HEIGHT) / rowHeight)
      const midi = Math.max(minMidi, Math.min(maxMidi, maxMidi - rowIdx))
      onAuditionMidi(midi)
      return
    }

    // 2. Clic o arrastre en la regla superior: mover cabezal (seek)
    if (pt.localY <= RULER_HEIGHT && pt.localX >= KEY_GUTTER_WIDTH) {
      dragRef.current = { kind: 'scrub' }
      e.currentTarget.setPointerCapture(e.pointerId)
      seekFromLocalX(pt.localX)
      return
    }

    // 3. Interacciones avanzadas de Modo Pro
    if (isPro) {
      const hitBase = findHitBaseNote(pt.localX, pt.localY)
      const hitHarmony = findClickedHarmonyNote(pt.localX, pt.localY)

      // Herramienta Borrar
      if (tool === 'erase') {
        if (hitBase) {
          onDeleteBaseNote(hitBase.note.id)
          if (selectedNoteId === hitBase.note.id) onSelectNoteId(null)
          return
        }
        if (hitHarmony) {
          onDeleteBaseNote(hitHarmony.sourceNoteId)
          if (selectedNoteId === hitHarmony.sourceNoteId) onSelectNoteId(null)
          return
        }
        return
      }

      // Herramienta Escribir / Dibujar nota (Lápiz)
      if (tool === 'draw') {
        if (hitBase && hitBase.onResizeEdge) {
          setSelectedLayer('base')
          onSelectNoteId(hitBase.note.id)
          onBeginBaseNoteGesture()
          dragRef.current = {
            kind: 'resize-base',
            noteId: hitBase.note.id,
            startClientX: e.clientX,
            initialDuration: hitBase.note.duration,
            movedYet: false,
          }
          e.currentTarget.setPointerCapture(e.pointerId)
          return
        }

        const { timeSec, midi } = localPointToTimeAndMidi(pt.localX, pt.localY)
        const snappedStart = Number(Math.max(0, timeSec).toFixed(3))
        const newId = onAddBaseNote({
          midi,
          startTime: snappedStart,
          duration: 0.35,
        })
        setSelectedLayer('base')
        onSelectNoteId(newId)
        onAuditionMidi(midi)
        dragRef.current = {
          kind: 'draw-base',
          noteId: newId,
          anchorStartTime: snappedStart,
        }
        e.currentTarget.setPointerCapture(e.pointerId)
        return
      }

      // Herramienta Seleccionar / Mover / Redimensionar (Select)
      // Si la capa activa es 'base' priorizamos hitBase; si no hay hitBase probamos hitHarmony
      const preferBaseFirst = selectedLayer === 'base'
      if (preferBaseFirst && hitBase) {
        setSelectedLayer('base')
        onSelectNoteId(hitBase.note.id)
        onAuditionMidi(hitBase.note.midi)
        onBeginBaseNoteGesture()

        if (hitBase.onResizeEdge) {
          dragRef.current = {
            kind: 'resize-base',
            noteId: hitBase.note.id,
            startClientX: e.clientX,
            initialDuration: hitBase.note.duration,
            movedYet: false,
          }
        } else {
          dragRef.current = {
            kind: 'move-base',
            noteId: hitBase.note.id,
            startClientX: e.clientX,
            startClientY: e.clientY,
            initialStartTime: hitBase.note.startTime,
            initialMidi: hitBase.note.midi,
            lastAuditionedMidi: hitBase.note.midi,
            movedYet: false,
          }
        }
        e.currentTarget.setPointerCapture(e.pointerId)
        return
      }

      if (hitHarmony) {
        setSelectedLayer('harmony')
        onSelectNoteId(hitHarmony.sourceNoteId)
        onAuditionMidi(hitHarmony.midi)
        return
      }

      if (hitBase) {
        setSelectedLayer('base')
        onSelectNoteId(hitBase.note.id)
        onAuditionMidi(hitBase.note.midi)
        onBeginBaseNoteGesture()
        dragRef.current = hitBase.onResizeEdge
          ? {
              kind: 'resize-base',
              noteId: hitBase.note.id,
              startClientX: e.clientX,
              initialDuration: hitBase.note.duration,
              movedYet: false,
            }
          : {
              kind: 'move-base',
              noteId: hitBase.note.id,
              startClientX: e.clientX,
              startClientY: e.clientY,
              initialStartTime: hitBase.note.startTime,
              initialMidi: hitBase.note.midi,
              lastAuditionedMidi: hitBase.note.midi,
              movedYet: false,
            }
        e.currentTarget.setPointerCapture(e.pointerId)
        return
      }

      // Clic en espacio vacío en Modo Pro: deselecciona y mueve el cabezal
      onSelectNoteId(null)
      if (pt.localX >= KEY_GUTTER_WIDTH) {
        seekFromLocalX(pt.localX)
      }
      return
    }

    // 4. Modo Fácil: clic en nota dorada de segunda voz o mover cabezal
    const clickedHarmony = findClickedHarmonyNote(pt.localX, pt.localY)
    if (clickedHarmony) {
      onSelectNoteId(clickedHarmony.sourceNoteId)
      onAuditionMidi(clickedHarmony.midi)
      return
    }

    onSelectNoteId(null)
    if (durationSec > 0 && pt.localX >= KEY_GUTTER_WIDTH) {
      seekFromLocalX(pt.localX)
    }
  }

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isPro) return
    const pt = clientPointToTimeline(e.clientX, e.clientY)
    if (!pt || pt.localX < KEY_GUTTER_WIDTH || pt.localY < RULER_HEIGHT) return

    const existing = findHitBaseNote(pt.localX, pt.localY)
    if (existing) return

    const { timeSec, midi } = localPointToTimeAndMidi(pt.localX, pt.localY)
    const newId = onAddBaseNote({
      midi,
      startTime: Number(Math.max(0, timeSec).toFixed(3)),
      duration: stepDurationSec,
    })
    setSelectedLayer('base')
    onSelectNoteId(newId)
    onAuditionMidi(midi)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = clientPointToTimeline(e.clientX, e.clientY)
    if (!pt) return

    const activeDrag = dragRef.current
    if (!activeDrag) {
      if (!isPro) return
      if (pt.localX < KEY_GUTTER_WIDTH && pt.localY >= RULER_HEIGHT) {
        setHoverCursor('pointer')
        return
      }
      if (tool === 'draw') {
        const hit = findHitBaseNote(pt.localX, pt.localY)
        setHoverCursor(hit?.onResizeEdge ? 'ew-resize' : 'crosshair')
        return
      }
      if (tool === 'erase') {
        const hit =
          findHitBaseNote(pt.localX, pt.localY) ||
          findClickedHarmonyNote(pt.localX, pt.localY)
        setHoverCursor(hit ? 'pointer' : 'not-allowed')
        return
      }
      const hitBase = findHitBaseNote(pt.localX, pt.localY)
      if (hitBase) {
        setHoverCursor(hitBase.onResizeEdge ? 'ew-resize' : 'grab')
      } else if (findClickedHarmonyNote(pt.localX, pt.localY)) {
        setHoverCursor('pointer')
      } else {
        setHoverCursor('default')
      }
      return
    }

    if (activeDrag.kind === 'scrub') {
      seekFromLocalX(pt.localX)
      return
    }

    if (activeDrag.kind === 'move-base') {
      const dx = e.clientX - activeDrag.startClientX
      const dy = e.clientY - activeDrag.startClientY
      if (!activeDrag.movedYet && Math.hypot(dx, dy) < 4) return
      activeDrag.movedYet = true

      const deltaTime = dx / pxPerSec
      const deltaRows = Math.round(dy / rowHeight)
      const nextMidi = Math.max(
        24,
        Math.min(102, activeDrag.initialMidi - deltaRows),
      )
      const nextStartTime = Number(
        Math.max(0, activeDrag.initialStartTime + deltaTime).toFixed(3),
      )

      onUpdateBaseNote(
        activeDrag.noteId,
        { midi: nextMidi, startTime: nextStartTime },
        false,
      )

      if (nextMidi !== activeDrag.lastAuditionedMidi) {
        activeDrag.lastAuditionedMidi = nextMidi
        onAuditionMidi(nextMidi)
      }
      return
    }

    if (activeDrag.kind === 'resize-base') {
      const dx = e.clientX - activeDrag.startClientX
      if (!activeDrag.movedYet && Math.abs(dx) < 3) return
      activeDrag.movedYet = true

      const nextDuration = Number(
        Math.max(0.08, activeDrag.initialDuration + dx / pxPerSec).toFixed(3),
      )
      onUpdateBaseNote(activeDrag.noteId, { duration: nextDuration }, false)
      return
    }

    if (activeDrag.kind === 'draw-base') {
      const { timeSec } = localPointToTimeAndMidi(pt.localX, pt.localY)
      const nextDur = Number(
        Math.max(0.12, timeSec - activeDrag.anchorStartTime).toFixed(3),
      )
      onUpdateBaseNote(activeDrag.noteId, { duration: nextDur }, false)
    }
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current) {
      dragRef.current = null
      try {
        e.currentTarget.releasePointerCapture(e.pointerId)
      } catch {
        // ignore
      }
    }
  }

  // Escritura paso a paso desde el teclado virtual de piano
  const handleVirtualPianoKeyTrigger = (midi: number) => {
    onAuditionMidi(midi)
    if (!pianoWriteEnabled) return

    const insertTime = Number(Math.max(0, getPlayheadSec()).toFixed(3))
    const newId = onAddBaseNote({
      midi,
      startTime: insertTime,
      duration: stepDurationSec,
    })
    setSelectedLayer('base')
    onSelectNoteId(newId)
    onSeek(Number((insertTime + stepDurationSec).toFixed(3)))
    requestAnimationFrame(renderFrame)
  }

  const handleAdvanceSilence = () => {
    const nextSec = Number((getPlayheadSec() + stepDurationSec).toFixed(3))
    onSeek(nextSec)
    requestAnimationFrame(renderFrame)
  }

  const selectedBaseDiag = selectedBaseNote
    ? noteDiagnostics[selectedBaseNote.id]
    : undefined

  return (
    <section
      className="studio-panel rounded-2xl p-4 sm:p-6 space-y-3.5"
      aria-label={
        isPro ? 'Editor DAW Piano Roll y escritura en piano' : 'Mapa visual de tus notas'
      }
    >
      {/* Cabecera del Piano Roll (Modo Pro vs Modo Fácil) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base sm:text-lg font-bold text-slate-100 flex items-center gap-2">
            {isPro ? (
              <>
                <span className="w-2 h-2 rounded-full bg-cyan-400" />
                <span>4. Piano Roll Interactivo — Edición de Notas Base y 2da Voz</span>
              </>
            ) : (
              'Mapa visual de tus notas'
            )}
          </h2>
          <div className="flex flex-wrap items-center gap-3.5 text-xs">
            <span className="inline-flex items-center gap-1.5 text-slate-200">
              <span className="w-3 h-3 rounded bg-cyan-500 border border-cyan-300 inline-block" />
              <strong>{isPro ? 'Voz base (editable):' : 'Celeste:'}</strong>{' '}
              {isPro ? 'Arrastra para afinar o estira el borde derecho' : 'Lo que tú cantaste'}
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-200">
              <span className="w-3 h-3 rounded bg-amber-500 border border-amber-300 inline-block" />
              <strong>{isPro ? '2da Voz (piano):' : 'Dorado:'}</strong>{' '}
              {isPro ? 'Armonía diatónica automática' : 'Tu segunda voz en piano'}
            </span>
            {isPro && (
              <span className="inline-flex items-center gap-1.5 text-rose-200">
                <span className="w-3 h-3 rounded bg-rose-600 border border-rose-300 inline-block" />
                <strong>Rosado:</strong> Fuera de {formatKeySignature(activeKey, notation)}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            id="btn-zoom-out"
            type="button"
            onClick={() =>
              setZoomMultiplier((z) => Math.max(1, Number((z / 1.35).toFixed(2))))
            }
            disabled={zoomMultiplier <= 1}
            className="p-2 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-700/80 text-slate-300 disabled:opacity-40 cursor-pointer"
            title="Alejar vista"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            id="btn-zoom-fit"
            type="button"
            onClick={() => {
              setZoomMultiplier(1)
              if (scrollRef.current) scrollRef.current.scrollLeft = 0
            }}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-700/80 text-xs font-medium text-slate-300 flex items-center gap-1 cursor-pointer"
            title="Ajustar toda la línea de tiempo"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            Ver todo
          </button>
          <button
            id="btn-zoom-in"
            type="button"
            onClick={() =>
              setZoomMultiplier((z) => Math.min(6, Number((z * 1.35).toFixed(2))))
            }
            className="p-2 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-700/80 text-slate-300 cursor-pointer"
            title="Acercar vista"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Barra de Herramientas DAW (Exclusiva de Modo Pro) */}
      {isPro && (
        <div className="studio-inset rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* Herramientas: Seleccionar/Mover, Escribir/Dibujar, Borrar */}
            <div
              className="inline-flex rounded-lg bg-[#080a0f] p-1 border border-slate-800"
              role="group"
              aria-label="Herramientas de edición de Piano Roll"
            >
              <button
                id="btn-tool-select"
                type="button"
                onClick={() => setTool('select')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                  tool === 'select'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
                title="Seleccionar, mover nota (arriba/abajo/tiempo) o estirar duración desde el borde derecho (Atajo: V)"
              >
                <MousePointer className="w-3.5 h-3.5" />
                Mover / Duración
              </button>
              <button
                id="btn-tool-draw"
                type="button"
                onClick={() => {
                  setTool('draw')
                  setSelectedLayer('base')
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                  tool === 'draw'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
                title="Haz clic y arrastra en la cuadrícula para escribir nuevas notas base (Atajo: B)"
              >
                <Pencil className="w-3.5 h-3.5" />
                Escribir en rejilla
              </button>
              <button
                id="btn-tool-erase"
                type="button"
                onClick={() => setTool('erase')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                  tool === 'erase'
                    ? 'bg-rose-500 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
                title="Haz clic sobre cualquier nota para eliminarla (Atajo: E)"
              >
                <Eraser className="w-3.5 h-3.5" />
                Borrar
              </button>
            </div>

            {/* Selector rápido de capa prioritaria */}
            <div
              className="inline-flex rounded-lg bg-[#080a0f] p-1 border border-slate-800"
              role="group"
              aria-label="Capa prioritaria al hacer clic"
            >
              <button
                id="btn-layer-base"
                type="button"
                onClick={() => setSelectedLayer('base')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  selectedLayer === 'base'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Editar Notas Base
              </button>
              <button
                id="btn-layer-harmony"
                type="button"
                onClick={() => setSelectedLayer('harmony')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  selectedLayer === 'harmony'
                    ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Editar 2da Voz
              </button>
            </div>

            {/* Botón para abrir/cerrar el Teclado de Piano interactivo para escribir notas */}
            <button
              id="btn-toggle-piano-writer"
              type="button"
              onClick={() => setShowPianoWriter((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                showPianoWriter
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-slate-800/90 hover:bg-slate-700 text-amber-200 border-slate-700'
              }`}
            >
              <Piano className="w-3.5 h-3.5" />
              {showPianoWriter ? 'Ocultar Teclado Piano' : 'Escribir con Teclado Piano'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {outOfScaleBaseCount > 0 && (
              <button
                id="btn-snap-all-out-of-scale"
                type="button"
                onClick={onSnapAllOutOfScaleNotes}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/50 text-xs font-bold text-rose-200 transition-colors cursor-pointer"
                title="Mueve automáticamente las notas fuera de escala al grado diatónico más cercano"
              >
                <Wand2 className="w-3.5 h-3.5 text-rose-300" />
                Afinar {outOfScaleBaseCount} fuera de escala
              </button>
            )}

            <button
              id="btn-undo-base-edit"
              type="button"
              disabled={!canUndoBaseEdits}
              onClick={onUndoBaseEdit}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 disabled:opacity-35 cursor-pointer"
              title="Deshacer último cambio en notas base (Ctrl+Z)"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Deshacer
            </button>

            {hasCustomBaseEdits && hasDetectedAudioNotes && (
              <button
                id="btn-reset-base-notes"
                type="button"
                onClick={onResetBaseNotesToDetected}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-300 cursor-pointer"
                title="Volver a las notas originales detectadas del audio"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restaurar detectadas
              </button>
            )}
          </div>
        </div>
      )}

      {/* Teclado de Piano Interactivo para Escribir Notas paso a paso (Modo Pro) */}
      {isPro && (showPianoWriter || leadNotes.length === 0) && (
        <div
          id="virtual-piano-writer-panel"
          className="studio-inset rounded-xl p-3.5 space-y-3 border border-amber-500/25"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <Piano className="w-4 h-4" />
                Teclado para escribir notas en el cabezal ({getPlayheadSec().toFixed(2)}s):
              </span>
              <button
                id="btn-piano-write-toggle"
                type="button"
                onClick={() => setPianoWriteEnabled((v) => !v)}
                className={`px-2.5 py-1 rounded-md text-xs font-bold border transition-colors cursor-pointer ${
                  pianoWriteEnabled
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    : 'bg-slate-800 border-slate-700 text-slate-300'
                }`}
              >
                {pianoWriteEnabled
                  ? '● Modo Escritura Activo (Inserta nota al tocar)'
                  : 'Modo Solo Audición (Probar sonido)'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Duración de la nota que se escribe */}
              <div className="inline-flex items-center rounded-lg bg-[#080a0f] p-0.5 border border-slate-800">
                {STEP_DURATION_OPTIONS.map((opt) => (
                  <button
                    key={opt.sec}
                    type="button"
                    onClick={() => setStepDurationSec(opt.sec)}
                    className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                      stepDurationSec === opt.sec
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                id="btn-piano-insert-rest"
                type="button"
                onClick={handleAdvanceSilence}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
                title="Avanzar el cabezal dejando un silencio"
              >
                <Plus className="w-3 h-3" />
                Silencio (+{stepDurationSec}s)
              </button>

              <div className="inline-flex items-center gap-1 text-xs">
                <button
                  type="button"
                  disabled={pianoBaseOctave <= 2}
                  onClick={() => setPianoBaseOctave((o) => Math.max(2, o - 1))}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  Oct -
                </button>
                <span className="font-mono-num text-slate-400 px-1">
                  C{pianoBaseOctave}–B{pianoBaseOctave + 1}
                </span>
                <button
                  type="button"
                  disabled={pianoBaseOctave >= 5}
                  onClick={() => setPianoBaseOctave((o) => Math.min(5, o + 1))}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  Oct +
                </button>
              </div>
            </div>
          </div>

          {/* 2 Octavas interactivas con indicación visual de notas en la escala */}
          <div className="overflow-x-auto pb-1">
            <div className="min-w-[540px] grid grid-cols-2 gap-0.5 select-none">
              {[pianoBaseOctave, pianoBaseOctave + 1].map((oct) => {
                const octaveBaseMidi = (oct + 1) * 12
                return (
                  <div
                    key={oct}
                    className="relative h-28 rounded-lg overflow-hidden border border-slate-800 bg-slate-950"
                  >
                    {/* 7 Teclas blancas */}
                    <div className="grid grid-cols-7 h-full">
                      {WHITE_SEMITONES_IN_OCTAVE.map((semi) => {
                        const midi = octaveBaseMidi + semi
                        const inScale = isMidiInScale(midi, activeKey)
                        const isTonic =
                          ((midi % 12) + 12) % 12 === activeKey.root
                        const label = formatMidiNoteName(
                          midi,
                          notation,
                          activeKey,
                          semi === 0,
                        )
                        return (
                          <button
                            key={midi}
                            id={`btn-virtual-key-${midi}`}
                            type="button"
                            onClick={() => handleVirtualPianoKeyTrigger(midi)}
                            className={`relative h-full border-r last:border-r-0 border-slate-300 flex flex-col items-center justify-end pb-2 transition-colors cursor-pointer ${
                              isTonic
                                ? 'bg-cyan-100 hover:bg-cyan-200 active:bg-cyan-300 text-slate-950'
                                : inScale
                                  ? 'bg-slate-100 hover:bg-amber-100 active:bg-amber-200 text-slate-900'
                                  : 'bg-slate-300/85 hover:bg-slate-200 text-slate-600'
                            }`}
                          >
                            {inScale && (
                              <span
                                className={`w-2 h-2 rounded-full mb-1 ${
                                  isTonic ? 'bg-cyan-600' : 'bg-amber-500'
                                }`}
                              />
                            )}
                            <span className="text-[11px] font-bold font-mono-num">
                              {label}
                            </span>
                          </button>
                        )
                      })}
                    </div>

                    {/* 5 Teclas negras superpuestas */}
                    {BLACK_KEY_SPECS.map((bk) => {
                      const midi = octaveBaseMidi + bk.semitone
                      const inScale = isMidiInScale(midi, activeKey)
                      const isTonic = ((midi % 12) + 12) % 12 === activeKey.root
                      const label = formatMidiNoteName(
                        midi,
                        notation,
                        activeKey,
                        false,
                      )
                      return (
                        <button
                          key={midi}
                          id={`btn-virtual-key-${midi}`}
                          type="button"
                          onClick={() => handleVirtualPianoKeyTrigger(midi)}
                          style={{ left: `${bk.leftPercent}%` }}
                          className={`absolute top-0 -translate-x-1/2 w-[10.5%] h-[60%] rounded-b-md border flex flex-col items-center justify-end pb-1.5 z-10 shadow-md transition-colors cursor-pointer ${
                            isTonic
                              ? 'bg-cyan-700 hover:bg-cyan-600 border-cyan-300 text-white'
                              : inScale
                                ? 'bg-slate-900 hover:bg-slate-800 border-amber-400/70 text-amber-200'
                                : 'bg-slate-950 hover:bg-slate-900 border-slate-700 text-slate-400'
                          }`}
                        >
                          <span className="text-[9.5px] font-bold font-mono-num">
                            {label}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* Barra Inspectora de Nota Seleccionada (Nota Base en Modo Pro vs Nota 2da Voz) */}
      {isPro && activeLayer === 'base' && selectedBaseNote ? (
        <div
          id="base-note-inspector-bar"
          className="rounded-xl bg-cyan-950/35 border border-cyan-400/50 p-3.5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
              <span className="text-cyan-200 font-bold">Nota Base seleccionada:</span>
              <span className="font-mono-num px-2.5 py-0.5 rounded-lg bg-cyan-400 text-slate-950 font-extrabold">
                {formatMidiNoteName(
                  selectedBaseNote.midi,
                  notation,
                  activeKey,
                  true,
                )}
              </span>
              <span className="font-mono-num text-xs text-slate-300">
                Inicio: {selectedBaseNote.startTime.toFixed(2)}s · Duración:{' '}
                {selectedBaseNote.duration.toFixed(2)}s
              </span>

              {selectedBaseDiag && !selectedBaseDiag.inChosenScale ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-400/50 text-xs font-bold text-rose-200">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-300" />
                  {selectedBaseDiag.label}
                </span>
              ) : selectedBaseDiag &&
                selectedBaseDiag.centsOffset !== null &&
                Math.abs(selectedBaseDiag.centsOffset) >= 18 ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-xs font-semibold text-amber-200">
                  {selectedBaseDiag.label}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-xs font-semibold text-emerald-300">
                  <Check className="w-3.5 h-3.5" />
                  En escala
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {selectedBaseDiag && !selectedBaseDiag.inChosenScale && (
                <button
                  id="btn-snap-single-base-note"
                  type="button"
                  onClick={() => onSnapSingleBaseNoteToScale(selectedBaseNote.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Mover a{' '}
                  {formatMidiNoteName(
                    selectedBaseDiag.nearestScaleMidi,
                    notation,
                    activeKey,
                    true,
                  )}
                </button>
              )}

              <button
                id="btn-delete-base-note"
                type="button"
                onClick={() => {
                  onDeleteBaseNote(selectedBaseNote.id)
                  onSelectNoteId(null)
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/50 text-xs font-bold text-rose-200 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Eliminar nota
              </button>
            </div>
          </div>

          {/* Controles precisos de Altura (Nota), Duración y Tiempo */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1 border-t border-cyan-500/20 text-xs">
            {/* Cambiar nota (+/- semitono) */}
            <div className="flex items-center gap-1.5">
              <span className="text-slate-300 font-semibold shrink-0">Nota:</span>
              <button
                id="btn-base-pitch-down"
                type="button"
                onClick={() => {
                  const nextMidi = Math.max(24, selectedBaseNote.midi - 1)
                  onUpdateBaseNote(selectedBaseNote.id, { midi: nextMidi }, true)
                  onAuditionMidi(nextMidi)
                }}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-200 font-semibold cursor-pointer"
              >
                <ArrowDown className="w-3.5 h-3.5" />
                -1 semitono
              </button>
              <button
                id="btn-base-pitch-up"
                type="button"
                onClick={() => {
                  const nextMidi = Math.min(102, selectedBaseNote.midi + 1)
                  onUpdateBaseNote(selectedBaseNote.id, { midi: nextMidi }, true)
                  onAuditionMidi(nextMidi)
                }}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-200 font-semibold cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5" />
                +1 semitono
              </button>
            </div>

            {/* Alterar cuánto dura la nota */}
            <div className="flex items-center gap-2">
              <span className="text-slate-300 font-semibold shrink-0">
                Duración:
              </span>
              <button
                id="btn-base-dur-shorter"
                type="button"
                onClick={() =>
                  onUpdateBaseNote(
                    selectedBaseNote.id,
                    {
                      duration: Math.max(
                        0.08,
                        Number((selectedBaseNote.duration - 0.1).toFixed(2)),
                      ),
                    },
                    true,
                  )
                }
                className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-mono-num cursor-pointer"
              >
                -0.1s
              </button>
              <input
                id="slider-base-note-duration"
                type="range"
                min={0.08}
                max={3.5}
                step={0.02}
                value={Math.min(3.5, selectedBaseNote.duration)}
                onPointerDown={() => onBeginBaseNoteGesture()}
                onChange={(e) =>
                  onUpdateBaseNote(
                    selectedBaseNote.id,
                    { duration: Number(e.target.value) },
                    false,
                  )
                }
                aria-label="Duración de la nota en segundos"
                className="flex-1 studio-slider"
              />
              <button
                id="btn-base-dur-longer"
                type="button"
                onClick={() =>
                  onUpdateBaseNote(
                    selectedBaseNote.id,
                    {
                      duration: Number(
                        (selectedBaseNote.duration + 0.1).toFixed(2),
                      ),
                    },
                    true,
                  )
                }
                className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-mono-num cursor-pointer"
              >
                +0.1s
              </button>
            </div>

            {/* Desplazar inicio en el tiempo */}
            <div className="flex items-center gap-1.5">
              <span className="text-slate-300 font-semibold shrink-0">
                Tiempo:
              </span>
              <button
                id="btn-base-time-left"
                type="button"
                onClick={() =>
                  onUpdateBaseNote(
                    selectedBaseNote.id,
                    {
                      startTime: Math.max(
                        0,
                        Number((selectedBaseNote.startTime - 0.05).toFixed(3)),
                      ),
                    },
                    true,
                  )
                }
                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                -50 ms
              </button>
              <button
                id="btn-base-time-right"
                type="button"
                onClick={() =>
                  onUpdateBaseNote(
                    selectedBaseNote.id,
                    {
                      startTime: Number(
                        (selectedBaseNote.startTime + 0.05).toFixed(3),
                      ),
                    },
                    true,
                  )
                }
                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
              >
                +50 ms
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      ) : selectedHarmonyNote ? (
        <div
          id="harmony-note-editor-bar"
          className="rounded-xl bg-amber-500/15 border border-amber-400/50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-amber-200 font-semibold">
              {isPro ? 'Nota de 2da Voz:' : 'Nota elegida del piano:'}
            </span>
            <span className="font-mono-num px-2.5 py-0.5 rounded-lg bg-amber-400 text-slate-950 font-bold">
              {formatMidiNoteName(
                selectedHarmonyNote.midi,
                notation,
                activeKey,
                isPro,
              )}
            </span>
            <span className="text-xs text-slate-300">
              (acompaña a tu nota{' '}
              <strong className="text-cyan-300">
                {formatMidiNoteName(
                  selectedHarmonyNote.sourceMidi,
                  notation,
                  activeKey,
                  isPro,
                )}
              </strong>
              )
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isPro && (
              <button
                type="button"
                onClick={() => setSelectedLayer('base')}
                className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-xs font-bold text-cyan-200 cursor-pointer"
              >
                Editar su nota base
              </button>
            )}
            <button
              id="btn-note-semitone-down"
              type="button"
              onClick={() =>
                onAdjustHarmonySemitone(selectedHarmonyNote.sourceNoteId, -1)
              }
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-amber-400/50 text-xs font-semibold text-amber-200 cursor-pointer"
            >
              <ArrowDown className="w-4 h-4" />
              {isPro ? '-1 semitono' : 'Bajar un poquito'}
            </button>
            <button
              id="btn-note-semitone-up"
              type="button"
              onClick={() =>
                onAdjustHarmonySemitone(selectedHarmonyNote.sourceNoteId, 1)
              }
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-amber-400/50 text-xs font-semibold text-amber-200 cursor-pointer"
            >
              <ArrowUp className="w-4 h-4" />
              {isPro ? '+1 semitono' : 'Subir un poquito'}
            </button>
            {selectedHarmonyNote.manualSemitoneOffset !== 0 && (
              <button
                id="btn-note-semitone-reset"
                type="button"
                onClick={() =>
                  onResetSingleHarmonyNote(selectedHarmonyNote.sourceNoteId)
                }
                className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {isPro ? 'Reset' : 'Dejar original'}
              </button>
            )}
          </div>
        </div>
      ) : (
        <p className="text-xs sm:text-sm text-slate-400">
          {isPro ? (
            <>
              <strong>Modo Pro:</strong> Arrastra una nota{' '}
              <strong className="text-cyan-300">celeste</strong> hacia arriba/abajo para corregir su afinación, estira su{' '}
              <strong>borde derecho</strong> para cambiar cuánto dura, haz doble clic (o usa{' '}
              <strong className="text-amber-300">Escribir en rejilla / Teclado Piano</strong>) para crear notas y pulsa{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[11px]">
                Supr
              </kbd>{' '}
              para borrar.
            </>
          ) : (
            <>
              Si alguna nota <strong className="text-amber-300">dorada</strong> no te convence al escucharla, tócala aquí abajo para subirla o bajarla un poquito.
            </>
          )}
        </p>
      )}

      {/* Viewport del Canvas */}
      <div
        ref={viewportRef}
        className="relative rounded-xl overflow-hidden border border-slate-800/90 bg-[#0b0e15]"
      >
        <canvas
          ref={canvasRef}
          id="piano-roll-canvas"
          style={{
            width: '100%',
            height: `${canvasHeight}px`,
            cursor: isPro ? hoverCursor : 'crosshair',
          }}
          className="block select-none touch-none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onDoubleClick={handleDoubleClick}
        />

        {/* Estado vacío guiado */}
        {leadNotes.length === 0 && (
          <div className="absolute inset-0 left-[62px] top-[28px] flex flex-col items-center justify-center text-center p-6 pointer-events-none bg-[#0b0e15]/65">
            <p className="text-sm font-semibold text-slate-200">
              {isPro
                ? 'Lienzo listo: graba tu voz, toca las teclas del piano arriba o haz doble clic aquí para escribir notas'
                : 'Aquí aparecerán tus notas cuando grabes tu voz'}
            </p>
            <p className="text-xs text-slate-400 mt-1 max-w-md">
              {isPro ? (
                <>
                  Cada nota que escribas generará automáticamente su segunda voz diatónica en{' '}
                  <strong className="text-cyan-300">
                    {formatKeySignature(activeKey, notation)}
                  </strong>
                  .
                </>
              ) : (
                <>
                  No escuchamos notas claras. Intenta grabar otra vez cantando más fuerte, o toca{' '}
                  <strong className="text-amber-300">Prueba con un ejemplo</strong> arriba.
                </>
              )}
            </p>
          </div>
        )}

        {/* Barra de desplazamiento horizontal con zoom */}
        <div
          ref={scrollRef}
          onScroll={(e) => {
            setScrollLeft(e.currentTarget.scrollLeft)
          }}
          className={`overflow-x-auto ${
            zoomMultiplier > 1.01
              ? 'h-3.5 border-t border-slate-800/80 bg-[#090b10]'
              : 'h-0 overflow-hidden'
          }`}
        >
          <div style={{ width: `${virtualContentWidth}px`, height: '1px' }} />
        </div>
      </div>
    </section>
  )
}
