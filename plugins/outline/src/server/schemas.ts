import { z } from "zod";

export const linkedDocSchema = z.object({
  id: z.string().trim().min(1).max(128),
  title: z.string().trim().min(1).max(200),
  url: z
    .string()
    .max(2048)
    .refine((value) => /^https?:\/\//.test(value), {
      message: "url must be an absolute http(s) URL",
    }),
});

export type LinkedDocInput = z.infer<typeof linkedDocSchema>;

export const linksArraySchema = z.array(linkedDocSchema);

export const searchBodySchema = z.object({
  query: z.string().trim().min(1).max(200),
});

export const createDocumentBodySchema = z.object({
  title: z.string().trim().min(1).max(100),
  text: z.string().max(1_536_000).optional(),
  collectionId: z.string().trim().max(128).optional(),
  publish: z.boolean().optional(),
});
