import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import type { PetHealthType } from "@prisma/client";
import {
  HEALTH_REMINDER_LEAD_DAYS_DEFAULT,
  HEALTH_REMINDER_SEND_HOUR,
  HEALTH_REMINDER_VARIABLE_COUNT,
  type CreatePetHealthRecordInput,
  type ListHealthDueQuery,
  type UpdatePetHealthRecordInput,
} from "@petflow/shared";
import { PrismaService } from "../prisma/prisma.module";
import type { AuthContext } from "../common/decorators/auth.decorator";
import {
  cancelPendingMessage,
  resolveTemplateDelivery,
  upsertPendingMessage,
} from "../whatsapp/whatsapp-enqueue.helpers";

const recordSelect = {
  id: true,
  petId: true,
  type: true,
  name: true,
  appliedOn: true,
  nextDueOn: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
  createdBy: { select: { id: true, name: true } },
} as const;

const dueSelect = {
  ...recordSelect,
  pet: {
    select: {
      id: true,
      name: true,
      species: true,
      client: { select: { id: true, name: true, phone: true, mobile: true } },
    },
  },
} as const;

/** Fuso padrão (Brasília) quando quem registra não informa o seu. */
const DEFAULT_UTC_OFFSET_MINUTES = -180;
const DUE_CANDIDATES_MAX = 1000;

function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / 86_400_000,
  );
}

function brDate(day: string): string {
  const [year, month, day2] = day.split("-");
  return `${day2}/${month}/${year}`;
}

function sameItemKey(record: { petId: string; type: string; name: string }): string {
  return `${record.petId}|${record.type}|${record.name.trim().toLowerCase()}`;
}

@Injectable()
export class PetHealthService {
  private readonly logger = new Logger(PetHealthService.name);

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async list(auth: AuthContext, petId: string) {
    await this.findPet(auth, petId);
    return this.prisma.petHealthRecord.findMany({
      where: { petId, companyId: auth.companyId },
      select: recordSelect,
      orderBy: [{ appliedOn: "desc" }, { createdAt: "desc" }],
    });
  }

  async create(auth: AuthContext, petId: string, input: CreatePetHealthRecordInput) {
    const pet = await this.findPet(auth, petId);
    if (pet.status !== "ACTIVE") {
      throw new BadRequestException("Pet está inativo");
    }

    const record = await this.prisma.petHealthRecord.create({
      data: {
        companyId: auth.companyId,
        petId,
        type: input.type,
        name: input.name,
        appliedOn: input.appliedOn,
        nextDueOn: input.nextDueOn || null,
        notes: input.notes || null,
        createdByUserId: auth.userId,
      },
      select: recordSelect,
    });

    // Dose nova do mesmo item substitui o lembrete das doses anteriores.
    await this.cancelSupersededReminders(auth, record);
    await this.syncReminder(auth, record.id, input.utcOffsetMinutes);
    return record;
  }

  async update(auth: AuthContext, id: string, input: UpdatePetHealthRecordInput) {
    const existing = await this.findRecord(auth, id);

    const appliedOn = input.appliedOn ?? existing.appliedOn;
    const nextDueOn =
      input.nextDueOn !== undefined ? input.nextDueOn || null : existing.nextDueOn;
    if (nextDueOn && nextDueOn <= appliedOn) {
      throw new BadRequestException("Próxima dose deve ser depois da data de aplicação");
    }

    const record = await this.prisma.petHealthRecord.update({
      where: { id: existing.id },
      data: {
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.appliedOn !== undefined ? { appliedOn } : {}),
        ...(input.nextDueOn !== undefined ? { nextDueOn } : {}),
        ...(input.notes !== undefined ? { notes: input.notes || null } : {}),
      },
      select: recordSelect,
    });

    await this.syncReminder(auth, record.id, input.utcOffsetMinutes);
    return record;
  }

  async remove(auth: AuthContext, id: string) {
    const existing = await this.findRecord(auth, id);
    await cancelPendingMessage(this.prisma, {
      companyId: auth.companyId,
      idempotencyKey: `health-reminder:${existing.id}`,
      reason: "Registro de saúde excluído",
      userId: auth.userId,
    });
    await this.prisma.petHealthRecord.delete({ where: { id: existing.id } });
    return { id: existing.id, deleted: true };
  }

  /**
   * Doses que vencem até `hoje + days` (inclui atrasadas), só a dose mais
   * recente de cada item por pet, apenas pets e tutores ativos.
   */
  async due(auth: AuthContext, query: ListHealthDueQuery) {
    const today = query.today ?? new Date().toISOString().slice(0, 10);
    const limit = addDays(today, query.days);

    const candidates = await this.prisma.petHealthRecord.findMany({
      where: {
        companyId: auth.companyId,
        nextDueOn: { not: null, lte: limit },
        pet: { status: "ACTIVE", client: { status: "ACTIVE" } },
      },
      select: dueSelect,
      orderBy: [{ nextDueOn: "asc" }, { createdAt: "asc" }],
      take: DUE_CANDIDATES_MAX,
    });

    const petIds = [...new Set(candidates.map((record) => record.petId))];
    const allForPets = petIds.length
      ? await this.prisma.petHealthRecord.findMany({
          where: { companyId: auth.companyId, petId: { in: petIds } },
          select: { id: true, petId: true, type: true, name: true, appliedOn: true, createdAt: true },
        })
      : [];

    // Mais recente por item (data de aplicação; empate → criado por último).
    const latest = new Map<string, { id: string; appliedOn: string; createdAt: Date }>();
    for (const record of allForPets) {
      const key = sameItemKey(record);
      const current = latest.get(key);
      if (
        !current ||
        record.appliedOn > current.appliedOn ||
        (record.appliedOn === current.appliedOn && record.createdAt > current.createdAt)
      ) {
        latest.set(key, record);
      }
    }

    const pending = candidates
      .filter((record) => latest.get(sameItemKey(record))?.id === record.id)
      .map((record) => ({
        ...record,
        daysUntilDue: daysBetween(today, record.nextDueOn as string),
      }));

    const start = (query.page - 1) * query.pageSize;
    return {
      today,
      items: pending.slice(start, start + query.pageSize),
      total: pending.length,
      overdue: pending.filter((record) => record.daysUntilDue < 0).length,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  private async findPet(auth: AuthContext, petId: string) {
    const pet = await this.prisma.pet.findFirst({
      where: { id: petId, companyId: auth.companyId },
      select: { id: true, status: true },
    });
    if (!pet) {
      throw new NotFoundException("Pet não encontrado");
    }
    return pet;
  }

  private async findRecord(auth: AuthContext, id: string) {
    const record = await this.prisma.petHealthRecord.findFirst({
      where: { id, companyId: auth.companyId },
      select: { id: true, petId: true, appliedOn: true, nextDueOn: true },
    });
    if (!record) {
      throw new NotFoundException("Registro de saúde não encontrado");
    }
    return record;
  }

  private async cancelSupersededReminders(
    auth: AuthContext,
    record: { id: string; petId: string; type: PetHealthType; name: string; appliedOn: string },
  ) {
    const older = await this.prisma.petHealthRecord.findMany({
      where: {
        companyId: auth.companyId,
        petId: record.petId,
        type: record.type,
        name: { equals: record.name, mode: "insensitive" },
        id: { not: record.id },
        appliedOn: { lte: record.appliedOn },
      },
      select: { id: true },
    });
    for (const item of older) {
      await cancelPendingMessage(this.prisma, {
        companyId: auth.companyId,
        idempotencyKey: `health-reminder:${item.id}`,
        reason: "Nova dose registrada",
        userId: auth.userId,
      });
    }
  }

  /**
   * Lembrete no WhatsApp `leadDays` antes da próxima dose, às 9h locais.
   * Template: {{1}} pet, {{2}} vacina/remédio, {{3}} data. Sem próxima
   * dose, data já passada ou cliente inelegível → lembrete pendente é
   * cancelado. Falhas só logam (nunca derrubam o cadastro).
   */
  private async syncReminder(auth: AuthContext, recordId: string, utcOffsetMinutes?: number) {
    const idempotencyKey = `health-reminder:${recordId}`;
    const cancel = (reason: string) =>
      cancelPendingMessage(this.prisma, {
        companyId: auth.companyId,
        idempotencyKey,
        reason,
        userId: auth.userId,
      });

    try {
      const record = await this.prisma.petHealthRecord.findFirst({
        where: { id: recordId, companyId: auth.companyId },
        select: {
          id: true,
          name: true,
          nextDueOn: true,
          pet: {
            select: {
              name: true,
              client: { select: { id: true, phone: true, mobile: true } },
            },
          },
        },
      });
      if (!record?.nextDueOn) {
        await cancel("Registro sem próxima dose");
        return;
      }

      const config = await this.prisma.whatsAppConfig.findUnique({
        where: { companyId: auth.companyId },
        select: { healthReminderTemplateId: true, healthReminderLeadDays: true },
      });
      const leadDays = config?.healthReminderLeadDays ?? HEALTH_REMINDER_LEAD_DAYS_DEFAULT;
      const offset = utcOffsetMinutes ?? DEFAULT_UTC_OFFSET_MINUTES;
      const sendDay = addDays(record.nextDueOn, -leadDays);
      const hour = String(HEALTH_REMINDER_SEND_HOUR).padStart(2, "0");
      const sendAt = Date.parse(`${sendDay}T${hour}:00:00.000Z`) - offset * 60_000;
      const dueEnd = Date.parse(`${record.nextDueOn}T23:59:59.999Z`) - offset * 60_000;
      if (dueEnd <= Date.now()) {
        await cancel("Próxima dose já passou");
        return;
      }

      const delivery = await resolveTemplateDelivery(this.prisma, {
        companyId: auth.companyId,
        templateId: config?.healthReminderTemplateId,
        expectedVariables: HEALTH_REMINDER_VARIABLE_COUNT,
        client: record.pet.client,
        label: "lembrete de saúde",
      });
      if (!delivery.ok) {
        await cancel(delivery.reason);
        return;
      }

      await upsertPendingMessage(this.prisma, {
        companyId: auth.companyId,
        clientId: record.pet.client.id,
        idempotencyKey,
        origin: "HEALTH_REMINDER",
        delivery,
        variables: [record.pet.name, record.name, brDate(record.nextDueOn)],
        nextAttemptAt: new Date(Math.max(Date.now(), sendAt)),
        createdByUserId: auth.userId,
      });
    } catch (error) {
      this.logger.warn(
        `Falha ao sincronizar lembrete de saúde ${recordId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
