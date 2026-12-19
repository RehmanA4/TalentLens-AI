import { randomUUID } from "node:crypto";
import { db } from "@/lib/db/client";
import { readEnv } from "@/lib/env";
import { hashPassword, opaqueToken, secretDigest, sessionSeconds } from "./credentials";

export async function createOwner(input: { email?: string; password?: string; name: string; workspace: string; expiresAt?: Date }) {
  const passwordHash = input.password ? await hashPassword(input.password) : null;
  return db().$transaction(async (tx) => {
    const user = await tx.user.create({ data: { email: input.email ?? `${randomUUID()}@demo.invalid`, name: input.name, passwordHash } });
    const workspace = await tx.workspace.create({
      data: { name: input.workspace, expiresAt: input.expiresAt, members: { create: { userId: user.id, role: "OWNER" } } },
    });
    return { userId: user.id, workspaceId: workspace.id };
  });
}

export async function createSession(userId: string, workspaceId: string) {
  const token = opaqueToken();
  await db().session.create({
    data: {
      tokenHash: secretDigest(token, readEnv().AUTH_SECRET),
      userId, workspaceId,
      expiresAt: new Date(Date.now() + sessionSeconds * 1000),
    },
  });
  return token;
}

export async function findSession(token?: string) {
  if (!token || !/^[\w-]{43}$/.test(token)) return null;
  const now = new Date();
  const record = await db().session.findFirst({
    where: {
      tokenHash: secretDigest(token, readEnv().AUTH_SECRET),
      expiresAt: { gt: now },
      membership: { workspace: { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } },
    },
    select: { membership: { select: {
      role: true,
      workspace: { select: { id: true, name: true, blindMode: true } },
      user: { select: { id: true, name: true, email: true } },
    } } },
  });
  return record?.membership ?? null;
}

export async function allowAttempt(scope: string, subject: string, windowMs: number, limit: number) {
  const window = Math.floor(Date.now() / windowMs);
  const key = secretDigest(`${scope}:${window}:${subject}`, readEnv().AUTH_SECRET);
  const expiresAt = new Date((window + 1) * windowMs);
  const [row] = await db().$queryRaw<{ count: number }[]>`
    INSERT INTO "RateWindow" ("key", "count", "expiresAt") VALUES (${key}, 1, ${expiresAt})
    ON CONFLICT ("key") DO UPDATE SET "count" = "RateWindow"."count" + 1
    WHERE "RateWindow"."count" < ${limit}
    RETURNING "count"`;
  return Boolean(row);
}
