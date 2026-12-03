import { z } from "zod";

export const APP_NAME = "PetFlow";

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const apiErrorSchema = z.object({
  statusCode: z.number().int(),
  message: z.string(),
  error: z.string().optional(),
  timestamp: z.string(),
  path: z.string().optional(),
});

export type ApiError = z.infer<typeof apiErrorSchema>;

export const userRoleSchema = z.enum(["ADMIN", "MEMBER"]);
export const userStatusSchema = z.enum(["ACTIVE", "INACTIVE"]);
export const companyStatusSchema = z.enum(["ACTIVE", "INACTIVE"]);

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export const emailFieldSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Email inválido");

export const loginSchema = z.object({
  email: emailFieldSchema,
  password: z.string().min(1, "Senha é obrigatória").max(200),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const passwordFieldSchema = z
  .string()
  .min(8, "Senha deve ter ao menos 8 caracteres")
  .max(72, "Senha deve ter no máximo 72 caracteres");

export const resetPasswordSchema = z.object({
  email: emailFieldSchema,
  password: passwordFieldSchema,
});

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const registerSchema = z.object({
  companyName: z
    .string()
    .trim()
    .min(2, "Nome da empresa deve ter ao menos 2 caracteres")
    .max(120),
  name: z.string().trim().min(2, "Nome deve ter ao menos 2 caracteres").max(120),
  email: emailFieldSchema,
  password: passwordFieldSchema,
});

export type RegisterInput = z.infer<typeof registerSchema>;

export const createUserSchema = z.object({
  name: z.string().trim().min(2, "Nome deve ter ao menos 2 caracteres").max(120),
  email: emailFieldSchema,
  password: passwordFieldSchema,
  role: userRoleSchema.default("MEMBER"),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserStatusSchema = z.object({
  status: userStatusSchema,
});

export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>;

export interface SessionUserDto {
  id: string;
  name: string;
  email: string;
  role: z.infer<typeof userRoleSchema>;
  status: z.infer<typeof userStatusSchema>;
}

export interface SessionCompanyDto {
  id: string;
  name: string;
  slug: string;
}

export interface MeResponse {
  user: SessionUserDto;
  company: SessionCompanyDto;
}

// ---------------------------------------------------------------------------
// Etapa 2 — catálogo, estoque e movimentações
// ---------------------------------------------------------------------------

export const recordStatusSchema = z.enum(["ACTIVE", "INACTIVE"]);
export type RecordStatus = z.infer<typeof recordStatusSchema>;

export const productUnitSchema = z.enum([
  "UNIDADE",
  "KG",
  "G",
  "L",
  "ML",
  "CAIXA",
  "PACOTE",
  "ROLLO",
]);
export type ProductUnit = z.infer<typeof productUnitSchema>;

export const stockMovementTypeSchema = z.enum([
  "IN",
  "OUT",
  "ADJUST_POSITIVE",
  "ADJUST_NEGATIVE",
]);
export type StockMovementType = z.infer<typeof stockMovementTypeSchema>;

export const productUnitLabels: Record<ProductUnit, string> = {
  UNIDADE: "unidade",
  KG: "kg",
  G: "g",
  L: "l",
  ML: "ml",
  CAIXA: "caixa",
  PACOTE: "pacote",
  ROLLO: "rolo",
};

export const stockMovementTypeLabels: Record<StockMovementType, string> = {
  IN: "Entrada",
  OUT: "Saída",
  ADJUST_POSITIVE: "Ajuste positivo",
  ADJUST_NEGATIVE: "Ajuste negativo",
};

function decimalField(places: number, minInclusive: number) {
  return z
    .union([z.number(), z.string()])
    .transform((value) => (typeof value === "number" ? String(value) : value.trim()))
    .refine(
      (value) =>
        new RegExp(`^\\d+(\\.\\d{1,${places}})?$`).test(value) &&
        Number(value) >= minInclusive,
      minInclusive > 0
        ? `Valor deve ser maior que ${minInclusive} (até ${places} decimais)`
        : `Valor inválido ou negativo (até ${places} decimais)`,
    );
}

export const priceFieldSchema = decimalField(2, 0);
export const quantityFieldSchema = decimalField(3, 0);
export const positiveQuantityFieldSchema = decimalField(3, 0).refine(
  (value) => Number(value) > 0,
  "Quantidade deve ser maior que zero",
);

const nameField = z.string().trim().min(2, "Nome deve ter ao menos 2 caracteres").max(120);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo de ${max} caracteres`)
    .optional()
    .nullable();

export const createCategorySchema = z.object({
  name: nameField,
  description: optionalText(500),
});
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = createCategorySchema.partial();
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export const updateRecordStatusSchema = z.object({ status: recordStatusSchema });
export type UpdateRecordStatusInput = z.infer<typeof updateRecordStatusSchema>;

export const createSupplierSchema = z.object({
  name: nameField,
  document: optionalText(20),
  email: emailFieldSchema.optional().nullable(),
  phone: optionalText(30),
  notes: optionalText(500),
});
export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;

export const updateSupplierSchema = createSupplierSchema.partial();
export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;

export const skuFieldSchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .refine((value) => value.length === 0 || value.length <= 60, "SKU deve ter no máximo 60 caracteres");

export const createProductSchema = z.object({
  name: nameField,
  description: optionalText(1000),
  sku: skuFieldSchema.optional().nullable(),
  barcode: z
    .string()
    .trim()
    .max(80, "Código de barras deve ter no máximo 80 caracteres")
    .optional()
    .nullable(),
  unit: productUnitSchema.default("UNIDADE"),
  costPrice: priceFieldSchema.default("0"),
  salePrice: priceFieldSchema.default("0"),
  minimumStock: quantityFieldSchema.default("0"),
  categoryId: z.string().trim().min(1).max(60).optional().nullable(),
  supplierId: z.string().trim().min(1).max(60).optional().nullable(),
});
export type CreateProductInput = z.infer<typeof createProductSchema>;

export const updateProductSchema = createProductSchema.partial();
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export const listProductsQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  categoryId: z.string().trim().max(60).optional(),
  supplierId: z.string().trim().max(60).optional(),
  status: recordStatusSchema.optional(),
  lowStock: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .transform((value) => value === true || value === "true")
    .optional(),
  orderBy: z.enum(["name", "createdAt", "stockQuantity"]).default("name"),
  direction: z.enum(["asc", "desc"]).default("asc"),
});
export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;

export const listCatalogQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  status: recordStatusSchema.optional(),
});
export type ListCatalogQuery = z.infer<typeof listCatalogQuerySchema>;

export const createStockMovementSchema = z.object({
  productId: z.string().trim().min(1, "Produto é obrigatório").max(60),
  quantity: positiveQuantityFieldSchema,
  notes: optionalText(500),
  reference: optionalText(120),
});
export type CreateStockMovementInput = z.infer<typeof createStockMovementSchema>;

export const createStockAdjustmentSchema = z.object({
  productId: z.string().trim().min(1, "Produto é obrigatório").max(60),
  type: z.enum(["ADJUST_POSITIVE", "ADJUST_NEGATIVE"]),
  quantity: positiveQuantityFieldSchema,
  reason: z
    .string()
    .trim()
    .min(3, "Justificativa é obrigatória para ajustes")
    .max(500, "Justificativa deve ter no máximo 500 caracteres"),
});
export type CreateStockAdjustmentInput = z.infer<typeof createStockAdjustmentSchema>;

/** Busca exata pelo que o leitor de código de barras digitou (barcode ou SKU). */
export const productLookupQuerySchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Informe o código")
    .max(80, "Código deve ter no máximo 80 caracteres"),
});
export type ProductLookupQuery = z.infer<typeof productLookupQuerySchema>;

/** Entrada de estoque de uma nota inteira (leitor de código de barras). */
export const createStockBatchEntrySchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1, "Produto é obrigatório").max(60),
        quantity: positiveQuantityFieldSchema,
      }),
    )
    .min(1, "Informe ao menos um item")
    .max(300, "No máximo 300 itens por entrada"),
  reference: optionalText(120),
  notes: optionalText(500),
});
export type CreateStockBatchEntryInput = z.infer<typeof createStockBatchEntrySchema>;

export const listMovementsQuerySchema = paginationQuerySchema.extend({
  productId: z.string().trim().max(60).optional(),
  type: stockMovementTypeSchema.optional(),
});
export type ListMovementsQuery = z.infer<typeof listMovementsQuerySchema>;

// ---------------------------------------------------------------------------
// Etapa 3 — vendas e PDV
// ---------------------------------------------------------------------------

export const paymentMethodSchema = z.enum(["CASH", "CARD", "PIX", "OTHER"]);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

export const saleStatusSchema = z.enum(["COMPLETED", "CANCELLED"]);
export type SaleStatus = z.infer<typeof saleStatusSchema>;

export const paymentMethodLabels: Record<PaymentMethod, string> = {
  CASH: "Dinheiro",
  CARD: "Cartão",
  PIX: "Pix",
  OTHER: "Outro",
};

export const saleStatusLabels: Record<SaleStatus, string> = {
  COMPLETED: "Concluída",
  CANCELLED: "Cancelada",
};

export const saleItemKindSchema = z.enum(["PRODUCT", "SERVICE"]);
export type SaleItemKind = z.infer<typeof saleItemKindSchema>;

export const saleItemKindLabels: Record<SaleItemKind, string> = {
  PRODUCT: "Produto",
  SERVICE: "Serviço",
};

const optionalIdField = z.string().trim().min(1).max(60).optional().nullable();

/**
 * Item de venda: produto (baixa estoque) ou serviço (banho, tosa...).
 * Sem `kind`, o item é tratado como produto (compatível com a Etapa 3).
 */
export const createSaleItemSchema = z
  .object({
    kind: saleItemKindSchema.default("PRODUCT"),
    productId: optionalIdField,
    serviceId: optionalIdField,
    quantity: positiveQuantityFieldSchema,
  })
  .superRefine((value, ctx) => {
    if (value.kind === "PRODUCT") {
      if (!value.productId) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["productId"], message: "Produto é obrigatório" });
      }
      if (value.serviceId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["serviceId"],
          message: "Item de produto não aceita serviço",
        });
      }
      return;
    }
    if (!value.serviceId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["serviceId"], message: "Serviço é obrigatório" });
    }
    if (value.productId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["productId"],
        message: "Item de serviço não aceita produto",
      });
    }
    if (!Number.isInteger(Number(value.quantity))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["quantity"],
        message: "Quantidade de serviço deve ser um número inteiro",
      });
    }
  });
export type CreateSaleItemInput = z.infer<typeof createSaleItemSchema>;

export const createSaleSchema = z.object({
  items: z
    .array(createSaleItemSchema)
    .min(1, "Informe ao menos um item")
    .max(100, "Venda pode ter no máximo 100 itens distintos"),
  discount: priceFieldSchema.default("0"),
  paymentMethod: paymentMethodSchema,
  paymentNote: optionalText(300),
  clientId: z.string().trim().min(1, "Cliente inválido").max(60).optional().nullable(),
  clientRequestId: z
    .string()
    .trim()
    .min(8, "Identificador de requisição inválido")
    .max(64, "Identificador de requisição inválido")
    .optional(),
});
export type CreateSaleInput = z.infer<typeof createSaleSchema>;

export const cancelSaleSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, "Motivo é obrigatório para cancelamento")
    .max(500, "Motivo deve ter no máximo 500 caracteres"),
});
export type CancelSaleInput = z.infer<typeof cancelSaleSchema>;

const dateField = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data deve estar no formato YYYY-MM-DD");

export const listSalesQuerySchema = paginationQuerySchema.extend({
  status: saleStatusSchema.optional(),
  search: z.string().trim().max(120).optional(),
  from: dateField.optional(),
  to: dateField.optional(),
});
export type ListSalesQuery = z.infer<typeof listSalesQuerySchema>;

// ---------------------------------------------------------------------------
// Etapa 4 — caixa e financeiro
// ---------------------------------------------------------------------------

export const cashSessionStatusSchema = z.enum(["OPEN", "CLOSED"]);
export type CashSessionStatus = z.infer<typeof cashSessionStatusSchema>;

export const cashMovementTypeSchema = z.enum(["IN", "OUT"]);
export type CashMovementType = z.infer<typeof cashMovementTypeSchema>;

export const cashMovementOriginSchema = z.enum([
  "MANUAL",
  "SALE",
  "SALE_CANCELMENT",
  "REVERSAL",
]);
export type CashMovementOrigin = z.infer<typeof cashMovementOriginSchema>;

export const cashSessionStatusLabels: Record<CashSessionStatus, string> = {
  OPEN: "Aberto",
  CLOSED: "Fechado",
};

export const cashMovementTypeLabels: Record<CashMovementType, string> = {
  IN: "Entrada",
  OUT: "Saída",
};

export const cashMovementOriginLabels: Record<CashMovementOrigin, string> = {
  MANUAL: "Manual",
  SALE: "Venda",
  SALE_CANCELMENT: "Cancelamento",
  REVERSAL: "Estorno",
};

export const positivePriceFieldSchema = priceFieldSchema.refine(
  (value) => Number(value) > 0,
  "Valor deve ser maior que zero",
);

export const openCashSessionSchema = z.object({
  initialAmount: priceFieldSchema,
  notes: optionalText(500),
});
export type OpenCashSessionInput = z.infer<typeof openCashSessionSchema>;

export const closeCashSessionSchema = z.object({
  countedAmount: priceFieldSchema,
  notes: optionalText(500),
});
export type CloseCashSessionInput = z.infer<typeof closeCashSessionSchema>;

export const createCashMovementSchema = z
  .object({
    type: cashMovementTypeSchema,
    amount: positivePriceFieldSchema,
    description: z
      .string()
      .trim()
      .min(2, "Descrição deve ter ao menos 2 caracteres")
      .max(300, "Descrição deve ter no máximo 300 caracteres"),
    justification: optionalText(500),
  })
  .superRefine((value, ctx) => {
    if (value.type === "OUT" && !value.justification) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["justification"],
        message: "Justificativa é obrigatória para saídas",
      });
    }
  });
export type CreateCashMovementInput = z.infer<typeof createCashMovementSchema>;

export const reversalCashMovementSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, "Motivo é obrigatório para estorno")
    .max(500, "Motivo deve ter no máximo 500 caracteres"),
});
export type ReversalCashMovementInput = z.infer<typeof reversalCashMovementSchema>;

export const listCashMovementsQuerySchema = paginationQuerySchema.extend({
  from: dateField.optional(),
  to: dateField.optional(),
  sessionId: z.string().trim().max(60).optional(),
  type: cashMovementTypeSchema.optional(),
  origin: cashMovementOriginSchema.optional(),
});
export type ListCashMovementsQuery = z.infer<typeof listCashMovementsQuerySchema>;

export const cashSummaryQuerySchema = z.object({
  from: dateField.optional(),
  to: dateField.optional(),
  sessionId: z.string().trim().max(60).optional(),
});
export type CashSummaryQuery = z.infer<typeof cashSummaryQuerySchema>;

// ---------------------------------------------------------------------------
// Etapa 5 — clientes e serviços
// ---------------------------------------------------------------------------

export function normalizePhone(value: string): string {
  return value.replace(/\D+/g, "");
}

const phoneField = z
  .string()
  .trim()
  .max(30, "Telefone deve ter no máximo 30 caracteres")
  .transform((value) => normalizePhone(value))
  .refine(
    (value) => value.length === 0 || (value.length >= 8 && value.length <= 15),
    "Telefone deve ter de 8 a 15 dígitos",
  );

const cpfField = z
  .string()
  .trim()
  .max(20, "CPF deve ter no máximo 20 caracteres")
  .transform((value) => value.replace(/\D+/g, ""))
  .refine((value) => value.length === 0 || value.length === 11, "CPF deve ter 11 dígitos");

export const createClientSchema = z.object({
  name: nameField,
  phone: phoneField.optional().nullable(),
  mobile: phoneField.optional().nullable(),
  email: emailFieldSchema.optional().nullable(),
  cpf: cpfField.optional().nullable(),
  street: optionalText(120),
  number: optionalText(20),
  complement: optionalText(80),
  district: optionalText(80),
  city: optionalText(80),
  state: optionalText(40),
  zip: optionalText(12),
  notes: optionalText(500),
});
export type CreateClientInput = z.infer<typeof createClientSchema>;

export const updateClientSchema = createClientSchema.partial();
export type UpdateClientInput = z.infer<typeof updateClientSchema>;

export const listClientsQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  status: recordStatusSchema.optional(),
  orderBy: z.enum(["name", "createdAt"]).default("name"),
  direction: z.enum(["asc", "desc"]).default("asc"),
});
export type ListClientsQuery = z.infer<typeof listClientsQuerySchema>;

export const createServiceSchema = z.object({
  name: nameField,
  description: optionalText(1000),
  durationMinutes: z.coerce
    .number()
    .int("Duração deve ser um número inteiro de minutos")
    .min(1, "Duração mínima de 1 minuto")
    .max(1440, "Duração máxima de 1440 minutos (24h)")
    .optional()
    .nullable(),
  price: priceFieldSchema,
});
export type CreateServiceInput = z.infer<typeof createServiceSchema>;

export const updateServiceSchema = createServiceSchema.partial();
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;

export const listServicesQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  status: recordStatusSchema.optional(),
  orderBy: z.enum(["name", "price", "createdAt"]).default("name"),
  direction: z.enum(["asc", "desc"]).default("asc"),
});
export type ListServicesQuery = z.infer<typeof listServicesQuerySchema>;

// ---------------------------------------------------------------------------
// Etapa 7 — dashboard e relatórios
// ---------------------------------------------------------------------------

/** Fuso da loja: relatórios, filtros de data e painel contam o dia nele. */
export const REPORT_TIMEZONE = "America/Sao_Paulo" as const;
export const REPORT_MAX_RANGE_DAYS = 366;
export const REPORT_DEFAULT_RANGE_DAYS = 30;

/** Painel da dona (GET /api/reports/overview): dias contados no horário da loja. */
export const OVERVIEW_TIMEZONE = REPORT_TIMEZONE;

/** Dia (YYYY-MM-DD) do instante `now` no fuso informado. */
export function zonedDay(now: Date = new Date(), timeZone: string = REPORT_TIMEZONE): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** Soma dias a uma chave YYYY-MM-DD (aritmética de calendário, sem fuso). */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

function zoneOffsetMs(instant: number, timeZone: string): number {
  const name =
    new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
      .formatToParts(new Date(instant))
      .find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
  if (!match) return 0;
  return (match[1] === "-" ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) * 60_000;
}

/** Instante (UTC) em que o dia YYYY-MM-DD começa no fuso informado. */
export function zonedDayStart(day: string, timeZone: string = REPORT_TIMEZONE): Date {
  const utcMidnight = Date.parse(`${day}T00:00:00.000Z`);
  // Segunda passada corrige o caso de o fuso mudar de deslocamento perto da meia-noite.
  const guess = utcMidnight - zoneOffsetMs(utcMidnight, timeZone);
  return new Date(utcMidnight - zoneOffsetMs(guess, timeZone));
}
export const overviewQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(90).default(30),
});
export type OverviewQuery = z.infer<typeof overviewQuerySchema>;
export const REPORT_CSV_MAX_ROWS = 5000;

export const reportDateField = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data deve estar no formato YYYY-MM-DD")
  .refine(
    (value) =>
      !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)) &&
      new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value,
    "Data inválida",
  );

function checkReportPeriod(
  value: { from?: string; to?: string },
  ctx: z.RefinementCtx,
): void {
  if (!value.from || !value.to) return;
  const fromMs = Date.parse(`${value.from}T00:00:00.000Z`);
  const toMs = Date.parse(`${value.to}T00:00:00.000Z`);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) return;
  if (fromMs > toMs) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["from"],
      message: "Data inicial não pode ser posterior à final",
    });
    return;
  }
  const days = Math.round((toMs - fromMs) / 86_400_000) + 1;
  if (days > REPORT_MAX_RANGE_DAYS) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["from"],
      message: `Intervalo máximo é de ${REPORT_MAX_RANGE_DAYS} dias`,
    });
  }
}

const reportPeriodBase = z.object({
  from: reportDateField.optional(),
  to: reportDateField.optional(),
});

export const reportFormatSchema = z.enum(["json", "csv"]).default("json");
export type ReportFormat = z.infer<typeof reportFormatSchema>;

export const salesReportQuerySchema = reportPeriodBase
  .extend(paginationQuerySchema.shape)
  .extend({
    status: saleStatusSchema.optional(),
    paymentMethod: paymentMethodSchema.optional(),
    format: reportFormatSchema,
  })
  .superRefine(checkReportPeriod);
export type SalesReportQuery = z.infer<typeof salesReportQuerySchema>;

export const stockAlertsReportQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  format: reportFormatSchema,
});
export type StockAlertsReportQuery = z.infer<typeof stockAlertsReportQuerySchema>;

export const stockMovementsReportQuerySchema = reportPeriodBase
  .extend(paginationQuerySchema.shape)
  .extend({
    productId: z.string().trim().max(60).optional(),
    type: stockMovementTypeSchema.optional(),
    format: reportFormatSchema,
  })
  .superRefine(checkReportPeriod);
export type StockMovementsReportQuery = z.infer<typeof stockMovementsReportQuerySchema>;

export const cashReportQuerySchema = reportPeriodBase.superRefine(checkReportPeriod);
export type CashReportQuery = z.infer<typeof cashReportQuerySchema>;

export const clientsReportQuerySchema = reportPeriodBase.superRefine(checkReportPeriod);
export type ClientsReportQuery = z.infer<typeof clientsReportQuerySchema>;

// ---------------------------------------------------------------------------
// Etapa 9 — assinaturas e gestão comercial
// ---------------------------------------------------------------------------

export const subscriptionStatusSchema = z.enum(["ACTIVE", "EXPIRED", "CANCELLED"]);
export type SubscriptionStatus = z.infer<typeof subscriptionStatusSchema>;

export const subscriptionStatusLabels: Record<SubscriptionStatus, string> = {
  ACTIVE: "Ativa",
  EXPIRED: "Expirada",
  CANCELLED: "Cancelada",
};

export const tenantSubscriptionStatusSchema = z.enum([
  "ACTIVE",
  "EXPIRED",
  "CANCELLED",
]);
export type TenantSubscriptionStatus = z.infer<
  typeof tenantSubscriptionStatusSchema
>;

export const tenantSubscriptionStatusLabels: Record<
  TenantSubscriptionStatus,
  string
> = {
  ACTIVE: "Ativa",
  EXPIRED: "Expirada",
  CANCELLED: "Cancelada",
};

export const SUBSCRIPTION_MIN_DURATION_DAYS = 1;
export const SUBSCRIPTION_MAX_DURATION_DAYS = 3650;
export const TENANT_PLAN_DEFAULT_DURATION_DAYS = 30;

export const createSubscriptionPlanSchema = z.object({
  name: nameField,
  description: optionalText(1000),
  price: priceFieldSchema,
  durationDays: z.coerce
    .number()
    .int("Duração deve ser um número inteiro de dias")
    .min(SUBSCRIPTION_MIN_DURATION_DAYS, "Duração mínima de 1 dia")
    .max(SUBSCRIPTION_MAX_DURATION_DAYS, "Duração máxima de 3650 dias (10 anos)"),
});
export type CreateSubscriptionPlanInput = z.infer<
  typeof createSubscriptionPlanSchema
>;

export const updateSubscriptionPlanSchema = createSubscriptionPlanSchema.partial();
export type UpdateSubscriptionPlanInput = z.infer<
  typeof updateSubscriptionPlanSchema
>;

export const listSubscriptionPlansQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  status: recordStatusSchema.optional(),
  orderBy: z.enum(["name", "price", "createdAt"]).default("name"),
  direction: z.enum(["asc", "desc"]).default("asc"),
});
export type ListSubscriptionPlansQuery = z.infer<
  typeof listSubscriptionPlansQuerySchema
>;

export const createSubscriptionSchema = z.object({
  clientId: z.string().trim().min(1, "Cliente é obrigatório").max(60),
  planId: z.string().trim().min(1, "Plano é obrigatório").max(60),
  startAt: z.string().trim().datetime({ offset: true }).optional(),
  registerPayment: z.boolean().optional(),
});
export type CreateSubscriptionInput = z.infer<typeof createSubscriptionSchema>;

export const cancelSubscriptionSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, "Motivo é obrigatório para cancelamento")
    .max(500, "Motivo deve ter no máximo 500 caracteres"),
});
export type CancelSubscriptionInput = z.infer<typeof cancelSubscriptionSchema>;

export const listSubscriptionsQuerySchema = paginationQuerySchema.extend({
  status: subscriptionStatusSchema.optional(),
  clientId: z.string().trim().max(60).optional(),
  search: z.string().trim().max(120).optional(),
  orderBy: z.enum(["endAt", "createdAt"]).default("endAt"),
  direction: z.enum(["asc", "desc"]).default("asc"),
});
export type ListSubscriptionsQuery = z.infer<typeof listSubscriptionsQuerySchema>;

export const updateTenantSubscriptionSchema = z.object({
  planId: z.string().trim().min(1, "Plano é obrigatório").max(60),
});
export type UpdateTenantSubscriptionInput = z.infer<
  typeof updateTenantSubscriptionSchema
>;

export const cancelTenantSubscriptionSchema = z.object({
  reason: optionalText(500),
});
export type CancelTenantSubscriptionInput = z.infer<
  typeof cancelTenantSubscriptionSchema
>;

export * from "./barcode";
export * from "./pix";
