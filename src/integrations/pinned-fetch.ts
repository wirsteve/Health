/**
 * A minimal fetch for untrusted URLs that checks the address it actually connects to.
 *
 * The platform fetch resolves DNS on its own when it connects, so checking a hostname
 * first and fetching second leaves a gap: a hostile DNS server can answer with a public
 * address for the check and a private one for the connection (DNS rebinding). Here the
 * connection's own `lookup` resolves the name, refuses the connection if any answer is
 * not allowed, and hands the socket only the answers it checked.
 *
 * No proxy support, no cookies, no automatic redirects (callers handle each hop), and
 * gzip/deflate/br bodies are decompressed. Node only.
 */
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import { Readable } from "node:stream";
import zlib from "node:zlib";
import type { FetchLike } from "./types";

export type Resolve = (hostname: string) => Promise<Array<{ address: string; family: number }>>;

export class BlockedAddressError extends Error {
  constructor(hostname: string) {
    super(`${hostname} resolves to an address that isn't allowed`);
    this.name = "BlockedAddressError";
  }
}

export function pinnedLookup(resolve: Resolve, isAllowed: (address: string) => boolean): LookupFunction {
  return (hostname, options, callback) => {
    resolve(hostname).then(
      (answers) => {
        const wanted = options.family === 4 || options.family === 6 ? answers.filter((a) => a.family === options.family) : answers;
        if (wanted.length === 0) {
          const err = Object.assign(new Error(`No address for ${hostname}`), { code: "ENOTFOUND" });
          return callback(err as NodeJS.ErrnoException, "", 0);
        }
        // Every answer must pass, not just the one used, so a mixed answer can't slip through.
        if (answers.some((a) => !isAllowed(a.address))) return callback(new BlockedAddressError(hostname) as NodeJS.ErrnoException, "", 0);
        if (options.all) return (callback as unknown as (e: null, a: Array<{ address: string; family: number }>) => void)(null, wanted);
        callback(null, wanted[0]!.address, wanted[0]!.family);
      },
      (e: unknown) => callback(e as NodeJS.ErrnoException, "", 0),
    );
  };
}

const NULL_BODY = new Set([101, 204, 205, 304]);

export function createPinnedFetch(resolve: Resolve, isAllowed: (address: string) => boolean): FetchLike {
  const lookup = pinnedLookup(resolve, isAllowed);
  return (input, init = {}) =>
    new Promise<Response>((resolvePromise, reject) => {
      const url = new URL(input);
      const mod = url.protocol === "https:" ? https : url.protocol === "http:" ? http : null;
      if (!mod) return reject(new TypeError(`Unsupported protocol ${url.protocol}`));
      const headers: Record<string, string> = { "Accept-Encoding": "gzip, deflate, br" };
      new Headers(init.headers).forEach((v, k) => (headers[k] = v));
      const req = mod.request(url, { method: init.method ?? "GET", headers, lookup, signal: init.signal ?? undefined, agent: false }, (res) => {
        const out = new Headers();
        for (const [k, v] of Object.entries(res.headers)) {
          if (v === undefined) continue;
          for (const one of Array.isArray(v) ? v : [v]) out.append(k, one);
        }
        const status = res.statusCode ?? 502;
        if (NULL_BODY.has(status) || init.method === "HEAD") {
          res.resume();
          return resolvePromise(new Response(null, { status, headers: out }));
        }
        const enc = (res.headers["content-encoding"] ?? "").toLowerCase();
        let stream: Readable = res;
        if (enc === "gzip" || enc === "x-gzip") stream = res.pipe(zlib.createGunzip());
        else if (enc === "deflate") stream = res.pipe(zlib.createInflate());
        else if (enc === "br") stream = res.pipe(zlib.createBrotliDecompress());
        if (stream !== res) {
          res.on("error", (e) => stream.destroy(e));
          out.delete("content-length");
          out.delete("content-encoding");
        }
        resolvePromise(new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, { status, headers: out }));
      });
      req.on("error", reject);
      req.end();
    });
}
