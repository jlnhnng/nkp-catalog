import { defineConfig } from "astro/config";
import catalog from "./catalog.config";

export default defineConfig({
  site: catalog.siteUrl,
  base: "/",
  trailingSlash: "ignore",
  // Compression drops the space between text and an inline tag that starts on the next source line.
  compressHTML: false,
  build: {
    format: "directory",
  },
});
