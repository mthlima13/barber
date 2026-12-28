package com.barberflow;

import static org.assertj.core.api.Assertions.assertThat;

import com.barberflow.notification.application.MessageTemplates;
import com.barberflow.notification.application.OutboxEvents;
import java.time.ZoneId;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** Mensagens de WhatsApp acentuadas e no fuso da barbearia (spec, linha 235). */
class MessageTemplatesTest {

  private static final ZoneId SAO_PAULO = ZoneId.of("America/Sao_Paulo");
  private static final Map<String, Object> STARTS_AT =
      Map.of("startsAt", "2026-12-29T13:00:00Z");

  @Test
  void createdMessageHasAccentsAndLocalTime() {
    String message =
        MessageTemplates.render(OutboxEvents.APPOINTMENT_CREATED, STARTS_AT, "Ana", SAO_PAULO);

    assertThat(message)
        .isEqualTo(
            "Olá, Ana! Sua reserva está marcada para 29/12 às 10:00. "
                + "Se precisar remarcar ou cancelar, use o link seguro que você recebeu.");
  }

  @Test
  void confirmedMessageHasAccents() {
    String message =
        MessageTemplates.render(OutboxEvents.APPOINTMENT_CONFIRMED, STARTS_AT, "Ana", SAO_PAULO);

    assertThat(message)
        .isEqualTo("Boa, Ana! Sua reserva de 29/12 às 10:00 está CONFIRMADA. Até lá!");
  }

  @Test
  void waitlistMessageHasAccents() {
    String message =
        MessageTemplates.render(OutboxEvents.WAITLIST_SLOT_AVAILABLE, STARTS_AT, "Ana", SAO_PAULO);

    assertThat(message)
        .isEqualTo(
            "Boa notícia, Ana! Abriu um horário 29/12 às 10:00. "
                + "Abra o link seguro da sua inscrição na lista de espera para confirmar "
                + "em até 5 minutos.");
  }

  @Test
  void missingStartFallsBackToAccentedPlaceholder() {
    String message =
        MessageTemplates.render(OutboxEvents.APPOINTMENT_REMINDER, Map.of(), "Ana", SAO_PAULO);

    assertThat(message)
        .contains("para (horário a confirmar). Se precisar remarcar ou cancelar, "
            + "use o link seguro que você recebeu.");
  }

  @Test
  void unknownEventHasNoTemplate() {
    assertThat(MessageTemplates.render("UNKNOWN", STARTS_AT, "Ana", SAO_PAULO)).isNull();
  }
}
