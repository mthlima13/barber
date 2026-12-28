"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getAudit, ApiError, type AuditEvent } from "@/lib/api";
import { getToken } from "@/lib/auth";
import { dateTime } from "@/lib/format";

const TZ = "America/Sao_Paulo";

/** Rotulos amigaveis para as acoes registradas pela API (auditoria). */
const ACTION_LABEL: Record<string, string> = {
  APPOINTMENT_CONFIRMED: "Reserva confirmada",
  APPOINTMENT_CANCELLED: "Reserva cancelada",
  APPOINTMENT_COMPLETED: "Reserva concluída",
  APPOINTMENT_NO_SHOW: "Cliente não compareceu",
  APPOINTMENT_EXPIRED: "Reserva pendente expirada",
  BUSINESS_HOURS_UPDATED: "Expediente atualizado",
  SCHEDULE_EXCEPTION_CREATED: "Folga/bloqueio adicionado",
  SCHEDULE_EXCEPTION_DELETED: "Folga/bloqueio removido",
  OUTBOX_RETRIED: "Notificação reenviada",
  SETTINGS_UPDATED: "Configurações atualizadas",
};

/** Selo por tipo de entidade auditada. */
const ENTITY_BADGE: Record<string, { label: string; style: string }> = {
  APPOINTMENT: { label: "Reserva", style: "bg-amber-400/15 text-amber-300" },
  SCHEDULE_EXCEPTION: { label: "Agenda", style: "bg-sky-400/15 text-sky-300" },
  BARBER: { label: "Agenda", style: "bg-sky-400/15 text-sky-300" },
  OUTBOX_EVENT: { label: "Outbox", style: "bg-emerald-400/15 text-emerald-300" },
  SETTINGS: { label: "Config.", style: "bg-zinc-700 text-zinc-300" },
};

const FILTERS: { id: string; label: string }[] = [
  { id: "ALL", label: "Todas" },
  { id: "APPOINTMENT", label: "Reservas" },
  { id: "SCHEDULE", label: "Agenda" },
  { id: "OUTBOX_EVENT", label: "Outbox" },
  { id: "SETTINGS", label: "Configurações" },
];

function matchesFilter(event: AuditEvent, filter: string): boolean {
  if (filter === "ALL") return true;
  if (filter === "SCHEDULE") {
    return event.entityType === "SCHEDULE_EXCEPTION" || event.entityType === "BARBER";
  }
  return event.entityType === filter;
}

/**
 * Auditoria do painel (spec, secao 6): acoes da equipe registradas pela
 * API — apenas ids, acao e momento, sem dados pessoais.
 */
export default function AuditoriaPage() {
  const [events, setEvents] = useState<AuditEvent[] | null>(null);
  const [filter, setFilter] = useState("ALL");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const token = getToken();

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      setEvents(await getAudit(token));
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        window.location.href = "/gestor/login";
        return;
      }
      setError(e instanceof ApiError ? e.message : "Erro ao carregar auditoria");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(
    () => (events ?? []).filter((event) => matchesFilter(event, filter)),
    [events, filter],
  );

  const countFor = useCallback(
    (id: string) => (events ?? []).filter((event) => matchesFilter(event, id)).length,
    [events],
  );

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Auditoria</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Ações registradas no painel — reservas, agenda, outbox e
            configurações, sem dados pessoais.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="rounded-lg border border-zinc-700 px-3 py-1.5 text-sm text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
        >
          {loading ? "Atualizando..." : "Atualizar"}
        </button>
      </div>

      {error && (
        <p
          className="mt-4 rounded-lg border border-red-900 bg-red-950/60 p-3 text-sm text-red-400"
          role="alert"
        >
          {error}
        </p>
      )}

      <div className="mt-5 flex flex-wrap gap-2">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
              filter === item.id
                ? "bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/30"
                : "border border-zinc-800 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
            }`}
          >
            {item.label}
            <span className="ml-1.5 text-zinc-500">{countFor(item.id)}</span>
          </button>
        ))}
      </div>

      {events === null ? (
        <p className="mt-6 text-sm text-zinc-500">Carregando...</p>
      ) : visible.length === 0 ? (
        <p className="mt-6 rounded-xl border border-zinc-800 bg-[#0e0e0e] p-4 text-sm text-zinc-500">
          {events.length === 0
            ? "Nenhuma ação registrada ainda."
            : "Nenhum evento para este filtro."}
        </p>
      ) : (
        <ul className="mt-4 grid gap-2">
          {visible.map((event) => {
            const badge = ENTITY_BADGE[event.entityType] ?? {
              label: event.entityType,
              style: "bg-zinc-700 text-zinc-300",
            };
            return (
              <li
                key={event.id}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-800 bg-[#0e0e0e] p-3"
              >
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${badge.style}`}
                >
                  {badge.label}
                </span>
                <span className="text-sm font-medium text-zinc-100">
                  {ACTION_LABEL[event.action] ?? event.action}
                </span>
                <span
                  className="hidden font-mono text-[11px] text-zinc-500 sm:inline"
                  title={event.action}
                >
                  {event.action}
                </span>
                <span className="ml-auto text-xs text-zinc-500">
                  {dateTime(event.createdAt, TZ)}
                </span>
                <span className="w-full text-[11px] text-zinc-500 sm:w-auto sm:ml-0">
                  {event.actorId
                    ? `Gestor · ${event.actorId.slice(0, 8)}`
                    : "Sistema"}
                  {event.entityId ? ` · ${event.entityType} ${event.entityId.slice(0, 8)}` : ""}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
