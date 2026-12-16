import { definePlugin } from "@kaneo/plugin-sdk";
import { z } from "zod";

export const options = z.object({
  apiBaseUrl: z.url().optional(),
});

export default definePlugin(import.meta.url, { options });
