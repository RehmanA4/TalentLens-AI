import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);
const saltPattern = /^[0-9a-f]{32}$/;
const hashPattern = /^[0-9a-f]{128}$/;
export const sessionSeconds = 8 * 60 * 60;

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const key = await derive(password, salt, 64) as Buffer;
  return `${salt}:${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored?: string | null) {
  const [salt, expected] = stored?.split(":") ?? [];
  const valid = saltPattern.test(salt ?? "") && hashPattern.test(expected ?? "");
  const key = await derive(password, valid ? salt : "0".repeat(32), 64) as Buffer;
  const matched = timingSafeEqual(key, Buffer.from(valid ? expected : "0".repeat(128), "hex"));
  return valid && matched;
}

export function opaqueToken() {
  return randomBytes(32).toString("base64url");
}

export function secretDigest(value: string, secret: string) {
  return createHmac("sha256", secret).update(value).digest("hex");
}

export function cookieOptions(origin: string) {
  return { httpOnly: true, sameSite: "lax" as const, secure: origin.startsWith("https://"), path: "/", maxAge: sessionSeconds };
}

export function isTrustedOrigin(origin: string | null, expected: string) {
  return origin === expected;
}
