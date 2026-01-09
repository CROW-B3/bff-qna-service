import type { Document, Environment } from '../types';

const EMBEDDING_MODEL = '@cf/baai/bge-m3';
const BATCH_SIZE = 100;

async function generateEmbedding(env: Environment, text: string): Promise<number[]> {
  const result = await env.AI.run(EMBEDDING_MODEL, { text: [text] });
  return result.data[0];
}

async function generateEmbeddingsBatch(env: Environment, texts: string[]): Promise<number[][]> {
  const result = await env.AI.run(EMBEDDING_MODEL, { text: texts });
  return result.data;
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
): Promise<{ indexed: number; errors: number }> {
  const batches = chunk(documents, BATCH_SIZE);

  const results = await Promise.all(
    batches.map(async batch => {
      try {
        const embeddings = await generateEmbeddingsBatch(env, batch.map(d => d.content));

        const vectors = batch.map((doc, idx) => ({
          id: doc.id,
          values: embeddings[idx],
          metadata: { content: doc.content },
        }));

        await env.VECTORIZE.upsert(vectors);
        return { indexed: batch.length, errors: 0 };
      } catch (error) {
        console.error('Batch indexing error:', error);
        return { indexed: 0, errors: batch.length };
      }
    })
  );

  return results.reduce(
    (acc, r) => ({ indexed: acc.indexed + r.indexed, errors: acc.errors + r.errors }),
    { indexed: 0, errors: 0 }
  );
}

export async function searchDocuments(
  env: Environment,
  query: string,
  topK: number = 10
): Promise<string[]> {
  const queryEmbedding = await generateEmbedding(env, query);
  const results = await env.VECTORIZE.query(queryEmbedding, { topK, returnMetadata: 'all' });

  return results.matches.map(match => {
    const meta = match.metadata as { content: string };
    return meta.content;
  });
}

export async function deleteAllVectors(env: Environment): Promise<void> {
  const dummyVector = new Array(1024).fill(0);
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
