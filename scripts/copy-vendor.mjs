// Copies the barcode scanner's WebAssembly into /public so it is served
// same-origin (the CSP blocks third-party CDNs). Runs on install and before build.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
// Resolve via barcode-detector's own dependency (pnpm keeps it out of the top level).
const bdEntry = require.resolve("barcode-detector/ponyfill");
const fromBd = createRequire(bdEntry);
const readerEntry = fromBd.resolve("zxing-wasm/reader");
let dir = dirname(readerEntry);
while (!dir.endsWith("zxing-wasm")) dir = dirname(dir);
const src = join(dir, "dist/reader/zxing_reader.wasm");
mkdirSync("public/vendor", { recursive: true });
copyFileSync(src, "public/vendor/zxing_reader.wasm");
console.log("copied zxing_reader.wasm → public/vendor/");
