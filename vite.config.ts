import { defineConfig } from "vite";

export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        // Keep PlayCanvas in a stable vendor chunk instead of mixing the engine into
        // Game.ts. The game is already dynamically imported after the HTML intro renders;
        // the separate engine chunk can now be cached and measured independently.
        manualChunks(id) {
          if (id.includes("/node_modules/playcanvas/")) return "playcanvas";
        }
      }
    }
  }
});
