import { db } from "@/lib/db/client";
import { healthResponse } from "@/lib/health";

export const dynamic = "force-dynamic";

export async function GET() {
  return healthResponse(() => db().$queryRaw`SELECT 1`);
}
