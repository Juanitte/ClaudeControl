import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import fs from 'fs'
import path from 'path'

// Leer configuración del server/.env
function readServerEnv() {
  try {
    const envPath = path.resolve(__dirname, '../server/.env')
    const content = fs.readFileSync(envPath, 'utf-8')
    const ip = content.match(/^IP=(.+)/m)?.[1]?.trim() || 'localhost'
    const port = content.match(/^PORT=(\d+)/m)?.[1] || '3500'
    return { ip, port }
  } catch {
    return { ip: 'localhost', port: '3500' }
  }
}

const { ip: SERVER_IP, port: SERVER_PORT } = readServerEnv()

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        skipWaiting: true,
        clientsClaim: true
      },
      includeAssets: ['favicon.ico'],
      manifest: {
        name: 'ClaudeControl',
        short_name: 'ClaudeCtrl',
        description: 'Control remoto para Claude Code',
        theme_color: '#1a1a1a',
        background_color: '#1a1a1a',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png'
          }
        ]
      }
    })
  ],
  define: {
    __SERVER_URL__: JSON.stringify(`https://${SERVER_IP}:${SERVER_PORT}`)
  },
  server: {
    port: 5174,
    proxy: {
      '/socket.io': {
        target: `https://localhost:${SERVER_PORT}`,
        ws: true,
        secure: false
      }
    }
  }
})
