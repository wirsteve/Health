import { afterAll, beforeAll, describe, expect, it } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import zlib from "node:zlib";
import { BlockedAddressError, createPinnedFetch } from "@/integrations/pinned-fetch";
import { importRecipeFromUrl, isBlockedAddress, RecipeImportError } from "@/integrations/recipe-import";

let server: http.Server;
let port = 0;
const hits: string[] = [];

beforeAll(async () => {
  server = http.createServer((req, res) => {
    hits.push(req.url ?? "");
    if (req.url === "/gz") {
      res.writeHead(200, { "content-type": "text/plain", "content-encoding": "gzip" });
      return res.end(zlib.gzipSync("compressed hello"));
    }
    if (req.url === "/redirect") {
      res.writeHead(302, { location: "/elsewhere" });
      return res.end();
    }
    res.writeHead(200, { "content-type": "text/plain", "x-echo": req.headers["user-agent"] ?? "" });
    res.end("hello");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const loopback = async () => [{ address: "127.0.0.1", family: 4 }];
const allowAll = () => true;

describe("createPinnedFetch", () => {
  it("connects to the address its own lookup approved and returns a normal Response", async () => {
    const f = createPinnedFetch(loopback, allowAll);
    const res = await f(`http://test.invalid:${port}/`, { headers: { "User-Agent": "unit" } });
    expect(res.status).toBe(200);
    expect(res.headers.get("x-echo")).toBe("unit");
    expect(await res.text()).toBe("hello");
  });

  it("decompresses gzip bodies", async () => {
    const res = await createPinnedFetch(loopback, allowAll)(`http://test.invalid:${port}/gz`);
    expect(await res.text()).toBe("compressed hello");
    expect(res.headers.get("content-encoding")).toBeNull();
  });

  it("does not follow redirects", async () => {
    const res = await createPinnedFetch(loopback, allowAll)(`http://test.invalid:${port}/redirect`);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/elsewhere");
  });

  it("refuses to connect when the answer is a private address", async () => {
    const before = hits.length;
    const f = createPinnedFetch(loopback, (a) => !isBlockedAddress(a));
    await expect(f(`http://test.invalid:${port}/`)).rejects.toBeInstanceOf(BlockedAddressError);
    expect(hits.length).toBe(before);
  });

  it("refuses when any answer is private, even if another is public", async () => {
    const mixed = async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "127.0.0.1", family: 4 },
    ];
    await expect(createPinnedFetch(mixed, (a) => !isBlockedAddress(a))(`http://test.invalid:${port}/`)).rejects.toBeInstanceOf(BlockedAddressError);
  });
});

describe("recipe import against DNS rebinding", () => {
  it("blocks a host that is public for the check and private at connect time", async () => {
    let calls = 0;
    const rebinding = async () => (calls++ === 0 ? [{ address: "93.184.216.34", family: 4 }] : [{ address: "127.0.0.1", family: 4 }]);
    const before = hits.length;
    const err = await importRecipeFromUrl(`http://rebind.invalid/`, { resolveHost: rebinding }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RecipeImportError);
    expect((err as RecipeImportError).code).toBe("blocked_url");
    expect(calls).toBe(2);
    expect(hits.length).toBe(before);
  });
});
