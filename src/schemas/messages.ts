import { z } from 'zod';
import { AmazonExtractionSuccessSchema } from './amazon';
import { BlinkitExtractionSuccessSchema } from './blinkit';
import { PartialExtensionSettingsSchema } from './settings';
import { CreatePageItemInputSchema } from './workspace';
import { ZeptoExtractionSuccessSchema } from './zepto';

/**
 * Discriminated union of all runtime messages exchanged between
 * Popup, Side Panel, Dashboard, Content Scripts, and Background.
 */
export const ExtensionMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('PING'),
  }),
  z.object({
    type: z.literal('GET_ACTIVE_PAGE_METADATA'),
    payload: z
      .object({
        tabId: z.number().int().positive().optional(),
      })
      .optional(),
  }),
  z.object({
    type: z.literal('CAPTURE_ACTIVE_PAGE'),
    payload: CreatePageItemInputSchema.optional(),
  }),
  z.object({
    type: z.literal('GET_SETTINGS'),
  }),
  z.object({
    type: z.literal('UPDATE_SETTINGS'),
    payload: PartialExtensionSettingsSchema,
  }),
  z.object({
    type: z.literal('OPEN_SIDEPANEL'),
    payload: z
      .object({
        windowId: z.number().int().optional(),
      })
      .optional(),
  }),
  z.object({
    type: z.literal('OPEN_DASHBOARD'),
  }),
  z.object({
    type: z.literal('EXTRACT_BLINKIT_PRODUCT'),
    payload: z
      .object({
        tabId: z.number().int().positive().optional(),
        timeoutMs: z.number().int().positive().max(30000).optional(),
      })
      .optional(),
  }),
  z.object({
    type: z.literal('BLINKIT_PRODUCT_EXTRACTED'),
    payload: BlinkitExtractionSuccessSchema,
  }),
  z.object({
    type: z.literal('EXTRACT_ZEPTO_PRODUCT'),
    payload: z
      .object({
        tabId: z.number().int().positive().optional(),
        timeoutMs: z.number().int().positive().max(30000).optional(),
      })
      .optional(),
  }),
  z.object({
    type: z.literal('ZEPTO_PRODUCT_EXTRACTED'),
    payload: ZeptoExtractionSuccessSchema,
  }),
  z.object({
    type: z.literal('EXTRACT_AMAZON_PRODUCT'),
    payload: z
      .object({
        tabId: z.number().int().positive().optional(),
        timeoutMs: z.number().int().positive().max(30000).optional(),
      })
      .optional(),
  }),
  z.object({
    type: z.literal('AMAZON_PRODUCT_EXTRACTED'),
    payload: AmazonExtractionSuccessSchema,
  }),
]);

export type ExtensionMessage = z.infer<typeof ExtensionMessageSchema>;
export type ExtensionMessageType = ExtensionMessage['type'];

export const MessageErrorSchema = z.object({
  code: z.enum(['VALIDATION_ERROR', 'UNSUPPORTED_CONTEXT', 'NOT_FOUND', 'INTERNAL_ERROR']),
  message: z.string(),
  details: z.unknown().optional(),
});

export type MessageError = z.infer<typeof MessageErrorSchema>;

export interface MessageSuccessResponse<T = unknown> {
  ok: true;
  data: T;
}

export interface MessageErrorResponse {
  ok: false;
  error: MessageError;
}

export type MessageResponse<T = unknown> = MessageSuccessResponse<T> | MessageErrorResponse;

export function createSuccessResponse<T>(data: T): MessageSuccessResponse<T> {
  return { ok: true, data };
}

export function createErrorResponse(
  code: MessageError['code'],
  message: string,
  details?: unknown,
): MessageErrorResponse {
  return {
    ok: false,
    error: { code, message, details },
  };
}
