import "server-only";
import type { z } from "zod";
import { AnalysisError } from "./errors";
import { requestStructured, type Provider } from "./provider";
import { decodeStructured } from "./structured-output";

export async function requestGrounded<T, Result>(
  provider: Provider,
  input: { system: string; user: string; schema: z.ZodType<T>; fixture: () => unknown },
  ground: (output: T) => Result,
  cancellation?: AbortSignal,
): Promise<Result> {
  const deadline = Date.now() + (provider.kind === "fixture" ? 0 : provider.timeout);
  async function generate(repair: boolean) {
    const configured = provider.kind === "fixture" ? provider : { ...provider, timeout: Math.max(1, deadline - Date.now()) };
    const system = repair
      ? input.system + "\nThe previous response failed validation. Return complete schema-valid JSON with exact supplied identifiers and source wording. Omit unsupported claims."
      : input.system;
    const raw = await requestStructured(configured, { ...input, system }, cancellation);
    return ground(decodeStructured(raw, input.schema));
  }
  try { return await generate(false); }
  catch (error) {
    if (provider.kind === "fixture" || !(error instanceof AnalysisError) || error.code !== "INVALID_OUTPUT"
      || cancellation?.aborted || deadline - Date.now() < 1000) throw error;
    return generate(true);
  }
}
