/**
 * test-support/alias-loader.mjs
 *
 * Minimal Node ESM loader hook that resolves the "@/*" import alias (the
 * same alias configured in tsconfig.json's `paths`, used by Next.js's own
 * bundler at build time) to the storefront project root, for plain
 * `node --test` runs that don't go through webpack/Turbopack.
 *
 * Registered via --import=./test-support/register-alias-loader.mjs (see
 * that file) when running route integration tests directly with Node.
 * This is purely a test-running convenience — it has no effect on the
 * actual Next.js app, which resolves "@/*" via tsconfig.json itself.
 */

import { pathToFileURL } from "node:url";
import path from "node:path";
import { existsSync } from "node:fs";

const projectRoot = path.resolve(import.meta.dirname, "..");

/**
 * Next.js's bundler (and tsconfig's moduleResolution: "bundler") resolves
 * extensionless relative/aliased specifiers like "./catalog" or
 * "@/lib/store/catalog" against .ts/.tsx automatically. Plain `node --test`
 * (no bundler) does not — it needs an explicit extension. This helper
 * appends one if the specifier as given doesn't resolve to a file as-is.
 */
function resolveExtension(absPathNoExt) {
  for (const ext of [".ts", ".tsx", ".js", ".mjs"]) {
    if (existsSync(absPathNoExt + ext)) {
      return absPathNoExt + ext;
    }
  }
  return absPathNoExt; // let nextResolve produce the real error if truly missing
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const target = path.join(projectRoot, specifier.slice(2));
    const withExt = path.extname(target) ? target : resolveExtension(target);
    return nextResolve(pathToFileURL(withExt).href, context);
  }
  // Next.js's bundler resolves the bare "next/server" subpath export fine;
  // plain `node --test` (no bundler) needs the explicit ".js" extension.
  // This rewrite is test-tooling-only — it does not affect the actual
  // Next.js app, which never goes through this loader.
  if (specifier === "next/server") {
    return nextResolve("next/server.js", context);
  }
  return nextResolve(specifier, context);
}
