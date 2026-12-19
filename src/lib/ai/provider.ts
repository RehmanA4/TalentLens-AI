import "server-only";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { readEnv } from "@/lib/env";
import { AnalysisError } from "./errors";
import { providerSchema } from "./structured-output";

type Settings = { timeout: number; retries: number; tokens: number };
type LiveProvider = Settings & ({ kind: "gemini"; key: string; model: string } |
  { kind: "openai_compatible"; key: string; model: string; base: string; format: "json_schema" | "json_object"; tokenField: "max_tokens" | "max_completion_tokens"; reasoningEffort?: "none" | "low" | "medium" | "high" });
export type Provider = LiveProvider | { kind: "fixture"; model: null };

export function providerConfiguration(env = readEnv()): Provider {
  if (env.AI_PROVIDER === "fixture") return { kind: "fixture", model: null };
  const settings = { timeout: env.AI_REQUEST_TIMEOUT_MS, retries: env.AI_MAX_RETRIES, tokens: env.AI_MAX_OUTPUT_TOKENS };
  const model = env.AI_MODEL;
  if (env.APP_DATA_MODE !== "synthetic_rehearsal" || !model) throw new AnalysisError("CONFIG_MISSING");
  if (env.AI_PROVIDER === "gemini") {
    if (!env.GEMINI_API_KEY || !/^[\w.-]+$/.test(model)) throw new AnalysisError("CONFIG_MISSING");
    return { ...settings, kind: "gemini", key: env.GEMINI_API_KEY, model };
  }
  if (!env.OPENAI_COMPATIBLE_API_KEY || !env.OPENAI_COMPATIBLE_BASE_URL) throw new AnalysisError("CONFIG_MISSING");
  const base = new URL(env.OPENAI_COMPATIBLE_BASE_URL);
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash) throw new AnalysisError("CONFIG_MISSING");
  return {
    ...settings, kind: "openai_compatible", key: env.OPENAI_COMPATIBLE_API_KEY, model,
    base: base.href.replace(/\/+$/, ""), format: env.OPENAI_COMPATIBLE_RESPONSE_FORMAT,
    tokenField: env.OPENAI_COMPATIBLE_TOKEN_FIELD,
    reasoningEffort: env.OPENAI_COMPATIBLE_REASONING_EFFORT,
  };
}

const geminiResponse = z.object({ candidates: z.array(z.object({
  finishReason: z.literal("STOP"),
  content: z.object({ parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })) }),
})).min(1) });

const compatibleResponse = z.object({ choices: z.array(z.object({
  finish_reason: z.literal("stop"),
  message: z.object({ content: z.string().min(1), refusal: z.string().nullish() }),
})).min(1) });

function retryAfter(response: Response) {
  const header = response.headers.get("retry-after");
  if (!header) return undefined;
  const ms = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
  return Number.isFinite(ms) ? Math.max(0, ms) : undefined;
}

async function boundedResponse(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw new AnalysisError("INVALID_OUTPUT");
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 256_000) {
      await reader.cancel().catch(() => {});
      throw new AnalysisError("INVALID_OUTPUT");
    }
    text += decoder.decode(value, { stream: true });
  }
  try { return JSON.parse(text + decoder.decode()) as unknown; }
  catch { throw new AnalysisError("INVALID_OUTPUT"); }
}

async function fetchOutput(provider: LiveProvider, input: { system: string; user: string; schema: object }, signal: AbortSignal, transport: typeof fetch) {
  const gemini = provider.kind === "gemini";
  const url = gemini
    ? `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(provider.model)}:generateContent`
    : `${provider.base}/chat/completions`;
  const credentials = gemini ? { "x-goog-api-key": provider.key } : { Authorization: `Bearer ${provider.key}` };
  const body = gemini ? {
    systemInstruction: { parts: [{ text: input.system }] },
    contents: [{ role: "user", parts: [{ text: input.user }] }],
    generationConfig: { responseMimeType: "application/json", responseJsonSchema: input.schema, maxOutputTokens: provider.tokens },
  } : {
    model: provider.model, stream: false, [provider.tokenField]: provider.tokens,
    ...(provider.reasoningEffort && { reasoning_effort: provider.reasoningEffort }),
    messages: [{ role: "system", content: provider.format === "json_object" ? input.system + "\nJSON schema: " + JSON.stringify(input.schema) : input.system },
      { role: "user", content: input.user }],
    response_format: provider.format === "json_schema"
      ? { type: "json_schema", json_schema: { name: "structured_result", strict: true, schema: input.schema } }
      : { type: "json_object" },
  };
  const headers = new Headers({ "Content-Type": "application/json", Accept: "application/json" });
  for (const [key, value] of Object.entries(credentials)) if (value) headers.set(key, value);
  const response = await transport(url, { method: "POST", redirect: "error", cache: "no-store", headers, body: JSON.stringify(body), signal });
  if (!response.ok || response.status === 202) {
    await response.body?.cancel().catch(() => {});
    if ([401, 403].includes(response.status)) throw new AnalysisError("PROVIDER_AUTH");
    if (response.status === 404) throw new AnalysisError("PROVIDER_MODEL");
    if (response.status === 429) throw new AnalysisError("PROVIDER_RATE_LIMIT", retryAfter(response));
    if ([408, 500, 502, 503, 504].includes(response.status)) throw new AnalysisError("PROVIDER_UNAVAILABLE", retryAfter(response));
    throw new AnalysisError("PROVIDER_REQUEST");
  }
  const payload = await boundedResponse(response);
  if (gemini) {
    const parsed = geminiResponse.safeParse(payload);
    const text = parsed.success && parsed.data.candidates[0].content.parts.filter((part) => !part.thought).map((part) => part.text ?? "").join("");
    if (text) return text;
  } else {
    const parsed = compatibleResponse.safeParse(payload);
    if (parsed.success && !parsed.data.choices[0].message.refusal) return parsed.data.choices[0].message.content;
  }
  throw new AnalysisError("INVALID_OUTPUT");
}

export async function requestStructured(
  provider: Provider,
  input: { system: string; user: string; schema: z.ZodType; fixture: () => unknown },
  cancellation?: AbortSignal,
  transport: typeof fetch = fetch,
): Promise<string> {
  if (cancellation?.aborted) throw new AnalysisError("CANCELLED");
  if (provider.kind === "fixture") return JSON.stringify(input.fixture());
  const deadline = Date.now() + provider.timeout;
  const timeout = AbortSignal.timeout(provider.timeout);
  const signal = cancellation ? AbortSignal.any([timeout, cancellation]) : timeout;
  const payload = { system: input.system, user: input.user, schema: providerSchema(input.schema) };
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetchOutput(provider, payload, signal, transport);
    } catch (error) {
      if (cancellation?.aborted) throw new AnalysisError("CANCELLED");
      if (timeout.aborted) throw new AnalysisError("TIMEOUT");
      const failure = error instanceof AnalysisError ? error : new AnalysisError("PROVIDER_UNAVAILABLE");
      const backoff = failure.retryAfterMs ?? 250 * 2 ** attempt;
      if (attempt >= provider.retries || !["PROVIDER_UNAVAILABLE", "PROVIDER_RATE_LIMIT"].includes(failure.code) ||
          Date.now() + backoff >= deadline) throw failure;
      try { await delay(backoff, undefined, { signal }); }
      catch { throw new AnalysisError(cancellation?.aborted ? "CANCELLED" : "TIMEOUT"); }
    }
  }
}
