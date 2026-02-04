import { useState, memo, useCallback } from 'react'
// Imports directos de lucide-react
import HelpCircle from 'lucide-react/dist/esm/icons/help-circle'
import CheckCircle from 'lucide-react/dist/esm/icons/check-circle'
import Circle from 'lucide-react/dist/esm/icons/circle'
import X from 'lucide-react/dist/esm/icons/x'
import Send from 'lucide-react/dist/esm/icons/send'
import MessageSquare from 'lucide-react/dist/esm/icons/message-square'
import ClipboardList from 'lucide-react/dist/esm/icons/clipboard-list'
import Terminal from 'lucide-react/dist/esm/icons/terminal'
import Zap from 'lucide-react/dist/esm/icons/zap'
import ShieldCheck from 'lucide-react/dist/esm/icons/shield-check'

// ---- QuestionUI: para AskUserQuestion ----
const QuestionUI = memo(function QuestionUI({ input, onAnswer }) {
  const questions = input?.questions || []
  // Estado: { [questionIndex]: string } - valor seleccionado por pregunta
  const [answers, setAnswers] = useState({})
  // Estado: { [questionIndex]: boolean } - si "Otro" esta activo
  const [showCustom, setShowCustom] = useState({})
  // Estado: { [questionIndex]: string } - texto custom por pregunta
  const [customTexts, setCustomTexts] = useState({})

  const handleSelect = useCallback((qIndex, label, multiSelect) => {
    setAnswers(prev => {
      if (multiSelect) {
        // Toggle: añadir/quitar de la lista separada por comas
        const current = prev[qIndex] ? prev[qIndex].split(', ') : []
        const idx = current.indexOf(label)
        if (idx >= 0) {
          current.splice(idx, 1)
        } else {
          current.push(label)
        }
        return { ...prev, [qIndex]: current.join(', ') }
      }
      // Single select: desactivar "Otro" si estaba activo
      setShowCustom(p => ({ ...p, [qIndex]: false }))
      return { ...prev, [qIndex]: label }
    })
  }, [])

  const handleCustomToggle = useCallback((qIndex) => {
    setShowCustom(prev => {
      const isActive = !prev[qIndex]
      if (isActive) {
        // Limpiar seleccion previa (single select)
        setAnswers(p => ({ ...p, [qIndex]: '' }))
      }
      return { ...prev, [qIndex]: isActive }
    })
  }, [])

  const handleCustomText = useCallback((qIndex, text) => {
    setCustomTexts(prev => ({ ...prev, [qIndex]: text }))
    setAnswers(prev => ({ ...prev, [qIndex]: text }))
  }, [])

  const handleSubmit = useCallback(() => {
    // Construir Record<string, string> con indices como keys
    const result = {}
    questions.forEach((_, i) => {
      result[String(i)] = answers[i] || ''
    })
    onAnswer(result)
  }, [questions, answers, onAnswer])

  // Verificar si todas las preguntas tienen respuesta
  const allAnswered = questions.every((_, i) => answers[i]?.trim())

  return (
    <div className="bg-claude-bg-secondary border border-claude-border rounded-xl p-4 mx-4 mb-4">
      {/* Header */}
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-full bg-purple-500/20 flex items-center justify-center text-purple-400">
          <HelpCircle className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-white font-medium text-sm">Claude necesita tu respuesta</p>
          <p className="text-gray-400 text-xs">
            {questions.length === 1 ? '1 pregunta' : `${questions.length} preguntas`}
          </p>
        </div>
      </div>

      {/* Preguntas */}
      <div className="space-y-4">
        {questions.map((q, qIndex) => {
          const isMulti = q.multiSelect
          const selectedValues = answers[qIndex] ? answers[qIndex].split(', ') : []

          return (
            <div key={qIndex}>
              {/* Header chip + pregunta */}
              {q.header && (
                <span className="inline-block text-[10px] font-semibold uppercase tracking-wider
                               text-purple-400 bg-purple-500/20 px-2 py-0.5 rounded-full mb-1.5">
                  {q.header}
                </span>
              )}
              <p className="text-white text-sm mb-2">{q.question}</p>

              {/* Opciones */}
              <div className="space-y-1.5">
                {q.options?.map((opt, oIndex) => {
                  const isSelected = isMulti
                    ? selectedValues.includes(opt.label)
                    : answers[qIndex] === opt.label

                  return (
                    <button
                      key={oIndex}
                      onClick={() => handleSelect(qIndex, opt.label, isMulti)}
                      className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors
                        ${isSelected
                          ? 'border-purple-500/60 bg-purple-500/15 text-white'
                          : 'border-claude-border bg-claude-bg hover:border-gray-500 text-gray-300'
                        }`}
                    >
                      <div className="flex items-start gap-2.5">
                        {/* Indicador select/multi */}
                        <div className="mt-0.5 flex-shrink-0">
                          {isSelected
                            ? <CheckCircle className="w-4 h-4 text-purple-400" />
                            : <Circle className="w-4 h-4 text-gray-500" />
                          }
                        </div>
                        <div className="flex-1 min-w-0">
                          <span className="text-sm font-medium">{opt.label}</span>
                          {opt.description && (
                            <p className="text-xs text-gray-400 mt-0.5">{opt.description}</p>
                          )}
                        </div>
                      </div>
                    </button>
                  )
                })}

                {/* Opcion "Otro..." */}
                {showCustom[qIndex] ? (
                  <div className="mt-1.5">
                    <input
                      type="text"
                      value={customTexts[qIndex] || ''}
                      onChange={(e) => handleCustomText(qIndex, e.target.value)}
                      placeholder="Escribe tu respuesta..."
                      className="w-full bg-claude-bg text-white rounded-lg px-3 py-2.5 text-sm
                               border border-purple-500/40 outline-none
                               focus:ring-2 focus:ring-purple-500/30
                               placeholder:text-gray-500"
                      autoFocus
                    />
                    <button
                      onClick={() => handleCustomToggle(qIndex)}
                      className="text-gray-500 text-xs mt-1.5 hover:text-gray-300"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => handleCustomToggle(qIndex)}
                    className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors
                      border-dashed border-claude-border hover:border-gray-500 text-gray-400
                      hover:text-gray-300`}
                  >
                    <div className="flex items-center gap-2.5">
                      <MessageSquare className="w-4 h-4 flex-shrink-0" />
                      <span className="text-sm">Otro...</span>
                    </div>
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Boton enviar */}
      <button
        onClick={handleSubmit}
        disabled={!allAnswered}
        className="w-full mt-4 flex items-center justify-center gap-2 py-2.5 px-4
                 bg-purple-500/20 border border-purple-500/50 text-purple-300
                 rounded-lg font-medium text-sm
                 hover:bg-purple-500/30 transition-colors
                 disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <Send className="w-4 h-4" />
        Enviar respuesta
      </button>
    </div>
  )
})

// ---- PlanApprovalUI: para ExitPlanMode ----
const PlanApprovalUI = memo(function PlanApprovalUI({ input, onAccept, onReject, onMessage }) {
  const [showInput, setShowInput] = useState(false)
  const [customMessage, setCustomMessage] = useState('')
  const allowedPrompts = input?.allowedPrompts || []

  const handleSendCustom = useCallback(() => {
    if (customMessage.trim()) {
      onMessage(customMessage)
      setCustomMessage('')
      setShowInput(false)
    }
  }, [customMessage, onMessage])

  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSendCustom()
    }
  }, [handleSendCustom])

  return (
    <div className="bg-claude-bg-secondary border border-claude-border rounded-xl p-4 mx-4 mb-4">
      {/* Header */}
      <div className="flex items-center gap-3 mb-3">
        <div className="w-10 h-10 rounded-full bg-blue-500/20 flex items-center justify-center text-blue-400">
          <ClipboardList className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-white font-medium text-sm">Plan listo para ejecutar</p>
          <p className="text-gray-400 text-xs">Claude ha terminado de planificar</p>
        </div>
      </div>

      {/* Lista de acciones permitidas */}
      {allowedPrompts.length > 0 && (
        <div className="mb-3 rounded-lg border border-claude-border overflow-hidden">
          <div className="px-2.5 py-1.5 bg-blue-500/10 text-blue-400 text-[10px] font-semibold uppercase tracking-wider">
            Acciones del plan
          </div>
          <div className="divide-y divide-claude-border">
            {allowedPrompts.map((p, i) => (
              <div key={i} className="flex items-start gap-2 px-3 py-2 text-sm">
                <Terminal className="w-3.5 h-3.5 text-gray-500 mt-0.5 flex-shrink-0" />
                <span className="text-gray-300 text-xs">{p.prompt || p}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Input personalizado */}
      {showInput ? (
        <div className="mb-3">
          <div className="flex gap-2">
            <input
              type="text"
              value={customMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Escribe feedback para el plan..."
              className="flex-1 bg-claude-bg text-white rounded-lg px-3 py-2 text-sm
                       outline-none focus:ring-2 focus:ring-blue-500/50
                       placeholder:text-gray-500"
              autoFocus
            />
            <button
              onClick={handleSendCustom}
              disabled={!customMessage.trim()}
              className="px-3 py-2 bg-blue-500 text-white rounded-lg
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
        /* Botones de accion: 2 formas de aprobar + rechazar + feedback */
        <div className="space-y-2 mt-3">
          <div className="flex gap-2">
            <button
              onClick={() => onAccept({ mode: 'auto' })}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 px-3
                       bg-claude-success/20 border border-claude-success/50 text-claude-success
                       rounded-lg font-medium text-sm
                       hover:bg-claude-success/30 transition-colors"
            >
              <Zap className="w-4 h-4" />
              Auto-editar
            </button>

            <button
              onClick={() => onAccept({ mode: 'ask' })}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 px-3
                       bg-blue-500/20 border border-blue-500/50 text-blue-400
                       rounded-lg font-medium text-sm
                       hover:bg-blue-500/30 transition-colors"
            >
              <ShieldCheck className="w-4 h-4" />
              Pedir permiso
            </button>
          </div>

          <div className="flex gap-2">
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
              title="Dar feedback"
            >
              <MessageSquare className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
})

// ---- Componente principal ----
export const InputRequest = memo(function InputRequest({
  type,
  input,
  onAnswer,
  onAccept,
  onReject,
  onMessage
}) {
  if (type === 'question') {
    return <QuestionUI input={input} onAnswer={onAnswer} />
  }

  if (type === 'plan_approval') {
    return (
      <PlanApprovalUI
        input={input}
        onAccept={onAccept}
        onReject={onReject}
        onMessage={onMessage}
      />
    )
  }

  return null
})
