import test from "node:test";
import assert from "node:assert/strict";
import { requestRetryAfter, requestThrottle } from "../lib/rate-limit.mjs";
import { withPublicEnv } from "./helpers/public-route.mjs";

const make = (ip) => ({ headers: new Headers({ "x-real-ip": ip }) });

test("both limiter functions count untrusted proxy headers against the same 30-request limit", t => {
  withPublicEnv(t, { GLOBESECURE_TRUST_PROXY_HEADERS: "false" });
  const scope = "test-untrusted";
  for (let n = 0; n < 29; n++) assert.equal(requestThrottle(make("203.0.113." + n), scope, 1000), false);
  assert.equal(requestRetryAfter(make("198.51.100.4"), scope, 1500), 0);
  assert.equal(requestThrottle(make("198.51.100.5"), scope, 1500), true);
  assert.equal(requestRetryAfter(make("198.51.100.6"), scope, 2000), 599);
});

test("trusted IP limits round up remaining seconds without extending the fixed window", t => {
  withPublicEnv(t, { GLOBESECURE_TRUST_PROXY_HEADERS: "true" });
  const scope = "test-trusted";
  const request = make("203.0.113.55");
  const retryAt = elapsed => requestRetryAfter(request, scope, 1000 + elapsed);
  for (let n = 0; n < 5; n++) assert.equal(retryAt(0), 0);
  assert.equal(requestThrottle(request, scope, 1000), true);
  assert.equal(requestRetryAfter(make("198.51.100.66"), scope, 1000), 0);
  for (const [elapsed, seconds] of [
    [0, 600], [999, 600], [1000, 599], [598999, 2], [599000, 1], [599999, 1], [600000, 0]
  ]) assert.equal(retryAt(elapsed), seconds, "elapsed ms " + elapsed);
  assert.equal(requestThrottle(request, scope, 601001), false);
});
