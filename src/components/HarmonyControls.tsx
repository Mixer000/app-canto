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
  InterfaceMode,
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
  interfaceMode: InterfaceMode;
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
  interfaceMode,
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
  const [showTonicPicker, setShowTonicPicker] = useState(false)
  const [fineTuningOpen, setFineTuningOpen] = useState(false)

  const isPro = interfaceMode === 'pro'
  const scaleNotes = getScaleNotesSummary(activeKey, notation)
  const rootLabels =
    notation === 'latin' ? COMPACT_LATIN_ROOTS : COMPACT_AMERICAN_ROOTS
  const hasEstimatedTonic =
    estimatedKey !== null &&
    estimatedKey.correlation > 0 &&
    detectedNotesCount > 0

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

  if (isPro) {
    /* ================= INTERFAZ MODO PRO (TEORÍA + DSP COMPLETO) ================= */
    return (
      <section
        className="studio-panel rounded-2xl p-4 sm:p-6 space-y-5"
        aria-label="Teoría musical, tonalidad e intervalo de segunda voz"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Columna Izquierda: Tonalidad (Auto Krumhansl-Schmuckler + Teclado Manual 12 Notas) */}
          <div className="lg:col-span-6 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-100 uppercase tracking-wide flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-cyan-400" />
                  2. Tonalidad y Escala Diatónica
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Detección automática Krumhansl-Schmuckler o selección manual cromática.
                </p>
              </div>

              <div
                className="inline-flex rounded-lg bg-[#090b10] p-1 border border-slate-800"
                role="group"
                aria-label="Modo de selección de tónica"
              >
                <button
                  id="btn-tonic-mode-auto"
                  type="button"
                  onClick={() => onTonicModeChange('auto')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    tonicMode === 'auto'
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Auto
                </button>
                <button
                  id="btn-tonic-mode-manual"
                  type="button"
                  onClick={() => onTonicModeChange('manual')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    tonicMode === 'manual'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <PenLine className="w-3.5 h-3.5" />
                  Manual
                </button>
              </div>
            </div>

            <div className="studio-inset rounded-xl p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    id="active-tonic-display"
                    className="text-lg sm:text-xl font-bold text-slate-100"
                  >
                    {formatKeySignature(activeKey, notation)}
                  </span>
                  {hasEstimatedTonic && tonicMode === 'auto' && (
                    <span className="text-[11px] font-mono-num px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/30 text-cyan-300">
                      KS {Math.round(estimatedKey.correlation * 100)}%
                    </span>
                  )}
                  {outOfScaleCount > 0 && (
                    <span className="text-[11px] font-mono-num px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/35 text-rose-300">
                      {outOfScaleCount} fuera de escala
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <div
                    className="inline-flex rounded-lg bg-[#0b0d13] p-0.5 border border-slate-800"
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
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                          activeKey.mode === mode
                            ? 'bg-amber-400 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {mode === 'major' ? 'Mayor' : 'Menor Nat.'}
                      </button>
                    ))}
                  </div>

                  <button
                    id="btn-audition-active-tonic"
                    type="button"
                    onClick={() => onAuditionTonic(activeKey)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-cyan-200 transition-colors cursor-pointer"
                    title="Escuchar acorde de tónica en el piano"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                    Acorde
                  </button>
                </div>
              </div>

              {/* Teclado cromático de 12 raíces siempre visible en Modo Pro */}
              <div
                className="grid grid-cols-6 sm:grid-cols-12 gap-1"
                role="group"
                aria-label="Seleccionar nota raíz de la tonalidad"
              >
                {ALL_PITCH_CLASSES.map((pc) => {
                  const isSelected = activeKey.root === pc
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
                      className={`py-2 px-1 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-cyan-400 text-slate-950 border-cyan-200 shadow-sm'
                          : 'bg-[#0b0d13] text-slate-300 border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      {rootLabels[pc]}
                    </button>
                  )
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-0.5">
                <span>
                  Grados diatónicos:{' '}
                  <strong className="text-slate-200 font-mono-num">
                    {scaleNotes.join(' · ')}
                  </strong>
                </span>

                {alternativeCandidates.length > 0 && (
                  <span>
                    Relativas/Candidatas:{' '}
                    {alternativeCandidates.map((cand, idx) => (
                      <button
                        key={`${cand.key.root}-${cand.key.mode}`}
                        type="button"
                        onClick={() => onManualKeySelect(cand.key)}
                        className="underline text-cyan-300 hover:text-cyan-200 font-semibold ml-1.5 cursor-pointer"
                      >
                        {formatKeySignature(cand.key, notation)} (
                        {Math.round(cand.correlation * 100)}%)
                        {idx < alternativeCandidates.length - 1 ? ',' : ''}
                      </button>
                    ))}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Columna Derecha: Intervalo Diatónico de Segunda Voz */}
          <div className="lg:col-span-6 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-100 uppercase tracking-wide flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  3. Intervalo de Segunda Voz Diatónica
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Cuantiza notas fuera de escala al grado más cercano antes de desplazar.
                </p>
              </div>

              {manualEditCount > 0 && (
                <button
                  id="btn-reset-all-manual-offsets"
                  type="button"
                  onClick={onResetManualEdits}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-xs font-semibold text-amber-200 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset offsets 2da voz ({manualEditCount})
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                        ? 'bg-amber-500/15 border-amber-400/70 shadow-sm'
                        : 'bg-[#0b0d13] border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs sm:text-sm font-bold ${
                          selected ? 'text-amber-300' : 'text-slate-100'
                        }`}
                      >
                        {opt.proLabel}
                      </span>
                      <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-800">
                        {opt.shortLabel}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      {opt.proDescription}
                    </p>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* Panel colapsable de Ajustes finos DSP con los 4 controles de estudio */}
        <div className="border-t border-slate-800/80 pt-3">
          <button
            id="btn-toggle-fine-detection"
            type="button"
            aria-expanded={fineTuningOpen}
            onClick={() => setFineTuningOpen((prev) => !prev)}
            className="w-full flex items-center justify-between text-xs font-semibold text-slate-300 hover:text-white py-1 cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-cyan-400" />
              <span>
                Ajustes finos de detección DSP (YIN + Post-procesamiento vocal ·{' '}
                {detectedNotesCount} notas activas)
              </span>
            </span>
            {fineTuningOpen ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {fineTuningOpen && (
            <div className="mt-3 studio-inset rounded-xl p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <label htmlFor="slider-sensitivity" className="text-slate-300">
                      Sensibilidad vocal (YIN)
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
                    Umbral de periodicidad ({detectionSettings.minConfidence.toFixed(2)}).
                  </p>
                </div>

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
                    Filtra transitorios y respiraciones (&lt; 80 ms rec.).
                  </p>
                </div>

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
                    Une notas del mismo MIDI cortadas por consonantes.
                  </p>
                </div>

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
                    Histéresis para no fragmentar notas con vibrato amplio.
                  </p>
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  id="btn-reset-detection-defaults"
                  type="button"
                  onClick={() =>
                    onDetectionSettingsChange(DEFAULT_DETECTION_SETTINGS)
                  }
                  className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-cyan-300 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restaurar calibración recomendada (80 ms / 60 ms / ±68 ct)
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    )
  }

  /* ================= INTERFAZ MODO FÁCIL (AMIGABLE Y SIN TECNICISMOS) ================= */
  const isPickerVisible = showTonicPicker || tonicMode === 'manual'

  return (
    <section
      className="studio-panel rounded-2xl p-5 sm:p-6 space-y-6"
      aria-label="Elegir tipo de segunda voz y tono de la canción"
    >
      {/* 1. ¿Qué segunda voz quieres? */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-100">
              Elige qué tipo de segunda voz quieres
            </h2>
            <p className="text-xs sm:text-sm text-slate-400">
              Toca cualquiera de estas opciones mientras escuchas para comparar cuál te gusta más:
            </p>
          </div>

          {manualEditCount > 0 && (
            <button
              id="btn-reset-all-manual-offsets"
              type="button"
              onClick={onResetManualEdits}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-xs font-semibold text-amber-200 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Deshacer cambios manuales ({manualEditCount})
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {HARMONY_INTERVAL_OPTIONS.map((opt) => {
            const selected = harmonyInterval === opt.id
            return (
              <button
                key={opt.id}
                id={`btn-harmony-${opt.id}`}
                type="button"
                onClick={() => onHarmonyIntervalChange(opt.id)}
                className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                  selected
                    ? 'bg-amber-500/15 border-amber-400/70 shadow-sm'
                    : 'bg-[#0b0d13] border-slate-800 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-sm sm:text-base font-bold ${
                      selected ? 'text-amber-300' : 'text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </span>
                  {selected && (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-200">
                      Elegida
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  {opt.description}
                </p>
              </button>
            )
          })}
        </div>
      </div>

      {/* 2. Tono (Tónica) de la canción */}
      <div className="pt-5 border-t border-slate-800/80 space-y-3.5">
        <div
          id="active-tonic-status-card"
          className={`rounded-xl p-4 border ${
            tonicMode === 'auto'
              ? 'bg-cyan-950/20 border-cyan-500/25'
              : 'bg-amber-950/15 border-amber-500/30'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <span
                className={`text-xs font-semibold flex items-center gap-1.5 ${
                  tonicMode === 'auto' ? 'text-cyan-300' : 'text-amber-300'
                }`}
              >
                {tonicMode === 'auto' ? (
                  <>
                    <Wand2 className="w-3.5 h-3.5" />
                    {hasEstimatedTonic
                      ? 'Tono (tónica) detectado automáticamente por la app:'
                      : 'Detección automática de tono activada'}
                  </>
                ) : (
                  <>
                    <PenLine className="w-3.5 h-3.5" />
                    Tono (tónica) elegido por ti:
                  </>
                )}
              </span>

              {tonicMode === 'auto' && !hasEstimatedTonic ? (
                <p className="text-sm text-slate-300">
                  La app descubrirá sola el tono cuando cantes. Si ya sabes en qué tono está tu canción, puedes elegirlo manualmente.
                </p>
              ) : (
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <span
                    id="active-tonic-display"
                    className="text-xl sm:text-2xl font-bold text-slate-100"
                  >
                    {formatKeySignature(activeKey, notation)}
                  </span>
                  {tonicMode === 'auto' &&
                    alternativeCandidates.length > 0 && (
                      <span className="text-xs text-slate-400">
                        ¿No te suena igual a tu canción? Prueba:{' '}
                        {alternativeCandidates.map((cand, idx) => (
                          <button
                            key={`${cand.key.root}-${cand.key.mode}`}
                            type="button"
                            onClick={() => onManualKeySelect(cand.key)}
                            className="underline text-cyan-300 hover:text-cyan-200 font-semibold ml-1.5 cursor-pointer"
                          >
                            {formatKeySignature(cand.key, notation)}
                            {idx < alternativeCandidates.length - 1 ? ',' : ''}
                          </button>
                        ))}
                      </span>
                    )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                id="btn-audition-active-tonic"
                type="button"
                onClick={() => onAuditionTonic(activeKey)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
              >
                <Volume2 className="w-4 h-4 text-cyan-400" />
                Escuchar tono
              </button>

              {tonicMode === 'auto' ? (
                <button
                  id="btn-tonic-mode-manual"
                  type="button"
                  onClick={() => setShowTonicPicker((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-amber-200 transition-colors cursor-pointer"
                >
                  <PenLine className="w-3.5 h-3.5 text-amber-400" />
                  {showTonicPicker
                    ? 'Cerrar selector manual'
                    : 'Ingresar tono yo mismo'}
                </button>
              ) : (
                <button
                  id="btn-tonic-mode-auto"
                  type="button"
                  onClick={() => {
                    setShowTonicPicker(false)
                    onTonicModeChange('auto')
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-xs font-semibold text-cyan-200 transition-colors cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5 text-cyan-300" />
                  Volver a detección automática
                </button>
              )}
            </div>
          </div>

          {isPickerVisible && (
            <div className="mt-4 pt-4 border-t border-slate-800/80 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <p className="text-xs sm:text-sm font-semibold text-slate-200">
                  1. Toca la nota principal (tónica) de tu canción:
                </p>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400">2. Tipo:</span>
                  <div
                    className="inline-flex rounded-lg bg-[#0b0d13] p-1 border border-slate-800"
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
                        className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                          activeKey.mode === mode
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {mode === 'major'
                          ? 'Mayor (Alegre)'
                          : 'Menor (Melancólico)'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div
                className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-12 gap-1.5"
                role="group"
                aria-label="Elegir nota tónica"
              >
                {ALL_PITCH_CLASSES.map((pc) => {
                  const isSelected = activeKey.root === pc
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
                      className={`py-2.5 px-1 rounded-xl text-sm font-bold border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-amber-400 text-slate-950 border-amber-200 shadow-sm'
                          : 'bg-[#0b0d13] text-slate-200 border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      {rootLabels[pc]}
                    </button>
                  )
                })}
              </div>

              <p className="text-xs text-slate-400">
                Notas que usará el piano en{' '}
                <strong className="text-slate-200">
                  {formatKeySignature(activeKey, notation)}
                </strong>
                : {scaleNotes.join(' · ')}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* 3. Ajustes sencillos de micrófono */}
      {hasPitchFrames && (
        <div className="border-t border-slate-800/80 pt-3">
          <button
            id="btn-toggle-fine-detection"
            type="button"
            aria-expanded={fineTuningOpen}
            onClick={() => setFineTuningOpen((prev) => !prev)}
            className="w-full flex items-center justify-between text-xs sm:text-sm font-medium text-slate-400 hover:text-slate-200 py-1 cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-cyan-400" />
              <span>
                ¿Faltó alguna nota o entró ruido? Ajustar detección ({detectedNotesCount}{' '}
                notas detectadas)
              </span>
            </span>
            {fineTuningOpen ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>

          {fineTuningOpen && (
            <div className="mt-3 studio-inset rounded-xl p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <label htmlFor="slider-sensitivity" className="text-slate-200 font-medium">
                      Captar notas cantadas bajito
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
                    value={sensitivityPercent}
                    onChange={(e) => handleSensitivitySlider(Number(e.target.value))}
                    className="w-full studio-slider"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Súbelo si cantaste suave y faltan notas.
                  </p>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <label htmlFor="slider-min-duration" className="text-slate-200 font-medium">
                      Ignorar ruidos cortos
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
                    value={detectionSettings.minDurationMs}
                    onChange={(e) =>
                      onDetectionSettingsChange({
                        ...detectionSettings,
                        minDurationMs: Number(e.target.value),
                      })
                    }
                    className="w-full studio-slider"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Súbelo si ves notitas sueltas por respiraciones.
                  </p>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <label htmlFor="slider-merge-gap" className="text-slate-200 font-medium">
                      Unir notas largas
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
                    value={detectionSettings.mergeGapMs}
                    onChange={(e) =>
                      onDetectionSettingsChange({
                        ...detectionSettings,
                        mergeGapMs: Number(e.target.value),
                      })
                    }
                    className="w-full studio-slider"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Súbelo si una nota larga aparece cortada en pedacitos.
                  </p>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  id="btn-reset-detection-defaults"
                  type="button"
                  onClick={() =>
                    onDetectionSettingsChange(DEFAULT_DETECTION_SETTINGS)
                  }
                  className="inline-flex items-center gap-1.5 text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Dejar ajustes recomendados
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
