import starlight from "@astrojs/starlight";
import { defineConfig, passthroughImageService } from "astro/config";

export default defineConfig({
  // The pages have no images to resize, so no image library is needed.
  image: { service: passthroughImageService() },
  integrations: [
    starlight({
      title: "web-kits",
      // The pages are outside this folder. Without the path to them the sidebar
      // shows each step of the way there as a group of its own.
      sidebar: [{ autogenerate: { directory: "../../docs" } }],
    }),
  ],
});
