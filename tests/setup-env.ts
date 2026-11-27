import "dotenv/config";

const base = process.env.DATABASE_URL;

if (!base) {
  console.error("DATABASE_URL ausente no ambiente para os testes.");
  process.exit(1);
}

/**
 * Banco de teste = nome do banco do .env + "_test" (ex.: petflow → petflow_test).
 * Os testes APAGAM esse banco: ele precisa ser exclusivo do projeto.
 */
export function testDatabaseUrl(): string {
  return base.replace(
    /(postgresql:\/\/[^/]+\/)([^?]+?)(?:_test)?(\?[\s\S]*)?$/,
    (_match, prefix: string, name: string, query?: string) =>
      `${prefix}${name}_test${query ?? ""}`,
  );
}

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = testDatabaseUrl();
process.env.AUTH_COOKIE_SECURE = "false";
// Redefinição de senha pelo painel: habilitada nos testes
process.env.PASSWORD_RESET_ENABLED = "true";
// Cadastro aberto (/cadastro): habilitado nos testes
process.env.REGISTRATION_ENABLED = "true";
// WhatsApp (Etapa 6): provedor mock + segredos locais conhecidos para os
// testes assinarem os webhooks (nunca valores reais)
process.env.WHATSAPP_PROVIDER = "mock";
process.env.WHATSAPP_VERIFY_TOKEN = "petflow-test-verify-token";
process.env.WHATSAPP_APP_SECRET = "petflow-test-app-secret";
process.env.WHATSAPP_COUNTRY_CODE = "55";
