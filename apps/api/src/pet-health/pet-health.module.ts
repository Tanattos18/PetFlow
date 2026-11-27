import { Module } from "@nestjs/common";
import { PetHealthController } from "./pet-health.controller";
import { PetHealthService } from "./pet-health.service";

@Module({
  controllers: [PetHealthController],
  providers: [PetHealthService],
})
export class PetHealthModule {}
