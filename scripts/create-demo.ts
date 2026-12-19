import "dotenv/config";
import { z } from "zod";
import { createOwner } from "../src/lib/auth/store";
import { db } from "../src/lib/db/client";

const input = z.object({
  email: z.email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(12).max(128),
}).safeParse({ email: process.env.TALENTLENS_DEMO_EMAIL, password: process.env.TALENTLENS_DEMO_PASSWORD });

if (!input.success) {
  console.error("Set TALENTLENS_DEMO_EMAIL and a TALENTLENS_DEMO_PASSWORD of 12–128 characters.");
  process.exitCode = 1;
} else {
  try {
    await createOwner({ ...input.data, name: "Demo Recruiter", workspace: "Harborlight Recruiting" });
    console.log("Created a local demonstration account and its empty workspace.");
  } catch {
    console.error("Account creation failed. Check database connectivity and whether the email already exists.");
    process.exitCode = 1;
  } finally {
    await db().$disconnect();
  }
}
