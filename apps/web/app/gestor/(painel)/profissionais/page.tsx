"use client";

import { useCallback, useEffect, useState } from "react";
import {
  createBarber,
  createBarberCredentials,
  createBarberException,
  deleteBarber,
  deleteBarberException,
  getBarberExceptions,
  getBarberHours,
  getBarberServices,
  listBarbers,
  listServices,
  putBarberHours,
  putBarberServices,
  updateBarber,
  ApiError,
  type BarberAdmin,
  type BusinessHour,
  type ScheduleException,
  type ServiceAdmin,
} from "@/lib/api";
import { getToken } from "@/lib/auth";
import {
  addDaysIso,
  dateTime,
  fullDate,
  isoDateLocal,
  localDateTimeToIso,
  price,
  slotTime,
  todayIn,
} from "@/lib/format";

const TZ = "America/Sao_Paulo";

const WEEKDAYS = [
  { value: 0, label: "Domingo" },
  { value: 1, label: "Segunda" },
  { value: 2, label: "Terça" },
  { value: 3, label: "Quarta" },
  { value: 4, label: "Quinta" },
  { value: 5, label: "Sexta" },
  { value: 6, label: "Sábado" },
];

/** CRUD de profissionais + expediente (spec, secoes 6 e 7). */
export default function ProfissionaisPage() {
  const [items, setItems] = useState<BarberAdmin[] | null>(null);
  const [services, setServices] = useState<ServiceAdmin[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [hoursFor, setHoursFor] = useState<string | null>(null);
  const [exceptionsFor, setExceptionsFor] = useState<string | null>(null);
  const [servicesFor, setServicesFor] = useState<string | null>(null);
  const [credentialsFor, setCredentialsFor] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const token = getToken();

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [barberList, serviceList] = await Promise.all([
        listBarbers(token),
        listServices(token),
      ]);
      setItems(barberList);
      setServices(serviceList);
    } catch (e) {
      handleError(e);
      setItems([]);
    }
  }, [token]);

  function handleError(e: unknown) {
    if (e instanceof ApiError && e.status === 401) {
      window.location.href = "/gestor/login";
      return;
    }
    setError(e instanceof ApiError ? e.message : "Erro inesperado");
  }

  useEffect(() => {
    void load();
  }, [load]);

  async function onCreate(event: React.FormEvent) {
    event.preventDefault();
    if (!token || name.trim().length < 2) return;
    setBusy(true);
    setError(null);
    try {
      await createBarber(name.trim(), token);
      setName("");
      await load();
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }

  async function onToggleActive(barber: BarberAdmin) {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      await updateBarber(barber.id, { active: !barber.active }, token);
      await load();
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }

  async function onRename(barber: BarberAdmin) {
    const displayName = window.prompt("Novo nome:", barber.displayName);
    if (!displayName || displayName.trim().length < 2 || !token) return;
    setBusy(true);
    setError(null);
    try {
      await updateBarber(barber.id, { displayName: displayName.trim() }, token);
      await load();
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(barber: BarberAdmin) {
    if (!window.confirm(`Desativar o profissional "${barber.displayName}"?`)) {
      return;
    }
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      await deleteBarber(barber.id, token);
      await load();
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h1 className="text-xl font-bold">Profissionais</h1>
      <p className="mt-1 text-xs text-zinc-500">
        Cada profissional atende apenas os serviços vinculados a ele — vincule
        ao menos um para liberar horários na página pública.
      </p>

      {error && (
        <p className="mt-4 rounded-lg border border-red-900 bg-red-950/60 p-3 text-sm text-red-400" role="alert">
          {error}
        </p>
      )}

      <form
        className="mt-4 flex gap-2 rounded-lg border border-zinc-800 bg-zinc-900 p-4"
        onSubmit={onCreate}
      >
        <input
          required
          maxLength={120}
          placeholder="Nome exibido (ex.: João - Barbeiro)"
          className="w-full rounded-lg border border-zinc-700 bg-zinc-900 p-2 text-sm text-zinc-100"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          type="submit"
          className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-300 disabled:opacity-40"
          disabled={busy}
        >
          Criar
        </button>
      </form>

      {items === null ? (
        <p className="mt-6 text-sm text-zinc-400">Carregando...</p>
      ) : (
        <ul className="mt-4 grid gap-2">
          {items.map((barber) => (
            <li key={barber.id} className="rounded-lg border border-zinc-800 bg-zinc-900 p-4">
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <p className="font-semibold">
                    {barber.displayName}
                    {!barber.active && (
                      <span className="ml-2 rounded bg-zinc-700 px-2 py-0.5 text-xs text-zinc-300">
                        inativo
                      </span>
                    )}
                  </p>
                </div>
                <span className="ml-auto flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="rounded-lg border border-zinc-700 px-3 py-1.5 text-sm text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                    disabled={busy}
                    onClick={() => void onRename(barber)}
                  >
                    Renomear
                  </button>
                  <button
                    type="button"
                    className={`rounded-lg px-3 py-1.5 text-sm font-semibold disabled:opacity-40 ${
                      hoursFor === barber.id
                        ? "bg-zinc-700 text-zinc-100"
                        : "border border-zinc-700 text-zinc-200 hover:bg-zinc-800"
                    }`}
                    disabled={busy}
                    onClick={() =>
                      setHoursFor(hoursFor === barber.id ? null : barber.id)
                    }
                  >
                    Expediente
                  </button>
                  <button
                    type="button"
                    className={`rounded-lg px-3 py-1.5 text-sm font-semibold disabled:opacity-40 ${
                      exceptionsFor === barber.id
                        ? "bg-zinc-700 text-zinc-100"
                        : "border border-zinc-700 text-zinc-200 hover:bg-zinc-800"
                    }`}
                    disabled={busy}
                    onClick={() =>
                      setExceptionsFor(
                        exceptionsFor === barber.id ? null : barber.id,
                      )
                    }
                  >
                    Exceções
                  </button>
                  <button
                    type="button"
                    className={`rounded-lg px-3 py-1.5 text-sm font-semibold disabled:opacity-40 ${
                      servicesFor === barber.id
                        ? "bg-zinc-700 text-zinc-100"
                        : "border border-zinc-700 text-zinc-200 hover:bg-zinc-800"
                    }`}
                    disabled={busy}
                    onClick={() =>
                      setServicesFor(servicesFor === barber.id ? null : barber.id)
                    }
                  >
                    Serviços
                  </button>
                  <button
                    type="button"
                    className="rounded-lg border border-zinc-700 px-3 py-1.5 text-sm text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                    disabled={busy}
                    onClick={() => void onToggleActive(barber)}
                  >
                    {barber.active ? "Desativar" : "Ativar"}
                  </button>
                  {barber.userId === null && (
                    <button
                      type="button"
                      className={`rounded-lg px-3 py-1.5 text-sm font-semibold disabled:opacity-40 ${
                        credentialsFor === barber.id
                          ? "bg-zinc-700 text-zinc-100"
                          : "border border-zinc-700 text-zinc-200 hover:bg-zinc-800"
                      }`}
                      disabled={busy}
                      onClick={() =>
                        setCredentialsFor(
                          credentialsFor === barber.id ? null : barber.id,
                        )
                      }
                    >
                      Criar acesso
                    </button>
                  )}
                  {barber.userId !== null && (
                    <span className="rounded bg-emerald-400/15 px-2 py-1 text-xs font-medium text-emerald-300">
                      acesso criado
                    </span>
                  )}
                  <button
                    type="button"
                    className="rounded-lg border border-red-900 px-3 py-1.5 text-sm text-red-400 hover:bg-red-950/60 disabled:opacity-40"
                    disabled={busy}
                    onClick={() => void onDelete(barber)}
                  >
                    Excluir
                  </button>
                </span>
              </div>
              {hoursFor === barber.id && (
                <HoursEditor
                  barberId={barber.id}
                  onDone={(message) => {
                    setHoursFor(null);
                    setError(message);
                  }}
                />
              )}
              {exceptionsFor === barber.id && (
                <ExceptionsEditor barberId={barber.id} />
              )}
              {servicesFor === barber.id && (
                <ServicesEditor
                  barberId={barber.id}
                  services={services}
                  onDone={(message) => {
                    setServicesFor(null);
                    setError(message);
                  }}
                />
              )}
              {credentialsFor === barber.id && (
                <CredentialsEditor
                  barberId={barber.id}
                  onDone={(message) => {
                    setCredentialsFor(null);
                    if (message) setError(message);
                    void load();
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Vinculo de servicos do profissional (PUT /barbers/{id}/services): sem
 * vinculo nao ha disponibilidade para ele na pagina publica.
 */
function ServicesEditor({
  barberId,
  services,
  onDone,
}: {
  barberId: string;
  services: ServiceAdmin[];
  onDone: (error: string | null) => void;
}) {
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const token = getToken();

  useEffect(() => {
    (async () => {
      if (!token) return;
      try {
        const enabled = await getBarberServices(barberId, token);
        setSelected(new Set(enabled.map((s) => s.id)));
      } catch {
        // Falha ao carregar: comeca vazio para o gestor escolher de novo
        setSelected(new Set());
      }
    })();
  }, [barberId, token]);

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current ?? []);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!token || selected === null) return;
    setBusy(true);
    try {
      await putBarberServices(barberId, Array.from(selected), token);
      onDone(null);
    } catch (e) {
      onDone(e instanceof ApiError ? e.message : "Erro ao salvar serviços");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="mt-4 border-t border-zinc-800 pt-4" onSubmit={submit}>
      <h3 className="text-sm font-semibold">Serviços atendidos</h3>
      {selected === null ? (
        <p className="mt-2 text-sm text-zinc-400">Carregando...</p>
      ) : services.length === 0 ? (
        <p className="mt-2 text-sm text-zinc-400">
          Nenhum serviço cadastrado — crie os serviços na seção Serviços.
        </p>
      ) : (
        <div className="mt-2 grid gap-1">
          {services.map((service) => (
            <label
              key={service.id}
              className="flex items-center gap-2 text-sm"
            >
              <input
                type="checkbox"
                checked={selected.has(service.id)}
                disabled={!service.active}
                onChange={() => toggle(service.id)}
              />
              <span
                className={
                  service.active ? "" : "text-zinc-500 line-through"
                }
              >
                {service.name}
              </span>
              <span className="text-xs text-zinc-500">
                {service.durationMinutes} min · {price(service.priceCents)}
              </span>
            </label>
          ))}
        </div>
      )}
      <button
        type="submit"
        className="mt-3 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
        disabled={busy || selected === null}
      >
        {busy ? "Salvando..." : "Salvar serviços"}
      </button>
    </form>
  );
}

function HoursEditor({
  barberId,
  onDone,
}: {
  barberId: string;
  onDone: (error: string | null) => void;
}) {
  const [rows, setRows] = useState<Record<number, { on: boolean; start: string; end: string }>>(
    Object.fromEntries(
      WEEKDAYS.map((d) => [d.value, { on: false, start: "09:00", end: "18:00" }]),
    ),
  );
  const [busy, setBusy] = useState(false);
  const token = getToken();

  useEffect(() => {
    (async () => {
      if (!token) return;
      try {
        const hours = await getBarberHours(barberId, token);
        setRows((current) => {
          const next = { ...current };
          for (const hour of hours) {
            next[hour.weekday] = {
              on: true,
              start: hour.startLocal.slice(0, 5),
              end: hour.endLocal.slice(0, 5),
            };
          }
          return next;
        });
      } catch {
        // Sem expediente definido: mantem o padrao em branco
      }
    })();
  }, [barberId, token]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!token) return;
    setBusy(true);
    try {
      const hours: BusinessHour[] = WEEKDAYS.filter((d) => rows[d.value].on).map(
        (d) => ({
          weekday: d.value,
          startLocal: rows[d.value].start,
          endLocal: rows[d.value].end,
        }),
      );
      await putBarberHours(barberId, hours, token);
      onDone(null);
    } catch (e) {
      onDone(e instanceof ApiError ? e.message : "Erro ao salvar expediente");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="mt-4 border-t border-zinc-800 pt-4" onSubmit={submit}>
      <h3 className="text-sm font-semibold">Expediente semanal</h3>
      <div className="mt-2 grid gap-1">
        {WEEKDAYS.map((day) => (
          <label
            key={day.value}
            className="flex items-center gap-2 text-sm"
          >
            <input
              type="checkbox"
              checked={rows[day.value].on}
              onChange={(e) =>
                setRows((current) => ({
                  ...current,
                  [day.value]: { ...current[day.value], on: e.target.checked },
                }))
              }
            />
            <span className="w-20">{day.label}</span>
            <input
              type="time"
              className="rounded-lg border border-zinc-700 bg-zinc-900 p-1.5 text-sm text-zinc-100"
              value={rows[day.value].start}
              disabled={!rows[day.value].on}
              onChange={(e) =>
                setRows((current) => ({
                  ...current,
                  [day.value]: { ...current[day.value], start: e.target.value },
                }))
              }
            />
            <span className="text-zinc-400">às</span>
            <input
              type="time"
              className="rounded-lg border border-zinc-700 bg-zinc-900 p-1.5 text-sm text-zinc-100"
              value={rows[day.value].end}
              disabled={!rows[day.value].on}
              onChange={(e) =>
                setRows((current) => ({
                  ...current,
                  [day.value]: { ...current[day.value], end: e.target.value },
                }))
              }
            />
          </label>
        ))}
      </div>
      <button
        type="submit"
        className="mt-3 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
        disabled={busy}
      >
        Salvar expediente
      </button>
    </form>
  );
}

/**
 * Excecoes de agenda do profissional (spec, secao 7.5): folgas fecham o
 * dia inteiro (DAY_OFF) e bloqueios removem um intervalo pontual (BLOCK)
 * da grade publica. A API recebe instantes UTC; o formulario trabalha no
 * fuso da barbearia.
 */
function ExceptionsEditor({ barberId }: { barberId: string }) {
  const [items, setItems] = useState<ScheduleException[] | null>(null);
  const [kind, setKind] = useState<"DAY_OFF" | "BLOCK">("DAY_OFF");
  const [date, setDate] = useState("");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("12:00");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const token = getToken();

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setItems(await getBarberExceptions(barberId, token));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao carregar exceções");
      setItems([]);
    }
  }, [barberId, token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!token || !date) return;
    setError(null);
    setMessage(null);
    const start = startTime.slice(0, 5);
    const end = endTime.slice(0, 5);
    if (kind === "BLOCK" && start >= end) {
      setError("O horário final precisa ser depois do inicial");
      return;
    }
    setBusy(true);
    try {
      const startAt = localDateTimeToIso(
        date,
        kind === "DAY_OFF" ? "00:00" : start,
        TZ,
      );
      const endAt =
        kind === "DAY_OFF"
          ? localDateTimeToIso(addDaysIso(date, 1), "00:00", TZ)
          : localDateTimeToIso(date, end, TZ);
      await createBarberException(barberId, { startAt, endAt, kind }, token);
      setMessage(
        kind === "DAY_OFF" ? "Folga adicionada." : "Bloqueio adicionado.",
      );
      setDate("");
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao salvar exceção");
    } finally {
      setBusy(false);
    }
  }

  async function remove(item: ScheduleException) {
    if (!token) return;
    const label = item.kind === "DAY_OFF" ? "a folga" : "o bloqueio";
    if (!window.confirm(`Remover ${label}?`)) return;
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      await deleteBarberException(barberId, item.id, token);
      setMessage("Exceção removida.");
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao remover exceção");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 border-t border-zinc-800 pt-4">
      <h3 className="text-sm font-semibold">Exceções de agenda</h3>
      <p className="mt-1 text-xs text-zinc-500">
        Folgas fecham o dia inteiro; bloqueios removem apenas o horário
        informado da grade pública.
      </p>
      <form
        className="mt-3 flex flex-wrap items-end gap-2"
        onSubmit={submit}
      >
        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          Tipo
          <select
            className="rounded-lg border border-zinc-700 bg-zinc-900 p-1.5 text-sm text-zinc-100"
            value={kind}
            onChange={(e) => setKind(e.target.value as "DAY_OFF" | "BLOCK")}
          >
            <option value="DAY_OFF">Folga (dia todo)</option>
            <option value="BLOCK">Bloqueio (horário)</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-zinc-400">
          Data
          <input
            type="date"
            required
            min={todayIn(TZ)}
            className="rounded-lg border border-zinc-700 bg-zinc-900 p-1.5 text-sm text-zinc-100"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        {kind === "BLOCK" && (
          <>
            <label className="flex flex-col gap-1 text-xs text-zinc-400">
              Início
              <input
                type="time"
                required
                className="rounded-lg border border-zinc-700 bg-zinc-900 p-1.5 text-sm text-zinc-100"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-zinc-400">
              Fim
              <input
                type="time"
                required
                className="rounded-lg border border-zinc-700 bg-zinc-900 p-1.5 text-sm text-zinc-100"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
              />
            </label>
          </>
        )}
        <button
          type="submit"
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
          disabled={busy}
        >
          {busy ? "Salvando..." : "Adicionar"}
        </button>
      </form>

      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
      {message && <p className="mt-2 text-sm text-emerald-400">{message}</p>}

      {items === null ? (
        <p className="mt-3 text-sm text-zinc-400">Carregando...</p>
      ) : items.length === 0 ? (
        <p className="mt-3 text-sm text-zinc-500">
          Nenhuma folga ou bloqueio cadastrado.
        </p>
      ) : (
        <ul className="mt-3 grid gap-1">
          {items.map((item) => {
            const sameDay =
              isoDateLocal(item.startAt, TZ) === isoDateLocal(item.endAt, TZ);
            return (
              <li
                key={item.id}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-800 bg-[#141414] p-2 text-xs"
              >
                <span
                  className={`rounded-full px-2 py-0.5 font-semibold ${
                    item.kind === "DAY_OFF"
                      ? "bg-amber-400/15 text-amber-300"
                      : "bg-sky-400/15 text-sky-300"
                  }`}
                >
                  {item.kind === "DAY_OFF" ? "Folga" : "Bloqueio"}
                </span>
                <span className="text-zinc-200">
                  {item.kind === "DAY_OFF"
                    ? `${fullDate(item.startAt, TZ)} — dia todo`
                    : sameDay
                      ? `${dateTime(item.startAt, TZ)} até ${slotTime(item.endAt, TZ)}`
                      : `${dateTime(item.startAt, TZ)} até ${dateTime(item.endAt, TZ)}`}
                </span>
                <button
                  type="button"
                  className="ml-auto rounded-lg border border-red-900 px-2 py-1 text-red-400 hover:bg-red-950/60 disabled:opacity-40"
                  disabled={busy}
                  onClick={() => void remove(item)}
                >
                  Remover
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Conta de acesso do profissional (papel BARBER — spec, linha 361). */
function CredentialsEditor({
  barberId,
  onDone,
}: {
  barberId: string;
  onDone: (message: string | null) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const token = getToken();

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!token) return;
    setBusy(true);
    try {
      const created = await createBarberCredentials(
        barberId,
        email.trim(),
        password,
        token,
      );
      onDone(`Acesso criado para ${created.email} (papel ${created.role})`);
    } catch (e) {
      onDone(e instanceof ApiError ? e.message : "Erro ao criar acesso");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="mt-3 flex flex-wrap gap-2 rounded-lg border border-zinc-800 bg-zinc-950 p-3"
      onSubmit={onSubmit}
    >
      <input
        required
        type="email"
        placeholder="e-mail do profissional"
        className="w-56 rounded-lg border border-zinc-700 bg-zinc-900 p-2 text-sm text-zinc-100"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <input
        required
        type="password"
        minLength={8}
        placeholder="senha (min. 8 caracteres)"
        className="w-56 rounded-lg border border-zinc-700 bg-zinc-900 p-2 text-sm text-zinc-100"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <button
        type="submit"
        className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-300 disabled:opacity-40"
        disabled={busy}
      >
        Criar acesso
      </button>
    </form>
  );
}
