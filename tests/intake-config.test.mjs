import test from "node:test";
import assert from "node:assert/strict";
import { intakeDestination, intakeReady } from "../lib/intake-config.mjs";

const configured = {
  PRIVACY_POLICY_APPROVED: "true",
  SMTP_HOST: "relay.example.invalid", SMTP_PORT: "587",
  CONTACT_FROM_EMAIL: "notice@example.invalid",
  CONTACT_TO_EMAIL: "  quotes@example.invalid ", CAREERS_TO_EMAIL: "jobs@example.invalid"
};

function check(env, name, expected) {
  assert.equal(intakeReady(name, env), Boolean(expected));
  assert.equal(intakeDestination(name, env), expected);
}

test("page availability and the normalized route address are scoped to the same intake", () => {
  const quotesOnly = { ...configured, CAREERS_TO_EMAIL: "" };
  check(quotesOnly, "CONTACT_TO_EMAIL", "quotes@example.invalid");
  check(quotesOnly, "CAREERS_TO_EMAIL", "");
  const jobsOnly = { ...configured, CONTACT_TO_EMAIL: "invalid" };
  check(jobsOnly, "CONTACT_TO_EMAIL", "");
  check(jobsOnly, "CAREERS_TO_EMAIL", "jobs@example.invalid");
  check(configured, "CONTACT_FROM_EMAIL", "");
});

test("neither page nor route accepts a partial configuration or implicit approval", () => {
  for (const override of [
    { PRIVACY_POLICY_APPROVED: undefined }, { PRIVACY_POLICY_APPROVED: "1" },
    { SMTP_USER: "partial" }, { SMTP_TLS_MODE: "none" },
    { SMTP_PORT: "0" }, { CONTACT_FROM_EMAIL: "" }
  ]) {
    const env = { ...configured, ...override };
    check(env, "CONTACT_TO_EMAIL", "");
    check(env, "CAREERS_TO_EMAIL", "");
  }
});
