import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Downloads a file from a URL an organizer typed (e.g. Session.slidesUrl) without
 * letting it reach the server's own network (SSRF, PR #87 review):
 * - only http(s), only public addresses: loopback, private, link-local (cloud
 *   metadata), CGNAT, unique-local, multicast and unspecified addresses are refused,
 *   also when a hostname resolves to them;
 * - redirects are followed by hand (max 3) and every hop is checked again;
 * - the body is read as a stream and stops at `maxBytes`, also without Content-Length.
 * Returns null for anything refused or failed. Remaining gap: DNS rebinding between
 * the check and the connection; acceptable for slide links, not for arbitrary use.
 */

const MAX_REDIRECTS = 3;

function ipv4Blocked(ip: string) {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 || // this network, private, loopback, multicast + reserved
    (a === 100 && b >= 64 && b <= 127) || // CGNAT
    (a === 169 && b === 254) || // link-local, cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) || // IETF protocol assignments
    (a === 198 && (b === 18 || b === 19)) // benchmarking
  );
}

export function isBlockedAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) return ipv4Blocked(ip);
  if (v !== 6) return true;
  const x = ip.toLowerCase();
  const mapped = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return ipv4Blocked(mapped[1]);
  return (
    x === "::" || x === "::1" ||
    x.startsWith("fc") || x.startsWith("fd") || // unique local
    /^fe[89ab]/.test(x) || // link-local
    x.startsWith("ff") // multicast
  );
}

async function hostAllowed(url: URL) {
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost")) return false;
  if (isIP(host)) return !isBlockedAddress(host);
  try {
    const addrs = await lookup(host, { all: true, verbatim: true });
    return addrs.length > 0 && addrs.every((a) => !isBlockedAddress(a.address));
  } catch {
    return false;
  }
}

export async function safeDownload(rawUrl: string, opts: { maxBytes: number; timeoutMs?: number }): Promise<Uint8Array | null> {
  const signal = AbortSignal.timeout(opts.timeoutMs ?? 15_000);
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!(await hostAllowed(url))) return null;
    const res = await fetch(url, { signal, redirect: "manual" });
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      await res.body?.cancel();
      if (!next) return null;
      url = new URL(next, url);
      continue;
    }
    if (!res.ok || !res.body) return null;
    if (Number(res.headers.get("content-length") ?? 0) > opts.maxBytes) {
      await res.body.cancel();
      return null;
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > opts.maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const out = new Uint8Array(size);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.byteLength;
    }
    return out;
  }
  return null;
}
