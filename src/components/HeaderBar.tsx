import { Music2, Piano, Sliders, Sparkles } from 'lucide-react'
import type {
  InterfaceMode,
  NotationSystem,
  PianoEngineStatus,
} from '../types/studio'

interface HeaderBarProps {
  interfaceMode: InterfaceMode;
  onInterfaceModeChange: (mode: InterfaceMode) => void;
  notation: NotationSystem;
  onNotationChange: (notation: NotationSystem) => void;
  pianoStatus: PianoEngineStatus;
}

export function HeaderBar({
  interfaceMode,
  onInterfaceModeChange,
  notation,
  onNotationChange,
  pianoStatus,
}: HeaderBarProps) {
  const isPro = interfaceMode === 'pro'

  const statusConfig = {
    loading: {
      dot: 'bg-amber-400 animate-pulse',
      text: isPro ? 'Cargando Salamander Piano…' : 'Preparando sonido de piano…',
    },
    salamander: {
      dot: 'bg-emerald-400',
      text: isPro ? 'Salamander Grand Piano' : 'Piano listo',
    },
    'fallback-synth': {
      dot: 'bg-cyan-400',
      text: isPro ? 'Synth Studio (Respaldo)' : 'Piano listo',
    },
  }[pianoStatus]

  return (
    <header className="border-b border-slate-800/80 bg-[#0c0e14]/95 backdrop-blur-md sticky top-0 z-30">
      <div
        className={`${
          isPro ? 'max-w-7xl' : 'max-w-5xl'
        } mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2.5 transition-all`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
              isPro
                ? 'bg-amber-500/15 border-amber-400/35'
                : 'bg-cyan-500/15 border-cyan-400/30'
            }`}
          >
            <Music2
              className={`w-5 h-5 ${isPro ? 'text-amber-300' : 'text-cyan-300'}`}
              aria-hidden="true"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-xl font-bold tracking-tight text-slate-100 truncate">
                Armonía Studio
              </h1>
              {isPro && (
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-300">
                  PRO
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 hidden md:block truncate">
              {isPro
                ? 'Estudio vocal diatónico · Edición de notas base, composición en piano y diagnóstico de afinación'
                : 'Canta tu canción y escucha tu segunda voz en piano'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* Selector principal Modo Fácil vs Modo Pro */}
          <div
            className="inline-flex items-center rounded-xl bg-[#090b10] p-1 border border-slate-800 shadow-inner"
            role="group"
            aria-label="Cambiar entre Modo Fácil y Modo Pro"
          >
            <button
              id="btn-mode-simple"
              type="button"
              onClick={() => onInterfaceModeChange('simple')}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                !isPro
                  ? 'bg-cyan-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Interfaz guiada paso a paso, ideal para empezar rápido"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Modo Fácil</span>
            </button>
            <button
              id="btn-mode-pro"
              type="button"
              onClick={() => onInterfaceModeChange('pro')}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                isPro
                  ? 'bg-amber-400 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Interfaz de estudio completa: edita y escribe notas en el piano, ajusta duraciones y analiza desafinación"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Modo Pro</span>
            </button>
          </div>

          <div
            id="piano-engine-status"
            className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800 text-xs text-slate-300"
          >
            <Piano className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            <span className={`w-2 h-2 rounded-full ${statusConfig.dot}`} />
            <span>{statusConfig.text}</span>
          </div>

          {/* Selector de notación */}
          <div
            className="inline-flex items-center rounded-lg bg-[#0b0d13] p-1 border border-slate-800"
            role="group"
            aria-label="Cómo mostrar los nombres de las notas"
          >
            <button
              id="btn-notation-latin"
              type="button"
              onClick={() => onNotationChange('latin')}
              className={`px-2 sm:px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                notation === 'latin'
                  ? 'bg-slate-800 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Ver notas como Do, Re, Mi, Fa, Sol, La, Si"
            >
              Do, Re, Mi
            </button>
            <button
              id="btn-notation-american"
              type="button"
              onClick={() => onNotationChange('american')}
              className={`px-2 sm:px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                notation === 'american'
                  ? 'bg-slate-800 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Ver notas como C, D, E, F, G, A, B"
            >
              C, D, E
            </button>
          </div>
        </div>
      </div>
    </header>
  )
}
