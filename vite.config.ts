import { readRegister, readNotUsed, registerProblems } from "./scripts/licence-register.mjs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import { buildStamp } from "./scripts/build-stamp.mjs";

const VIRTUAL_ID = "virtual:credits";
const RESOLVED_ID = "\0" + VIRTUAL_ID;

/**
 * The credits panel is generated from public/models/licences/*.csv at build time, so the
 * interface cannot drift from the licence register. A model with no row fails the build
 * here as well as in verify:content, which means it fails before anything is packaged.
 */
function creditsPlugin(): Plugin {
  const modelsDir = resolve(process.cwd(), "public/models");
  return {
    name: "nightfall-credits",
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_ID : null;
    },
    load(id) {
      if (id !== RESOLVED_ID) return null;
      const { problems } = registerProblems(modelsDir);
      if (problems.length > 0) this.error(`Credits: ${problems.join(" ")}`);
      const payload = { credits: readRegister(modelsDir), notUsed: readNotUsed(modelsDir) };
      return `export default ${JSON.stringify(payload)};`;
    },
    configureServer(server) {
      const dir = resolve(modelsDir, "licences");
      server.watcher.add(dir);
      server.watcher.on("change", (file) => {
        if (!file.startsWith(dir)) return;
        const mod = server.moduleGraph.getModuleById(RESOLVED_ID);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: "full-reload" });
      });
    }
  };
}

export default defineConfig({
  define: {
    // The build stamp again, this time compiled in, so every model URL carries it and a WebView
    // cannot serve an asset from a previous build under the same filename. See src/game/assetUrl.ts.
    __NF_BUILD_STAMP__: JSON.stringify(buildStamp(process.cwd()))
  },
  plugins: [
    creditsPlugin(),
    {
      // The stamp is computed when the page is SERVED, not when the server started: a server that
      // has been up for an hour must still tell a harness what the tree looked like at the moment
      // this page loaded, or the stamp reports the wrong kind of staleness.
      name: "nightfall-build-stamp",
      transformIndexHtml(html) {
        const stamp = buildStamp(process.cwd());
        return html.replace(
          "</head>",
          `  <meta name="build-stamp" content="${stamp}" />\n</head>`
        );
      }
    }
  ]
});
