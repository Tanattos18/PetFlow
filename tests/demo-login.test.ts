import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { createTestApp, resetDatabase, sessionCookieFrom } from "./helpers/app";
import type { PrismaService } from "../apps/api/src/prisma/prisma.module";
import { env } from "../apps/api/src/config/env";

let app: INestApplication;
let prisma: PrismaService;

const mutableEnv = env as { -readonly [K in keyof typeof env]: (typeof env)[K] };
const original = {
  enabled: env.DEMO_AUTOLOGIN_ENABLED,
  email: env.DEMO_AUTOLOGIN_EMAIL,
  nodeEnv: env.NODE_ENV,
};

beforeAll(async () => {
  const created = await createTestApp();
  app = created.app;
  prisma = created.prisma;
  await resetDatabase(prisma);

  const company = await prisma.company.create({ data: { name: "Demo", slug: "demo-login" } });
  await prisma.user.create({
    data: {
      companyId: company.id,
      name: "Admin Demo",
      email: "admin@demo-login.test",
      passwordHash: "x",
      role: "ADMIN",
    },
  });
});

afterEach(() => {
  mutableEnv.DEMO_AUTOLOGIN_ENABLED = original.enabled;
  mutableEnv.DEMO_AUTOLOGIN_EMAIL = original.email;
  mutableEnv.NODE_ENV = original.nodeEnv;
});

afterAll(async () => {
  await app.close();
});

describe("GET /api/auth/demo-login", () => {
  it("desligada por padrão: 404 e nenhuma sessão criada", async () => {
    const response = await request(app.getHttpServer()).get("/api/auth/demo-login");
    expect(response.status).toBe(404);
    expect(response.headers["set-cookie"]).toBeUndefined();
  });

  it("ligada: cria a sessão do usuário de demonstração e redireciona ao painel", async () => {
    mutableEnv.DEMO_AUTOLOGIN_ENABLED = true;
    mutableEnv.DEMO_AUTOLOGIN_EMAIL = "admin@demo-login.test";

    const response = await request(app.getHttpServer()).get("/api/auth/demo-login");
    expect(response.status).toBe(302);
    expect(response.headers.location).toBe("/");

    const me = await request(app.getHttpServer())
      .get("/api/auth/me")
      .set("Cookie", sessionCookieFrom(response));
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe("admin@demo-login.test");
  });

  it("nunca funciona em produção", async () => {
    mutableEnv.DEMO_AUTOLOGIN_ENABLED = true;
    mutableEnv.DEMO_AUTOLOGIN_EMAIL = "admin@demo-login.test";
    mutableEnv.NODE_ENV = "production";

    const response = await request(app.getHttpServer()).get("/api/auth/demo-login");
    expect(response.status).toBe(404);
  });

  it("usuário de demonstração inexistente: 404 com orientação", async () => {
    mutableEnv.DEMO_AUTOLOGIN_ENABLED = true;
    mutableEnv.DEMO_AUTOLOGIN_EMAIL = "ninguem@demo-login.test";

    const response = await request(app.getHttpServer()).get("/api/auth/demo-login");
    expect(response.status).toBe(404);
    expect(response.body.message).toContain("preparar-demonstracao");
  });
});
