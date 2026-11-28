import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import { isBlockedAddress, safeDownload } from "../src/lib/safe-fetch";

describe("safe download of organizer links (SSRF)", () => {
  it("refuses internal addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.5", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) {
      assert.equal(isBlockedAddress(ip), true, ip);
    }
    for (const ip of ["8.8.8.8", "151.101.1.69", "2606:4700::1111"]) assert.equal(isBlockedAddress(ip), false, ip);
  });

  it("never fetches localhost, private hosts or non-http links", async () => {
    const server = http.createServer((_q, r) => r.end("%PDF secret"));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as AddressInfo).port;
    try {
      assert.equal(await safeDownload(`http://127.0.0.1:${port}/x.pdf`, { maxBytes: 1000 }), null);
      assert.equal(await safeDownload(`http://localhost:${port}/x.pdf`, { maxBytes: 1000 }), null);
      assert.equal(await safeDownload("http://169.254.169.254/latest/meta-data/x.pdf", { maxBytes: 1000 }), null);
      assert.equal(await safeDownload("file:///etc/passwd.pdf", { maxBytes: 1000 }), null);
      assert.equal(await safeDownload("not a url", { maxBytes: 1000 }), null);
    } finally {
      server.close();
    }
  });
});
