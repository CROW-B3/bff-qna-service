import type { Environment, Message } from './types';
import { Hono } from 'hono';
import { logger } from 'hono/logger';
import { cors } from 'hono/cors';
import { fetchAllDocuments } from './lib/github';
import { indexDocuments, searchDocuments, deleteAllVectors } from './lib/vectorize';
import { generateResponse } from './lib/llm';

const PROD_ORIGINS = [
  'https://crowai.dev',
  'https://app.crowai.dev',
  'https://api.crowai.dev',
  'https://dev.crowai.dev',
  'https://dev.app.crowai.dev',
  'https://dev.api.crowai.dev',
];

const LOCAL_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:3002',
  'http://localhost:8000',
];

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

app.get('/', c => c.json({ status: 'ok', service: 'bff-qna-service' }));

app.post('/api/v1/query', async c => {
  const body = await c.req.json<{ query: string; history?: Message[] }>();

  if (!body.query || typeof body.query !== 'string') {
    return c.json({ error: 'Bad Request', message: 'Query is required' }, 400);
  }

  try {
    const context = await searchDocuments(c.env, body.query, 10);
    const response = await generateResponse(c.env, body.query, context, body.history ?? []);
    return c.json({ response });
  } catch (error) {
    console.error('Query error:', error);
    return c.json({ error: 'Internal Server Error', message: 'Failed to process query' }, 500);
  }
});

app.get('/api/v1/index/status', async c => {
  try {
    const testResults = await searchDocuments(c.env, 'test', 1);
    const lastIndexed = await c.env.R2_BUCKET.get('last-indexed');

    return c.json({
      status: 'ok',
      lastIndexed: lastIndexed ? await lastIndexed.text() : null,
      hasDocuments: testResults.length > 0,
    });
  } catch {
    return c.json({ status: 'error', lastIndexed: null, hasDocuments: false });
  }
});

app.post('/api/v1/index/trigger', async c => {
  try {
    await deleteAllVectors(c.env);
    const documents = await fetchAllDocuments(c.env);
    const result = await indexDocuments(c.env, documents);
    await c.env.R2_BUCKET.put('last-indexed', new Date().toISOString());

    return c.json({ status: 'ok', indexed: result.indexed, errors: result.errors, total: documents.length });
  } catch (error) {
    console.error('Index trigger error:', error);
    return c.json({ error: 'Internal Server Error', message: 'Failed to trigger indexing' }, 500);
  }
});

async function runIndexing(env: Environment): Promise<void> {
  await deleteAllVectors(env);
  const documents = await fetchAllDocuments(env);
  const result = await indexDocuments(env, documents);
  await env.R2_BUCKET.put('last-indexed', new Date().toISOString());
}

async function scheduledHandler(
  _controller: ScheduledController,
  env: Environment,
  _ctx: ExecutionContext
): Promise<void> {
  try {
    await runIndexing(env);
  } catch (error) {
    console.error('Scheduled indexing error:', error);
  }
}

export default {
  fetch: app.fetch,
  scheduled: scheduledHandler,
};
