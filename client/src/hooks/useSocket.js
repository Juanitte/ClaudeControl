import { useEffect, useRef, useState, useCallback } from 'react'
import { io } from 'socket.io-client'

// URL del servidor: inyectada en build time desde server/.env (IP + PORT)
/* global __SERVER_URL__ */
const SOCKET_URL = __SERVER_URL__

// Modos de permiso disponibles (como en Claude Code)
export const PERMISSION_MODES = [
  { id: 'plan', label: 'Planificar', description: 'Planifica y pide confirmar antes de ejecutar' },
  { id: 'ask', label: 'Pedir permiso', description: 'Pide permiso para cada edicion' },
  { id: 'auto', label: 'Auto-editar', description: 'Edita sin pedir permiso' }
]

export function useSocket() {
  const socketRef = useRef(null)
  const [connected, setConnected] = useState(false)
  const [authenticated, setAuthenticated] = useState(false)
  const [projects, setProjects] = useState([])
  const [selectedProject, setSelectedProject] = useState(null)
  const [messages, setMessages] = useState([])
  const [isTyping, setIsTyping] = useState(false)
  const [authError, setAuthError] = useState(null)
  const [blocked, setBlocked] = useState(null)
  const [deployOutput, setDeployOutput] = useState('')
  const [isDeploying, setIsDeploying] = useState(false)
  const [deployServices, setDeployServices] = useState(null)
  const [servicesLoading, setServicesLoading] = useState(false)
  const [servicesError, setServicesError] = useState(null)

  // Estado biométrico
  const [biometricAvailable, setBiometricAvailable] = useState(false)
  const [biometricRegistered, setBiometricRegistered] = useState(false)

  // Estado para peticiones de permiso
  const [pendingPermission, setPendingPermission] = useState(null)

  // Modo de permiso actual (por defecto 'ask' = pedir permiso)
  const [permissionMode, setPermissionMode] = useState('ask')

  // Uso de contexto
  const [contextUsage, setContextUsage] = useState(0)
  const [isCompacting, setIsCompacting] = useState(false)

  // Historial de conversaciones
  const [conversations, setConversations] = useState([])
  const [activeConversationId, setActiveConversationId] = useState(null)

  // Paginacion de mensajes
  const [hasMoreMessages, setHasMoreMessages] = useState(false)
  const [isLoadingMore, setIsLoadingMore] = useState(false)

  // Override de modo desde el servidor (cuando Claude entra en plan mode por su cuenta)
  const [modeOverride, setModeOverride] = useState(null)

  // Progreso de herramientas en ejecucion
  const [toolProgress, setToolProgress] = useState(null)

  // Buffer para acumular chunks de Claude
  const currentResponseRef = useRef('')

  // Ref para acceder al proyecto actual desde callbacks
  const selectedProjectRef = useRef(null)

  // Refs para paginacion (evitar closures stale)
  const activeConversationIdRef = useRef(null)
  const messagesRef = useRef([])

  // ID del último proyecto usado (de localStorage)
  const lastProjectIdRef = useRef(
    typeof localStorage !== 'undefined' ? localStorage.getItem('lastProjectId') : null
  )

  useEffect(() => {
    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      maxHttpBufferSize: 50 * 1024 * 1024 // 50MB para adjuntos
    })

    socketRef.current = socket

    // Conexión
    socket.on('connect', () => {
      console.log('[Socket] Conectado')
      setConnected(true)

      // Comprobar si hay credenciales biométricas registradas
      socket.emit('biometric:check')

      // Si ya estábamos autenticados, pedir lista de proyectos
      if (authenticated) {
        socket.emit('project:list')
      }
    })

    socket.on('disconnect', () => {
      console.log('[Socket] Desconectado')
      setConnected(false)
    })

    socket.on('status', (data) => {
      setConnected(data.connected)
    })

    // Autenticación
    socket.on('auth:success', () => {
      setAuthenticated(true)
      setAuthError(null)
      setBlocked(null)
      socket.emit('project:list')
    })

    socket.on('auth:error', (data) => {
      setAuthError(data.message)
      setAuthenticated(false)
    })

    socket.on('auth:blocked', (data) => {
      setBlocked(data.minutes)
      setAuthError(null)
    })

    // Proyectos
    socket.on('project:list', (data) => {
      const projects = data.projects || []
      setProjects(projects)

      // Seleccionar proyecto: preferir el último usado, sino el primero
      if (projects.length > 0) {
        const savedId = lastProjectIdRef.current
        const projectToSelect = savedId && projects.find(p => p.id === savedId)
          ? savedId
          : projects[0].id

        socket.emit('project:select', { projectId: projectToSelect })
      }
    })

    socket.on('project:selected', (data) => {
      setSelectedProject(data.project)
      selectedProjectRef.current = data.project
      // Limpiar conversación activa al cambiar de proyecto
      setActiveConversationId(null)
      setMessages([])
      setHasMoreMessages(false)
      setIsLoadingMore(false)
      // Guardar en localStorage para recordar el último proyecto
      if (data.project?.id) {
        lastProjectIdRef.current = data.project.id
        try {
          localStorage.setItem('lastProjectId', data.project.id)
        } catch (e) {
          // localStorage puede fallar en modo privado
        }
      }
    })

    // Chat - chunks de texto
    socket.on('chat:chunk', (data) => {
      setIsTyping(true)
      setToolProgress(null)
      currentResponseRef.current += data.content
      // Capturar valor AHORA - el ref puede ser reseteado por chat:tool/chat:done
      // antes de que React ejecute el callback (batching de React 18)
      const snapshot = currentResponseRef.current

      setMessages(prev => {
        const lastMsg = prev[prev.length - 1]
        if (lastMsg && lastMsg.role === 'assistant' && !lastMsg.complete) {
          return [
            ...prev.slice(0, -1),
            { ...lastMsg, content: snapshot }
          ]
        } else {
          return [
            ...prev,
            { id: 'live-' + Date.now(), role: 'assistant', content: snapshot, complete: false }
          ]
        }
      })
    })

    // Chat - Claude usó una herramienta (solo para mostrar en el chat, no para permisos)
    // Los permisos se manejan por separado via permission:request
    socket.on('chat:tool', (data) => {
      console.log('[Socket] Tool use:', data)
      const { tool, input, toolId, content: serverContent } = data
      // Usar contenido del servidor (fiable) con fallback al ref local
      const snapshot = serverContent || currentResponseRef.current
      currentResponseRef.current = ''

      // Mostrar qué herramienta se usó
      let toolDescription = `**Herramienta: ${tool}**\n`
      if (input) {
        if (tool === 'Edit' || tool === 'Write') {
          toolDescription += `Archivo: \`${input.file_path || input.path || 'desconocido'}\`\n`
        } else if (tool === 'Bash') {
          toolDescription += `Comando: \`${input.command || 'desconocido'}\`\n`
        } else if (tool === 'Read') {
          toolDescription += `Archivo: \`${input.file_path || 'desconocido'}\`\n`
        }
      }

      // Marcar el mensaje assistant anterior como completo (con contenido del servidor) y añadir el tool
      setMessages(prev => {
        const newMessages = [...prev]
        for (let i = newMessages.length - 1; i >= 0; i--) {
          if (newMessages[i].role === 'assistant' && !newMessages[i].complete) {
            newMessages[i] = { ...newMessages[i], content: snapshot || newMessages[i].content, complete: true }
            break
          }
        }

        // Si el último mensaje es la misma herramienta, no duplicar
        const lastMsg = newMessages[newMessages.length - 1]
        if (lastMsg && lastMsg.role === 'tool' && lastMsg.tool === tool) {
          return newMessages
        }

        return [
          ...newMessages,
          { id: 'tool-' + Date.now(), role: 'tool', content: toolDescription, tool, input, toolId }
        ]
      })
    })

    // Progreso de herramientas en ejecucion
    socket.on('chat:tool:progress', (data) => {
      setToolProgress({ toolName: data.toolName, elapsed: data.elapsed })
    })

    // Cambio de modo desde el servidor (Claude entró/salió de plan mode)
    socket.on('mode:update', (data) => {
      console.log('[Socket] Mode update:', data.mode)
      setModeOverride(data.mode || null)
    })

    // Petición de permiso desde el SDK (canUseTool callback)
    // type: 'tool' | 'question' | 'plan_approval'
    socket.on('permission:request', (data) => {
      console.log('[Socket] Permission request:', data.type || 'tool', data.tool)
      setToolProgress(null)
      setPendingPermission({
        type: data.type || 'tool',
        tool: data.tool,
        input: data.input,
        reason: data.reason || null
      })
    })

    socket.on('chat:done', (data) => {
      console.log('[Socket] chat:done recibido, serverContent:', !!data?.content)
      // Usar contenido del servidor (fiable) con fallback al ref local
      const serverContent = data?.content
      const snapshot = serverContent || currentResponseRef.current
      currentResponseRef.current = ''
      setIsTyping(false)
      setToolProgress(null)
      // Marcar el último mensaje de assistant como completo con contenido del servidor
      setMessages(prev => {
        const newMessages = [...prev]
        for (let i = newMessages.length - 1; i >= 0; i--) {
          if (newMessages[i].role === 'assistant' && !newMessages[i].complete) {
            newMessages[i] = { ...newMessages[i], content: snapshot || newMessages[i].content, complete: true }
            break
          }
        }
        return newMessages
      })
    })

    socket.on('chat:error', (data) => {
      setIsTyping(false)
      setToolProgress(null)
      setPendingPermission(null)
      setMessages(prev => [
        ...prev,
        { id: 'error-' + Date.now(), role: 'error', content: data.message }
      ])
      currentResponseRef.current = ''
    })

    // Deploy - servicios
    socket.on('deploy:services', (data) => {
      setServicesLoading(false)
      if (data.success) {
        setDeployServices(data.services)
        setServicesError(null)
      } else {
        setDeployServices(null)
        setServicesError(data.error || 'Error al obtener servicios')
      }
    })

    // Deploy - output
    socket.on('deploy:output', (data) => {
      setDeployOutput(prev => prev + data.output)
    })

    socket.on('deploy:done', (data) => {
      setIsDeploying(false)
      if (!data.success && data.error) {
        setDeployOutput(prev => prev + `\nError: ${data.error}`)
      }
    })

    // Historial de conversaciones
    socket.on('conversations:list', (data) => {
      setConversations(data.conversations || [])
    })

    socket.on('conversations:loaded', (data) => {
      const { conversation, messages: loadedMessages, hasMore } = data
      setActiveConversationId(conversation.id)
      // Convertir formato DB a formato cliente (incluir id para keys estables)
      const clientMessages = loadedMessages.map(m => ({
        id: m.id,
        role: m.role,
        content: m.content,
        complete: true,
        tool: m.tool || undefined,
        input: m.tool_input || undefined
      }))
      setMessages(clientMessages)
      setHasMoreMessages(hasMore || false)
      setIsLoadingMore(false)
    })

    socket.on('conversations:moreLoaded', (data) => {
      const { conversationId, messages: olderMessages, hasMore } = data
      setIsLoadingMore(false)
      // Guard: ignorar si el usuario cambio de conversacion
      if (conversationId !== activeConversationIdRef.current) return
      const clientMessages = olderMessages.map(m => ({
        id: m.id,
        role: m.role,
        content: m.content,
        complete: true,
        tool: m.tool || undefined,
        input: m.tool_input || undefined
      }))
      setMessages(prev => [...clientMessages, ...prev])
      setHasMoreMessages(hasMore)
    })

    socket.on('conversations:deleted', (data) => {
      setConversations(prev => prev.filter(c => c.id !== data.conversationId))
    })

    socket.on('conversations:new', () => {
      setMessages([])
      setActiveConversationId(null)
      setHasMoreMessages(false)
      setIsLoadingMore(false)
    })

    socket.on('conversation:active', (data) => {
      setActiveConversationId(data.conversationId)
    })

    // Biométrico
    socket.on('biometric:check', (data) => {
      setBiometricRegistered(data.registered || false)
    })

    socket.on('biometric:register:success', () => {
      setBiometricRegistered(true)
    })

    // Uso de contexto
    socket.on('context:usage', (data) => {
      setContextUsage(data.percentage || 0)
    })

    socket.on('context:compacting', () => {
      setIsCompacting(true)
    })

    socket.on('context:compacted', (data) => {
      setIsCompacting(false)
      if (data?.conversationId) {
        setActiveConversationId(data.conversationId)
        const clientMessages = (data.messages || []).map(m => ({
          id: m.id,
          role: m.role,
          content: m.content,
          complete: true,
          tool: m.tool || undefined,
          input: m.tool_input || undefined
        }))
        setMessages(clientMessages)
        setHasMoreMessages(false)
        setIsLoadingMore(false)
      }
    })

    return () => {
      socket.disconnect()
    }
  }, [])

  // Comprobar disponibilidad de autenticador biométrico de plataforma
  useEffect(() => {
    async function checkPlatformAuthenticator() {
      try {
        if (window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable) {
          const available = await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
          setBiometricAvailable(available)
        }
      } catch {
        setBiometricAvailable(false)
      }
    }
    checkPlatformAuthenticator()
  }, [])

  // Sincronizar refs para paginacion
  useEffect(() => {
    activeConversationIdRef.current = activeConversationId
  }, [activeConversationId])

  useEffect(() => {
    messagesRef.current = messages
  }, [messages])

  // Acciones
  const login = useCallback((pin) => {
    setAuthError(null)
    socketRef.current?.emit('auth:login', { pin })
  }, [])

  const selectProject = useCallback((projectId) => {
    socketRef.current?.emit('project:select', { projectId })
  }, [])

  const sendMessage = useCallback((message, files = []) => {
    if (!message.trim() && files.length === 0) return

    // Construir attachments para display visual en el bocadillo
    const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
    const attachments = files.length > 0
      ? files.map(f => ({
          name: f.name,
          type: f.type,
          dataUrl: IMAGE_TYPES.includes(f.type) ? `data:${f.type};base64,${f.data}` : null
        }))
      : undefined

    setMessages(prev => [
      ...prev,
      { id: 'user-' + Date.now(), role: 'user', content: message, ...(attachments && { attachments }) }
    ])

    // Resetear buffer
    currentResponseRef.current = ''
    setIsTyping(true)
    setPendingPermission(null)

    socketRef.current?.emit('chat:send', { message, permissionMode, files })
  }, [permissionMode])

  const cancelResponse = useCallback(() => {
    socketRef.current?.emit('chat:cancel')
    setIsTyping(false)
    setPendingPermission(null)
  }, [])

  // Responder a peticiones de permiso
  const acceptPermission = useCallback((opts = {}) => {
    socketRef.current?.emit('permission:response', { action: 'accept', ...opts })
    setPendingPermission(null)
    setIsTyping(true)
    // Si viene un modo (ExitPlanMode), actualizar el override
    if (opts.mode) {
      setModeOverride(null)
      setPermissionMode(opts.mode)
    }
  }, [])

  const rejectPermission = useCallback(() => {
    socketRef.current?.emit('permission:response', { action: 'reject' })
    setPendingPermission(null)
    setIsTyping(true)
  }, [])

  const sendPermissionMessage = useCallback((message) => {
    if (!message.trim()) return
    socketRef.current?.emit('permission:response', { action: 'message', message })
    setPendingPermission(null)
    setIsTyping(true)

    // Añadir el mensaje del usuario al chat
    setMessages(prev => [
      ...prev,
      { id: 'user-' + Date.now(), role: 'user', content: message }
    ])
  }, [])

  // Responder preguntas de AskUserQuestion
  const answerQuestion = useCallback((answers) => {
    socketRef.current?.emit('permission:response', {
      action: 'answer',
      answers
    })
    setPendingPermission(null)
    setIsTyping(true)
  }, [])

  const fetchDeployServices = useCallback((environment) => {
    setServicesLoading(true)
    setServicesError(null)
    setDeployServices(null)
    socketRef.current?.emit('deploy:services:fetch', { environment })
  }, [])

  const startDeploy = useCallback((environment, services) => {
    setDeployOutput('')
    setIsDeploying(true)
    socketRef.current?.emit('deploy:start', { environment, services })
  }, [])

  const clearMessages = useCallback(() => {
    setMessages([])
    setActiveConversationId(null)
    setHasMoreMessages(false)
    setIsLoadingMore(false)
    socketRef.current?.emit('conversations:new')
  }, [])

  const clearDeployOutput = useCallback(() => {
    setDeployOutput('')
  }, [])

  // Historial de conversaciones
  const fetchConversations = useCallback(() => {
    const project = selectedProjectRef.current
    if (project) {
      socketRef.current?.emit('conversations:list', { projectId: project.id })
    }
  }, [])

  const loadConversation = useCallback((conversationId) => {
    socketRef.current?.emit('conversations:load', { conversationId })
  }, [])

  const deleteConversation = useCallback((conversationId) => {
    socketRef.current?.emit('conversations:delete', { conversationId })
  }, [])

  const newConversation = useCallback(() => {
    setMessages([])
    setActiveConversationId(null)
    setHasMoreMessages(false)
    setIsLoadingMore(false)
    socketRef.current?.emit('conversations:new')
  }, [])

  // Compactar contexto
  const compactContext = useCallback(() => {
    socketRef.current?.emit('context:compact')
  }, [])

  // Cargar mas mensajes (infinite scroll hacia arriba)
  const loadMoreMessages = useCallback(() => {
    const msgs = messagesRef.current
    const convId = activeConversationIdRef.current
    if (!convId || msgs.length === 0 || !msgs[0].id) return
    setIsLoadingMore(true)
    socketRef.current?.emit('conversations:loadMore', {
      conversationId: convId,
      beforeId: msgs[0].id
    })
  }, [])

  // Ciclar al siguiente modo de permiso
  const cyclePermissionMode = useCallback(() => {
    setModeOverride(null) // Limpiar override del servidor si el usuario cambia manualmente
    setPermissionMode(current => {
      const currentIndex = PERMISSION_MODES.findIndex(m => m.id === current)
      const nextIndex = (currentIndex + 1) % PERMISSION_MODES.length
      return PERMISSION_MODES[nextIndex].id
    })
  }, [])

  return {
    // Estado
    connected,
    authenticated,
    projects,
    selectedProject,
    messages,
    isTyping,
    authError,
    blocked,
    deployOutput,
    isDeploying,
    deployServices,
    servicesLoading,
    servicesError,
    pendingPermission,
    permissionMode,
    modeOverride,
    contextUsage,
    isCompacting,
    conversations,
    activeConversationId,
    hasMoreMessages,
    isLoadingMore,
    toolProgress,
    biometricAvailable,
    biometricRegistered,
    socketRef,

    // Acciones
    login,
    selectProject,
    sendMessage,
    cancelResponse,
    acceptPermission,
    rejectPermission,
    cyclePermissionMode,
    sendPermissionMessage,
    answerQuestion,
    fetchDeployServices,
    startDeploy,
    clearMessages,
    clearDeployOutput,
    fetchConversations,
    loadConversation,
    deleteConversation,
    newConversation,
    compactContext,
    loadMoreMessages
  }
}
