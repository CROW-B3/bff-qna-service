import type { Environment, Message } from '../types';
import { systemPrompt } from '../prompts/system';

const MODEL = '@cf/meta/llama-3.2-1b-instruct';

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
    {
      role: 'system',
      content:
        'Generate a very short title (3-6 words max) summarizing the user query. Return ONLY the title text, nothing else. No quotes, no punctuation at the end.',
    },
    { role: 'user', content: query },
  ];

  const result: LLMResult = await env.AI.run(
    MODEL,
    { messages },
    {
      gateway: {
        id: 'crow-ai-gateway',
      },
    }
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

  const result: LLMResult = await env.AI.run(
    MODEL,
    { messages },
    {
      gateway: {
        id: 'crow-ai-gateway',
      },
    }
  );
  return result.response ?? 'I could not generate a response.';
}
