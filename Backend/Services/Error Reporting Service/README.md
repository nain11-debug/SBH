# Error Reporting Service

This service is intended to collect service errors, health signals, and
operational events so they can be monitored and used for alerts. It is not a
catch-all handler that can guarantee the system will never fail.

## Resilience principles

- Keep this service out of synchronous booking and authentication request
  paths. If error reporting is unavailable, business operations should not
  automatically fail because of it.
- Send reports asynchronously where possible, and avoid logging credentials,
  tokens, or sensitive customer data.
- Each service must handle its own errors and expose health information.
- Protect service-to-service calls with timeouts, bounded retries with
  backoff, and circuit breakers where appropriate.
- Use idempotency for retried operations and define graceful failure behavior
  for dependencies.

The implementation, alert destinations, and event transport will be chosen
after the system requirements and technology stack are defined.
