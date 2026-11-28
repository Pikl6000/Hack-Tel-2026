import { z } from "zod";

/**
 * The backend environment, validated once at startup.
 *
 * A missing or mistyped value must stop the process with a list of what is wrong, instead of
 * failing later (or not at all) somewhere deep inside a request. `src/index.ts` calls `parseEnv()`
 * before it creates the app, so nothing else has run yet when the check fails.
 *
 * Only shape and consistency are checked here — whether a service is *usable* stays where it is
 * used: `lib/mail.ts` still answers 503 when SMTP is not configured, and `lib/auth-config.ts`
 * still validates the production sign-in URL per request. Making those hard startup requirements
 * would keep the API (and the demo) from booting without mail.
 *
 * Keep this file in sync with `.env.example`.
 */

const blankToUndefined = (value: unknown) => (typeof value === "string" && value.trim() === "" ? undefined : value);

/** An empty value means "not set", so container defaults like `SMTP_HOST: ${SMTP_HOST:-}` work. */
const text = () => z.preprocess(blankToUndefined, z.string().trim().min(1, { error: "must not be empty" }).optional());

const integer = (min: number, max: number, fallback: number) => {
  const range = `must be a whole number between ${min} and ${max}`;
  return z.preprocess(
    blankToUndefined,
    z.coerce
      .number({ error: range })
      .int({ error: range })
      .min(min, { error: range })
      .max(max, { error: range })
      .default(fallback),
  );
};

const flag = (fallback: boolean) =>
  z.preprocess(
    blankToUndefined,
    z
      .enum(["true", "false"], { error: 'must be "true" or "false"' })
      .default(fallback ? "true" : "false")
      .transform((value) => value === "true"),
  );

const httpUrl = (hint: string) =>
  z
    .string({ error: hint })
    .refine((value) => {
      try {
        const url = new URL(value);
        return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
      } catch {
        return false;
      }
    }, { error: hint });

const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

const optionalInteger = (min: number, max: number) => {
  const range = `must be a whole number between ${min} and ${max}`;
  return z.preprocess(
    blankToUndefined,
    z.coerce.number({ error: range }).int({ error: range }).min(min, { error: range }).max(max, { error: range }).optional(),
  );
};

const optionalNonNegative = () =>
  z.preprocess(
    blankToUndefined,
    z.coerce
      .number({ error: "must be a non-negative number" })
      .min(0, { error: "must be a non-negative number" })
      .optional(),
  );

const GRAPH_VARS = ["AZURE_TENANT_ID", "AZURE_CLIENT_ID", "AZURE_CLIENT_SECRET", "SP_SITE_ID"] as const;

const schema = z
  .object({
    // API_PORT (not PORT) so it never collides with the frontend's PORT in a shared shell.
    // On a hosting platform that injects PORT, set API_PORT=$PORT.
    API_PORT: integer(1, 65535, 4000),
    // Public frontend URL(s). Several comma-separated origins are allowed because CORS splits on ",".
    FRONTEND_URL: z
      .preprocess(
        blankToUndefined,
        z
          .string()
          .default("http://localhost:3000")
          .refine(
            (value) => value.split(",").every((origin) => httpUrl("must be an http(s) URL without a username or password").safeParse(origin.trim()).success),
            { error: "must be one or more comma-separated http(s) URLs without credentials" },
          ),
      ),
    DATA_PROVIDER: z.preprocess(blankToUndefined, z.enum(["mock", "postgres", "graph"], { error: 'must be "mock", "postgres" or "graph"' }).default("mock")),
    DATA_DIR: text(),
    SEED_FILES_DIR: text(),
    DEMO_NOW: z.preprocess(
      blankToUndefined,
      z
        .string()
        .refine(
          (value) => ISO_DATE_TIME.test(value.trim()) && Number.isFinite(Date.parse(value.trim())),
          { error: "must be an ISO date-time, e.g. 2027-05-12T10:40:00+02:00" },
        )
        .optional(),
    ),
    // Same shape bootstrapAdmins() accepts, so a typo fails at startup instead of silently adding nobody.
    ADMIN_EMAILS: z.preprocess(
      blankToUndefined,
      z
        .string()
        .refine(
          (value) => value.split(",").every((email) => /^[^@\s]+@[^@\s]+$/.test(email.trim().toLowerCase())),
          { error: "must be comma-separated e-mail addresses" },
        )
        .optional(),
    ),

    SMTP_HOST: text(),
    SMTP_PORT: integer(1, 65535, 587),
    SMTP_FROM: text(),
    SMTP_SECURE: flag(false),
    SMTP_REQUIRE_TLS: flag(true),
    SMTP_USER: text(),
    SMTP_PASSWORD: text(),

    AUTH_MAIL_EMAIL_LIMIT: integer(1, 1_000_000, 20),
    AUTH_MAIL_GLOBAL_LIMIT: integer(1, 1_000_000, 300),

    // "off" disables venue lookups for offline demos.
    GEOCODER_URL: z.preprocess(
      blankToUndefined,
      z
        .string()
        .refine(
          (value) => value.trim() === "off" || httpUrl("must be an http(s) URL or off").safeParse(value.trim()).success,
          { error: 'must be an http(s) URL or "off"' },
        )
        .optional(),
    ),
    OSM_USER_AGENT: text(),
    MAP_TILE_URL: z.preprocess(
      blankToUndefined,
      z
        .string()
        .superRefine((value, ctx) => {
          if (!httpUrl("must be an http(s) URL").safeParse(value).success) {
            ctx.addIssue({ code: "custom", message: "must be an http(s) URL" });
            return;
          }
          if (!["{z}", "{x}", "{y}"].every((placeholder) => value.includes(placeholder))) {
            ctx.addIssue({ code: "custom", message: "must contain the {z}, {x} and {y} placeholders" });
          }
        })
        .optional(),
    ),

    // Microsoft 365 (phase 2, GraphStore) — all of them are needed together.
    AZURE_TENANT_ID: text(),
    AZURE_CLIENT_ID: text(),
    AZURE_CLIENT_SECRET: text(),
    SP_SITE_ID: text(),
    TEAMS_WORKFLOW_URL: z.preprocess(blankToUndefined, httpUrl("must be an http(s) URL without credentials").optional()),

    // AI assistant (#23, #93) — optional; without them the assistant disables slide search / chat gracefully.
    AI_BASE_URL: z.preprocess(blankToUndefined, httpUrl("must be an http(s) URL without credentials").optional()),
    AI_API_KEY: text(),
    AI_CHAT_MODEL: text(),
    AI_EMBEDDING_MODEL: text(),
    AI_EMBEDDING_DIM: optionalInteger(1, 65536),
    AI_PRICE_INPUT_PER_1M: optionalNonNegative(),
    AI_PRICE_OUTPUT_PER_1M: optionalNonNegative(),
    AI_DEBUG: text(),
    DATABASE_URL: text(),
    SLIDES_DIR: text(),
    // NO PHOTO sticker check (#89) — optional; without a key photos stay in the review queue.
    AI_VISION_MODEL: text(),
    AI_MARKER_THRESHOLD: z.preprocess(
      blankToUndefined,
      z.coerce.number({ error: "must be a number between 0 and 1" }).min(0, { error: "must be a number between 0 and 1" }).max(1, { error: "must be a number between 0 and 1" }).optional(),
    ),
    GOOGLE_API_KEY: text(),
    GOOGLE_DRIVE_API_URL: z.preprocess(blankToUndefined, httpUrl("must be an http(s) URL without credentials").optional()),
    PHOTO_IMPORT_DIR: text(),
  })
  // Fields are only reported when the base object parses, so a broken API_PORT hides the Azure list
  // for one run. That is fine: the process still refuses to start, and the next run shows the rest.
  .superRefine((env, ctx) => {
    if (env.DATA_PROVIDER === "postgres" && !env.DATABASE_URL) {
      ctx.addIssue({ code: "custom", path: ["DATABASE_URL"], message: 'is required when DATA_PROVIDER is "postgres"' });
    }
    if (env.DATA_PROVIDER !== "graph") return;
    for (const name of GRAPH_VARS) {
      if (env[name]) continue;
      ctx.addIssue({ code: "custom", path: [name], message: 'is required when DATA_PROVIDER is "graph"' });
    }
  });

export type Env = z.infer<typeof schema>;

/** Validates a raw environment (pure, so tests never touch the real one). Throws a `ZodError`. */
export function parseEnv(raw: NodeJS.ProcessEnv = process.env): Env {
  return schema.parse(raw);
}

/** One `NAME: problem` line per issue, ready to print. */
export function describeEnvProblems(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const name = issue.path.join(".");
    return name ? `${name}: ${issue.message}` : issue.message;
  });
}
