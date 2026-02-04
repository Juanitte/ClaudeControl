# ClaudeControl

> **[Read in English](README.md)**

Control remoto para **Claude Code** desde el móvil. Una PWA que actúa como puente entre tu teléfono y la CLI de Claude Code ejecutándose en tu ordenador de trabajo, permitiéndote enviar prompts, aprobar cambios en el código, adjuntar archivos y gestionar despliegues — todo en tiempo real desde cualquier lugar.

## ¿Qué es ClaudeControl?

ClaudeControl nace de una necesidad concreta: poder interactuar con Claude Code sin estar físicamente delante del ordenador de trabajo. A través de una interfaz web instalable como app nativa, puedes:

- **Chatear con Claude Code** como si estuvieras en la terminal, con streaming de respuestas en tiempo real.
- **Aprobar o rechazar cambios** en el código con un sistema de permisos visual (modos Plan, Ask y Auto).
- **Adjuntar archivos** (texto, imágenes, PDFs) directamente desde el móvil.
- **Gestionar múltiples proyectos** cambiando entre ellos al vuelo.
- **Consultar el historial** de conversaciones, con persistencia en base de datos.
- **Desplegar servicios** vía SSH a servidores de desarrollo y producción.
- **Usar entrada por voz** para dictar prompts.
- **Autenticación biométrica** (huella/Face ID) como alternativa al PIN.

### Stack tecnológico

| Capa | Tecnologías |
|------|-------------|
| **Frontend** | React 18, Vite 5, Tailwind CSS, Socket.IO Client, PWA (Workbox) |
| **Backend** | Node.js, Express, Socket.IO, Claude Agent SDK |
| **Base de datos** | SQLite (better-sqlite3) |
| **Seguridad** | HTTPS (mkcert), WebAuthn, PIN con rate limiting |
| **Despliegue** | SSH2 (conexión remota a servidores) |

### Arquitectura

```
Móvil (PWA)                      Ordenador de trabajo
+-----------------+              +---------------------------+
|                 |   Socket.IO  |  Server (Node.js)         |
|  React App      |◄────────────►|    ├── Express + HTTPS    |
|  (HTTPS + WS)   |     (WSS)    |    ├── Claude Agent SDK   |
|                 |              |    ├── SQLite             |
+-----------------+              |    └── SSH2 (deploy)      |
                                 +---------------------------+
                                           │
                                           ▼
                                    Claude Code CLI
                                    (tu proyecto local)
```

---

## Puesta en marcha

La configuración inicial requiere varios pasos. A continuación se detalla cada uno.

### Prerrequisitos

Antes de empezar, asegúrate de tener:

- **Node.js** (v18 o superior)
- **npm**
- **Claude Code** instalado globalmente (`npm install -g @anthropic-ai/claude-code`)
- **Suscripción activa de Anthropic** (Claude Code requiere una API key o suscripción Max/Pro activa)
- **mkcert** instalado para generar certificados SSL locales

### 1. Conectividad entre dispositivos

El móvil y el ordenador de trabajo **deben estar en la misma red**. Hay dos opciones:

- **Red local (LAN):** Si ambos dispositivos están conectados a la misma red WiFi/Ethernet, no necesitas nada más.
- **Red remota (VPN):** Si quieres acceder desde fuera de tu red local, necesitas una VPN que conecte ambos dispositivos. [Tailscale](https://tailscale.com/) es la opción recomendada por su simplicidad — crea una red mesh privada entre tus dispositivos sin configurar puertos ni routers.

> **Nota:** Si usas Tailscale, el hostname asignado a tu máquina (ej: `mi-pc.tail12345.ts.net`) será el que uses en la configuración del servidor.

### 2. Generar certificados SSL con mkcert

La PWA requiere HTTPS para funcionar (Service Workers, WebAuthn, etc.). Usamos **mkcert** para generar certificados de desarrollo de confianza.

#### Instalar mkcert

```bash
# Windows (con Chocolatey)
choco install mkcert

# macOS (con Homebrew)
brew install mkcert

# Linux
# Consultar: https://github.com/FiloSottile/mkcert#installation
```

#### Generar la CA raíz e instalarla

```bash
mkcert -install
```

Esto crea una autoridad certificadora (CA) local y la instala en el almacén de confianza del sistema. Solo se hace una vez.

#### Generar los certificados del servidor

```bash
cd server
mkdir certs
cd certs
mkcert your-hostname-or-ip localhost 127.0.0.1
```

Esto genera dos archivos: `cert.pem` y `key.pem`. Renómbralos si es necesario para que coincidan con los nombres esperados.

> **Importante:** Sustituye `your-hostname-or-ip` por la IP de tu máquina en la red local o el hostname de Tailscale.

#### Instalar la CA en el móvil

Para que el móvil confíe en los certificados, necesitas instalar la CA raíz de mkcert en el teléfono:

1. Localiza el archivo de la CA: `mkcert -CAROOT` te muestra la ruta.
2. Copia el archivo `rootCA.pem` al móvil (por email, AirDrop, cable, etc.).
3. **En iOS:** Ajustes > General > VPN y gestión de dispositivos > Instalar perfil. Después ve a Ajustes > General > Información > Ajustes de confianza de certificados y activa la CA.
4. **En Android:** Ajustes > Seguridad > Credenciales de confianza > Instalar desde almacenamiento.

### 3. Configurar el servidor

```bash
cd server
npm install
```

Copia el archivo de entorno de ejemplo y edítalo:

```bash
cp .env.example .env
```

Edita `.env` con tus datos:

```env
# Certificados SSL
SSL_CERT=./certs/cert.pem
SSL_KEY=./certs/key.pem

# Red
IP=your-hostname-or-ip    # IP local o hostname de Tailscale
PORT=3500

# Seguridad
AUTH_PIN=1234              # Cambia esto por tu PIN
MAX_LOGIN_ATTEMPTS=5
BLOCK_MINUTES=15

# Proyectos (formato: id|nombre|ruta, separados por coma)
PROJECTS=my-project|My Project|C:\path\to\project

# (Opcional) Servidores de despliegue SSH
DEV_SSH_HOST=192.168.1.100
DEV_SSH_USER=user
DEV_SSH_PASSWORD=password
DEV_DEPLOY_PATH=/path/to/deploy
DEV_DEPLOY_CMD=./deploy.sh
```

### 4. Configurar el cliente

```bash
cd client
npm install
```

La URL del servidor se inyecta automáticamente desde `server/.env` en el build.

### 5. Arrancar la aplicación

#### Modo desarrollo (dos terminales)

```bash
# Terminal 1 - Servidor
cd server
npm run dev

# Terminal 2 - Cliente
cd client
npm run dev
```

#### Modo producción

```bash
# Compilar el cliente
cd client
npm run build

# El servidor sirve los archivos estáticos desde client/dist
cd server
npm start
```

La aplicación estará disponible en `https://your-hostname-or-ip:3500`.

### 6. Instalar la PWA en el móvil

1. Abre `https://your-hostname-or-ip:3500` en el navegador del móvil.
2. Introduce el PIN configurado en `.env`.
3. Instala la PWA:
   - **iOS (Safari):** Pulsa el botón de compartir > "Añadir a pantalla de inicio".
   - **Android (Chrome):** Pulsa el banner de instalación o Menú > "Instalar app".
4. (Opcional) Registra la autenticación biométrica desde la pantalla de login para accesos futuros sin PIN.

La app se comportará como una aplicación nativa con pantalla completa, sin barra del navegador.

---

## Uso

Una vez instalada y configurada:

1. **Selecciona un proyecto** del desplegable superior.
2. **Escribe un prompt** o usa la entrada por voz.
3. **Adjunta archivos** si es necesario (arrastrar o pulsar el clip).
4. **Claude responderá en streaming**, mostrando las herramientas que quiere usar.
5. **Aprueba o rechaza** las operaciones según el modo de permisos activo:
   - **Plan:** Claude propone todos los cambios y tú los apruebas en bloque.
   - **Ask:** Claude pide permiso antes de cada operación.
   - **Auto:** Claude ejecuta sin pedir permiso.

---

## Autores

| | |
|---|---|
| **Nombre** | Juan Francisco Hermo López |
| **GitHub** | [@Juanitte](https://github.com/Juanitte) |
| **LinkedIn** | [Juan Francisco Hermo López](https://www.linkedin.com/in/juan-francisco-hermo-l%C3%B3pez-a88320252/) |

---

## Licencia

Este proyecto está bajo la licencia MIT. Consulta el archivo [LICENSE](LICENSE) para más detalles.
