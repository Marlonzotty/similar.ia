import { z } from "zod";

export const createReportSchema = z.object({
  title: z.string().min(3),
  jobTitle: z.string().min(3),
  cboCode: z.string().min(3),
  cnaeCode: z.string().min(3),
  stateCode: z.string().length(2).transform((value) => value.toUpperCase()),
  regionCode: z.string().min(2),
  workActivity: z.string().min(10),
  documentYear: z.number().int().gte(2000).lte(2100),
  documentType: z.string().min(2),
  thesisType: z.string().min(2),
  sourceName: z.string().min(2),
  technicalSummary: z.string().min(10),
  conclusionText: z.string().min(10),
  harmfulAgentIds: z.array(z.string()).default([]),
  isSensitive: z.boolean().default(false),
  hasPersonalData: z.boolean().default(false),
  anonymizationStatus: z.enum(["not_required", "pending", "sanitized", "blocked"]).default("pending"),
  qualityScore: z.number().min(0).max(10).nullable().optional(),
  qualityNotes: z.string().nullable().optional(),
  creditCost: z.number().int().min(1).max(100).default(1)
});

export const updateReportSchema = createReportSchema.partial();

export const reviewDecisionSchema = z.object({
  note: z.string().trim().min(1).optional(),
  reason: z.string().trim().min(1).optional()
});

export type CreateReportInput = z.infer<typeof createReportSchema>;
export type UpdateReportInput = z.infer<typeof updateReportSchema>;
