/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,jsx}"
  ],
  theme: {
    extend: {
      colors: {
        claude: {
          bg: '#1a1a1a',
          'bg-secondary': '#2a2a2a',
          'bg-tertiary': '#343434',
          'msg-user': '#3b3b3b',
          'msg-assistant': '#D97757',
          accent: '#D97757',
          'accent-hover': '#e68768ff',
          success: '#4ade80',
          error: '#f87171',
          warning: '#fbbf24',
          border: '#3b3b3b',
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      borderRadius: {
        'msg': '20px',
      },
      animation: {
        'bounce-slow': 'bounce 1.4s infinite',
      }
    },
  },
  plugins: [],
}
