"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "../lib/api";
import { formatBrl } from "../lib/format";
import type { OverviewDto } from "../lib/types";

const REFRESH_MS = 60_000;

function dayLabel(day: string): string {
  return `${day.slice(8, 10)}/${day.slice(5, 7)}`;
}

function timeLabel(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function Card({ title, value, detail, tone = "white" }: {
  title: string;
  value: string;
  detail?: string;
  tone?: "white" | "teal" | "amber";
}) {
  const tones = {
    white: "border-slate-200 bg-white",
    teal: "border-teal-700 bg-teal-700 text-white",
    amber: "border-amber-300 bg-amber-50",
  };
  return (
    <div className={`rounded-xl border p-4 shadow-sm ${tones[tone]}`}>
      <p className={`text-xs font-semibold uppercase tracking-wide ${tone === "teal" ? "text-teal-100" : "text-slate-500"}`}>
        {title}
      </p>
      <p className="mt-1 text-3xl font-bold tabular-nums">{value}</p>
      {detail && <p className={`mt-1 text-sm ${tone === "teal" ? "text-teal-100" : "text-slate-500"}`}>{detail}</p>}
    </div>
  );
}

/** Gráfico de barras: quantidade de vendas por dia (valor no tooltip). */
function SalesChart({ data }: { data: OverviewDto["salesByDay"] }) {
  const max = Math.max(1, ...data.map((row) => row.count));
  const labelEvery = data.length > 14 ? 3 : 1;
  return (
    <div>
      <div className="flex h-48 items-end gap-1" role="img" aria-label="Quantidade de vendas por dia">
        {data.map((row, index) => (
          <div key={row.day} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
            {row.count > 0 && <span className="mb-1 text-[11px] font-semibold text-slate-600">{row.count}</span>}
            <div
              title={`${dayLabel(row.day)}: ${row.count} ${row.count === 1 ? "venda" : "vendas"} · ${formatBrl(row.total)}`}
              className={`w-full rounded-t ${index === data.length - 1 ? "bg-teal-600" : "bg-teal-300"} hover:bg-teal-700`}
              style={{ height: `${(row.count / max) * 100}%`, minHeight: row.count ? 4 : 1 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1 border-t border-slate-200 pt-1">
        {data.map((row, index) => (
          <span key={row.day} className="min-w-0 flex-1 text-center text-[10px] text-slate-400">
            {(data.length - 1 - index) % labelEvery === 0 ? dayLabel(row.day) : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

export function AdminPanel() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<OverviewDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<OverviewDto>(`/api/reports/overview?days=${days}`));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar o painel.");
    }
  }, [days]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  if (error && !data) {
    return <p className="rounded-lg bg-red-50 p-4 text-sm text-red-700">{error}</p>;
  }
  if (!data) {
    return <p className="py-10 text-center text-sm text-slate-500">Carregando o painel...</p>;
  }

  const ticket = data.periodSales.count ? Number(data.periodSales.total) / data.periodSales.count : 0;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {data.cash.open ? (
          <Card
            tone="teal"
            title="No caixa agora"
            value={formatBrl(data.cash.expectedBalance)}
            detail={`Aberto por ${data.cash.openedBy} · ${timeLabel(data.cash.openedAt)}`}
          />
        ) : (
          <Card tone="amber" title="Caixa" value="Fechado" detail="Abra o caixa para vender" />
        )}
        <Card
          title="Vendido hoje"
          value={formatBrl(data.todaySales.total)}
          detail={`${data.todaySales.count} ${data.todaySales.count === 1 ? "venda" : "vendas"}`}
        />
        <Card
          title={`Últimos ${data.days} dias`}
          value={formatBrl(data.periodSales.total)}
          detail={`${data.periodSales.count} ${data.periodSales.count === 1 ? "venda" : "vendas"}`}
        />
        <Card title="Ticket médio" value={formatBrl(ticket)} detail={`por venda, ${data.days} dias`} />
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-slate-800">Vendas por dia</h3>
          <div className="flex gap-1">
            {[7, 30].map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setDays(option)}
                aria-pressed={days === option}
                className={`rounded-md px-3 py-1 text-sm ${days === option ? "bg-teal-700 text-white" : "border border-slate-300 text-slate-600 hover:bg-slate-50"}`}
              >
                {option} dias
              </button>
            ))}
          </div>
        </div>
        <SalesChart data={data.salesByDay} />
        <p className="mt-2 text-xs text-slate-400">Passe o mouse numa barra para ver o valor vendido no dia.</p>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 font-semibold text-slate-800">Quem vendeu</h3>
          {data.salesBySeller.length ? (
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-1">Vendedor</th>
                  <th className="py-1 text-right">Hoje</th>
                  <th className="py-1 text-right">{data.days} dias</th>
                </tr>
              </thead>
              <tbody>
                {data.salesBySeller.map((seller) => (
                  <tr key={seller.userId} className="border-t border-slate-100">
                    <td className="py-2 font-medium text-slate-800">{seller.name}</td>
                    <td className="py-2 text-right tabular-nums">
                      {formatBrl(seller.todayTotal)}
                      <span className="block text-xs text-slate-400">{seller.todayCount} {seller.todayCount === 1 ? "venda" : "vendas"}</span>
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {formatBrl(seller.total)}
                      <span className="block text-xs text-slate-400">{seller.count} {seller.count === 1 ? "venda" : "vendas"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-slate-500">Nenhuma venda no período.</p>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-semibold text-slate-800">Últimas vendas</h3>
            <Link href="/vendas" className="text-sm text-teal-700 hover:underline">Ver todas</Link>
          </div>
          {data.latestSales.length ? (
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-1">Quando</th>
                  <th className="py-1">Vendedor</th>
                  <th className="py-1">Pagamento</th>
                  <th className="py-1 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {data.latestSales.map((sale) => (
                  <tr key={sale.id} className="border-t border-slate-100 hover:bg-slate-50">
                    <td className="py-2">
                      <Link href={`/vendas/${sale.id}`} className="text-teal-700 hover:underline">
                        {timeLabel(sale.createdAt)}
                      </Link>
                    </td>
                    <td className="py-2">{sale.seller}</td>
                    <td className="py-2 text-slate-600">
                      {sale.paymentLabel}
                      <span className="block text-xs text-slate-400">{sale.itemsCount} {sale.itemsCount === 1 ? "item" : "itens"}</span>
                    </td>
                    <td className="py-2 text-right font-semibold tabular-nums">{formatBrl(sale.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-slate-500">Nenhuma venda ainda.</p>
          )}
        </section>
      </div>
    </div>
  );
}
