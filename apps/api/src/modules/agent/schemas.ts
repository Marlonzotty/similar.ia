import { z } from "zod";

export const generateLegalTopicsSchema = z.object({
  objective: z.string().trim().min(10).max(600)
});

export type GenerateLegalTopicsInput = z.infer<typeof generateLegalTopicsSchema>;
