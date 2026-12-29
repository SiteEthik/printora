import { z } from "zod";

export const printSettingsSchema = z.object({
  paperSize: z.enum(["A4", "A3", "A5", "Legal", "Letter"]),
  mode: z.enum(["bw", "color"]),
  side: z.enum(["single", "double"]),
  copies: z.coerce.number().int().min(1).max(99),
  orientation: z.enum(["portrait", "landscape"]),
  pageRange: z.string().trim().max(100).default("all"),
  scaling: z.enum(["fit", "actual"]).default("fit"),
});

export const customerSchema = z.object({
  name: z.string().trim().max(80).optional().default(""),
  mobile: z
    .string()
    .trim()
    .regex(/^$|^[6-9]\d{9}$/, "Enter a valid 10-digit mobile number")
    .optional()
    .default(""),
  instructions: z.string().trim().max(500).optional().default(""),
});

export const ALLOWED_MIME = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
]);

export function hasAllowedMagic(bytes: Uint8Array, mime: string) {
  if (mime === "application/pdf")
    return String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-";
  if (mime === "image/png")
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    );
  if (mime === "image/jpeg")
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return false;
}

export function safeFileName(value: string) {
  return (
    value
      .normalize("NFKC")
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(0, 120) || "document"
  );
}
