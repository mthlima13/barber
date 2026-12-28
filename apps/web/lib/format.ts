import type { Slot } from "@/lib/api";

/** Formata "2026-11-14T12:00:00Z" como "12:00" no fuso informado. */
export function slotTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone,
  }).format(new Date(iso));
}

/** Intervalo legivel do slot no fuso da barbearia. */
export function slotRange(slot: Slot, timeZone: string): string {
  return `${slotTime(slot.startAt, timeZone)} - ${slotTime(slot.endAt, timeZone)}`;
}

/** Formata instant ISO como data completa (ex.: "14/11/2026 (sabado)"). */
export function fullDate(iso: string, timeZone: string): string {
  const date = new Date(iso);
  const formatted = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone,
  }).format(date);
  const weekday = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    timeZone,
  }).format(date);
  return `${formatted} (${weekday})`;
}

/** Instant ISO com hora (ex.: "14/11/2026 as 09:00") no fuso informado. */
export function dateTime(iso: string, timeZone: string): string {
  const formatted = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone,
  }).format(new Date(iso));
  return formatted;
}

/** Preco em reais a partir de centavos. */
export function price(priceCents: number): string {
  return (priceCents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

/** Data local (fuso da barbearia) como YYYY-MM-DD para o input date. */
export function isoDateLocal(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone,
  }).format(new Date(iso));
  return parts; // en-CA => YYYY-MM-DD
}

/** Hoje (fuso da barbearia) como YYYY-MM-DD, limite minimo do input date. */
export function todayIn(timeZone: string): string {
  return isoDateLocal(new Date().toISOString(), timeZone);
}

/** Soma dias a uma data YYYY-MM-DD no calendario (sem depender do fuso). */
export function addDaysIso(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/**
 * Converte data + hora locais (YYYY-MM-DD, HH:mm) no fuso informado para
 * ISO UTC — usado para enviar excecoes de agenda (a API trabalha com
 * instantes UTC). Duas passadas cobrem mudancas de horario de verao.
 */
export function localDateTimeToIso(
  date: string,
  time: string,
  timeZone: string,
): string {
  const asUtc = new Date(`${date}T${time}:00Z`);
  const offsetMinutes = (instant: Date): number => {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(instant);
    const pick = (type: string) =>
      Number(parts.find((part) => part.type === type)?.value ?? "0");
    const wall = Date.UTC(
      pick("year"),
      pick("month") - 1,
      pick("day"),
      pick("hour"),
      pick("minute"),
      pick("second"),
    );
    return (wall - instant.getTime()) / 60000;
  };
  const guess = asUtc.getTime() - offsetMinutes(asUtc) * 60000;
  return new Date(asUtc.getTime() - offsetMinutes(new Date(guess)) * 60000).toISOString();
}

/** Mascara BR enquanto digita: (11) 97000-0000. */
export function maskPhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  const d = digits.slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) {
    return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  }
  return `(${d.slice(0, 2)}) ${d.slice(2, 3)} ${d.slice(3, 7)}-${d.slice(7)}`;
}

/**
 * Normaliza o telefone para E.164 (formato exigido pela API e pelo
 * WhatsApp Cloud API): o campo e mascarado como numero local BR
 * (DDD + numero), entao prefixamos o DDI 55. Retorna null quando o
 * numero nao tem tamanho plausivel.
 */
export function toE164(masked: string): string | null {
  const digits = masked.replace(/\D/g, "").replace(/^0+/, "");
  if (!masked.trim().startsWith("+")) {
    if (digits.length < 10 || digits.length > 11) return null;
    return `+55${digits}`;
  }
  // Usuario digitou DDI explicitamente: valida comprimento internacional
  if (digits.length < 10 || digits.length > 15) return null;
  return `+${digits}`;
}

/** Rotulo amigavel do status da reserva (maquina de estados da API). */
export function statusLabel(status: string): string {
  switch (status) {
    case "PENDING":
      return "Pendente";
    case "CONFIRMED":
      return "Confirmada";
    case "COMPLETED":
      return "Concluída";
    case "CANCELLED":
      return "Cancelada";
    case "NO_SHOW":
      return "Não compareceu";
    default:
      return status;
  }
}
