"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "../lib/api";
import { fetchSession, type Session } from "../lib/session";
import { AdminPanel } from "../components/AdminPanel";

/** Módulos da loja, agrupados por área (só a administradora vê). */
const moduleGroups = [
  {
    title: "Vendas e caixa",
    modules: [
      { name: "Frente de caixa", description: "Venda pelo leitor ou pelo nome, serviços, Pix e troco", href: "/frente-de-caixa" },
      { name: "Vendas", description: "Histórico, comprovantes e cancelamentos", href: "/vendas" },
      { name: "Caixa", description: "Abrir e fechar o caixa, sangria e suprimento", href: "/caixa" },
      { name: "Financeiro", description: "Entradas e saídas do período", href: "/financeiro" },
    ],
  },
  {
    title: "Estoque",
    modules: [
      { name: "Produtos", description: "Cadastro, preços e saldo", href: "/produtos" },
      { name: "Entrada de estoque", description: "Nota inteira pelo leitor", href: "/estoque/entrada" },
      { name: "Etiquetas", description: "Código de barras para imprimir", href: "/etiquetas" },
      { name: "Categorias", description: "Grupos de produtos", href: "/categorias" },
      { name: "Fornecedores", description: "Quem vende para a loja", href: "/fornecedores" },
    ],
  },
  {
    title: "Clientes e serviços",
    modules: [
      { name: "Clientes", description: "Cadastro e histórico de compras", href: "/clientes" },
      { name: "Serviços", description: "Banho, tosa e preços cobrados no caixa", href: "/servicos" },
      { name: "Planos", description: "Pacotes recorrentes vendidos aos clientes", href: "/planos" },
      { name: "Assinaturas", description: "Clientes com plano ativo", href: "/assinaturas" },
    ],
  },
  {
    title: "Gestão",
    modules: [
      { name: "Relatórios", description: "Vendas, estoque, caixa e clientes por período", href: "/relatorios" },
      { name: "Usuários", description: "Quem acessa o sistema", href: "/usuarios" },
      { name: "Faturamento", description: "Assinatura da loja no PetFlow", href: "/faturamento" },
    ],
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

      {isAdmin && (
        <section className="space-y-4">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Módulos</h3>
          <div className="grid gap-4 md:grid-cols-2">
            {moduleGroups.map((group) => (
              <div key={group.title} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <h4 className="mb-2 font-semibold text-slate-800">{group.title}</h4>
                <ul className="divide-y divide-slate-100">
                  {group.modules.map((module) => (
                    <li key={module.href}>
                      <Link href={module.href} className="flex items-baseline justify-between gap-3 py-2 hover:text-teal-700">
                        <span className="font-medium text-slate-800">{module.name}</span>
                        <span className="text-right text-xs text-slate-500">{module.description}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="text-sm text-slate-500 hover:underline disabled:opacity-60"
          >
            {loggingOut ? "Saindo..." : "Sair"}
          </button>
        </section>
      )}
    </div>
  );
}
