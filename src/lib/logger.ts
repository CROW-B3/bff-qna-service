import log from 'loglevel';

const isDev = typeof process !== 'undefined' && process.env?.ENVIRONMENT === 'local';

log.setLevel(isDev ? 'debug' : 'info');

export const logger = {
  debug: (msg: string, data?: unknown) => log.debug(`[qna] ${msg}`, data ?? ''),
  info: (msg: string, data?: unknown) => log.info(`[qna] ${msg}`, data ?? ''),
  warn: (msg: string, data?: unknown) => log.warn(`[qna] ${msg}`, data ?? ''),
  error: (msg: string, data?: unknown) => log.error(`[qna] ${msg}`, data ?? ''),
};
