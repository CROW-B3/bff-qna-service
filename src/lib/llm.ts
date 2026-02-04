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
