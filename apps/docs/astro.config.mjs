import starlight from "@astrojs/starlight";
import { defineConfig, passthroughImageService } from "astro/config";

export default defineConfig({
  // The pages have no images to resize, so no image library is needed.
  image: { service: passthroughImageService() },
  integrations: [starlight({ title: "web-kits" })],
});
