"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  getAgenda,
  getOutbox,
  getSummary,
  listBarbers,
  listServices,
  retryOutboxEvent,
  ApiError,
  type Appointment,
  type BarberAdmin,
  type DashboardSummary,
  type OutboxEvent,
  type ServiceAdmin,
} from "@/lib/api";
import { getToken } from "@/lib/auth";
import { price, slotTime, statusLabel, todayIn } from "@/lib/format";

const TZ = "America/Sao_Paulo";

/**
 * Dashboard do gestor: visao do dia em cartoes (resumo da API), proximas
 * reservas e a saude da outbox de notificacoes — a "capa" do painel.
 */
export default function DashboardPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [outbox, setOutbox] = useState<OutboxEvent[] | null>(null);
  const [today, setToday] = useState<Appointment[] | null>(null);
  const [services, setServices] = useState<ServiceAdmin[]>([]);
  const [barbers, setBarbers] = useState<BarberAdmin[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [outboxNotice, setOutboxNotice] = useState<string | null>(null);

  const token = getToken();
  const date = todayIn(TZ);

  const load = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      const [daySummary, events, agenda, serviceList, barberList] =
        await Promise.all([
          getSummary(date, token),
          getOutbox(token),
          getAgenda(date, token),
          listServices(token),
          listBarbers(token),
        ]);
      setSummary(daySummary);
      setOutbox(events);
      setToday(agenda);
      setServices(serviceList);
      setBarbers(barberList);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        window.location.href = "/gestor/login";
        return;
      }
      setError(e instanceof ApiError ? e.message : "Erro ao carregar dashboard");
    }
  }, [token, date]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onRetryOutbox(eventId: string) {
    if (!token) return;
    setRetryingId(eventId);
    setOutboxNotice(null);
    try {
      await retryOutboxEvent(eventId, token);
      setOutboxNotice(
        "Notificação reenfileirada — o worker tenta a entrega no próximo ciclo.",
      );
      await load();
    } catch (e) {
      setOutboxNotice(
        e instanceof ApiError ? e.message : "Erro ao reenviar notificação",
      );
    } finally {
      setRetryingId(null);
    }
  }

  const serviceById = useMemo(
    () => new Map(services.map((s) => [s.id, s])),
    [services],
  );
  const barberById = useMemo(
    () => new Map(barbers.map((b) => [b.id, b])),
    [barbers],
  );

  /** Próximas reservas de hoje (nao canceladas), em ordem de horario. */
  const upcoming = useMemo(() => {
    const now = Date.now();
    return (today ?? [])
      .filter(
        (item) =>
          item.status !== "CANCELLED" &&
          new Date(item.endsAt).getTime() >= now,
      )
      .sort(
        (a, b) =>
          new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime(),
      )
      .slice(0, 6);
  }, [today]);

  const dateLabel = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    timeZone: TZ,
  }).format(new Date());

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
      <p className="mt-1 text-sm text-zinc-500">
        Resumo do dia — {dateLabel}
      </p>

      {error && (
        <p
          className="mt-4 rounded-lg border border-red-900 bg-red-950/60 p-3 text-sm text-red-400"
          role="alert"
        >
          {error}
        </p>
      )}

      {summary === null ? (
        <p className="mt-6 text-sm text-zinc-500">Carregando...</p>
      ) : (
        <>
          {/* Cartoes do dia */}
          <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
            <StatCard
              label="Reservas hoje"
              value={String(summary.appointments.total)}
              hint={`${summary.appointments.confirmed} confirmadas · ${summary.appointments.pending} pendentes`}
              accent
            />
            <StatCard
              label="Previsão do dia"
              value={price(summary.appointments.expectedRevenueCents)}
              hint="pendentes + confirmadas + concluídas"
            />
            <StatCard
              label="Fila de espera"
              value={String(summary.waitlist.waiting + summary.waitlist.offered)}
              hint={`${summary.waitlist.waiting} aguardando · ${summary.waitlist.offered} com oferta`}
            />
            <StatCard
              label="Concluidas"
              value={String(summary.appointments.completed)}
              hint={`${summary.appointments.noShow} não compareceu`}
            />
            <StatCard
              label="Outbox"
              value={String(summary.outbox.pending)}
              hint={
                summary.outbox.failed > 0
                  ? `${summary.outbox.failed} com falha — verificar`
                  : "sem falhas"
              }
              alert={summary.outbox.failed > 0}
            />
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            {/* Próximas reservas */}
            <section className="rounded-xl border border-zinc-800 bg-[#0e0e0e] p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-200">
                  Próximas reservas
                </h2>
                <Link
                  href="/gestor"
                  className="text-xs font-medium text-amber-400 hover:text-amber-300"
                >
                  Ver agenda →
                </Link>
              </div>
              {upcoming.length === 0 ? (
                <p className="mt-4 text-sm text-zinc-500">
                  Nenhuma reserva restante hoje.
                </p>
              ) : (
                <ul className="mt-3 grid gap-2">
                  {upcoming.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center gap-3 rounded-lg border border-zinc-800 bg-[#141414] p-3"
                    >
                      <span className="w-14 shrink-0 text-sm font-bold text-amber-300">
                        {slotTime(item.startsAt, TZ)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-zinc-100">
                          {item.customerName ?? "Cliente"}
                        </span>
                        <span className="block truncate text-xs text-zinc-500">
                          {serviceById.get(item.serviceId)?.name ?? "Serviço"}
                          {" · "}
                          {barberById.get(item.barberId)?.displayName ??
                            "Profissional"}
                          {" · "}
                          {price(item.priceCents)}
                        </span>
                      </span>
                      <StatusBadge status={item.status} />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Outbox */}
            <section className="rounded-xl border border-zinc-800 bg-[#0e0e0e] p-4">
              <h2 className="text-sm font-semibold text-zinc-200">
                Notificações (outbox)
              </h2>
              {outbox === null ? (
                <p className="mt-4 text-sm text-zinc-500">Carregando...</p>
              ) : outbox.length === 0 ? (
                <p className="mt-4 text-sm text-zinc-500">
                  Nenhuma notificação ainda.
                </p>
              ) : (
                <>
                  <p className="mt-1 text-xs text-zinc-500">
                    {outbox.filter((e) => e.status === "SENT").length} enviadas
                    · {outbox.filter((e) => e.status === "PENDING").length}{" "}
                    pendentes ·{" "}
                    {outbox.filter((e) => e.status === "FAILED").length} com
                    falha
                  </p>
                  {outboxNotice && (
                    <p className="mt-2 text-xs text-amber-300">{outboxNotice}</p>
                  )}
                  <ul className="mt-3 grid gap-1">
                    {outbox.slice(0, 8).map((event) => (
                      <OutboxRow
                        key={event.id}
                        event={event}
                        retrying={retryingId === event.id}
                        onRetry={(id) => void onRetryOutbox(id)}
                      />
                    ))}
                  </ul>
                </>
              )}
              {outbox !== null && outbox.length > 0 && !outboxNotice && (
                <p className="mt-2 text-xs text-zinc-500">
                  Eventos com falha (FAILED) podem ser reenviados manualmente.
                </p>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

/** Cartao grande de metrica (primeiro com destaque dourado). */
function StatCard({
  label,
  value,
  hint,
  accent = false,
  alert = false,
}: {
  label: string;
  value: string;
  hint: string;
  accent?: boolean;
  alert?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border p-4 ${
        alert
          ? "border-red-900 bg-red-950/40"
          : accent
            ? "border-amber-400/30 bg-amber-400/5"
            : "border-zinc-800 bg-[#0e0e0e]"
      }`}
    >
      <p className="text-xs font-medium text-zinc-500">{label}</p>
      <p
        className={`mt-1.5 text-2xl font-bold ${
          accent ? "text-amber-300" : "text-zinc-100"
        }`}
      >
        {value}
      </p>
      <p className={`mt-1 text-[11px] ${alert ? "text-red-400" : "text-zinc-500"}`}>
        {hint}
      </p>
    </div>
  );
}

/** Selo de status da reserva (tema escuro). */
function StatusBadge({ status }: { status: string }) {
  const style =
    status === "CONFIRMED"
      ? "bg-amber-400/15 text-amber-300"
      : status === "PENDING"
        ? "bg-amber-400/10 text-amber-200/80"
        : status === "COMPLETED"
          ? "bg-emerald-400/15 text-emerald-300"
          : "bg-zinc-700 text-zinc-300";
  return (
    <span
      className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${style}`}
    >
      {statusLabel(status)}
    </span>
  );
}

/** Linha da outbox (falha destacada com o erro e retry manual). */
function OutboxRow({
  event,
  retrying,
  onRetry,
}: {
  event: OutboxEvent;
  retrying: boolean;
  onRetry: (id: string) => void;
}) {
  const badge =
    event.status === "SENT"
      ? "bg-emerald-400/15 text-emerald-300"
      : event.status === "FAILED"
        ? "bg-red-500/15 text-red-400"
        : event.status === "SKIPPED"
          ? "bg-zinc-700 text-zinc-300"
          : "bg-amber-400/15 text-amber-300";
  return (
    <li
      className={`flex flex-wrap items-center gap-2 rounded-lg border p-2 text-xs ${
        event.status === "FAILED"
          ? "border-red-900 bg-red-950/40"
          : "border-zinc-800 bg-[#141414]"
      }`}
    >
      <span className={`rounded-full px-2 py-0.5 font-semibold ${badge}`}>
        {event.status}
      </span>
      <span className="font-medium text-zinc-200">{event.eventType}</span>
      <span className="ml-auto flex items-center gap-2">
        <span className="text-zinc-500">
          {new Intl.DateTimeFormat("pt-BR", {
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            timeZone: TZ,
          }).format(new Date(event.createdAt))}
        </span>
        {event.status === "FAILED" && (
          <button
            type="button"
            onClick={() => onRetry(event.id)}
            disabled={retrying}
            className="rounded-md border border-amber-400/40 px-2 py-0.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-400/10 disabled:opacity-40"
          >
            {retrying ? "Reenviando..." : "Tentar novamente"}
          </button>
        )}
      </span>
      {event.lastError && (
        <span
          className="w-full truncate text-red-400"
          title={event.lastError}
        >
          {event.lastError}
        </span>
      )}
    </li>
  );
}
