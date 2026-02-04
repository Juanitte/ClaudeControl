# ClaudeControl

> **[Leer en Español](README.es.md)**

Remote control for **Claude Code** from your phone. A PWA that acts as a bridge between your mobile device and the Claude Code CLI running on your workstation, allowing you to send prompts, approve code changes, attach files, and manage deployments — all in real time from anywhere.

## What is ClaudeControl?

ClaudeControl was born from a specific need: being able to interact with Claude Code without being physically in front of your workstation. Through an installable web interface that behaves like a native app, you can:

- **Chat with Claude Code** as if you were in the terminal, with real-time response streaming.
- **Approve or reject code changes** with a visual permission system (Plan, Ask, and Auto modes).
- **Attach files** (text, images, PDFs) directly from your phone.
- **Manage multiple projects**, switching between them on the fly.
- **Browse conversation history**, with database persistence.
- **Deploy services** via SSH to development and production servers.
- **Use voice input** to dictate prompts.
- **Biometric authentication** (fingerprint/Face ID) as an alternative to PIN.

### Tech Stack

| Layer | Technologies |
|-------|-------------|
| **Frontend** | React 18, Vite 5, Tailwind CSS, Socket.IO Client, PWA (Workbox) |
| **Backend** | Node.js, Express, Socket.IO, Claude Agent SDK |
| **Database** | SQLite (better-sqlite3) |
| **Security** | HTTPS (mkcert), WebAuthn, PIN with rate limiting |
| **Deployment** | SSH2 (remote server connection) |

### Architecture

```
Mobile (PWA)                     Workstation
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
                                    (your local project)
```

---

## Getting Started

The initial setup requires several steps. Each one is detailed below.

### Prerequisites

Before you begin, make sure you have:

- **Node.js** (v18 or higher)
- **npm**
- **Claude Code** installed globally (`npm install -g @anthropic-ai/claude-code`)
- **Active Anthropic subscription** (Claude Code requires an API key or an active Max/Pro subscription)
- **mkcert** installed to generate local SSL certificates

### 1. Device Connectivity

Your phone and workstation **must be on the same network**. There are two options:

- **Local network (LAN):** If both devices are connected to the same WiFi/Ethernet network, you're all set.
- **Remote network (VPN):** If you want to access from outside your local network, you need a VPN connecting both devices. [Tailscale](https://tailscale.com/) is the recommended option for its simplicity — it creates a private mesh network between your devices without configuring ports or routers.

> **Note:** If you use Tailscale, the hostname assigned to your machine (e.g., `my-pc.tail12345.ts.net`) will be the one you use in the server configuration.

### 2. Generate SSL Certificates with mkcert

The PWA requires HTTPS to work (Service Workers, WebAuthn, etc.). We use **mkcert** to generate trusted development certificates.

#### Install mkcert

```bash
# Windows (with Chocolatey)
choco install mkcert

# macOS (with Homebrew)
brew install mkcert

# Linux
# See: https://github.com/FiloSottile/mkcert#installation
```

#### Generate and Install the Root CA

```bash
mkcert -install
```

This creates a local certificate authority (CA) and installs it in the system trust store. This only needs to be done once.

#### Generate the Server Certificates

```bash
cd server
mkdir certs
cd certs
mkcert your-hostname-or-ip localhost 127.0.0.1
```

This generates two files: `cert.pem` and `key.pem`. Rename them if necessary to match the expected filenames.

> **Important:** Replace `your-hostname-or-ip` with your machine's IP on the local network or your Tailscale hostname.

#### Install the CA on Your Phone

For your phone to trust the certificates, you need to install the mkcert root CA on the device:

1. Locate the CA file: `mkcert -CAROOT` shows you the path.
2. Transfer the `rootCA.pem` file to your phone (via email, AirDrop, cable, etc.).
3. **On iOS:** Settings > General > VPN & Device Management > Install profile. Then go to Settings > General > About > Certificate Trust Settings and enable the CA.
4. **On Android:** Settings > Security > Trusted credentials > Install from storage.

### 3. Configure the Server

```bash
cd server
npm install
```

Copy the example environment file and edit it:

```bash
cp .env.example .env
```

Edit `.env` with your settings:

```env
# SSL Certificates
SSL_CERT=./certs/cert.pem
SSL_KEY=./certs/key.pem

# Network
IP=your-hostname-or-ip    # Local IP or Tailscale hostname
PORT=3500

# Security
AUTH_PIN=1234              # Change this to your PIN
MAX_LOGIN_ATTEMPTS=5
BLOCK_MINUTES=15

# Projects (format: id|name|path, comma-separated)
PROJECTS=my-project|My Project|C:\path\to\project

# (Optional) SSH deployment servers
DEV_SSH_HOST=192.168.1.100
DEV_SSH_USER=user
DEV_SSH_PASSWORD=password
DEV_DEPLOY_PATH=/path/to/deploy
DEV_DEPLOY_CMD=./deploy.sh
```

### 4. Configure the Client

```bash
cd client
npm install
```

The server URL is automatically injected from `server/.env` at build time.

### 5. Start the Application

#### Development Mode (two terminals)

```bash
# Terminal 1 - Server
cd server
npm run dev

# Terminal 2 - Client
cd client
npm run dev
```

#### Production Mode

```bash
# Build the client
cd client
npm run build

# The server serves static files from client/dist
cd server
npm start
```

The application will be available at `https://your-hostname-or-ip:3500`.

### 6. Install the PWA on Your Phone

1. Open `https://your-hostname-or-ip:3500` in your phone's browser.
2. Enter the PIN configured in `.env`.
3. Install the PWA:
   - **iOS (Safari):** Tap the share button > "Add to Home Screen".
   - **Android (Chrome):** Tap the install banner or Menu > "Install app".
4. (Optional) Register biometric authentication from the login screen for future PIN-free access.

The app will behave like a native application with full screen display, no browser bar.

---

## Usage

Once installed and configured:

1. **Select a project** from the top dropdown.
2. **Write a prompt** or use voice input.
3. **Attach files** if needed (drag and drop or tap the clip icon).
4. **Claude will respond in streaming**, showing the tools it wants to use.
5. **Approve or reject** operations based on the active permission mode:
   - **Plan:** Claude proposes all changes and you approve them as a batch.
   - **Ask:** Claude asks for permission before each operation.
   - **Auto:** Claude executes without asking.

---

## Authors

| | |
|---|---|
| **Name** | Juan Francisco Hermo López |
| **GitHub** | [@Juanitte](https://github.com/Juanitte) |
| **LinkedIn** | [Juan Francisco Hermo López](https://www.linkedin.com/in/juan-francisco-hermo-l%C3%B3pez-a88320252/) |

---

## License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for details.
