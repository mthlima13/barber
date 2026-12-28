package com.barberflow.shared.infrastructure;

import com.barberflow.appointment.application.AppointmentConflictException;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/**
 * Erros de dominio como problem+json (RFC 9457). Conflitos de horario incluem
 * horarios alternativos (spec, secao 7.6); validacoes expõem as mensagens
 * acentuadas dos campos em {@code detail} e em {@code errors}.
 */
@RestControllerAdvice
@Order(Ordered.HIGHEST_PRECEDENCE)
public class ApiExceptionHandler {

  @ExceptionHandler(AppointmentConflictException.class)
  ProblemDetail onAppointmentConflict(AppointmentConflictException exception) {
    ProblemDetail problem =
        ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, exception.getMessage());
    problem.setTitle("Conflito de horário");
    problem.setProperty("alternativeSlots", exception.getAlternatives());
    return problem;
  }

  @ExceptionHandler(MethodArgumentNotValidException.class)
  ProblemDetail onValidationError(MethodArgumentNotValidException exception) {
    List<Map<String, String>> errors =
        exception.getBindingResult().getFieldErrors().stream()
            .map(
                error ->
                    Map.of(
                        "field",
                        error.getField(),
                        "message",
                        error.getDefaultMessage() != null
                            ? error.getDefaultMessage()
                            : "Valor inválido"))
            .toList();
    String detail =
        errors.isEmpty()
            ? "Requisição inválida"
            : errors.stream()
                .map(error -> error.get("message"))
                .distinct()
                .collect(Collectors.joining("; "));
    ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, detail);
    problem.setTitle("Requisição inválida");
    problem.setProperty("errors", errors);
    return problem;
  }
}
