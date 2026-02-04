import { useState, lazy, Suspense, memo, useMemo } from 'react'
// Imports directos de lucide-react (evitar barrel imports)
import Copy from 'lucide-react/dist/esm/icons/copy'
import Check from 'lucide-react/dist/esm/icons/check'

// Lazy load del syntax highlighter (librería pesada ~200KB)
const SyntaxHighlighter = lazy(() =>
  import('react-syntax-highlighter/dist/esm/prism-light').then(mod => ({
    default: mod.default
  }))
)

// Importar solo los lenguajes necesarios para reducir bundle
const loadLanguage = async (lang) => {
  const languages = {
    javascript: () => import('react-syntax-highlighter/dist/esm/languages/prism/javascript'),
    typescript: () => import('react-syntax-highlighter/dist/esm/languages/prism/typescript'),
    jsx: () => import('react-syntax-highlighter/dist/esm/languages/prism/jsx'),
    tsx: () => import('react-syntax-highlighter/dist/esm/languages/prism/tsx'),
    python: () => import('react-syntax-highlighter/dist/esm/languages/prism/python'),
    bash: () => import('react-syntax-highlighter/dist/esm/languages/prism/bash'),
    json: () => import('react-syntax-highlighter/dist/esm/languages/prism/json'),
    css: () => import('react-syntax-highlighter/dist/esm/languages/prism/css'),
    csharp: () => import('react-syntax-highlighter/dist/esm/languages/prism/csharp'),
    sql: () => import('react-syntax-highlighter/dist/esm/languages/prism/sql'),
    yaml: () => import('react-syntax-highlighter/dist/esm/languages/prism/yaml'),
  }
  return languages[lang]?.() || null
}

// Tema inline para evitar importar todo el archivo de estilos
const darkTheme = {
  'code[class*="language-"]': { color: '#abb2bf', background: '#1e1e1e' },
  'pre[class*="language-"]': { color: '#abb2bf', background: '#1e1e1e', padding: '1rem', overflow: 'auto' },
  comment: { color: '#5c6370', fontStyle: 'italic' },
  keyword: { color: '#c678dd' },
  string: { color: '#98c379' },
  number: { color: '#d19a66' },
  function: { color: '#61afef' },
  'class-name': { color: '#e5c07b' },
  operator: { color: '#56b6c2' },
  punctuation: { color: '#abb2bf' },
}

// Mapeo de lenguajes - hoisted fuera del componente
const LANG_MAP = {
  'js': 'javascript',
  'ts': 'typescript',
  'jsx': 'jsx',
  'tsx': 'tsx',
  'py': 'python',
  'rb': 'ruby',
  'sh': 'bash',
  'shell': 'bash',
  'yml': 'yaml',
  'cs': 'csharp',
  'c#': 'csharp'
}

// Skeleton para carga
const CodeSkeleton = memo(function CodeSkeleton() {
  return (
    <div className="bg-[#1e1e1e] rounded-b-lg p-4 animate-pulse">
      <div className="h-4 bg-gray-700 rounded w-3/4 mb-2" />
      <div className="h-4 bg-gray-700 rounded w-1/2 mb-2" />
      <div className="h-4 bg-gray-700 rounded w-2/3" />
    </div>
  )
})

export const CodeBlock = memo(function CodeBlock({ code, language = 'javascript' }) {
  const [copied, setCopied] = useState(false)

  const normalizedLang = useMemo(() =>
    LANG_MAP[language?.toLowerCase()] || language || 'text',
    [language]
  )

  const showLineNumbers = useMemo(() =>
    code.split('\n').length > 3,
    [code]
  )

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (err) {
      console.error('Error al copiar:', err)
    }
  }

  return (
    <div className="relative group my-2 code-block border border-white/10 rounded-lg overflow-hidden">
      {/* Header con lenguaje y botón copiar */}
      <div className="flex items-center justify-between bg-[#2d2d2d] px-3 py-1.5 rounded-t-lg">
        <span className="text-xs text-gray-400 font-mono">{normalizedLang}</span>
        <button
          onClick={handleCopy}
          className="text-gray-400 hover:text-white transition-colors p-1"
          title="Copiar código"
        >
          {copied ? (
            <Check className="w-4 h-4 text-claude-success" />
          ) : (
            <Copy className="w-4 h-4" />
          )}
        </button>
      </div>

      {/* Código con lazy loading */}
      <Suspense fallback={<CodeSkeleton />}>
        <SyntaxHighlighter
          language={normalizedLang}
          style={darkTheme}
          customStyle={{
            margin: 0,
            borderTopLeftRadius: 0,
            borderTopRightRadius: 0,
            borderBottomLeftRadius: '8px',
            borderBottomRightRadius: '8px',
            fontSize: '13px',
            lineHeight: '1.5'
          }}
          showLineNumbers={showLineNumbers}
          wrapLines
        >
          {code}
        </SyntaxHighlighter>
      </Suspense>
    </div>
  )
})
