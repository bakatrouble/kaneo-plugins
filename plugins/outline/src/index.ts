import { definePlugin } from "@kaneo/plugin-sdk";
import { z } from "zod";

export const options = z.object({
  defaultBaseUrl: z.url().default("https://app.getoutline.com"),
});

export default definePlugin(import.meta.url, { options });
