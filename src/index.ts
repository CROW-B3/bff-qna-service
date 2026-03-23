import type { Environment } from './types';
import { OpenAPIHono } from '@hono/zod-openapi';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { LOCAL_ORIGINS, PROD_ORIGINS } from './constants';
import { scheduledHandler } from './cron/indexing';
import { fetchAllDocuments } from './lib/github';
import { deleteAllVectors, indexDocuments } from './lib/vectorize';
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

const app = new OpenAPIHono<{ Bindings: Environment }>();

app.use(logger());

app.use('/api/*', async (c, next) => {
  const corsMiddleware = cors({
    origin: getAllowedOrigins(c.env),
    credentials: true,
  });
  return corsMiddleware(c, next);
});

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
app.get('/api/v1/qna/search', async c => {
  const q = c.req.query('q');
  const topKParam = c.req.query('topK');
  const organizationId = c.req.query('organizationId');

  if (!q || typeof q !== 'string' || !q.trim()) {
    return c.json(
      { error: 'Bad Request', message: 'Query parameter q is required' },
      400
    );
  }

  try {
    const topK = topKParam
      ? Math.min(Math.max(1, Number.parseInt(topKParam, 10)), 50)
      : 10;
    const embedResult = (await c.env.AI.run(
      '@cf/baai/bge-m3',
      { text: [q.trim()] },
      { gateway: { id: 'crow-ai-gateway' } }
    )) as { data: number[][] };
    const queryEmbedding = embedResult.data[0];
    const vectorResults = await c.env.VECTORIZE.query(queryEmbedding, {
      topK,
      returnMetadata: 'all',
    });

    const results = vectorResults.matches.map((match, idx) => {
      const meta = match.metadata as {
        content?: string;
        type?: string;
        [key: string]: unknown;
      };
      return {
        id: match.id ?? `result-${idx}`,
        content: meta.content ?? '',
        score: match.score ?? 0,
        type: meta.type ?? 'general',
        metadata: { organizationId: organizationId ?? null, ...meta },
      };
    });

    return c.json({ results, total: results.length });
  } catch (error) {
    console.error('QnA search error', error);
    return c.json(
      { error: 'Internal Server Error', message: 'Failed to perform search' },
      500
    );
  }
});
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

app.post('/api/v1/qna/reindex', async c => {
  try {
    await deleteAllVectors(c.env);
    const documents = await fetchAllDocuments(c.env);
    await indexDocuments(c.env, documents);
    return c.json({ success: true, indexed: documents.length });
  } catch (error) {
    console.error('Reindex error', error);
    return c.json(
      {
        error: 'Internal Server Error',
        message: 'Failed to reindex documents',
      },
      500
    );
  }
});

app.doc('/docs', {
  openapi: '3.0.0',
  info: {
    version: '1.0.0',
    title: 'CROW BFF Q&A Service',
  },
});

export default {
  fetch: app.fetch,
  scheduled: scheduledHandler,
};
