"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  acceptOffer,
  getBarbers,
  getServices,
  getWaitlistEntry,
  leaveWaitlist,
  ApiError,
  DEFAULT_SLUG,
  type Appointment,
  type CustomerWaitlistEntry,
  type PublicBarber,
  type PublicService,
} from "@/lib/api";
import { fullDate, price, slotTime } from "@/lib/format";

const TZ = "America/Sao_Paulo";

const STATUS_LABEL: Record<string, string> = {
  WAITING: "Aguardando vaga",
  OFFERED: "Vaga disponivel!",
  FULFILLED: "Virou reserva",
  CANCELLED: "Cancelada",
  EXPIRED: "Oferta expirada",
};

const STATUS_BADGE: Record<string, string> = {
  WAITING: "bg-amber-100 text-amber-800",
  OFFERED: "bg-green-100 text-green-800",
  FULFILLED: "bg-green-100 text-green-800",
  CANCELLED: "bg-slate-200 text-slate-700",
  EXPIRED: "bg-slate-200 text-slate-700",
};

/** "4:32" para milissegundos restantes (arredonda para cima; 0 = acabou). */
function formatRemaining(ms: number): string {
  if (ms <= 0) return "0:00";
  const totalSeconds = Math.ceil(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Link seguro da inscricao na lista de espera (token de gestao no `?t=`):
 * o cliente acompanha a fila, aceita a oferta de vaga (hold de 5 min) ou
 * sai da fila — sem conta (spec, secao 10).
 */
export default function WaitlistPage() {
  return (
    <Suspense fallback={<Loading />}>
      <WaitlistContent />
    </Suspense>
  );
}

function Loading() {
  return (
    <main className="mx-auto max-w-lg p-6">
      <p className="text-sm text-slate-500">Carregando inscricao...</p>
    </main>
  );
}

function WaitlistContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const entryId = params.id;
  const token = searchParams.get("t") ?? "";

  const [entry, setEntry] = useState<CustomerWaitlistEntry | null>(null);
  const [services, setServices] = useState<PublicService[]>([]);
  const [barbers, setBarbers] = useState<PublicBarber[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState<Appointment | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    if (!token) {
      setError("Link invalido: token de acompanhamento ausente");
      return;
    }
    try {
      const [current, serviceList, barberList] = await Promise.all([
        getWaitlistEntry(entryId, token),
        getServices(DEFAULT_SLUG).catch(() => [] as PublicService[]),
        getBarbers(DEFAULT_SLUG).catch(() => [] as PublicBarber[]),
      ]);
      setEntry(current);
      setServices(serviceList);
      setBarbers(barberList);
    } catch (e) {
      setError(
        e instanceof ApiError
          ? e.message
          : "Nao foi possivel carregar a inscricao",
      );
    }
  }, [entryId, token]);

  useEffect(() => {
    void load();
  }, [load]);

  // Enquanto aguarda/oferta ativa, a pagina se atualiza sozinha: a oferta
  // aparece sem o cliente precisar recarregar.
  const status = entry?.status;
  useEffect(() => {
    if (!token || (status !== "WAITING" && status !== "OFFERED")) return;
    const timer = window.setInterval(() => {
      void getWaitlistEntry(entryId, token)
        .then((current) => setEntry(current))
        .catch(() => {
          // falha transitoria no polling: tenta no proximo ciclo
        });
    }, 4000);
    return () => window.clearInterval(timer);
  }, [status, entryId, token]);

  // Relogio do countdown da oferta (1s).
  useEffect(() => {
    if (status !== "OFFERED") return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [status]);

  async function onAccept() {
    if (!entry?.offer) return;
    setBusy(true);
    setError(null);
    try {
      const appointment = await acceptOffer(entry.offer.acceptToken);
      setAccepted(appointment);
    } catch (e) {
      setError(
        e instanceof ApiError ? e.message : "Nao foi possivel aceitar a oferta",
      );
      // Oferta expirada/indisponivel: recarrega o estado real da inscricao
      void getWaitlistEntry(entryId, token)
        .then(setEntry)
        .catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  async function onLeave() {
    if (
      !window.confirm(
        "Sair da lista de espera? Voce deixa de ser avisado quando abrir uma vaga.",
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const updated = await leaveWaitlist(entryId, token);
      setEntry(updated);
      setMessage("Voce saiu da lista de espera.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao sair da lista");
    } finally {
      setBusy(false);
    }
  }

  if (!entry && error) {
    return (
      <main className="mx-auto max-w-lg p-6">
        <div className="rounded-lg bg-red-50 p-6 text-center text-red-700">
          <p className="font-semibold">Erro</p>
          <p className="mt-1 text-sm">{error}</p>
        </div>
      </main>
    );
  }

  if (!entry) {
    return <Loading />;
  }

  // Aceite concluido: a oferta virou reserva PENDING com link seguro proprio.
  if (accepted) {
    const manageUrl = accepted.manageToken
      ? `/reservas/${accepted.id}?t=${accepted.manageToken}`
      : null;
    return (
      <main className="mx-auto max-w-lg p-6">
        <div className="rounded-lg bg-white p-6 shadow">
          <h1 className="text-xl font-bold text-green-700">Vaga confirmada!</h1>
          <p className="mt-1 text-sm text-slate-600">
            Sua inscricao virou uma reserva (status pendente de confirmacao
            pela barbearia).
          </p>
          <dl className="mt-4 space-y-1 text-sm">
            <div className="flex gap-2">
              <dt className="font-semibold">Quando:</dt>
              <dd>
                {fullDate(accepted.startsAt, TZ)} as{" "}
                {slotTime(accepted.startsAt, TZ)}
              </dd>
            </div>
            <div className="flex gap-2">
              <dt className="font-semibold">Valor:</dt>
              <dd>{price(accepted.priceCents)}</dd>
            </div>
          </dl>
          {manageUrl && (
            <Link
              href={manageUrl}
              className="mt-6 block rounded-lg bg-slate-900 px-4 py-3 text-center font-semibold text-white hover:bg-slate-700"
            >
              Gerenciar minha reserva
            </Link>
          )}
          <p className="mt-3 text-xs text-slate-500">
            Guarde este link: e por ele que voce cancela ou remarca sem conta.
          </p>
        </div>
      </main>
    );
  }

  const service = services.find((s) => s.id === entry.serviceId);
  const barber = barbers.find((b) => b.id === entry.barberId);
  const offer = entry.offer;
  const remainingMs = offer?.expiresAt
    ? new Date(offer.expiresAt).getTime() - now
    : null;
  const offerExpired = remainingMs !== null && remainingMs <= 0;
  const canLeave = entry.status === "WAITING" || entry.status === "OFFERED";

  return (
    <main className="mx-auto max-w-lg p-6">
      <div className="rounded-lg bg-white p-6 shadow">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-bold">Minha inscricao</h1>
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              STATUS_BADGE[entry.status] ?? "bg-slate-100 text-slate-700"
            }`}
          >
            {STATUS_LABEL[entry.status] ?? entry.status}
          </span>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Protocolo <span className="font-mono">{entry.id}</span>
        </p>

        <dl className="mt-4 grid gap-1 text-sm">
          <div className="flex gap-2">
            <dt className="font-semibold">Servico:</dt>
            <dd>{service?.name ?? "Servico"}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="font-semibold">Profissional:</dt>
            <dd>{barber?.displayName ?? "Profissional"}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="font-semibold">Horario desejado:</dt>
            <dd>
              {fullDate(entry.startsAt, TZ)} as {slotTime(entry.startsAt, TZ)}{" "}
              - {slotTime(entry.endsAt, TZ)}
            </dd>
          </div>
        </dl>

        {message && (
          <p className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">
            {message}
          </p>
        )}
        {error && (
          <p
            className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700"
            role="alert"
          >
            {error}
          </p>
        )}

        {entry.status === "OFFERED" && offer && !offerExpired && (
          <div className="mt-4 rounded-lg border border-green-300 bg-green-50 p-4">
            <p className="font-semibold text-green-900">
              Abriu uma vaga para {slotTime(offer.startsAt, TZ)} -{" "}
              {slotTime(offer.endsAt, TZ)}!
            </p>
            <p className="mt-1 text-sm text-green-900">
              A vaga fica reservada para voce ate{" "}
              {offer.expiresAt ? slotTime(offer.expiresAt, TZ) : "o prazo"} (
              <span className="font-semibold tabular-nums">
                {remainingMs !== null ? formatRemaining(remainingMs) : ""}
              </span>
              ). Depois disso ela passa para o proximo da fila.
            </p>
            <button
              type="button"
              className="mt-3 w-full rounded-lg bg-green-700 px-4 py-3 font-semibold text-white hover:bg-green-600 disabled:opacity-40"
              disabled={busy}
              onClick={() => void onAccept()}
            >
              {busy ? "Confirmando..." : "Aceitar vaga e reservar"}
            </button>
          </div>
        )}

        {(entry.status === "OFFERED" && (!offer || offerExpired)) && (
          <p className="mt-4 rounded-lg bg-slate-100 p-3 text-sm text-slate-700">
            A oferta expirou. Se ainda houver vaga, ela volta a ser oferecida
            em instantes — esta pagina se atualiza sozinha.
          </p>
        )}

        {entry.status === "WAITING" && (
          <p className="mt-4 rounded-lg bg-blue-50 p-3 text-sm text-blue-900">
            Voce esta na fila. Assim que um horario abrir, voce recebe uma
            oferta com 5 minutos para confirmar. Esta pagina se atualiza
            sozinha — pode deixa-la aberta.
          </p>
        )}

        {entry.status === "FULFILLED" && (
          <p className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">
            Esta inscricao ja virou uma reserva. Use o link seguro que voce
            recebeu ao confirmar para gerenciar.
          </p>
        )}

        {entry.status === "EXPIRED" && (
          <p className="mt-4 rounded-lg bg-slate-100 p-3 text-sm text-slate-700">
            A oferta expirou e o horario foi oferecido ao proximo da fila.
          </p>
        )}

        {entry.status === "CANCELLED" && (
          <p className="mt-4 rounded-lg bg-slate-100 p-3 text-sm text-slate-700">
            Inscricao cancelada.
          </p>
        )}

        {canLeave && (
          <button
            type="button"
            className="mt-6 w-full rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-40"
            disabled={busy}
            onClick={() => void onLeave()}
          >
            Sair da lista de espera
          </button>
        )}

        <p className="mt-4 text-center text-xs text-slate-500">
          <Link href={`/b/${DEFAULT_SLUG}`} className="underline">
            Voltar ao agendamento
          </Link>
        </p>
      </div>
    </main>
  );
}
