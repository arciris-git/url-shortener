const { z } = require("zod");

const createUrlSchema = z.object({
  originalUrl: z
    .string()
    .trim()
    .url()
    .max(2048)
    .refine((value) => {
      const protocol = new URL(value).protocol;
      return protocol === "http:" || protocol === "https:";
    }, "Only HTTP and HTTPS URLs are allowed"),

  customAlias: z
    .string()
    .trim()
    .min(3)
    .max(32)
    .regex(
      /^[a-zA-Z0-9_-]+$/,
      "Alias can contain only letters, numbers, hyphens and underscores"
    )
    .optional(),

  expiresAt: z
    .string()
    .datetime({ offset: true })
    .optional(),
});

module.exports = { createUrlSchema };
