import { memo, useState, useEffect, useCallback } from 'react'
import Rocket from 'lucide-react/dist/esm/icons/rocket'
import Server from 'lucide-react/dist/esm/icons/server'
import X from 'lucide-react/dist/esm/icons/x'
import Loader from 'lucide-react/dist/esm/icons/loader'
import AlertTriangle from 'lucide-react/dist/esm/icons/alert-triangle'
import RefreshCw from 'lucide-react/dist/esm/icons/refresh-cw'

export const DeployModal = memo(function DeployModal({
  onClose,
  onDeploy,
  onFetchServices,
  services,
  servicesLoading,
  servicesError,
  isDeploying
}) {
  const [selectedEnv, setSelectedEnv] = useState('dev')
  const [selectedServices, setSelectedServices] = useState(new Set())
  const [showProdConfirm, setShowProdConfirm] = useState(false)

  // Fetch services al abrir y al cambiar entorno
  useEffect(() => {
    onFetchServices(selectedEnv)
    setSelectedServices(new Set())
    setShowProdConfirm(false)
  }, [selectedEnv, onFetchServices])

  // Pre-seleccionar todos los servicios cuando llegan
  useEffect(() => {
    if (services && services.length > 0) {
      setSelectedServices(new Set(services))
    }
  }, [services])

  const toggleService = useCallback((service) => {
    setSelectedServices(prev => {
      const next = new Set(prev)
      if (next.has(service)) {
        next.delete(service)
      } else {
        next.add(service)
      }
      return next
    })
  }, [])

  const selectAll = useCallback(() => {
    if (services) setSelectedServices(new Set(services))
  }, [services])

  const deselectAll = useCallback(() => {
    setSelectedServices(new Set())
  }, [])

  const handleDeploy = useCallback(() => {
    if (selectedEnv === 'prod' && !showProdConfirm) {
      setShowProdConfirm(true)
      return
    }
    onDeploy(selectedEnv, [...selectedServices])
  }, [selectedEnv, selectedServices, showProdConfirm, onDeploy])

  const allSelected = services && services.length > 0 && selectedServices.size === services.length
  const noneSelected = selectedServices.size === 0
  const envColor = selectedEnv === 'dev' ? 'claude-success' : 'claude-warning'

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-claude-bg-secondary rounded-xl max-w-md w-full max-h-[80vh] flex flex-col">

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-claude-border">
          <div className="flex items-center gap-2">
            <Rocket className="w-5 h-5 text-claude-accent" />
            <span className="text-white font-medium">Deploy</span>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Selector de entorno */}
        <div className="px-4 pt-4 pb-2">
          <div className="flex gap-2">
            <button
              onClick={() => setSelectedEnv('dev')}
              className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-colors border ${
                selectedEnv === 'dev'
                  ? 'bg-claude-success/20 text-claude-success border-claude-success/30'
                  : 'bg-claude-bg-tertiary text-gray-400 border-transparent hover:text-white'
              }`}
            >
              Development
            </button>
            <button
              onClick={() => setSelectedEnv('prod')}
              className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-colors border ${
                selectedEnv === 'prod'
                  ? 'bg-claude-warning/20 text-claude-warning border-claude-warning/30'
                  : 'bg-claude-bg-tertiary text-gray-400 border-transparent hover:text-white'
              }`}
            >
              Production
            </button>
          </div>
        </div>

        {/* Lista de servicios */}
        <div className="flex-1 overflow-y-auto px-4 py-2 min-h-0">

          {/* Loading */}
          {servicesLoading && (
            <div className="flex items-center justify-center py-8 text-gray-400">
              <Loader className="w-5 h-5 animate-spin mr-2" />
              <span className="text-sm">Cargando servicios...</span>
            </div>
          )}

          {/* Error */}
          {servicesError && !servicesLoading && (
            <div className="py-4">
              <div className="bg-claude-error/10 border border-claude-error/30 rounded-lg p-3">
                <p className="text-claude-error text-sm mb-2">{servicesError}</p>
                <button
                  onClick={() => onFetchServices(selectedEnv)}
                  className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-white transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Reintentar
                </button>
              </div>
            </div>
          )}

          {/* Servicios */}
          {services && !servicesLoading && !servicesError && (
            <>
              {/* Select all / Deselect all */}
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-gray-500">
                  {selectedServices.size} de {services.length} servicios
                </span>
                <button
                  onClick={allSelected ? deselectAll : selectAll}
                  className="text-xs text-claude-accent hover:text-claude-accent-hover transition-colors"
                >
                  {allSelected ? 'Deseleccionar todo' : 'Seleccionar todo'}
                </button>
              </div>

              {/* Lista */}
              <div className="space-y-1">
                {services.map(service => (
                  <div
                    key={service}
                    onClick={() => toggleService(service)}
                    className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-claude-bg-tertiary
                             cursor-pointer transition-colors"
                  >
                    <div className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                      selectedServices.has(service)
                        ? `bg-${envColor} border-${envColor}`
                        : 'border-gray-500'
                    }`}>
                      {selectedServices.has(service) && (
                        <svg className="w-3 h-3 text-black" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                      )}
                    </div>
                    <Server className="w-4 h-4 text-gray-400" />
                    <span className="text-white text-sm">{service}</span>
                  </div>
                ))}
              </div>

              {services.length === 0 && (
                <p className="text-gray-500 text-sm text-center py-4">
                  No se encontraron servicios en el docker-compose
                </p>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-claude-border">

          {/* Confirmacion prod */}
          {showProdConfirm && (
            <div className="bg-claude-warning/10 border border-claude-warning/30 rounded-lg p-3 mb-3">
              <div className="flex items-center gap-2 text-claude-warning text-sm mb-2">
                <AlertTriangle className="w-4 h-4" />
                <span>Vas a desplegar a produccion</span>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowProdConfirm(false)}
                  className="flex-1 py-1.5 px-3 text-xs bg-claude-bg-tertiary text-white
                           rounded-lg hover:bg-claude-border transition-colors"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleDeploy}
                  disabled={isDeploying}
                  className="flex-1 py-1.5 px-3 text-xs bg-claude-warning text-black font-medium
                           rounded-lg hover:bg-claude-warning/80 transition-colors
                           disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Confirmar deploy
                </button>
              </div>
            </div>
          )}

          <button
            onClick={handleDeploy}
            disabled={noneSelected || isDeploying || servicesLoading}
            className={`w-full py-2.5 rounded-lg font-medium transition-colors
                       disabled:opacity-50 disabled:cursor-not-allowed ${
              selectedEnv === 'dev'
                ? 'bg-claude-success text-black hover:bg-claude-success/80'
                : 'bg-claude-warning text-black hover:bg-claude-warning/80'
            }`}
          >
            <span className="flex items-center justify-center gap-2">
              <Rocket className="w-4 h-4" />
              Desplegar {selectedEnv === 'dev' ? 'Dev' : 'Prod'}
              {selectedServices.size > 0 && selectedServices.size < (services?.length || 0) && (
                <span className="text-xs opacity-70">({selectedServices.size} servicios)</span>
              )}
            </span>
          </button>
        </div>
      </div>
    </div>
  )
})
