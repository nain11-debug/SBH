# Sulu Booking Hub backend

The backend is a TypeScript/NestJS workspace. The Web app and Mobile app use
the API Gateway; service databases are isolated by service.

## Initial services

| Service | Port | Responsibility |
| --- | ---: | --- |
| API Gateway | 3000 | Routes `/api/auth`, `/api/availability`, and `/api/bookings` |
| Auth Service | 3001 | Registration, login, signed access tokens, current user |
| Booking Service | 3002 | Authenticated booking creation and a user's bookings |
| Availability Service | 3003 | Availability slots and capacity reservations |
| Partner Service | 3004 | Partner directory, live service catalogs, and booking requests |

Auth, booking, availability, and partner services each use their own
PostgreSQL database. The booking service requests a capacity reservation from
availability before creating a booking and attempts to release the reservation
if persistence fails. This is a basic compensating action, not a distributed
transaction.

## Local setup

Requirements: Node.js 20+, npm, and Docker Compose. Run the following commands
from the `Backend` directory.

1. Copy `.env.example` to `.env`. Replace `JWT_SECRET` and `SERVICE_TOKEN` with
   separate random values of at least 32 characters.
2. Install packages: `npm install`.
3. Start PostgreSQL: `docker compose up -d postgres`.
4. Build shared packages and services: `npm run build`.
5. In separate terminals, run `npm run dev:auth`, `npm run dev:availability`,
   `npm run dev:booking`, `npm run dev:partners`, and `npm run dev:gateway`.
6. The gateway health check is `GET http://localhost:3000/health`.
   Client APIs are under `/api`, for example `POST /api/auth/register`.
7. Serve the workspace root on the configured web origin in another terminal:
   `python -m http.server 5173 --directory ..`. Open the marketplace at
   `http://localhost:5173/Web%20app/index.html`. Do not open it as a `file://`
   URL; the browser needs the configured CORS origin to reach the API.

The service applications also expose health checks directly on their own
ports. `WEB_ORIGIN` controls the API Gateway's CORS origin.

## Initial API

- `POST /api/auth/register` — `{ "email": "...", "password": "at least 12 characters" }`
- `POST /api/auth/login` — returns an access token and user
- `GET /api/auth/me` — requires `Authorization: Bearer <accessToken>`
- `GET /api/auth/platform-admin/access` — requires a platform-admin token
- `GET /api/auth/partners/:partnerId/admin-access` — requires a partner-admin token assigned to the matching partner
- `GET /api/partners` and `GET /api/partners/:partnerId` — public partner directory and profile
- `GET /api/partners/:partnerId/services` — public active service catalog
- `GET /api/partners/admin/directory` — platform-admin directory, including service counts
- `POST /api/partners` — create a partner; requires a platform-admin token
- `POST /api/partners/:partnerId/services`, `PATCH /api/partners/:partnerId/services/:serviceId`, and `DELETE /api/partners/:partnerId/services/:serviceId` — partner-scoped service management; requires that partner's admin token
- `POST /api/partners/:partnerId/bookings` — customer booking request; requires a customer token
- `GET /api/partners/my-bookings` — the authenticated customer's requests
- `GET /api/partners/:partnerId/bookings` and `PATCH /api/partners/:partnerId/bookings/:bookingId` — partner-scoped booking management
- `GET /api/availability/slots?businessId=...&date=YYYY-MM-DD` — public slot listing
- `POST /api/availability/slots` — create a future slot; requires a bearer token
- `POST /api/bookings` — `{ "availabilitySlotId": "...", "partySize": 1 }`; requires a bearer token
- `GET /api/bookings` — returns only the authenticated user's bookings

## Partner admin accounts

Public registration always creates a `customer` account. Partner-admin roles
cannot be selected through the public registration API. An operator provisions
an account for a specific partner by setting `PARTNER_ADMIN_EMAIL`,
`PARTNER_ADMIN_PASSWORD`, and `PARTNER_ID` in the private backend `.env` file,
then running `npm run create:partner-admin --workspace @sulu/auth-service`.
Use a unique password and do not send `.env` files or credentials to partners.
The partner ID must match its lowercase folder slug.

Partner admin access tokens include the assigned partner ID. The authorization
endpoint rejects customer accounts and partner admins assigned to a different
partner. Existing accounts and previously issued tokens continue as customer
accounts unless provisioned by an operator.

## SBH platform administrator

Public registration always creates a customer account. To provision or reset
a platform administrator account, set `PLATFORM_ADMIN_EMAIL` and a
new, unique `PLATFORM_ADMIN_PASSWORD` in the private backend `.env` file, then
run `npm run create:platform-admin --workspace @sulu/auth-service`. The command
stores a bcrypt password hash and assigns the platform role; credentials must
not be committed or shared. The platform admin page is not linked from the
public marketplace and checks the signed-in role with the Auth Service.

## Partner systems

The Partner Service seeds the six existing partner records and their initial
catalogs on first start. The marketplace and partner portals load directory,
services, customer requests, and partner decisions from this service; they no
longer treat browser-local storage as the source of truth. Booking requests
start as `pending` and require partner confirmation. Customer endpoints only
accept customer accounts, and partner service/booking operations verify the
partner slug against the signed-in partner-admin token.

Platform administrators can create additional partner records from the
protected SBH dashboard. New records use the shared `partners/portal.html`
instead of requiring a new HTML or JavaScript implementation. Provision a
partner-admin account separately with `PARTNER_ID` set to the exact partner
slug. Existing Docker PostgreSQL volumes do not rerun initialization scripts;
if upgrading an existing volume, create the `partner_service` database once
before starting the Partner Service.

When using the existing local PostgreSQL container, create the additional
database once if it was initialized before this Partner Service was added:
`docker compose exec postgres psql -U sulu -d postgres -c "CREATE DATABASE partner_service;"`.

This connects the six local partner portals to SBH's shared backend. It does
not connect to separate, third-party booking software operated by real
businesses; those integrations require each partner's API documentation,
credentials, and agreed data/booking workflow.

## Deliberate first-pass limits

The partner request workflow does not yet reserve availability capacity,
process payments, or send notifications. Slot creation is temporarily
available to any signed-in user. Use TLS, rate limiting, secret management,
observability, database migrations, and a tested recovery policy before
production deployment.

The Error Reporting and Notification Service folders remain design placeholders
until event formats and delivery requirements are agreed.
