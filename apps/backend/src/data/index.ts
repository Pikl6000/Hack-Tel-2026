import path from "node:path";
import type { DataAdapter } from "./adapter";
import { MockStore } from "./mock-store";

/**
 * Picks the storage implementation from DATA_PROVIDER.
 *   mock  (default) → MockStore, JSON file in .data/
 *   graph           → GraphStore, SharePoint via Microsoft Graph (not implemented yet)
 */
function createAdapter(): DataAdapter {
  const provider = process.env.DATA_PROVIDER ?? "mock";
  switch (provider) {
    case "mock":
      return new MockStore(process.env.DATA_DIR ?? path.join(process.cwd(), ".data"));
    case "graph":
      throw new Error("GraphStore is not implemented yet — see src/data/graph-store.ts");
    default:
      throw new Error(`Unknown DATA_PROVIDER: ${provider}`);
  }
}

export const data: DataAdapter = createAdapter();
export type { DataAdapter } from "./adapter";
