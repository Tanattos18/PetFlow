import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import bcrypt from "bcryptjs";
import { createTestApp, resetDatabase, sessionCookieFrom } from "./helpers/app";
import type { PrismaService } from "../apps/api/src/prisma/prisma.module";

const PASSWORD = "SenhaForte123!";

let app: INestApplication;
let prisma: PrismaService;
let admin: string;
let member: string;
let adminB: string;
let racaoId: string;
let petiscoId: string;
let inativoId: string;
let produtoBId: string;

async function login(email: string) {
  const response = await request(app.getHttpServer())
    .post("/api/auth/login")
    .send({ email, password: PASSWORD });
  return sessionCookieFrom(response);
}

async function stockOf(id: string) {
  return (await prisma.product.findUniqueOrThrow({ where: { id } })).stockQuantity.toFixed(3);
}

beforeAll(async () => {
  const created = await createTestApp();
  app = created.app;
  prisma = created.prisma;
  await resetDatabase(prisma);

  const companyA = await prisma.company.create({ data: { name: "Leitor A", slug: "leitor-a" } });
  const companyB = await prisma.company.create({ data: { name: "Leitor B", slug: "leitor-b" } });
  const hash = await bcrypt.hash(PASSWORD, 4);
  await prisma.user.createMany({
    data: [
      { companyId: companyA.id, name: "Admin", email: "admin@leitor-a.test", passwordHash: hash, role: "ADMIN" },
      { companyId: companyA.id, name: "Caixa", email: "caixa@leitor-a.test", passwordHash: hash, role: "MEMBER" },
      { companyId: companyB.id, name: "Admin B", email: "admin@leitor-b.test", passwordHash: hash, role: "ADMIN" },
    ],
  });

  racaoId = (await prisma.product.create({
    data: { companyId: companyA.id, name: "Ração 15kg", barcode: "7891000000001", sku: "RAC-15", salePrice: "150", stockQuantity: "5" },
  })).id;
  petiscoId = (await prisma.product.create({
    data: { companyId: companyA.id, name: "Petisco", barcode: "7891000000002", salePrice: "9.90", stockQuantity: "0" },
  })).id;
  inativoId = (await prisma.product.create({
    data: { companyId: companyA.id, name: "Antigo", barcode: "7891000000003", salePrice: "1", status: "INACTIVE" },
  })).id;
  produtoBId = (await prisma.product.create({
    data: { companyId: companyB.id, name: "Ração B", barcode: "7891000000009", salePrice: "10" },
  })).id;

  admin = await login("admin@leitor-a.test");
  member = await login("caixa@leitor-a.test");
  adminB = await login("admin@leitor-b.test");
});

afterAll(async () => {
  await app.close();
});

describe("GET /api/products/lookup", () => {
  it("acha pelo código de barras exato e pelo SKU (sem diferenciar maiúsculas)", async () => {
    const byBarcode = await request(app.getHttpServer())
      .get("/api/products/lookup?code=%207891000000001%20")
      .set("Cookie", member);
    expect(byBarcode.status).toBe(200);
    expect(byBarcode.body.id).toBe(racaoId);
    expect(byBarcode.body.salePrice).toBe("150.00");

    const bySku = await request(app.getHttpServer())
      .get("/api/products/lookup?code=rac-15")
      .set("Cookie", member);
    expect(bySku.body.id).toBe(racaoId);
  });

  it("não acha por pedaço do código, devolve inativo e isola empresas", async () => {
    const partial = await request(app.getHttpServer())
      .get("/api/products/lookup?code=789100000000")
      .set("Cookie", admin);
    expect(partial.status).toBe(404);
    expect(partial.body.message).toBe("Produto não cadastrado");

    const inactive = await request(app.getHttpServer())
      .get("/api/products/lookup?code=7891000000003")
      .set("Cookie", admin);
    expect(inactive.status).toBe(200);
    expect(inactive.body.status).toBe("INACTIVE");

    const foreign = await request(app.getHttpServer())
      .get("/api/products/lookup?code=7891000000009")
      .set("Cookie", admin);
    expect(foreign.status).toBe(404);

    const empty = await request(app.getHttpServer())
      .get("/api/products/lookup?code=")
      .set("Cookie", admin);
    expect(empty.status).toBe(400);
  });

  it("exige login", async () => {
    const response = await request(app.getHttpServer()).get("/api/products/lookup?code=7891000000001");
    expect(response.status).toBe(401);
  });
});

describe("POST /api/stock/entries/batch", () => {
  it("dá entrada na nota inteira somando códigos repetidos", async () => {
    const before = Number(await stockOf(racaoId));
    const response = await request(app.getHttpServer())
      .post("/api/stock/entries/batch")
      .set("Cookie", member)
      .send({
        items: [
          { productId: racaoId, quantity: "2" },
          { productId: petiscoId, quantity: "10" },
          { productId: racaoId, quantity: "1" },
        ],
        reference: "NF 123",
      });
    expect(response.status).toBe(201);
    expect(response.body.products).toBe(2);
    expect(Number(await stockOf(racaoId))).toBe(before + 3);
    expect(await stockOf(petiscoId)).toBe("10.000");

    const movements = await prisma.stockMovement.findMany({ where: { reference: "NF 123" } });
    expect(movements).toHaveLength(2);
    expect(movements.every((movement) => movement.type === "IN")).toBe(true);
  });

  it("produto inativo ou de outra empresa cancela a entrada inteira", async () => {
    const before = await stockOf(racaoId);

    const inactive = await request(app.getHttpServer())
      .post("/api/stock/entries/batch")
      .set("Cookie", admin)
      .send({ items: [{ productId: racaoId, quantity: "1" }, { productId: inativoId, quantity: "1" }] });
    expect(inactive.status).toBe(400);

    const foreign = await request(app.getHttpServer())
      .post("/api/stock/entries/batch")
      .set("Cookie", adminB)
      .send({ items: [{ productId: racaoId, quantity: "1" }, { productId: produtoBId, quantity: "1" }] });
    expect(foreign.status).toBe(404);

    expect(await stockOf(racaoId)).toBe(before);
  });

  it("valida lista vazia e quantidade", async () => {
    const empty = await request(app.getHttpServer())
      .post("/api/stock/entries/batch")
      .set("Cookie", admin)
      .send({ items: [] });
    expect(empty.status).toBe(400);

    const zero = await request(app.getHttpServer())
      .post("/api/stock/entries/batch")
      .set("Cookie", admin)
      .send({ items: [{ productId: racaoId, quantity: "0" }] });
    expect(zero.status).toBe(400);
  });
});
