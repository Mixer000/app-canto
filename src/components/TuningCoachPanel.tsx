import {
  AlertTriangle,
  CheckCircle2,
  Lightbulb,
  Target,
  TrendingDown,
  TrendingUp,
  Volume2,
  Wand2,
} from 'lucide-react'
import { formatKeySignature, formatMidiNoteName } from '../music/theory'
import type {
  InterfaceMode,
  KeySignature,
  NotationSystem,
  NoteTuningDiagnostic,
  TuningTipActionType,
  VocalTuningReport,
} from '../types/studio'

interface TuningCoachPanelProps {
  interfaceMode: InterfaceMode;
  report: VocalTuningReport;
  activeKey: KeySignature;
  notation: NotationSystem;
  selectedNoteId: string | null;
  onInspectFlaggedNote: (diag: NoteTuningDiagnostic) => void;
  onSnapSingleNoteToScale: (noteId: string) => void;
  onExecuteTipAction: (action: TuningTipActionType) => void;
}

export function TuningCoachPanel({
  interfaceMode,
  report,
  activeKey,
  notation,
  selectedNoteId,
  onInspectFlaggedNote,
  onSnapSingleNoteToScale,
  onExecuteTipAction,
}: TuningCoachPanelProps) {
  const isPro = interfaceMode === 'pro'

  if (report.totalNotes === 0) {
    return null
  }

  const keyLabel = formatKeySignature(activeKey, notation)

  const scoreTone =
    report.overallScore >= 85 && !report.scaleMismatchWarning
      ? {
          badge: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300',
          bar: 'bg-emerald-400',
          icon: CheckCircle2,
        }
      : report.overallScore >= 65 && !report.scaleMismatchWarning
        ? {
            badge: 'bg-amber-500/15 border-amber-500/40 text-amber-300',
            bar: 'bg-amber-400',
            icon: Target,
          }
        : {
            badge: 'bg-rose-500/15 border-rose-500/45 text-rose-300',
            bar: 'bg-rose-400',
            icon: AlertTriangle,
          }

  const ScoreIcon = scoreTone.icon

  const formatFriendlyIssue = (diag: NoteTuningDiagnostic): string => {
    const sungName = formatMidiNoteName(diag.midi, notation, activeKey, isPro)
    const targetName = formatMidiNoteName(
      diag.nearestScaleMidi,
      notation,
      activeKey,
      isPro,
    )
    if (diag.issueType === 'out_of_scale') {
      return isPro
        ? `${sungName} → fuera de escala (grado sugerido: ${targetName})`
        : `Cantaste ${sungName}, pero en ${keyLabel} corresponde ${targetName}`
    }
    if (diag.issueType === 'flat') {
      return isPro
        ? `${sungName} calada (${diag.centsOffset} cents)`
        : `${sungName} quedó un poquito baja de afinación`
    }
    if (diag.issueType === 'sharp') {
      return isPro
        ? `${sungName} subida (+${diag.centsOffset} cents)`
        : `${sungName} quedó un poquito alta de afinación`
    }
    return isPro
      ? `${sungName} inestable (${diag.label})`
      : `${sungName} perdió firmeza al sostenerla`
  }

  return (
    <section
      id="vocal-tuning-coach-panel"
      className="studio-panel rounded-2xl p-4 sm:p-6 space-y-4"
      aria-label="Diagnóstico de afinación en la escala y consejos para mejorar"
    >
      {/* Cabecera con Puntaje General y Métricas */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5">
        <div className="flex items-start gap-3">
          <div
            className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${scoreTone.badge}`}
          >
            <ScoreIcon className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-slate-100">
                {isPro
                  ? 'Diagnóstico de Afinación y Escala'
                  : '¿Cómo estuvo tu afinación en este tono?'}
              </h2>
              <span
                id="tuning-score-badge"
                className={`font-mono-num text-xs font-extrabold px-2.5 py-0.5 rounded-full border ${scoreTone.badge}`}
              >
                {report.overallScore}% afinado
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
              {report.summary}
            </p>
          </div>
        </div>

        {/* Resumen rápido de métricas en Modo Pro */}
        {isPro && (
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num">
            <span className="px-2.5 py-1 rounded-lg bg-[#090b10] border border-slate-800 text-slate-300">
              En escala:{' '}
              <strong className="text-emerald-300">
                {report.inScaleCount}/{report.totalNotes}
              </strong>
            </span>
            {report.outOfScaleCount > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-rose-950/40 border border-rose-500/40 text-rose-200">
                Fuera de escala: <strong>{report.outOfScaleCount}</strong>
              </span>
            )}
            {report.sungNotesCount > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-[#090b10] border border-slate-800 text-slate-300">
                Tendencia:{' '}
                <strong
                  className={
                    Math.abs(report.meanCentsOffset) < 12
                      ? 'text-cyan-300'
                      : 'text-amber-300'
                  }
                >
                  {report.meanCentsOffset > 0
                    ? `+${report.meanCentsOffset}`
                    : report.meanCentsOffset}{' '}
                  ct
                </strong>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Alerta destacada si puso una escala que no coincide con las notas cantadas */}
      {report.scaleMismatchWarning && (
        <div
          id="scale-mismatch-alert"
          className="rounded-xl bg-rose-950/45 border border-rose-500/50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-rose-100">
              <p className="font-bold">
                No estás afinando dentro de la escala puesta ({keyLabel})
              </p>
              <p className="text-rose-200/90 mt-0.5">
                {report.recommendedKey
                  ? `Se detectaron ${report.outOfScaleCount} notas fuera de ${keyLabel}. Lo que cantaste encaja mucho mejor en ${formatKeySignature(report.recommendedKey, notation)}. Puedes cambiar la escala con un clic o escuchar el tono de ${keyLabel} para volver a cantar afinado en esa escala.`
                  : `${report.outOfScaleCount} de ${report.totalNotes} notas están fuera de ${keyLabel}. Toca "Escuchar acorde" para afinar tu oído al tono antes de cantar.`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {report.recommendedKey && (
              <button
                id="btn-switch-to-recommended-key"
                type="button"
                onClick={() => onExecuteTipAction('switch_recommended_key')}
                className="px-3.5 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-extrabold cursor-pointer"
              >
                Usar {formatKeySignature(report.recommendedKey, notation)}
              </button>
            )}
            <button
              type="button"
              onClick={() => onExecuteTipAction('audition_tonic')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-rose-400/40 text-xs font-semibold text-rose-100 cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5 text-cyan-300" />
              Escuchar {keyLabel}
            </button>
          </div>
        </div>
      )}

      {/* Lista interactiva de notas con desafinación */}
      {report.flaggedNotes.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
            {isPro
              ? `Notas con desafinación detectada (${report.flaggedNotes.length}) — Haz clic para escuchar cómo debe sonar:`
              : `Partes donde la nota se desvió (${report.flaggedNotes.length}) — Tócalas para oír la nota afinada:`}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
            {report.flaggedNotes.map((diag) => {
              const isSelected = selectedNoteId === diag.noteId
              const isOut = diag.issueType === 'out_of_scale'
              const targetName = formatMidiNoteName(
                diag.nearestScaleMidi,
                notation,
                activeKey,
                isPro,
              )

              return (
                <div
                  key={diag.noteId}
                  className={`rounded-xl p-3 border transition-all flex flex-col justify-between gap-2 ${
                    isSelected
                      ? 'bg-slate-800/90 border-cyan-400'
                      : isOut
                        ? 'bg-rose-950/25 border-rose-500/35 hover:border-rose-400/60'
                        : 'bg-[#0b0d13] border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono-num text-[11px] px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300 shrink-0">
                        {diag.startTime.toFixed(1)}s
                      </span>
                      {isOut ? (
                        <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                      ) : diag.issueType === 'flat' ? (
                        <TrendingDown className="w-4 h-4 text-amber-400 shrink-0" />
                      ) : (
                        <TrendingUp className="w-4 h-4 text-amber-400 shrink-0" />
                      )}
                      <span className="text-xs sm:text-sm font-bold text-slate-100 truncate">
                        {formatFriendlyIssue(diag)}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-400 leading-relaxed">
                    {diag.advice}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onInspectFlaggedNote(diag)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-cyan-200 cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                      Oír {targetName} afinado
                    </button>

                    {isOut && (
                      <button
                        type="button"
                        onClick={() => onSnapSingleNoteToScale(diag.noteId)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-xs font-bold text-emerald-200 cursor-pointer"
                      >
                        <Wand2 className="w-3.5 h-3.5 text-emerald-300" />
                        Corregir nota a {targetName}
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Cómo mejorarlo: consejos concretos + botones de acción */}
      <div className="pt-2 border-t border-slate-800/80 space-y-2.5">
        <p className="text-xs font-bold uppercase tracking-wide text-amber-300 flex items-center gap-1.5">
          <Lightbulb className="w-4 h-4 text-amber-400" />
          Cómo mejorar tu afinación:
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {report.tips.map((tip) => (
            <div
              key={tip.id}
              className="studio-inset rounded-xl p-3.5 flex flex-col justify-between gap-2.5"
            >
              <div>
                <p className="text-xs sm:text-sm font-bold text-slate-100">
                  {tip.title}
                </p>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  {tip.detail}
                </p>
              </div>

              {tip.actionLabel && tip.actionType && (
                <div>
                  <button
                    type="button"
                    onClick={() => onExecuteTipAction(tip.actionType!)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-xs font-bold text-amber-200 transition-colors cursor-pointer"
                  >
                    {tip.actionLabel}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
