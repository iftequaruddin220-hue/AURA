import OpenAI from 'openai';

let cachedOpenAiClient: { apiKey: string; timeoutMs: number; client: OpenAI } | null = null;

export function resolveOpenAiTimeoutMs(): number {
  const parsed = Number(process.env.OPENAI_TIMEOUT_MS || '40000');
  if (Number.isFinite(parsed) && parsed >= 10_000 && parsed <= 120_000) {
    return Math.floor(parsed);
  }
  return 40_000;
}

export function getOpenAiClient(): OpenAI | null {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey || /^(MY_|YOUR_|replace[-_ ]me|sk-placeholder)/i.test(apiKey)) {
    return null;
  }
  const timeoutMs = resolveOpenAiTimeoutMs();
  if (cachedOpenAiClient?.apiKey === apiKey && cachedOpenAiClient.timeoutMs === timeoutMs) {
    return cachedOpenAiClient.client;
  }
  const client = new OpenAI({
    apiKey,
    timeout: timeoutMs,
    maxRetries: 1,
  });
  cachedOpenAiClient = { apiKey, timeoutMs, client };
  return client;
}

export function getOpenAiModelCandidates(): string[] {
  const configuredModels = [
    process.env.OPENAI_MODEL,
    ...(process.env.OPENAI_FALLBACK_MODELS || 'gpt-4o-mini,gpt-4o').split(','),
  ]
    .map((model) => model?.trim())
    .filter((model): model is string => Boolean(model));
  return [...new Set(configuredModels.length ? configuredModels : ['gpt-4o-mini', 'gpt-4o'])].slice(0, 3);
}

export function getPrimaryOpenAiModel(): string {
  return getOpenAiModelCandidates()[0];
}

export function isOpenAiConfigured(): boolean {
  return getOpenAiClient() !== null;
}

export interface StructuredJsonRequest {
  schemaName: string;
  schema: Record<string, unknown>;
  systemPrompt: string;
  userContent: string;
  maxCompletionTokens?: number;
  temperature?: number;
}

export interface StructuredJsonResult {
  content: string;
  totalTokens: number;
}

export async function generateStructuredJsonWithUsage(
  ai: OpenAI,
  options: StructuredJsonRequest
): Promise<StructuredJsonResult> {
  const modelCandidates = getOpenAiModelCandidates();
  let lastError: unknown = null;

  for (const model of modelCandidates) {
    try {
      const supportsTemperature = !/^(o1|o3|o4|gpt-5)/i.test(model);
      const response = await ai.chat.completions.create({
        model,
        messages: [
          { role: 'system', content: options.systemPrompt },
          { role: 'user', content: options.userContent },
        ],
        ...(supportsTemperature && options.temperature !== undefined
          ? { temperature: options.temperature }
          : {}),
        max_completion_tokens: options.maxCompletionTokens ?? 1400,
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: options.schemaName,
            strict: true,
            schema: options.schema,
          },
        },
      });
      const content = response.choices?.[0]?.message?.content;
      if (content) {
        const reportedTokens = response.usage?.total_tokens;
        const estimatedTokens =
          typeof reportedTokens === 'number' && Number.isFinite(reportedTokens)
            ? Math.max(1, Math.round(reportedTokens))
            : Math.max(
                100,
                Math.ceil((options.systemPrompt.length + options.userContent.length + content.length) / 4)
              );
        return { content, totalTokens: estimatedTokens };
      }
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error('All ChatGPT model candidates exhausted');
}

export async function generateStructuredJson(
  ai: OpenAI,
  options: StructuredJsonRequest
): Promise<string> {
  const result = await generateStructuredJsonWithUsage(ai, options);
  return result.content;
}
