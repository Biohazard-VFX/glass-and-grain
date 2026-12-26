import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://glassandgrain.dev",
  trailingSlash: "always",
  devToolbar: { enabled: false },
  vite: { resolve: { alias: { "~": new URL(".", import.meta.url).pathname.replace(/\/$/, "") } } },
});
