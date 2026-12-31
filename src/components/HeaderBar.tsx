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
      text: 'Cargando Salamander Grand Piano…',
    },
    salamander: {
      dot: 'bg-emerald-400',
      text: 'Salamander Grand Piano',
    },
    'fallback-synth': {
      dot: 'bg-cyan-400',
      text: 'Piano Synth (Modo local)',
    },
  }[pianoStatus]

  return (
    <header className="border-b border-slate-800/80 bg-[#0c0e14]/90 backdrop-blur-md sticky top-0 z-30">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-slate-800/90 border border-slate-700/70 flex items-center justify-center shrink-0 shadow-inner">
            <Music2 className="w-5 h-5 text-cyan-400" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-100 truncate">
              Armonía Studio
            </h1>
            <p className="text-xs text-slate-400 hidden sm:block truncate">
              Detector vocal monofónico y generador de segundas voces diatónicas
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {/* Estado del motor de piano */}
          <div
            id="piano-engine-status"
            className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-md bg-slate-900/90 border border-slate-800 text-xs text-slate-300"
            title="Estado del motor de muestras de Tone.js"
          >
            <Piano className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            <span className={`w-2 h-2 rounded-full ${statusConfig.dot}`} />
            <span>{statusConfig.text}</span>
          </div>

          {/* Selector de notación Latina / Americana */}
          <div
            className="inline-flex rounded-lg bg-[#0b0d13] p-1 border border-slate-800"
            role="group"
            aria-label="Sistema de notación musical"
          >
            <button
              id="btn-notation-latin"
              type="button"
              onClick={() => onNotationChange('latin')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                notation === 'latin'
                  ? 'bg-slate-800 text-cyan-300 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Do · Re · Mi
            </button>
            <button
              id="btn-notation-american"
              type="button"
              onClick={() => onNotationChange('american')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                notation === 'american'
                  ? 'bg-slate-800 text-cyan-300 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              C · D · E
            </button>
          </div>
        </div>
      </div>
    </header>
  )
}
