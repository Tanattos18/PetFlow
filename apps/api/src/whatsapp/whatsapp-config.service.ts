import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { WhatsAppProviderError } from "@petflow/whatsapp";
import {
  APPOINTMENT_REMINDER_LEAD_DEFAULT,
  APPOINTMENT_REMINDER_VARIABLE_COUNT,
  HEALTH_REMINDER_LEAD_DAYS_DEFAULT,
  HEALTH_REMINDER_VARIABLE_COUNT,
  PET_READY_VARIABLE_COUNT,
  templateVariableCount,
  type UpdateWhatsAppConfigInput,
  type UpdateWhatsAppConfigStatusInput,
} from "@petflow/shared";
import { PrismaService } from "../prisma/prisma.module";
import { env } from "../config/env";
import type { AuthContext } from "../common/decorators/auth.decorator";
import { WhatsAppProviderService } from "./whatsapp-provider.service";

@Injectable()
export class WhatsAppConfigService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(WhatsAppProviderService) private readonly providerService: WhatsAppProviderService,
  ) {}

  async get(auth: AuthContext) {
    const config = await this.prisma.whatsAppConfig.findUnique({
      where: { companyId: auth.companyId },
    });

    const describe = this.providerService.describe();

    if (!config) {
      return {
        status: "NOT_CONFIGURED" as const,
        phoneNumberId: null,
        wabaId: null,
        displayName: null,
        lastError: null,
        lastHealthAt: null,
        updatedAt: null,
        reminderTemplateId: null,
        reminderLeadMinutes: APPOINTMENT_REMINDER_LEAD_DEFAULT,
        readyTemplateId: null,
        healthReminderTemplateId: null,
        healthReminderLeadDays: HEALTH_REMINDER_LEAD_DAYS_DEFAULT,
        provider: describe,
        webhook: {
          path: "/api/webhooks/whatsapp",
          verifyConfigured: Boolean(env.WHATSAPP_VERIFY_TOKEN),
          signatureConfigured: Boolean(env.WHATSAPP_APP_SECRET),
        },
      };
    }

    return {
      status: config.status,
      phoneNumberId: config.phoneNumberId,
      wabaId: config.wabaId,
      displayName: config.displayName,
      lastError: config.lastError,
      lastHealthAt: config.lastHealthAt,
      updatedAt: config.updatedAt,
      reminderTemplateId: config.reminderTemplateId,
      reminderLeadMinutes: config.reminderLeadMinutes,
      readyTemplateId: config.readyTemplateId,
      healthReminderTemplateId: config.healthReminderTemplateId,
      healthReminderLeadDays: config.healthReminderLeadDays,
      provider: describe,
      webhook: {
        path: "/api/webhooks/whatsapp",
        verifyConfigured: Boolean(env.WHATSAPP_VERIFY_TOKEN),
        signatureConfigured: Boolean(env.WHATSAPP_APP_SECRET),
      },
    };
  }

  async update(auth: AuthContext, input: UpdateWhatsAppConfigInput) {
    const existing = await this.prisma.whatsAppConfig.findUnique({
      where: { companyId: auth.companyId },
    });

    if (input.reminderTemplateId) {
      const template = await this.prisma.whatsAppTemplate.findFirst({
        where: { id: input.reminderTemplateId, companyId: auth.companyId },
        select: { id: true, body: true },
      });
      if (!template) {
        throw new BadRequestException("Template de lembrete não encontrado");
      }
      if (templateVariableCount(template.body) !== APPOINTMENT_REMINDER_VARIABLE_COUNT) {
        throw new BadRequestException(
          `Template de lembrete deve ter exatamente ${APPOINTMENT_REMINDER_VARIABLE_COUNT} variáveis ({{1}} tutor/pet, {{2}} serviço, {{3}} data e hora)`,
        );
      }
    }

    await this.assertTemplateVariables(
      auth,
      input.readyTemplateId,
      PET_READY_VARIABLE_COUNT,
      "Template de pet pronto deve ter exatamente 2 variáveis ({{1}} pet, {{2}} serviço)",
    );
    await this.assertTemplateVariables(
      auth,
      input.healthReminderTemplateId,
      HEALTH_REMINDER_VARIABLE_COUNT,
      "Template de lembrete de saúde deve ter exatamente 3 variáveis ({{1}} pet, {{2}} vacina/remédio, {{3}} data)",
    );

    const data = {
      ...(input.phoneNumberId !== undefined ? { phoneNumberId: input.phoneNumberId || null } : {}),
      ...(input.readyTemplateId !== undefined
        ? { readyTemplateId: input.readyTemplateId || null }
        : {}),
      ...(input.healthReminderTemplateId !== undefined
        ? { healthReminderTemplateId: input.healthReminderTemplateId || null }
        : {}),
      ...(input.healthReminderLeadDays !== undefined
        ? { healthReminderLeadDays: input.healthReminderLeadDays }
        : {}),
      ...(input.wabaId !== undefined ? { wabaId: input.wabaId || null } : {}),
      ...(input.displayName !== undefined ? { displayName: input.displayName || null } : {}),
      ...(input.reminderTemplateId !== undefined
        ? { reminderTemplateId: input.reminderTemplateId || null }
        : {}),
      ...(input.reminderLeadMinutes !== undefined
        ? { reminderLeadMinutes: input.reminderLeadMinutes }
        : {}),
      lastError: null,
      ...(existing && existing.status === "ERROR" ? { status: "CONFIGURED" as const } : {}),
    };

    const config = await this.prisma.whatsAppConfig.upsert({
      where: { companyId: auth.companyId },
      create: {
        companyId: auth.companyId,
        phoneNumberId: input.phoneNumberId || null,
        wabaId: input.wabaId || null,
        displayName: input.displayName || null,
        reminderTemplateId: input.reminderTemplateId || null,
        reminderLeadMinutes:
          input.reminderLeadMinutes ?? APPOINTMENT_REMINDER_LEAD_DEFAULT,
        readyTemplateId: input.readyTemplateId || null,
        healthReminderTemplateId: input.healthReminderTemplateId || null,
        healthReminderLeadDays:
          input.healthReminderLeadDays ?? HEALTH_REMINDER_LEAD_DAYS_DEFAULT,
      },
      update: data,
    });

    return config;
  }

  private async assertTemplateVariables(
    auth: AuthContext,
    templateId: string | null | undefined,
    expected: number,
    message: string,
  ) {
    if (!templateId) return;
    const template = await this.prisma.whatsAppTemplate.findFirst({
      where: { id: templateId, companyId: auth.companyId },
      select: { id: true, body: true },
    });
    if (!template) {
      throw new BadRequestException("Template não encontrado");
    }
    if (templateVariableCount(template.body) !== expected) {
      throw new BadRequestException(message);
    }
  }

  async updateStatus(auth: AuthContext, input: UpdateWhatsAppConfigStatusInput) {
    const config = await this.prisma.whatsAppConfig.findUnique({
      where: { companyId: auth.companyId },
    });

    if (!config) {
      throw new NotFoundException("Integração não configurada");
    }

    return this.prisma.whatsAppConfig.update({
      where: { id: config.id },
      data: {
        status: input.status,
        ...(input.status === "CONFIGURED" ? { lastError: null } : {}),
      },
    });
  }

  /**
   * Teste de saúde: só usa endpoint oficial quando há credenciais no
   * servidor. Credencial ausente → 400 sem tocar no status; resposta
   * inválida do provedor → status ERROR com mensagem segura (o adapter
   * remove tokens antes de expor o texto).
   */
  async health(auth: AuthContext) {
    const config = await this.prisma.whatsAppConfig.findUnique({
      where: { companyId: auth.companyId },
    });

    if (!config) {
      throw new BadRequestException("Configure a integração antes de testar");
    }
    if (!config.phoneNumberId) {
      throw new BadRequestException("Informe o número de telefone (phone number ID) antes do teste");
    }

    let provider;
    try {
      provider = this.providerService.get();
    } catch {
      throw new BadRequestException("Credenciais do provedor não configuradas no servidor");
    }

    try {
      const info = await provider.getPhoneNumberInfo(config.phoneNumberId);
      const updated = await this.prisma.whatsAppConfig.update({
        where: { id: config.id },
        data: {
          status: "ACTIVE",
          lastError: null,
          lastHealthAt: new Date(),
          ...(info.verifiedName && !config.displayName
            ? { displayName: info.verifiedName }
            : {}),
        },
      });
      return {
        ok: true,
        status: updated.status,
        verifiedName: info.verifiedName,
        displayPhoneNumber: info.displayPhoneNumber,
        lastHealthAt: updated.lastHealthAt,
      };
    } catch (error) {
      const message =
        error instanceof WhatsAppProviderError
          ? error.message
          : "Falha inesperada ao contatar o provedor";

      await this.prisma.whatsAppConfig.update({
        where: { id: config.id },
        data: { status: "ERROR", lastError: message, lastHealthAt: new Date() },
      });

      return { ok: false, status: "ERROR" as const, message };
    }
  }
}
