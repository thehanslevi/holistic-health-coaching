// Test-only module resolution so `npm test` can load the app's real lib modules.
//
// The app imports with the "@/..." alias and without file extensions (Next's
// bundler resolves both). Node's native TypeScript stripping does neither, so
// without this hook only dependency-free modules were testable. Registered via
// `node --import ./scripts/test-alias.mjs`.

import { register } from "node:module";

register(
  "data:text/javascript," +
    encodeURIComponent(`
import { existsSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve as resolvePath, dirname } from "node:path";

const SRC = ${JSON.stringify(new URL("../src/", import.meta.url).href)};
const isFile = (p) => existsSync(p) && statSync(p).isFile();

function withExtension(fsPath) {
  if (isFile(fsPath)) return fsPath;
  for (const ext of [".ts", ".tsx", "/index.ts"]) if (isFile(fsPath + ext)) return fsPath + ext;
  return null;
}

export async function resolve(specifier, context, next) {
  let target = null;
  if (specifier.startsWith("@/")) {
    target = withExtension(fileURLToPath(new URL(specifier.slice(2), SRC)));
  } else if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) {
    const base = dirname(fileURLToPath(context.parentURL));
    target = withExtension(resolvePath(base, specifier));
  }
  if (target) return next(pathToFileURL(target).href, context);
  return next(specifier, context);
}
`),
);
