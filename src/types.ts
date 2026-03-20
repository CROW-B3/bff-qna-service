export interface Environment {
  AI: Ai;
  VECTORIZE: VectorizeIndex;
  DB: D1Database;
  GITHUB_TOKEN: string;
  ENVIRONMENT: 'local' | 'dev' | 'prod';
  AXIOM_API_TOKEN: string;
  AXIOM_DATASET: string;
  INTERNAL_GATEWAY_KEY: string;
}

export interface Message {
  role: 'user' | 'assistant';
  content: string;
}

export interface Document {
  id: string;
  content: string;
}

export interface ChatSession {
  id: string;
  title: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}
