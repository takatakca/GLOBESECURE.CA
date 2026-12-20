import test from "node:test";
import assert from "node:assert/strict";
import { accessFromClaims } from "../lib/claims.mjs";
import { oidcMetadata, validateIdToken } from "../lib/auth.js";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
const claims = { sub: "takatak-person-10", entitlements: ["globesecure_access"], "https://takatak.ca/roles": ["globesecure_agent"], "https://takatak.ca/tenant_id": "tenant_ca" };
test("accepts explicit GlobeSecure access for one tenant", () => {
  assert.deepEqual(accessFromClaims(claims), { sub: claims.sub, tenant: "tenant_ca", roles: ["globesecure_agent"], name: "" });
});
test("rejects absent entitlement", () => assert.equal(accessFromClaims({ ...claims, entitlements: [] }), null));
test("rejects mismatched role", () => assert.equal(accessFromClaims({ ...claims, "https://takatak.ca/roles": ["takatak_superadmin"] }), null));
test("rejects missing tenant", () => assert.equal(accessFromClaims({ ...claims, "https://takatak.ca/tenant_id": null }), null));
test("rejects malformed subject", () => assert.equal(accessFromClaims({ ...claims, sub: "" }), null));


const testIssuer = "https://identity.example.test";
const testClientId = "globesecure-ci";

function setTestEnv(t, values) {
  const previous = new Map();
  for (const [key, value] of Object.entries(values)) {
    previous.set(key, process.env[key]);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

function discoveryDocument(endpoints = {}) {
  return {
    issuer: testIssuer,
    authorization_endpoint: endpoints.authorization_endpoint ?? testIssuer + "/authorize",
    token_endpoint: endpoints.token_endpoint ?? testIssuer + "/token",
    jwks_uri: endpoints.jwks_uri ?? testIssuer + "/jwks",
    code_challenge_methods_supported: ["S256"],
  };
}

test("OIDC discovery pins all endpoints to the exact issuer origin and refuses redirects", async (t) => {
  setTestEnv(t, {
    TAKATAK_OIDC_ISSUER: testIssuer,
    TAKATAK_OIDC_CLIENT_ID: testClientId,
    TAKATAK_OIDC_ALLOWED_ENDPOINT_ORIGINS: undefined,
  });
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url: String(url), options });
    return Response.json(discoveryDocument());
  });
  const metadata = await oidcMetadata();
  assert.equal(metadata.issuer, testIssuer);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, testIssuer + "/.well-known/openid-configuration");
  assert.equal(calls[0].options.cache, "no-store");
  assert.equal(calls[0].options.redirect, "error");
});

for (const [field, path] of Object.entries({
  authorization_endpoint: "/authorize",
  token_endpoint: "/token",
  jwks_uri: "/jwks",
})) {
  test(`OIDC discovery rejects an unapproved cross-origin ${field}`, async (t) => {
    setTestEnv(t, {
      TAKATAK_OIDC_ISSUER: testIssuer,
      TAKATAK_OIDC_CLIENT_ID: testClientId,
      TAKATAK_OIDC_ALLOWED_ENDPOINT_ORIGINS: undefined,
    });
    const calls = [];
    t.mock.method(globalThis, "fetch", async (url) => {
      calls.push(String(url));
      return Response.json(discoveryDocument({ [field]: "https://unapproved.example.test" + path }));
    });
    await assert.rejects(oidcMetadata(), /Endpoint OIDC non autorisé/);
    assert.deepEqual(calls, [testIssuer + "/.well-known/openid-configuration"]);
  });
}

test("OIDC discovery accepts an additional origin only when explicitly allowlisted", async (t) => {
  const edge = "https://identity-edge.example.test";
  setTestEnv(t, {
    TAKATAK_OIDC_ISSUER: testIssuer,
    TAKATAK_OIDC_CLIENT_ID: testClientId,
    TAKATAK_OIDC_ALLOWED_ENDPOINT_ORIGINS: edge,
  });
  t.mock.method(globalThis, "fetch", async () => Response.json(discoveryDocument({
    authorization_endpoint: edge + "/authorize",
    token_endpoint: edge + "/token",
    jwks_uri: edge + "/jwks",
  })));
  const metadata = await oidcMetadata();
  assert.equal(new URL(metadata.authorization_endpoint).origin, edge);
  assert.equal(new URL(metadata.token_endpoint).origin, edge);
  assert.equal(new URL(metadata.jwks_uri).origin, edge);
});

test("OIDC discovery fails closed on a malformed endpoint-origin allowlist before network access", async (t) => {
  setTestEnv(t, {
    TAKATAK_OIDC_ISSUER: testIssuer,
    TAKATAK_OIDC_CLIENT_ID: testClientId,
    TAKATAK_OIDC_ALLOWED_ENDPOINT_ORIGINS: "https://identity-edge.example.test/path",
  });
  const calls = [];
  t.mock.method(globalThis, "fetch", async (...args) => {
    calls.push(args);
    throw new Error("Discovery must not be fetched");
  });
  await assert.rejects(oidcMetadata(), /Liste d'origines OIDC invalide/);
  assert.equal(calls.length, 0);
});

test("remote JWKS fetch is no-store and rejects HTTP redirects", async (t) => {
  setTestEnv(t, {
    TAKATAK_OIDC_ISSUER: testIssuer,
    TAKATAK_OIDC_CLIENT_ID: testClientId,
  });
  const { privateKey, publicKey } = await generateKeyPair("ES256");
  const jwk = { ...await exportJWK(publicKey), kid: "globesecure-test", alg: "ES256", use: "sig" };
  const token = await new SignJWT({ nonce: "nonce-test" })
    .setProtectedHeader({ alg: "ES256", kid: jwk.kid })
    .setIssuer(testIssuer).setAudience(testClientId).setSubject("subject-123")
    .setIssuedAt().setExpirationTime("2m").sign(privateKey);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url: String(url), options });
    return new Response(null, { status: 302, headers: { location: "https://unapproved.example.test/jwks" } });
  });
  await assert.rejects(validateIdToken(token, { issuer: testIssuer, jwks_uri: testIssuer + "/jwks" }, "nonce-test"));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, testIssuer + "/jwks");
  assert.equal(calls[0].options.cache, "no-store");
  assert.equal(calls[0].options.redirect, "manual");
});


test("OIDC allowlist does not permit HTTP localhost endpoints for a remote HTTPS issuer", async (t) => {
  setTestEnv(t, {
    TAKATAK_OIDC_ISSUER: testIssuer,
    TAKATAK_OIDC_CLIENT_ID: testClientId,
    TAKATAK_OIDC_ALLOWED_ENDPOINT_ORIGINS: "http://localhost:4321",
  });
  const calls = [];
  t.mock.method(globalThis, "fetch", async (...args) => {
    calls.push(args);
    throw new Error("Discovery must not be fetched");
  });
  await assert.rejects(oidcMetadata(), /Liste d'origines OIDC invalide/);
  assert.equal(calls.length, 0);
});
