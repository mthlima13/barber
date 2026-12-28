package com.barberflow.availability.api;

import com.barberflow.audit.application.AuditService;
import com.barberflow.auth.domain.AuthPrincipal;
import com.barberflow.availability.application.AvailabilityAdminService;
import com.barberflow.tenant.application.TenantService;
import jakarta.validation.Valid;
import java.net.URI;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Gestao do expediente e de excecoes de agenda (painel do gestor).
 * Alteracoes de expediente e bloqueios/folgas sao auditadas (spec, secao 6).
 */
@RestController
@RequestMapping("/api/v1/dashboard/barbers/{barberId}")
public class AvailabilityAdminController {

  private final AvailabilityAdminService availability;
  private final TenantService tenants;
  private final AuditService audits;

  public AvailabilityAdminController(
      AvailabilityAdminService availability, TenantService tenants, AuditService audits) {
    this.availability = availability;
    this.tenants = tenants;
    this.audits = audits;
  }

  @GetMapping("/hours")
  public List<BusinessHoursResponse> listHours(@PathVariable UUID barberId) {
    return availability.listHours(tenants.requireCurrentTenantId(), barberId);
  }

  @PutMapping("/hours")
  public List<BusinessHoursResponse> replaceHours(
      @AuthenticationPrincipal AuthPrincipal principal,
      @PathVariable UUID barberId,
      @Valid @RequestBody List<BusinessHoursRequest> requests) {
    UUID tenantId = tenants.requireCurrentTenantId();
    List<BusinessHoursResponse> result = availability.replaceHours(tenantId, barberId, requests);
    audits.record(tenantId, actorId(principal), "BUSINESS_HOURS_UPDATED", "BARBER", barberId);
    return result;
  }

  @GetMapping("/exceptions")
  public List<ScheduleExceptionResponse> listExceptions(@PathVariable UUID barberId) {
    return availability.listExceptions(tenants.requireCurrentTenantId(), barberId);
  }

  @PostMapping("/exceptions")
  public ResponseEntity<ScheduleExceptionResponse> createException(
      @AuthenticationPrincipal AuthPrincipal principal,
      @PathVariable UUID barberId,
      @Valid @RequestBody ScheduleExceptionRequest request) {
    UUID tenantId = tenants.requireCurrentTenantId();
    var created = availability.createException(tenantId, barberId, request);
    audits.record(
        tenantId,
        actorId(principal),
        "SCHEDULE_EXCEPTION_CREATED",
        "SCHEDULE_EXCEPTION",
        created.id());
    return ResponseEntity.created(
            URI.create("/api/v1/dashboard/barbers/" + barberId + "/exceptions/" + created.id()))
        .body(created);
  }

  @DeleteMapping("/exceptions/{exceptionId}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteException(
      @AuthenticationPrincipal AuthPrincipal principal,
      @PathVariable UUID barberId,
      @PathVariable UUID exceptionId) {
    UUID tenantId = tenants.requireCurrentTenantId();
    availability.deleteException(tenantId, barberId, exceptionId);
    audits.record(
        tenantId, actorId(principal), "SCHEDULE_EXCEPTION_DELETED", "SCHEDULE_EXCEPTION", exceptionId);
  }

  private static UUID actorId(AuthPrincipal principal) {
    return principal != null ? principal.userId() : null;
  }
}
