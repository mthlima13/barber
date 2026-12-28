package com.barberflow.notification.api;

import com.barberflow.auth.domain.AuthPrincipal;
import com.barberflow.notification.application.OutboxAdminService;
import com.barberflow.notification.infrastructure.OutboxRepository;
import com.barberflow.tenant.application.TenantService;
import java.util.List;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Outbox no dashboard (gestor): fila de eventos de notificacao (observabilidade;
 * spec, linha 293: tamanho/idade da outbox). Envio real pelo worker da Fase 4.
 * Eventos FAILED podem ser reenfileirados manualmente pelo gestor.
 */
@RestController
@RequestMapping("/api/v1/dashboard/outbox")
public class DashboardOutboxController {

  private final OutboxRepository outbox;
  private final OutboxAdminService outboxAdmin;
  private final TenantService tenants;

  public DashboardOutboxController(
      OutboxRepository outbox, OutboxAdminService outboxAdmin, TenantService tenants) {
    this.outbox = outbox;
    this.outboxAdmin = outboxAdmin;
    this.tenants = tenants;
  }

  @GetMapping
  @Transactional(readOnly = true)
  public List<OutboxEventResponse> list() {
    // Paginada: o historico cresce sem freio em producao — o painel le
    // apenas os 100 eventos mais recentes (spec, linha 293)
    return outbox
        .findByTenantIdOrderByCreatedAtDesc(
            tenants.requireCurrentTenantId(), org.springframework.data.domain.PageRequest.of(0, 100))
        .getContent()
        .stream()
        .map(OutboxEventResponse::from)
        .toList();
  }

  /** Reenfileira um evento FAILED (o worker entrega no proximo ciclo). */
  @PostMapping("/{id}/retry")
  public OutboxEventResponse retry(
      @AuthenticationPrincipal AuthPrincipal principal, @PathVariable UUID id) {
    return outboxAdmin.retry(
        tenants.requireCurrentTenantId(), id, principal != null ? principal.userId() : null);
  }
}
