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
  AI_PROVIDER: z.preprocess(
    (value) => value === "openai-compatible" ? "openai_compatible" : value,
    z.enum(["fixture", "gemini", "openai_compatible"]).default("fixture"),
  ),
  AI_MODEL: optional,
  GEMINI_API_KEY: optional,
  OPENAI_COMPATIBLE_API_KEY: optional,
  OPENAI_COMPATIBLE_BASE_URL: optional.pipe(z.url({ protocol: /^https$/ }).optional()),
  OPENAI_COMPATIBLE_RESPONSE_FORMAT: z.enum(["json_schema", "json_object"]).default("json_schema"),
  OPENAI_COMPATIBLE_TOKEN_FIELD: z.enum(["max_tokens", "max_completion_tokens"]).default("max_tokens"),
  OPENAI_COMPATIBLE_REASONING_EFFORT: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.enum(["none", "low", "medium", "high"]).optional(),
  ),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(100).max(120_000).default(60_000),
  AI_MAX_RETRIES: z.coerce.number().int().min(0).max(2).default(2),
  AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(256).max(16_384).default(4096),
  ALLOW_CUSTOM_SYNTHETIC_RESUMES: z.enum(["true", "false"]).default("false").transform(value => value === "true"),
  RESUME_MAX_FILES: z.coerce.number().int().min(1).max(20).default(20),
  RESUME_MAX_FILE_MIB: z.coerce.number().int().min(1).max(10).default(10),
  RESUME_MAX_BATCH_MIB: z.coerce.number().int().min(1).max(100).default(100),
  RESUME_MAX_CONCURRENT: z.coerce.number().int().min(1).max(2).default(2),
  EVIDENCE_MAX_CONCURRENT: z.coerce.number().int().min(1).max(2).default(2),
  RESUME_MAX_TEXT_CHARS: z.coerce.number().int().min(1000).max(60_000).default(36_000),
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
