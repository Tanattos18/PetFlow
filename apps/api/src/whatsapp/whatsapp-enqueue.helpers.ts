import type { Prisma, PrismaClient, WhatsAppMessageOrigin } from "@prisma/client";
import { toE164 } from "@petflow/whatsapp";
import { templateVariableCount } from "@petflow/shared";
import { env } from "../config/env";

type Db = PrismaClient | Prisma.TransactionClient;

export type TemplateDelivery =
  | { ok: false; reason: string }
  | {
      ok: true;
      template: { id: string; name: string; language: string; body: string };
      consent: { id: string };
      toPhone: string;
    };

/**
 * Verifica se um aviso automático pode sair para o cliente: integração
 * ativa, template escolhido/aprovado com o nº certo de variáveis, telefone
 * válido e consentimento (opt-in) registrado. Mesmas regras do lembrete
 * de agendamento (Etapa 8).
 */
export async function resolveTemplateDelivery(
  db: Db,
  params: {
    companyId: string;
    templateId: string | null | undefined;
    expectedVariables: number;
    client: { id: string; phone: string | null; mobile: string | null };
    label: string;
  },
): Promise<TemplateDelivery> {
  const ineligible = (reason: string) => ({ ok: false as const, reason });

  const config = await db.whatsAppConfig.findUnique({
    where: { companyId: params.companyId },
    select: { status: true, phoneNumberId: true },
  });
  if (!config) return ineligible("Integração WhatsApp não configurada");
  if (config.status === "DISCONNECTED") return ineligible("Integração desconectada");
  if (!config.phoneNumberId) return ineligible("Número de telefone não configurado");
  if (!params.templateId) return ineligible(`Template de ${params.label} não selecionado`);

  const template = await db.whatsAppTemplate.findFirst({
    where: { id: params.templateId, companyId: params.companyId },
    select: { id: true, name: true, language: true, body: true, status: true, approval: true },
  });
  if (!template) return ineligible(`Template de ${params.label} não encontrado`);
  if (template.status !== "ACTIVE") return ineligible(`Template de ${params.label} inativo`);
  if (template.approval !== "APPROVED") {
    return ineligible(`Template de ${params.label} não aprovado`);
  }
  if (templateVariableCount(template.body) !== params.expectedVariables) {
    return ineligible(
      `Template de ${params.label} deve ter exatamente ${params.expectedVariables} variáveis`,
    );
  }

  const phone = params.client.phone || params.client.mobile || "";
  const toPhone = toE164(phone, env.WHATSAPP_COUNTRY_CODE);
  if (!toPhone) return ineligible("Cliente sem telefone válido para WhatsApp");

  const consent = await db.whatsAppConsent.findFirst({
    where: { clientId: params.client.id, companyId: params.companyId },
    select: { id: true, status: true },
  });
  if (!consent) return ineligible("Cliente sem consentimento registrado");
  if (consent.status === "OPTED_OUT") return ineligible("Cliente realizou descadastro");

  return {
    ok: true,
    template: {
      id: template.id,
      name: template.name,
      language: template.language,
      body: template.body,
    },
    consent: { id: consent.id },
    toPhone,
  };
}

/**
 * Cria (ou reprograma, se ainda pendente) a mensagem identificada por
 * `idempotencyKey`. Mensagem já enviada/processada nunca é recriada.
 */
export async function upsertPendingMessage(
  db: Db,
  params: {
    companyId: string;
    clientId: string;
    idempotencyKey: string;
    origin: WhatsAppMessageOrigin;
    delivery: Extract<TemplateDelivery, { ok: true }>;
    variables: string[];
    nextAttemptAt: Date;
    createdByUserId: string;
  },
): Promise<void> {
  const existing = await db.whatsAppMessage.findUnique({
    where: {
      companyId_idempotencyKey: {
        companyId: params.companyId,
        idempotencyKey: params.idempotencyKey,
      },
    },
    select: { id: true, status: true },
  });

  const snapshot = {
    templateNameSnapshot: params.delivery.template.name,
    templateLanguageSnapshot: params.delivery.template.language,
    templateBodySnapshot: params.delivery.template.body,
  };

  if (existing) {
    if (existing.status === "PENDING") {
      await db.whatsAppMessage.update({
        where: { id: existing.id },
        data: {
          nextAttemptAt: params.nextAttemptAt,
          variables: params.variables,
          templateId: params.delivery.template.id,
          toPhone: params.delivery.toPhone,
          ...snapshot,
        },
      });
    }
    return;
  }

  await db.whatsAppMessage.create({
    data: {
      companyId: params.companyId,
      clientId: params.clientId,
      templateId: params.delivery.template.id,
      consentId: params.delivery.consent.id,
      toPhone: params.delivery.toPhone,
      variables: params.variables,
      ...snapshot,
      origin: params.origin,
      idempotencyKey: params.idempotencyKey,
      nextAttemptAt: params.nextAttemptAt,
      createdByUserId: params.createdByUserId,
    },
  });
}

/** Cancela a mensagem pendente da chave (se houver). */
export async function cancelPendingMessage(
  db: Db,
  params: { companyId: string; idempotencyKey: string; reason: string; userId: string },
): Promise<void> {
  await db.whatsAppMessage.updateMany({
    where: {
      companyId: params.companyId,
      idempotencyKey: params.idempotencyKey,
      status: "PENDING",
    },
    data: {
      status: "CANCELLED",
      cancelReason: params.reason,
      cancelledByUserId: params.userId,
      nextAttemptAt: null,
    },
  });
}
