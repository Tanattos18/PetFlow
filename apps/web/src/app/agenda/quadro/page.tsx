"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, ApiError } from "../../../lib/api";
import { fetchSession, type Session } from "../../../lib/session";
import { formatDayTitle, formatLocalTime, shiftDay, todayLocal } from "../../../lib/format";
import {
  appointmentNextStep,
  appointmentStatusLabels,
  petSizeLabels,
  petSpeciesLabels,
  type AppointmentDto,
  type AppointmentStatus,
  type StaffOptionDto,
} from "../../../lib/types";

const REFRESH_MS = 30_000;

/** Colunas do quadro, na ordem do atendimento. */
const columns: Array<{ title: string; statuses: AppointmentStatus[]; accent: string }> = [
  { title: "A chegar", statuses: ["SCHEDULED", "CONFIRMED"], accent: "border-t-sky-400" },
  { title: "Chegou", statuses: ["CHECKED_IN"], accent: "border-t-violet-400" },
  { title: "Em atendimento", statuses: ["IN_PROGRESS"], accent: "border-t-amber-400" },
  { title: "Pronto para buscar", statuses: ["READY"], accent: "border-t-emerald-500" },
  { title: "Entregue", statuses: ["COMPLETED"], accent: "border-t-teal-600" },
];

export default function QuadroPage() {
  const router = useRouter();

  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [day, setDay] = useState(() => todayLocal());
  const [staffUserId, setStaffUserId] = useState("");
  const [staff, setStaff] = useState<StaffOptionDto[]>([]);
  const [items, setItems] = useState<AppointmentDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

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

  useEffect(() => {
    if (!session) return;
    api<StaffOptionDto[]>("/api/appointments/staff")
      .then(setStaff)
      .catch(() => setStaff([]));
  }, [session]);

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams({ day });
      if (staffUserId) params.set("staffUserId", staffUserId);
      const data = await api<{ day: string; items: AppointmentDto[] }>(
        `/api/appointments/board?${params.toString()}`,
      );
      setItems(data.items);
      setUpdatedAt(new Date());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar o quadro.");
    }
  }, [day, staffUserId]);

  useEffect(() => {
    if (!session) return;
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [session, load]);

  async function advance(appointment: AppointmentDto) {
    const step = appointmentNextStep[appointment.status];
    if (!step) return;
    setBusyId(appointment.id);
    try {
      await api(`/api/appointments/${appointment.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: step.status }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Não foi possível atualizar o status.");
    } finally {
      setBusyId(null);
    }
  }

  if (loading || !session) {
    return <p className="py-16 text-center text-sm text-slate-500">Carregando...</p>;
  }

  const inputClass =
    "rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none";
  const waitingCharge = items.filter(
    (item) => (item.status === "READY" || item.status === "COMPLETED") && !item.charge,
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Quadro de banho e tosa</h2>
          <p className="text-sm text-slate-500">
            {formatDayTitle(day)} · {items.length} atendimento{items.length === 1 ? "" : "s"}
            {waitingCharge > 0 ? ` · ${waitingCharge} aguardando cobrança` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/agenda/novo"
            className="rounded-md bg-teal-700 px-3 py-2 text-sm font-medium text-white hover:bg-teal-800"
          >
            Novo agendamento
          </Link>
          <Link
            href="/agenda"
            className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Agenda em lista
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDay(shiftDay(day, -1))}
            aria-label="Dia anterior"
            className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            ←
          </button>
          <button
            type="button"
            onClick={() => setDay(todayLocal())}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Hoje
          </button>
          <button
            type="button"
            onClick={() => setDay(shiftDay(day, 1))}
            aria-label="Próximo dia"
            className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            →
          </button>
        </div>
        <div>
          <label htmlFor="board-staff" className="mb-1 block text-sm text-slate-700">
            Profissional
          </label>
          <select
            id="board-staff"
            value={staffUserId}
            onChange={(event) => setStaffUserId(event.target.value)}
            className={inputClass}
          >
            <option value="">Todos</option>
            {staff.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </select>
        </div>
        <p className="ml-auto text-xs text-slate-400">
          Atualiza sozinho a cada 30 s
          {updatedAt ? ` · última às ${updatedAt.toLocaleTimeString("pt-BR")}` : ""}
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-5">
        {columns.map((column) => {
          const cards = items.filter((item) => column.statuses.includes(item.status));
          return (
            <section
              key={column.title}
              aria-label={column.title}
              className={`rounded-lg border border-slate-200 border-t-4 bg-slate-50 p-3 ${column.accent}`}
            >
              <h3 className="mb-3 flex items-center justify-between text-sm font-semibold text-slate-700">
                {column.title}
                <span className="rounded-full bg-white px-2 py-0.5 text-xs text-slate-500">
                  {cards.length}
                </span>
              </h3>
              <ul className="space-y-3">
                {cards.map((appointment) => {
                  const step = appointmentNextStep[appointment.status];
                  const phone = appointment.client.phone || appointment.client.mobile;
                  return (
                    <li
                      key={appointment.id}
                      className="rounded-md border border-slate-200 bg-white p-3 text-sm shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-slate-900">
                          {appointment.pet?.name ?? appointment.client.name}
                        </p>
                        <span className="shrink-0 text-xs font-medium text-slate-500">
                          {formatLocalTime(appointment.startLocal)}
                        </span>
                      </div>
                      {appointment.pet && (
                        <p className="text-xs text-slate-500">
                          {petSpeciesLabels[appointment.pet.species]}
                          {appointment.pet.breed ? ` · ${appointment.pet.breed}` : ""}
                          {appointment.pet.size ? ` · ${petSizeLabels[appointment.pet.size]}` : ""}
                        </p>
                      )}
                      {appointment.pet?.alerts && (
                        <p className="mt-1 rounded bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800">
                          ⚠ {appointment.pet.alerts}
                        </p>
                      )}
                      <p className="mt-2 text-slate-700">{appointment.service.name}</p>
                      <p className="text-xs text-slate-500">
                        {appointment.client.name}
                        {phone ? ` · ${phone}` : ""}
                      </p>
                      {appointment.staff && (
                        <p className="text-xs text-slate-500">Com {appointment.staff.name}</p>
                      )}
                      {column.statuses.length > 1 && (
                        <p className="mt-1 text-xs text-slate-400">
                          {appointmentStatusLabels[appointment.status]}
                        </p>
                      )}

                      <div className="mt-3 flex flex-wrap gap-2">
                        {step && (
                          <button
                            type="button"
                            disabled={busyId === appointment.id}
                            onClick={() => void advance(appointment)}
                            className="rounded-md bg-teal-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60"
                          >
                            {busyId === appointment.id ? "Salvando..." : step.label}
                          </button>
                        )}
                        {appointment.charge ? (
                          <span className="rounded-md bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800">
                            Pago · {appointment.charge.receiptCode}
                          </span>
                        ) : (
                          <Link
                            href={`/pdv?agendamento=${appointment.id}`}
                            className="rounded-md border border-teal-700 px-2.5 py-1 text-xs font-medium text-teal-800 hover:bg-teal-50"
                          >
                            Cobrar
                          </Link>
                        )}
                        <Link
                          href={`/agenda/${appointment.id}`}
                          className="px-1 py-1 text-xs text-slate-500 hover:underline"
                        >
                          Detalhe
                        </Link>
                      </div>
                    </li>
                  );
                })}
                {!cards.length && (
                  <li className="rounded-md border border-dashed border-slate-300 px-3 py-6 text-center text-xs text-slate-400">
                    Nenhum pet aqui.
                  </li>
                )}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
