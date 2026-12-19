import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { readEnv } from "@/lib/env";
import { cookieOptions, isTrustedOrigin, secretDigest } from "./credentials";
import { createSession, findSession } from "./store";
import { db } from "@/lib/db/client";

function cookieName() {
  return readEnv().APP_ORIGIN.startsWith("https://") ? "__Host-talentlens" : "talentlens";
}

export async function trustedMutation() {
  return isTrustedOrigin((await headers()).get("origin"), readEnv().APP_ORIGIN);
}

export async function currentSession() {
  return findSession((await cookies()).get(cookieName())?.value);
}

export async function requireWorkspace() {
  const session = await currentSession();
  if (!session) redirect("/login");
  return session;
}

export async function startSession(userId: string, workspaceId: string) {
  const token = await createSession(userId, workspaceId);
  (await cookies()).set(cookieName(), token, cookieOptions(readEnv().APP_ORIGIN));
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(cookieName())?.value;
  if (token) {
    await db().session.deleteMany({ where: { tokenHash: secretDigest(token, readEnv().AUTH_SECRET) } });
  }
  jar.set(cookieName(), "", { ...cookieOptions(readEnv().APP_ORIGIN), maxAge: 0 });
}
