import {
  ArrowDown,
  ArrowUp,
  Maximize2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { formatMidiNoteName, isMidiInScale } from '../music/theory'
import type {
  DetectedNote,
  HarmonyNote,
  KeySignature,
  LoopRange,
  NotationSystem,
  PitchFrame,
} from '../types/studio'

interface PianoRollProps {
  leadNotes: DetectedNote[];
  harmonyNotes: HarmonyNote[];
  pitchFrames: PitchFrame[];
  durationSec: number;
  activeKey: KeySignature;
  notation: NotationSystem;
  loopRange: LoopRange;
  isPlaying: boolean;
  getPlayheadSec: () => number;
  onSeek: (songSeconds: number) => void;
  onAdjustHarmonySemitone: (noteId: string, deltaSemitones: number) => void;
  onResetSingleHarmonyNote: (noteId: string) => void;
  onAuditionMidi: (midi: number) => void;
}

const KEY_GUTTER_WIDTH = 60
const RULER_HEIGHT = 28
const CANVAS_HEIGHT = 360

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
  leadNotes,
  harmonyNotes,
  pitchFrames,
  durationSec,
  activeKey,
  notation,
  loopRange,
  isPlaying,
  getPlayheadSec,
  onSeek,
  onAdjustHarmonySemitone,
  onResetSingleHarmonyNote,
  onAuditionMidi,
}: PianoRollProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const [viewportWidth, setViewportWidth] = useState(860)
  const [zoomMultiplier, setZoomMultiplier] = useState(1)
  const [scrollLeft, setScrollLeft] = useState(0)
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null)
  const isScrubbingRulerRef = useRef(false)

  // Rango vertical MIDI dinámico adaptado a las notas principal + segunda voz
  const { minMidi, maxMidi } = useMemo(() => {
    if (leadNotes.length === 0 && harmonyNotes.length === 0) {
      return { minMidi: 55, maxMidi: 76 } // Sol3 a Mi5 por defecto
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
    const paddedMin = Math.max(24, minVal - 3)
    const paddedMax = Math.min(102, Math.max(paddedMin + 14, maxVal + 3))
    return { minMidi: paddedMin, maxMidi: paddedMax }
  }, [leadNotes, harmonyNotes])

  // Observar ancho real del contenedor para renderizado virtual libre de límites de textura móvil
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

  // Atajos de teclado (↑ / ↓) cuando hay una nota de segunda voz seleccionada
  useEffect(() => {
    if (!selectedNoteId) return
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        onAdjustHarmonySemitone(selectedNoteId, 1)
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        onAdjustHarmonySemitone(selectedNoteId, -1)
      } else if (e.key === 'Escape') {
        setSelectedNoteId(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedNoteId, onAdjustHarmonySemitone])

  const effectiveDuration = Math.max(3, durationSec)
  const timelineAvailableWidth = Math.max(200, viewportWidth - KEY_GUTTER_WIDTH - 16)
  const basePxPerSec = timelineAvailableWidth / effectiveDuration
  const pxPerSec = basePxPerSec * zoomMultiplier
  const virtualContentWidth = Math.max(
    viewportWidth,
    Math.ceil(KEY_GUTTER_WIDTH + effectiveDuration * pxPerSec + 24),
  )

  const totalRows = maxMidi - minMidi + 1
  const gridHeight = CANVAS_HEIGHT - RULER_HEIGHT
  const rowHeight = gridHeight / totalRows

  const selectedHarmonyNote = useMemo(
    () => harmonyNotes.find((n) => n.sourceNoteId === selectedNoteId) ?? null,
    [harmonyNotes, selectedNoteId],
  )

  const renderFrame = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = window.devicePixelRatio || 1
    const targetW = Math.round(viewportWidth * dpr)
    const targetH = Math.round(CANVAS_HEIGHT * dpr)
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }

    ctx.save()
    ctx.scale(dpr, dpr)
    ctx.clearRect(0, 0, viewportWidth, CANVAS_HEIGHT)

    const playheadSec = getPlayheadSec()

    // 1. Dibujar filas horizontales de notas (en escala vs cromáticas)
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
        ctx.fillStyle = '#0b0e15'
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
        ctx.fillRect(clampedStart, RULER_HEIGHT, clampedEnd - clampedStart, gridHeight)
      }
      for (const markerX of [xA, xB]) {
        if (markerX >= KEY_GUTTER_WIDTH && markerX <= viewportWidth) {
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.65)'
          ctx.setLineDash([4, 4])
          ctx.beginPath()
          ctx.moveTo(markerX, RULER_HEIGHT)
          ctx.lineTo(markerX, CANVAS_HEIGHT)
          ctx.stroke()
          ctx.setLineDash([])
        }
      }
    }

    // 3. Líneas verticales de tiempo (cada 0.5s o 1s según escala horizontal)
    const timeStep = pxPerSec > 130 ? 0.5 : pxPerSec > 55 ? 1 : 2
    const firstVisibleSec = Math.floor(scrollLeft / pxPerSec / timeStep) * timeStep
    const lastVisibleSec =
      Math.ceil((scrollLeft + viewportWidth) / pxPerSec / timeStep) * timeStep

    for (let t = Math.max(0, firstVisibleSec); t <= lastVisibleSec; t += timeStep) {
      const x = KEY_GUTTER_WIDTH + t * pxPerSec - scrollLeft
      if (x < KEY_GUTTER_WIDTH || x > viewportWidth) continue
      const isWholeSec = Math.abs(t - Math.round(t)) < 1e-4
      ctx.strokeStyle = isWholeSec
        ? 'rgba(148, 163, 184, 0.14)'
        : 'rgba(148, 163, 184, 0.06)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(x, RULER_HEIGHT)
      ctx.lineTo(x, CANVAS_HEIGHT)
      ctx.stroke()
    }

    // 4. Curva continua de afinación real cantada (contorno F0 YIN)
    if (pitchFrames.length > 1) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(KEY_GUTTER_WIDTH, RULER_HEIGHT, viewportWidth - KEY_GUTTER_WIDTH, gridHeight)
      ctx.clip()

      ctx.strokeStyle = 'rgba(34, 211, 238, 0.42)'
      ctx.lineWidth = 1.4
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

    // Clip del área de notas para no invadir el teclado lateral
    ctx.save()
    ctx.beginPath()
    ctx.rect(KEY_GUTTER_WIDTH, RULER_HEIGHT, viewportWidth - KEY_GUTTER_WIDTH, gridHeight)
    ctx.clip()

    const notePadY = Math.max(1.2, rowHeight * 0.1)
    const noteBoxH = Math.max(10, rowHeight - notePadY * 2)

    // 5. Notas de la Voz Principal (Cian)
    for (const note of leadNotes) {
      const x = KEY_GUTTER_WIDTH + note.startTime * pxPerSec - scrollLeft
      const w = Math.max(8, note.duration * pxPerSec)
      if (x + w < KEY_GUTTER_WIDTH || x > viewportWidth) continue

      const rowIdx = maxMidi - note.midi
      const y = RULER_HEIGHT + rowIdx * rowHeight + notePadY
      const isPlayingNow =
        playheadSec >= note.startTime && playheadSec <= note.startTime + note.duration

      drawRoundedRect(ctx, x, y, w, noteBoxH, 4)
      ctx.fillStyle = isPlayingNow
        ? 'rgba(34, 211, 238, 0.92)'
        : 'rgba(8, 145, 178, 0.78)'
      ctx.fill()
      ctx.lineWidth = isPlayingNow ? 1.8 : 1
      ctx.strokeStyle = isPlayingNow ? '#ecfeff' : '#22d3ee'
      ctx.stroke()

      if (w >= 26) {
        const label = formatMidiNoteName(note.midi, notation, activeKey, true)
        ctx.fillStyle = isPlayingNow ? '#042f2e' : '#ecfeff'
        ctx.font = '600 10.5px "JetBrains Mono", monospace'
        ctx.textBaseline = 'middle'
        ctx.fillText(label, x + 5, y + noteBoxH / 2 + 0.5, w - 8)
      }
    }

    // 6. Notas de la Segunda Voz (Ámbar / Dorado — interactivas al clic)
    for (const hNote of harmonyNotes) {
      const x = KEY_GUTTER_WIDTH + hNote.startTime * pxPerSec - scrollLeft
      const w = Math.max(10, hNote.duration * pxPerSec)
      if (x + w < KEY_GUTTER_WIDTH || x > viewportWidth) continue

      const rowIdx = maxMidi - hNote.midi
      const y = RULER_HEIGHT + rowIdx * rowHeight + notePadY
      const isSelected = hNote.sourceNoteId === selectedNoteId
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
        const baseName = formatMidiNoteName(hNote.midi, notation, activeKey, true)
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

    ctx.restore()

    // 7. Regla superior de tiempo (Timeline Ruler)
    ctx.fillStyle = '#0d1018'
    ctx.fillRect(KEY_GUTTER_WIDTH, 0, viewportWidth - KEY_GUTTER_WIDTH, RULER_HEIGHT)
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
    for (let t = Math.max(0, firstVisibleSec); t <= lastVisibleSec; t += timeStep) {
      const x = KEY_GUTTER_WIDTH + t * pxPerSec - scrollLeft
      if (x < KEY_GUTTER_WIDTH + 4 || x > viewportWidth - 18) continue
      ctx.fillText(`${Number.isInteger(t) ? t : t.toFixed(1)}s`, x + 3, RULER_HEIGHT / 2)
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)'
      ctx.beginPath()
      ctx.moveTo(x, RULER_HEIGHT - 6)
      ctx.lineTo(x, RULER_HEIGHT)
      ctx.stroke()
    }

    // 8. Columna lateral fija de teclado y nombres de nota
    ctx.fillStyle = '#0c0f17'
    ctx.fillRect(0, 0, KEY_GUTTER_WIDTH, CANVAS_HEIGHT)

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

      if (rowHeight >= 11 || isTonic || pc === 0) {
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

    // Esquina superior izquierda
    ctx.fillStyle = '#0a0d14'
    ctx.fillRect(0, 0, KEY_GUTTER_WIDTH, RULER_HEIGHT)
    ctx.fillStyle = '#64748b'
    ctx.font = '600 9.5px "Inter", sans-serif'
    ctx.textBaseline = 'middle'
    ctx.fillText('NOTAS', 10, RULER_HEIGHT / 2)

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)'
    ctx.beginPath()
    ctx.moveTo(KEY_GUTTER_WIDTH, 0)
    ctx.lineTo(KEY_GUTTER_WIDTH, CANVAS_HEIGHT)
    ctx.stroke()

    // 9. Cabezal de reproducción (Playhead) sincronizado en tiempo real
    const playheadX = KEY_GUTTER_WIDTH + playheadSec * pxPerSec - scrollLeft
    if (playheadX >= KEY_GUTTER_WIDTH && playheadX <= viewportWidth) {
      ctx.strokeStyle = '#f8fafc'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(playheadX, RULER_HEIGHT)
      ctx.lineTo(playheadX, CANVAS_HEIGHT)
      ctx.stroke()

      // Triángulo indicador en la regla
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
    notation,
    selectedNoteId,
  ])

  // Bucle 60fps mientras reproduce + redibujo inmediato cuando cambian props/scroll
  useEffect(() => {
    renderFrame()
    if (!isPlaying) return

    let rafId = 0
    const loop = () => {
      // Auto-scroll suave si el playhead sale del área visible durante reproducción con zoom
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
  }, [isPlaying, renderFrame, zoomMultiplier, getPlayheadSec, pxPerSec, viewportWidth])

  const clientPointToTimeline = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    const localX = clientX - rect.left
    const localY = clientY - rect.top
    return { localX, localY }
  }

  const seekFromLocalX = (localX: number) => {
    const timelinePx = Math.max(0, localX - KEY_GUTTER_WIDTH + scrollLeft)
    const targetSec = Math.max(0, Math.min(durationSec, timelinePx / pxPerSec))
    onSeek(targetSec)
    requestAnimationFrame(renderFrame)
  }

  const findClickedHarmonyNote = (localX: number, localY: number): HarmonyNote | null => {
    if (localX < KEY_GUTTER_WIDTH || localY < RULER_HEIGHT) return null
    const clickTime = (localX - KEY_GUTTER_WIDTH + scrollLeft) / pxPerSec
    const clickRowFloat = (localY - RULER_HEIGHT) / rowHeight
    const clickMidiFloat = maxMidi - clickRowFloat + 0.5

    // Buscar nota de segunda voz bajo el cursor (con margen táctil generoso de ±0.65 filas)
    for (let i = harmonyNotes.length - 1; i >= 0; i--) {
      const hNote = harmonyNotes[i]
      const minWTime = Math.max(hNote.duration, 12 / pxPerSec)
      if (
        clickTime >= hNote.startTime - 0.02 &&
        clickTime <= hNote.startTime + minWTime + 0.02 &&
        Math.abs(clickMidiFloat - hNote.midi) <= 0.7
      ) {
        return hNote
      }
    }
    return null
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = clientPointToTimeline(e.clientX, e.clientY)
    if (!pt) return

    // Clic en el teclado izquierdo: audicionar esa altura MIDI en el piano
    if (pt.localX < KEY_GUTTER_WIDTH && pt.localY >= RULER_HEIGHT) {
      const rowIdx = Math.floor((pt.localY - RULER_HEIGHT) / rowHeight)
      const midi = Math.max(minMidi, Math.min(maxMidi, maxMidi - rowIdx))
      onAuditionMidi(midi)
      return
    }

    // Clic o arrastre en la regla de tiempo superior: saltar (seek)
    if (pt.localY <= RULER_HEIGHT && pt.localX >= KEY_GUTTER_WIDTH) {
      isScrubbingRulerRef.current = true
      e.currentTarget.setPointerCapture(e.pointerId)
      seekFromLocalX(pt.localX)
      return
    }

    // Verificar si hizo clic sobre una nota de la segunda voz
    const clickedHarmony = findClickedHarmonyNote(pt.localX, pt.localY)
    if (clickedHarmony) {
      setSelectedNoteId(clickedHarmony.sourceNoteId)
      onAuditionMidi(clickedHarmony.midi)
      return
    }

    // Clic en área libre de la cuadrícula: deseleccionar nota y mover playhead a ese segundo
    setSelectedNoteId(null)
    if (durationSec > 0 && pt.localX >= KEY_GUTTER_WIDTH) {
      seekFromLocalX(pt.localX)
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isScrubbingRulerRef.current) return
    const pt = clientPointToTimeline(e.clientX, e.clientY)
    if (!pt) return
    seekFromLocalX(pt.localX)
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isScrubbingRulerRef.current) {
      isScrubbingRulerRef.current = false
      try {
        e.currentTarget.releasePointerCapture(e.pointerId)
      } catch {
        // ignore
      }
    }
  }

  return (
    <section
      className="studio-panel rounded-xl p-4 sm:p-5 space-y-3"
      aria-label="Visualizador Piano Roll sincronizado"
    >
      {/* Cabecera del Piano Roll + leyenda + controles de zoom */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            4. Piano Roll Sincronizado
          </h2>
          <div className="flex items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <span className="w-3 h-3 rounded-sm bg-cyan-500 border border-cyan-300 inline-block" />
              Voz principal
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <span className="w-3 h-3 rounded-sm bg-amber-500 border border-amber-300 inline-block" />
              Segunda voz (clic para editar ±1 st)
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            id="btn-zoom-out"
            type="button"
            onClick={() => setZoomMultiplier((z) => Math.max(1, Number((z / 1.35).toFixed(2))))}
            disabled={zoomMultiplier <= 1}
            className="p-1.5 rounded-md bg-slate-800/90 hover:bg-slate-700 border border-slate-700/80 text-slate-300 disabled:opacity-40 cursor-pointer"
            title="Alejar línea de tiempo"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            id="btn-zoom-fit"
            type="button"
            onClick={() => {
              setZoomMultiplier(1)
              if (scrollRef.current) scrollRef.current.scrollLeft = 0
            }}
            className="px-2 py-1 rounded-md bg-slate-800/90 hover:bg-slate-700 border border-slate-700/80 text-[11px] font-mono-num text-slate-300 flex items-center gap-1 cursor-pointer"
            title="Ajustar toda la grabación en pantalla"
          >
            <Maximize2 className="w-3 h-3" />
            {Math.round(zoomMultiplier * 100)}%
          </button>
          <button
            id="btn-zoom-in"
            type="button"
            onClick={() => setZoomMultiplier((z) => Math.min(6, Number((z * 1.35).toFixed(2))))}
            className="p-1.5 rounded-md bg-slate-800/90 hover:bg-slate-700 border border-slate-700/80 text-slate-300 cursor-pointer"
            title="Acercar línea de tiempo"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Barra inspectora de ajuste manual ±1 semitono al seleccionar una nota de segunda voz */}
      {selectedHarmonyNote ? (
        <div
          id="harmony-note-editor-bar"
          className="rounded-lg bg-amber-500/10 border border-amber-500/35 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2.5"
        >
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-amber-300 font-semibold">
              Nota de 2da voz seleccionada:
            </span>
            <span className="font-mono-num px-2 py-0.5 rounded bg-amber-500/20 text-amber-100 font-bold">
              {formatMidiNoteName(
                selectedHarmonyNote.midi,
                notation,
                activeKey,
                true,
              )}
            </span>
            <span className="text-slate-400">
              (sobre voz principal{' '}
              <strong className="text-cyan-300 font-mono-num">
                {formatMidiNoteName(
                  selectedHarmonyNote.sourceMidi,
                  notation,
                  activeKey,
                  true,
                )}
              </strong>{' '}
              en {selectedHarmonyNote.startTime.toFixed(2)}s)
            </span>
            {selectedHarmonyNote.manualSemitoneOffset !== 0 && (
              <span className="font-mono-num text-amber-300">
                Ajuste manual:{' '}
                {selectedHarmonyNote.manualSemitoneOffset > 0
                  ? `+${selectedHarmonyNote.manualSemitoneOffset}`
                  : selectedHarmonyNote.manualSemitoneOffset}{' '}
                semitono{Math.abs(selectedHarmonyNote.manualSemitoneOffset) === 1 ? '' : 's'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              id="btn-note-semitone-down"
              type="button"
              onClick={() =>
                onAdjustHarmonySemitone(selectedHarmonyNote.sourceNoteId, -1)
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-xs font-medium text-amber-200 cursor-pointer"
            >
              <ArrowDown className="w-3.5 h-3.5" />
              -1 semitono
            </button>
            <button
              id="btn-note-semitone-up"
              type="button"
              onClick={() =>
                onAdjustHarmonySemitone(selectedHarmonyNote.sourceNoteId, 1)
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-xs font-medium text-amber-200 cursor-pointer"
            >
              <ArrowUp className="w-3.5 h-3.5" />
              +1 semitono
            </button>
            {selectedHarmonyNote.manualSemitoneOffset !== 0 && (
              <button
                id="btn-note-semitone-reset"
                type="button"
                onClick={() =>
                  onResetSingleHarmonyNote(selectedHarmonyNote.sourceNoteId)
                }
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Diatónica
              </button>
            )}
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-400">
          Haz clic en cualquier segundo de la línea de tiempo para saltar la reproducción, o pulsa una nota{' '}
          <span className="text-amber-300 font-medium">ámbar (segunda voz)</span> para subirla o bajarla ±1 semitono.
        </p>
      )}

      {/* Viewport del Canvas con scroll virtualizado seguro en móvil y escritorio */}
      <div
        ref={viewportRef}
        className="relative rounded-xl overflow-hidden border border-slate-800/90 bg-[#0b0e15]"
      >
        <canvas
          ref={canvasRef}
          id="piano-roll-canvas"
          style={{ width: '100%', height: `${CANVAS_HEIGHT}px` }}
          className="block select-none touch-none cursor-crosshair"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        />

        {/* Estado vacío guiado */}
        {leadNotes.length === 0 && (
          <div className="absolute inset-0 left-[60px] top-[28px] flex flex-col items-center justify-center text-center p-6 pointer-events-none bg-[#0b0e15]/75">
            <p className="text-sm font-medium text-slate-300">
              Aún no hay notas analizadas en el Piano Roll
            </p>
            <p className="text-xs text-slate-400 mt-1 max-w-md">
              Graba una frase con tu micrófono, arrastra un archivo de voz o pulsa{' '}
              <strong className="text-amber-300">Probar con voz de ejemplo</strong> arriba para ver y escuchar la segunda voz sincronizada.
            </p>
          </div>
        )}

        {/* Barra de desplazamiento horizontal cuando se aplica zoom */}
        <div
          ref={scrollRef}
          onScroll={(e) => {
            setScrollLeft(e.currentTarget.scrollLeft)
          }}
          className={`overflow-x-auto ${zoomMultiplier > 1.01 ? 'h-3.5 border-t border-slate-800/80 bg-[#090b10]' : 'h-0 overflow-hidden'}`}
        >
          <div style={{ width: `${virtualContentWidth}px`, height: '1px' }} />
        </div>
      </div>
    </section>
  )
}
