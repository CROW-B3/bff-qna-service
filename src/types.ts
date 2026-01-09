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

export interface Document {
  id: string;
  content: string;
}
