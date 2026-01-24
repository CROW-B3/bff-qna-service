import type { Environment } from './types';
import { Hono } from 'hono';
import { cache } from 'hono/cache';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { LOCAL_ORIGINS, PROD_ORIGINS } from './constants';
import { scheduledHandler } from './cron/indexing';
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

app.get(
  '/',
  cache({
    cacheName: 'bff-qna-service',
    cacheControl: 'max-age=300',
  }),
  c => c.json({ status: 'ok', service: 'bff-qna-service' })
);

app.post('/api/v1/query', handleQuery);

app.post('/api/v1/sessions', handleCreateSession);
app.get('/api/v1/sessions/:sessionId', handleGetSession);
app.post('/api/v1/sessions/:sessionId/messages', handleSendMessage);

export default {
  fetch: app.fetch,
  scheduled: scheduledHandler,
};
