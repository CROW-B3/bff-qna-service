import type { Environment, Message } from '../types';
import { AI_GATEWAY_ID, AI_MODEL } from '../constants';
import { systemPrompt } from '../prompts/system';
import { titlePrompt } from '../prompts/title';
import { withRetry } from './retry';

interface LLMMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface LLMResult {
  response?: string;
}

function buildSystemPrompt(context: string): string {
  return systemPrompt.replace('{{ context }}', context);
}

export async function generateTitle(
  env: Environment,
  query: string
): Promise<string> {
  const messages: LLMMessage[] = [
    { role: 'system', content: titlePrompt },
    { role: 'user', content: query },
  ];

  const result: LLMResult = await withRetry(() =>
    env.AI.run(AI_MODEL, { messages }, { gateway: { id: AI_GATEWAY_ID } })
  );

  const title = result.response?.trim() ?? 'New Chat';
  return `CROW QnA: ${title}`;
}

export async function generateResponse(
  env: Environment,
  query: string,
  context: string[],
  history: Message[] = []
): Promise<string> {
  const contextText = context.map((c, i) => `[${i + 1}] ${c}`).join('\n\n');

  const messages: LLMMessage[] = [
    { role: 'system', content: buildSystemPrompt(contextText) },
    ...history.map(msg => ({ role: msg.role, content: msg.content })),
    { role: 'user', content: query },
  ];

  const result: LLMResult = await withRetry(() =>
    env.AI.run(AI_MODEL, { messages }, { gateway: { id: AI_GATEWAY_ID } })
  );
  return result.response ?? 'I could not generate a response.';
}
