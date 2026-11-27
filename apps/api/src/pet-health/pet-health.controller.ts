import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  createPetHealthRecordSchema,
  listHealthDueQuerySchema,
  updatePetHealthRecordSchema,
  type CreatePetHealthRecordInput,
  type ListHealthDueQuery,
  type UpdatePetHealthRecordInput,
} from "@petflow/shared";
import { AdminGuard } from "../common/guards/admin.guard";
import { Auth, type AuthContext } from "../common/decorators/auth.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { PetHealthService } from "./pet-health.service";

const dueQueryPipe = new ZodValidationPipe(listHealthDueQuerySchema);

/**
 * Carteira de saúde: qualquer usuário autenticado registra e corrige
 * (operação diária, como pets); excluir um registro é restrito a ADMIN.
 */
@Controller()
export class PetHealthController {
  constructor(@Inject(PetHealthService) private readonly service: PetHealthService) {}

  @Get("pet-health/due")
  due(@Auth() auth: AuthContext, @Query(dueQueryPipe) query: ListHealthDueQuery) {
    return this.service.due(auth, query);
  }

  @Get("pets/:petId/health")
  list(@Auth() auth: AuthContext, @Param("petId") petId: string) {
    return this.service.list(auth, petId);
  }

  @Post("pets/:petId/health")
  create(
    @Auth() auth: AuthContext,
    @Param("petId") petId: string,
    @Body(new ZodValidationPipe(createPetHealthRecordSchema)) body: CreatePetHealthRecordInput,
  ) {
    return this.service.create(auth, petId, body);
  }

  @Patch("pet-health/:id")
  update(
    @Auth() auth: AuthContext,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updatePetHealthRecordSchema)) body: UpdatePetHealthRecordInput,
  ) {
    return this.service.update(auth, id, body);
  }

  @Delete("pet-health/:id")
  @UseGuards(AdminGuard)
  remove(@Auth() auth: AuthContext, @Param("id") id: string) {
    return this.service.remove(auth, id);
  }
}
