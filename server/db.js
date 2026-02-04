const Database = require('better-sqlite3')
const path = require('path')
const fs = require('fs')
const crypto = require('crypto')

// Crear directorio data si no existe
const DATA_DIR = path.join(__dirname, 'data')
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true })
}

const db = new Database(path.join(DATA_DIR, 'conversations.db'))

// WAL mode para mejor rendimiento
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

// Crear tablas
db.exec(`
  CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    session_id TEXT,
    title TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_conversations_project
    ON conversations(project_id, updated_at DESC);

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    tool TEXT,
    tool_input TEXT,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_messages_conversation
    ON messages(conversation_id, created_at ASC);

  CREATE TABLE IF NOT EXISTS webauthn_credentials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    credential_id TEXT NOT NULL UNIQUE,
    public_key TEXT NOT NULL,
    counter INTEGER NOT NULL DEFAULT 0,
    transports TEXT,
    created_at INTEGER NOT NULL
  );
`)

// Prepared statements
const stmts = {
  createConversation: db.prepare(`
    INSERT INTO conversations (id, project_id, session_id, title, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `),
  updateSessionId: db.prepare(`
    UPDATE conversations SET session_id = ?, updated_at = ? WHERE id = ?
  `),
  updateTimestamp: db.prepare(`
    UPDATE conversations SET updated_at = ? WHERE id = ?
  `),
  addMessage: db.prepare(`
    INSERT INTO messages (conversation_id, role, content, tool, tool_input, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `),
  getConversationsByProject: db.prepare(`
    SELECT id, project_id, session_id, title, created_at, updated_at
    FROM conversations
    WHERE project_id = ?
    ORDER BY updated_at DESC
    LIMIT ? OFFSET ?
  `),
  getConversation: db.prepare(`
    SELECT id, project_id, session_id, title, created_at, updated_at
    FROM conversations WHERE id = ?
  `),
  getMessages: db.prepare(`
    SELECT id, role, content, tool, tool_input, created_at
    FROM messages
    WHERE conversation_id = ?
    ORDER BY created_at ASC
  `),
  deleteConversation: db.prepare(`
    DELETE FROM conversations WHERE id = ?
  `),
  countByProject: db.prepare(`
    SELECT COUNT(*) as count FROM conversations WHERE project_id = ?
  `),
  // Paginacion de mensajes
  getMessagesPage: db.prepare(`
    SELECT * FROM (
      SELECT id, role, content, tool, tool_input, created_at
      FROM messages WHERE conversation_id = ?
      ORDER BY created_at DESC LIMIT ?
    ) sub ORDER BY created_at ASC
  `),
  getMessagesPageBefore: db.prepare(`
    SELECT * FROM (
      SELECT id, role, content, tool, tool_input, created_at
      FROM messages WHERE conversation_id = ? AND id < ?
      ORDER BY created_at DESC LIMIT ?
    ) sub ORDER BY created_at ASC
  `),
  countMessages: db.prepare(`
    SELECT COUNT(*) as count FROM messages WHERE conversation_id = ?
  `),
  // WebAuthn
  getWebAuthnCredentials: db.prepare(`
    SELECT credential_id, public_key, counter, transports FROM webauthn_credentials
  `),
  addWebAuthnCredential: db.prepare(`
    INSERT INTO webauthn_credentials (credential_id, public_key, counter, transports, created_at)
    VALUES (?, ?, ?, ?, ?)
  `),
  updateWebAuthnCounter: db.prepare(`
    UPDATE webauthn_credentials SET counter = ? WHERE credential_id = ?
  `),
  deleteWebAuthnCredential: db.prepare(`
    DELETE FROM webauthn_credentials WHERE credential_id = ?
  `)
}

// Transaccion para añadir mensaje y actualizar timestamp
const addMessageAndTouch = db.transaction((convId, role, content, tool, toolInput) => {
  const now = Date.now()
  stmts.addMessage.run(convId, role, content, tool || null, toolInput ? JSON.stringify(toolInput) : null, now)
  stmts.updateTimestamp.run(now, convId)
})

module.exports = {
  createConversation(projectId, title) {
    const id = crypto.randomUUID()
    const now = Date.now()
    stmts.createConversation.run(id, projectId, null, title.substring(0, 80), now, now)
    return { id, project_id: projectId, session_id: null, title: title.substring(0, 80), created_at: now, updated_at: now }
  },

  updateSessionId(conversationId, sessionId) {
    stmts.updateSessionId.run(sessionId, Date.now(), conversationId)
  },

  addMessage(conversationId, role, content, tool, toolInput) {
    addMessageAndTouch(conversationId, role, content, tool, toolInput)
  },

  getConversationsByProject(projectId, limit = 50, offset = 0) {
    return stmts.getConversationsByProject.all(projectId, limit, offset)
  },

  getConversation(conversationId) {
    return stmts.getConversation.get(conversationId)
  },

  getMessages(conversationId) {
    return stmts.getMessages.all(conversationId)
  },

  getMessagesPage(conversationId, limit = 50) {
    return stmts.getMessagesPage.all(conversationId, limit)
  },

  getMessagesPageBefore(conversationId, beforeId, limit = 50) {
    return stmts.getMessagesPageBefore.all(conversationId, beforeId, limit)
  },

  countMessages(conversationId) {
    return stmts.countMessages.get(conversationId)?.count || 0
  },

  deleteConversation(conversationId) {
    stmts.deleteConversation.run(conversationId)
  },

  countByProject(projectId) {
    return stmts.countByProject.get(projectId)?.count || 0
  },

  // WebAuthn credentials
  getWebAuthnCredentials() {
    return stmts.getWebAuthnCredentials.all()
  },

  addWebAuthnCredential(credentialId, publicKey, counter, transports) {
    stmts.addWebAuthnCredential.run(credentialId, publicKey, counter, transports ? JSON.stringify(transports) : null, Date.now())
  },

  updateWebAuthnCounter(credentialId, counter) {
    stmts.updateWebAuthnCounter.run(counter, credentialId)
  },

  deleteWebAuthnCredential(credentialId) {
    stmts.deleteWebAuthnCredential.run(credentialId)
  }
}
