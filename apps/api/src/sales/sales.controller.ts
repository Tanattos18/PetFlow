import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  cancelSaleSchema,
  createSaleSchema,
  listSalesQuerySchema,
  type CancelSaleInput,
  type CreateSaleInput,
  type ListSalesQuery,
} from "@petflow/shared";
import { AdminGuard } from "../common/guards/admin.guard";
import { Auth, type AuthContext } from "../common/decorators/auth.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { SalesService } from "./sales.service";
import { env } from "../config/env";

const listSalesPipe = new ZodValidationPipe(listSalesQuerySchema);

@Controller("sales")
export class SalesController {
  constructor(@Inject(SalesService) private readonly salesService: SalesService) {}

  @Post()
  create(
    @Auth() auth: AuthContext,
    @Body(new ZodValidationPipe(createSaleSchema)) body: CreateSaleInput,
  ) {
    return this.salesService.create(auth, body);
  }

  @Get()
  list(@Auth() auth: AuthContext, @Query(listSalesPipe) query: ListSalesQuery) {
    return this.salesService.list(auth, query);
  }

  /** Recebedor do Pix mostrado no caixa (QR com o valor); null = não configurado. */
  @Get("pix")
  pix() {
    // shortcut: uma chave Pix por instalação (.env); com várias lojas, mover para o cadastro da empresa.
    if (!env.PIX_KEY) return { pix: null };
    return {
      pix: { key: env.PIX_KEY, name: env.PIX_NAME, city: env.PIX_CITY, bank: env.PIX_BANK ?? null },
    };
  }

  @Get(":id")
  detail(@Auth() auth: AuthContext, @Param("id") id: string) {
    return this.salesService.detail(auth, id);
  }

  @Post(":id/cancel")
  @UseGuards(AdminGuard)
  cancel(
    @Auth() auth: AuthContext,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(cancelSaleSchema)) body: CancelSaleInput,
  ) {
    return this.salesService.cancel(auth, id, body);
  }
}
