import { z } from "zod";
import {
  crmClientStatusValues,
  crmFollowUpStageValues,
  crmMessageCategoryValues,
  crmPlaybookStageValues,
  crmProcessStatusValues,
  crmSocialNetworkValues,
  crmSocialPostFormatValues,
  crmSocialPostStatusValues
} from "@similiaria/domain";

const optionalDate = z.string().trim().date().nullable().optional();
const shortText = z.string().trim().max(300);
const longText = z.string().trim().max(5000);
const optionalMoney = z.number().nonnegative().max(100000000).nullable().optional();

export const createLeadSchema = z.object({
  name: z.string().trim().min(1).max(200),
  firstContactAt: optionalDate,
  phone: z.string().trim().max(40).default(""),
  practiceArea: z.string().trim().max(120).default(""),
  notes: longText.default(""),
  source: z.string().trim().max(120).default(""),
  lastContactAt: optionalDate,
  nextContactAt: optionalDate,
  nextAction: shortText.optional(),
  followUpStage: z.enum(crmFollowUpStageValues).default("follow_up_1"),
  quotedValue: optionalMoney
});
export const updateLeadSchema = createLeadSchema.partial();

export const createClientSchema = z.object({
  name: z.string().trim().min(1).max(200),
  status: z.enum(crmClientStatusValues).default("aguardando_documentacao"),
  intakeSummary: longText.optional(),
  pendingDocuments: longText.optional(),
  practiceArea: z.string().trim().max(120).default(""),
  value: optionalMoney,
  paymentMethod: z.string().trim().max(120).default(""),
  phone: z.string().trim().max(40).default(""),
  notes: longText.default("")
});
export const updateClientSchema = createClientSchema.partial();

export const createProcessSchema = z.object({
  clientId: z.string().uuid().nullable().optional(),
  clientName: z.string().trim().min(1).max(200),
  court: z.string().trim().max(20).default(""),
  caseNumber: z.string().trim().max(60).default(""),
  filedAt: optionalDate,
  phase: z.string().trim().max(200).default(""),
  responseDeadline: optionalDate,
  deadlineSource: z.string().trim().max(300).default(""),
  deadlineOwner: z.string().trim().max(120).default(""),
  status: z.enum(crmProcessStatusValues).default("em_andamento")
});
export const updateProcessSchema = createProcessSchema.partial();

export const createClientDocumentSchema = z.object({
  clientId: z.string().uuid().nullable().optional(),
  clientName: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(300),
  notes: longText.default("")
}).strict();
export const updateClientDocumentSchema = createClientDocumentSchema.partial().strict();

export const createMessageTemplateSchema = z.object({
  category: z.enum(crmMessageCategoryValues),
  title: z.string().trim().min(1).max(300),
  content: z.string().trim().min(1).max(5000)
});
export const updateMessageTemplateSchema = createMessageTemplateSchema.partial();

export const createSocialPostSchema = z.object({
  network: z.enum(crmSocialNetworkValues),
  format: z.enum(crmSocialPostFormatValues).default("post"),
  title: z.string().trim().min(1).max(300),
  centralTheme: shortText.default(""),
  scheduledFor: optionalDate,
  status: z.enum(crmSocialPostStatusValues).default("nao_iniciada"),
  notes: longText.default(""),
  caption: longText.default(""),
  inspirationUrl: z.string().trim().max(1000).default("")
});
export const updateSocialPostSchema = createSocialPostSchema.partial();

export const createAiPromptSchema = z.object({
  title: z.string().trim().min(1).max(300),
  purpose: shortText.default(""),
  content: z.string().trim().min(1).max(5000)
});
export const updateAiPromptSchema = createAiPromptSchema.partial();

export const createPlaybookStepSchema = z.object({
  stage: z.enum(crmPlaybookStageValues),
  title: z.string().trim().min(1).max(300),
  guidance: longText.default("")
});
export const updatePlaybookStepSchema = createPlaybookStepSchema.partial();
