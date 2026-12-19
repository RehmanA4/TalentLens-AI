"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { readEnv } from "@/lib/env";
import { sessionSeconds, verifyPassword } from "./credentials";
import { allowAttempt, createOwner } from "./store";
import { currentSession, endSession, startSession, trustedMutation } from "./session";

const credentials = z.object({ email: z.email().max(254).transform((value) => value.toLowerCase()), password: z.string().min(1).max(128) });
const genericError = "Sign-in is temporarily unavailable. Try again in a moment.";

export async function login(_previous: string, form: FormData) {
  if (!(await trustedMutation())) return "Reload the page and try again.";
  const input = credentials.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!input.success) return "Enter a valid email and password.";
  try {
    if (!(await allowAttempt("login", "global", 60_000, 120))) return genericError;
    if (!(await allowAttempt("login", input.data.email, 15 * 60_000, 10))) {
      return "Too many attempts. Try again after the current 15-minute window.";
    }
    const user = await db().user.findUnique({
      where: { email: input.data.email },
      select: {
        id: true, passwordHash: true,
        memberships: { where: { workspace: { expiresAt: null } }, orderBy: { workspaceId: "asc" }, take: 1 },
      },
    });
    const verified = await verifyPassword(input.data.password, user?.passwordHash);
    if (!verified || !user?.memberships[0]) return "Email or password is incorrect.";
    await startSession(user.id, user.memberships[0].workspaceId);
  } catch {
    return genericError;
  }
  redirect("/dashboard");
}

export async function logout() {
  if (!(await trustedMutation())) redirect("/dashboard");
  await endSession();
  redirect("/login");
}

export async function openDemo() {
  if (!(await trustedMutation()) || readEnv().APP_DATA_MODE !== "synthetic_demo") redirect("/login");
  if (await currentSession()) redirect("/dashboard");
  if (!(await allowAttempt("demo", "global", 60 * 60_000, 30))) redirect("/login?reason=demo-limit");
  const owner = await createOwner({
    name: "Demo Recruiter", workspace: "Demo Workspace", expiresAt: new Date(Date.now() + sessionSeconds * 1000),
  });
  await startSession(owner.userId, owner.workspaceId);
  redirect("/dashboard");
}
