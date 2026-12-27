import { defineCollection } from "astro:content";
import { docsSchema } from "@astrojs/starlight/schema";
import { glob } from "astro/loaders";

export const collections = {
  // The pages live in `docs/` at the root, where people and agents read them.
  docs: defineCollection({
    loader: glob({ pattern: "**/*.md", base: "../../docs" }),
    schema: docsSchema(),
  }),
};
