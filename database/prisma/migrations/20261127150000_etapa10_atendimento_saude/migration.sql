-- CreateEnum
CREATE TYPE "SaleItemKind" AS ENUM ('PRODUCT', 'SERVICE');

-- CreateEnum
CREATE TYPE "PetSize" AS ENUM ('MINI', 'SMALL', 'MEDIUM', 'LARGE', 'GIANT');

-- CreateEnum
CREATE TYPE "PetHealthType" AS ENUM ('VACCINE', 'DEWORMER', 'ANTIPARASITIC', 'MEDICATION', 'EXAM', 'OTHER');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "WhatsAppMessageOrigin" ADD VALUE 'PET_READY';
ALTER TYPE "WhatsAppMessageOrigin" ADD VALUE 'HEALTH_REMINDER';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AppointmentStatus" ADD VALUE 'CHECKED_IN';
ALTER TYPE "AppointmentStatus" ADD VALUE 'IN_PROGRESS';
ALTER TYPE "AppointmentStatus" ADD VALUE 'READY';

-- AlterTable
ALTER TABLE "Pet" ADD COLUMN     "alerts" TEXT,
ADD COLUMN     "microchip" TEXT,
ADD COLUMN     "size" "PetSize";

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "checkedInAt" TIMESTAMP(3),
ADD COLUMN     "readyAt" TIMESTAMP(3),
ADD COLUMN     "staffUserId" TEXT;

-- AlterTable
ALTER TABLE "SaleItem" ADD COLUMN     "appointmentId" TEXT,
ADD COLUMN     "kind" "SaleItemKind" NOT NULL DEFAULT 'PRODUCT',
ADD COLUMN     "serviceId" TEXT,
ALTER COLUMN "productId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "WhatsAppConfig" ADD COLUMN     "healthReminderLeadDays" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "healthReminderTemplateId" TEXT,
ADD COLUMN     "readyTemplateId" TEXT;

-- CreateTable
CREATE TABLE "PetHealthRecord" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "petId" TEXT NOT NULL,
    "type" "PetHealthType" NOT NULL,
    "name" TEXT NOT NULL,
    "appliedOn" TEXT NOT NULL,
    "nextDueOn" TEXT,
    "notes" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PetHealthRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PetHealthRecord_petId_appliedOn_idx" ON "PetHealthRecord"("petId", "appliedOn");

-- CreateIndex
CREATE INDEX "PetHealthRecord_companyId_nextDueOn_idx" ON "PetHealthRecord"("companyId", "nextDueOn");

-- CreateIndex
CREATE INDEX "Appointment_staffUserId_idx" ON "Appointment"("staffUserId");

-- CreateIndex
CREATE INDEX "SaleItem_appointmentId_idx" ON "SaleItem"("appointmentId");

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_staffUserId_fkey" FOREIGN KEY ("staffUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleItem" ADD CONSTRAINT "SaleItem_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleItem" ADD CONSTRAINT "SaleItem_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PetHealthRecord" ADD CONSTRAINT "PetHealthRecord_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PetHealthRecord" ADD CONSTRAINT "PetHealthRecord_petId_fkey" FOREIGN KEY ("petId") REFERENCES "Pet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PetHealthRecord" ADD CONSTRAINT "PetHealthRecord_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsAppConfig" ADD CONSTRAINT "WhatsAppConfig_readyTemplateId_fkey" FOREIGN KEY ("readyTemplateId") REFERENCES "WhatsAppTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsAppConfig" ADD CONSTRAINT "WhatsAppConfig_healthReminderTemplateId_fkey" FOREIGN KEY ("healthReminderTemplateId") REFERENCES "WhatsAppTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Integridade do item de venda: produto exige productId; serviço exige serviceId
-- e nunca aponta produto; agendamento só em item de serviço.
ALTER TABLE "SaleItem" ADD CONSTRAINT "SaleItem_kind_check" CHECK (
  ("kind" = 'PRODUCT' AND "productId" IS NOT NULL AND "serviceId" IS NULL AND "appointmentId" IS NULL)
  OR ("kind" = 'SERVICE' AND "serviceId" IS NOT NULL AND "productId" IS NULL)
);
