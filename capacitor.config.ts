import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.zikr.nightfall",
  appName: "نايتفول",
  webDir: "dist",
  // The shipped build is fully self-contained: dist/ carries the engine, the models
  // and the textures, so the WebView loads from the app bundle and never from a URL.
  server: {
    androidScheme: "https",
    iosScheme: "capacitor"
  },
  android: {
    backgroundColor: "#080a0d",
    allowMixedContent: false,
    webContentsDebuggingEnabled: false
  },
  ios: {
    backgroundColor: "#080a0d",
    contentInset: "never",
    scrollEnabled: false
  }
};

export default config;
