# Sulu Booking Hub partner portals

Each existing folder contains a partner-specific entry point. The shared files
in `_shared` render catalogs and booking requests from the SBH Partner Service.
Partner data is stored centrally and is no longer saved in browser-local
storage.

## Current partner folders

- `montenegro-shipping-lines`
- `sea-side-inn-hotel`
- `pickleball-court-rental`
- `sulu-events-pavilion`
- `sulu-catering-services`
- `island-car-rentals`

Existing partner pages and the shared `portal.html?slug=<partner-slug>` load
the same backend-backed portal. Customer pages do not expose partner
administration. Partner staff authorization is verified by the backend and
restricted to the assigned partner slug.

Add partners through the protected SBH dashboard; new partners can use the
shared portal without adding a source folder. Provision each partner-admin
account separately for the exact slug. Booking requests are stored by SBH and
must be confirmed by the partner. These local portals are not automatically
connected to separate booking software operated by real businesses; that
requires the partner's API contract and credentials.

## Vercel deployment

Deploy these partner portals as a separate Vercel project from the same
repository. Set the project **Root Directory** to `partners` and **Application
Preset** to **Other**; no build or install command is needed. The included
`vercel.json` serves these static portal files and sends the project root to the
marketplace. Name the project `sbh-partners` so its default URL matches the
marketplace links and configuration. If Vercel assigns a different domain,
update `partnerPortalBaseUrl` in `Web app/config.js` and redeploy the
marketplace.

The portal loads the shared API configuration from the marketplace deployment.
Add both the marketplace origin and the partner portal's deployed origin to
`WEB_ORIGINS` on the backend, then restart the API Gateway. The API and database
remain on the backend VM; deploying these pages to Vercel does not deploy them.
