// Bundle the plugin into main.js. Node's own modules stay external: Obsidian's
// desktop app provides them.
import { builtinModules } from "node:module";
import { build } from "esbuild";

const production = !process.argv.includes("--dev");
await build({
  entryPoints: ["src/main.ts"],
  bundle: true,
  format: "cjs",
  platform: "browser",
  target: "es2020",
  outfile: "main.js",
  external: ["obsidian", "electron", ...builtinModules, ...builtinModules.map((name) => `node:${name}`)],
  minify: production,
  sourcemap: production ? false : "inline",
  logLevel: "info",
});
