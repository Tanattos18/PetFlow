export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export type RecordStatus = "ACTIVE" | "INACTIVE";
export type ProductUnit =
  | "UNIDADE"
  | "KG"
  | "G"
  | "L"
  | "ML"
  | "CAIXA"
  | "PACOTE"
  | "ROLLO";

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

export type StockMovementType =
  | "IN"
  | "OUT"
  | "ADJUST_POSITIVE"
  | "ADJUST_NEGATIVE";

export const stockMovementTypeLabels: Record<StockMovementType, string> = {
  IN: "Entrada",
  OUT: "Saída",
  ADJUST_POSITIVE: "Ajuste +",
  ADJUST_NEGATIVE: "Ajuste -",
};

export interface CategoryDto {
  id: string;
  name: string;
  description: string | null;
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierDto {
  id: string;
  name: string;
  document: string | null;
  email: string | null;
  phone: string | null;
  notes: string | null;
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ProductDto {
  id: string;
  name: string;
  description: string | null;
  sku: string | null;
  barcode: string | null;
  unit: ProductUnit;
  costPrice: string;
  salePrice: string;
  stockQuantity: string;
  minimumStock: string;
  status: RecordStatus;
  categoryId: string | null;
  supplierId: string | null;
  createdAt: string;
  updatedAt: string;
  lowStock: boolean;
  category: { id: string; name: string } | null;
  supplier: { id: string; name: string } | null;
}

export interface ProductListItemDto extends Omit<ProductDto, "description"> {
  description: string | null;
}

export interface MovementDto {
  id: string;
  type: StockMovementType;
  quantity: string;
  notes: string | null;
  reference: string | null;
  createdAt: string;
  product: { id: string; name: string; unit: ProductUnit };
  createdBy: { id: string; name: string };
}

export interface LowStockDto {
  id: string;
  name: string;
  sku: string | null;
  unit: ProductUnit;
  stockQuantity: string;
  minimumStock: string;
}

export interface StockMovementResult {
  movement: MovementDto;
  stockQuantity: string;
}

export type PaymentMethod = "CASH" | "CARD" | "PIX" | "OTHER";

export const paymentMethodLabels: Record<PaymentMethod, string> = {
  CASH: "Dinheiro",
  CARD: "Cartão",
  PIX: "Pix",
  OTHER: "Outro",
};

export type SaleStatus = "COMPLETED" | "CANCELLED";

export const saleStatusLabels: Record<SaleStatus, string> = {
  COMPLETED: "Concluída",
  CANCELLED: "Cancelada",
};

export type SaleItemKind = "PRODUCT" | "SERVICE";

export interface SaleItemDto {
  id: string;
  kind: SaleItemKind;
  productId: string | null;
  serviceId: string | null;
  appointmentId: string | null;
  /** Nome do produto ou serviço no momento da venda. */
  productName: string;
  productSku: string | null;
  unit: ProductUnit;
  unitPrice: string;
  quantity: string;
  subtotal: string;
}

export interface SaleDto {
  id: string;
  receiptCode: string;
  clientId: string | null;
  status: SaleStatus;
  subtotal: string;
  discount: string;
  total: string;
  paymentMethod: PaymentMethod;
  paymentNote: string | null;
  createdAt: string;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdBy: { id: string; name: string };
  cancelledBy: { id: string; name: string } | null;
  client: { id: string; name: string } | null;
  items: SaleItemDto[];
}

export type CashSessionStatus = "OPEN" | "CLOSED";

export const cashSessionStatusLabels: Record<CashSessionStatus, string> = {
  OPEN: "Aberto",
  CLOSED: "Fechado",
};

export type CashMovementType = "IN" | "OUT";

export const cashMovementTypeLabels: Record<CashMovementType, string> = {
  IN: "Entrada",
  OUT: "Saída",
};

export type CashMovementOrigin =
  | "MANUAL"
  | "SALE"
  | "SALE_CANCELMENT"
  | "REVERSAL";

export const cashMovementOriginLabels: Record<CashMovementOrigin, string> = {
  MANUAL: "Manual",
  SALE: "Venda",
  SALE_CANCELMENT: "Cancelamento",
  REVERSAL: "Estorno",
};

export interface CashSessionTotals {
  entriesTotal: string;
  exitsTotal: string;
  salesTotal: string;
  cancelmentsTotal: string;
}

export interface CashSessionDto extends CashSessionTotals {
  id: string;
  status: CashSessionStatus;
  initialAmount: string;
  openingNotes: string | null;
  openedAt: string;
  openedBy: { id: string; name: string };
  closedAt: string | null;
  closedBy: { id: string; name: string } | null;
  closingNotes: string | null;
  countedAmount: string | null;
  expectedAmount: string | null;
  difference: string | null;
  expectedBalance: string;
  differenceBalance?: string | null;
}

export interface CashMovementDto {
  id: string;
  type: CashMovementType;
  origin: CashMovementOrigin;
  inCash: boolean;
  amount: string;
  description: string;
  justification: string | null;
  saleId: string | null;
  sale: { id: string; receiptCode: string } | null;
  reversalOfId: string | null;
  reversalOf: {
    id: string;
    description: string;
    amount: string;
    type: CashMovementType;
  } | null;
  reversedAt: string | null;
  reversedBy: { id: string; name: string } | null;
  reversalReason: string | null;
  cashSessionId: string | null;
  createdAt: string;
  createdBy: { id: string; name: string };
}

export interface CashSummaryDto {
  from: string | null;
  to: string | null;
  sessionId: string | null;
  salesTotal: string;
  manualEntriesTotal: string;
  manualExitsTotal: string;
  cancelmentsTotal: string;
  reversalsInTotal: string;
  reversalsOutTotal: string;
  reversalsNetTotal: string;
  totalIn: string;
  totalOut: string;
  net: string;
}

export interface ClientDto {
  id: string;
  name: string;
  phone: string | null;
  mobile: string | null;
  email: string | null;
  cpf: string | null;
  street: string | null;
  number: string | null;
  complement: string | null;
  district: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  notes: string | null;
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
  _count?: { sales: number };
}

export interface ServiceDto {
  id: string;
  name: string;
  description: string | null;
  durationMinutes: number | null;
  price: string;
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Etapa 7 — dashboard e relatórios
// ---------------------------------------------------------------------------

export interface ReportPeriod {
  from: string;
  to: string;
  timezone: string;
}

export interface OverviewDto {
  timezone: string;
  today: string;
  days: number;
  cash:
    | { open: false }
    | {
        open: true;
        id: string;
        openedBy: string;
        openedAt: string;
        initialAmount: string;
        expectedBalance: string;
      };
  todaySales: { count: number; total: string };
  periodSales: { count: number; total: string };
  salesByDay: Array<{ day: string; count: number; total: string }>;
  salesBySeller: Array<{
    userId: string;
    name: string;
    count: number;
    total: string;
    todayCount: number;
    todayTotal: string;
  }>;
  latestSales: Array<{
    id: string;
    receiptCode: string;
    createdAt: string;
    total: string;
    paymentMethod: PaymentMethod;
    paymentLabel: string;
    seller: string;
    itemsCount: number;
  }>;
}

export interface SaleReportItemDto {
  id: string;
  receiptCode: string;
  createdAt: string;
  status: SaleStatus;
  paymentMethod: PaymentMethod;
  subtotal: string;
  discount: string;
  total: string;
  client: string | null;
  createdBy: string;
}

export interface SalesReportDto {
  period: ReportPeriod;
  generatedAt: string;
  totals: {
    completed: { count: number; gross: string; discounts: string; net: string };
    cancelled: { count: number; total: string };
  };
  items: SaleReportItemDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface StockAlertItemDto {
  id: string;
  name: string;
  sku: string | null;
  unit: ProductUnit;
  unitLabel: string;
  stockQuantity: string;
  minimumStock: string;
  alert: "OUT_OF_STOCK" | "LOW_STOCK";
}

export interface StockAlertsReportDto {
  generatedAt: string;
  alerts: { total: number; outOfStockCount: number; lowStockCount: number };
  items: StockAlertItemDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface StockMovementReportItemDto {
  id: string;
  createdAt: string;
  type: StockMovementType;
  typeLabel: string;
  quantity: string;
  reference: string | null;
  notes: string | null;
  product: { name: string; sku: string | null };
  createdBy: string;
}

export interface StockMovementsReportDto {
  period: ReportPeriod;
  generatedAt: string;
  totals: {
    count: number;
    byType: Array<{ type: StockMovementType; label: string; count: number; quantity: string }>;
  };
  items: StockMovementReportItemDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CashReportDto {
  period: ReportPeriod;
  generatedAt: string;
  movements: {
    inCash: { entries: string; exits: string; net: string };
    all: { entries: string; exits: string };
    byOrigin: Array<{
      origin: CashMovementOrigin;
      originLabel: string;
      type: "IN" | "OUT";
      typeLabel: string;
      count: number;
      total: string;
    }>;
    reversals: { count: number; total: string };
  };
  sessions: {
    openedCount: number;
    closedCount: number;
    closedWithDifferenceCount: number;
    totalDifference: string;
    items: Array<{
      id: string;
      status: CashSessionStatus;
      openedAt: string;
      closedAt: string | null;
      initialAmount: string;
      countedAmount: string | null;
      expectedAmount: string | null;
      difference: string | null;
    }>;
  };
}

export interface ClientsReportDto {
  period: ReportPeriod;
  generatedAt: string;
  newClients: number;
}

// ---------------------------------------------------------------------------
// Etapa 9 — assinaturas e gestão comercial
// ---------------------------------------------------------------------------

export type SubscriptionStatus = "ACTIVE" | "EXPIRED" | "CANCELLED";

export const subscriptionStatusLabels: Record<SubscriptionStatus, string> = {
  ACTIVE: "Ativa",
  EXPIRED: "Expirada",
  CANCELLED: "Cancelada",
};

export interface SubscriptionPlanDto {
  id: string;
  name: string;
  description: string | null;
  price: string;
  durationDays: number;
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionPaymentDto {
  id: string;
  amount: string;
  description: string;
  cashSessionId: string;
  createdAt: string;
}

export interface SubscriptionDto {
  id: string;
  clientId: string;
  planId: string;
  startAt: string;
  endAt: string;
  status: SubscriptionStatus;
  cancelReason: string | null;
  cancelledAt: string | null;
  renewalCount: number;
  lastPaymentAt: string | null;
  createdAt: string;
  updatedAt: string;
  client: { id: string; name: string; phone: string | null; mobile: string | null };
  plan: {
    id: string;
    name: string;
    price: string;
    durationDays: number;
    status: RecordStatus;
  };
  payments?: SubscriptionPaymentDto[];
}

export interface TenantPlanDto {
  id: string;
  name: string;
  description: string | null;
  priceMonthly: string;
  durationDays: number;
  active: boolean;
}

export type TenantSubscriptionStatus = "ACTIVE" | "EXPIRED" | "CANCELLED";

export const tenantSubscriptionStatusLabels: Record<TenantSubscriptionStatus, string> = {
  ACTIVE: "Ativa",
  EXPIRED: "Expirada",
  CANCELLED: "Cancelada",
};

export interface TenantSubscriptionDto {
  id: string;
  companyId: string;
  planId: string;
  status: TenantSubscriptionStatus;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelReason: string | null;
  cancelledAt: string | null;
  changedByUserId: string | null;
  createdAt: string;
  updatedAt: string;
  plan: TenantPlanDto;
}
