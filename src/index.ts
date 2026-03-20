import type { Environment } from './types';
import { instrument } from '@microlabs/otel-cf-workers';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { LOCAL_ORIGINS, PROD_ORIGINS } from './constants';
import { scheduledHandler } from './cron/indexing';
import { createOtelConfig } from './lib/otel';
import { indexDocuments } from './lib/vectorize';
import { handleQuery } from './routes/query';
import {
  handleCreateSession,
  handleGetSession,
  handleSendMessage,
} from './routes/sessions';

function getAllowedOrigins(env: Environment): string[] {
  if (env.ENVIRONMENT === 'local') {
    return [...PROD_ORIGINS, ...LOCAL_ORIGINS];
  }
  return PROD_ORIGINS;
}

const app = new Hono<{ Bindings: Environment }>();

app.use(logger());

app.use('/api/*', async (c, next) => {
  const corsMiddleware = cors({
    origin: getAllowedOrigins(c.env),
    credentials: true,
  });
  return corsMiddleware(c, next);
});

// Verify X-Internal-Key on all /api/* routes
app.use('/api/*', async (c, next) => {
  const key = c.req.header('X-Internal-Key');
  if (!key || key !== c.env.INTERNAL_GATEWAY_KEY) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  return next();
});

app.get('/', c => {
  const response = c.json({ status: 'ok', service: 'bff-qna-service' });
  if (c.env.ENVIRONMENT !== 'local') {
    response.headers.set('Cache-Control', 'public, max-age=300');
  }
  return response;
});

app.get('/health', c => {
  const response = c.json({ status: 'ok', service: 'bff-qna-service' });
  if (c.env.ENVIRONMENT !== 'local') {
    response.headers.set('Cache-Control', 'public, max-age=300');
  }
  return response;
});

app.post('/api/v1/qna/sessions', handleCreateSession);
app.get('/api/v1/qna/sessions/:sessionId', handleGetSession);
app.post('/api/v1/qna/sessions/:sessionId/messages', handleSendMessage);
app.post('/api/v1/qna/sessions/:sessionId/query', handleSendMessage);
app.post('/api/v1/qna/query', handleQuery);
app.post('/api/v1/qna/index', async c => {
  const body = await c.req
    .json<{
      organizationId?: string;
      content: string;
      metadata?: Record<string, unknown>;
    }>()
    .catch(() => null);
  if (!body || !body.content || typeof body.content !== 'string') {
    return c.json(
      { error: 'Bad Request', message: 'content is required' },
      400
    );
  }
  try {
    const id = crypto.randomUUID();
    await indexDocuments(c.env, [{ id, content: body.content }]);
    return c.json({ success: true, id });
  } catch {
    return c.json(
      { error: 'Internal Server Error', message: 'Failed to index content' },
      500
    );
  }
});

export default instrument(
  { fetch: app.fetch, scheduled: scheduledHandler },
  createOtelConfig('crow-bff-qna-service')
);
