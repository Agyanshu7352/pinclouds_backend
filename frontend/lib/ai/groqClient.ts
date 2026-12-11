// ============================================================================
// Pinclouds — Groq AI High-Speed Client Utility
// Fast inference using openai/gpt-oss-120b & openai/gpt-oss-20b
// ============================================================================

export interface GroqMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface GroqCompletionOptions {
  model?: 'openai/gpt-oss-120b' | 'openai/gpt-oss-20b' | 'qwen/qwen3.8-27b';
  messages: GroqMessage[];
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
}

export interface GroqCompletionResult {
  text: string;
  json?: any;
  latencyMs: number;
  model: string;
}

const GROQ_API_URL = process.env.GROQ_COMPLETIONS_URL!;
const DEFAULT_MODEL = 'openai/gpt-oss-120b';
const FALLBACK_MODEL = 'openai/gpt-oss-20b';

export async function generateGroqCompletion(
  options: GroqCompletionOptions
): Promise<GroqCompletionResult> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is not configured in environment variables');
  }

  const model = options.model || DEFAULT_MODEL;
  const startTime = Date.now();

  const payload: any = {
    model,
    messages: options.messages,
    temperature: options.temperature ?? 0.3,
    max_tokens: options.maxTokens ?? 1500,
  };

  if (options.jsonMode) {
    payload.response_format = { type: 'json_object' };
  }

  let response = await fetch(GROQ_API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  // Automatic 1-time fallback to gpt-oss-20b if 120b is temporarily busy or rate-limited
  if (!response.ok && model !== FALLBACK_MODEL) {
    console.warn(`Groq ${model} returned ${response.status}, retrying with ${FALLBACK_MODEL}...`);
    payload.model = FALLBACK_MODEL;
    response = await fetch(GROQ_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
  }

  if (!response.ok) {
    throw new Error(`Groq request failed (${response.status})`);
  }

  const data = await response.json();
  const latencyMs = Date.now() - startTime;
  const content = data.choices?.[0]?.message?.content || '';

  let parsedJson: any = null;
  if (options.jsonMode || content.trim().startsWith('{')) {
    try {
      // Clean possible markdown code fences
      const cleanJson = content
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      parsedJson = JSON.parse(cleanJson);
    } catch {
      // JSON parsing soft fallback
    }
  }

  return {
    text: content,
    json: parsedJson,
    latencyMs,
    model: data.model || model,
  };
}

