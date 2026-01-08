import type { Environment, Message, Source } from '../types';

const PRIMARY_MODEL = '@cf/ibm/granite-3.1-2b-instruct';
const FALLBACK_MODEL = '@cf/meta/llama-3.2-1b-instruct';

interface LLMMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

function buildSystemPrompt(context: string): string {
  return `You are CROW, an AI assistant for the CROW platform. Answer questions based on the provided context from the documentation and blog posts.

Context:
${context}

Instructions:
- Answer based on the provided context
- If the answer is not in the context, say so clearly
- Be concise and helpful
- Use markdown formatting when appropriate`;
}

function buildMessages(
  query: string,
  context: string,
  history: Message[]
): LLMMessage[] {
  const messages: LLMMessage[] = [
    { role: 'system', content: buildSystemPrompt(context) },
  ];

  for (const msg of history.slice(-10)) {
    messages.push({
      role: msg.role,
      content: msg.content,
    });
  }

  messages.push({ role: 'user', content: query });

  return messages;
}

export async function generateResponse(
  env: Environment,
  query: string,
  context: { content: string; source: Source }[],
  history: Message[] = []
): Promise<string> {
  const contextText = context
    .map((c, i) => `[${i + 1}] ${c.content}`)
    .join('\n\n');

  const messages = buildMessages(query, contextText, history);

  try {
    const result = await env.AI.run(PRIMARY_MODEL, { messages });
    return result.response || 'I could not generate a response.';
  } catch (primaryError) {
    console.error('Primary model error:', primaryError);

    try {
      const result = await env.AI.run(FALLBACK_MODEL, { messages });
      return result.response || 'I could not generate a response.';
    } catch (fallbackError) {
      console.error('Fallback model error:', fallbackError);
      return 'I apologize, but I am unable to generate a response at this time.';
    }
  }
}
