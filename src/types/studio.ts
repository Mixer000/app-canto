export type PitchClass = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;

export type InterfaceMode = 'simple' | 'pro';

export type PianoRollTool = 'select' | 'draw' | 'erase';

export type ScaleMode = 'major' | 'minor';

export type TonicSelectionMode = 'auto' | 'manual';

export type NotationSystem = 'latin' | 'american';

export type HarmonyIntervalType =
  | 'third_up'
  | 'third_down'
  | 'fifth_up'
  | 'fifth_down'
  | 'octave_up'
  | 'octave_down';

export type PlaybackSpeed = 0.75 | 0.85 | 1.0;

export type TrackId = 'leadVocal' | 'harmonyPiano' | 'leadPiano';

export interface PitchFrame {
  /** Tiempo desde el inicio del audio en segundos */
  time: number;
  /** Frecuencia fundamental estimada en Hz (null si el frame es silencio o consonante sorda) */
  freqHz: number | null;
  /** Nota MIDI continua (ej. 60.15 para Do4 +15 cents), null si no hay voz */
  midiFloat: number | null;
  /** Energía RMS normalizada (0..1) */
  rms: number;
  /** Confianza periódica YIN (0..1) */
  confidence: number;
}

export interface DetectedNote {
  id: string;
  /** Nota MIDI entera redondeada (ej. 60 = Do4 / C4) */
  midi: number;
  /** Tiempo de inicio en segundos (tiempo original 1.0x) */
  startTime: number;
  /** Duración en segundos (tiempo original 1.0x) */
  duration: number;
  /** Confianza media de detección (0..1) */
  confidence: number;
  /** Promedio continuo MIDI antes de redondear (útil para desempate diatónico e inspección de cents) */
  midiFloatMean: number;
  /** Origen de la nota: detectada de la voz o escrita manualmente en el piano */
  source?: 'detected' | 'manual';
  /** Nota MIDI original antes de una corrección manual del usuario */
  originalMidi?: number;
}

export interface HarmonyNote {
  /** Mismo ID que la nota principal asociada */
  sourceNoteId: string;
  /** Nota MIDI original cantada */
  sourceMidi: number;
  /** Nota MIDI principal cuantizada a la escala elegida */
  snappedSourceMidi: number;
  /** Indica si la nota original estaba fuera de la escala y fue ajustada al grado más cercano */
  wasOutOfScale: boolean;
  /** Nota MIDI diatónica calculada para la segunda voz (antes de ajuste manual) */
  diatonicHarmonyMidi: number;
  /** Ajuste manual en semitonos aplicado por el usuario (+/- semitonos) */
  manualSemitoneOffset: number;
  /** Nota MIDI final que reproducirá el piano de segunda voz */
  midi: number;
  startTime: number;
  duration: number;
  confidence: number;
}

export interface KeySignature {
  root: PitchClass;
  mode: ScaleMode;
}

export interface KeyEstimationResult {
  key: KeySignature;
  /** Correlación de Pearson normalizada (0..1) con el perfil de Krumhansl-Schmuckler */
  correlation: number;
  /** Top 3 tonalidades candidatas para transparencia musical */
  alternatives: Array<{
    key: KeySignature;
    correlation: number;
  }>;
}

export interface DetectionSettings {
  /** Sensibilidad general / confianza mínima YIN (0.45 a 0.92; menor valor = más sensible) */
  minConfidence: number;
  /** Duración mínima de nota en milisegundos (ej. 80 ms por defecto) */
  minDurationMs: number;
  /** Silencio máximo para fusionar notas consecutivas del mismo MIDI (ej. 60 ms por defecto) */
  mergeGapMs: number;
  /** Umbral relativo de puerta de ruido en dB respecto al pico vocal (ej. -38 dB) */
  noiseGateDb: number;
  /** Tolerancia de vibrato en semitonos antes de declarar cambio de nota (ej. 0.65 semitonos) */
  vibratoToleranceSemitones: number;
}

export interface TrackMixState {
  volumeDb: number;
  muted: boolean;
  solo: boolean;
}

export type MixerState = Record<TrackId, TrackMixState>;

export interface LoopRange {
  enabled: boolean;
  start: number;
  end: number;
}

export interface AnalysisProgress {
  stage: 'decoding' | 'detecting' | 'segmenting' | 'ready';
  percent: number;
  message: string;
}

export type PianoEngineStatus = 'loading' | 'salamander' | 'fallback-synth';

export type TuningIssueType =
  | 'ok'
  | 'out_of_scale'
  | 'flat'
  | 'sharp'
  | 'unstable';

export type TuningTipActionType =
  | 'switch_recommended_key'
  | 'snap_all_to_scale'
  | 'enable_tuning_guide'
  | 'audition_tonic';

export interface NoteTuningDiagnostic {
  noteId: string;
  startTime: number;
  duration: number;
  midi: number;
  isManualNote: boolean;
  wasEditedPitch: boolean;
  inChosenScale: boolean;
  nearestScaleMidi: number;
  /** Desviación media en cents respecto a la nota MIDI entera (-50..+50), null si fue escrita a mano */
  centsOffset: number | null;
  /** Caída o subida entre el inicio y el final de la nota en cents (negativo = se cae al final) */
  endDriftCents: number | null;
  /** Dispersión interna (desviación estándar en cents) para detectar inestabilidad vocal */
  spreadCents: number | null;
  issueType: TuningIssueType;
  label: string;
  advice: string;
}

export interface TuningImprovementTip {
  id: string;
  title: string;
  detail: string;
  actionLabel?: string;
  actionType?: TuningTipActionType;
}

export interface VocalTuningReport {
  overallScore: number;
  totalNotes: number;
  sungNotesCount: number;
  inScaleCount: number;
  outOfScaleCount: number;
  flatNotesCount: number;
  sharpNotesCount: number;
  unstableNotesCount: number;
  meanCentsOffset: number;
  scaleMismatchWarning: boolean;
  recommendedKey: KeySignature | null;
  headline: string;
  summary: string;
  tips: TuningImprovementTip[];
  noteDiagnostics: Record<string, NoteTuningDiagnostic>;
  flaggedNotes: NoteTuningDiagnostic[];
}

