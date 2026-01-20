import type { Context } from 'hono';
import type { Environment, Message } from '../types';
import { generateResponse } from '../lib/llm';
import { logger } from '../lib/logger';
import { searchDocuments } from '../lib/vectorize';

export async function handleQuery(c: Context<{ Bindings: Environment }>) {
  const body = await c.req.json<{ query: string; history?: Message[] }>();

  if (
    !body.query ||
    typeof body.query !== 'string' ||
    (body.history !== undefined && !Array.isArray(body.history))
  ) {
    return c.json({ error: 'Bad Request', message: 'Query is required' }, 400);
  }

  try {
    const context = await searchDocuments(c.env, body.query, 10);
    const response = await generateResponse(
      c.env,
      body.query,
      context,
      body.history ?? []
    );
    return c.json({ response });
  } catch (error) {
    logger.error('Query error', error);
    return c.json(
      { error: 'Internal Server Error', message: 'Failed to process query' },
      500
    );
  }
}
