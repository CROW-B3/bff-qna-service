import type { ChatMessage, ChatSession, Environment, Message } from '../types';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { messages, sessions } from '../db/schema';
import { generateResponse } from '../lib/llm';
import { searchDocuments } from '../lib/vectorize';

function getDb(env: Environment) {
  return drizzle(env.DB);
}

export async function createSession(
  env: Environment,
  title?: string
): Promise<ChatSession> {
  const db = getDb(env);

  const [session] = await db
    .insert(sessions)
    .values({
      title: title ?? null,
    })
    .returning();

  return {
    id: session.id,
    title: session.title,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
  };
}

export async function getSession(
  env: Environment,
  sessionId: string
): Promise<ChatSession | null> {
  const db = getDb(env);

  const [session] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1);

  if (!session) {
    return null;
  }

  return {
    id: session.id,
    title: session.title,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
  };
}

export async function getSessionMessages(
  env: Environment,
  sessionId: string
): Promise<ChatMessage[]> {
  const db = getDb(env);

  const result = await db
    .select()
    .from(messages)
    .where(eq(messages.sessionId, sessionId))
    .orderBy(messages.createdAt);

  return result.map(m => ({
    id: m.id,
    sessionId: m.sessionId,
    role: m.role,
    content: m.content,
    createdAt: m.createdAt,
  }));
}

export async function addMessage(
  env: Environment,
  sessionId: string,
  role: 'user' | 'assistant',
  content: string
): Promise<ChatMessage> {
  const db = getDb(env);

  const [message] = await db
    .insert(messages)
    .values({
      sessionId,
      role,
      content,
    })
    .returning();

  await db
    .update(sessions)
    .set({ updatedAt: new Date().toISOString() })
    .where(eq(sessions.id, sessionId));

  return {
    id: message.id,
    sessionId: message.sessionId,
    role: message.role,
    content: message.content,
    createdAt: message.createdAt,
  };
}

export interface QuerySessionResult {
  userMessage: ChatMessage;
  assistantMessage: ChatMessage;
  response: string;
}

export async function querySession(
  env: Environment,
  sessionId: string,
  query: string
): Promise<QuerySessionResult> {
  const userMessage = await addMessage(env, sessionId, 'user', query);

  const existingMessages = await getSessionMessages(env, sessionId);
  const history: Message[] = existingMessages
    .filter(m => m.id !== userMessage.id)
    .map(m => ({
      role: m.role,
      content: m.content,
    }));

  const context = await searchDocuments(env, query, 10);
  const response = await generateResponse(env, query, context, history);

  const assistantMessage = await addMessage(
    env,
    sessionId,
    'assistant',
    response
  );

  return {
    userMessage,
    assistantMessage,
    response,
  };
}
