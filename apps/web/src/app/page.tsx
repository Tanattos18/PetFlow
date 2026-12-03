"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "../lib/api";
import { fetchSession, type Session } from "../lib/session";
import { AdminPanel } from "../components/AdminPanel";

const plannedModules = [
  {
    name: "Frente de caixa",
    description: "Venda pelo leitor de código de barras, em tela cheia, com troco e atalhos",
    href: "/frente-de-caixa",
  },
  {
    name: "Entrada de estoque",
    description: "Dê entrada na nota passando os produtos no leitor",
    href: "/estoque/entrada",
  },
  {
    name: "Etiquetas",
    description: "Imprima códigos de barras para produtos sem código e prateleiras",
    href: "/etiquetas",
  },
  {
    name: "Produtos e estoque",
    description: "Catálogo, categorias, fornecedores e movimentações",
    href: "/produtos",
  },
  {
    name: "Vendas e PDV",
    description: "Frente de caixa, comprovantes e histórico de vendas",
    href: "/pdv",
  },
  {
    name: "Caixa e financeiro",
    description: "Sessões de caixa, movimentações e conciliação",
    href: "/caixa",
  },
  {
    name: "Clientes e animais",
    description: "Cadastro de tutores, pets e fichas",
    href: "/clientes",
  },
  {
    name: "Serviços",
    description: "Catálogo de serviços, preços e durações",
    href: "/servicos",
  },
  {
    name: "Automação WhatsApp",
    description: "Integração com a Cloud API, templates, consentimento e envios",
    href: "/whatsapp",
  },
  {
    name: "Dashboard",
    description: "Indicadores de vendas, caixa, estoque e clientes",
    href: "/dashboard",
  },
  {
    name: "Relatórios",
    description: "Vendas, estoque, caixa, clientes e WhatsApp por período",
    href: "/relatorios",
  },
  {
    name: "Agendamentos",
    description: "Agenda diária de banho e tosa com lembretes no WhatsApp",
    href: "/agenda",
  },
  {
    name: "Quadro do dia",
    description: "Chegou, em atendimento, pronto para buscar — e cobrança no PDV",
    href: "/agenda/quadro",
  },
  {
    name: "Vacinas e saúde",
    description: "Carteira de saúde dos pets e doses atrasadas ou a vencer",
    href: "/saude",
  },
  {
    name: "Assinaturas",
    description: "Planos recorrentes e assinaturas de clientes",
    href: "/assinaturas",
  },
  {
    name: "Faturamento",
    description: "Assinatura da empresa no PetFlow (billing do SaaS)",
    href: "/faturamento",
  },
];

export default function HomePage() {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    fetchSession().then((value) => {
      if (!value) {
        router.replace("/login");
        return;
      }
      setSession(value);
      setLoading(false);
    });
  }, [router]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await api("/api/auth/logout", {
        method: "POST",
        redirectOnUnauthorized: false,
      });
    } finally {
      window.location.href = "/login";
    }
  }

  if (loading || !session) {
    return (
      <p className="py-16 text-center text-sm text-slate-500">Carregando sessão...</p>
    );
  }

  const isAdmin = session.user.role === "ADMIN";

  return (
    <div className="space-y-8">
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-slate-900">{session.company.name}</h2>
          <p className="text-sm text-slate-500">Olá, {session.user.name}.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/frente-de-caixa"
            className="rounded-lg bg-emerald-600 px-5 py-3 text-base font-semibold text-white shadow hover:bg-emerald-700"
          >
            Frente de caixa
          </Link>
          <Link
            href="/caixa"
            className="rounded-lg border border-teal-700 px-4 py-3 text-sm font-medium text-teal-800 hover:bg-teal-50"
          >
            Abrir / fechar caixa
          </Link>
          <Link
            href="/produtos"
            className="rounded-lg border border-teal-700 px-4 py-3 text-sm font-medium text-teal-800 hover:bg-teal-50"
          >
            Produtos
          </Link>
        </div>
      </section>

      {isAdmin && <AdminPanel />}

      <details open={!isAdmin} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-slate-500">
          Todos os módulos
        </summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {plannedModules.map((module) => (
            <Link
              key={module.name}
              href={module.href}
              className="block rounded-lg border border-slate-200 p-4 hover:border-teal-400 hover:shadow-md"
            >
              <h4 className="font-medium text-slate-800">{module.name}</h4>
              <p className="text-sm text-slate-500">{module.description}</p>
            </Link>
          ))}
        </div>
        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className="mt-4 text-sm text-slate-500 hover:underline disabled:opacity-60"
        >
          {loggingOut ? "Saindo..." : "Sair"}
        </button>
      </details>
    </div>
  );
}
