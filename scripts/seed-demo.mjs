#!/usr/bin/env node
// BarberFlow — seed de demonstração (item 3).
//
// Deixa o ambiente pronto para a demo usando a própria API pública e do
// painel (funciona contra o compose local ou qualquer ambiente):
//   - bootstrap do gestor (ou login se já existir)
//   - 3 serviços: Corte de cabelo, Barba, Corte + barba
//   - 2 profissionais (Rafael Souza e Bruno Lima) com expediente ter-sáb
//     09:00-19:00 e serviços vinculados (sem vínculo não há horários)
//   - reservas de exemplo (confirmadas e pendentes) + 1 inscrição na fila
//     para o mesmo horário de uma reserva pendente — cancelar essa reserva
//     pelo painel dispara a oferta ao primeiro da fila
//
// Idempotente para catálogo/expediente/vínculos. As reservas só são criadas
// se a data escolhida ainda não tiver nenhuma reserva (e a data é hoje se
// ainda houver horários; senão o próximo dia aberto).
//
// Uso:
//   node scripts/seed-demo.mjs
//
// Variáveis opcionais:
//   BASE_URL=http://localhost:8081   WEB_URL=http://localhost:3000
//   SLUG=barbearia-piloto
//   MANAGER_EMAIL=gestor@barbearia.local  MANAGER_PASSWORD=senha-segura-123
//   SEED_DATE=2026-12-30             (força a data das reservas)
//   SEED_SKIP_APPOINTMENTS=1         (só catálogo/expediente)

import { randomUUID } from "node:crypto";

const BASE_URL = (process.env.BASE_URL ?? "http://localhost:8081").replace(
  /\/$/,
  "",
);
const WEB_URL = (process.env.WEB_URL ?? "http://localhost:3000").replace(
  /\/$/,
  "",
);
const SLUG = process.env.SLUG ?? "barbearia-piloto";
const MANAGER_EMAIL = process.env.MANAGER_EMAIL ?? "gestor@barbearia.local";
const MANAGER_PASSWORD = process.env.MANAGER_PASSWORD ?? "senha-segura-123";
const TIMEZONE = "America/Sao_Paulo";
const SKIP_APPOINTMENTS =
  process.env.SEED_SKIP_APPOINTMENTS === "1" ||
  process.env.SEED_SKIP_APPOINTMENTS === "true";

const SERVICES = [
  {
    name: "Corte de cabelo",
    description: "Corte clássico com máquina e tesoura",
    durationMinutes: 30,
    priceCents: 4500,
  },
  {
    name: "Barba",
    description: "Barba feita com toalha quente e navalha",
    durationMinutes: 30,
    priceCents: 3500,
  },
  {
    name: "Corte + barba",
    description: "Combo completo com acabamento",
    durationMinutes: 60,
    priceCents: 7000,
  },
];

const BARBERS = [
  {
    displayName: "Rafael Souza",
    serviceNames: ["Corte de cabelo", "Barba", "Corte + barba"],
  },
  {
    displayName: "Bruno Lima",
    serviceNames: ["Corte de cabelo", "Barba"],
  },
];

// 0=domingo..6=sábado: barbearia fecha domingo e segunda
const OPEN_WEEKDAYS = [2, 3, 4, 5, 6];
const HOURS = OPEN_WEEKDAYS.map((weekday) => ({
  weekday,
  startLocal: "09:00",
  endLocal: "19:00",
}));

// ------------------------------------------------------------------ helpers

async function request(method, path, { token, body, idempotencyKey } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;

  let res;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    throw new Error(
      `Não consegui falar com a API em ${BASE_URL} (${e.cause?.code ?? e.message}). ` +
        `A stack está no ar? Rode: docker compose -f infra/compose.yaml up -d`,
    );
  }

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    const detail =
      data && typeof data === "object"
        ? (data.detail ?? data.title ?? JSON.stringify(data))
        : String(data ?? "");
    const error = new Error(
      `${method} ${path} -> ${res.status}${detail ? `: ${detail}` : ""}`,
    );
    error.status = res.status;
    throw error;
  }
  return data;
}

function todayInTz(tz) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function addDays(dateStr, days) {
  const date = new Date(`${dateStr}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function weekdayOf(dateStr) {
  return new Date(`${dateStr}T12:00:00Z`).getUTCDay();
}

function localTime(iso) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

/** Só horários "redondos" (:00/:30) para a agenda da demo ficar bonita. */
function isHalfHour(slot) {
  return /:00$|:30$/.test(localTime(slot.startAt));
}

async function publicAvailability(date, barberId, serviceId) {
  const query = new URLSearchParams({ barberId, serviceId, date });
  const availability = await request(
    "GET",
    `/api/v1/public/barbershops/${SLUG}/availability?${query}`,
  );
  return (availability.slots ?? []).filter(isHalfHour);
}

// ------------------------------------------------------------------ passos

async function authenticate() {
  try {
    const created = await request("POST", "/api/v1/auth/bootstrap", {
      body: {
        name: "Gestor",
        email: MANAGER_EMAIL,
        password: MANAGER_PASSWORD,
      },
    });
    console.log(`[ok] gestor criado (bootstrap): ${MANAGER_EMAIL}`);
    return created.accessToken;
  } catch (e) {
    if (e.status !== 409) throw e;
  }

  try {
    const session = await request("POST", "/api/v1/auth/login", {
      body: { email: MANAGER_EMAIL, password: MANAGER_PASSWORD },
    });
    console.log(`[ok] login do gestor: ${MANAGER_EMAIL}`);
    return session.accessToken;
  } catch (e) {
    if (e.status === 401) {
      throw new Error(
        `O gestor ${MANAGER_EMAIL} já existe mas a senha não confere. ` +
          `Informe MANAGER_EMAIL/MANAGER_PASSWORD de um gestor existente ` +
          `ou use um banco local limpo.`,
      );
    }
    throw e;
  }
}

async function ensureCatalog(token) {
  const existingServices = await request(
    "GET",
    "/api/v1/dashboard/services",
    { token },
  );
  const servicesByName = new Map();
  for (const spec of SERVICES) {
    let service = existingServices.find(
      (item) => item.name.toLowerCase() === spec.name.toLowerCase(),
    );
    if (!service) {
      service = await request("POST", "/api/v1/dashboard/services", {
        token,
        body: spec,
      });
      console.log(`[ok] serviço criado: ${service.name}`);
    } else if (!service.active) {
      service = await request(
        "PATCH",
        `/api/v1/dashboard/services/${service.id}`,
        { token, body: { active: true } },
      );
      console.log(`[ok] serviço reativado: ${service.name}`);
    } else {
      console.log(`[ok] serviço já existe: ${service.name}`);
    }
    servicesByName.set(spec.name, service);
  }

  const existingBarbers = await request("GET", "/api/v1/dashboard/barbers", {
    token,
  });
  const barbersByName = new Map();
  for (const spec of BARBERS) {
    let barber = existingBarbers.find(
      (item) =>
        item.displayName.toLowerCase() === spec.displayName.toLowerCase(),
    );
    if (!barber) {
      barber = await request("POST", "/api/v1/dashboard/barbers", {
        token,
        body: { displayName: spec.displayName },
      });
      console.log(`[ok] profissional criado: ${barber.displayName}`);
    } else if (!barber.active) {
      barber = await request(
        "PATCH",
        `/api/v1/dashboard/barbers/${barber.id}`,
        { token, body: { active: true } },
      );
      console.log(`[ok] profissional reativado: ${barber.displayName}`);
    } else {
      console.log(`[ok] profissional já existe: ${barber.displayName}`);
    }

    await request("PUT", `/api/v1/dashboard/barbers/${barber.id}/hours`, {
      token,
      body: HOURS,
    });
    const serviceIds = spec.serviceNames.map(
      (name) => servicesByName.get(name).id,
    );
    await request("PUT", `/api/v1/dashboard/barbers/${barber.id}/services`, {
      token,
      body: { serviceIds },
    });
    console.log(
      `[ok] ${barber.displayName}: expediente ter-sáb 09:00-19:00 e ` +
        `${serviceIds.length} serviço(s) vinculado(s)`,
    );
    barbersByName.set(spec.displayName, barber);
  }

  return { servicesByName, barbersByName };
}

/**
 * Escolhe a data das reservas: a partir de hoje (ou de SEED_DATE), o
 * primeiro dia aberto com horários suficientes para o roteiro da demo.
 */
async function chooseDate(barbers, services) {
  const rafael = barbers.get("Rafael Souza");
  const bruno = barbers.get("Bruno Lima");
  const corte = services.get("Corte de cabelo");
  const barba = services.get("Barba");

  const forced = process.env.SEED_DATE;
  const startDay = forced ?? todayInTz(TIMEZONE);
  const maxOffset = forced ? 0 : 14;

  for (let offset = 0; offset <= maxOffset; offset++) {
    const date = addDays(startDay, offset);
    if (!OPEN_WEEKDAYS.includes(weekdayOf(date))) continue;
    const rafaelCorte = await publicAvailability(
      date,
      rafael.id,
      corte.id,
    );
    if (rafaelCorte.length < 3) continue;
    const rafaelBarba = await publicAvailability(date, rafael.id, barba.id);
    if (rafaelBarba.length < 1) continue;
    const brunoCorte = await publicAvailability(date, bruno.id, corte.id);
    if (brunoCorte.length < 1) continue;
    return { date, rafaelCorte };
  }
  throw new Error(
    forced
      ? `Sem horários suficientes em ${forced} (o profissional precisa ter ` +
          `expediente e pelo menos 3 horários livres de Corte de cabelo).`
      : `Nenhum dia aberto com horários suficientes nos próximos 14 dias. ` +
          `Verifique se a API está saudável e se o expediente foi salvo.`,
  );
}

async function book(barberId, serviceId, startsAt, name, phone) {
  return request("POST", "/api/v1/public/appointments", {
    body: {
      slug: SLUG,
      barberId,
      serviceId,
      startsAt,
      customer: { name, phone, consented: true },
    },
    idempotencyKey: randomUUID(),
  });
}

async function seedAppointments(token, barbers, services) {
  const rafael = barbers.get("Rafael Souza");
  const bruno = barbers.get("Bruno Lima");
  const corte = services.get("Corte de cabelo");
  const barba = services.get("Barba");

  const { date, rafaelCorte } = await chooseDate(barbers, services);
  console.log(`[ok] data da demo: ${date}`);

  const existingAgenda = await request(
    "GET",
    `/api/v1/dashboard/appointments?date=${date}`,
    { token },
  );
  if (existingAgenda.length > 0) {
    console.log(
      `[ok] já existem ${existingAgenda.length} reserva(s) em ${date} — ` +
        `pulando reservas de exemplo`,
    );
    return {
      date,
      created: [],
      waitlist: null,
      skipped: true,
      existingCount: existingAgenda.length,
    };
  }

  // 3 reservas de Corte com Rafael, espaçadas quando há folga na grade.
  const indexes =
    rafaelCorte.length >= 5
      ? [0, 2, 4]
      : [0, 1, 2];
  const rafaelBookings = [
    {
      slot: rafaelCorte[indexes[0]],
      name: "Marcos Almeida",
      phone: "+5511988880001",
      confirm: true,
    },
    {
      slot: rafaelCorte[indexes[1]],
      name: "Lucas Ferreira",
      phone: "+5511988880005",
      confirm: false,
    },
    {
      slot: rafaelCorte[indexes[2]],
      name: "Thiago Ribeiro",
      phone: "+5511988880004",
      confirm: true,
    },
  ];

  const created = [];
  for (const booking of rafaelBookings) {
    const appointment = await book(
      rafael.id,
      corte.id,
      booking.slot.startAt,
      booking.name,
      booking.phone,
    );
    if (booking.confirm) {
      await request(
        "PATCH",
        `/api/v1/dashboard/appointments/${appointment.id}/status`,
        { token, body: { status: "CONFIRMED" } },
      );
    }
    created.push({ ...booking, appointment });
    console.log(
      `[ok] reserva: ${booking.name} — ${localTime(appointment.startsAt)} ` +
        `Corte de cabelo (${booking.confirm ? "confirmada" : "pendente"})`,
    );
  }

  // Barba com Rafael: a grade já exclui os horários ocupados acima.
  const barbaSlots = await publicAvailability(date, rafael.id, barba.id);
  if (barbaSlots.length > 0) {
    const slot = barbaSlots[0];
    const appointment = await book(
      rafael.id,
      barba.id,
      slot.startAt,
      "João Pereira",
      "+5511988880002",
    );
    created.push({
      slot,
      name: "João Pereira",
      phone: "+5511988880002",
      confirm: false,
      appointment,
    });
    console.log(
      `[ok] reserva: João Pereira — ${localTime(appointment.startsAt)} Barba (pendente)`,
    );
  }

  // Bruno atende em paralelo (profissional diferente).
  const brunoSlots = await publicAvailability(date, bruno.id, corte.id);
  if (brunoSlots.length > 0) {
    const slot = brunoSlots[0];
    const appointment = await book(
      bruno.id,
      corte.id,
      slot.startAt,
      "Carlos Souza",
      "+5511988880003",
    );
    await request(
      "PATCH",
      `/api/v1/dashboard/appointments/${appointment.id}/status`,
      { token, body: { status: "CONFIRMED" } },
    );
    created.push({
      slot,
      name: "Carlos Souza",
      phone: "+5511988880003",
      confirm: true,
      appointment,
    });
    console.log(
      `[ok] reserva: Carlos Souza — ${localTime(appointment.startsAt)} Corte de cabelo (confirmada)`,
    );
  }

  // Fila de espera: Pedro quer a vaga do horário de Lucas (PENDING).
  // Cancelar a reserva do Lucas no painel oferta a vaga ao Pedro.
  let waitlist = null;
  const lucas = created.find((item) => item.name === "Lucas Ferreira");
  if (lucas) {
    try {
      waitlist = await request("POST", "/api/v1/public/waitlist", {
        body: {
          slug: SLUG,
          barberId: rafael.id,
          serviceId: corte.id,
          startsAt: lucas.appointment.startsAt,
          customer: {
            name: "Pedro Santos",
            phone: "+5511988880006",
            consented: true,
          },
        },
      });
      console.log(
        `[ok] fila: Pedro Santos aguardando ${localTime(lucas.appointment.startsAt)} ` +
          `(mesmo horário da reserva pendente de Lucas Ferreira)`,
      );
    } catch (e) {
      if (e.status === 409) {
        console.log("[ok] fila: Pedro Santos já estava inscrito neste horário");
      } else {
        throw e;
      }
    }
  }

  return { date, created, waitlist, skipped: false };
}

async function main() {
  console.log(`==> BarberFlow seed de demonstração — API ${BASE_URL}`);

  const health = await request("GET", "/actuator/health");
  if (health?.status !== "UP") {
    throw new Error(`API respondeu health=${health?.status ?? "?"}`);
  }
  console.log("[ok] API saudável");

  const token = await authenticate();
  const { servicesByName, barbersByName } = await ensureCatalog(token);

  let appointments = { date: null, created: [], waitlist: null, skipped: false };
  if (SKIP_APPOINTMENTS) {
    console.log("[ok] reservas de exemplo puladas (SEED_SKIP_APPOINTMENTS)");
  } else {
    appointments = await seedAppointments(token, barbersByName, servicesByName);
  }

  console.log("");
  console.log("==========================================================");
  console.log("  Demonstração pronta");
  console.log("==========================================================");
  console.log(`Web pública:    ${WEB_URL}/b/${SLUG}`);
  console.log(`Painel:         ${WEB_URL}/gestor/login`);
  console.log(`Gestor:         ${MANAGER_EMAIL} / ${MANAGER_PASSWORD}`);
  console.log(`Catálogo:       ${SERVICES.map((s) => s.name).join(", ")}`);
  console.log(
    `Profissionais:  ${BARBERS.map((b) => b.displayName).join(", ")} ` +
      `(ter-sáb 09:00-19:00)`,
  );
  if (appointments.date) {
    console.log(
      `Reservas:       ${
        appointments.skipped
          ? appointments.existingCount
          : appointments.created.length
      } em ${appointments.date}` +
        (appointments.skipped ? " (já existiam)" : ""),
    );
  }

  const links = [];
  for (const item of appointments.created) {
    if (item.appointment?.manageToken) {
      links.push(
        `${item.name}: ${WEB_URL}/reservas/${item.appointment.id}?t=${item.appointment.manageToken}`,
      );
    }
  }
  if (appointments.waitlist?.manageToken) {
    links.push(
      `Pedro Santos (fila): ${WEB_URL}/fila/${appointments.waitlist.id}?t=${appointments.waitlist.manageToken}`,
    );
  }
  if (links.length > 0) {
    console.log("");
    console.log("Links seguros (abrem sem conta):");
    for (const link of links) console.log(`  - ${link}`);
  }

  if (!appointments.skipped && appointments.created.length > 0) {
    console.log("");
    console.log("Roteiro rápido:");
    console.log(
      "  1. Abra o painel e veja a agenda/dashboard (reservas confirmadas e pendentes).",
    );
    console.log(
      "  2. Cancele a reserva PENDENTE de Lucas Ferreira: a vaga é ofertada",
    );
    console.log(
      "     a Pedro Santos na Fila de espera (timer de 5 min) — e o link",
    );
    console.log(
      "     seguro dele aceita a vaga e vira reserva.",
    );
  } else if (appointments.skipped && appointments.date) {
    console.log("");
    console.log(
      `Já havia reservas em ${appointments.date}: veja em ${WEB_URL}/gestor`,
    );
  }
}

main().catch((e) => {
  console.error(`\nFALHOU: ${e.message}`);
  process.exit(1);
});
