import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../handlers/session', () => ({
  createSession: vi.fn(() =>
    Promise.resolve({ id: 'sess-123', title: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })
  ),
  getSession: vi.fn(() => Promise.resolve(null)),
  getSessionMessages: vi.fn(() => Promise.resolve([])),
  querySession: vi.fn(() =>
    Promise.resolve({ answer: 'Test answer', sources: [] })
  ),
}));

vi.mock('../lib/vectorize', () => ({
  searchDocuments: vi.fn(() => Promise.resolve([])),
  indexDocuments: vi.fn(() => Promise.resolve()),
}));

vi.mock('../lib/llm', () => ({
  generateResponse: vi.fn(() => Promise.resolve('Test AI response')),
}));

vi.mock('../lib/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('../cron/indexing', () => ({
  scheduledHandler: vi.fn(),
}));

vi.mock('../constants', () => ({
  LOCAL_ORIGINS: ['http://localhost:3000'],
  PROD_ORIGINS: ['https://crowai.dev'],
}));

const mockEnv = {
  AI: { run: vi.fn() },
  VECTORIZE: {
    query: vi.fn(() => ({ matches: [] })),
    insert: vi.fn(),
    upsert: vi.fn(),
  },
  DB: {
    prepare: vi.fn(() => ({
      bind: vi.fn(() => ({
        all: vi.fn(() => ({ results: [] })),
        first: vi.fn(() => null),
        run: vi.fn(() => ({ success: true })),
      })),
    })),
  },
  GITHUB_TOKEN: 'test-github-token',
  ENVIRONMENT: 'local',
  INTERNAL_GATEWAY_KEY: 'test-key',
};

// The default export is { fetch: app.fetch, scheduled }
// We need to reconstruct the app for testing
import { Hono } from 'hono';
import { handleCreateSession, handleGetSession, handleSendMessage } from '../routes/sessions';
import { handleQuery } from '../routes/query';

const app = new Hono();

app.use('/api/*', async (c, next) => {
  const key = c.req.header('X-Internal-Key');
  if (!key || key !== (c.env as any).INTERNAL_GATEWAY_KEY) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  return next();
});

app.get('/', (c) => c.json({ status: 'ok', service: 'bff-qna-service' }));
app.get('/health', (c) => c.json({ status: 'ok', service: 'bff-qna-service' }));
app.post('/api/v1/qna/sessions', handleCreateSession as any);
app.get('/api/v1/qna/sessions/:sessionId', handleGetSession as any);
app.post('/api/v1/qna/sessions/:sessionId/messages', handleSendMessage as any);
app.post('/api/v1/qna/query', handleQuery as any);

describe('bff-qna-service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET / (health check)', () => {
    it('should return 200 with service info', async () => {
      const res = await app.request('/', {}, mockEnv);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.status).toBe('ok');
      expect(body.service).toBe('bff-qna-service');
    });
  });

  describe('GET /health', () => {
    it('should return 200 with status ok', async () => {
      const res = await app.request('/health', {}, mockEnv);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.status).toBe('ok');
    });
  });

  describe('POST /api/v1/qna/sessions', () => {
    it('should return 401 without X-Internal-Key', async () => {
      const res = await app.request(
        '/api/v1/qna/sessions',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        },
        mockEnv
      );
      expect(res.status).toBe(401);
    });

    it('should return 401 with wrong X-Internal-Key', async () => {
      const res = await app.request(
        '/api/v1/qna/sessions',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Internal-Key': 'wrong-key',
          },
          body: JSON.stringify({}),
        },
        mockEnv
      );
      expect(res.status).toBe(401);
    });

    it('should create a session with valid internal key', async () => {
      const res = await app.request(
        '/api/v1/qna/sessions',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Internal-Key': 'test-key',
          },
          body: JSON.stringify({ title: 'Test Session' }),
        },
        mockEnv
      );
      expect(res.status).toBe(201);
      const body = await res.json();
      expect(body.id).toBeDefined();
    });
  });

  describe('GET /api/v1/qna/sessions/:sessionId', () => {
    it('should return 401 without X-Internal-Key', async () => {
      const res = await app.request(
        '/api/v1/qna/sessions/sess-123',
        {},
        mockEnv
      );
      expect(res.status).toBe(401);
    });

    it('should return 404 when session not found', async () => {
      const { getSession } = await import('../handlers/session');
      (getSession as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const res = await app.request(
        '/api/v1/qna/sessions/nonexistent',
        {
          headers: { 'X-Internal-Key': 'test-key' },
        },
        mockEnv
      );
      expect(res.status).toBe(404);
    });
  });

  describe('POST /api/v1/qna/query', () => {
    it('should return 401 without X-Internal-Key', async () => {
      const res = await app.request(
        '/api/v1/qna/query',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: 'test question' }),
        },
        mockEnv
      );
      expect(res.status).toBe(401);
    });

    it('should process query with valid auth', async () => {
      const { generateResponse } = await import('../lib/llm');
      (generateResponse as ReturnType<typeof vi.fn>).mockResolvedValue('AI answer');

      const res = await app.request(
        '/api/v1/qna/query',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Internal-Key': 'test-key',
          },
          body: JSON.stringify({ query: 'What is CROW?' }),
        },
        mockEnv
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.response).toBeDefined();
    });

    it('should return 400 when query is missing', async () => {
      const res = await app.request(
        '/api/v1/qna/query',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Internal-Key': 'test-key',
          },
          body: JSON.stringify({}),
        },
        mockEnv
      );
      expect(res.status).toBe(400);
    });
  });

  describe('default export structure', () => {
    it('should export fetch and scheduled handlers', async () => {
      const defaultExport = await import('../index');
      expect(defaultExport.default).toBeDefined();
      expect(defaultExport.default.fetch).toBeDefined();
      expect(typeof defaultExport.default.fetch).toBe('function');
      expect(defaultExport.default.scheduled).toBeDefined();
    });
  });
});
