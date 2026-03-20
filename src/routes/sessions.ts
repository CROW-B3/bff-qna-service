import type { Context } from 'hono';
import type { Environment } from '../types';
import {
  createSession,
  getSession,
  getSessionMessages,
  querySession,
} from '../handlers/session';
import { logger } from '../lib/logger';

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
  c.header('Cache-Control', 'no-store');

  try {
    const sessionId = c.req.param('sessionId') || '';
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
  const sessionId = c.req.param('sessionId') || '';

  const body = await c.req.json<{ query: string }>().catch(() => null);

  if (!body || !body.query || typeof body.query !== 'string') {
    return c.json({ error: 'Bad Request', message: 'Query is required' }, 400);
  }

  try {
    const session = await getSession(c.env, sessionId);

    if (!session) {
      return c.json({ error: 'Not Found', message: 'Session not found' }, 404);
    }

    const result = await querySession(c.env, sessionId, body.query);

    return c.json(result);
  } catch (error) {
    logger.error('Failed to send message', error);
    return c.json(
      { error: 'Internal Server Error', message: 'Failed to process message' },
      500
    );
  }
}
