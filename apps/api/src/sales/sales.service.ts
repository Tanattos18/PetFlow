import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, ProductUnit } from "@prisma/client";
import { randomInt } from "node:crypto";
import { PrismaService } from "../prisma/prisma.module";
import type {
  CancelSaleInput,
  CreateSaleInput,
  ListSalesQuery,
} from "@petflow/shared";
import type { AuthContext } from "../common/decorators/auth.decorator";
import { lockOpenCashSession } from "../cash/cash-session.helpers";

const saleSelect = {
  id: true,
  receiptCode: true,
  clientId: true,
  status: true,
  subtotal: true,
  discount: true,
  total: true,
  paymentMethod: true,
  paymentNote: true,
  createdAt: true,
  cancelledAt: true,
  cancelReason: true,
  createdBy: { select: { id: true, name: true } },
  cancelledBy: { select: { id: true, name: true } },
  client: { select: { id: true, name: true } },
  items: {
    select: {
      id: true,
      kind: true,
      productId: true,
      serviceId: true,
      appointmentId: true,
      productName: true,
      productSku: true,
      unit: true,
      unitPrice: true,
      quantity: true,
      subtotal: true,
    },
  },
} as const;

type SaleRecord = Prisma.SaleGetPayload<{ select: typeof saleSelect }>;

function formatSale(sale: SaleRecord) {
  return {
    ...sale,
    subtotal: sale.subtotal.toFixed(2),
    discount: sale.discount.toFixed(2),
    total: sale.total.toFixed(2),
    items: sale.items.map((item) => ({
      ...item,
      unitPrice: item.unitPrice.toFixed(2),
      quantity: item.quantity.toFixed(3),
      subtotal: item.subtotal.toFixed(2),
    })),
  };
}

const RECEIPT_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateReceiptCode(): string {
  let suffix = "";
  for (let i = 0; i < 8; i += 1) {
    suffix += RECEIPT_ALPHABET[randomInt(RECEIPT_ALPHABET.length)];
  }
  return `PF-${suffix}`;
}

interface LockedProduct {
  id: string;
  name: string;
  sku: string | null;
  unit: ProductUnit;
  status: string;
  salePrice: Prisma.Decimal;
  stockQuantity: Prisma.Decimal;
}

interface LockedAppointment {
  id: string;
  clientId: string;
  serviceId: string;
  status: string;
}

interface SaleLine {
  kind: "PRODUCT" | "SERVICE";
  productId: string | null;
  serviceId: string | null;
  appointmentId: string | null;
  name: string;
  sku: string | null;
  unit: ProductUnit;
  quantity: Prisma.Decimal;
  unitPrice: Prisma.Decimal;
  lineSubtotal: Prisma.Decimal;
}

@Injectable()
export class SalesService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async create(auth: AuthContext, input: CreateSaleInput) {
    // Produtos: quantidades somadas por produto (uma linha por produto).
    const quantities = new Map<string, Prisma.Decimal>();
    for (const item of input.items) {
      if (item.kind !== "PRODUCT" || !item.productId) continue;
      const current = quantities.get(item.productId) ?? new Prisma.Decimal(0);
      quantities.set(item.productId, current.plus(new Prisma.Decimal(item.quantity)));
    }

    // Serviços: cada linha mantida (agendamentos diferentes viram linhas
    // diferentes); um mesmo agendamento não pode aparecer duas vezes.
    const serviceItems = input.items.filter((item) => item.kind === "SERVICE");
    const appointmentIds = serviceItems
      .map((item) => item.appointmentId)
      .filter((id): id is string => Boolean(id));
    if (new Set(appointmentIds).size !== appointmentIds.length) {
      throw new BadRequestException("O mesmo agendamento foi incluído mais de uma vez");
    }

    const sortedProductIds = [...quantities.keys()].sort();
    const sortedAppointmentIds = [...appointmentIds].sort();
    const discount = new Prisma.Decimal(input.discount);

    try {
      return await this.prisma.$transaction(async (tx) => {
        // Ordem de lock: sessão de caixa → agendamentos → produtos (sem deadlock).
        const cashSession = await lockOpenCashSession(
          tx,
          auth.companyId,
          "registrar vendas",
        );

        let clientId = input.clientId ?? null;

        const appointments = new Map<string, LockedAppointment>();
        for (const appointmentId of sortedAppointmentIds) {
          const rows = await tx.$queryRaw<LockedAppointment[]>`
            SELECT id, "clientId", "serviceId", status::text AS status
            FROM "Appointment"
            WHERE id = ${appointmentId} AND "companyId" = ${auth.companyId}
            FOR UPDATE`;
          const row = rows[0];
          if (!row) {
            throw new NotFoundException("Agendamento não encontrado");
          }
          if (row.status === "CANCELLED" || row.status === "NO_SHOW") {
            throw new BadRequestException(
              "Agendamento cancelado ou sem comparecimento não pode ser cobrado",
            );
          }
          const charged = await tx.saleItem.findFirst({
            where: { appointmentId: row.id, sale: { status: "COMPLETED" } },
            select: { sale: { select: { receiptCode: true } } },
          });
          if (charged) {
            throw new ConflictException(
              `Agendamento já cobrado na venda ${charged.sale.receiptCode}`,
            );
          }
          // Venda sem cliente herda o tutor do agendamento.
          clientId = clientId ?? row.clientId;
          if (row.clientId !== clientId) {
            throw new BadRequestException("Agendamento pertence a outro cliente");
          }
          appointments.set(row.id, row);
        }

        // Cliente é opcional; leitura simples (sem FOR UPDATE, sem risco de
        // deadlock) feita antes dos locks de produto.
        if (clientId) {
          const client = await tx.client.findFirst({
            where: { id: clientId, companyId: auth.companyId },
            select: { id: true, status: true },
          });
          if (!client) {
            throw new BadRequestException("Cliente inválido ou de outra empresa");
          }
          if (client.status !== "ACTIVE") {
            throw new BadRequestException("Cliente está inativo");
          }
        }

        const serviceIds = [...new Set(serviceItems.map((item) => item.serviceId as string))];
        const services = new Map(
          (
            await tx.service.findMany({
              where: { id: { in: serviceIds }, companyId: auth.companyId },
              select: { id: true, name: true, price: true, status: true },
            })
          ).map((service) => [service.id, service]),
        );

        const products = new Map<string, LockedProduct>();

        for (const productId of sortedProductIds) {
          const rows = await tx.$queryRaw<LockedProduct[]>`
            SELECT id, name, sku, unit, status, "salePrice", "stockQuantity"
            FROM "Product"
            WHERE id = ${productId} AND "companyId" = ${auth.companyId}
            FOR UPDATE`;

          const row = rows[0];
          if (!row) {
            throw new NotFoundException("Produto não encontrado");
          }
          if (row.status !== "ACTIVE") {
            throw new BadRequestException(`Produto "${row.name}" está inativo`);
          }
          products.set(row.id, row);
        }

        let subtotal = new Prisma.Decimal(0);
        const lines: SaleLine[] = [];

        for (const productId of sortedProductIds) {
          const product = products.get(productId);
          if (!product) {
            throw new NotFoundException("Produto não encontrado");
          }

          const quantity = quantities.get(productId) ?? new Prisma.Decimal(0);
          if (product.stockQuantity.lt(quantity)) {
            throw new BadRequestException(
              `Estoque insuficiente para "${product.name}" (disponível: ${product.stockQuantity.toFixed(3)})`,
            );
          }

          const unitPrice = new Prisma.Decimal(product.salePrice);
          // Item em centavos antes de somar: total = soma dos itens do comprovante.
          const lineSubtotal = unitPrice.times(quantity).toDecimalPlaces(2);
          subtotal = subtotal.plus(lineSubtotal);
          lines.push({
            kind: "PRODUCT",
            productId: product.id,
            serviceId: null,
            appointmentId: null,
            name: product.name,
            sku: product.sku,
            unit: product.unit,
            quantity,
            unitPrice,
            lineSubtotal,
          });
        }

        for (const item of serviceItems) {
          const service = services.get(item.serviceId as string);
          if (!service) {
            throw new NotFoundException("Serviço não encontrado");
          }
          const appointment = item.appointmentId
            ? appointments.get(item.appointmentId)
            : undefined;
          if (appointment && appointment.serviceId !== service.id) {
            throw new BadRequestException("Serviço informado não é o do agendamento");
          }
          // Serviço inativo ainda pode ser cobrado quando vem de um agendamento já feito.
          if (service.status !== "ACTIVE" && !appointment) {
            throw new BadRequestException(`Serviço "${service.name}" está inativo`);
          }

          const quantity = new Prisma.Decimal(item.quantity);
          const unitPrice = new Prisma.Decimal(service.price);
          // Item em centavos antes de somar: total = soma dos itens do comprovante.
          const lineSubtotal = unitPrice.times(quantity).toDecimalPlaces(2);
          subtotal = subtotal.plus(lineSubtotal);
          lines.push({
            kind: "SERVICE",
            productId: null,
            serviceId: service.id,
            appointmentId: appointment?.id ?? null,
            name: service.name,
            sku: null,
            unit: "UNIDADE",
            quantity,
            unitPrice,
            lineSubtotal,
          });
        }

        if (discount.gt(subtotal)) {
          throw new BadRequestException("Desconto não pode ser maior que o subtotal da venda");
        }

        const total = subtotal.minus(discount);
        const receiptCode = generateReceiptCode();

        const sale = await tx.sale.create({
          data: {
            companyId: auth.companyId,
            receiptCode,
            clientId,
            clientRequestId: input.clientRequestId ?? null,
            subtotal,
            discount,
            total,
            paymentMethod: input.paymentMethod,
            paymentNote: input.paymentNote ?? null,
            createdByUserId: auth.userId,
            cashSessionId: cashSession.id,
            items: {
              create: lines.map((line) => ({
                kind: line.kind,
                productId: line.productId,
                serviceId: line.serviceId,
                appointmentId: line.appointmentId,
                productName: line.name,
                productSku: line.sku,
                unit: line.unit,
                unitPrice: line.unitPrice,
                quantity: line.quantity,
                subtotal: line.lineSubtotal,
              })),
            },
          },
          select: saleSelect,
        });

        for (const line of lines) {
          if (line.kind !== "PRODUCT" || !line.productId) continue;
          await tx.product.update({
            where: { id: line.productId },
            data: { stockQuantity: { decrement: line.quantity } },
          });
          await tx.stockMovement.create({
            data: {
              companyId: auth.companyId,
              productId: line.productId,
              type: "OUT",
              quantity: line.quantity,
              notes: `Venda ${receiptCode}`,
              reference: receiptCode,
              createdByUserId: auth.userId,
            },
          });
        }

        // Cobrar o agendamento encerra o atendimento e descarta lembrete pendente.
        for (const appointment of appointments.values()) {
          if (appointment.status !== "COMPLETED") {
            await tx.appointment.update({
              where: { id: appointment.id },
              data: { status: "COMPLETED" },
            });
          }
          await tx.whatsAppMessage.updateMany({
            where: {
              companyId: auth.companyId,
              idempotencyKey: `appointment-reminder:${appointment.id}`,
              status: "PENDING",
            },
            data: {
              status: "CANCELLED",
              cancelReason: "Agendamento encerrado",
              cancelledByUserId: auth.userId,
              nextAttemptAt: null,
            },
          });
        }

        // Lançamento financeiro único da venda (unicidade garantida pelo
        // unique (origin, saleId) além da transação atômica).
        await tx.cashMovement.create({
          data: {
            companyId: auth.companyId,
            cashSessionId: cashSession.id,
            type: "IN",
            origin: "SALE",
            inCash: input.paymentMethod === "CASH",
            amount: total,
            description: `Venda ${receiptCode}`,
            saleId: sale.id,
            createdByUserId: auth.userId,
          },
        });

        return formatSale(sale);
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        // Reenvio (internet caiu depois de gravar): devolve a venda já feita,
        // para o caixa mostrar "concluída" em vez de cobrar de novo.
        if (input.clientRequestId) {
          const existing = await this.prisma.sale.findFirst({
            where: { companyId: auth.companyId, clientRequestId: input.clientRequestId },
            select: saleSelect,
          });
          if (existing) return formatSale(existing);
        }
        throw new ConflictException(
          "Venda já registrada para este identificador (possível reenvio)",
        );
      }
      throw error;
    }
  }

  async list(auth: AuthContext, query: ListSalesQuery) {
    const where: Prisma.SaleWhereInput = {
      companyId: auth.companyId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? { receiptCode: { contains: query.search, mode: "insensitive" } }
        : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from
                ? { gte: new Date(`${query.from}T00:00:00.000Z`) }
                : {}),
              ...(query.to
                ? { lte: new Date(`${query.to}T23:59:59.999Z`) }
                : {}),
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.sale.findMany({
        where,
        select: saleSelect,
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.sale.count({ where }),
    ]);

    return {
      items: items.map(formatSale),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async detail(auth: AuthContext, saleId: string) {
    const sale = await this.prisma.sale.findFirst({
      where: { id: saleId, companyId: auth.companyId },
      select: saleSelect,
    });

    if (!sale) {
      throw new NotFoundException("Venda não encontrada");
    }

    return formatSale(sale);
  }

  async cancel(auth: AuthContext, saleId: string, input: CancelSaleInput) {
    return this.prisma.$transaction(async (tx) => {
      const sale = await tx.sale.findFirst({
        where: { id: saleId, companyId: auth.companyId },
        select: {
          id: true,
          receiptCode: true,
          status: true,
          total: true,
          paymentMethod: true,
          items: { select: { kind: true, productId: true, quantity: true } },
        },
      });

      if (!sale) {
        throw new NotFoundException("Venda não encontrada");
      }
      if (sale.status === "CANCELLED") {
        throw new ConflictException("Venda já cancelada");
      }

      const cashSession = await lockOpenCashSession(
        tx,
        auth.companyId,
        "cancelar vendas",
      );

      // Só produtos voltam ao estoque; serviços não têm saldo.
      const productItems = sale.items.filter(
        (item): item is typeof item & { productId: string } =>
          item.kind === "PRODUCT" && item.productId !== null,
      );
      const sortedProductIds = [...new Set(productItems.map((item) => item.productId))].sort();

      for (const productId of sortedProductIds) {
        await tx.$queryRaw`
          SELECT id FROM "Product"
          WHERE id = ${productId} AND "companyId" = ${auth.companyId}
          FOR UPDATE`;
      }

      const updated = await tx.sale.updateMany({
        where: { id: sale.id, status: "COMPLETED" },
        data: {
          status: "CANCELLED",
          cancelledAt: new Date(),
          cancelledByUserId: auth.userId,
          cancelReason: input.reason,
        },
      });

      if (updated.count === 0) {
        throw new ConflictException("Venda já cancelada");
      }

      for (const item of productItems) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stockQuantity: { increment: item.quantity } },
        });
        await tx.stockMovement.create({
          data: {
            companyId: auth.companyId,
            productId: item.productId,
            type: "IN",
            quantity: item.quantity,
            notes: `Cancelamento da venda ${sale.receiptCode}: ${input.reason}`,
            reference: sale.receiptCode,
            createdByUserId: auth.userId,
          },
        });
      }

      // Reversão financeira única do cancelamento na sessão aberta atual.
      await tx.cashMovement.create({
        data: {
          companyId: auth.companyId,
          cashSessionId: cashSession.id,
          type: "OUT",
          origin: "SALE_CANCELMENT",
          inCash: sale.paymentMethod === "CASH",
          amount: sale.total,
          description: `Cancelamento da venda ${sale.receiptCode}`,
          saleId: sale.id,
          createdByUserId: auth.userId,
        },
      });

      const cancelled = await tx.sale.findFirstOrThrow({
        where: { id: sale.id },
        select: saleSelect,
      });

      return formatSale(cancelled);
    });
  }
}
