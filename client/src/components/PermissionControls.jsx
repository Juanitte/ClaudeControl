import { useState, memo, useCallback } from 'react'
// Imports directos de lucide-react
import Check from 'lucide-react/dist/esm/icons/check'
import X from 'lucide-react/dist/esm/icons/x'
import MessageSquare from 'lucide-react/dist/esm/icons/message-square'
import Send from 'lucide-react/dist/esm/icons/send'
import FileEdit from 'lucide-react/dist/esm/icons/file-edit'
import Terminal from 'lucide-react/dist/esm/icons/terminal'
import Eye from 'lucide-react/dist/esm/icons/eye'
import Wrench from 'lucide-react/dist/esm/icons/wrench'
import ChevronDown from 'lucide-react/dist/esm/icons/chevron-down'
import ChevronUp from 'lucide-react/dist/esm/icons/chevron-up'
import FilePlus from 'lucide-react/dist/esm/icons/file-plus'

// Icono según la herramienta
const ToolIcon = memo(function ToolIcon({ tool }) {
  const iconClass = "w-5 h-5"

  switch (tool) {
    case 'Edit':
      return <FileEdit className={iconClass} />
    case 'Write':
      return <FilePlus className={iconClass} />
    case 'Bash':
      return <Terminal className={iconClass} />
    case 'Read':
      return <Eye className={iconClass} />
    default:
      return <Wrench className={iconClass} />
  }
})

// Vista de diff para ediciones
const DiffView = memo(function DiffView({ oldString, newString }) {
  if (!oldString && !newString) return null

  return (
    <div className="mt-3 rounded-lg overflow-hidden border border-claude-border text-xs font-mono">
      {/* Código a eliminar */}
      {oldString && (
        <div className="bg-red-500/10 border-l-2 border-red-500">
          <div className="px-2 py-1 bg-red-500/20 text-red-400 text-[10px] font-sans">
            Eliminar
          </div>
          <pre className="px-3 py-2 text-red-300 whitespace-pre-wrap break-all overflow-x-auto max-h-32 overflow-y-auto">
            {oldString}
          </pre>
        </div>
      )}
      {/* Código a añadir */}
      {newString && (
        <div className="bg-green-500/10 border-l-2 border-green-500">
          <div className="px-2 py-1 bg-green-500/20 text-green-400 text-[10px] font-sans">
            Añadir
          </div>
          <pre className="px-3 py-2 text-green-300 whitespace-pre-wrap break-all overflow-x-auto max-h-32 overflow-y-auto">
            {newString}
          </pre>
        </div>
      )}
    </div>
  )
})

// Vista de contenido para Write/Bash
const ContentPreview = memo(function ContentPreview({ content, label }) {
  if (!content) return null

  return (
    <div className="mt-3 rounded-lg overflow-hidden border border-claude-border text-xs font-mono">
      <div className="px-2 py-1 bg-claude-accent/20 text-claude-accent text-[10px] font-sans">
        {label}
      </div>
      <pre className="px-3 py-2 text-gray-300 whitespace-pre-wrap break-all overflow-x-auto max-h-40 overflow-y-auto bg-claude-bg/50">
        {content}
      </pre>
    </div>
  )
})

export const PermissionControls = memo(function PermissionControls({
  permission,
  onAccept,
  onReject,
  onSendMessage
}) {
  const [showInput, setShowInput] = useState(false)
  const [showDetails, setShowDetails] = useState(true) // Mostrar diff por defecto
  const [customMessage, setCustomMessage] = useState('')

  const handleSendCustom = useCallback(() => {
    if (customMessage.trim()) {
      onSendMessage(customMessage)
      setCustomMessage('')
      setShowInput(false)
    }
  }, [customMessage, onSendMessage])

  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSendCustom()
    }
  }, [handleSendCustom])

  if (!permission) return null

  const { tool, input, reason } = permission

  // Descripción de la acción
  let actionDescription = 'Claude quiere realizar una acción'
  if (tool) {
    switch (tool) {
      case 'Edit':
        actionDescription = `Editar archivo: ${input?.file_path || 'desconocido'}`
        break
      case 'Write':
        actionDescription = `Crear archivo: ${input?.file_path || 'desconocido'}`
        break
      case 'Bash':
        actionDescription = `Ejecutar comando: ${input?.command || 'desconocido'}`
        break
      case 'Read':
        actionDescription = `Leer archivo: ${input?.file_path || 'desconocido'}`
        break
      default:
        actionDescription = `Usar herramienta: ${tool}`
    }
  }

  // Determinar si hay contenido para mostrar
  const hasDetails = tool === 'Edit' && (input?.old_string || input?.new_string) ||
                     tool === 'Write' && input?.content ||
                     tool === 'Bash' && input?.command

  return (
    <div className="bg-claude-bg-secondary border border-claude-border rounded-xl p-4 mx-4 mb-4">
      {/* Header */}
      <div className="flex items-center gap-3 mb-3">
        <div className="w-10 h-10 rounded-full bg-claude-accent/20 flex items-center justify-center text-claude-accent">
          <ToolIcon tool={tool} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-white font-medium text-sm">Permiso requerido</p>
          <p className="text-gray-400 text-xs truncate">{actionDescription}</p>
          {reason && (
            <p className="text-gray-500 text-xs mt-0.5 italic">{reason}</p>
          )}
        </div>
        {/* Botón expandir/contraer */}
        {hasDetails && (
          <button
            onClick={() => setShowDetails(!showDetails)}
            className="p-1.5 text-gray-400 hover:text-white hover:bg-claude-bg-tertiary rounded-lg transition-colors"
            title={showDetails ? 'Ocultar detalles' : 'Ver detalles'}
          >
            {showDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Detalles (diff, contenido, etc.) */}
      {showDetails && (
        <>
          {tool === 'Edit' && (
            <DiffView oldString={input?.old_string} newString={input?.new_string} />
          )}
          {tool === 'Write' && input?.content && (
            <ContentPreview content={input.content} label="Contenido a escribir" />
          )}
          {tool === 'Bash' && input?.command && (
            <ContentPreview content={input.command} label="Comando a ejecutar" />
          )}
        </>
      )}

      {/* Input personalizado (oculto por defecto) */}
      {showInput ? (
        <div className="mt-3 mb-3">
          <div className="flex gap-2">
            <input
              type="text"
              value={customMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Escribe una instruccion..."
              className="flex-1 bg-claude-bg text-white rounded-lg px-3 py-2 text-sm
                       outline-none focus:ring-2 focus:ring-claude-accent/50
                       placeholder:text-gray-500"
              autoFocus
            />
            <button
              onClick={handleSendCustom}
              disabled={!customMessage.trim()}
              className="px-3 py-2 bg-claude-accent text-claude-bg rounded-lg
                       disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
          <button
            onClick={() => setShowInput(false)}
            className="text-gray-500 text-xs mt-2 hover:text-gray-300"
          >
            Cancelar
          </button>
        </div>
      ) : (
        /* Botones de acción */
        <div className="flex gap-2 mt-3">
          <button
            onClick={onAccept}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4
                     bg-claude-success/20 border border-claude-success/50 text-claude-success
                     rounded-lg font-medium text-sm
                     hover:bg-claude-success/30 transition-colors"
          >
            <Check className="w-4 h-4" />
            Aceptar
          </button>

          <button
            onClick={onReject}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4
                     bg-claude-error/20 border border-claude-error/50 text-claude-error
                     rounded-lg font-medium text-sm
                     hover:bg-claude-error/30 transition-colors"
          >
            <X className="w-4 h-4" />
            Rechazar
          </button>

          <button
            onClick={() => setShowInput(true)}
            className="flex items-center justify-center gap-2 py-2.5 px-4
                     bg-claude-bg-tertiary border border-claude-border text-gray-300
                     rounded-lg font-medium text-sm
                     hover:bg-claude-border transition-colors"
            title="Dar instrucciones"
          >
            <MessageSquare className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  )
})
