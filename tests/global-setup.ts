import "dotenv/config";
import { execSync } from "node:child_process";

export async function setup(): Promise<void> {
  process.env.NODE_ENV = "test";

  const base = process.env.DATABASE_URL;
  if (!base) {
    throw new Error("DATABASE_URL ausente no ambiente para os testes.");
  }

  // Mesmo critério de tests/setup-env.ts: <banco do .env>_test.
  const testUrl = base.replace(
    /(postgresql:\/\/[^/]+\/)([^?]+?)(?:_test)?(\?[\s\S]*)?$/,
    (_match, prefix: string, name: string, query?: string) =>
      `${prefix}${name}_test${query ?? ""}`,
  );

  process.env.DATABASE_URL = testUrl;

  execSync("npx prisma migrate deploy --schema database/prisma/schema.prisma", {
    stdio: "inherit",
    env: process.env,
  });

  console.log(`Banco de teste pronto: ${testUrl.replace(/:[^:@/]+@/, ":***@")}`);
}
