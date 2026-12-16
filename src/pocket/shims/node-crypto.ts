/**
 * Browser stand-in for `node:crypto`'s createHash("sha256"), aliased in the
 * pocket page build so any bundled module that asks for it gets the same output
 * as Node. The hashing itself lives in src/integrations/sha256.ts.
 */
import { sha256Hex } from "@/integrations/sha256";

export { sha256Hex };

export function createHash(alg: string) {
  if (alg !== "sha256") throw new Error(`Only sha256 is available in the browser (asked for ${alg}).`);
  let text = "";
  const api = {
    update(s: string) { text += s; return api; },
    digest(enc: string) {
      if (enc !== "hex") throw new Error("Only hex digests are available in the browser.");
      return sha256Hex(text);
    },
  };
  return api;
}
