import { test } from "node:test";
import assert from "node:assert/strict";
import { ZodError } from "zod";
import { describeEnvProblems, parseEnv } from "../src/lib/env";

// Unit tests only: parseEnv() is pure, so the real environment is never touched here.
const problems = (raw: Record<string, string>) => {
  try {
    parseEnv(raw);
  } catch (error) {
    assert.ok(error instanceof ZodError, "expected a ZodError");
    return describeEnvProblems(error);
  }
  assert.fail("expected the environment to be rejected");
};

test("an empty environment starts with the documented defaults", () => {
  assert.deepEqual(parseEnv({}), {
    API_PORT: 4000,
    FRONTEND_URL: "http://localhost:3000",
    DATA_PROVIDER: "mock",
    SMTP_PORT: 587,
    SMTP_SECURE: false,
    SMTP_REQUIRE_TLS: true,
    AUTH_MAIL_EMAIL_LIMIT: 20,
    AUTH_MAIL_GLOBAL_LIMIT: 300,
  });
});

test("the values the app reads come back as real numbers and booleans", () => {
  const env = parseEnv({ API_PORT: "4100", SMTP_PORT: " 1025 ", SMTP_SECURE: "true", SMTP_REQUIRE_TLS: "false" });
  assert.equal(env.API_PORT, 4100);
  assert.equal(env.SMTP_PORT, 1025);
  assert.equal(env.SMTP_SECURE, true);
  assert.equal(env.SMTP_REQUIRE_TLS, false);
});

test("a variable set to an empty string is treated as not set, like a compose default", () => {
  const env = parseEnv({ API_PORT: "", SMTP_HOST: "", DATA_PROVIDER: "", DEMO_NOW: "" });
  assert.equal(env.API_PORT, 4000);
  assert.equal(env.SMTP_HOST, undefined);
  assert.equal(env.DATA_PROVIDER, "mock");
  assert.equal(env.DEMO_NOW, undefined);
});

test('DATA_PROVIDER="graph" without Azure variables names every one that is missing', () => {
  assert.deepEqual(problems({ DATA_PROVIDER: "graph" }), [
    'AZURE_TENANT_ID: is required when DATA_PROVIDER is "graph"',
    'AZURE_CLIENT_ID: is required when DATA_PROVIDER is "graph"',
    'AZURE_CLIENT_SECRET: is required when DATA_PROVIDER is "graph"',
    'SP_SITE_ID: is required when DATA_PROVIDER is "graph"',
  ]);
});

test('DATA_PROVIDER="graph" with all Azure variables parses', () => {
  const env = parseEnv({
    DATA_PROVIDER: "graph",
    AZURE_TENANT_ID: "tenant",
    AZURE_CLIENT_ID: "client",
    AZURE_CLIENT_SECRET: "secret",
    SP_SITE_ID: "site",
  });
  assert.equal(env.DATA_PROVIDER, "graph");
  assert.equal(env.SP_SITE_ID, "site");
});

test('DATA_PROVIDER="postgres" requires DATABASE_URL', () => {
  assert.deepEqual(problems({ DATA_PROVIDER: "postgres" }), ['DATABASE_URL: is required when DATA_PROVIDER is "postgres"']);
  assert.equal(parseEnv({ DATA_PROVIDER: "postgres", DATABASE_URL: "postgres://u:p@db:5432/x" }).DATA_PROVIDER, "postgres");
});

test("Azure variables are optional while the provider is mock", () => {
  assert.equal(parseEnv({ AZURE_CLIENT_ID: "leftover" }).DATA_PROVIDER, "mock");
});

test("mistyped values are reported with the variable name", () => {
  assert.deepEqual(problems({ API_PORT: "abc" }), ["API_PORT: must be a whole number between 1 and 65535"]);
  assert.deepEqual(problems({ DATA_PROVIDER: "sqlite" }), ['DATA_PROVIDER: must be "mock", "postgres" or "graph"']);
  assert.deepEqual(problems({ SMTP_SECURE: "yes" }), ['SMTP_SECURE: must be "true" or "false"']);
  assert.deepEqual(problems({ DEMO_NOW: "tomorrow" }), ["DEMO_NOW: must be an ISO date-time, e.g. 2027-05-12T10:40:00+02:00"]);
  assert.deepEqual(problems({ DEMO_NOW: "2027" }), ["DEMO_NOW: must be an ISO date-time, e.g. 2027-05-12T10:40:00+02:00"]);
  assert.deepEqual(problems({ ADMIN_EMAILS: "petra" }), ["ADMIN_EMAILS: must be comma-separated e-mail addresses"]);
  assert.deepEqual(problems({ MAP_TILE_URL: "not-a-url" }), ["MAP_TILE_URL: must be an http(s) URL"]);
  assert.deepEqual(problems({ MAP_TILE_URL: "https://tiles.test/{z}.png" }), [
    "MAP_TILE_URL: must contain the {z}, {x} and {y} placeholders",
  ]);
  assert.deepEqual(problems({ TEAMS_WORKFLOW_URL: "not-a-url" }), ["TEAMS_WORKFLOW_URL: must be an http(s) URL without credentials"]);
  assert.deepEqual(problems({ AI_BASE_URL: "ftp://ai.example" }), ["AI_BASE_URL: must be an http(s) URL without credentials"]);
  assert.deepEqual(problems({ AI_EMBEDDING_DIM: "abc" }), ["AI_EMBEDDING_DIM: must be a whole number between 1 and 65536"]);
  assert.deepEqual(problems({ AI_MARKER_THRESHOLD: "1.5" }), ["AI_MARKER_THRESHOLD: must be a number between 0 and 1"]);
  assert.deepEqual(problems({ AUTH_MAIL_EMAIL_LIMIT: "0" }), ["AUTH_MAIL_EMAIL_LIMIT: must be a whole number between 1 and 1000000"]);
});

test("FRONTEND_URL accepts one origin or a comma-separated list, and rejects credentials and other schemes", () => {
  assert.equal(parseEnv({ FRONTEND_URL: "https://events.example" }).FRONTEND_URL, "https://events.example");
  assert.equal(
    parseEnv({ FRONTEND_URL: "https://events.example,http://localhost:3000" }).FRONTEND_URL,
    "https://events.example,http://localhost:3000",
  );
  const message = "FRONTEND_URL: must be one or more comma-separated http(s) URLs without credentials";
  assert.deepEqual(problems({ FRONTEND_URL: "https://user:pass@events.example" }), [message]);
  assert.deepEqual(problems({ FRONTEND_URL: "https://events.example,ftp://files.example" }), [message]);
  assert.deepEqual(problems({ FRONTEND_URL: "events.example" }), [message]);
});

test('GEOCODER_URL may be "off" for offline demos', () => {
  assert.equal(parseEnv({ GEOCODER_URL: "off" }).GEOCODER_URL, "off");
  assert.equal(parseEnv({ GEOCODER_URL: "http://127.0.0.1:8080/search" }).GEOCODER_URL, "http://127.0.0.1:8080/search");
  assert.deepEqual(problems({ GEOCODER_URL: "nominatim" }), ["GEOCODER_URL: must be an http(s) URL or \"off\""]);
});

test("runtime helpers also treat empty-string env variables as unset defaults", async () => {
  const { authMailLimits, signInBaseUrl } = await import("../src/lib/auth-config");
  const snapshot = {
    AUTH_MAIL_EMAIL_LIMIT: process.env.AUTH_MAIL_EMAIL_LIMIT,
    AUTH_MAIL_GLOBAL_LIMIT: process.env.AUTH_MAIL_GLOBAL_LIMIT,
    FRONTEND_URL: process.env.FRONTEND_URL,
    NODE_ENV: process.env.NODE_ENV,
  };
  try {
    process.env.AUTH_MAIL_EMAIL_LIMIT = "";
    process.env.AUTH_MAIL_GLOBAL_LIMIT = "   ";
    process.env.FRONTEND_URL = "";
    process.env.NODE_ENV = "development";

    assert.deepEqual(authMailLimits(), { perEmail: 20, total: 300, windowMs: 15 * 60_000 });
    assert.equal(signInBaseUrl().origin, "http://localhost:3000");

    // Explicitly invalid "0" still fails closed at request time.
    process.env.AUTH_MAIL_EMAIL_LIMIT = "0";
    assert.throws(() => authMailLimits());
  } finally {
    for (const [k, v] of Object.entries(snapshot)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});
