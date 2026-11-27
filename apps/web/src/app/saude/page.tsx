"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "../../lib/api";
import { fetchSession, type Session } from "../../lib/session";
import { todayLocal } from "../../lib/format";
import {
  petHealthTypeLabels,
  petSpeciesLabels,
  type HealthDueItemDto,
} from "../../lib/types";

interface DueResponse {
  today: string;
  items: HealthDueItemDto[];
  total: number;
  overdue: number;
  page: number;
  pageSize: number;
}

const ranges = [
  { days: 7, label: "Próximos 7 dias" },
  { days: 30, label: "Próximos 30 dias" },
  { days: 90, label: "Próximos 90 dias" },
];

function brDay(day: string): string {
  const [year, month, date] = day.split("-");
  return `${date}/${month}/${year}`;
}

function onlyDigits(value: string): string {
  return value.replace(/\D+/g, "");
}

export default function SaudePage() {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(30);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<DueResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        days: String(days),
        today: todayLocal(),
        page: String(page),
        pageSize: "50",
      });
      setData(await api<DueResponse>(`/api/pet-health/due?${params.toString()}`));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar as vacinas.");
    }
  }, [days, page]);

  useEffect(() => {
    if (session) void load();
  }, [session, load]);

  if (loading || !session) {
    return <p className="py-16 text-center text-sm text-slate-500">Carregando...</p>;
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Vacinas e saúde</h2>
          <p className="text-sm text-slate-500">
            Doses atrasadas e a vencer — ótimas para chamar o cliente de volta.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/pets"
            className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Pets
          </Link>
          <Link
            href="/"
            className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Início
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {ranges.map((range) => (
          <button
            key={range.days}
            type="button"
            onClick={() => {
              setDays(range.days);
              setPage(1);
            }}
            className={`rounded-md px-3 py-1.5 text-sm ${
              days === range.days
                ? "bg-teal-700 font-medium text-white"
                : "border border-slate-300 text-slate-700 hover:bg-slate-50"
            }`}
          >
            {range.label}
          </button>
        ))}
        {data && (
          <span className="ml-auto text-sm text-slate-600">
            {data.total} dose{data.total === 1 ? "" : "s"}
            {data.overdue > 0 && (
              <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
                {data.overdue} atrasada{data.overdue === 1 ? "" : "s"}
              </span>
            )}
          </span>
        )}
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <th className="px-4 py-3">Vence</th>
              <th className="px-4 py-3">Pet</th>
              <th className="px-4 py-3">Item</th>
              <th className="px-4 py-3">Tutor</th>
              <th className="px-4 py-3 text-right">Contato</th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((item) => {
              const phone = item.pet.client.mobile || item.pet.client.phone;
              const digits = phone ? onlyDigits(phone) : "";
              const waNumber = digits.length >= 10 && !digits.startsWith("55") ? `55${digits}` : digits;
              return (
                <tr key={item.id} className="border-b border-slate-100">
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        item.daysUntilDue < 0
                          ? "bg-red-100 text-red-700"
                          : item.daysUntilDue <= 7
                            ? "bg-amber-100 text-amber-800"
                            : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {brDay(item.nextDueOn as string)}
                    </span>
                    <p className="mt-1 text-xs text-slate-500">
                      {item.daysUntilDue < 0
                        ? `${-item.daysUntilDue} dia${item.daysUntilDue === -1 ? "" : "s"} de atraso`
                        : item.daysUntilDue === 0
                          ? "Hoje"
                          : `em ${item.daysUntilDue} dia${item.daysUntilDue === 1 ? "" : "s"}`}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <Link href={`/pets/${item.pet.id}`} className="font-medium text-teal-700 hover:underline">
                      {item.pet.name}
                    </Link>
                    <p className="text-xs text-slate-500">{petSpeciesLabels[item.pet.species]}</p>
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {item.name}
                    <p className="text-xs text-slate-500">
                      {petHealthTypeLabels[item.type]} · última em {brDay(item.appliedOn)}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/clientes/${item.pet.client.id}`}
                      className="text-teal-700 hover:underline"
                    >
                      {item.pet.client.name}
                    </Link>
                    {phone && <p className="text-xs text-slate-500">{phone}</p>}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {waNumber ? (
                      <a
                        href={`https://wa.me/${waNumber}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-medium text-teal-700 hover:underline"
                      >
                        Abrir WhatsApp
                      </a>
                    ) : (
                      <span className="text-xs text-slate-400">Sem telefone</span>
                    )}
                  </td>
                </tr>
              );
            })}
            {data && data.items.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                  Nenhuma dose atrasada ou a vencer neste período.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-between text-sm text-slate-600">
          <span>
            Página {page} de {pages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
              className="rounded-md border border-slate-300 px-3 py-1.5 disabled:opacity-50"
            >
              Anterior
            </button>
            <button
              type="button"
              disabled={page >= pages}
              onClick={() => setPage((value) => value + 1)}
              className="rounded-md border border-slate-300 px-3 py-1.5 disabled:opacity-50"
            >
              Próxima
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
