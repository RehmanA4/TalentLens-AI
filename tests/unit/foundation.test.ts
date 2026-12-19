import { describe, expect, it } from "vitest";
import { readEnv } from "@/lib/env";
import { databaseConfig } from "@/lib/db/client";
import { cookieOptions, hashPassword, isTrustedOrigin, opaqueToken, secretDigest, verifyPassword } from "@/lib/auth/credentials";
import { healthResponse } from "@/lib/health";

const env = {
  DATABASE_URL: "postgresql://test:placeholder@127.0.0.1:5433/test",
  APP_ORIGIN: "http://localhost:3000",
  AUTH_SECRET: "x".repeat(40),
};

describe("server configuration", () => {
  it("supports local and hosted Postgres without AI credentials", () => {
    expect(readEnv(env).AI_PROVIDER).toBe("fixture");
    const config = databaseConfig("postgresql://host.example/db?sslmode=require");
    expect(config).toMatchObject({ connectionString: "postgresql://host.example/db?sslmode=require", max: 5, connectionTimeoutMillis: 2500 });
  });
  it("reports variable names without leaking rejected values", () => {
    expect(() => readEnv({ ...env, DATABASE_URL: "bad:private-value" })).toThrow("Invalid server configuration: DATABASE_URL");
    expect(() => readEnv({ ...env, APP_ORIGIN: "http://public.example" })).toThrow("APP_ORIGIN");
    expect(() => readEnv({ ...env, APP_DATA_MODE: "synthetic_demo", GEMINI_API_KEY: "secret" })).toThrow("APP_DATA_MODE");
  });
  it("normalizes the hyphenated OpenAI-compatible provider name", () => {
    expect(readEnv({ ...env, AI_PROVIDER: "openai-compatible" }).AI_PROVIDER).toBe("openai_compatible");
    expect(() => readEnv({ ...env, APP_DATA_MODE: "synthetic_demo", AI_PROVIDER: "openai-compatible" })).toThrow("APP_DATA_MODE");
  });
});

describe("sessions", () => {
  it("hashes passwords with per-account salts and verifies credentials", async () => {
    const first = await hashPassword("demo-strong-password");
    expect(first).not.toBe(await hashPassword("demo-strong-password"));
    expect(await verifyPassword("demo-strong-password", first)).toBe(true);
    expect(await verifyPassword("incorrect", first)).toBe(false);
    expect(await verifyPassword("demo-strong-password", null)).toBe(false);
  });
  it("uses opaque cookie tokens, HTTPS cookie protections, and strict origins", () => {
    const token = opaqueToken();
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(secretDigest(token, env.AUTH_SECRET)).not.toContain(token);
    expect(cookieOptions("https://demo.example")).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", path: "/" });
    expect(isTrustedOrigin(null, env.APP_ORIGIN)).toBe(false);
    expect(isTrustedOrigin("http://localhost:3001", env.APP_ORIGIN)).toBe(false);
  });
});

it("reports genuine health and suppresses database failure details", async () => {
  const healthy = await healthResponse(async () => 1);
  expect(healthy.status).toBe(200);
  expect(await healthy.json()).toMatchObject({ status: "healthy", database: "connected" });
  const failed = await healthResponse(async () => { throw new Error("hidden connection URL"); });
  expect(failed.status).toBe(503);
  expect(failed.headers.get("cache-control")).toBe("no-store");
  expect(await failed.text()).not.toContain("hidden connection URL");
});
