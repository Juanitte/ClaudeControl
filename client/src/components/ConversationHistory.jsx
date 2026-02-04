import { memo, useState, useCallback } from 'react'
import ArrowLeft from 'lucide-react/dist/esm/icons/arrow-left'
import Plus from 'lucide-react/dist/esm/icons/plus'
import Trash2 from 'lucide-react/dist/esm/icons/trash-2'
import MessageSquare from 'lucide-react/dist/esm/icons/message-square'
import Clock from 'lucide-react/dist/esm/icons/clock'

// Formato de tiempo relativo
function timeAgo(timestamp) {
  const seconds = Math.floor((Date.now() - timestamp) / 1000)
  if (seconds < 60) return 'ahora'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days}d`
  const months = Math.floor(days / 30)
  return `${months}mes`
}

// Item de conversación individual
const ConversationItem = memo(function ConversationItem({
  conversation,
  isActive,
  onSelect,
  onDelete
}) {
  const [confirmDelete, setConfirmDelete] = useState(false)

  const handleDelete = useCallback((e) => {
    e.stopPropagation()
    if (confirmDelete) {
      onDelete(conversation.id)
    } else {
      setConfirmDelete(true)
      setTimeout(() => setConfirmDelete(false), 3000)
    }
  }, [confirmDelete, conversation.id, onDelete])

  return (
    <div
      onClick={() => onSelect(conversation.id)}
      className={`flex items-center gap-3 px-4 py-3 cursor-pointer transition-colors
                  border-b border-claude-border/50
                  ${isActive
                    ? 'bg-claude-accent/10 border-l-2 border-l-claude-accent'
                    : 'hover:bg-claude-bg-tertiary'
                  }`}
    >
      <MessageSquare className="w-4 h-4 text-gray-500 flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-white text-sm truncate">{conversation.title}</p>
        <p className="text-gray-500 text-xs">{timeAgo(conversation.updated_at)}</p>
      </div>
      <button
        onClick={handleDelete}
        className={`p-1.5 rounded-lg transition-colors flex-shrink-0 ${
          confirmDelete
            ? 'bg-claude-error/20 text-claude-error'
            : 'text-gray-600 hover:text-gray-400 hover:bg-claude-bg-tertiary'
        }`}
      >
        <Trash2 className="w-4 h-4" />
      </button>
    </div>
  )
})

// Panel de historial de conversaciones (fullscreen mobile)
export const ConversationHistory = memo(function ConversationHistory({
  conversations,
  activeConversationId,
  onSelect,
  onDelete,
  onNewConversation,
  onClose
}) {
  return (
    <div className="fixed inset-0 bg-claude-bg z-50 flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3
                      border-b border-claude-border bg-claude-bg/80 backdrop-blur-lg">
        <button onClick={onClose} className="text-gray-400 hover:text-white transition-colors p-1">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <span className="text-white font-medium">Historial</span>
        <button
          onClick={onNewConversation}
          className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium
                     text-claude-accent border border-claude-accent/30 rounded-full
                     hover:bg-claude-accent/10 transition-colors"
        >
          <Plus className="w-3 h-3" />
          Nueva
        </button>
      </div>

      {/* Lista de conversaciones */}
      <div className="flex-1 overflow-y-auto">
        {conversations.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-gray-500">
            <Clock className="w-10 h-10 mb-3 opacity-50" />
            <p className="text-sm">No hay conversaciones</p>
          </div>
        ) : (
          conversations.map(conv => (
            <ConversationItem
              key={conv.id}
              conversation={conv}
              isActive={conv.id === activeConversationId}
              onSelect={(id) => { onSelect(id); onClose() }}
              onDelete={onDelete}
            />
          ))
        )}
      </div>
    </div>
  )
})
