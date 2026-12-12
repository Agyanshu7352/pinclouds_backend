export interface GeminiMessage { role: 'system' | 'user' | 'assistant'; content: string; }
export interface GeminiCompletionOptions {
  model?: string; messages: GeminiMessage[]; temperature?: number; maxTokens?: number; jsonMode?: boolean;
}
export interface GeminiCompletionResult { text: string; json?: any; latencyMs: number; model: string; }

const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const FALLBACK_MODEL = 'gemini-3.8-flash';
const MAX_RETRY_WAIT_MS = 8_000;

export async function generateGeminiCompletion(options: GeminiCompletionOptions): Promise<GeminiCompletionResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is not configured');
  const apiUrl = process.env.GEMINI_COMPLETIONS_URL || 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
  let model = options.model || DEFAULT_MODEL;
  const startTime = Date.now();
  const payload: any = { model, messages: options.messages, temperature: options.temperature ?? 0.1, max_tokens: options.maxTokens ?? 1200 };
  if (options.jsonMode) payload.response_format = { type: 'json_object' };
  const doRequest = (requestModel = model) => fetch(apiUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, model: requestModel }),
  });
  let response = await doRequest();
  if (response.status === 429) {
    const retryAfter = response.headers.get('retry-after') || response.headers.get('x-ratelimit-reset-requests');
    const waitMs = retryAfter ? Math.min(parseFloat(retryAfter) * 1000, MAX_RETRY_WAIT_MS) : 2000;
    if (waitMs <= MAX_RETRY_WAIT_MS) { await new Promise(r => setTimeout(r, waitMs)); response = await doRequest(); }
  }
  if (!response.ok && (response.status === 503 || response.status === 429 || response.status === 404) && model !== FALLBACK_MODEL) {
    model = FALLBACK_MODEL; response = await doRequest(model);
  }
  if (!response.ok) throw new Error(`Gemini request failed (${response.status})`);
  const data = await response.json() as any;
  const latencyMs = Date.now() - startTime;
  const content = data.choices?.[0]?.message?.content || '';
  let parsedJson: any = null;
  if (options.jsonMode || content.trim().startsWith('{')) {
    try {
      const cleanJson = content.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '').trim();
      parsedJson = JSON.parse(cleanJson);
    } catch { }
  }
  return { text: content, json: parsedJson, latencyMs, model: data.model || model };
}
