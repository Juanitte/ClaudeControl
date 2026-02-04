import { useState, useEffect, useCallback, memo } from 'react'
// Imports directos de lucide-react
import Lock from 'lucide-react/dist/esm/icons/lock'
import Delete from 'lucide-react/dist/esm/icons/delete'
import Fingerprint from 'lucide-react/dist/esm/icons/fingerprint'
import { startAuthentication } from '@simplewebauthn/browser'

const PIN_LENGTH = 4

// Números del teclado - hoisted fuera del componente
const KEYPAD_NUMBERS = [
  [1, 2, 3],
  [4, 5, 6],
  [7, 8, 9],
  [null, 0, 'delete']
]

// Componente de botón memoizado
const KeypadButton = memo(function KeypadButton({ value, onClick, disabled }) {
  if (value === null) {
    return <div className="w-20 h-20" />
  }

  if (value === 'delete') {
    return (
      <button
        onClick={onClick}
        disabled={disabled}
        className="w-20 h-20 rounded-full bg-claude-bg-secondary
                 flex items-center justify-center
                 active:bg-claude-bg-tertiary transition-colors
                 disabled:opacity-50"
      >
        <Delete className="w-6 h-6 text-gray-400" />
      </button>
    )
  }

  return (
    <button
      onClick={() => onClick(value)}
      disabled={disabled}
      className="w-20 h-20 rounded-full bg-claude-bg-secondary
               text-2xl font-medium text-white
               active:bg-claude-bg-tertiary transition-colors
               disabled:opacity-50 select-none"
    >
      {value}
    </button>
  )
})

// Componente de punto del PIN memoizado
const PinDot = memo(function PinDot({ filled }) {
  return (
    <div
      className={`w-4 h-4 rounded-full transition-all duration-200 ${
        filled ? 'bg-claude-accent scale-110' : 'bg-claude-bg-tertiary'
      }`}
    />
  )
})

export const Login = memo(function Login({ onLogin, error, blocked, socket, biometricAvailable, biometricRegistered }) {
  const [pin, setPin] = useState('')
  const [shake, setShake] = useState(false)
  const [biometricLoading, setBiometricLoading] = useState(false)
  const [biometricError, setBiometricError] = useState(null)

  // Efecto de shake cuando hay error
  useEffect(() => {
    if (error) {
      setShake(true)
      setPin('')
      const timer = setTimeout(() => setShake(false), 500)
      return () => clearTimeout(timer)
    }
  }, [error])

  // Auto-submit cuando se completa el PIN
  useEffect(() => {
    if (pin.length === PIN_LENGTH) {
      onLogin(pin)
    }
  }, [pin, onLogin])

  // Listener para opciones de autenticación biométrica
  useEffect(() => {
    if (!socket) return

    const handleAuthOptions = async (options) => {
      try {
        const authResponse = await startAuthentication({ optionsJSON: options })
        socket.emit('biometric:auth:verify', authResponse)
      } catch (err) {
        console.error('[Biometric] Auth cancelled or failed:', err)
        setBiometricLoading(false)
        setBiometricError('Cancelado')
        setTimeout(() => setBiometricError(null), 2000)
      }
    }

    const handleBiometricError = (data) => {
      setBiometricLoading(false)
      setBiometricError(data.message)
      setTimeout(() => setBiometricError(null), 3000)
    }

    const handleAuthSuccess = () => {
      setBiometricLoading(false)
    }

    socket.on('biometric:auth:options', handleAuthOptions)
    socket.on('biometric:error', handleBiometricError)
    socket.on('auth:success', handleAuthSuccess)

    return () => {
      socket.off('biometric:auth:options', handleAuthOptions)
      socket.off('biometric:error', handleBiometricError)
      socket.off('auth:success', handleAuthSuccess)
    }
  }, [socket])

  const handleNumber = useCallback((num) => {
    if (!blocked) {
      setPin(prev => prev.length < PIN_LENGTH ? prev + num : prev)
    }
  }, [blocked])

  const handleDelete = useCallback(() => {
    setPin(prev => prev.slice(0, -1))
  }, [])

  const handleBiometricLogin = useCallback(() => {
    if (!socket || biometricLoading) return
    setBiometricLoading(true)
    setBiometricError(null)
    socket.emit('biometric:auth:options')
  }, [socket, biometricLoading])

  const showBiometric = biometricAvailable && biometricRegistered

  return (
    <div className="min-h-screen bg-claude-bg flex flex-col items-center justify-center p-6">
      {/* Logo */}
      <div className="mb-8">
        <div className="w-20 h-20 rounded-full bg-claude-bg-secondary flex items-center justify-center">
          <Lock className="w-10 h-10 text-claude-accent" />
        </div>
      </div>

      {/* Título */}
      <h1 className="text-2xl font-semibold text-white mb-2">ClaudeControl</h1>
      <p className="text-gray-400 text-sm mb-8">Introduce tu PIN</p>

      {/* Puntos del PIN */}
      <div className={`flex gap-4 mb-6 ${shake ? 'shake' : ''}`}>
        {Array.from({ length: PIN_LENGTH }).map((_, i) => (
          <PinDot key={i} filled={i < pin.length} />
        ))}
      </div>

      {/* Botón biométrico */}
      {showBiometric && (
        <button
          onClick={handleBiometricLogin}
          disabled={blocked || biometricLoading}
          className="flex items-center gap-2 px-5 py-2.5 mb-6 rounded-full
                     bg-claude-accent/15 border border-claude-accent/30
                     text-claude-accent text-sm font-medium
                     hover:bg-claude-accent/25 active:bg-claude-accent/30
                     transition-colors disabled:opacity-50"
        >
          <Fingerprint className={`w-5 h-5 ${biometricLoading ? 'animate-pulse' : ''}`} />
          {biometricLoading ? 'Verificando...' : 'Acceder con huella'}
        </button>
      )}

      {/* Mensaje de error */}
      {(error || biometricError) && (
        <p className="text-claude-error text-sm mb-4 animate-pulse">
          {error || biometricError}
        </p>
      )}

      {/* Mensaje de bloqueo */}
      {blocked && (
        <div className="bg-claude-error/20 border border-claude-error/50 rounded-lg px-4 py-3 mb-6">
          <p className="text-claude-error text-sm text-center">
            Demasiados intentos. Bloqueado por {blocked} minutos.
          </p>
        </div>
      )}

      {/* Teclado numérico */}
      <div className="grid grid-cols-3 gap-4">
        {KEYPAD_NUMBERS.flat().map((num, i) => (
          <KeypadButton
            key={i}
            value={num}
            onClick={num === 'delete' ? handleDelete : handleNumber}
            disabled={blocked || (num === 'delete' && pin.length === 0)}
          />
        ))}
      </div>
    </div>
  )
})
