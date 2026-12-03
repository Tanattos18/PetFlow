-- Separação em 2 sistemas: o PetFlow Loja deixa de ter agenda, pets,
-- carteira de saúde e WhatsApp (vão para o sistema de Banho e Tosa).
-- Código anterior preservado na tag git v1-completo-antes-da-separacao.
-- ATENÇÃO: apaga os dados dessas tabelas. Faça backup antes em produção.

-- DropForeignKey
ALTER TABLE "Pet" DROP CONSTRAINT "Pet_companyId_fkey";

-- DropForeignKey
ALTER TABLE "Pet" DROP CONSTRAINT "Pet_clientId_fkey";

-- DropForeignKey
ALTER TABLE "Appointment" DROP CONSTRAINT "Appointment_companyId_fkey";

-- DropForeignKey
ALTER TABLE "Appointment" DROP CONSTRAINT "Appointment_clientId_fkey";

-- DropForeignKey
ALTER TABLE "Appointment" DROP CONSTRAINT "Appointment_petId_fkey";

-- DropForeignKey
ALTER TABLE "Appointment" DROP CONSTRAINT "Appointment_serviceId_fkey";

-- DropForeignKey
ALTER TABLE "Appointment" DROP CONSTRAINT "Appointment_staffUserId_fkey";

-- DropForeignKey
ALTER TABLE "Appointment" DROP CONSTRAINT "Appointment_cancelledByUserId_fkey";

-- DropForeignKey
ALTER TABLE "Appointment" DROP CONSTRAINT "Appointment_createdByUserId_fkey";

-- DropForeignKey
ALTER TABLE "SaleItem" DROP CONSTRAINT "SaleItem_appointmentId_fkey";

-- DropForeignKey
ALTER TABLE "PetHealthRecord" DROP CONSTRAINT "PetHealthRecord_companyId_fkey";

-- DropForeignKey
ALTER TABLE "PetHealthRecord" DROP CONSTRAINT "PetHealthRecord_petId_fkey";

-- DropForeignKey
ALTER TABLE "PetHealthRecord" DROP CONSTRAINT "PetHealthRecord_createdByUserId_fkey";

-- DropForeignKey
ALTER TABLE "WhatsAppConfig" DROP CONSTRAINT "WhatsAppConfig_companyId_fkey";

-- DropForeignKey
ALTER TABLE "WhatsAppConfig" DROP CONSTRAINT "WhatsAppConfig_reminderTemplateId_fkey";

-- DropForeignKey
ALTER TABLE "WhatsAppConfig" DROP CONSTRAINT "WhatsAppConfig_readyTemplateId_fkey";

-- DropForeignKey
ALTER TABLE "WhatsAppConfig" DROP CONSTRAINT "WhatsAppConfig_healthReminderTemplateId_fkey";

-- DropForeignKey
ALTER TABLE "WhatsAppTemplate" DROP CONSTRAINT "WhatsAppTemplate_companyId_fkey";

-- DropForeignKey
ALTER TABLE "WhatsAppTemplate" DROP CONSTRAINT "WhatsAppTemplate_createdByUserId_fkey";

-- DropForeignKey
ALTER TABLE "WhatsAppConsent" DROP CONSTRAINT "WhatsAppConsent_companyId_fkey";

-- DropForeignKey
ALTER TABLE "WhatsAppConsent" DROP CONSTRAINT "WhatsAppConsent_clientId_fkey";

-- DropForeignKey
ALTER TABLE "WhatsAppConsent" DROP CONSTRAINT "WhatsAppConsent_updatedByUserId_fkey";

-- DropForeignKey
ALTER TABLE "WhatsAppMessage" DROP CONSTRAINT "WhatsAppMessage_companyId_fkey";

-- DropForeignKey
ALTER TABLE "WhatsAppMessage" DROP CONSTRAINT "WhatsAppMessage_clientId_fkey";

-- DropForeignKey
ALTER TABLE "WhatsAppMessage" DROP CONSTRAINT "WhatsAppMessage_templateId_fkey";

-- DropForeignKey
ALTER TABLE "WhatsAppMessage" DROP CONSTRAINT "WhatsAppMessage_consentId_fkey";

-- DropForeignKey
ALTER TABLE "WhatsAppMessage" DROP CONSTRAINT "WhatsAppMessage_cancelledByUserId_fkey";

-- DropForeignKey
ALTER TABLE "WhatsAppMessage" DROP CONSTRAINT "WhatsAppMessage_createdByUserId_fkey";

-- DropForeignKey
ALTER TABLE "WhatsAppMessageAttempt" DROP CONSTRAINT "WhatsAppMessageAttempt_messageId_fkey";

-- DropForeignKey
ALTER TABLE "WhatsAppWebhookEvent" DROP CONSTRAINT "WhatsAppWebhookEvent_companyId_fkey";

-- DropIndex
DROP INDEX "SaleItem_appointmentId_idx";

-- AlterTable
ALTER TABLE "SaleItem" DROP COLUMN "appointmentId";

-- DropTable
DROP TABLE "Pet";

-- DropTable
DROP TABLE "Appointment";

-- DropTable
DROP TABLE "PetHealthRecord";

-- DropTable
DROP TABLE "WhatsAppConfig";

-- DropTable
DROP TABLE "WhatsAppTemplate";

-- DropTable
DROP TABLE "WhatsAppConsent";

-- DropTable
DROP TABLE "WhatsAppMessage";

-- DropTable
DROP TABLE "WhatsAppMessageAttempt";

-- DropTable
DROP TABLE "WhatsAppWebhookEvent";

-- DropEnum
DROP TYPE "PetSpecies";

-- DropEnum
DROP TYPE "PetSex";

-- DropEnum
DROP TYPE "WhatsAppConfigStatus";

-- DropEnum
DROP TYPE "WhatsAppConsentStatus";

-- DropEnum
DROP TYPE "WhatsAppConsentSource";

-- DropEnum
DROP TYPE "WhatsAppTemplateCategory";

-- DropEnum
DROP TYPE "WhatsAppTemplateApproval";

-- DropEnum
DROP TYPE "WhatsAppMessageStatus";

-- DropEnum
DROP TYPE "WhatsAppMessageOrigin";

-- DropEnum
DROP TYPE "WhatsAppAttemptOutcome";

-- DropEnum
DROP TYPE "WhatsAppWebhookKind";

-- DropEnum
DROP TYPE "AppointmentStatus";

-- DropEnum
DROP TYPE "PetSize";

-- DropEnum
DROP TYPE "PetHealthType";

