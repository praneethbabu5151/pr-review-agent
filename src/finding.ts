import { z } from "zod";

export const FindingSchema = z.object({
  file: z.string().min(1),
  /** LEFT = deleted line (old number). RIGHT = added or unchanged line (new number). */
  side: z.enum(["LEFT", "RIGHT"]),
  line: z.number().int().positive(),
  /** The text of that line. We compare it with the diff to catch a wrong line number. */
  code: z.string().refine((code) => code.trim() !== "", "code is blank"),
  severity: z.enum(["low", "medium", "high"]),
  issue: z.string().min(1),
  suggestion: z.string().min(1),
});

export type Finding = z.infer<typeof FindingSchema>;

/** Sent to Bedrock as the required output format. */
export const ReviewSchema = z.object({ findings: z.array(FindingSchema) });
