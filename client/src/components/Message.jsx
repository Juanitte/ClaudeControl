import { memo, useMemo } from 'react'
import { CodeBlock } from './CodeBlock'
// Imports directos de lucide-react
import AlertCircle from 'lucide-react/dist/esm/icons/alert-circle'
import Wrench from 'lucide-react/dist/esm/icons/wrench'
import FileIcon from 'lucide-react/dist/esm/icons/file'

// Regex hoisted fuera del componente
const CODE_BLOCK_REGEX = /```(\w+)?\n([\s\S]*?)```/g

// Parsear contenido con bloques de código
function parseContent(content) {
  const parts = []
  let lastIndex = 0
  let match

  // Resetear el regex
  CODE_BLOCK_REGEX.lastIndex = 0

  while ((match = CODE_BLOCK_REGEX.exec(content)) !== null) {
    // Texto antes del bloque de código
    if (match.index > lastIndex) {
      const text = content.slice(lastIndex, match.index)
      if (text.trim()) {
        parts.push({ type: 'text', content: text })
      }
    }

    // Bloque de código
    parts.push({
      type: 'code',
      language: match[1] || 'text',
      content: match[2].trim()
    })

    lastIndex = match.index + match[0].length
  }

  // Texto restante
  if (lastIndex < content.length) {
    const text = content.slice(lastIndex)
    if (text.trim()) {
      parts.push({ type: 'text', content: text })
    }
  }

  // Si no hay partes, devolver el contenido como texto
  if (parts.length === 0) {
    parts.push({ type: 'text', content })
  }

  return parts
}

// Formatear texto (inline code, bold, etc.)
function formatText(text) {
  // Inline code
  text = text.replace(/`([^`]+)`/g, '<code class="bg-black/40 px-1.5 py-0.5 rounded text-sm font-mono text-claude-accent">$1</code>')
  // Bold
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  // Italic
  text = text.replace(/\*([^*]+)\*/g, '<em>$1</em>')
  return text
}

// Componente de texto memoizado
const TextPart = memo(function TextPart({ content }) {
  const formattedContent = useMemo(() => formatText(content), [content])

  return (
    <div
      className="text-[15px] leading-relaxed whitespace-pre-wrap break-words overflow-x-auto overflow-y-hidden"
      dangerouslySetInnerHTML={{ __html: formattedContent }}
    />
  )
})

// Componente de error memoizado
const ErrorMessage = memo(function ErrorMessage({ content }) {
  return (
    <div className="flex justify-start mb-4">
      <div className="flex items-start gap-2 bg-claude-error/20 border border-claude-error/40 rounded-lg px-4 py-3 max-w-[85%]">
        <AlertCircle className="w-5 h-5 text-claude-error flex-shrink-0 mt-0.5" />
        <p className="text-claude-error text-sm">{content}</p>
      </div>
    </div>
  )
})

// Componente de herramienta memoizado
const ToolMessage = memo(function ToolMessage({ content, tool }) {
  const formattedContent = useMemo(() => formatText(content || ''), [content])

  return (
    <div className="flex justify-start mb-4">
      <div className="flex items-start gap-2 bg-claude-accent/20 border border-claude-accent/40 rounded-lg px-4 py-3 max-w-[85%]">
        <Wrench className="w-5 h-5 text-claude-accent flex-shrink-0 mt-0.5" />
        <div
          className="text-claude-accent text-sm min-w-0 overflow-x-auto overflow-y-hidden"
          dangerouslySetInnerHTML={{ __html: formattedContent }}
        />
      </div>
    </div>
  )
})

export const Message = memo(function Message({ message }) {
  const { role, content, complete, tool, attachments } = message

  // Memoizar el parsing del contenido
  const parts = useMemo(() => parseContent(content || ''), [content])

  if (role === 'error') {
    return <ErrorMessage content={content} />
  }

  if (role === 'tool') {
    return <ToolMessage content={content} tool={tool} />
  }

  const isUser = role === 'user'

  return (
    <div className={`flex mb-4 ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[85%] px-4 py-3 overflow-hidden ${
          isUser
            ? 'bg-claude-msg-user text-white border-2 border-claude-msg-assistant/30 rounded-[20px] rounded-br-[4px]'
            : 'bg-[#222222] text-gray-200 border-2 border-claude-msg-assistant/30 rounded-[20px] rounded-bl-[4px]'
        }`}
      >
        {/* Attachments visuales */}
        {isUser && attachments?.length > 0 && (
          <div className="flex gap-2 mb-2 overflow-x-auto no-scrollbar">
            {attachments.map((att, i) => (
              att.dataUrl ? (
                <div key={i} className="w-16 h-16 rounded-lg overflow-hidden border border-white/10 flex-shrink-0">
                  <img src={att.dataUrl} alt={att.name} className="w-full h-full object-cover" />
                </div>
              ) : (
                <div key={i} className="h-16 px-3 rounded-lg border border-white/10
                                bg-black/20 flex flex-col items-center justify-center
                                min-w-[64px] max-w-[120px] flex-shrink-0">
                  <FileIcon className="w-4 h-4 text-gray-400 mb-0.5" />
                  <span className="text-[10px] text-gray-400 uppercase font-medium">
                    {att.name.split('.').pop()}
                  </span>
                  <span className="text-[11px] text-gray-300 truncate max-w-full">
                    {att.name.length > 12 ? att.name.substring(0, 10) + '…' : att.name}
                  </span>
                </div>
              )
            ))}
          </div>
        )}

        {parts.map((part, i) => {
          if (part.type === 'code') {
            return (
              <CodeBlock
                key={i}
                code={part.content}
                language={part.language}
              />
            )
          }

          // No renderizar texto vacío (ej. mensaje solo con adjuntos)
          if (!part.content?.trim()) return null

          return <TextPart key={i} content={part.content} />
        })}

        {/* Indicador de streaming */}
        {!isUser && !complete && (
          <span className="inline-block w-2 h-4 bg-current animate-pulse ml-1" />
        )}
      </div>
    </div>
  )
})
