import type { Document, Environment, Source } from '../types';

const EMBEDDING_MODEL = '@cf/baai/bge-base-en-v1.5';
const BATCH_SIZE = 100;

interface VectorMetadata {
  source: string;
  title: string;
  url?: string;
  path: string;
  content: string;
}

export async function generateEmbedding(
  env: Environment,
  text: string
): Promise<number[]> {
  const result = await env.AI.run(EMBEDDING_MODEL, { text: [text] });
  return result.data[0];
}

export async function generateEmbeddings(
  env: Environment,
  texts: string[]
): Promise<number[][]> {
  const embeddings: number[][] = [];

  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE);
    const result = await env.AI.run(EMBEDDING_MODEL, { text: batch });
    embeddings.push(...result.data);
  }

  return embeddings;
}

export async function indexDocuments(
  env: Environment,
  documents: Document[]
): Promise<{ indexed: number; errors: number }> {
  let indexed = 0;
  let errors = 0;

  for (let i = 0; i < documents.length; i += BATCH_SIZE) {
    const batch = documents.slice(i, i + BATCH_SIZE);
    const texts = batch.map((d) => d.content);

    try {
      const embeddings = await generateEmbeddings(env, texts);

      const vectors = batch.map((doc, idx) => ({
        id: doc.id,
        values: embeddings[idx],
        metadata: {
          source: doc.metadata.source,
          title: doc.metadata.title,
          url: doc.metadata.url || '',
          path: doc.metadata.path,
          content: doc.content,
        } as VectorMetadata,
      }));

      await env.VECTORIZE.upsert(vectors);
      indexed += batch.length;
    } catch (error) {
      console.error(`Batch indexing error:`, error);
      errors += batch.length;
    }
  }

  return { indexed, errors };
}

export async function searchDocuments(
  env: Environment,
  query: string,
  topK: number = 10
): Promise<{ content: string; source: Source }[]> {
  const queryEmbedding = await generateEmbedding(env, query);

  const results = await env.VECTORIZE.query(queryEmbedding, {
    topK,
    returnMetadata: 'all',
  });

  return results.matches.map((match) => {
    const metadata = match.metadata as unknown as VectorMetadata;
    return {
      content: metadata.content,
      source: {
        title: metadata.title,
        url: metadata.url || undefined,
        relevance: match.score,
      },
    };
  });
}

export async function deleteAllVectors(env: Environment): Promise<void> {
  const results = await env.VECTORIZE.query([0], { topK: 10000 });
  const ids = results.matches.map((m) => m.id);

  if (ids.length > 0) {
    await env.VECTORIZE.deleteByIds(ids);
  }
}
