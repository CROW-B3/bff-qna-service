import type { Environment } from './types';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { LOCAL_ORIGINS, PROD_ORIGINS } from './constants';
import { scheduledHandler } from './cron/indexing';
import { handleQuery } from './routes/query';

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

app.get('/', c => {
  const response = c.json({ status: 'ok', service: 'bff-qna-service' });
  if (c.env.ENVIRONMENT !== 'local') {
    response.headers.set('Cache-Control', 'public, max-age=300');
  }
  return response;
});

app.post('/api/v1/query', handleQuery);

export default {
  fetch: app.fetch,
  scheduled: scheduledHandler,
};
