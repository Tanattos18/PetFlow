import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import bcrypt from "bcryptjs";
import { createTestApp, resetDatabase, sessionCookieFrom } from "./helpers/app";
import type { PrismaService } from "../apps/api/src/prisma/prisma.module";

const PASSWORD = "SenhaForte123!";

let app: INestApplication;
let prisma: PrismaService;
let adminCookie: string;
let memberCookie: string;

// Dia de hoje no horário da loja (Brasil sem horário de verão desde 2019: -03:00).
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const todayStart = Date.parse(`${today}T00:00:00-03:00`);
const DAY = 86_400_000;

async function login(email: string): Promise<string> {
  const response = await request(app.getHttpServer()).post("/api/auth/login").send({ email, password: PASSWORD });
  if (response.status !== 200) throw new Error(`Login falhou para ${email}: ${response.status}`);
  return sessionCookieFrom(response);
}

beforeAll(async () => {
  const created = await createTestApp();
  app = created.app;
  prisma = created.prisma;
  await resetDatabase(prisma);

  const company = await prisma.company.create({ data: { name: "Painel A", slug: "painel-a" } });
  const other = await prisma.company.create({ data: { name: "Painel B", slug: "painel-b" } });
  const passwordHash = await bcrypt.hash(PASSWORD, 4);
  const admin = await prisma.user.create({
    data: { companyId: company.id, name: "Dona", email: "dona@painel.test", passwordHash, role: "ADMIN" },
  });
  const member = await prisma.user.create({
    data: { companyId: company.id, name: "Caixa", email: "caixa@painel.test", passwordHash, role: "MEMBER" },
  });
  const otherAdmin = await prisma.user.create({
    data: { companyId: other.id, name: "Outro", email: "outro@painel.test", passwordHash, role: "ADMIN" },
  });

  let seq = 0;
  const sale = (companyId: string, userId: string, total: string, createdAt: Date, status: "COMPLETED" | "CANCELLED" = "COMPLETED") =>
    prisma.sale.create({
      data: {
        companyId,
        createdByUserId: userId,
        receiptCode: `PNL-${++seq}`,
        subtotal: total,
        total,
        paymentMethod: "CASH",
        status,
        createdAt,
      },
    });

  await sale(company.id, admin.id, "10.00", new Date(todayStart + 60_000));
  await sale(company.id, member.id, "5.00", new Date(todayStart + 2 * 60_000));
  await sale(company.id, admin.id, "99.00", new Date(todayStart + 3 * 60_000), "CANCELLED");
  // 23:30 de ontem no Brasil = 02:30 UTC de hoje: precisa contar em "ontem".
  await sale(company.id, member.id, "3.00", new Date(todayStart - 30 * 60_000));
  await sale(company.id, admin.id, "7.00", new Date(todayStart - 2 * DAY + 12 * 3_600_000));
  await sale(company.id, admin.id, "1000.00", new Date(todayStart - 20 * DAY));
  await sale(other.id, otherAdmin.id, "500.00", new Date(todayStart + 60_000));

  await prisma.cashSession.create({
    data: { companyId: company.id, initialAmount: "100.00", openedByUserId: admin.id },
  });

  adminCookie = await login("dona@painel.test");
  memberCookie = await login("caixa@painel.test");
});

afterAll(async () => {
  await app?.close();
});

describe("GET /api/reports/overview", () => {
  it("resume hoje, os dias no horário da loja, vendedores e últimas vendas", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/reports/overview?days=7")
      .set("Cookie", adminCookie);
    expect(response.status).toBe(200);
    const body = response.body;

    expect(body.today).toBe(today);
    expect(body.todaySales).toEqual({ count: 2, total: "15.00" });
    expect(body.periodSales).toEqual({ count: 4, total: "25.00" });

    expect(body.salesByDay).toHaveLength(7);
    expect(body.salesByDay[6]).toMatchObject({ day: today, count: 2, total: "15.00" });
    expect(body.salesByDay[5]).toMatchObject({ count: 1, total: "3.00" });
    expect(body.salesByDay[4]).toMatchObject({ count: 1, total: "7.00" });
    expect(body.salesByDay[3]).toMatchObject({ count: 0, total: "0.00" });

    expect(body.salesBySeller).toEqual([
      expect.objectContaining({ name: "Dona", count: 2, total: "17.00", todayCount: 1, todayTotal: "10.00" }),
      expect.objectContaining({ name: "Caixa", count: 2, total: "8.00", todayCount: 1, todayTotal: "5.00" }),
    ]);

    expect(body.latestSales.map((sale: { total: string }) => sale.total)).toEqual([
      "5.00",
      "10.00",
      "3.00",
      "7.00",
      "1000.00",
    ]);
    expect(body.latestSales[0]).toMatchObject({ seller: "Caixa", paymentLabel: "Dinheiro" });

    expect(body.cash).toMatchObject({ open: true, openedBy: "Dona", expectedBalance: "100.00" });
  });

  it("30 dias por padrão inclui a venda antiga", async () => {
    const response = await request(app.getHttpServer()).get("/api/reports/overview").set("Cookie", memberCookie);
    expect(response.status).toBe(200);
    expect(response.body.salesByDay).toHaveLength(30);
    expect(response.body.periodSales).toEqual({ count: 5, total: "1025.00" });
  });

  it("valida o período e exige sessão", async () => {
    const invalid = await request(app.getHttpServer()).get("/api/reports/overview?days=0").set("Cookie", adminCookie);
    expect(invalid.status).toBe(400);
    const anonymous = await request(app.getHttpServer()).get("/api/reports/overview");
    expect(anonymous.status).toBe(401);
  });
});
