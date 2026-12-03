import "./load-env";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().default(3001),
  DATABASE_URL: z.string().min(1, "DATABASE_URL é obrigatória"),
  AUTH_COOKIE_NAME: z.string().default("petflow_session"),
  AUTH_SESSION_TTL_HOURS: z.coerce.number().int().positive().default(12),
  AUTH_COOKIE_SECURE: z
    .string()
    .optional()
    .transform((value) => value === "true"),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().nonnegative().default(5),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce
    .number()
    .int()
    .nonnegative()
    .default(15 * 60 * 1000),
  // Redefinição de senha pelo painel (/redefinir-senha) — desabilitada por
  // padrão; habilitar apenas em ambiente local/controllado (sem verificação
  // por token de e-mail nesta versão)
  PASSWORD_RESET_ENABLED: z
    .string()
    .optional()
    .transform((value) => value === "true"),
  // Cadastro aberto (/cadastro) — cria empresa nova + administrador.
  // Desabilitado por padrão; habilitar apenas onde o registro público for
  // desejado (local/controllado; sem verificação anti-abuso nesta versão)
  REGISTRATION_ENABLED: z
    .string()
    .optional()
    .transform((value) => value === "true"),
  // Entrada automática da demonstração (GET /api/auth/demo-login): abre o
  // painel já logado como DEMO_AUTOLOGIN_EMAIL, sem tela de login.
  // Desligada por padrão; nunca funciona com NODE_ENV=production e só
  // aceita acessos do próprio computador (loopback).
  DEMO_AUTOLOGIN_ENABLED: z
    .string()
    .optional()
    .transform((value) => value === "true"),
  DEMO_AUTOLOGIN_EMAIL: z.string().trim().toLowerCase().email().default("admin@mundopet.test"),
  APP_ORIGINS: z.string().default("http://localhost:3000"),
  // Pix do caixa: QR "copia e cola" com o valor da venda (frente de caixa).
  // Sem PIX_KEY o caixa não mostra QR. Dados reais só no .env local.
  PIX_KEY: z.string().trim().optional(),
  PIX_NAME: z.string().trim().min(1).default("Pet Shop"),
  PIX_CITY: z.string().trim().min(1).default("Sao Paulo"),
  PIX_BANK: z.string().trim().optional(),
  // WhatsApp (Etapa 6) — segredos somente aqui, nunca no frontend/Git
  WHATSAPP_PROVIDER: z.enum(["mock", "meta"]).default("mock"),
  WHATSAPP_ACCESS_TOKEN: z.string().optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().optional(),
  WHATSAPP_APP_SECRET: z.string().optional(),
  WHATSAPP_API_VERSION: z.string().default("v21.0"),
  WHATSAPP_COUNTRY_CODE: z.string().regex(/^\d{1,3}$/, "Código do país inválido").default("55"),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  console.error("Configuração da API inválida:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

export const allowedOrigins = env.APP_ORIGINS.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
