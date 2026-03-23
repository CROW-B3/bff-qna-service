import type { Document, Environment } from '../types';
import { logger } from './logger';
import { withRetry } from './retry';

const EMBEDDING_MODEL = '@cf/baai/bge-m3';
const EMBEDDING_DIMENSIONS = 1024;
const BATCH_SIZE = 100;

async function generateEmbedding(
  env: Environment,
  text: string
): Promise<number[]> {
  return withRetry(async () => {
    const result = (await env.AI.run(
      EMBEDDING_MODEL,
      { text: [text] },
      {
        gateway: {
          id: 'crow-ai-gateway',
        },
      }
    )) as { data: number[][] };
    return result.data[0];
  });
}

async function generateEmbeddingsBatch(
  env: Environment,
  texts: string[]
): Promise<number[][]> {
  return withRetry(async () => {
    const result = (await env.AI.run(
      EMBEDDING_MODEL,
      { text: texts },
      {
        gateway: {
          id: 'crow-ai-gateway',
        },
      }
    )) as { data: number[][] };
    return result.data;
  });
}

function chunk<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

export async function indexDocuments(
  env: Environment,
  documents: Document[]
): Promise<void> {
  const batches = chunk(documents, BATCH_SIZE);

  await Promise.all(
    batches.map(async batch => {
      try {
        const embeddings = await generateEmbeddingsBatch(
          env,
          batch.map(d => d.content)
        );

        const vectors = batch.map((doc, idx) => ({
          id: doc.id,
          values: embeddings[idx],
          metadata: { content: doc.content },
        }));

        await env.VECTORIZE.upsert(vectors);
      } catch (error) {
        logger.error('Batch indexing error', error);
      }
    })
  );
}

export async function searchDocuments(
  env: Environment,
  query: string,
  topK: number = 10
): Promise<string[]> {
  const queryEmbedding = await generateEmbedding(env, query);
  const results = await env.VECTORIZE.query(queryEmbedding, {
    topK,
    returnMetadata: 'all',
  });

  return results.matches
    .filter(match => match.metadata)
    .map(match => {
      const meta = match.metadata as { content: string };
      return meta.content;
    })
    .filter(Boolean);
}

export async function deleteAllVectors(env: Environment): Promise<void> {
  const dummyVector = Array.from({
    length: EMBEDDING_DIMENSIONS,
  }).fill(0) as number[];
  let hasMore = true;

  while (hasMore) {
    const results = await env.VECTORIZE.query(dummyVector, { topK: 100 });
    const ids = results.matches.map(m => m.id);

    if (ids.length === 0) {
      hasMore = false;
      continue;
    }

    await env.VECTORIZE.deleteByIds(ids);
    hasMore = ids.length === 100;
  }
}
