import { z } from '@hono/zod-openapi';

export interface Environment {
  DB: D1Database;
  R2_BUCKET: R2Bucket;
  AI: Ai;
  VECTORIZE: VectorizeIndex;
  GITHUB_TOKEN: string;
  ENVIRONMENT: 'local' | 'dev' | 'prod';
}

export interface Message {
  role: 'user' | 'assistant';
  content: string;
}

export interface Source {
  title: string;
  url?: string;
  relevance: number;
}

export interface Document {
  id: string;
  content: string;
  metadata: {
    source: string;
    title: string;
    url?: string;
    path: string;
  };
}

export const QueryRequestSchema = z
  .object({
    query: z.string().min(1).max(1000),
    history: z
      .array(
        z.object({
          role: z.enum(['user', 'assistant']),
          content: z.string(),
        })
      )
      .optional(),
  })
  .openapi('QueryRequest');

export const QueryResponseSchema = z
  .object({
    response: z.string(),
    sources: z.array(
      z.object({
        title: z.string(),
        url: z.string().optional(),
        relevance: z.number(),
      })
    ),
  })
  .openapi('QueryResponse');

export const IndexStatusSchema = z
  .object({
    status: z.string(),
    lastIndexed: z.string().optional(),
    documentCount: z.number(),
  })
  .openapi('IndexStatus');
