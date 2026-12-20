# GlobeSecure — TAKATAK OIDC endpoint-origin hardening — 2026-12-14

## Source finding
The verifier pinned the Discovery issuer and validated JWT issuer/audience/nonce, but it accepted authorization_endpoint, token_endpoint and jwks_uri on any HTTPS host (and HTTP localhost) without requiring an origin approved by the issuer/operator. The token exchange followed HTTP redirects. This left the authorization-code and JWKS trust boundaries wider than the configured issuer.

## Changes on branch fix/auth-endpoint-origin-allowlist-20261214
- Exact HTTPS issuer origin is the default allowlist.
- Optional TAKATAK_OIDC_ALLOWED_ENDPOINT_ORIGINS accepts only canonical exact HTTPS origins (HTTP localhost is allowed only when it is the issuer origin for local development); malformed values fail closed.
- All three Discovery endpoints are checked before use.
- Discovery and token exchange use no-store and redirect:error.
- Remote JWKS fetch uses no-store and redirect:manual; jose rejects non-200 responses.
- Discovery must advertise PKCE S256.
- Tests cover cross-origin rejection for each endpoint, explicit allowlist acceptance, malformed allowlist, and JWKS redirect rejection.

## Production boundary
No runtime values/secrets read or changed, no real OIDC transaction, no email/SMS, no DB migration or customer data access, no logout/reset, no purchase, no deployment or production replacement. Actual issuer/client registration, any additional endpoint origin, PostgreSQL, MochaHost backup/inventory, staging and live SHA remain operator gates. CI must pass on the exact PR head before review.
