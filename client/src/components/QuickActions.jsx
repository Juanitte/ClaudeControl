import { memo } from 'react'
// Imports directos de lucide-react
import X from 'lucide-react/dist/esm/icons/x'
import Terminal from 'lucide-react/dist/esm/icons/terminal'

// Modal de output memoizado
const OutputModal = memo(function OutputModal({ output, isDeploying, onClose }) {
  return (
    <div className="fixed inset-0 bg-black/70 flex items-end sm:items-center justify-center z-50 p-4">
      <div className="bg-claude-bg-secondary rounded-t-xl sm:rounded-xl w-full max-w-lg max-h-[70vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-claude-border">
          <div className="flex items-center gap-2">
            <Terminal className="w-5 h-5 text-claude-accent" />
            <span className="text-white font-medium">Deploy Output</span>
            {isDeploying && (
              <span className="w-2 h-2 rounded-full bg-claude-success animate-pulse" />
            )}
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Output */}
        <div className="flex-1 overflow-y-auto p-4">
          <pre className="text-sm text-gray-300 font-mono whitespace-pre-wrap break-all">
            {output || 'Iniciando deploy...'}
          </pre>
        </div>

        {/* Footer */}
        {!isDeploying && (
          <div className="px-4 py-3 border-t border-claude-border">
            <button
              onClick={onClose}
              className="w-full py-2.5 bg-claude-accent text-claude-bg
                       rounded-lg font-medium hover:bg-claude-accent-hover transition-colors"
            >
              Cerrar
            </button>
          </div>
        )}
      </div>
    </div>
  )
})

// QuickActions solo maneja el modal de output
export const QuickActions = memo(function QuickActions({
  showOutput,
  isDeploying,
  deployOutput,
  onCloseOutput
}) {
  return (
    <>
      {showOutput && (deployOutput || isDeploying) && (
        <OutputModal
          output={deployOutput}
          isDeploying={isDeploying}
          onClose={onCloseOutput}
        />
      )}
    </>
  )
})
