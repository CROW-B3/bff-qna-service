import type { ChatMessage, ChatSession, Environment, Message } from '../types';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { messages, sessions } from '../db/schema';
import { generateResponse, generateTitle } from '../lib/llm';
import { searchDocuments } from '../lib/vectorize';

export interface QuerySessionResult {
  userMessage: ChatMessage;
  assistantMessage: ChatMessage;
  response: string;
  title?: string;
}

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

export async function updateSessionTitle(
  env: Environment,
  sessionId: string,
  title: string
): Promise<void> {
  const db = getDb(env);

  await db
    .update(sessions)
    .set({ title, updatedAt: new Date().toISOString() })
    .where(eq(sessions.id, sessionId));
}

async function generateAndSaveTitle(
  env: Environment,
  sessionId: string,
  query: string
): Promise<string> {
  const title = await generateTitle(env, query);
  await updateSessionTitle(env, sessionId, title);
  return title;
}

export async function querySession(
  env: Environment,
  sessionId: string,
  query: string
): Promise<QuerySessionResult> {
  const existingMessages = await getSessionMessages(env, sessionId);
  const session = await getSession(env, sessionId);

  const isFirstMessage = existingMessages.length === 0;
  const needsTitle = isFirstMessage && !session?.title;

  const titlePromise = needsTitle
    ? generateAndSaveTitle(env, sessionId, query)
    : Promise.resolve(undefined);

  const userMessage = await addMessage(env, sessionId, 'user', query);

  const history: Message[] = existingMessages.map(m => ({
    role: m.role,
    content: m.content,
  }));

  const context = await searchDocuments(env, query, 10);
  const response = await generateResponse(env, query, context, history);

  const [assistantMessage, generatedTitle] = await Promise.all([
    addMessage(env, sessionId, 'assistant', response),
    titlePromise,
  ]);

  return {
    userMessage,
    assistantMessage,
    response,
    title: generatedTitle,
  };
}
