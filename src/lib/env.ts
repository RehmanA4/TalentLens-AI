import { z } from "zod";

const optional = z.string().trim().optional().transform((value) => value || undefined);

const schema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
  APP_ORIGIN: z.url({ protocol: /^https?$/ }).refine((value) => {
    const url = new URL(value);
    return url.origin === value && (url.protocol === "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  }),
  AUTH_SECRET: z.string().min(32),
  APP_DATA_MODE: z.enum(["synthetic_demo", "synthetic_rehearsal"]).default("synthetic_rehearsal"),
  AI_PROVIDER: z.enum(["fixture", "gemini", "openai_compatible"]).default("fixture"),
  AI_MODEL: optional,
  GEMINI_API_KEY: optional,
  OPENAI_COMPATIBLE_API_KEY: optional,
  OPENAI_COMPATIBLE_BASE_URL: optional.pipe(z.url({ protocol: /^https$/ }).optional()),
  OPENAI_COMPATIBLE_RESPONSE_FORMAT: z.enum(["json_schema", "json_object"]).default("json_schema"),
}).refine((value) => value.APP_DATA_MODE !== "synthetic_demo" ||
  (value.AI_PROVIDER === "fixture" && !value.GEMINI_API_KEY && !value.OPENAI_COMPATIBLE_API_KEY),
{ path: ["APP_DATA_MODE"] });

export function readEnv(source: Record<string, string | undefined> = process.env) {
  const result = schema.safeParse(source);
  if (!result.success) {
    const keys = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
    throw new Error(`Invalid server configuration: ${keys.join(", ")}`);
  }
  return result.data;
}
