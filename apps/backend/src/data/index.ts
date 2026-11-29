import path from "node:path";
import type { DataAdapter } from "./adapter";
import { MockStore } from "./mock-store";
import { getPgPool } from "./pg-pool";
import { PostgresStore } from "./postgres-store";

/**
 * Picks the storage implementation from DATA_PROVIDER.
 *   mock  (default) → MockStore, JSON file in .data/
 *   postgres        → PostgresStore, PostgreSQL via pg (DATABASE_URL)
 *   graph           → GraphStore, SharePoint via Microsoft Graph (not implemented yet)
 */
function createAdapter(): DataAdapter {
  const provider = process.env.DATA_PROVIDER?.trim() || "mock";
  const dataDir = process.env.DATA_DIR?.trim() || path.join(process.cwd(), ".data");
  switch (provider) {
    case "mock":
      return new MockStore(dataDir);
    case "postgres":
      return new PostgresStore(getPgPool(), dataDir);
    case "graph":
      throw new Error("GraphStore is not implemented yet — see src/data/graph-store.ts");
    default:
      throw new Error(`Unknown DATA_PROVIDER: ${provider}`);
  }
}

export const data: DataAdapter = createAdapter();
export type { DataAdapter } from "./adapter";

/**
 * The first platform admin is created by hand: ADMIN_EMAILS=a@x.com,b@y.com.
 * Missing addresses are added at startup; admins can then add more in /admin.
 */
export async function bootstrapAdmins(list = process.env.ADMIN_EMAILS ?? "") {
  const emails = list
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter((e) => /^[^@\s]+@[^@\s]+$/.test(e));
  for (const email of emails) {
    if (await data.getAdminByEmail(email)) continue;
    await data.createAdmin({ email, name: email.split("@")[0] });
    console.log(`[admin] created platform admin ${email} from ADMIN_EMAILS`);
  }
}

export const adminsReady = bootstrapAdmins().catch((e) => console.error("[admin] bootstrap failed", e));
