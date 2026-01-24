import type {
  ChatMessage,
  ChatSession,
  Environment,
  MessageRow,
  SessionRow,
} from '../types';

function generateUUID(): string {
  return crypto.randomUUID();
}

function rowToSession(row: SessionRow): ChatSession {
  return {
    id: row.id,
    title: row.title,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToMessage(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    sessionId: row.session_id,
    role: row.role,
    content: row.content,
    createdAt: row.created_at,
  };
}

export async function createSession(
  env: Environment,
  title?: string
): Promise<ChatSession> {
  const id = generateUUID();
  const now = new Date().toISOString();

  await env.DB.prepare(
    'INSERT INTO sessions (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)'
  )
    .bind(id, title ?? null, now, now)
    .run();

  return {
    id,
    title: title ?? null,
    createdAt: now,
    updatedAt: now,
  };
}

export async function getSession(
  env: Environment,
  sessionId: string
): Promise<ChatSession | null> {
  const result = await env.DB.prepare('SELECT * FROM sessions WHERE id = ?')
    .bind(sessionId)
    .first<SessionRow>();

  if (!result) {
    return null;
  }

  return rowToSession(result);
}

export async function getSessionMessages(
  env: Environment,
  sessionId: string
): Promise<ChatMessage[]> {
  const result = await env.DB.prepare(
    'SELECT * FROM messages WHERE session_id = ? ORDER BY created_at ASC'
  )
    .bind(sessionId)
    .all<MessageRow>();

  return result.results.map(rowToMessage);
}

export async function addMessage(
  env: Environment,
  sessionId: string,
  role: 'user' | 'assistant',
  content: string
): Promise<ChatMessage> {
  const id = generateUUID();
  const now = new Date().toISOString();

  await env.DB.batch([
    env.DB.prepare(
      'INSERT INTO messages (id, session_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)'
    ).bind(id, sessionId, role, content, now),
    env.DB.prepare('UPDATE sessions SET updated_at = ? WHERE id = ?').bind(
      now,
      sessionId
    ),
  ]);

  return {
    id,
    sessionId,
    role,
    content,
    createdAt: now,
  };
}
