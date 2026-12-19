import { z } from "zod";
import { AnalysisError } from "./errors";

export function decodeStructured<T>(text: string, schema: z.ZodType<T>): T {
  if (text.length > 80_000) throw new AnalysisError("INVALID_OUTPUT");
  const trimmed = text.trim();
  const json = trimmed.match(/^```(?:json)?[\t ]*\r?\n([\s\S]*?)\r?\n```$/i)?.[1] ?? trimmed;
  let input: unknown;
  try { input = JSON.parse(json); }
  catch { throw new AnalysisError("INVALID_OUTPUT"); }
  const result = schema.safeParse(input);
  if (!result.success) throw new AnalysisError("INVALID_OUTPUT");
  return result.data;
}

export function providerSchema(schema: z.ZodType): object {
  const omitted = new Set(["$schema", "minLength", "maxLength", "minItems", "maxItems"]);
  function clean(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(clean);
    if (value === null || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value).filter(([key]) => !omitted.has(key)).map(([key, item]) => [key, clean(item)]));
  }
  return clean(z.toJSONSchema(schema)) as object;
}
