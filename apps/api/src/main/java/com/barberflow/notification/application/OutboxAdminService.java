package com.barberflow.notification.application;

import com.barberflow.audit.application.AuditService;
import com.barberflow.notification.api.OutboxEventResponse;
import com.barberflow.notification.infrastructure.OutboxEventJpaEntity;
import com.barberflow.notification.infrastructure.OutboxRepository;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Acoes do gestor sobre a outbox (spec, linha 233 — fila de analise):
 * reenfileirar manualmente um evento FAILED para nova tentativa do worker.
 * A acao e auditada e o tenant vem sempre do token.
 */
@Service
public class OutboxAdminService {

  private static final String STATUS_FAILED = "FAILED";

  private final OutboxRepository outbox;
  private final AuditService audits;

  public OutboxAdminService(OutboxRepository outbox, AuditService audits) {
    this.outbox = outbox;
    this.audits = audits;
  }

  /**
   * Volta um evento FAILED para PENDING (attempt_count zerado, entrega
   * imediata na proxima passada do worker). So FAILED: SENT nao reenvia
   * (deduplicacao), PENDING ja esta na fila e SKIPPED perdeu a razao de
   * existir (nunca reenviado).
   */
  @Transactional
  public OutboxEventResponse retry(UUID tenantId, UUID eventId, UUID actorId) {
    OutboxEventJpaEntity event =
        outbox
            .findById(eventId)
            .filter(entity -> tenantId.equals(entity.getTenantId()))
            .orElseThrow(
                () ->
                    new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Notificação não encontrada para esta barbearia"));
    if (!STATUS_FAILED.equals(event.getStatus())) {
      throw new ResponseStatusException(
          HttpStatus.CONFLICT,
          "Apenas notificações com falha (FAILED) podem ser reenviadas; status atual: "
              + event.getStatus());
    }
    event.reenfileirar();
    outbox.save(event);
    audits.record(tenantId, actorId, "OUTBOX_RETRIED", "OUTBOX_EVENT", event.getId());
    return OutboxEventResponse.from(event);
  }
}
