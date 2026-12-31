import { ChevronDown, ChevronUp, RotateCcw, SlidersHorizontal, Wand2 } from 'lucide-react'
import { useState } from 'react'
import { DEFAULT_DETECTION_SETTINGS } from '../dsp/noteSegmenter'
import {
  ALL_PITCH_CLASSES,
  formatKeySignature,
  getRootDisplayName,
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
} from '../types/studio'

interface HarmonyControlsProps {
  activeKey: KeySignature;
  estimatedKey: KeyEstimationResult | null;
  notation: NotationSystem;
  harmonyInterval: HarmonyIntervalType;
  detectionSettings: DetectionSettings;
  detectedNotesCount: number;
  manualEditCount: number;
  outOfScaleCount: number;
  hasPitchFrames: boolean;
  onKeyChange: (nextKey: KeySignature) => void;
  onHarmonyIntervalChange: (interval: HarmonyIntervalType) => void;
  onDetectionSettingsChange: (next: DetectionSettings) => void;
  onResetManualEdits: () => void;
}

export function HarmonyControls({
  activeKey,
  estimatedKey,
  notation,
  harmonyInterval,
  detectionSettings,
  detectedNotesCount,
  manualEditCount,
  outOfScaleCount,
  hasPitchFrames,
  onKeyChange,
  onHarmonyIntervalChange,
  onDetectionSettingsChange,
  onResetManualEdits,
}: HarmonyControlsProps) {
  const [fineTuningOpen, setFineTuningOpen] = useState(false)

  const scaleNotes = getScaleNotesSummary(activeKey, notation)
  const isManualKeyOverride =
    estimatedKey !== null &&
    (estimatedKey.key.root !== activeKey.root ||
      estimatedKey.key.mode !== activeKey.mode)

  // Mapear minConfidence (0.45..0.90) a un porcentaje intuitivo de "Sensibilidad" (10%..95%)
  const sensitivityPercent = Math.round((0.95 - detectionSettings.minConfidence) * 200)

  const handleSensitivitySlider = (percent: number) => {
    const clamped = Math.max(10, Math.min(95, percent))
    const minConfidence = Number((0.95 - clamped / 200).toFixed(2))
    onDetectionSettingsChange({
      ...detectionSettings,
      minConfidence,
    })
  }

  return (
    <section
      className="studio-panel rounded-xl p-4 sm:p-5 space-y-5"
      aria-label="Teoría musical y configuración de segunda voz"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Bloque A: Tonalidad estimada + selectores manuales */}
        <div className="lg:col-span-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
              2. Tonalidad y Escala
            </h2>

            {estimatedKey && estimatedKey.correlation > 0 && (
              <div className="flex items-center gap-2">
                <span
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-800/90 border border-slate-700/80 text-[11px] text-slate-300"
                  title="Tonalidad estimada mediante perfiles de Krumhansl-Schmuckler sobre la duración de tus notas"
                >
                  <Wand2 className="w-3 h-3 text-cyan-400" />
                  Auto:{' '}
                  <strong className="text-cyan-300 font-semibold">
                    {formatKeySignature(estimatedKey.key, notation)}
                  </strong>
                  <span className="font-mono-num text-slate-400">
                    ({Math.round(estimatedKey.correlation * 100)}%)
                  </span>
                </span>

                {isManualKeyOverride && (
                  <button
                    id="btn-restore-estimated-key"
                    type="button"
                    onClick={() => onKeyChange(estimatedKey.key)}
                    className="text-[11px] text-cyan-400 hover:text-cyan-300 underline cursor-pointer"
                  >
                    Usar auto
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Selector de Tónica */}
            <div>
              <label
                htmlFor="select-key-root"
                className="block text-xs font-medium text-slate-400 mb-1.5"
              >
                Tonalidad (Tónica)
              </label>
              <select
                id="select-key-root"
                value={activeKey.root}
                onChange={(e) =>
                  onKeyChange({
                    ...activeKey,
                    root: Number(e.target.value) as PitchClass,
                  })
                }
                className="w-full rounded-lg bg-[#0b0d13] border border-slate-700/80 px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-400"
              >
                {ALL_PITCH_CLASSES.map((pc) => (
                  <option key={pc} value={pc}>
                    {getRootDisplayName(pc, notation)}
                  </option>
                ))}
              </select>
            </div>

            {/* Selector de Modo */}
            <div>
              <span className="block text-xs font-medium text-slate-400 mb-1.5">
                Modo de escala
              </span>
              <div
                className="grid grid-cols-2 rounded-lg bg-[#0b0d13] p-1 border border-slate-700/80"
                role="group"
                aria-label="Modo Mayor o Menor"
              >
                {(['major', 'minor'] as ScaleMode[]).map((mode) => (
                  <button
                    key={mode}
                    id={`btn-mode-${mode}`}
                    type="button"
                    onClick={() => onKeyChange({ ...activeKey, mode })}
                    className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      activeKey.mode === mode
                        ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/30'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {mode === 'major' ? 'Mayor' : 'Menor'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Grados activos de la escala diatónica */}
          <div className="studio-inset rounded-lg px-3 py-2.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1.5">
              <span>Notas de {formatKeySignature(activeKey, notation)}</span>
              {outOfScaleCount > 0 && (
                <span
                  className="text-amber-300/90"
                  title="Notas fuera de escala cuantizadas automáticamente al grado diatónico más cercano"
                >
                  {outOfScaleCount} ajustada{outOfScaleCount === 1 ? '' : 's'} a escala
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

        {/* Bloque B: Selector de Tipo de Segunda Voz */}
        <div className="lg:col-span-7 space-y-3.5">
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
