# BarberFlow — Roteiro de captura (screenshots/GIF para o portfolio)

Como preparar o estado e capturar as telas que contam a historia do
sistema em 6 imagens. Depois de capturar, salve em `docs/img/` e
descomente o bloco "Screenshots" no README.

As 5 capturas oficiais já estão em `docs/img/` e aparecem no README:
`reserva-publica.png`, `link-seguro.png`, `fila-oferta.png`,
`painel-gestor.png` e `painel-dashboard.png` (mobile 390x844 @2x e
desktop 1440x900). O roteiro abaixo serve para refazê-las quando a
interface mudar.

Preparo:

```bash
docker compose -f infra/compose.yaml up --build
node scripts/seed-demo.mjs
```

O seed (Node 18+, sem dependências) bootstrapa o gestor
(`gestor@barbearia.local` / `senha-segura-123`), cadastra 3 serviços e 2
profissionais (ter–sáb 09:00–19:00), cria 5 reservas de exemplo
(confirmadas e pendentes) e inscreve 1 cliente na fila no mesmo horário de
uma reserva pendente, e imprime os links seguros de cada uma. Se hoje for
dia fechado ou a grade já estiver tomada, ele usa o próximo dia aberto em
até 14 dias; para forçar a data: `SEED_DATE=2026-12-30 node scripts/seed-demo.mjs`.

Para regravar o estado do zero: `docker compose -f infra/compose.yaml down -v`
e suba de novo antes de rodar o seed.

Dica de navegador: `F12` -> toggle device toolbar (view de celular ~390px)
para as telas publicas; view desktop para o painel.

## 1. Reserva publica (desktop, view de celular)

- `/` redireciona para `/b/barbearia-piloto`
- Capturar: catalogo -> escolha de servico/profissional -> grade de
  horarios -> formulario do cliente (telefone com mascara)
- **Estado que vende**: deixe o dia cheio e capture a tela mostrando o
  botao/formulario **"Avise-me"** (a lista de espera aparece quando
  acabam os slots) — e o diferencial do projeto

## 2. Confirmacao da reserva (mesma view)

- Tela de resumo antes de confirmar -> confirmar -> tela final com o
  aviso do **link seguro** ("guarde este link")
- Se WhatsApp estiver desligado, o aviso de mensagem aparece no log da
  API — pode citar na legenda

## 3. Link seguro no celular

- Abra `/reservas/{id}?t=...` (o link da tela anterior) no view de celular
- Capturar: selo de status colorido + data completa + **aviso do lembrete
  24h** + botoes remarcar/cancelar
- Bônus: capturar a grade de remarcacao (busca de horarios -> confirmar)

## 4. Painel do gestor — agenda do dia

- `/gestor` com 3-4 reservas do dia (1 confirmada, 1 pendente, 1 fila)
- Capturar: **cartoes-resumo** no topo (reservas, previsao de receita,
  fila, outbox) + lista com nome do cliente e acoes por status

## 5. Fila de espera com oferta ativa

- O seed já deixa o cenário montado: no painel, cancele a reserva
  **PENDING** de Lucas Ferreira -> a vaga é ofertada a Pedro Santos, que
  aparece na fila com **oferta ativa (timer de 5 min)**
- O link seguro impresso pelo seed (`/fila/{id}?t=...`) abre a página do
  cliente com o countdown e o botão **"Aceitar vaga e reservar"**
- Alternativa: `/gestor/fila` com cliente resolvido (nome/telefone)

## 6. Painel — notificações (outbox) e auditoria

- No Dashboard, seção **"Notificações (outbox)"**: eventos SENT (verde),
  PENDING (âmbar) e, se quiser demonstrar resiliência, um FAILED
  (vermelho com o erro) — em dev `WHATSAPP_ENABLED=false` não gera FAILED;
  FAILED só aparece com entrega real falhando. Um evento FAILED mostra o
  botão **"Tentar novamente"** (reenfileira para o worker e registra a
  ação na auditoria)
- Bônus: `/gestor/auditoria` lista as ações do painel (reservas, agenda,
  outbox, configurações) com filtro por área — sem dados pessoais
- Em Profissionais → **Exceções**, dá para capturar uma folga ou bloqueio
  pontual fechando a grade pública sem mexer no expediente semanal

## GIF opcional (hero do README)

Grave um GIF de ~15s: catalogo -> horario -> reserva -> painel mostrando
a reserva nova (ferramentas: ScreenToGif no Windows, gifski/Capture no
macOS). Limite: < 5 MB. Nome sugerido: `docs/img/demo.gif`.
