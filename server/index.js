/**
 * ClaudeControl Server
 * Puente entre móvil (PWA) y Claude Code CLI
 */

require('dotenv').config();
const express = require('express');
const https = require('https');
const fs = require('fs');
const { Server } = require('socket.io');
// SDK de Claude Agent se importa dinámicamente (es ESM)
const { Client } = require('ssh2');
const { exec } = require('child_process');
const path = require('path');
const conversationDB = require('./db');

// ============================================
// CONFIGURACIÓN
// ============================================

const PORT = process.env.PORT || 3500;
const IP = process.env.IP || '0.0.0.0';
const AUTH_PIN = process.env.AUTH_PIN || '1234';
const MAX_LOGIN_ATTEMPTS = parseInt(process.env.MAX_LOGIN_ATTEMPTS) || 5;
const BLOCK_MINUTES = parseInt(process.env.BLOCK_MINUTES) || 15;
const MAX_CONTEXT_TOKENS = 200000; // Ventana de contexto de Claude
const MESSAGES_PAGE_SIZE = 20; // Mensajes por pagina en historial
const MAX_HISTORY_CONTENT_LEN = 8000; // Max chars por mensaje en historial
const MAX_HISTORY_TOOL_INPUT_LEN = 3000; // Max chars por campo de tool_input en historial

// Truncar mensajes pesados para historial (evita payloads enormes que desconectan moviles)
function parseMessageForHistory(m) {
  let content = m.content;
  if (content && content.length > MAX_HISTORY_CONTENT_LEN) {
    content = content.substring(0, MAX_HISTORY_CONTENT_LEN) + '\n\n... (truncado)';
  }
  let toolInput = null;
  if (m.tool_input) {
    try {
      const parsed = JSON.parse(m.tool_input);
      for (const key of Object.keys(parsed)) {
        if (typeof parsed[key] === 'string' && parsed[key].length > MAX_HISTORY_TOOL_INPUT_LEN) {
          parsed[key] = parsed[key].substring(0, MAX_HISTORY_TOOL_INPUT_LEN) + '\n... (truncado)';
        }
      }
      toolInput = parsed;
    } catch {
      toolInput = null;
    }
  }
  return { ...m, content, tool_input: toolInput };
}

// Parsear proyectos desde .env
function parseProjects() {
  const projectsStr = process.env.PROJECTS || '';
  if (!projectsStr) return [];

  return projectsStr.split(',').map(p => {
    const [id, name, projectPath] = p.trim().split('|');
    return { id, name, path: projectPath };
  }).filter(p => p.id && p.name && p.path);
}

const PROJECTS = parseProjects();

// Configuración SSH + Deploy
const DEPLOY_CONFIG = {
  dev: {
    host: process.env.DEV_SSH_HOST,
    username: process.env.DEV_SSH_USER,
    password: process.env.DEV_SSH_PASSWORD,
    deployPath: process.env.DEV_DEPLOY_PATH,
    deployCmd: process.env.DEV_DEPLOY_CMD
  },
  prod: {
    host: process.env.PROD_SSH_HOST,
    username: process.env.PROD_SSH_USER,
    password: process.env.PROD_SSH_PASSWORD,
    deployPath: process.env.PROD_DEPLOY_PATH,
    deployCmd: process.env.PROD_DEPLOY_CMD
  }
};

// ============================================
// EXPRESS + SOCKET.IO (HTTPS)
// ============================================

const SSL_CERT_PATH = process.env.SSL_CERT ? path.resolve(__dirname, process.env.SSL_CERT) : null;
const SSL_KEY_PATH = process.env.SSL_KEY ? path.resolve(__dirname, process.env.SSL_KEY) : null;

if (!SSL_CERT_PATH || !SSL_KEY_PATH || !fs.existsSync(SSL_CERT_PATH) || !fs.existsSync(SSL_KEY_PATH)) {
  console.error('');
  console.error('ERROR: Certificados SSL no encontrados.');
  console.error('Configura SSL_CERT y SSL_KEY en server/.env apuntando a los ficheros .pem');
  console.error('Genera certs con: mkcert <tu-ip> localhost 127.0.0.1');
  console.error('');
  process.exit(1);
}

const app = express();
const httpServer = https.createServer({
  key: fs.readFileSync(SSL_KEY_PATH),
  cert: fs.readFileSync(SSL_CERT_PATH)
}, app);
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  },
  maxHttpBufferSize: 50 * 1024 * 1024, // 50MB para adjuntos
  pingTimeout: 60000,
  pingInterval: 25000
});

// Servir frontend en producción
app.use(express.static(path.join(__dirname, '../client/dist')));

app.get('/health', (req, res) => {
  res.json({ status: 'ok', projects: PROJECTS.length });
});

// ============================================
// ESTADO DEL SERVIDOR
// ============================================

// Intentos de login por IP
const loginAttempts = new Map(); // IP -> { count, blockedUntil }

// Sesiones autenticadas
const authenticatedSockets = new Set();

// Sesiones de Claude por socket (para resumir conversaciones)
const claudeSessions = new Map(); // socketId -> { sessionId, projectPath, conversationId }

// Proyecto seleccionado por socket
const selectedProjects = new Map(); // socketId -> project

// Modo de permiso por socket (plan, ask, auto)
const permissionModes = new Map(); // socketId -> mode

// WebAuthn: challenges pendientes con TTL
const pendingChallenges = new Map(); // socketId -> { challenge, expiresAt }
const CHALLENGE_TTL = 60000; // 60 segundos

// Limpieza periódica de challenges expirados
setInterval(() => {
  const now = Date.now();
  for (const [key, val] of pendingChallenges) {
    if (now > val.expiresAt) pendingChallenges.delete(key);
  }
}, 30000);

// ============================================
// FUNCIONES DE AUTENTICACIÓN
// ============================================

function getClientIP(socket) {
  return socket.handshake.headers['x-forwarded-for'] ||
         socket.handshake.address ||
         'unknown';
}

function isBlocked(ip) {
  const attempt = loginAttempts.get(ip);
  if (!attempt || !attempt.blockedUntil) return false;

  if (Date.now() > attempt.blockedUntil) {
    // Bloqueo expirado, resetear
    loginAttempts.delete(ip);
    return false;
  }

  return true;
}

function getRemainingBlockTime(ip) {
  const attempt = loginAttempts.get(ip);
  if (!attempt || !attempt.blockedUntil) return 0;
  return Math.ceil((attempt.blockedUntil - Date.now()) / 60000);
}

function recordFailedAttempt(ip) {
  const attempt = loginAttempts.get(ip) || { count: 0, blockedUntil: null };
  attempt.count++;

  if (attempt.count >= MAX_LOGIN_ATTEMPTS) {
    attempt.blockedUntil = Date.now() + (BLOCK_MINUTES * 60 * 1000);
    attempt.count = 0;
  }

  loginAttempts.set(ip, attempt);
  return MAX_LOGIN_ATTEMPTS - attempt.count;
}

function resetAttempts(ip) {
  loginAttempts.delete(ip);
}

// ============================================
// CLAUDE CODE SDK BRIDGE
// ============================================

// Queries activas por socket (para cancelar)
const activeQueries = new Map(); // socketId -> { abortController, query }

// Permisos pendientes por socket
const pendingPermissions = new Map(); // socketId -> { resolve, toolName, input }

// Importar el SDK dinámicamente (es ESM)
let claudeSDK = null;
async function getClaudeSDK() {
  if (!claudeSDK) {
    claudeSDK = await import('@anthropic-ai/claude-agent-sdk');
  }
  return claudeSDK;
}

// WebAuthn SDK (ESM, import dinámico)
let webAuthnSDK = null;
async function getWebAuthnSDK() {
  if (!webAuthnSDK) {
    webAuthnSDK = await import('@simplewebauthn/server');
  }
  return webAuthnSDK;
}

// WebAuthn config
const WEBAUTHN_RP_NAME = 'ClaudeControl';
const WEBAUTHN_RP_ID = IP;
const WEBAUTHN_ORIGIN = `https://${WEBAUTHN_RP_ID}:${PORT}`;

// Extensiones de texto que se envían como contenido decodificado
const TEXT_EXTENSIONS = new Set([
  '.txt', '.js', '.jsx', '.ts', '.tsx', '.py', '.rb', '.go', '.rs',
  '.java', '.c', '.cpp', '.h', '.css', '.html', '.xml', '.json',
  '.yaml', '.yml', '.md', '.sh', '.sql', '.env', '.toml', '.cfg',
  '.ini', '.log', '.csv', '.vue', '.svelte', '.php'
]);

// Convertir archivo adjunto a content block del SDK de Claude
function fileToContentBlock(file) {
  // file: { name, type, size, data (base64), isText }
  const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

  // Archivos de texto: decodificar y enviar como TextBlock
  if (file.isText) {
    const text = Buffer.from(file.data, 'base64').toString('utf-8');
    return { type: 'text', text: `--- File: ${file.name} ---\n${text}\n--- End: ${file.name} ---` };
  }

  // Imágenes: ImageBlockParam
  if (IMAGE_TYPES.includes(file.type)) {
    return {
      type: 'image',
      source: { type: 'base64', media_type: file.type, data: file.data }
    };
  }

  // PDFs: DocumentBlockParam
  if (file.type === 'application/pdf') {
    return {
      type: 'document',
      source: { type: 'base64', media_type: 'application/pdf', data: file.data }
    };
  }

  // Fallback: intentar decodificar como texto
  try {
    const text = Buffer.from(file.data, 'base64').toString('utf-8');
    return { type: 'text', text: `--- File: ${file.name} ---\n${text}\n--- End: ${file.name} ---` };
  } catch {
    return { type: 'text', text: `[Archivo no soportado: ${file.name} (${file.type})]` };
  }
}

// Enviar mensaje usando el SDK de Claude Agent
async function sendMessageToClaude(socket, message, projectPath, files = []) {
  const fs = require('fs');
  if (!fs.existsSync(projectPath)) {
    socket.emit('chat:error', { message: `El directorio no existe: ${projectPath}` });
    return;
  }

  // Cancelar query anterior si existe
  const existingQuery = activeQueries.get(socket.id);
  if (existingQuery && existingQuery.abortController) {
    existingQuery.abortController.abort();
  }

  const userMode = permissionModes.get(socket.id) || 'ask';

  // Mapear modo a permissionMode del SDK
  let sdkPermissionMode;
  switch (userMode) {
    case 'plan':
      sdkPermissionMode = 'plan';
      break;
    case 'auto':
      sdkPermissionMode = 'acceptEdits';
      break;
    case 'ask':
    default:
      sdkPermissionMode = 'default'; // Usará canUseTool callback
      break;
  }

  console.log(`[Claude SDK] Iniciando query en ${projectPath} (modo: ${userMode} -> ${sdkPermissionMode})`);

  let accumulatedAssistantText = '';
  let lastInputTokens = null;
  let modelContextWindow = null;

  try {
    const sdk = await getClaudeSDK();
    const abortController = new AbortController();

    // Obtener sesión existente para resumir
    const session = claudeSessions.get(socket.id);
    const resumeSessionId = (session && session.projectPath === projectPath) ? session.sessionId : undefined;

    if (resumeSessionId) {
      console.log(`[Claude SDK] Resumiendo sesión ${resumeSessionId}`);
    }

    // Callback para manejar permisos de herramientas
    // Se proporciona SIEMPRE para interceptar AskUserQuestion y ExitPlanMode
    const canUseTool = async (toolName, input, options = {}) => {
      // --- EnterPlanMode: auto-aprobar y notificar al cliente ---
      // El SDK normalmente auto-aprueba esto internamente (bypasses canUseTool),
      // pero lo interceptamos defensivamente por si futuras versiones lo enrutan aquí
      if (toolName === 'EnterPlanMode') {
        console.log('[Claude SDK] EnterPlanMode interceptado - notificando al cliente');
        socket.emit('mode:update', { mode: 'plan' });
        return { behavior: 'allow', updatedInput: input };
      }

      // --- AskUserQuestion: siempre emitir al cliente, independiente del modo ---
      if (toolName === 'AskUserQuestion') {
        console.log(`[Claude SDK] AskUserQuestion con ${input.questions?.length || 0} preguntas`);
        socket.emit('permission:request', {
          type: 'question',
          tool: toolName,
          input
        });
        return new Promise((resolve) => {
          pendingPermissions.set(socket.id, {
            resolve: (response) => {
              pendingPermissions.delete(socket.id);
              resolve(response);
            },
            toolName, input
          });
        });
      }

      // --- ExitPlanMode: siempre emitir al cliente para aprobación ---
      if (toolName === 'ExitPlanMode') {
        console.log(`[Claude SDK] ExitPlanMode - pidiendo aprobación del plan`);
        socket.emit('permission:request', {
          type: 'plan_approval',
          tool: toolName,
          input
        });
        return new Promise((resolve) => {
          pendingPermissions.set(socket.id, {
            resolve: (response) => {
              pendingPermissions.delete(socket.id);
              resolve(response);
            },
            toolName, input
          });
        });
      }

      // --- Tools normales: lógica según modo ---
      // Leer modo DINÁMICAMENTE del mapa (no del const capturado al inicio)
      // para que cambios post-ExitPlanMode surtan efecto inmediato
      const currentMode = permissionModes.get(socket.id) || 'ask';
      if (currentMode === 'auto') {
        console.log(`[Claude SDK] Auto-permitiendo ${toolName}`);
        return { behavior: 'allow', updatedInput: input };
      }

      if (currentMode === 'plan') {
        return { behavior: 'deny', message: 'Modo planificación activo' };
      }

      // Modo ask: preguntar al usuario (sin timeout)
      console.log(`[Claude SDK] Solicitando permiso para ${toolName}`);
      socket.emit('permission:request', {
        type: 'tool',
        tool: toolName,
        input,
        reason: options.decisionReason || null
      });
      return new Promise((resolve) => {
        pendingPermissions.set(socket.id, {
          resolve: (response) => {
            pendingPermissions.delete(socket.id);
            resolve(response);
          },
          toolName, input
        });
      });
    };

    const options = {
      permissionMode: sdkPermissionMode,
      cwd: projectPath,
      abortSignal: abortController.signal,
      ...(resumeSessionId && { resume: resumeSessionId }),
      canUseTool
    };

    activeQueries.set(socket.id, { abortController });

    // Construir prompt: string simple si no hay archivos, AsyncIterable si hay
    let prompt;
    if (files.length > 0) {
      const contentBlocks = [];
      if (message.trim()) {
        contentBlocks.push({ type: 'text', text: message });
      }
      for (const file of files) {
        contentBlocks.push(fileToContentBlock(file));
      }
      const sessionForFiles = claudeSessions.get(socket.id);
      prompt = (async function* () {
        yield {
          type: 'user',
          message: { role: 'user', content: contentBlocks },
          parent_tool_use_id: null,
          session_id: sessionForFiles?.sessionId || ''
        };
      })();
    } else {
      prompt = message;
    }

    // Ejecutar query con streaming
    const queryStream = sdk.query({
      prompt,
      options
    });

    let capturedSessionId = resumeSessionId;

    for await (const event of queryStream) {
      // Verificar si se canceló - el AbortController no detiene el loop automáticamente
      if (abortController.signal.aborted) {
        console.log('[Claude SDK] Query abortada, saliendo del loop');
        break;
      }

      // Capturar session_id si es nuevo
      if (event.session_id && !capturedSessionId) {
        capturedSessionId = event.session_id;
        const existingSession = claudeSessions.get(socket.id);
        claudeSessions.set(socket.id, {
          sessionId: capturedSessionId,
          projectPath,
          conversationId: existingSession?.conversationId
        });
        // Persistir session_id en DB
        if (existingSession?.conversationId) {
          conversationDB.updateSessionId(existingSession.conversationId, capturedSessionId);
        }
        console.log(`[Claude SDK] Nueva sesión: ${capturedSessionId}`);
      }

      // Capturar tokens del último turno assistant (= tamaño actual del contexto)
      // Con prompt caching: input_tokens solo cuenta tokens NO cacheados,
      // hay que sumar cache_read + cache_creation para el total real
      if (event.type === 'assistant' && event.message?.usage) {
        const u = event.message.usage;
        lastInputTokens = (u.input_tokens || 0)
          + (u.cache_read_input_tokens || 0)
          + (u.cache_creation_input_tokens || 0);
      }

      // Procesar diferentes tipos de eventos
      if (event.type === 'assistant' && event.message?.content) {
        for (const block of event.message.content) {
          if (block.type === 'text' && block.text) {
            socket.emit('chat:chunk', { content: block.text });
            accumulatedAssistantText += block.text;
          } else if (block.type === 'tool_use') {
            // Capturar texto acumulado ANTES de resetear (se envía al cliente con chat:tool)
            const textBeforeTool = accumulatedAssistantText || null;
            const currentSession = claudeSessions.get(socket.id);
            if (currentSession?.conversationId && accumulatedAssistantText) {
              conversationDB.addMessage(currentSession.conversationId, 'assistant', accumulatedAssistantText, null, null);
            }
            accumulatedAssistantText = '';
            // Guardar tool message
            if (currentSession?.conversationId) {
              let toolDesc = `**Herramienta: ${block.name}**\n`;
              if (block.input) {
                if (block.name === 'Edit' || block.name === 'Write') {
                  toolDesc += `Archivo: \`${block.input.file_path || block.input.path || 'desconocido'}\`\n`;
                } else if (block.name === 'Bash') {
                  toolDesc += `Comando: \`${block.input.command || 'desconocido'}\`\n`;
                } else if (block.name === 'Read') {
                  toolDesc += `Archivo: \`${block.input.file_path || 'desconocido'}\`\n`;
                }
              }
              conversationDB.addMessage(currentSession.conversationId, 'tool', toolDesc, block.name, block.input);
            }
            socket.emit('chat:tool', {
              toolId: block.id,
              tool: block.name,
              input: block.input,
              content: textBeforeTool
            });
          }
        }
      } else if (event.type === 'content_block_delta' && event.delta?.text) {
        socket.emit('chat:chunk', { content: event.delta.text });
        accumulatedAssistantText += event.delta.text;
      } else if (event.type === 'tool_progress') {
        socket.emit('chat:tool:progress', {
          toolName: event.tool_name,
          elapsed: event.elapsed_time_seconds
        });
      } else if (event.type === 'result') {
        // Extraer contextWindow real del modelo desde modelUsage
        if (event.modelUsage) {
          const entries = Object.values(event.modelUsage);
          if (entries.length > 0 && entries[0].contextWindow) {
            modelContextWindow = entries[0].contextWindow;
          }
        }
        // Guardar texto acumulado restante
        const currentSession = claudeSessions.get(socket.id);
        if (currentSession?.conversationId && accumulatedAssistantText) {
          conversationDB.addMessage(currentSession.conversationId, 'assistant', accumulatedAssistantText, null, null);
        }
        // Enviar contenido final con chat:done para que el cliente tenga el texto definitivo
        // (evita problemas de chunks perdidos en movil por batching de React 18)
        socket.emit('chat:done', { content: accumulatedAssistantText || null });
        accumulatedAssistantText = '';
      }
    }

    // Guardar texto restante si queda algo (safety net)
    const finalSession = claudeSessions.get(socket.id);
    if (finalSession?.conversationId && accumulatedAssistantText) {
      conversationDB.addMessage(finalSession.conversationId, 'assistant', accumulatedAssistantText, null, null);
      socket.emit('chat:done', { content: accumulatedAssistantText });
      accumulatedAssistantText = '';
    }

  } catch (err) {
    const currentSession = claudeSessions.get(socket.id);
    if (err.name === 'AbortError') {
      console.log(`[Claude SDK] Query cancelada`);
      // Guardar respuesta parcial si hay
      if (currentSession?.conversationId && accumulatedAssistantText) {
        conversationDB.addMessage(currentSession.conversationId, 'assistant', accumulatedAssistantText, null, null);
      }
    } else {
      console.error('[Claude SDK] Error:', err.message);
      // Guardar error en DB
      if (currentSession?.conversationId) {
        if (accumulatedAssistantText) {
          conversationDB.addMessage(currentSession.conversationId, 'assistant', accumulatedAssistantText, null, null);
        }
        conversationDB.addMessage(currentSession.conversationId, 'error', err.message || 'Error', null, null);
      }
      socket.emit('chat:error', { message: err.message || 'Error al ejecutar Claude' });
    }
    socket.emit('chat:done');
  } finally {
    activeQueries.delete(socket.id);

    // Calcular y emitir uso de contexto (en finally para que siempre se ejecute)
    try {
      const usageSession = claudeSessions.get(socket.id);
      if (usageSession?.conversationId) {
        const ctxWindow = modelContextWindow || MAX_CONTEXT_TOKENS;
        const percentage = calculateContextUsage(usageSession.conversationId, lastInputTokens, ctxWindow);
        console.log(`[Context] context:usage: ${percentage}% (tokens: ${lastInputTokens || 'est'}, window: ${ctxWindow})`);
        socket.emit('context:usage', { percentage });
        // Auto-compactar si supera el 95%
        if (percentage >= 95) {
          compactConversation(socket);
        }
      }
    } catch (usageErr) {
      console.error('[Context] Error calculando uso:', usageErr);
    }
  }
}

// Calcular porcentaje de uso de contexto
function calculateContextUsage(conversationId, inputTokens, contextWindow) {
  // Usar tokens reales del SDK si disponibles (input_tokens del último turno = contexto actual)
  if (inputTokens && inputTokens > 0) {
    return Math.min(100, Math.round((inputTokens / contextWindow) * 100));
  }
  // Fallback: estimar desde mensajes en DB
  const messages = conversationDB.getMessages(conversationId);
  const totalChars = messages.reduce((sum, m) => sum + (m.content?.length || 0), 0);
  const messageTokens = Math.round(totalChars / 3.5);
  // Base overhead: system prompt (~8K) + tool definitions (~12K) = ~20K tokens
  const estimatedTokens = 20000 + Math.round(messageTokens * 1.5);
  return Math.min(100, Math.round((estimatedTokens / contextWindow) * 100));
}

// Compactar conversación: resumir y empezar sesión nueva
async function compactConversation(socket) {
  const session = claudeSessions.get(socket.id);
  if (!session?.conversationId) return;

  const project = selectedProjects.get(socket.id);
  if (!project) return;

  // No compactar si hay una query activa (salvo auto-compact que se llama justo después)
  socket.emit('context:compacting');

  try {
    const dbMessages = conversationDB.getMessages(session.conversationId);
    if (dbMessages.length < 3) {
      socket.emit('context:compacted', null);
      return;
    }

    // Construir texto de la conversación
    const conversationText = dbMessages
      .filter(m => m.role !== 'error')
      .map(m => {
        const role = m.role === 'user' ? 'User' : m.role === 'tool' ? 'Tool' : 'Assistant';
        return `${role}: ${m.content}`;
      })
      .join('\n\n')
      .slice(-80000); // Limitar a ~20K tokens

    const sdk = await getClaudeSDK();
    let summary = '';

    const summaryStream = sdk.query({
      prompt: `Provide a concise but complete technical summary of this conversation. Include all key decisions, files modified, code changes, current task state, and pending items. Do NOT use any tools. Respond only with the summary.\n\n${conversationText}`,
      options: {
        maxTurns: 1,
        cwd: project.path,
      }
    });

    for await (const event of summaryStream) {
      if (event.type === 'content_block_delta' && event.delta?.text) {
        summary += event.delta.text;
      } else if (event.type === 'assistant' && event.message?.content) {
        for (const block of event.message.content) {
          if (block.type === 'text' && block.text) summary += block.text;
        }
      }
    }

    if (!summary.trim()) {
      socket.emit('chat:error', { message: 'No se pudo generar el resumen' });
      socket.emit('context:compacted', null);
      return;
    }

    // Crear nueva conversación con el resumen
    const originalConv = conversationDB.getConversation(session.conversationId);
    const title = originalConv?.title || 'Conversación';
    const newConv = conversationDB.createConversation(project.id, title);
    conversationDB.addMessage(newConv.id, 'assistant', `**Contexto resumido:**\n\n${summary}`);

    // Limpiar sesión antigua, empezar de cero
    claudeSessions.set(socket.id, {
      sessionId: undefined,
      projectPath: project.path,
      conversationId: newConv.id
    });

    // Enviar nuevo estado al cliente
    const newMessages = conversationDB.getMessages(newConv.id);
    socket.emit('context:compacted', {
      conversationId: newConv.id,
      messages: newMessages.map(m => ({
        ...m,
        tool_input: m.tool_input ? JSON.parse(m.tool_input) : null
      }))
    });
    socket.emit('context:usage', { percentage: 5 });

    console.log(`[Compact] Conversación compactada: ${session.conversationId} -> ${newConv.id}`);

  } catch (err) {
    console.error('[Compact] Error:', err);
    socket.emit('chat:error', { message: 'Error al compactar: ' + (err.message || 'desconocido') });
    socket.emit('context:compacted', null);
  }
}

function killActiveQuery(socketId) {
  // Cancelar query activa usando AbortController
  const query = activeQueries.get(socketId);
  if (query && query.abortController) {
    query.abortController.abort();
    activeQueries.delete(socketId);
    console.log(`[Claude SDK] Query cancelada para socket ${socketId}`);
  }

  // Limpiar permisos pendientes
  const pending = pendingPermissions.get(socketId);
  if (pending) {
    pending.resolve({ behavior: 'deny', message: 'Cancelado por el usuario' });
    pendingPermissions.delete(socketId);
  }
}


// ============================================
// DOCKER COMPOSE SERVICES (local)
// ============================================

function fetchLocalServices(projectPath) {
  return new Promise((resolve, reject) => {
    const fs = require('fs');

    const composeFile = 'docker-compose.yml';
    const composePath = path.join(projectPath, composeFile);

    // Verificar que el archivo existe antes de ejecutar docker compose
    if (!fs.existsSync(composePath)) {
      return reject(new Error(`No se encontró ${composeFile} en ${projectPath}`));
    }

    const cmd = `docker compose -f "${composePath}" config --services`;
    console.log(`[Deploy] Ejecutando: ${cmd}`);

    exec(cmd, { cwd: projectPath, timeout: 15000 }, (error, stdout, stderr) => {
      if (error) {
        console.error(`[Deploy] Error ejecutando docker compose:`, error.message);
        return reject(new Error(stderr || error.message));
      }
      const services = stdout.trim().split('\n').filter(Boolean);
      console.log(`[Deploy] Servicios encontrados:`, services);
      resolve(services);
    });
  });
}

// ============================================
// SSH DEPLOY EXECUTOR
// ============================================

function executeDeploy(socket, environment, services = []) {
  return new Promise((resolve, reject) => {
    const config = DEPLOY_CONFIG[environment];

    if (!config || !config.host || !config.username || !config.password) {
      socket.emit('deploy:done', {
        success: false,
        error: `Configuración SSH de ${environment} incompleta`
      });
      return reject(new Error('SSH config incomplete'));
    }

    const conn = new Client();

    conn.on('ready', () => {
      console.log(`[SSH] Conectado a ${environment}: ${config.host}`);
      socket.emit('deploy:output', { output: `Conectado a servidor ${environment}\n` });

      // Construir comando: cd <path> && ./deploy.sh service1 service2
      const serviceList = services.length > 0 ? ` ${services.join(' ')}` : '';
      const command = `cd ${config.deployPath} && ${config.deployCmd}${serviceList}`;

      conn.exec(command, (err, stream) => {
        if (err) {
          console.error('[SSH] Exec error:', err);
          socket.emit('deploy:done', { success: false, error: err.message });
          conn.end();
          return reject(err);
        }

        stream.on('data', (data) => {
          socket.emit('deploy:output', { output: data.toString() });
        });

        stream.stderr.on('data', (data) => {
          socket.emit('deploy:output', { output: data.toString() });
        });

        stream.on('close', (code) => {
          const success = code === 0;
          socket.emit('deploy:done', { success });
          conn.end();

          if (success) {
            console.log(`[SSH] Deploy ${environment} completado`);
            resolve();
          } else {
            console.error(`[SSH] Deploy ${environment} falló con código ${code}`);
            reject(new Error(`Exit code: ${code}`));
          }
        });
      });
    });

    conn.on('error', (err) => {
      console.error('[SSH] Connection error:', err.message);
      socket.emit('deploy:done', {
        success: false,
        error: `Error de conexión: ${err.message}`
      });
      reject(err);
    });

    // Conectar
    conn.connect({
      host: config.host,
      port: 22,
      username: config.username,
      password: config.password,
      readyTimeout: 10000
    });
  });
}

// ============================================
// SOCKET.IO HANDLERS
// ============================================

io.on('connection', (socket) => {
  const clientIP = getClientIP(socket);
  console.log(`[Socket] Cliente conectado: ${socket.id} desde ${clientIP}`);

  // Emitir estado inicial
  socket.emit('status', { connected: true });

  // ---- AUTENTICACIÓN ----

  socket.on('auth:login', (data) => {
    try {
      const { pin } = data || {};

      // Verificar bloqueo
      if (isBlocked(clientIP)) {
        const minutes = getRemainingBlockTime(clientIP);
        socket.emit('auth:blocked', { minutes });
        return;
      }

      // Validar PIN
      if (pin === AUTH_PIN) {
        authenticatedSockets.add(socket.id);
        resetAttempts(clientIP);
        socket.emit('auth:success', {});
        console.log(`[Auth] Login exitoso desde ${clientIP}`);
      } else {
        const attemptsLeft = recordFailedAttempt(clientIP);

        if (attemptsLeft <= 0) {
          socket.emit('auth:blocked', { minutes: BLOCK_MINUTES });
        } else {
          socket.emit('auth:error', {
            message: 'PIN incorrecto',
            attemptsLeft
          });
        }
        console.log(`[Auth] Login fallido desde ${clientIP}, intentos restantes: ${attemptsLeft}`);
      }
    } catch (err) {
      console.error('[Auth] Error:', err);
      socket.emit('auth:error', { message: 'Error interno', attemptsLeft: 0 });
    }
  });

  // ---- WEBAUTHN BIOMÉTRICO ----

  socket.on('biometric:check', () => {
    try {
      const credentials = conversationDB.getWebAuthnCredentials();
      socket.emit('biometric:check', { registered: credentials.length > 0 });
    } catch (err) {
      console.error('[WebAuthn] Error check:', err);
      socket.emit('biometric:check', { registered: false });
    }
  });

  socket.on('biometric:register:options', async () => {
    try {
      if (!authenticatedSockets.has(socket.id)) {
        socket.emit('biometric:error', { message: 'No autenticado' });
        return;
      }
      const wa = await getWebAuthnSDK();
      const existingCredentials = conversationDB.getWebAuthnCredentials();
      const options = await wa.generateRegistrationOptions({
        rpName: WEBAUTHN_RP_NAME,
        rpID: WEBAUTHN_RP_ID,
        userName: 'claudecontrol',
        userDisplayName: 'ClaudeControl User',
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred'
        },
        excludeCredentials: existingCredentials.map(c => ({
          id: c.credential_id,
          transports: c.transports ? JSON.parse(c.transports) : undefined
        }))
      });
      pendingChallenges.set(socket.id, {
        challenge: options.challenge,
        expiresAt: Date.now() + CHALLENGE_TTL
      });
      socket.emit('biometric:register:options', options);
    } catch (err) {
      console.error('[WebAuthn] Error register options:', err);
      socket.emit('biometric:error', { message: 'Error generando opciones de registro' });
    }
  });

  socket.on('biometric:register:verify', async (data) => {
    try {
      if (!authenticatedSockets.has(socket.id)) {
        socket.emit('biometric:error', { message: 'No autenticado' });
        return;
      }
      const pending = pendingChallenges.get(socket.id);
      if (!pending || Date.now() > pending.expiresAt) {
        socket.emit('biometric:error', { message: 'Challenge expirado' });
        return;
      }
      pendingChallenges.delete(socket.id);

      const wa = await getWebAuthnSDK();
      const verification = await wa.verifyRegistrationResponse({
        response: data,
        expectedChallenge: pending.challenge,
        expectedOrigin: WEBAUTHN_ORIGIN,
        expectedRPID: WEBAUTHN_RP_ID
      });

      if (verification.verified && verification.registrationInfo) {
        const { credential } = verification.registrationInfo;
        // publicKey es Uint8Array, convertir a base64 para guardar en DB
        const publicKeyBase64 = Buffer.from(credential.publicKey).toString('base64');
        const transports = credential.transports || [];
        conversationDB.addWebAuthnCredential(
          credential.id,
          publicKeyBase64,
          credential.counter,
          transports
        );
        console.log(`[WebAuthn] Credencial registrada: ${credential.id.substring(0, 20)}...`);
        socket.emit('biometric:register:success');
      } else {
        socket.emit('biometric:error', { message: 'Verificación de registro fallida' });
      }
    } catch (err) {
      console.error('[WebAuthn] Error register verify:', err);
      socket.emit('biometric:error', { message: 'Error verificando registro' });
    }
  });

  socket.on('biometric:auth:options', async () => {
    try {
      const credentials = conversationDB.getWebAuthnCredentials();
      if (credentials.length === 0) {
        socket.emit('biometric:error', { message: 'No hay credenciales registradas' });
        return;
      }
      const wa = await getWebAuthnSDK();
      const options = await wa.generateAuthenticationOptions({
        rpID: WEBAUTHN_RP_ID,
        userVerification: 'required',
        allowCredentials: credentials.map(c => ({
          id: c.credential_id,
          transports: c.transports ? JSON.parse(c.transports) : undefined
        }))
      });
      pendingChallenges.set(socket.id, {
        challenge: options.challenge,
        expiresAt: Date.now() + CHALLENGE_TTL
      });
      socket.emit('biometric:auth:options', options);
    } catch (err) {
      console.error('[WebAuthn] Error auth options:', err);
      socket.emit('biometric:error', { message: 'Error generando opciones de autenticación' });
    }
  });

  socket.on('biometric:auth:verify', async (data) => {
    try {
      const pending = pendingChallenges.get(socket.id);
      if (!pending || Date.now() > pending.expiresAt) {
        socket.emit('biometric:error', { message: 'Challenge expirado' });
        return;
      }
      pendingChallenges.delete(socket.id);

      // Buscar credencial por ID
      const credentials = conversationDB.getWebAuthnCredentials();
      const stored = credentials.find(c => c.credential_id === data.id);
      if (!stored) {
        socket.emit('biometric:error', { message: 'Credencial no encontrada' });
        return;
      }

      const wa = await getWebAuthnSDK();
      const verification = await wa.verifyAuthenticationResponse({
        response: data,
        expectedChallenge: pending.challenge,
        expectedOrigin: WEBAUTHN_ORIGIN,
        expectedRPID: WEBAUTHN_RP_ID,
        credential: {
          id: stored.credential_id,
          publicKey: new Uint8Array(Buffer.from(stored.public_key, 'base64')),
          counter: stored.counter,
          transports: stored.transports ? JSON.parse(stored.transports) : undefined
        }
      });

      if (verification.verified) {
        // Actualizar counter en DB
        conversationDB.updateWebAuthnCounter(
          stored.credential_id,
          verification.authenticationInfo.newCounter
        );
        // Autenticar socket
        authenticatedSockets.add(socket.id);
        resetAttempts(clientIP);
        socket.emit('auth:success', {});
        console.log(`[WebAuthn] Login biométrico exitoso desde ${clientIP}`);
      } else {
        socket.emit('biometric:error', { message: 'Verificación biométrica fallida' });
      }
    } catch (err) {
      console.error('[WebAuthn] Error auth verify:', err);
      socket.emit('biometric:error', { message: 'Error verificando autenticación' });
    }
  });

  // ---- PROYECTOS ----

  socket.on('project:list', () => {
    try {
      if (!authenticatedSockets.has(socket.id)) {
        socket.emit('auth:error', { message: 'No autenticado' });
        return;
      }

      socket.emit('project:list', { projects: PROJECTS });
    } catch (err) {
      console.error('[Projects] Error:', err);
    }
  });

  socket.on('project:select', (data) => {
    try {
      if (!authenticatedSockets.has(socket.id)) {
        socket.emit('auth:error', { message: 'No autenticado' });
        return;
      }

      const { projectId } = data || {};
      const project = PROJECTS.find(p => p.id === projectId);

      if (project) {
        selectedProjects.set(socket.id, project);
        socket.emit('project:selected', { project });
        console.log(`[Projects] Socket ${socket.id} seleccionó proyecto: ${project.name}`);
      } else {
        socket.emit('chat:error', { message: 'Proyecto no encontrado' });
      }
    } catch (err) {
      console.error('[Projects] Error:', err);
    }
  });

  // ---- CHAT CON CLAUDE ----

  socket.on('chat:send', async (data) => {
    try {
      if (!authenticatedSockets.has(socket.id)) {
        socket.emit('auth:error', { message: 'No autenticado' });
        return;
      }

      const { message, permissionMode, files } = data || {};

      // Guardar el modo de permiso
      if (permissionMode) {
        permissionModes.set(socket.id, permissionMode);
      }

      if ((!message || !message.trim()) && (!files || files.length === 0)) {
        socket.emit('chat:error', { message: 'Mensaje vacío' });
        return;
      }

      const project = selectedProjects.get(socket.id);

      if (!project) {
        socket.emit('chat:error', { message: 'Selecciona un proyecto primero' });
        return;
      }

      // Gestión de conversación
      let session = claudeSessions.get(socket.id);
      let conversationId = session?.conversationId;

      // Si no hay conversación activa o cambió de proyecto, crear nueva
      if (!conversationId || session?.projectPath !== project.path) {
        const title = (message?.trim() || (files?.length > 0 ? `[${files.map(f => f.name).join(', ')}]` : 'Nueva conversación')).substring(0, 80);
        const conversation = conversationDB.createConversation(project.id, title);
        conversationId = conversation.id;
        claudeSessions.set(socket.id, {
          sessionId: session?.projectPath === project.path ? session?.sessionId : undefined,
          projectPath: project.path,
          conversationId
        });
        socket.emit('conversation:active', { conversationId, title: conversation.title });
      }

      // Guardar mensaje del usuario en DB (solo metadatos de archivos, no contenido)
      const msgText = message?.trim() || '';
      let dbContent = msgText;
      if (files && files.length > 0) {
        const fileNames = files.map(f => f.name).join(', ');
        dbContent = msgText
          ? `${msgText}\n\n[Archivos adjuntos: ${fileNames}]`
          : `[Archivos adjuntos: ${fileNames}]`;
      }
      conversationDB.addMessage(conversationId, 'user', dbContent, null, null);

      const mode = permissionModes.get(socket.id) || 'ask';
      console.log(`[Chat] Mensaje de ${socket.id} (modo: ${mode}): ${(msgText || '[archivos]').substring(0, 50)}...`);

      sendMessageToClaude(socket, msgText, project.path, files || []);

    } catch (err) {
      console.error('[Chat] Error:', err);
      // El error ya se emitió en sendMessageToClaude
    }
  });

  socket.on('chat:cancel', () => {
    try {
      if (!authenticatedSockets.has(socket.id)) return;

      killActiveQuery(socket.id);
      socket.emit('chat:done');
      console.log(`[Chat] Cancelado por ${socket.id}`);
    } catch (err) {
      console.error('[Chat] Cancel error:', err);
    }
  });

  // ---- RESPUESTA A PERMISOS ----
  socket.on('permission:response', (data) => {
    try {
      if (!authenticatedSockets.has(socket.id)) return;

      const pending = pendingPermissions.get(socket.id);
      if (!pending) {
        console.log('[Permission] No hay permiso pendiente');
        return;
      }

      const { action, message } = data || {};

      if (action === 'accept') {
        console.log(`[Permission] Usuario aceptó ${pending.toolName}`);
        pending.resolve({ behavior: 'allow', updatedInput: pending.input });
        // Si era ExitPlanMode, cambiar al modo elegido por el usuario (auto/ask)
        if (pending.toolName === 'ExitPlanMode') {
          const newMode = data.mode || 'ask';
          permissionModes.set(socket.id, newMode);
          socket.emit('mode:update', { mode: newMode });
          console.log(`[Permission] ExitPlanMode aprobado - modo cambiado a: ${newMode}`);
        }
      } else if (action === 'reject') {
        console.log(`[Permission] Usuario rechazó ${pending.toolName}`);
        pending.resolve({ behavior: 'deny', message: 'Usuario rechazó la acción' });
      } else if (action === 'answer' && data.answers) {
        // Respuesta a AskUserQuestion: devolver answers en updatedInput
        console.log(`[Permission] Usuario respondió preguntas para ${pending.toolName}`);
        pending.resolve({
          behavior: 'allow',
          updatedInput: { ...pending.input, answers: data.answers }
        });
      } else if (action === 'message' && message) {
        console.log(`[Permission] Usuario envió mensaje: ${message}`);
        // Denegar con el mensaje como feedback
        pending.resolve({ behavior: 'deny', message: message });
      } else {
        console.log('[Permission] Acción no válida:', action);
        pending.resolve({ behavior: 'deny', message: 'Respuesta inválida' });
      }
    } catch (err) {
      console.error('[Permission] Error:', err);
    }
  });

  // ---- DEPLOYS ----

  socket.on('deploy:services:fetch', async (data) => {
    try {
      if (!authenticatedSockets.has(socket.id)) {
        socket.emit('auth:error', { message: 'No autenticado' });
        return;
      }

      const { environment } = data || {};
      if (!['dev', 'prod'].includes(environment)) {
        socket.emit('deploy:services', { success: false, error: 'Entorno no válido' });
        return;
      }

      // Obtener el proyecto seleccionado
      const project = selectedProjects.get(socket.id);
      if (!project) {
        socket.emit('deploy:services', { success: false, error: 'No hay proyecto seleccionado' });
        return;
      }

      console.log(`[Deploy] Fetching services for ${environment} in ${project.path}`);
      const services = await fetchLocalServices(project.path);
      socket.emit('deploy:services', { success: true, services, environment });

    } catch (err) {
      console.error('[Deploy] Fetch services error:', err.message);
      socket.emit('deploy:services', { success: false, error: err.message });
    }
  });

  socket.on('deploy:start', async (data) => {
    try {
      if (!authenticatedSockets.has(socket.id)) {
        socket.emit('auth:error', { message: 'No autenticado' });
        return;
      }

      const { environment, services } = data || {};
      if (!['dev', 'prod'].includes(environment)) {
        socket.emit('deploy:done', { success: false, error: 'Entorno no válido' });
        return;
      }

      const config = DEPLOY_CONFIG[environment];
      const serviceList = (services || []).join(' ');
      const fullCmd = `cd ${config.deployPath} && ${config.deployCmd} ${serviceList}`.trim();
      const envLabel = environment === 'dev' ? 'DESARROLLO' : 'PRODUCCIÓN';

      console.log(`\n========================================`);
      console.log(`[Deploy] Entorno: ${envLabel}`);
      console.log(`[Deploy] Host: ${config.host}`);
      console.log(`[Deploy] Usuario: ${config.username}`);
      console.log(`[Deploy] Ruta: ${config.deployPath}`);
      console.log(`[Deploy] Comando: ${fullCmd}`);
      console.log(`[Deploy] Servicios: ${serviceList || 'todos'}`);
      console.log(`========================================\n`);

      // TODO: ejecutar realmente via SSH con executeDeploy
      socket.emit('deploy:done', { success: true });

    } catch (err) {
      console.error(`[Deploy] ${data?.environment} error:`, err);
      socket.emit('deploy:done', { success: false, error: err.message });
    }
  });

  // ---- CONTEXTO ----

  socket.on('context:compact', async () => {
    try {
      if (!authenticatedSockets.has(socket.id)) {
        socket.emit('auth:error', { message: 'No autenticado' });
        return;
      }
      // No compactar si hay query activa
      if (activeQueries.has(socket.id)) {
        socket.emit('chat:error', { message: 'Espera a que termine la respuesta actual' });
        return;
      }
      await compactConversation(socket);
    } catch (err) {
      console.error('[Context] Compact error:', err);
    }
  });

  // ---- HISTORIAL DE CONVERSACIONES ----

  socket.on('conversations:list', (data) => {
    try {
      if (!authenticatedSockets.has(socket.id)) {
        socket.emit('auth:error', { message: 'No autenticado' });
        return;
      }
      const { projectId, limit, offset } = data || {};
      if (!projectId) {
        socket.emit('conversations:list', { conversations: [], total: 0 });
        return;
      }
      const conversations = conversationDB.getConversationsByProject(projectId, limit || 50, offset || 0);
      const total = conversationDB.countByProject(projectId);
      socket.emit('conversations:list', { conversations, total });
    } catch (err) {
      console.error('[Conversations] List error:', err);
    }
  });

  socket.on('conversations:load', (data) => {
    try {
      if (!authenticatedSockets.has(socket.id)) {
        socket.emit('auth:error', { message: 'No autenticado' });
        return;
      }
      const { conversationId, limit } = data || {};
      if (!conversationId) return;

      const conversation = conversationDB.getConversation(conversationId);
      if (!conversation) {
        socket.emit('conversations:error', { message: 'Conversación no encontrada' });
        return;
      }

      const pageSize = limit || MESSAGES_PAGE_SIZE;
      const messages = conversationDB.getMessagesPage(conversationId, pageSize);
      const totalCount = conversationDB.countMessages(conversationId);
      const parsedMessages = messages.map(parseMessageForHistory);

      // Establecer como conversación activa
      const project = selectedProjects.get(socket.id);
      if (project && conversation.project_id === project.id) {
        claudeSessions.set(socket.id, {
          sessionId: conversation.session_id,
          projectPath: project.path,
          conversationId: conversation.id
        });
      }

      socket.emit('conversations:loaded', {
        conversation,
        messages: parsedMessages,
        hasMore: messages.length < totalCount
      });
    } catch (err) {
      console.error('[Conversations] Load error:', err);
    }
  });

  socket.on('conversations:loadMore', (data) => {
    try {
      if (!authenticatedSockets.has(socket.id)) {
        socket.emit('auth:error', { message: 'No autenticado' });
        return;
      }
      const { conversationId, beforeId, limit } = data || {};
      if (!conversationId || !beforeId) return;

      const pageSize = limit || MESSAGES_PAGE_SIZE;
      const messages = conversationDB.getMessagesPageBefore(conversationId, beforeId, pageSize);
      const parsedMessages = messages.map(parseMessageForHistory);

      socket.emit('conversations:moreLoaded', {
        conversationId,
        messages: parsedMessages,
        hasMore: messages.length === pageSize
      });
    } catch (err) {
      console.error('[Conversations] LoadMore error:', err);
    }
  });

  socket.on('conversations:delete', (data) => {
    try {
      if (!authenticatedSockets.has(socket.id)) {
        socket.emit('auth:error', { message: 'No autenticado' });
        return;
      }
      const { conversationId } = data || {};
      if (!conversationId) return;
      conversationDB.deleteConversation(conversationId);
      socket.emit('conversations:deleted', { conversationId });
    } catch (err) {
      console.error('[Conversations] Delete error:', err);
    }
  });

  socket.on('conversations:new', () => {
    try {
      if (!authenticatedSockets.has(socket.id)) {
        socket.emit('auth:error', { message: 'No autenticado' });
        return;
      }
      // Limpiar sesión activa para que el próximo mensaje cree una nueva
      claudeSessions.delete(socket.id);
      socket.emit('conversations:new', {});
    } catch (err) {
      console.error('[Conversations] New error:', err);
    }
  });

  // ---- DESCONEXIÓN ----

  socket.on('disconnect', () => {
    console.log(`[Socket] Cliente desconectado: ${socket.id}`);

    // Limpiar estado
    authenticatedSockets.delete(socket.id);
    killActiveQuery(socket.id);
    selectedProjects.delete(socket.id);
    permissionModes.delete(socket.id);
    claudeSessions.delete(socket.id);
  });
});

// ============================================
// MANEJO DE ERRORES GLOBAL
// ============================================

process.on('uncaughtException', (err) => {
  console.error('[FATAL] Uncaught Exception:', err);
  // No salir, mantener el servidor vivo
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('[FATAL] Unhandled Rejection:', reason);
  // No salir, mantener el servidor vivo
});

// ============================================
// INICIAR SERVIDOR
// ============================================

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log('╔═══════════════════════════════════════════╗');
  console.log('║         ClaudeControl Server              ║');
  console.log('╠═══════════════════════════════════════════╣');
  console.log(`║  IP:        ${IP.padEnd(29)}║`);
  console.log(`║  Puerto:    ${PORT.toString().padEnd(29)}║`);
  console.log(`║  URL:       https://${IP}:${PORT}`.padEnd(44) + '║');
  console.log(`║  Proyectos: ${PROJECTS.length.toString().padEnd(29)}║`);
  console.log('╚═══════════════════════════════════════════╝');
  console.log('');

  if (PROJECTS.length > 0) {
    console.log('Proyectos disponibles:');
    PROJECTS.forEach(p => console.log(`  - ${p.name} (${p.path})`));
  } else {
    console.log('⚠️  No hay proyectos configurados en PROJECTS');
  }

  console.log('');
  console.log('Esperando conexiones...');
});
