import {
  ChevronDown,
  ChevronUp,
  PenLine,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  Wand2,
} from 'lucide-react'
import { useState } from 'react'
import { DEFAULT_DETECTION_SETTINGS } from '../dsp/noteSegmenter'
import {
  ALL_PITCH_CLASSES,
  formatKeySignature,
  getScaleNotesSummary,
  HARMONY_INTERVAL_OPTIONS,
} from '../music/theory'
import type {
  DetectionSettings,
  HarmonyIntervalType,
  KeyEstimationResult,
  KeySignature,
  NotationSystem,
  PitchClass,
  ScaleMode,
  TonicSelectionMode,
} from '../types/studio'

const COMPACT_LATIN_ROOTS = [
  'Do',
  'Do#',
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

const COMPACT_AMERICAN_ROOTS = [
  'C',
  'C#',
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

interface HarmonyControlsProps {
  activeKey: KeySignature;
  tonicMode: TonicSelectionMode;
  estimatedKey: KeyEstimationResult | null;
  notation: NotationSystem;
  harmonyInterval: HarmonyIntervalType;
  detectionSettings: DetectionSettings;
  detectedNotesCount: number;
  manualEditCount: number;
  outOfScaleCount: number;
  hasPitchFrames: boolean;
  onTonicModeChange: (mode: TonicSelectionMode) => void;
  onManualKeySelect: (nextKey: KeySignature) => void;
  onAuditionTonic: (key: KeySignature) => void;
  onHarmonyIntervalChange: (interval: HarmonyIntervalType) => void;
  onDetectionSettingsChange: (next: DetectionSettings) => void;
  onResetManualEdits: () => void;
}

export function HarmonyControls({
  activeKey,
  tonicMode,
  estimatedKey,
  notation,
  harmonyInterval,
  detectionSettings,
  detectedNotesCount,
  manualEditCount,
  outOfScaleCount,
  hasPitchFrames,
  onTonicModeChange,
  onManualKeySelect,
  onAuditionTonic,
  onHarmonyIntervalChange,
  onDetectionSettingsChange,
  onResetManualEdits,
}: HarmonyControlsProps) {
  const [fineTuningOpen, setFineTuningOpen] = useState(false)

  const scaleNotes = getScaleNotesSummary(activeKey, notation)
  const rootLabels =
    notation === 'latin' ? COMPACT_LATIN_ROOTS : COMPACT_AMERICAN_ROOTS
  const hasEstimatedTonic =
    estimatedKey !== null &&
    estimatedKey.correlation > 0 &&
    detectedNotesCount > 0

  // Mapear minConfidence (0.45..0.90) a un porcentaje intuitivo de "Sensibilidad" (10%..95%)
  const sensitivityPercent = Math.round(
    (0.95 - detectionSettings.minConfidence) * 200,
  )

  const handleSensitivitySlider = (percent: number) => {
    const clamped = Math.max(10, Math.min(95, percent))
    const minConfidence = Number((0.95 - clamped / 200).toFixed(2))
    onDetectionSettingsChange({
      ...detectionSettings,
      minConfidence,
    })
  }

  const alternativeCandidates = hasEstimatedTonic
    ? estimatedKey.alternatives
        .filter(
          (alt) =>
            alt.key.root !== activeKey.root || alt.key.mode !== activeKey.mode,
        )
        .slice(0, 2)
    : []

  return (
    <section
      className="studio-panel rounded-xl p-4 sm:p-5 space-y-5"
      aria-label="Tónica de la canción y configuración de segunda voz"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Bloque A: Detección automática de Tónica + Ingreso manual */}
        <div className="lg:col-span-6 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
              2. Tónica de la Canción
            </h2>

            {/* Selector explícito: Automática vs Manual */}
            <div
              className="inline-flex rounded-lg bg-[#0b0d13] p-1 border border-slate-800"
              role="group"
              aria-label="Modo de elección de tónica"
            >
              <button
                id="btn-tonic-mode-auto"
                type="button"
                onClick={() => onTonicModeChange('auto')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  tonicMode === 'auto'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/35'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Wand2 className="w-3.5 h-3.5 text-cyan-400" />
                Detectar sola
              </button>
              <button
                id="btn-tonic-mode-manual"
                type="button"
                onClick={() => onTonicModeChange('manual')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  tonicMode === 'manual'
                    ? 'bg-amber-500/20 text-amber-200 border border-amber-500/35'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <PenLine className="w-3.5 h-3.5 text-amber-400" />
                Ingresar tónica
              </button>
            </div>
          </div>

          {/* Tarjeta principal con la Tónica activa (Detectada o Manual) + botón para escucharla */}
          <div
            id="active-tonic-status-card"
            className={`rounded-xl p-3.5 border transition-colors ${
              tonicMode === 'auto'
                ? 'bg-cyan-950/20 border-cyan-500/25'
                : 'bg-amber-950/15 border-amber-500/30'
            }`}
          >
            {tonicMode === 'auto' && !hasEstimatedTonic ? (
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
                    <Wand2 className="w-3.5 h-3.5" />
                    Detección automática activada
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                    Al grabar o subir tu voz, la app detectará sola la tónica de la canción. Si ya la conoces, también puedes elegirla abajo.
                  </p>
                </div>
                <button
                  id="btn-audition-tonic-idle"
                  type="button"
                  onClick={() => onAuditionTonic(activeKey)}
                  className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-xs text-slate-200 cursor-pointer"
                  title="Escuchar acorde de referencia en el piano"
                >
                  <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                  {formatKeySignature(activeKey, notation)}
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span
                      className={`text-[11px] font-semibold uppercase tracking-wider ${
                        tonicMode === 'auto' ? 'text-cyan-300' : 'text-amber-300'
                      }`}
                    >
                      {tonicMode === 'auto'
                        ? 'Tónica detectada automáticamente'
                        : 'Tónica ingresada manualmente'}
                    </span>
                    <div className="flex items-baseline gap-2 mt-0.5">
                      <span
                        id="active-tonic-display"
                        className="text-xl font-bold text-slate-100 tracking-tight"
                      >
                        {formatKeySignature(activeKey, notation)}
                      </span>
                      {tonicMode === 'auto' && estimatedKey && (
                        <span className="font-mono-num text-xs text-cyan-300/90">
                          ({Math.round(estimatedKey.correlation * 100)}% certeza)
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    id="btn-audition-active-tonic"
                    type="button"
                    onClick={() => onAuditionTonic(activeKey)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
                    title="Escuchar el acorde de la tónica en el piano para confirmar de oído"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                    Escuchar tónica
                  </button>
                </div>

                {/* Sugerencias relativas en modo Auto o aviso para volver a Auto desde Manual */}
                {tonicMode === 'auto' && alternativeCandidates.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-800/70 text-[11px]">
                    <span className="text-slate-400">Otras probables:</span>
                    {alternativeCandidates.map((cand) => (
                      <button
                        key={`${cand.key.root}-${cand.key.mode}`}
                        type="button"
                        onClick={() => onManualKeySelect(cand.key)}
                        className="px-2 py-0.5 rounded bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-slate-300 hover:text-amber-200 transition-colors cursor-pointer"
                      >
                        {formatKeySignature(cand.key, notation)}
                      </button>
                    ))}
                  </div>
                )}

                {tonicMode === 'manual' && hasEstimatedTonic && estimatedKey && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/70 text-[11px]">
                    <span className="text-slate-400">
                      Detectada por la app:{' '}
                      <strong className="text-cyan-300">
                        {formatKeySignature(estimatedKey.key, notation)}
                      </strong>
                    </span>
                    <button
                      id="btn-restore-auto-tonic"
                      type="button"
                      onClick={() => onTonicModeChange('auto')}
                      className="text-cyan-400 hover:text-cyan-300 font-medium underline cursor-pointer"
                    >
                      Usar tónica detectada
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Teclado de 12 notas + Modo Mayor/Menor para ingresar o corregir la tónica en 1 clic */}
          <div className="studio-inset rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-300">
                {tonicMode === 'manual'
                  ? 'Elige la nota tónica y el modo:'
                  : '¿Conoces la tónica? Toca una nota para fijarla manualmente:'}
              </span>

              {/* Selector Mayor / Menor */}
              <div
                className="inline-flex rounded-md bg-slate-900 p-0.5 border border-slate-800 shrink-0"
                role="group"
                aria-label="Modo Mayor o Menor"
              >
                {(['major', 'minor'] as ScaleMode[]).map((mode) => (
                  <button
                    key={mode}
                    id={`btn-mode-${mode}`}
                    type="button"
                    onClick={() =>
                      onManualKeySelect({ root: activeKey.root, mode })
                    }
                    className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors cursor-pointer ${
                      activeKey.mode === mode
                        ? tonicMode === 'manual'
                          ? 'bg-amber-500/25 text-amber-200 border border-amber-500/40'
                          : 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/35'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {mode === 'major' ? 'Mayor' : 'Menor'}
                  </button>
                ))}
              </div>
            </div>

            {/* Botonera cromática de las 12 tónicas (Do a Si / C a B) */}
            <div
              className="grid grid-cols-6 sm:grid-cols-12 gap-1"
              role="group"
              aria-label="Seleccionar nota tónica de la canción"
            >
              {ALL_PITCH_CLASSES.map((pc) => {
                const isCurrentRoot = activeKey.root === pc
                const isEstimatedRoot =
                  hasEstimatedTonic && estimatedKey?.key.root === pc
                return (
                  <button
                    key={pc}
                    id={`btn-tonic-root-${pc}`}
                    type="button"
                    onClick={() =>
                      onManualKeySelect({
                        root: pc as PitchClass,
                        mode: activeKey.mode,
                      })
                    }
                    className={`py-1.5 px-1 rounded-md text-xs font-mono-num font-semibold border transition-all cursor-pointer relative ${
                      isCurrentRoot
                        ? tonicMode === 'manual'
                          ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-sm'
                          : 'bg-cyan-500 text-slate-950 border-cyan-300 shadow-sm'
                        : isEstimatedRoot
                          ? 'bg-slate-900 text-cyan-300 border-cyan-500/40 hover:bg-slate-800'
                          : 'bg-slate-900/90 text-slate-300 border-slate-800 hover:border-slate-600 hover:text-white'
                    }`}
                    title={`Fijar tónica en ${rootLabels[pc]} ${activeKey.mode === 'major' ? 'Mayor' : 'Menor'}`}
                  >
                    {rootLabels[pc]}
                  </button>
                )
              })}
            </div>

            {/* Las 7 notas resultantes de la escala activa */}
            <div className="pt-1.5 border-t border-slate-800/80">
              <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1.5">
                <span>
                  Escala activa:{' '}
                  <strong className="text-slate-200">
                    {formatKeySignature(activeKey, notation)}
                  </strong>
                </span>
                {outOfScaleCount > 0 && (
                  <span
                    className="text-amber-300/90"
                    title="Notas fuera de escala cuantizadas automáticamente al grado diatónico más cercano"
                  >
                    {outOfScaleCount} nota{outOfScaleCount === 1 ? '' : 's'} ajustada
                    {outOfScaleCount === 1 ? '' : 's'} a escala
                  </span>
                )}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {scaleNotes.map((noteName, idx) => (
                  <div
                    key={`${noteName}-${idx}`}
                    className={`text-center py-1 rounded text-xs font-mono-num font-medium ${
                      idx === 0
                        ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/30'
                        : 'bg-slate-900/90 text-slate-300 border border-slate-800'
                    }`}
                  >
                    {noteName}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Bloque B: Selector de Tipo de Segunda Voz */}
        <div className="lg:col-span-6 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
              3. Intervalo de Segunda Voz (Diatónica)
            </h2>

            {manualEditCount > 0 && (
              <button
                id="btn-reset-all-manual-offsets"
                type="button"
                onClick={onResetManualEdits}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-xs text-amber-300 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Restablecer {manualEditCount} ajuste{manualEditCount === 1 ? '' : 's'} manual
                {manualEditCount === 1 ? '' : 'es'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {HARMONY_INTERVAL_OPTIONS.map((opt) => {
              const selected = harmonyInterval === opt.id
              return (
                <button
                  key={opt.id}
                  id={`btn-harmony-${opt.id}`}
                  type="button"
                  onClick={() => onHarmonyIntervalChange(opt.id)}
                  className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                    selected
                      ? 'bg-amber-500/15 border-amber-400/60 shadow-sm'
                      : 'bg-[#0b0d13] border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-sm font-semibold ${
                        selected ? 'text-amber-300' : 'text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </span>
                    <span
                      className={`font-mono-num text-[11px] px-1.5 py-0.5 rounded ${
                        selected
                          ? 'bg-amber-400/20 text-amber-200'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {opt.degreeShift > 0 ? `+${opt.degreeShift}` : opt.degreeShift} gr.
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                    {opt.description}
                  </p>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Panel colapsable: Ajustes finos de detección vocal */}
      <div className="border-t border-slate-800/80 pt-3">
        <button
          id="btn-toggle-fine-detection"
          type="button"
          aria-expanded={fineTuningOpen}
          onClick={() => setFineTuningOpen((prev) => !prev)}
          className="w-full flex items-center justify-between text-xs font-medium text-slate-300 hover:text-slate-100 py-1 cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400" />
            <span>Ajustes finos de detección vocal</span>
            <span className="font-mono-num text-[11px] text-slate-400">
              ({detectedNotesCount} nota{detectedNotesCount === 1 ? '' : 's'} detectada
              {detectedNotesCount === 1 ? '' : 's'})
            </span>
          </span>
          <span className="flex items-center gap-1 text-slate-400">
            <span>{fineTuningOpen ? 'Ocultar' : 'Recalibrar sin volver a grabar'}</span>
            {fineTuningOpen ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </span>
        </button>

        {fineTuningOpen && (
          <div className="mt-3 studio-inset rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Sensibilidad */}
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="slider-sensitivity" className="text-slate-300">
                    Sensibilidad vocal
                  </label>
                  <span className="font-mono-num text-cyan-300">
                    {sensitivityPercent}%
                  </span>
                </div>
                <input
                  id="slider-sensitivity"
                  type="range"
                  min={15}
                  max={90}
                  step={1}
                  disabled={!hasPitchFrames}
                  value={sensitivityPercent}
                  onChange={(e) => handleSensitivitySlider(Number(e.target.value))}
                  className="w-full studio-slider"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Mayor valor capta notas suaves; menor filtra respiraciones.
                </p>
              </div>

              {/* Duración mínima */}
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="slider-min-duration" className="text-slate-300">
                    Duración mínima
                  </label>
                  <span className="font-mono-num text-cyan-300">
                    {detectionSettings.minDurationMs} ms
                  </span>
                </div>
                <input
                  id="slider-min-duration"
                  type="range"
                  min={40}
                  max={220}
                  step={5}
                  disabled={!hasPitchFrames}
                  value={detectionSettings.minDurationMs}
                  onChange={(e) =>
                    onDetectionSettingsChange({
                      ...detectionSettings,
                      minDurationMs: Number(e.target.value),
                    })
                  }
                  className="w-full studio-slider"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Descarta ataques breves o ruidos menores a este tiempo.
                </p>
              </div>

              {/* Fusión de micro-silencios */}
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="slider-merge-gap" className="text-slate-300">
                    Fusión micro-silencios
                  </label>
                  <span className="font-mono-num text-cyan-300">
                    {detectionSettings.mergeGapMs} ms
                  </span>
                </div>
                <input
                  id="slider-merge-gap"
                  type="range"
                  min={0}
                  max={160}
                  step={5}
                  disabled={!hasPitchFrames}
                  value={detectionSettings.mergeGapMs}
                  onChange={(e) =>
                    onDetectionSettingsChange({
                      ...detectionSettings,
                      mergeGapMs: Number(e.target.value),
                    })
                  }
                  className="w-full studio-slider"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Une notas iguales separadas por consonantes breves.
                </p>
              </div>

              {/* Tolerancia de vibrato */}
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="slider-vibrato-tol" className="text-slate-300">
                    Estabilidad vibrato
                  </label>
                  <span className="font-mono-num text-cyan-300">
                    ±{Math.round(detectionSettings.vibratoToleranceSemitones * 100)} ct
                  </span>
                </div>
                <input
                  id="slider-vibrato-tol"
                  type="range"
                  min={0.35}
                  max={1.1}
                  step={0.05}
                  disabled={!hasPitchFrames}
                  value={detectionSettings.vibratoToleranceSemitones}
                  onChange={(e) =>
                    onDetectionSettingsChange({
                      ...detectionSettings,
                      vibratoToleranceSemitones: Number(e.target.value),
                    })
                  }
                  className="w-full studio-slider"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Evita que un vibrato amplio divida una nota sostenida.
                </p>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                id="btn-reset-detection-defaults"
                type="button"
                onClick={() => onDetectionSettingsChange(DEFAULT_DETECTION_SETTINGS)}
                className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-cyan-300 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restaurar calibración recomendada (80 ms / 60 ms)
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
