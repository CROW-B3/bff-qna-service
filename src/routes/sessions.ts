import type { Context } from 'hono';
import type { Environment, Message } from '../types';
import { generateResponse } from '../lib/llm';
import { logger } from '../lib/logger';
import {
  addMessage,
  createSession,
  getSession,
  getSessionMessages,
} from '../lib/session';
import { searchDocuments } from '../lib/vectorize';

export async function handleCreateSession(
  c: Context<{ Bindings: Environment }>
) {
  try {
    const body = await c.req
      .json<{ title?: string }>()
      .catch((): { title?: string } => ({}));
    const session = await createSession(c.env, body.title);
    return c.json(session, 201);
  } catch (error) {
    logger.error('Failed to create session', error);
    return c.json(
      { error: 'Internal Server Error', message: 'Failed to create session' },
      500
    );
  }
}

export async function handleGetSession(c: Context<{ Bindings: Environment }>) {
  try {
    const sessionId = c.req.param('sessionId');
    const session = await getSession(c.env, sessionId);

    if (!session) {
      return c.json({ error: 'Not Found', message: 'Session not found' }, 404);
    }

    const messages = await getSessionMessages(c.env, sessionId);

    return c.json({
      ...session,
      messages,
    });
  } catch (error) {
    logger.error('Failed to get session', error);
    return c.json(
      { error: 'Internal Server Error', message: 'Failed to get session' },
      500
    );
  }
}

export async function handleSendMessage(c: Context<{ Bindings: Environment }>) {
  const sessionId = c.req.param('sessionId');

  const body = await c.req.json<{ query: string }>().catch(() => null);

  if (!body || !body.query || typeof body.query !== 'string') {
    return c.json({ error: 'Bad Request', message: 'Query is required' }, 400);
  }

  try {
    const session = await getSession(c.env, sessionId);

    if (!session) {
      return c.json({ error: 'Not Found', message: 'Session not found' }, 404);
    }

    const userMessage = await addMessage(c.env, sessionId, 'user', body.query);

    const existingMessages = await getSessionMessages(c.env, sessionId);
    const history: Message[] = existingMessages
      .filter(m => m.id !== userMessage.id)
      .map(m => ({
        role: m.role,
        content: m.content,
      }));

    const context = await searchDocuments(c.env, body.query, 10);
    const response = await generateResponse(
      c.env,
      body.query,
      context,
      history
    );

    const assistantMessage = await addMessage(
      c.env,
      sessionId,
      'assistant',
      response
    );

    return c.json({
      userMessage,
      assistantMessage,
      response,
    });
  } catch (error) {
    logger.error('Failed to send message', error);
    return c.json(
      { error: 'Internal Server Error', message: 'Failed to process message' },
      500
    );
  }
}
