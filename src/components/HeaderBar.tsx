import { Music2, Piano } from 'lucide-react'
import type { NotationSystem, PianoEngineStatus } from '../types/studio'

interface HeaderBarProps {
  notation: NotationSystem;
  onNotationChange: (notation: NotationSystem) => void;
  pianoStatus: PianoEngineStatus;
}

export function HeaderBar({
  notation,
  onNotationChange,
  pianoStatus,
}: HeaderBarProps) {
  const statusConfig = {
    loading: {
      dot: 'bg-amber-400 animate-pulse',
      text: 'Preparando sonido de piano…',
    },
    salamander: {
      dot: 'bg-emerald-400',
      text: 'Piano listo',
    },
    'fallback-synth': {
      dot: 'bg-cyan-400',
      text: 'Piano listo',
    },
  }[pianoStatus]

  return (
    <header className="border-b border-slate-800/80 bg-[#0c0e14]/95 backdrop-blur-md sticky top-0 z-30">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center shrink-0">
            <Music2 className="w-5 h-5 text-cyan-300" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-100 truncate">
              Armonía Studio
            </h1>
            <p className="text-xs text-slate-400 hidden sm:block truncate">
              Canta tu canción y escucha tu segunda voz en piano
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <div
            id="piano-engine-status"
            className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800 text-xs text-slate-300"
          >
            <Piano className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            <span className={`w-2 h-2 rounded-full ${statusConfig.dot}`} />
            <span>{statusConfig.text}</span>
          </div>

          {/* Selector simple de nombres de notas */}
          <div
            className="inline-flex items-center rounded-lg bg-[#0b0d13] p-1 border border-slate-800"
            role="group"
            aria-label="Cómo mostrar los nombres de las notas"
          >
            <button
              id="btn-notation-latin"
              type="button"
              onClick={() => onNotationChange('latin')}
              className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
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
              className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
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
