import { readRegister, readNotUsed, registerProblems } from "./scripts/licence-register.mjs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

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
  plugins: [creditsPlugin()]
});
