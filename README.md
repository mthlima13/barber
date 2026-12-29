# BarberFlow

**Sistema completo de agendamento para barbearia**: reserva online com
disponibilidade calculada no servidor, lista de espera que recupera
horários perdidos, link seguro de gerenciamento sem conta e notificações
por **WhatsApp (Cloud API)** — tudo com LGPD desde a primeira linha.

[![CI](https://github.com/mthlima13/barber/actions/workflows/ci.yml/badge.svg)](https://github.com/mthlima13/barber/actions/workflows/ci.yml)
![Java 21](https://img.shields.io/badge/Java-21-orange)
![Spring Boot](https://img.shields.io/badge/Spring%20Boot-4.1-brightgreen)
![Next.js](https://img.shields.io/badge/Next.js-15-black)
![Testes](https://img.shields.io/badge/testes%20de%20integra%C3%A7%C3%A3o-110-green)

<p align="center">
  <img src="docs/img/painel-gestor.png" width="840" alt="Agenda semanal do gestor no BarberFlow" />
</p>
<p align="center">
  <sub><b>Painel do gestor</b> — agenda semanal em linhas de 1h, filtro por profissional e status por cor</sub>
</p>

<p align="center">
  <img src="docs/img/painel-dashboard.png" width="840" alt="Dashboard do gestor com resumo do dia e notificações (outbox)" />
</p>
<p align="center">
  <sub><b>Dashboard</b> — resumo do dia, próximas reservas e saúde da outbox de notificações</sub>
</p>

<p align="center">
  <img src="docs/img/reserva-publica.png" width="230" alt="Reserva pública no celular" />
  &nbsp;
  <img src="docs/img/link-seguro.png" width="230" alt="Link seguro de gerenciamento da reserva" />
  &nbsp;
  <img src="docs/img/fila-oferta.png" width="230" alt="Oferta de vaga na fila de espera" />
</p>
<p align="center">
  <sub><b>Fluxo do cliente</b> — reserva pública sem conta, link seguro para remarcar/cancelar e oferta de vaga da fila de espera com prazo de 5 min</sub>
</p>

```mermaid
flowchart LR
    subgraph cliente["Cliente"]
        W["Web publico<br/>(Next.js 15)"]
        L["Link seguro<br/>(sem conta)"]
    end
    subgraph api["API (Spring Boot 4 — monolito modular)"]
        B["booking<br/>reservas + disponibilidade"]
        Q["waitlist<br/>fila com hold transacional"]
        N["notification<br/>outbox + workers"]
        G["dashboard<br/>gestor + papel BARBER"]
    end
    DB[("PostgreSQL<br/>Flyway")]
    META["WhatsApp<br/>Cloud API"]
    PROM["Prometheus<br/>/actuator/prometheus"]

    W -->|"/api/v1/public"| B
    W -->|avise-me| Q
    L -->|"/api/v1/customer"| B
    L -->|aceite de oferta| Q
    G -->|"/api/v1/dashboard"| B
    B --> DB
    Q --> DB
    G --> DB
    N --> DB
    B -->|"evento na MESMA transacao"| N
    Q -->|"evento na MESMA transacao"| N
    N -->|"worker + retry/backoff"| META
    META -->|"webhook HMAC"| N
    api --> PROM
    J["jobs: lembrete 24h,<br/>expiracao de PENDING"] -.-> N
```

## Destaques técnicos (com o código)

| Desafio | Solução |
|---|---|
| Notificação nunca perde a reserva | **Outbox pattern**: evento gravado na MESMA transação do negócio, worker com retry/backoff até FAILED (`OutboxWorker.java`) |
| Replay do POST não duplica reserva | Idempotência por `Idempotency-Key` com unique no banco (`AppointmentAppService`) |
| WhatsApp fora da janela de 24h | Envio por **template da Meta** (corpo `{{1}}`, nomes derivados do evento — `docs/WHATSAPP.md`) |
| Lembrete nunca chega duas vezes | Job idempotente com chave única por reserva na outbox (`ReminderWorker`) |
| Vaga da fila não é vendida duas vezes | **Hold transacional**: oferta PENDING reserva o intervalo; aceite revalida o slot (`SlotValidator`, `WaitlistService`) |
| Cliente recebe lembrete de reserva que cancelou? | Worker **suprime** mensagens obsoletas → status `SKIPPED` com motivo no painel (`OutboxWorker`) |
| Brute force em rotas com token no caminho | Rate limit **antes do Spring Security**, por IP com janela deslizante (`RateLimitConfig`) |
| Privacidade real | Consentimento na coleta, acesso/exclusão do titular, anonimização irreversível, política versionada (`PrivacyService`) |
| Notificação FAILED não fica perdida | Retry manual no dashboard reenfileira o evento (`PENDING`, contador zerado) e audita a ação (`OutboxAdminService`) |
| Erros e mensagens consistentes | Validações expõem mensagens acentuadas em `detail`/`errors` (problem+json), JSON 401/429 em UTF-8, motivos do worker e templates de WhatsApp em português (`ApiExceptionHandler`, `MessageTemplates`) |
| Confiança de refatoração | **110 testes de integração** em PostgreSQL real (Testcontainers singleton + Flyway), CI no GitHub Actions |

<details>
<summary><strong>Funcionalidades</strong></summary>

- **Reserva pública** (`/b/{slug}`): serviço → profissional → horário
  (disponibilidade calculada no servidor) → dados; telefone com máscara BR
  normalizado para E.164; resumo antes de confirmar
- **"Avise-me"**: data cheia inscreve na lista de espera por horário
  específico; vaga aberta é ofertada **uma pessoa por vez** (hold de 5 min,
  expira e devolve ao próximo)
- **Link seguro** (`/reservas/{id}?t=...`): consulta, remarca e cancela sem
  conta; token único, no banco só o hash
- **Painel do gestor** (`/gestor`): agenda semanal em grade por
  profissional, dashboard do dia (receita prevista, próximas reservas,
  outbox com retry manual de `FAILED`), CRUD de catálogo, vínculo de
  serviços, exceções de agenda (folga/bloqueio), fila com cliente
  resolvido, notificações e auditoria das ações
- **Papel BARBER**: profissional vê e altera **apenas a própria agenda**;
  reserva de colega responde 404 e o CRUD do painel, 403
- **Lembrete 24h** e **expiração de PENDING** (job cancela pendente fora do
  prazo, libera o slot e oferta a fila)
- **Notificação ao gestor**: reserva nova, inscrição na fila, cancelamento
  e remarcação — pelo WhatsApp configurado no painel
- **LGPD**: política em `/privacidade`, exclusão do titular pelo link seguro
- **Observabilidade**: métricas de negócio no Prometheus (funil da fila,
  reservas por resultado, saúde da outbox) + p95/5xx do Spring

</details>

<details>
<summary><strong>Endpoints principais</strong></summary>

Publicos (rate limit por IP):
- `GET /api/v1/public/barbershops/{slug}` — dados da barbearia
- `GET /api/v1/public/barbershops/{slug}/services` e `/barbers`
- `GET /api/v1/public/barbershops/{slug}/availability?barberId=&serviceId=&date=`
- `POST /api/v1/public/appointments` — cria reserva (header `Idempotency-Key`)
- `POST /api/v1/public/waitlist` — inscricao na lista de espera

Titular do link seguro (`Authorization: Bearer <token>`):
- `GET/POST /api/v1/customer/appointments/{id}` e `/{id}/cancel`, `/{id}/reschedule`
- `GET|DELETE /api/v1/customer/appointments/{id}/privacy` — acesso/exclusao LGPD
- `GET|DELETE /api/v1/customer/waitlist/{id}` — inscricao e saida da fila
- `POST /api/v1/customer/offers/{token}/accept` — aceite da oferta de vaga

Dashboard do gestor (`MANAGER`) e agenda do profissional (`BARBER`):
- `POST /api/v1/auth/bootstrap` e `/auth/login`, `GET /api/v1/me`
- `CRUD /api/v1/dashboard/services` e `/barbers` (+ `/{id}/hours`,
  `/{id}/services`, `/{id}/exceptions`, `/{id}/credentials`)
- `GET /api/v1/dashboard/appointments?date=` + `PATCH /{id}/status`
- `GET /api/v1/dashboard/waitlist` + `POST /waitlist/process`
- `GET /api/v1/dashboard/outbox` + `POST /outbox/{id}/retry` (reenfileira `FAILED`)
- `GET /api/v1/dashboard/audit` — auditoria das ações (sem dados pessoais)
- `GET|PATCH /api/v1/dashboard/settings` — WhatsApp do gestor
- `GET /api/v1/dashboard/barber/agenda?date=` + `PATCH .../appointments/{id}/status` (BARBER)

Webhooks e operacao:
- `GET|POST /api/v1/webhooks/whatsapp` — challenge e eventos da Meta (HMAC)
- `GET /actuator/health`, `GET /actuator/prometheus`

</details>

## Rodar em 5 minutos

```bash
docker compose -f infra/compose.yaml up --build
```

- Web: http://localhost:3000
- API: http://localhost:8081 (health: `GET /actuator/health`)

Popule a demonstração (bootstrap do gestor + catálogo + expediente +
reservas + fila):

```bash
node scripts/seed-demo.mjs
```

- Gestor: `gestor@barbearia.local` / `senha-segura-123`
- O script (Node 18+, sem dependências) fala só com a API: cria 3
  serviços (Corte de cabelo, Barba, Corte + barba) e 2 profissionais com
  expediente ter–sáb 09:00–19:00 e serviços vinculados, agenda 5 reservas
  de exemplo (confirmadas e pendentes) e inscreve 1 cliente na fila no
  mesmo horário de uma reserva pendente — cancelar essa reserva no painel
  dispara a oferta de vaga. É idempotente e imprime os links seguros
  (`/reservas/{id}?t=` e `/fila/{id}?t=`).
- Se hoje não houver horário (dia fechado ou grade cheia), usa o próximo
  dia aberto em até 14 dias. Variáveis opcionais: `BASE_URL`, `WEB_URL`,
  `SLUG`, `MANAGER_EMAIL`, `MANAGER_PASSWORD`, `SEED_DATE` (força a data
  das reservas) e `SEED_SKIP_APPOINTMENTS=1` (só catálogo/expediente).

O bootstrap manual do primeiro gestor (o seed já faz isso):

```bash
curl -X POST http://localhost:8081/api/v1/auth/bootstrap \
  -H "Content-Type: application/json" \
  -d '{"name":"Gestor","email":"gestor@barbearia.local","password":"senha-segura-123"}'
```

Desenvolvimento sem Docker e demais variáveis: `.env.example`.

### Testes

```bash
cd apps/api
mvn verify   # 110 testes de integracao (Testcontainers; requer Docker)
```

### Métricas

`GET /actuator/prometheus` expõe, além das padrão do Spring:

- `barberflow_appointments_total{outcome="created|cancelled|conflict"}`
- `barberflow_waitlist_offers_total`, `..._accepted_total`, `..._expired_total`
- `barberflow_whatsapp_delivery_failed_total`
- `barberflow_outbox_pending`, `barberflow_outbox_oldest_pending_seconds`

## Estrutura

```
barberflow/
├── apps/
│   ├── api/            # Spring Boot 4 (monolito modular: booking, waitlist,
│   │                   # notification, availability, auth, audit, privacy...)
│   └── web/            # Next.js 15 (App Router, TypeScript, Tailwind)
├── infra/
│   └── compose.yaml    # Compose de desenvolvimento (PostgreSQL + API + Web)
├── docs/               # PRODUCAO.md, PILOTO.md, WHATSAPP.md, DEMO.md
└── scripts/            # seed-demo.mjs (demo local), smoke.sh e e2e.sh (pos-deploy)
```

## Roadmap

- [x] Fase 0-2 — Fundacao, cadastro/agenda, agendamentos publicos (idempotencia, rate limit, outbox)
- [x] Fase 3 — Lista de espera com hold transacional e ofertas com expiracao
- [x] Web — Reserva publica, avise-me e link seguro de gerenciamento
- [x] Fase 4 — WhatsApp (Cloud API): worker, webhook da Meta e templates
- [x] LGPD — Consentimento, acesso/exclusao do titular, retencao configuravel
- [x] Fase 5 (preparacao) — Headers de seguranca, perfil `prod` fail-fast, smoke/E2E, CI
- [x] Lembrete 24h, expiracao de PENDING e notificacao completa ao gestor
- [x] Piloto documentado — `docs/PILOTO.md` + template de feedback de produto
- [ ] Deploy real (quando houver infra) — checklist pronto em `docs/PRODUCAO.md`

## Docs

- [`BARBERFLOW_ARQUITETURA.md`](BARBERFLOW_ARQUITETURA.md) — especificacao completa (o guia seguido de ponta a ponta)
- [`docs/PRODUCAO.md`](docs/PRODUCAO.md) — checklist de producao e pos-deploy
- [`docs/WHATSAPP.md`](docs/WHATSAPP.md) — credenciais e templates da Meta
- [`docs/PILOTO.md`](docs/PILOTO.md) — roteiro do piloto e metricas de sucesso
- [`docs/DEMO.md`](docs/DEMO.md) — roteiro de captura das telas do portfólio
