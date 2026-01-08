import type { Environment, Message } from './types';
import { Hono } from 'hono';
import { logger } from 'hono/logger';
import { cors } from 'hono/cors';
import { fetchAllDocuments } from './lib/github';
import { indexDocuments, searchDocuments, deleteAllVectors } from './lib/vectorize';
import { generateResponse } from './lib/llm';

const app = new Hono<{ Bindings: Environment }>();

app.use(logger());

app.use('/api/*', async (c, next) => {
  const origins = [
    'https://crowai.dev',
    'https://app.crowai.dev',
    'https://api.crowai.dev',
    'https://dev.crowai.dev',
    'https://dev.app.crowai.dev',
    'https://dev.api.crowai.dev',
  ];

  if (c.env.ENVIRONMENT === 'local') {
    origins.push(
      'http://localhost:3000',
      'http://localhost:3001',
      'http://localhost:3002',
      'http://localhost:8000',
    );
  }

  const corsMiddleware = cors({
    origin: origins,
    credentials: true,
  });

  return corsMiddleware(c, next);
});

app.get('/', (c) => c.json({ status: 'ok', service: 'bff-qna-service' }));

app.post('/api/v1/query', async (c) => {
  try {
    const body = await c.req.json<{ query: string; history?: Message[] }>();

    if (!body.query || typeof body.query !== 'string') {
      return c.json({ error: 'Bad Request', message: 'Query is required' }, 400);
    }

    const searchResults = await searchDocuments(c.env, body.query, 10);

    const response = await generateResponse(
      c.env,
      body.query,
      searchResults,
      body.history || []
    );

    const sources = searchResults
      .filter((r) => r.source.relevance > 0.5)
      .slice(0, 5)
      .map((r) => r.source);

    return c.json({ response, sources });
  } catch (error) {
    console.error('Query error:', error);
    return c.json({ error: 'Internal Server Error', message: 'Failed to process query' }, 500);
  }
});

app.get('/api/v1/index/status', async (c) => {
  try {
    const testResults = await searchDocuments(c.env, 'test', 1);
    const lastIndexed = await c.env.R2_BUCKET.get('last-indexed');
    const lastIndexedTime = lastIndexed ? await lastIndexed.text() : undefined;

    return c.json({
      status: 'ok',
      lastIndexed: lastIndexedTime,
      documentCount: testResults.length > 0 ? 'indexed' : 0,
    });
  } catch (error) {
    console.error('Status error:', error);
    return c.json({ status: 'error', lastIndexed: undefined, documentCount: 0 });
  }
});

app.post('/api/v1/index/trigger', async (c) => {
  try {
    await deleteAllVectors(c.env);
    const documents = await fetchAllDocuments(c.env);
    const result = await indexDocuments(c.env, documents);

    await c.env.R2_BUCKET.put('last-indexed', new Date().toISOString());

    return c.json({
      status: 'ok',
      indexed: result.indexed,
      errors: result.errors,
      total: documents.length,
    });
  } catch (error) {
    console.error('Index trigger error:', error);
    return c.json({ error: 'Internal Server Error', message: 'Failed to trigger indexing' }, 500);
  }
});

async function scheduledHandler(
  _controller: ScheduledController,
  env: Environment,
  _ctx: ExecutionContext
): Promise<void> {
  console.log('Starting scheduled indexing...');

  try {
    await deleteAllVectors(env);
    const documents = await fetchAllDocuments(env);
    const result = await indexDocuments(env, documents);

    await env.R2_BUCKET.put('last-indexed', new Date().toISOString());

    console.log(`Indexed ${result.indexed} documents, ${result.errors} errors`);
  } catch (error) {
    console.error('Scheduled indexing error:', error);
  }
}

export default {
  fetch: app.fetch,
  scheduled: scheduledHandler,
};
