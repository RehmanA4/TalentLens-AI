import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { readEnv } from "@/lib/env";

export function databaseConfig(connectionString: string) {
  return { connectionString, max: 5, connectionTimeoutMillis: 2500, query_timeout: 4500 };
}

const globalDatabase = globalThis as typeof globalThis & { talentLensDatabase?: PrismaClient };

export function db() {
  if (!globalDatabase.talentLensDatabase) {
    globalDatabase.talentLensDatabase = new PrismaClient({
      adapter: new PrismaPg(databaseConfig(readEnv().DATABASE_URL)),
    });
  }
  return globalDatabase.talentLensDatabase;
}
