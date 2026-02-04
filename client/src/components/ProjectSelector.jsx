import { useState, useRef, useEffect, useCallback, memo } from 'react'
// Imports directos de lucide-react
import ChevronDown from 'lucide-react/dist/esm/icons/chevron-down'
import Folder from 'lucide-react/dist/esm/icons/folder'
import Check from 'lucide-react/dist/esm/icons/check'

// Item de proyecto memoizado
const ProjectItem = memo(function ProjectItem({ project, isSelected, onSelect }) {
  return (
    <button
      onClick={() => onSelect(project.id)}
      className={`w-full flex items-center gap-3 px-4 py-3 text-left
                 hover:bg-claude-bg-tertiary transition-colors ${
                   isSelected ? 'bg-claude-bg-tertiary' : ''
                 }`}
    >
      <Folder className="w-4 h-4 text-claude-accent flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-white text-sm font-medium truncate">{project.name}</p>
        <p className="text-gray-500 text-xs truncate">{project.path}</p>
      </div>
      {isSelected && (
        <Check className="w-4 h-4 text-claude-accent flex-shrink-0" />
      )}
    </button>
  )
})

export const ProjectSelector = memo(function ProjectSelector({ projects, selectedProject, onSelect }) {
  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef(null)

  // Cerrar al hacer clic fuera
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleToggle = useCallback(() => {
    setIsOpen(prev => !prev)
  }, [])

  const handleSelect = useCallback((projectId) => {
    onSelect(projectId)
    setIsOpen(false)
  }, [onSelect])

  if (!projects || projects.length === 0) {
    return (
      <div className="text-gray-500 text-sm">
        Sin proyectos
      </div>
    )
  }

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={handleToggle}
        className="flex items-center gap-2 bg-claude-bg-secondary hover:bg-claude-bg-tertiary
                   px-3 py-2 rounded-lg transition-colors text-sm"
      >
        <Folder className="w-4 h-4 text-claude-accent" />
        <span className="text-white font-medium max-w-[120px] truncate">
          {selectedProject?.name || 'Seleccionar'}
        </span>
        <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div className="absolute top-full right-0 mt-2 w-56 bg-claude-bg-secondary
                       rounded-lg shadow-lg border border-claude-border overflow-hidden z-50">
          {projects.map((project) => (
            <ProjectItem
              key={project.id}
              project={project}
              isSelected={selectedProject?.id === project.id}
              onSelect={handleSelect}
            />
          ))}
        </div>
      )}
    </div>
  )
})
