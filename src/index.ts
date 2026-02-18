import type { Environment } from './types';
import { instrument } from '@microlabs/otel-cf-workers';
import { Hono } from 'hono';
import { cache } from 'hono/cache';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { LOCAL_ORIGINS, PROD_ORIGINS } from './constants';
import { scheduledHandler } from './cron/indexing';
import { createOtelConfig } from './lib/otel';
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

app.get(
  '/',
  cache({
    cacheName: 'bff-qna-service',
    cacheControl: 'max-age=300',
  }),
  c => c.json({ status: 'ok', service: 'bff-qna-service' })
);

app.post('/api/v1/qna/sessions', handleCreateSession);
app.get('/api/v1/qna/sessions/:sessionId', handleGetSession);
app.post('/api/v1/qna/sessions/:sessionId/messages', handleSendMessage);

export default instrument(
  { fetch: app.fetch, scheduled: scheduledHandler },
  createOtelConfig('crow-bff-qna-service')
);
