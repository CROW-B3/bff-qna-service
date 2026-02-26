import { logger } from './logger';

export const MAX_RETRIES = 3;
export const RETRY_DELAY_MS = 1000;

export async function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  retries = MAX_RETRIES
): Promise<T> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (error: any) {
      const isRetryable =
        error?.message?.includes('3040') ||
        error?.message?.includes('internal error') ||
        error?.message?.includes('Capacity');

      if (isRetryable && attempt < retries) {
        logger.warn(`AI call failed, retrying (${attempt}/${retries})...`);
        await sleep(RETRY_DELAY_MS * attempt);
        continue;
      }
      throw error;
    }
  }
  throw new Error('Max retries exceeded');
}
