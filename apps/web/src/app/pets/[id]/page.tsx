"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { api, ApiError } from "../../../lib/api";
import { fetchSession, type Session } from "../../../lib/session";
import { formatLocalDateShort, formatLocalTime, todayLocal } from "../../../lib/format";
import {
  appointmentStatusClasses,
  appointmentStatusLabels,
  petHealthTypeLabels,
  petSexLabels,
  petSizeLabels,
  petSpeciesLabels,
  type AppointmentDto,
  type Paginated,
  type PetDto,
  type PetHealthRecordDto,
  type PetHealthType,
} from "../../../lib/types";

const emptyForm = {
  type: "VACCINE" as PetHealthType,
  name: "",
  appliedOn: "",
  nextDueOn: "",
  notes: "",
};

/** Sugestões rápidas de intervalo até a próxima dose. */
const nextDoseShortcuts: Array<{ label: string; days: number }> = [
  { label: "30 dias", days: 30 },
  { label: "3 meses", days: 90 },
  { label: "6 meses", days: 182 },
  { label: "1 ano", days: 365 },
];

function brDay(day: string): string {
  const [year, month, date] = day.split("-");
  return `${date}/${month}/${year}`;
}

function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function ageFrom(birthDate: string | null): string | null {
  if (!birthDate) return null;
  const birth = new Date(`${birthDate}T00:00:00`);
  const now = new Date();
  let months = (now.getFullYear() - birth.getFullYear()) * 12 + now.getMonth() - birth.getMonth();
  if (now.getDate() < birth.getDate()) months -= 1;
  if (months < 0) return null;
  if (months < 12) return `${months} ${months === 1 ? "mês" : "meses"}`;
  const years = Math.floor(months / 12);
  return `${years} ${years === 1 ? "ano" : "anos"}`;
}

export default function PetFichaPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const petId = params.id;

  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [pet, setPet] = useState<PetDto | null>(null);
  const [records, setRecords] = useState<PetHealthRecordDto[]>([]);
  const [appointments, setAppointments] = useState<AppointmentDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(() => ({ ...emptyForm, appliedOn: todayLocal() }));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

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
      const [petData, recordData, appointmentData] = await Promise.all([
        api<PetDto>(`/api/pets/${petId}`),
        api<PetHealthRecordDto[]>(`/api/pets/${petId}/health`),
        api<Paginated<AppointmentDto>>(`/api/appointments?petId=${petId}&pageSize=100`),
      ]);
      setPet(petData);
      setRecords(recordData);
      setAppointments([...appointmentData.items].reverse().slice(0, 10));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar o pet.");
    }
  }, [petId]);

  useEffect(() => {
    if (session) void load();
  }, [session, load]);

  function resetForm() {
    setEditingId(null);
    setForm({ ...emptyForm, appliedOn: todayLocal() });
    setFieldErrors({});
  }

  function startEdit(record: PetHealthRecordDto) {
    setEditingId(record.id);
    setForm({
      type: record.type,
      name: record.name,
      appliedOn: record.appliedOn,
      nextDueOn: record.nextDueOn ?? "",
      notes: record.notes ?? "",
    });
    setFieldErrors({});
  }

  function repeatDose(record: PetHealthRecordDto) {
    setEditingId(null);
    setForm({
      type: record.type,
      name: record.name,
      appliedOn: todayLocal(),
      nextDueOn: "",
      notes: "",
    });
    setFieldErrors({});
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setNotice(null);
    setError(null);
    setFieldErrors({});

    const issues: Record<string, string> = {};
    if (form.name.trim().length < 2) issues.name = "Informe o nome (ex.: V10, Antirrábica)";
    if (!form.appliedOn) issues.appliedOn = "Informe a data de aplicação";
    if (form.nextDueOn && form.nextDueOn <= form.appliedOn) {
      issues.nextDueOn = "A próxima dose deve ser depois da aplicação";
    }
    if (Object.keys(issues).length) {
      setFieldErrors(issues);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        type: form.type,
        name: form.name.trim(),
        appliedOn: form.appliedOn,
        nextDueOn: form.nextDueOn || null,
        notes: form.notes.trim() || null,
        utcOffsetMinutes: -new Date().getTimezoneOffset(),
      };
      if (editingId) {
        await api(`/api/pet-health/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        setNotice("Registro atualizado.");
      } else {
        await api(`/api/pets/${petId}/health`, {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setNotice(
          payload.nextDueOn
            ? `Registrado. Próxima dose em ${brDay(payload.nextDueOn)}.`
            : "Registrado.",
        );
      }
      resetForm();
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.issues?.length) {
        const mapped: Record<string, string> = {};
        for (const issue of err.issues) mapped[issue.path] = issue.message;
        setFieldErrors(mapped);
      }
      setError(err instanceof ApiError ? err.message : "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(record: PetHealthRecordDto) {
    if (!window.confirm(`Excluir o registro "${record.name}" de ${brDay(record.appliedOn)}?`)) {
      return;
    }
    try {
      await api(`/api/pet-health/${record.id}`, { method: "DELETE" });
      setNotice("Registro excluído.");
      if (editingId === record.id) resetForm();
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Não foi possível excluir.");
    }
  }

  if (loading || !session) {
    return <p className="py-16 text-center text-sm text-slate-500">Carregando...</p>;
  }

  if (!pet) {
    return (
      <div className="space-y-4">
        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}
        <Link href="/pets" className="text-sm text-teal-700 hover:underline">
          Voltar aos pets
        </Link>
      </div>
    );
  }

  const inputClass =
    "w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none";
  const today = todayLocal();
  const isAdmin = session.user.role === "ADMIN";
  const age = ageFrom(pet.birthDate);

  // Dose mais recente de cada item: só ela conta para "atrasada / em dia".
  const latestKeys = new Set<string>();
  const latestIds = new Set<string>();
  for (const record of records) {
    const key = `${record.type}|${record.name.trim().toLowerCase()}`;
    if (!latestKeys.has(key)) {
      latestKeys.add(key);
      latestIds.add(record.id);
    }
  }

  function dueBadge(record: PetHealthRecordDto) {
    if (!record.nextDueOn) return null;
    if (!latestIds.has(record.id)) {
      return <span className="text-xs text-slate-400">Substituída por dose mais nova</span>;
    }
    if (record.nextDueOn < today) {
      return (
        <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
          Atrasada desde {brDay(record.nextDueOn)}
        </span>
      );
    }
    if (record.nextDueOn <= addDays(today, 30)) {
      return (
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
          Vence em {brDay(record.nextDueOn)}
        </span>
      );
    }
    return (
      <span className="rounded-full bg-teal-50 px-2 py-0.5 text-xs text-teal-700">
        Próxima em {brDay(record.nextDueOn)}
      </span>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">{pet.name}</h2>
          <p className="text-sm text-slate-500">
            {petSpeciesLabels[pet.species]}
            {pet.breed ? ` · ${pet.breed}` : ""}
            {age ? ` · ${age}` : ""}
            {pet.client ? (
              <>
                {" · Tutor "}
                <Link href={`/clientes/${pet.client.id}`} className="text-teal-700 hover:underline">
                  {pet.client.name}
                </Link>
              </>
            ) : null}
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/agenda/novo"
            className="rounded-md bg-teal-700 px-3 py-2 text-sm font-medium text-white hover:bg-teal-800"
          >
            Agendar
          </Link>
          <Link
            href="/pets"
            className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Voltar
          </Link>
        </div>
      </div>

      {notice && (
        <div className="rounded-md border border-teal-200 bg-teal-50 px-3 py-2 text-sm text-teal-800">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {pet.alerts && (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <strong>Atenção da equipe:</strong> {pet.alerts}
        </div>
      )}

      <div className="grid gap-4 rounded-lg border border-slate-200 bg-white p-6 shadow-sm sm:grid-cols-3">
        <div>
          <p className="text-xs uppercase text-slate-400">Sexo</p>
          <p className="mt-1 text-sm text-slate-800">{petSexLabels[pet.sex]}</p>
        </div>
        <div>
          <p className="text-xs uppercase text-slate-400">Porte</p>
          <p className="mt-1 text-sm text-slate-800">{pet.size ? petSizeLabels[pet.size] : "—"}</p>
        </div>
        <div>
          <p className="text-xs uppercase text-slate-400">Peso</p>
          <p className="mt-1 text-sm text-slate-800">{pet.weight ? `${pet.weight} kg` : "—"}</p>
        </div>
        <div>
          <p className="text-xs uppercase text-slate-400">Nascimento</p>
          <p className="mt-1 text-sm text-slate-800">
            {pet.birthDate ? brDay(pet.birthDate) : "—"}
          </p>
        </div>
        <div>
          <p className="text-xs uppercase text-slate-400">Cor</p>
          <p className="mt-1 text-sm text-slate-800">{pet.color || "—"}</p>
        </div>
        <div>
          <p className="text-xs uppercase text-slate-400">Microchip</p>
          <p className="mt-1 text-sm text-slate-800">{pet.microchip || "—"}</p>
        </div>
        {pet.notes && (
          <div className="sm:col-span-3">
            <p className="text-xs uppercase text-slate-400">Observações</p>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{pet.notes}</p>
          </div>
        )}
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-500">
          Carteira de saúde
        </h3>

        <form onSubmit={handleSubmit} noValidate className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="health-type" className="mb-1 block text-sm text-slate-700">
              Tipo
            </label>
            <select
              id="health-type"
              value={form.type}
              onChange={(event) => setForm({ ...form, type: event.target.value as PetHealthType })}
              className={inputClass}
            >
              {(Object.keys(petHealthTypeLabels) as PetHealthType[]).map((type) => (
                <option key={type} value={type}>
                  {petHealthTypeLabels[type]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="health-name" className="mb-1 block text-sm text-slate-700">
              Nome *
            </label>
            <input
              id="health-name"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="V10, Antirrábica, Bravecto..."
              className={inputClass}
            />
            {fieldErrors.name && <p className="mt-1 text-xs text-red-600">{fieldErrors.name}</p>}
          </div>
          <div>
            <label htmlFor="health-applied" className="mb-1 block text-sm text-slate-700">
              Aplicado em *
            </label>
            <input
              id="health-applied"
              type="date"
              value={form.appliedOn}
              onChange={(event) => setForm({ ...form, appliedOn: event.target.value })}
              className={inputClass}
            />
            {fieldErrors.appliedOn && (
              <p className="mt-1 text-xs text-red-600">{fieldErrors.appliedOn}</p>
            )}
          </div>
          <div>
            <label htmlFor="health-next" className="mb-1 block text-sm text-slate-700">
              Próxima dose
            </label>
            <input
              id="health-next"
              type="date"
              value={form.nextDueOn}
              onChange={(event) => setForm({ ...form, nextDueOn: event.target.value })}
              className={inputClass}
            />
            {form.appliedOn && (
              <div className="mt-1 flex flex-wrap gap-1">
                {nextDoseShortcuts.map((shortcut) => (
                  <button
                    key={shortcut.days}
                    type="button"
                    onClick={() =>
                      setForm({ ...form, nextDueOn: addDays(form.appliedOn, shortcut.days) })
                    }
                    className="rounded border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"
                  >
                    +{shortcut.label}
                  </button>
                ))}
              </div>
            )}
            {fieldErrors.nextDueOn && (
              <p className="mt-1 text-xs text-red-600">{fieldErrors.nextDueOn}</p>
            )}
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <label htmlFor="health-notes" className="mb-1 block text-sm text-slate-700">
              Observações
            </label>
            <input
              id="health-notes"
              value={form.notes}
              onChange={(event) => setForm({ ...form, notes: event.target.value })}
              placeholder="Lote, veterinário, reação..."
              className={inputClass}
            />
          </div>
          <div className="flex gap-2 sm:col-span-2 lg:col-span-4">
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {saving ? "Salvando..." : editingId ? "Salvar alteração" : "Registrar"}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
            )}
          </div>
          <p className="text-xs text-slate-500 sm:col-span-2 lg:col-span-4">
            Com a próxima dose preenchida, o tutor recebe um lembrete no WhatsApp alguns dias
            antes (se a integração e o template estiverem configurados e o cliente tiver dado
            consentimento).
          </p>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <th className="py-2 pr-3">Aplicado</th>
                <th className="py-2 pr-3">Tipo</th>
                <th className="py-2 pr-3">Nome</th>
                <th className="py-2 pr-3">Próxima dose</th>
                <th className="py-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {records.map((record) => (
                <tr key={record.id} className="border-b border-slate-100 align-top">
                  <td className="py-2 pr-3 text-slate-700">{brDay(record.appliedOn)}</td>
                  <td className="py-2 pr-3 text-slate-600">{petHealthTypeLabels[record.type]}</td>
                  <td className="py-2 pr-3 text-slate-800">
                    {record.name}
                    {record.notes && <p className="text-xs text-slate-500">{record.notes}</p>}
                  </td>
                  <td className="py-2 pr-3">{dueBadge(record) ?? "—"}</td>
                  <td className="py-2 text-right">
                    <div className="flex justify-end gap-3 text-xs font-medium">
                      {latestIds.has(record.id) && record.nextDueOn && (
                        <button
                          type="button"
                          onClick={() => repeatDose(record)}
                          className="text-teal-700 hover:underline"
                        >
                          Aplicar nova dose
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => startEdit(record)}
                        className="text-teal-700 hover:underline"
                      >
                        Editar
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(record)}
                          className="text-red-600 hover:underline"
                        >
                          Excluir
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!records.length && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    Nenhuma vacina ou medicamento registrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-500">
          Últimos atendimentos
        </h3>
        <ul className="divide-y divide-slate-100 text-sm">
          {appointments.map((appointment) => (
            <li key={appointment.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <Link href={`/agenda/${appointment.id}`} className="text-teal-700 hover:underline">
                {formatLocalDateShort(appointment.startLocal)} {formatLocalTime(appointment.startLocal)}{" "}
                · {appointment.service.name}
              </Link>
              <span
                className={`rounded-full px-2 py-0.5 text-xs ${appointmentStatusClasses[appointment.status]}`}
              >
                {appointmentStatusLabels[appointment.status]}
              </span>
            </li>
          ))}
          {!appointments.length && (
            <li className="py-4 text-center text-slate-400">Nenhum atendimento registrado.</li>
          )}
        </ul>
      </section>
    </div>
  );
}
