import { useState, useRef, useEffect, useLayoutEffect, useCallback, memo } from 'react'
// Imports directos de lucide-react
import ArrowUp from 'lucide-react/dist/esm/icons/arrow-up'
import Paperclip from 'lucide-react/dist/esm/icons/paperclip'
import Mic from 'lucide-react/dist/esm/icons/mic'
import MicOff from 'lucide-react/dist/esm/icons/mic-off'
import Square from 'lucide-react/dist/esm/icons/square'
import X from 'lucide-react/dist/esm/icons/x'
import FileIcon from 'lucide-react/dist/esm/icons/file'
import Brain from 'lucide-react/dist/esm/icons/brain'

import { Message } from './Message'
import { PermissionControls } from './PermissionControls'
import { InputRequest } from './InputRequest'
import { useVoice } from '../hooks/useVoice'
import { PERMISSION_MODES } from '../hooks/useSocket'

// Logo SVG hoisted fuera del componente
const ClaudeLogo = memo(function ClaudeLogo() {
  return (
    <svg viewBox="0 0 24 24" className="w-10 h-10">
      <path d="M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z" fill="#D97757" fillRule="nonzero">
      </path>
    </svg>
  )
})

// Indicador "Pensando..." simple
const ThinkingIndicator = memo(function ThinkingIndicator() {
  return (
    <div className="flex justify-start mb-4">
      <div className="flex items-center gap-2 text-gray-400 text-sm">
        <Brain className="w-4 h-4" />
        <span>Pensando...</span>
        <span className="inline-block w-1.5 h-3 bg-gray-400 animate-pulse" />
      </div>
    </div>
  )
})

// Chip de modo de permiso (estilo Claude Code)
const ModeChip = memo(function ModeChip({ mode, onClick }) {
  const modeConfig = PERMISSION_MODES.find(m => m.id === mode) || PERMISSION_MODES[0]

  const colors = {
    'plan': 'bg-blue-500/20 text-blue-400 border-blue-500/30',
    'ask': 'bg-orange-500/20 text-orange-400 border-orange-500/30',
    'auto': 'bg-white/10 text-white border-white/30'
  }

  return (
    <button
      onClick={onClick}
      title={`${modeConfig.description} (Tab para cambiar)`}
      className={`px-2.5 py-1 text-xs font-medium rounded-full border transition-all
                hover:scale-105 active:scale-95 ${colors[mode]}`}
    >
      {modeConfig.label}
    </button>
  )
})

// Anillo de progreso circular para contexto (estilo VSCode)
function getContextColor(percentage, isCompacting) {
  if (isCompacting) return '#9ca3af' // gray-400
  if (percentage < 50) return '#6b7280' // gray-500
  if (percentage < 80) return '#eab308' // yellow-500
  if (percentage < 95) return '#f97316' // orange-500
  return '#ef4444' // red-500
}

const ContextRing = memo(function ContextRing({ percentage, isCompacting, onClick, disabled }) {
  const size = 20
  const strokeWidth = 2.5
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const offset = circumference * (1 - percentage / 100)
  const color = getContextColor(percentage, isCompacting)

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={isCompacting ? 'Compactando contexto...' : `${percentage}% usado - Click para compactar`}
      className={`flex items-center gap-1.5 px-1.5 py-0.5 rounded-full transition-colors
                disabled:cursor-not-allowed hover:bg-white/5 ${isCompacting ? 'animate-pulse' : ''}`}
    >
      <svg width={size} height={size} className="flex-shrink-0">
        {/* Fondo del anillo */}
        <circle
          cx={size / 2} cy={size / 2} r={radius}
          fill="none"
          stroke="#374151"
          strokeWidth={strokeWidth}
        />
        {/* Arco de progreso */}
        <circle
          cx={size / 2} cy={size / 2} r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          className="transition-all duration-500"
        />
      </svg>
      <span className="text-[11px]" style={{ color }}>
        {isCompacting ? 'Compactando...' : `${percentage}%`}
      </span>
    </button>
  )
})

// Constantes para archivos adjuntos
const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10MB
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']

function isImageFile(file) {
  return IMAGE_TYPES.includes(file.type)
}

function isTextFile(file) {
  const ext = '.' + file.name.split('.').pop().toLowerCase()
  const textExts = new Set([
    '.txt', '.js', '.jsx', '.ts', '.tsx', '.py', '.rb', '.go', '.rs',
    '.java', '.c', '.cpp', '.h', '.css', '.html', '.xml', '.json',
    '.yaml', '.yml', '.md', '.sh', '.sql', '.toml', '.cfg', '.ini',
    '.log', '.csv', '.vue', '.svelte', '.php', '.env'
  ])
  return textExts.has(ext) || file.type.startsWith('text/')
}

// Colores del input según modo
const MODE_BORDER_COLORS = {
  'plan': 'border-blue-500/40 focus-within:border-blue-500',
  'ask': 'border-claude-accent/40 focus-within:border-claude-accent',
  'auto': 'border-white/20 focus-within:border-white/50'
}

const MODE_BUTTON_COLORS = {
  'plan': 'bg-blue-500 hover:bg-blue-400 text-white',
  'ask': 'bg-claude-accent hover:bg-claude-accent-hover text-claude-bg',
  'auto': 'bg-white/80 hover:bg-white text-claude-bg'
}

// Estado vacío memoizado
const EmptyState = memo(function EmptyState() {
  return (
    <div className="h-full flex flex-col items-center justify-center text-gray-500">
      <div className="w-16 h-16 rounded-full bg-claude-bg-secondary flex items-center justify-center mb-4">
        <ClaudeLogo />
      </div>
      <p className="text-center">
        Escribe un mensaje para<br/>comenzar a chatear con Claude
      </p>
    </div>
  )
})

export const Chat = memo(function Chat({
  messages,
  isTyping,
  pendingPermission,
  permissionMode,
  onCycleMode,
  onSendMessage,
  onCancelResponse,
  onAcceptPermission,
  onRejectPermission,
  onSendPermissionMessage,
  onAnswerQuestion,
  toolProgress,
  contextUsage,
  isCompacting,
  onCompact,
  hasMoreMessages,
  isLoadingMore,
  onLoadMore
}) {
  const [input, setInput] = useState('')
  const [attachments, setAttachments] = useState([])
  const messagesEndRef = useRef(null)
  const scrollContainerRef = useRef(null)
  const inputRef = useRef(null)
  const fileInputRef = useRef(null)
  const { isListening, transcript, isSupported, toggleListening, clearTranscript } = useVoice()

  // Scroll unificado: UN solo ref, UN solo useLayoutEffect, sin flags entre efectos
  const prevScrollRef = useRef({ height: 0, scrollTop: 0, count: 0, firstId: null, lastId: null })
  const loadMoreCooldownRef = useRef(false)

  // TODA la logica de scroll en un unico useLayoutEffect (se ejecuta ANTES del paint)
  // Esto elimina race conditions entre efectos separados
  useLayoutEffect(() => {
    const container = scrollContainerRef.current
    if (!container) return

    if (messages.length === 0) {
      prevScrollRef.current = { height: 0, scrollTop: 0, count: 0, firstId: null, lastId: null }
      return
    }

    const prev = prevScrollRef.current
    const firstId = messages[0]?.id || null
    const lastId = messages[messages.length - 1]?.id || null

    // Clasificar el tipo de cambio comparando IDs
    const isPrepend = prev.count > 0 && messages.length > prev.count
      && firstId !== prev.firstId && lastId === prev.lastId
    const isNewConversation = prev.count > 0 && lastId !== prev.lastId && firstId !== prev.firstId
    const isFirstLoad = prev.count === 0

    if (isPrepend) {
      // PREPEND (infinite scroll arriba): preservar posicion exacta
      const heightDelta = container.scrollHeight - prev.height
      container.scrollTop += heightDelta
    } else if (isFirstLoad || isNewConversation) {
      // CARGA INICIAL o CAMBIO DE CONVERSACION: scroll instantaneo al fondo
      container.scrollTop = container.scrollHeight
    } else {
      // APPEND (nuevo mensaje) o UPDATE (chunk streaming, isTyping, etc.)
      // Comprobar si el usuario estaba cerca del fondo ANTES de la mutacion DOM:
      // - prev.height = scrollHeight del render anterior (antes de que se añada contenido)
      // - container.scrollTop = posicion actual del usuario (no cambia con append)
      const wasNearBottom = prev.height - container.scrollTop - container.clientHeight < 150
      if (wasNearBottom) {
        container.scrollTop = container.scrollHeight
      }
    }

    prevScrollRef.current = {
      height: container.scrollHeight,
      scrollTop: container.scrollTop,
      count: messages.length,
      firstId,
      lastId
    }
  }, [messages, isTyping, pendingPermission])

  // Infinite scroll: cargar mas al llegar arriba (con cooldown anti-cascada)
  useEffect(() => {
    const container = scrollContainerRef.current
    if (!container) return
    const handleScroll = () => {
      if (loadMoreCooldownRef.current || !hasMoreMessages || isLoadingMore) return
      if (container.scrollTop < 200) {
        loadMoreCooldownRef.current = true
        onLoadMore?.()
        setTimeout(() => { loadMoreCooldownRef.current = false }, 500)
      }
    }
    container.addEventListener('scroll', handleScroll, { passive: true })
    return () => container.removeEventListener('scroll', handleScroll)
  }, [hasMoreMessages, isLoadingMore, onLoadMore])

  // Actualizar input con transcripción de voz
  useEffect(() => {
    if (transcript) {
      setInput(prev => prev + (prev ? ' ' : '') + transcript)
      clearTranscript()
    }
  }, [transcript, clearTranscript])

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      attachments.forEach(a => { if (a.preview) URL.revokeObjectURL(a.preview) })
    }
  }, [])

  const addFiles = useCallback((fileList) => {
    const newAttachments = fileList
      .filter(file => {
        if (file.size > MAX_FILE_SIZE) {
          console.warn(`Archivo ${file.name} excede 10MB`)
          return false
        }
        return true
      })
      .map(file => ({
        id: Date.now().toString(36) + Math.random().toString(36).substr(2),
        file,
        name: file.name || `clipboard-${Date.now()}.png`,
        size: file.size,
        type: file.type,
        preview: isImageFile(file) ? URL.createObjectURL(file) : null
      }))
    if (newAttachments.length > 0) {
      setAttachments(prev => [...prev, ...newAttachments])
    }
  }, [])

  const handleFileSelect = useCallback((e) => {
    addFiles(Array.from(e.target.files || []))
    e.target.value = ''
  }, [addFiles])

  const handlePaste = useCallback((e) => {
    const items = e.clipboardData?.items
    if (!items) return
    const files = []
    for (const item of items) {
      if (item.kind === 'file') {
        const file = item.getAsFile()
        if (file) files.push(file)
      }
    }
    if (files.length > 0) {
      e.preventDefault()
      addFiles(files)
    }
  }, [addFiles])

  const handleRemoveAttachment = useCallback((id) => {
    setAttachments(prev => {
      const removed = prev.find(a => a.id === id)
      if (removed?.preview) URL.revokeObjectURL(removed.preview)
      return prev.filter(a => a.id !== id)
    })
  }, [])

  const handleSubmit = useCallback(async (e) => {
    e.preventDefault()
    if ((!input.trim() && attachments.length === 0) || isTyping) return

    // Leer archivos como base64
    let files = []
    if (attachments.length > 0) {
      files = await Promise.all(
        attachments.map(att => new Promise((resolve) => {
          const reader = new FileReader()
          reader.onload = () => {
            resolve({
              name: att.name,
              type: att.type,
              size: att.size,
              data: reader.result.split(',')[1],
              isText: isTextFile(att.file)
            })
          }
          reader.readAsDataURL(att.file)
        }))
      )
    }

    onSendMessage(input, files)
    setInput('')
    attachments.forEach(a => { if (a.preview) URL.revokeObjectURL(a.preview) })
    setAttachments([])
  }, [input, isTyping, attachments, onSendMessage])

  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit(e)
    }
  }, [handleSubmit])

  const handleInputChange = useCallback((e) => {
    setInput(e.target.value)
  }, [])

  // Mostrar indicador de pensando solo cuando Claude está procesando
  // pero aún no ha empezado a responder (no hay mensaje assistant incompleto)
  // toolProgress tiene prioridad (muestra nombre de herramienta + tiempo)
  const lastMessage = messages[messages.length - 1]
  const showThinking = isTyping &&
    !pendingPermission && !toolProgress &&
    (!lastMessage || lastMessage.role !== 'assistant' || lastMessage.complete)

  return (
    <div className="flex flex-col h-full relative">
      {/* Indicador de carga - fuera del scroll container para no afectar scrollHeight */}
      {isLoadingMore && (
        <div className="absolute top-2 left-0 right-0 z-10 flex justify-center pointer-events-none">
          <div className="flex items-center gap-2 text-gray-400 text-sm bg-claude-bg-secondary/90 backdrop-blur-sm px-4 py-2 rounded-full shadow-lg">
            <span className="inline-block w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />
            <span>Cargando mensajes...</span>
          </div>
        </div>
      )}

      {/* Área de mensajes - overflow-anchor:none desactiva scroll anchoring del navegador
          para que SOLO nuestro useLayoutEffect controle la posicion al hacer prepend */}
      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto px-4 py-4"
           style={{ overflowAnchor: 'none' }}>
        {messages.length === 0 ? (
          <EmptyState />
        ) : (
          <>
            {messages.map((msg, i) => (
              <Message key={msg.id || `msg-${i}`} message={msg} />
            ))}

            {toolProgress && (
              <div className="flex justify-start mb-4">
                <div className="bg-claude-bg-secondary rounded-2xl px-4 py-2 flex items-center gap-2">
                  <span className="inline-block w-4 h-4 border-2 border-claude-accent border-t-transparent rounded-full animate-spin" />
                  <span className="text-gray-400 text-sm">
                    {toolProgress.toolName} · {Math.round(toolProgress.elapsed)}s
                  </span>
                </div>
              </div>
            )}

            {showThinking && <ThinkingIndicator />}

            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      {/* Controles de permiso / preguntas / aprobacion de plan */}
      {pendingPermission && (
        pendingPermission.type === 'question' || pendingPermission.type === 'plan_approval'
          ? <InputRequest
              type={pendingPermission.type}
              input={pendingPermission.input}
              onAnswer={onAnswerQuestion}
              onAccept={onAcceptPermission}
              onReject={onRejectPermission}
              onMessage={onSendPermissionMessage}
            />
          : <PermissionControls
              permission={pendingPermission}
              onAccept={onAcceptPermission}
              onReject={onRejectPermission}
              onSendMessage={onSendPermissionMessage}
            />
      )}

      {/* Input - oculto cuando hay permiso pendiente */}
      {!pendingPermission && (
        <div className="px-3 pb-3 pt-1">
          <form onSubmit={handleSubmit}>
            <div className={`rounded-2xl border-2 bg-claude-bg-secondary transition-colors
                            ${MODE_BORDER_COLORS[permissionMode]}`}>
              {/* Textarea */}
              <textarea
                ref={inputRef}
                value={input}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                placeholder="Escribe un mensaje..."
                rows={1}
                className="w-full bg-transparent text-white px-4 pt-3 pb-1
                         resize-none outline-none placeholder:text-gray-500 text-[15px]"
              />

              {/* Preview de archivos adjuntos */}
              {attachments.length > 0 && (
                <div className="flex gap-2 px-3 pb-2 overflow-x-auto no-scrollbar">
                  {attachments.map(att => (
                    <div key={att.id} className="relative flex-shrink-0 group">
                      {/* Botón X para quitar */}
                      <button
                        type="button"
                        onClick={() => handleRemoveAttachment(att.id)}
                        className="absolute -top-1.5 -right-1.5 z-10 w-5 h-5 rounded-full
                                   bg-gray-700 hover:bg-claude-error text-white text-xs
                                   flex items-center justify-center
                                   opacity-100 sm:opacity-0 sm:group-hover:opacity-100
                                   transition-opacity shadow-lg"
                      >
                        <X className="w-3 h-3" />
                      </button>

                      {att.preview ? (
                        /* Thumbnail de imagen */
                        <div className="w-16 h-16 rounded-lg overflow-hidden border border-white/10">
                          <img
                            src={att.preview}
                            alt={att.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      ) : (
                        /* Chip genérico de archivo */
                        <div className="h-16 px-3 rounded-lg border border-white/10
                                        bg-claude-bg-tertiary flex flex-col items-center justify-center
                                        min-w-[64px] max-w-[120px]">
                          <FileIcon className="w-4 h-4 text-gray-400 mb-0.5" />
                          <span className="text-[10px] text-gray-400 uppercase font-medium">
                            {att.name.split('.').pop()}
                          </span>
                          <span className="text-[11px] text-gray-300 truncate max-w-full">
                            {att.name.length > 12 ? att.name.substring(0, 10) + '…' : att.name}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Separador */}
              <div className="mx-3 border-t border-gray-700/50" />

              {/* Hidden file input */}
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={handleFileSelect}
              />

              {/* Toolbar inferior */}
              <div className="flex items-center justify-between px-2 pb-2 pt-1.5">
                {/* Izquierda: ModeChip */}
                <div className="flex items-center">
                  <ModeChip mode={permissionMode} onClick={onCycleMode} />
                </div>

                {/* Derecha: contexto + separador + botones */}
                <div className="flex items-center gap-0.5">
                  {/* Contexto */}
                  {contextUsage > 0 && (
                    <>
                      <ContextRing
                        percentage={contextUsage}
                        isCompacting={isCompacting}
                        onClick={onCompact}
                        disabled={isCompacting || isTyping}
                      />
                      <span className="w-px h-4 bg-gray-600 mx-0.5" />
                    </>
                  )}

                  {/* Micrófono */}
                  {isSupported && (
                    <button
                      type="button"
                      onClick={toggleListening}
                      className={`p-1.5 rounded-lg transition-colors ${
                        isListening
                          ? 'bg-claude-error text-white'
                          : 'text-gray-500 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    </button>
                  )}

                  {/* Adjuntar archivo */}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className={`p-1.5 rounded-lg transition-colors ${
                      attachments.length > 0
                        ? 'text-claude-accent hover:bg-claude-accent/10'
                        : 'text-gray-500 hover:text-white hover:bg-white/5'
                    }`}
                    title="Adjuntar archivo"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  {/* Enviar / Cancelar */}
                  {isTyping ? (
                    <button
                      type="button"
                      onClick={onCancelResponse}
                      className={`p-1.5 rounded-lg transition-colors ${MODE_BUTTON_COLORS[permissionMode]}`}
                    >
                      <Square className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!input.trim() && attachments.length === 0}
                      className={`p-1.5 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed
                                 ${MODE_BUTTON_COLORS[permissionMode]}`}
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  )
})
