import type { Environment } from '../types';
import { fetchAllDocuments } from '../lib/github';
import { logger } from '../lib/logger';
import { deleteAllVectors, indexDocuments } from '../lib/vectorize';

export async function scheduledHandler(
  _controller: ScheduledController,
  env: Environment,
  _ctx: ExecutionContext
): Promise<void> {
  try {
    await deleteAllVectors(env);
    const documents = await fetchAllDocuments(env);
    await indexDocuments(env, documents);
    await env.R2_BUCKET.put('last-indexed', new Date().toISOString());
  } catch (error) {
    logger.error('Scheduled indexing error', error);
  }
}
