import { existsSync } from "node:fs";
import { resolve } from "node:path";
import dotenv from "dotenv";

/**
 * Carrega o `.env` da pasta atual e, como alternativa, o da raiz do
 * monorepo (os scripts `npm run ... --workspace @petflow/api` rodam
 * dentro de `apps/api`). Variáveis já definidas no ambiente nunca são
 * sobrescritas — mesmo comportamento do worker.
 */
for (const path of [resolve(process.cwd(), ".env"), resolve(process.cwd(), "../../.env")]) {
  if (existsSync(path)) {
    dotenv.config({ path });
  }
}
