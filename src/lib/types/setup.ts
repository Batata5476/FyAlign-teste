import { z } from 'zod';
import {
  EXTERNAL_PLATFORMS,
  iprScheduleItemSchema,
  attachmentScheduleItemSchema,
} from '@/lib/setup/externalPlanning';

/**
 * Item de Desgaste Interproximal (IPR) agendado
 */
export const IPRItemSchema = iprScheduleItemSchema;
export type IPRItem = z.infer<typeof IPRItemSchema>;

/**
 * Item de Attachment ortodôntico de resina
 */
export const AttachmentItemSchema = attachmentScheduleItemSchema;
export type AttachmentItem = z.infer<typeof AttachmentItemSchema>;

/**
 * Contrato Canônico do Setup Clínico com Planejamento Externo (FyAlign External Planning)
 */
export const ClinicalSetupSchema = z.object({
  id: z.string().uuid(),
  caseId: z.string().uuid(),
  versionNumber: z.number().int().positive(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'REJECTED', 'APPROVED']),
  upperAlignersCount: z.number().int().min(0),
  lowerAlignersCount: z.number().int().min(0),
  externalPlatform: z.enum(EXTERNAL_PLATFORMS).nullable().optional(),
  externalPlatformName: z.string().nullable().optional(),
  externalPlatformLabel: z.string().optional(),
  externalViewerUrl: z.string().url().nullable().optional(),
  externalPublishedAt: z.string().nullable().optional(),
  externalPublishedById: z.string().nullable().optional(),
  iprSchedule: z.array(IPRItemSchema),
  attachmentSchedule: z.array(AttachmentItemSchema),
  plannerComments: z.string().nullable().optional(),
  createdAt: z.string(),
});

export type ClinicalSetup = z.infer<typeof ClinicalSetupSchema>;
