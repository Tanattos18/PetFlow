import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import bcrypt from "bcryptjs";
import { createTestApp, resetDatabase, sessionCookieFrom } from "./helpers/app";
import type { PrismaService } from "../apps/api/src/prisma/prisma.module";

const PASSWORD = "SenhaForte123!";
const OFFSET = -180;

let app: INestApplication;
let prisma: PrismaService;

let companyAId: string;
let adminA: string;
let memberA: string;
let adminB: string;
let groomer1Id: string;
let groomer2Id: string;
let inactiveUserId: string;

let anaId: string;
let brunoId: string;
let rexId: string;
let lunaId: string;
let bathId: string;
let groomId: string;
let inactiveServiceId: string;
let shampooId: string;
let serviceBId: string;

let slot = 0;

function localDate(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

/** Horários únicos (1h de distância) para não colidir entre testes. */
function nextSlot(): string {
  slot += 1;
  const day = 3 + Math.floor((slot - 1) / 12);
  const hour = 8 + ((slot - 1) % 12);
  return `${localDate(day)}T${String(hour).padStart(2, "0")}:00`;
}

async function login(email: string): Promise<string> {
  const response = await request(app.getHttpServer())
    .post("/api/auth/login")
    .send({ email, password: PASSWORD });
  if (response.status !== 200) throw new Error(`Login falhou: ${email}`);
  return sessionCookieFrom(response);
}

async function createUser(companyId: string, name: string, email: string, role: "ADMIN" | "MEMBER" = "MEMBER", status: "ACTIVE" | "INACTIVE" = "ACTIVE") {
  return prisma.user.create({
    data: {
      companyId,
      name,
      email,
      role,
      status,
      passwordHash: await bcrypt.hash(PASSWORD, 4),
    },
  });
}

async function createAppointment(overrides: Record<string, unknown> = {}, cookie = adminA) {
  const response = await request(app.getHttpServer())
    .post("/api/appointments")
    .set("Cookie", cookie)
    .send({
      clientId: anaId,
      petId: rexId,
      serviceId: bathId,
      startLocal: nextSlot(),
      utcOffsetMinutes: OFFSET,
      durationMinutes: 45,
      ...overrides,
    });
  if (response.status !== 201) {
    throw new Error(`Agendamento falhou: ${response.status} ${JSON.stringify(response.body)}`);
  }
  return response.body as { id: string; startLocal: string; [key: string]: unknown };
}

function setStatus(id: string, status: string, cookie = adminA) {
  return request(app.getHttpServer())
    .patch(`/api/appointments/${id}/status`)
    .set("Cookie", cookie)
    .send({ status });
}

function sell(body: Record<string, unknown>, cookie = adminA) {
  return request(app.getHttpServer())
    .post("/api/sales")
    .set("Cookie", cookie)
    .send({ paymentMethod: "PIX", ...body });
}

async function stockOf(productId: string) {
  const product = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
  return product.stockQuantity.toFixed(3);
}

async function approvedTemplate(name: string, body: string) {
  const created = await request(app.getHttpServer())
    .post("/api/whatsapp/templates")
    .set("Cookie", adminA)
    .send({ name, body });
  if (created.status !== 201) throw new Error(`Template falhou: ${created.status}`);
  await request(app.getHttpServer())
    .patch(`/api/whatsapp/templates/${created.body.id}`)
    .set("Cookie", adminA)
    .send({ approval: "APPROVED" });
  return created.body.id as string;
}

beforeAll(async () => {
  const created = await createTestApp();
  app = created.app;
  prisma = created.prisma;
  await resetDatabase(prisma);

  const companyA = await prisma.company.create({ data: { name: "Pet A", slug: "etapa10-a" } });
  const companyB = await prisma.company.create({ data: { name: "Pet B", slug: "etapa10-b" } });
  companyAId = companyA.id;

  await createUser(companyA.id, "Admin A", "admin@e10-a.test", "ADMIN");
  await createUser(companyA.id, "Membro A", "membro@e10-a.test");
  groomer1Id = (await createUser(companyA.id, "Tosadora Carla", "carla@e10-a.test")).id;
  groomer2Id = (await createUser(companyA.id, "Tosador Diego", "diego@e10-a.test")).id;
  inactiveUserId = (await createUser(companyA.id, "Ex-funcionário", "ex@e10-a.test", "MEMBER", "INACTIVE")).id;
  await createUser(companyB.id, "Admin B", "admin@e10-b.test", "ADMIN");

  const ana = await prisma.client.create({
    data: { companyId: companyA.id, name: "Ana", nameKey: "ana", phone: "11999998888" },
  });
  anaId = ana.id;
  const bruno = await prisma.client.create({
    data: { companyId: companyA.id, name: "Bruno", nameKey: "bruno", phone: "11988887777" },
  });
  brunoId = bruno.id;
  rexId = (await prisma.pet.create({
    data: { companyId: companyA.id, clientId: ana.id, name: "Rex", species: "DOG" },
  })).id;
  lunaId = (await prisma.pet.create({
    data: { companyId: companyA.id, clientId: bruno.id, name: "Luna", species: "CAT" },
  })).id;

  bathId = (await prisma.service.create({
    data: { companyId: companyA.id, name: "Banho", nameKey: "banho", price: "50.00", durationMinutes: 45 },
  })).id;
  groomId = (await prisma.service.create({
    data: { companyId: companyA.id, name: "Tosa", nameKey: "tosa", price: "40.00", durationMinutes: 30 },
  })).id;
  inactiveServiceId = (await prisma.service.create({
    data: { companyId: companyA.id, name: "Antigo", nameKey: "antigo", price: "10.00", status: "INACTIVE" },
  })).id;
  serviceBId = (await prisma.service.create({
    data: { companyId: companyB.id, name: "Banho B", nameKey: "banho b", price: "70.00" },
  })).id;
  shampooId = (await prisma.product.create({
    data: { companyId: companyA.id, name: "Shampoo", salePrice: "25.00", stockQuantity: "10" },
  })).id;

  adminA = await login("admin@e10-a.test");
  memberA = await login("membro@e10-a.test");
  adminB = await login("admin@e10-b.test");

  const cash = await request(app.getHttpServer())
    .post("/api/cash/sessions")
    .set("Cookie", adminA)
    .send({ initialAmount: "0" });
  if (cash.status !== 201) throw new Error(`Caixa falhou: ${cash.status}`);
  const cashB = await request(app.getHttpServer())
    .post("/api/cash/sessions")
    .set("Cookie", adminB)
    .send({ initialAmount: "0" });
  if (cashB.status !== 201) throw new Error(`Caixa B falhou: ${cashB.status}`);
});

afterAll(async () => {
  await app.close();
});

describe("Serviços no PDV", () => {
  it("vende produto e serviço avulso juntos; só o produto baixa estoque", async () => {
    const before = await stockOf(shampooId);
    const response = await sell({
      items: [
        { productId: shampooId, quantity: "2" },
        { kind: "SERVICE", serviceId: groomId, quantity: "1" },
      ],
      discount: "5.00",
    });
    expect(response.status).toBe(201);
    expect(response.body.subtotal).toBe("90.00");
    expect(response.body.total).toBe("85.00");
    const service = response.body.items.find((item: { kind: string }) => item.kind === "SERVICE");
    expect(service.productId).toBeNull();
    expect(service.serviceId).toBe(groomId);
    expect(service.productName).toBe("Tosa");
    expect(Number(before) - Number(await stockOf(shampooId))).toBe(2);

    const movement = await prisma.cashMovement.findFirstOrThrow({
      where: { saleId: response.body.id, origin: "SALE" },
    });
    expect(movement.amount.toFixed(2)).toBe("85.00");
    expect(movement.inCash).toBe(false);
  });

  it("formato antigo de item (só productId) continua funcionando", async () => {
    const response = await sell({ items: [{ productId: shampooId, quantity: "1" }] });
    expect(response.status).toBe(201);
    expect(response.body.items[0].kind).toBe("PRODUCT");
  });

  it("valida o item: serviço sem serviceId, misto, fracionado, inativo e de outra empresa", async () => {
    const noService = await sell({ items: [{ kind: "SERVICE", quantity: "1" }] });
    expect(noService.status).toBe(400);

    const mixed = await sell({
      items: [{ kind: "SERVICE", serviceId: bathId, productId: shampooId, quantity: "1" }],
    });
    expect(mixed.status).toBe(400);

    const fractional = await sell({ items: [{ kind: "SERVICE", serviceId: bathId, quantity: "1.5" }] });
    expect(fractional.status).toBe(400);

    const inactive = await sell({ items: [{ kind: "SERVICE", serviceId: inactiveServiceId, quantity: "1" }] });
    expect(inactive.status).toBe(400);

    const foreign = await sell({ items: [{ kind: "SERVICE", serviceId: serviceBId, quantity: "1" }] });
    expect(foreign.status).toBe(404);
  });

  it("cancelar venda com serviço devolve só o estoque do produto", async () => {
    const sale = await sell({
      items: [
        { productId: shampooId, quantity: "1" },
        { kind: "SERVICE", serviceId: bathId, quantity: "2" },
      ],
    });
    expect(sale.status).toBe(201);
    const before = await stockOf(shampooId);

    const cancel = await request(app.getHttpServer())
      .post(`/api/sales/${sale.body.id}/cancel`)
      .set("Cookie", adminA)
      .send({ reason: "Teste de cancelamento" });
    expect(cancel.status).toBe(201);
    expect(Number(await stockOf(shampooId)) - Number(before)).toBe(1);
  });
});

describe("Cobrança de agendamento", () => {
  it("cobra o agendamento: herda o cliente, conclui o atendimento e expõe a venda", async () => {
    const appointment = await createAppointment();
    const sale = await sell({
      items: [{ kind: "SERVICE", serviceId: bathId, appointmentId: appointment.id, quantity: "1" }],
    });
    expect(sale.status).toBe(201);
    expect(sale.body.client.id).toBe(anaId);
    expect(sale.body.total).toBe("50.00");

    const detail = await request(app.getHttpServer())
      .get(`/api/appointments/${appointment.id}`)
      .set("Cookie", adminA);
    expect(detail.body.status).toBe("COMPLETED");
    expect(detail.body.charge.receiptCode).toBe(sale.body.receiptCode);

    const again = await sell({
      items: [{ kind: "SERVICE", serviceId: bathId, appointmentId: appointment.id, quantity: "1" }],
    });
    expect(again.status).toBe(409);
    expect(again.body.message).toContain(sale.body.receiptCode);
  });

  it("depois de cancelar a venda o agendamento pode ser cobrado de novo", async () => {
    const appointment = await createAppointment();
    const item = { kind: "SERVICE", serviceId: bathId, appointmentId: appointment.id, quantity: "1" };
    const first = await sell({ items: [item] });
    await request(app.getHttpServer())
      .post(`/api/sales/${first.body.id}/cancel`)
      .set("Cookie", adminA)
      .send({ reason: "Cobrado errado" });
    const second = await sell({ items: [item] });
    expect(second.status).toBe(201);
  });

  it("recusa: outro cliente, serviço diferente, quantidade ≠ 1, duplicado, cancelado e de outra empresa", async () => {
    const appointment = await createAppointment();
    const base = { kind: "SERVICE", serviceId: bathId, appointmentId: appointment.id, quantity: "1" };

    expect((await sell({ items: [base], clientId: brunoId })).status).toBe(400);
    expect((await sell({ items: [{ ...base, serviceId: groomId }] })).status).toBe(400);
    expect((await sell({ items: [{ ...base, quantity: "2" }] })).status).toBe(400);
    expect((await sell({ items: [base, base] })).status).toBe(400);

    const cancelled = await createAppointment();
    await request(app.getHttpServer())
      .post(`/api/appointments/${cancelled.id}/cancel`)
      .set("Cookie", adminA)
      .send({ reason: "Cliente desistiu" });
    expect(
      (await sell({ items: [{ ...base, appointmentId: cancelled.id }] })).status,
    ).toBe(400);

    const foreign = await sell({ items: [base] }, adminB);
    expect(foreign.status).toBe(404);
  });

  it("agendamento cobrado não pode ser cancelado", async () => {
    const appointment = await createAppointment();
    await sell({
      items: [{ kind: "SERVICE", serviceId: bathId, appointmentId: appointment.id, quantity: "1" }],
    });
    const cancel = await request(app.getHttpServer())
      .post(`/api/appointments/${appointment.id}/cancel`)
      .set("Cookie", adminA)
      .send({ reason: "Tentativa" });
    expect(cancel.status).toBe(409);
  });
});

describe("Fluxo do atendimento e quadro do dia", () => {
  it("avança agendado → chegou → em atendimento → pronto → entregue com horários", async () => {
    const appointment = await createAppointment();
    const checkIn = await setStatus(appointment.id, "CHECKED_IN");
    expect(checkIn.status).toBe(200);
    expect(checkIn.body.checkedInAt).toBeTruthy();
    expect((await setStatus(appointment.id, "IN_PROGRESS")).status).toBe(200);
    const ready = await setStatus(appointment.id, "READY");
    expect(ready.status).toBe(200);
    expect(ready.body.readyAt).toBeTruthy();
    expect((await setStatus(appointment.id, "COMPLETED")).status).toBe(200);
  });

  it("não volta etapa e não marca falta depois da chegada", async () => {
    const appointment = await createAppointment();
    await setStatus(appointment.id, "IN_PROGRESS");
    expect((await setStatus(appointment.id, "CHECKED_IN")).status).toBe(409);
    expect((await setStatus(appointment.id, "IN_PROGRESS")).status).toBe(409);
    expect((await setStatus(appointment.id, "NO_SHOW")).status).toBe(409);
  });

  it("pet em atendimento continua ocupando o horário", async () => {
    const appointment = await createAppointment();
    await setStatus(appointment.id, "CHECKED_IN");
    const clash = await request(app.getHttpServer())
      .post("/api/appointments")
      .set("Cookie", adminA)
      .send({
        clientId: brunoId,
        petId: lunaId,
        serviceId: bathId,
        startLocal: appointment.startLocal,
        utcOffsetMinutes: OFFSET,
        durationMinutes: 30,
      });
    expect(clash.status).toBe(409);
  });

  it("quadro lista o dia sem cancelados e isola empresas", async () => {
    const startLocal = nextSlot();
    const day = startLocal.slice(0, 10);
    const active = await createAppointment({ startLocal });
    const cancelled = await createAppointment({ startLocal: `${day}T21:00` });
    await request(app.getHttpServer())
      .post(`/api/appointments/${cancelled.id}/cancel`)
      .set("Cookie", adminA)
      .send({ reason: "Desistiu" });

    const board = await request(app.getHttpServer())
      .get(`/api/appointments/board?day=${day}`)
      .set("Cookie", memberA);
    expect(board.status).toBe(200);
    const ids = board.body.items.map((item: { id: string }) => item.id);
    expect(ids).toContain(active.id);
    expect(ids).not.toContain(cancelled.id);

    const other = await request(app.getHttpServer())
      .get(`/api/appointments/board?day=${day}`)
      .set("Cookie", adminB);
    expect(other.body.items).toHaveLength(0);

    const invalid = await request(app.getHttpServer())
      .get("/api/appointments/board?day=amanha")
      .set("Cookie", adminA);
    expect(invalid.status).toBe(400);
  });
});

describe("Agenda por profissional", () => {
  it("lista só a equipe ativa da empresa", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/appointments/staff")
      .set("Cookie", memberA);
    expect(response.status).toBe(200);
    const ids = response.body.map((user: { id: string }) => user.id);
    expect(ids).toContain(groomer1Id);
    expect(ids).not.toContain(inactiveUserId);
  });

  it("profissionais diferentes podem atender no mesmo horário; o mesmo não", async () => {
    const startLocal = nextSlot();
    const first = await createAppointment({ startLocal, staffUserId: groomer1Id });
    expect(first.staff).toMatchObject({ id: groomer1Id });

    await createAppointment({ startLocal, staffUserId: groomer2Id, clientId: brunoId, petId: lunaId });

    const clash = await request(app.getHttpServer())
      .post("/api/appointments")
      .set("Cookie", adminA)
      .send({
        clientId: brunoId,
        petId: lunaId,
        serviceId: groomId,
        staffUserId: groomer1Id,
        startLocal,
        utcOffsetMinutes: OFFSET,
        durationMinutes: 30,
      });
    expect(clash.status).toBe(409);
    expect(clash.body.message).toContain("profissional");
  });

  it("trocar para um profissional ocupado é recusado; filtro por profissional funciona", async () => {
    const startLocal = nextSlot();
    await createAppointment({ startLocal, staffUserId: groomer1Id });
    const other = await createAppointment({ startLocal, staffUserId: groomer2Id, clientId: brunoId, petId: lunaId });

    const change = await request(app.getHttpServer())
      .patch(`/api/appointments/${other.id}`)
      .set("Cookie", adminA)
      .send({ staffUserId: groomer1Id });
    expect(change.status).toBe(409);

    const list = await request(app.getHttpServer())
      .get(`/api/appointments?staffUserId=${groomer2Id}&pageSize=100`)
      .set("Cookie", adminA);
    expect(list.body.items.every((item: { staffUserId: string }) => item.staffUserId === groomer2Id)).toBe(true);
  });

  it("recusa profissional inativo ou de outra empresa", async () => {
    const inactive = await request(app.getHttpServer())
      .post("/api/appointments")
      .set("Cookie", adminA)
      .send({
        clientId: anaId,
        serviceId: bathId,
        staffUserId: inactiveUserId,
        startLocal: nextSlot(),
        utcOffsetMinutes: OFFSET,
        durationMinutes: 30,
      });
    expect(inactive.status).toBe(400);

    const foreign = await request(app.getHttpServer())
      .post("/api/appointments")
      .set("Cookie", adminB)
      .send({
        clientId: anaId,
        serviceId: bathId,
        staffUserId: groomer1Id,
        startLocal: nextSlot(),
        utcOffsetMinutes: OFFSET,
        durationMinutes: 30,
      });
    expect(foreign.status).toBe(400);
  });
});

describe("Ficha do pet", () => {
  it("grava porte, microchip e alertas e busca pelo microchip", async () => {
    const update = await request(app.getHttpServer())
      .patch(`/api/pets/${rexId}`)
      .set("Cookie", memberA)
      .send({ size: "MEDIUM", microchip: "985112000123456", alerts: "Morde na pata" });
    expect(update.status).toBe(200);
    expect(update.body).toMatchObject({ size: "MEDIUM", microchip: "985112000123456", alerts: "Morde na pata" });

    const search = await request(app.getHttpServer())
      .get("/api/pets?search=98511200")
      .set("Cookie", adminA);
    expect(search.body.items.map((pet: { id: string }) => pet.id)).toEqual([rexId]);

    const invalid = await request(app.getHttpServer())
      .patch(`/api/pets/${rexId}`)
      .set("Cookie", adminA)
      .send({ size: "ENORME" });
    expect(invalid.status).toBe(400);
  });
});

describe("Carteira de saúde", () => {
  function addRecord(petId: string, body: Record<string, unknown>, cookie = memberA) {
    return request(app.getHttpServer())
      .post(`/api/pets/${petId}/health`)
      .set("Cookie", cookie)
      .send({ type: "VACCINE", utcOffsetMinutes: OFFSET, ...body });
  }

  it("registra, lista e valida datas", async () => {
    const created = await addRecord(rexId, {
      name: "V10",
      appliedOn: localDate(-360),
      nextDueOn: localDate(5),
    });
    expect(created.status).toBe(201);
    expect(created.body.createdBy.name).toBe("Membro A");

    const list = await request(app.getHttpServer())
      .get(`/api/pets/${rexId}/health`)
      .set("Cookie", adminA);
    expect(list.body.map((record: { id: string }) => record.id)).toContain(created.body.id);

    expect((await addRecord(rexId, { name: "V10", appliedOn: localDate(10) })).status).toBe(400);
    expect(
      (await addRecord(rexId, { name: "V10", appliedOn: localDate(-1), nextDueOn: localDate(-2) })).status,
    ).toBe(400);
    expect((await addRecord(rexId, { name: "X", appliedOn: localDate(-1) })).status).toBe(400);
  });

  it("lista de vencimentos mostra só a dose mais recente de cada item", async () => {
    const old = await addRecord(lunaId, {
      type: "DEWORMER",
      name: "Drontal",
      appliedOn: localDate(-100),
      nextDueOn: localDate(-10),
    });
    let due = await request(app.getHttpServer())
      .get(`/api/pet-health/due?days=30&today=${localDate(0)}`)
      .set("Cookie", adminA);
    const overdue = due.body.items.find((item: { id: string }) => item.id === old.body.id);
    expect(overdue.daysUntilDue).toBe(-10);
    expect(overdue.pet.client.name).toBe("Bruno");
    expect(due.body.overdue).toBeGreaterThanOrEqual(1);

    await addRecord(lunaId, {
      type: "DEWORMER",
      name: "drontal",
      appliedOn: localDate(0),
      nextDueOn: localDate(120),
    });
    due = await request(app.getHttpServer())
      .get(`/api/pet-health/due?days=30&today=${localDate(0)}`)
      .set("Cookie", adminA);
    expect(due.body.items.map((item: { id: string }) => item.id)).not.toContain(old.body.id);
  });

  it("isola empresas e só ADMIN exclui", async () => {
    const record = await addRecord(rexId, { type: "EXAM", name: "Hemograma", appliedOn: localDate(-2) });

    expect(
      (await request(app.getHttpServer()).get(`/api/pets/${rexId}/health`).set("Cookie", adminB)).status,
    ).toBe(404);
    expect(
      (await request(app.getHttpServer())
        .patch(`/api/pet-health/${record.body.id}`)
        .set("Cookie", adminB)
        .send({ notes: "x" })).status,
    ).toBe(404);
    const due = await request(app.getHttpServer()).get("/api/pet-health/due").set("Cookie", adminB);
    expect(due.body.items).toHaveLength(0);

    expect(
      (await request(app.getHttpServer()).delete(`/api/pet-health/${record.body.id}`).set("Cookie", memberA)).status,
    ).toBe(403);
    expect(
      (await request(app.getHttpServer()).delete(`/api/pet-health/${record.body.id}`).set("Cookie", adminA)).status,
    ).toBe(200);
  });
});

describe("Avisos no WhatsApp (pet pronto e lembrete de saúde)", () => {
  let readyTemplateId: string;
  let healthTemplateId: string;

  beforeAll(async () => {
    readyTemplateId = await approvedTemplate("pet_pronto", "Oi! {{1}} já está pronto ({{2}}). Pode vir buscar.");
    healthTemplateId = await approvedTemplate("lembrete_vacina", "{{1}} precisa da {{2}} em {{3}}.");
    const config = await request(app.getHttpServer())
      .put("/api/whatsapp/config")
      .set("Cookie", adminA)
      .send({ phoneNumberId: "123456", readyTemplateId, healthReminderTemplateId: healthTemplateId, healthReminderLeadDays: 3 });
    if (config.status !== 200) throw new Error(`Config falhou: ${JSON.stringify(config.body)}`);
    await request(app.getHttpServer())
      .put(`/api/whatsapp/consents/${anaId}`)
      .set("Cookie", adminA)
      .send({ status: "OPTED_IN", source: "MANUAL" });
  });

  it("config valida a quantidade de variáveis dos novos templates", async () => {
    const wrong = await request(app.getHttpServer())
      .put("/api/whatsapp/config")
      .set("Cookie", adminA)
      .send({ readyTemplateId: healthTemplateId });
    expect(wrong.status).toBe(400);
    expect(wrong.body.message).toContain("2 variáveis");

    const config = await request(app.getHttpServer()).get("/api/whatsapp/config").set("Cookie", adminA);
    expect(config.body).toMatchObject({ readyTemplateId, healthReminderTemplateId: healthTemplateId, healthReminderLeadDays: 3 });
  });

  it("marcar como pronto enfileira um único aviso e cancela o lembrete do agendamento", async () => {
    const appointment = await createAppointment();
    await setStatus(appointment.id, "CHECKED_IN");
    await setStatus(appointment.id, "READY");

    const messages = await prisma.whatsAppMessage.findMany({
      where: { companyId: companyAId, idempotencyKey: `appointment-ready:${appointment.id}` },
    });
    expect(messages).toHaveLength(1);
    expect(messages[0].origin).toBe("PET_READY");
    expect(messages[0].status).toBe("PENDING");
    expect(messages[0].variables).toEqual(["Rex", "Banho"]);
  });

  it("cliente sem consentimento não recebe aviso de pronto", async () => {
    const appointment = await createAppointment({ clientId: brunoId, petId: lunaId });
    await setStatus(appointment.id, "READY");
    const message = await prisma.whatsAppMessage.findFirst({
      where: { idempotencyKey: `appointment-ready:${appointment.id}` },
    });
    expect(message).toBeNull();
  });

  it("dose com próxima data agenda lembrete às 9h, N dias antes; nova dose cancela o anterior", async () => {
    const nextDueOn = localDate(20);
    const first = await request(app.getHttpServer())
      .post(`/api/pets/${rexId}/health`)
      .set("Cookie", adminA)
      .send({ type: "VACCINE", name: "Antirrábica", appliedOn: localDate(-345), nextDueOn, utcOffsetMinutes: OFFSET });
    expect(first.status).toBe(201);

    const reminder = await prisma.whatsAppMessage.findFirstOrThrow({
      where: { idempotencyKey: `health-reminder:${first.body.id}` },
    });
    expect(reminder.origin).toBe("HEALTH_REMINDER");
    const sendDay = new Date(`${nextDueOn}T00:00:00.000Z`);
    sendDay.setUTCDate(sendDay.getUTCDate() - 3);
    const expected = Date.parse(`${sendDay.toISOString().slice(0, 10)}T09:00:00.000Z`) - OFFSET * 60_000;
    expect(reminder.nextAttemptAt?.getTime()).toBe(expected);
    const [y, m, d] = nextDueOn.split("-");
    expect(reminder.variables).toEqual(["Rex", "Antirrábica", `${d}/${m}/${y}`]);

    const second = await request(app.getHttpServer())
      .post(`/api/pets/${rexId}/health`)
      .set("Cookie", adminA)
      .send({ type: "VACCINE", name: "antirrábica", appliedOn: localDate(0), nextDueOn: localDate(365), utcOffsetMinutes: OFFSET });
    expect(second.status).toBe(201);

    const cancelled = await prisma.whatsAppMessage.findUniqueOrThrow({ where: { id: reminder.id } });
    expect(cancelled.status).toBe("CANCELLED");

    const removeDue = await request(app.getHttpServer())
      .patch(`/api/pet-health/${second.body.id}`)
      .set("Cookie", adminA)
      .send({ nextDueOn: null });
    expect(removeDue.status).toBe(200);
    const secondReminder = await prisma.whatsAppMessage.findFirstOrThrow({
      where: { idempotencyKey: `health-reminder:${second.body.id}` },
    });
    expect(secondReminder.status).toBe("CANCELLED");
  });
});
