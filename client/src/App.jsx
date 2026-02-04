import { memo, useEffect, useCallback, useState, useRef } from 'react'
import { useSocket } from './hooks/useSocket'
import { Login } from './components/Login'
import { Chat } from './components/Chat'
import { ProjectSelector } from './components/ProjectSelector'
import { QuickActions } from './components/QuickActions'
import { DeployModal } from './components/DeployModal'
import { ConversationHistory } from './components/ConversationHistory'
import { startRegistration } from '@simplewebauthn/browser'
// Imports directos de lucide-react
import WifiOff from 'lucide-react/dist/esm/icons/wifi-off'
import Rocket from 'lucide-react/dist/esm/icons/rocket'
import History from 'lucide-react/dist/esm/icons/history'
import Fingerprint from 'lucide-react/dist/esm/icons/fingerprint'

// Boton de deploy unico para el header
const DeployButton = memo(function DeployButton({ onClick, isDeploying }) {
  return (
    <button
      onClick={onClick}
      disabled={isDeploying}
      title="Deploy"
      className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium
               text-claude-accent border border-claude-accent/30 rounded-full
               hover:bg-claude-accent/10 transition-colors
               disabled:opacity-50 disabled:cursor-not-allowed"
    >
      <Rocket className="w-3 h-3" />
      <span className="hidden sm:inline">Deploy</span>
    </button>
  )
})

// Header memoizado
const Header = memo(function Header({
  connected,
  projects,
  selectedProject,
  onSelectProject,
  onOpenDeploy,
  onOpenHistory,
  isDeploying
}) {
  return (
    <header className="flex-shrink-0 flex items-center justify-between gap-2 px-3 py-2
                      bg-claude-bg/80 backdrop-blur-lg border-b border-claude-border
                      sticky top-0 z-40">
      {/* Izquierda: Estado de conexion + Historial */}
      <div className="flex-1 flex items-center gap-2">
        {connected ? (
          <span className="w-2 h-2 rounded-full bg-claude-success flex-shrink-0" />
        ) : (
          <WifiOff className="w-4 h-4 text-claude-error flex-shrink-0" />
        )}
        <button
          onClick={onOpenHistory}
          title="Historial"
          className="p-1.5 text-gray-400 hover:text-white hover:bg-claude-bg-tertiary
                     rounded-lg transition-colors"
        >
          <History className="w-4 h-4" />
        </button>
      </div>

      {/* Centro: Selector de proyecto */}
      <ProjectSelector
        projects={projects}
        selectedProject={selectedProject}
        onSelect={onSelectProject}
      />

      {/* Derecha: Boton de deploy */}
      <div className="flex-1 flex justify-end">
        <DeployButton onClick={onOpenDeploy} isDeploying={isDeploying} />
      </div>
    </header>
  )
})

function App() {
  const {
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
    login,
    selectProject,
    sendMessage,
    cancelResponse,
    acceptPermission,
    rejectPermission,
    sendPermissionMessage,
    answerQuestion,
    cyclePermissionMode,
    fetchDeployServices,
    startDeploy,
    clearDeployOutput,
    conversations,
    activeConversationId,
    fetchConversations,
    loadConversation,
    deleteConversation,
    newConversation,
    compactContext,
    hasMoreMessages,
    isLoadingMore,
    toolProgress,
    loadMoreMessages,
    biometricAvailable,
    biometricRegistered,
    socketRef
  } = useSocket()

  // Modo efectivo: override del servidor (plan mode automático) o el del usuario
  const effectiveMode = modeOverride || permissionMode

  // Estado para modales
  const [showDeployModal, setShowDeployModal] = useState(false)
  const [showDeployOutput, setShowDeployOutput] = useState(false)
  const [showHistory, setShowHistory] = useState(false)

  // Estado para registro biométrico
  const [showBiometricPrompt, setShowBiometricPrompt] = useState(false)
  const [biometricRegLoading, setBiometricRegLoading] = useState(false)
  const [biometricRegError, setBiometricRegError] = useState(null)
  const biometricPromptShownRef = useRef(false)

  // Handlers de deploy
  const handleOpenDeploy = useCallback(() => {
    setShowDeployModal(true)
  }, [])

  const handleCloseDeploy = useCallback(() => {
    setShowDeployModal(false)
  }, [])

  const handleDeploy = useCallback((environment, services) => {
    setShowDeployModal(false)
    startDeploy(environment, services)
    setShowDeployOutput(true)
  }, [startDeploy])

  const closeDeployOutput = useCallback(() => {
    setShowDeployOutput(false)
    clearDeployOutput()
  }, [clearDeployOutput])

  // Handlers de historial
  const handleOpenHistory = useCallback(() => {
    fetchConversations()
    setShowHistory(true)
  }, [fetchConversations])

  const handleCloseHistory = useCallback(() => {
    setShowHistory(false)
  }, [])

  const handleNewConversation = useCallback(() => {
    newConversation()
    setShowHistory(false)
  }, [newConversation])

  // Mostrar prompt de registro biométrico tras login con PIN
  useEffect(() => {
    if (authenticated && biometricAvailable && !biometricRegistered && !biometricPromptShownRef.current) {
      biometricPromptShownRef.current = true
      setShowBiometricPrompt(true)
    }
  }, [authenticated, biometricAvailable, biometricRegistered])

  // Registrar credencial biométrica
  const handleBiometricRegister = useCallback(async () => {
    console.log('[Biometric] Activar pulsado, socketRef:', !!socketRef.current)
    const socket = socketRef.current
    if (!socket) {
      console.error('[Biometric] Socket es null')
      setBiometricRegError('Socket no disponible')
      return
    }
    if (!socket.connected) {
      console.error('[Biometric] Socket desconectado')
      setBiometricRegError('Sin conexion al servidor')
      return
    }

    console.log('[Biometric] Emitiendo biometric:register:options...')
    setBiometricRegLoading(true)
    setBiometricRegError(null)
    try {
      // Pedir opciones de registro al servidor
      const options = await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Timeout')), 30000)
        socket.once('biometric:register:options', (data) => {
          clearTimeout(timeout)
          resolve(data)
        })
        socket.once('biometric:error', (data) => {
          clearTimeout(timeout)
          reject(new Error(data.message))
        })
        socket.emit('biometric:register:options')
      })

      // Llamar al API WebAuthn del navegador (huella/Face ID)
      const regResponse = await startRegistration({ optionsJSON: options })

      // Enviar respuesta al servidor para verificar
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Timeout')), 30000)
        socket.once('biometric:register:success', () => {
          clearTimeout(timeout)
          resolve()
        })
        socket.once('biometric:error', (data) => {
          clearTimeout(timeout)
          reject(new Error(data.message))
        })
        socket.emit('biometric:register:verify', regResponse)
      })

      setShowBiometricPrompt(false)
    } catch (err) {
      console.error('[Biometric] Registration failed:', err)
      setBiometricRegError(err.message || 'Error al registrar')
    } finally {
      setBiometricRegLoading(false)
    }
  }, [socketRef])

  // Listener de Tab para cambiar modo
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Tab cambia el modo (solo si no estamos en un input/textarea)
      if (e.key === 'Tab' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
        e.preventDefault()
        cyclePermissionMode()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [cyclePermissionMode])

  // Pantalla de login
  if (!authenticated) {
    return (
      <Login
        onLogin={login}
        error={authError}
        blocked={blocked}
        socket={socketRef.current}
        biometricAvailable={biometricAvailable}
        biometricRegistered={biometricRegistered}
      />
    )
  }

  // Pantalla principal
  return (
    <div className="h-full bg-claude-bg flex flex-col">
      <Header
        connected={connected}
        projects={projects}
        selectedProject={selectedProject}
        onSelectProject={selectProject}
        onOpenDeploy={handleOpenDeploy}
        onOpenHistory={handleOpenHistory}
        isDeploying={isDeploying}
      />

      {/* Chat */}
      <main className="flex-1 overflow-hidden">
        <Chat
          messages={messages}
          isTyping={isTyping}
          pendingPermission={pendingPermission}
          permissionMode={effectiveMode}
          onCycleMode={cyclePermissionMode}
          onSendMessage={sendMessage}
          onCancelResponse={cancelResponse}
          onAcceptPermission={acceptPermission}
          onRejectPermission={rejectPermission}
          onSendPermissionMessage={sendPermissionMessage}
          onAnswerQuestion={answerQuestion}
          toolProgress={toolProgress}
          contextUsage={contextUsage}
          isCompacting={isCompacting}
          onCompact={compactContext}
          hasMoreMessages={hasMoreMessages}
          isLoadingMore={isLoadingMore}
          onLoadMore={loadMoreMessages}
        />
      </main>

      {/* Modal de deploy */}
      {showDeployModal && (
        <DeployModal
          onClose={handleCloseDeploy}
          onDeploy={handleDeploy}
          onFetchServices={fetchDeployServices}
          services={deployServices}
          servicesLoading={servicesLoading}
          servicesError={servicesError}
          isDeploying={isDeploying}
        />
      )}

      {/* Historial de conversaciones */}
      {showHistory && (
        <ConversationHistory
          conversations={conversations}
          activeConversationId={activeConversationId}
          onSelect={loadConversation}
          onDelete={deleteConversation}
          onNewConversation={handleNewConversation}
          onClose={handleCloseHistory}
        />
      )}

      {/* Modal de output del deploy */}
      <QuickActions
        showOutput={showDeployOutput}
        isDeploying={isDeploying}
        deployOutput={deployOutput}
        onCloseOutput={closeDeployOutput}
      />

      {/* Prompt de registro biométrico */}
      {showBiometricPrompt && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-6">
          <div className="bg-claude-bg-secondary rounded-2xl p-6 max-w-sm w-full">
            <div className="flex justify-center mb-4">
              <Fingerprint className="w-12 h-12 text-claude-accent" />
            </div>
            <h3 className="text-white text-lg font-semibold text-center mb-2">
              Acceso biométrico
            </h3>
            <p className="text-gray-400 text-sm text-center mb-6">
              ¿Activar huella/Face ID para acceder más rápido?
            </p>
            {biometricRegError && (
              <p className="text-red-400 text-xs text-center mb-4">{biometricRegError}</p>
            )}
            <div className="flex gap-3">
              <button
                onClick={() => setShowBiometricPrompt(false)}
                className="flex-1 px-4 py-2.5 rounded-lg bg-claude-bg-tertiary
                           text-gray-400 text-sm font-medium
                           hover:bg-claude-bg transition-colors"
              >
                No, gracias
              </button>
              <button
                onClick={handleBiometricRegister}
                disabled={biometricRegLoading}
                className="flex-1 px-4 py-2.5 rounded-lg bg-claude-accent
                           text-white text-sm font-medium
                           hover:bg-claude-accent/90 transition-colors
                           disabled:opacity-50"
              >
                {biometricRegLoading ? 'Registrando...' : 'Activar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default App
