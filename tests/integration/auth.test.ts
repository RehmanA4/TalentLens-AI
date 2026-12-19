import { afterAll, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db/client";
import { createOwner, createSession, findSession } from "@/lib/auth/store";

const owners: { userId: string; workspaceId: string }[] = [];

afterAll(async () => {
  await db().workspace.deleteMany({ where: { id: { in: owners.map((item) => item.workspaceId) } } });
  await db().user.deleteMany({ where: { id: { in: owners.map((item) => item.userId) } } });
  await db().$disconnect();
});

it("enforces workspace membership, expiration, and revocation in PostgreSQL", async () => {
  const first = await createOwner({ name: "Test owner", workspace: "First test workspace" });
  owners.push(first);
  const second = await createOwner({ name: "Expired test owner", workspace: "Expired test workspace", expiresAt: new Date(0) });
  owners.push(second);
  const token = await createSession(first.userId, first.workspaceId);
  expect(await findSession(token)).toMatchObject({ role: "OWNER", workspace: { id: first.workspaceId } });
  await expect(createSession(first.userId, second.workspaceId)).rejects.toMatchObject({ code: "P2003" });
  expect(await findSession(await createSession(second.userId, second.workspaceId))).toBeNull();
  expect(await findSession(randomUUID())).toBeNull();
  await db().workspaceMember.delete({ where: { workspaceId_userId: { workspaceId: first.workspaceId, userId: first.userId } } });
  expect(await findSession(token)).toBeNull();
});
