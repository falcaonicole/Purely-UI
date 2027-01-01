import { browser } from '#imports';
import { createLogger } from './logger';
import {
  createErrorResponse,
  ExtensionMessageSchema,
  type ExtensionMessage,
  type ExtensionMessageType,
  type MessageResponse,
} from '@/schemas/messages';

const logger = createLogger('messaging');

export type RuntimeMessageSender = Parameters<
  Parameters<typeof browser.runtime.onMessage.addListener>[0]
>[1];

type MessageByType<T extends ExtensionMessageType> = Extract<ExtensionMessage, { type: T }>;

export type MessageHandlerMap = {
  [K in ExtensionMessageType]?: (
    message: MessageByType<K>,
    sender: RuntimeMessageSender,
  ) => Promise<MessageResponse> | MessageResponse;
};

/**
 * Sends a Zod-validated message to the background script.
 */
export async function sendRuntimeMessage<TResponse = unknown>(
  message: ExtensionMessage,
): Promise<MessageResponse<TResponse>> {
  const parsed = ExtensionMessageSchema.safeParse(message);
  if (!parsed.success) {
    logger.warn('Outgoing message failed schema validation');
    return createErrorResponse('VALIDATION_ERROR', 'Invalid outgoing message', parsed.error);
  }

  try {
    const response = (await browser.runtime.sendMessage(parsed.data)) as MessageResponse<TResponse>;
    return response ?? createErrorResponse('INTERNAL_ERROR', 'No response from background');
  } catch (error) {
    logger.error('Runtime message failed', { type: parsed.data.type, error });
    return createErrorResponse(
      'INTERNAL_ERROR',
      error instanceof Error ? error.message : 'Runtime messaging error',
    );
  }
}

/**
 * Pure message dispatcher extracted so it can be unit-tested without browser mocks.
 */
export async function dispatchMessage(
  rawMessage: unknown,
  sender: RuntimeMessageSender,
  handlers: MessageHandlerMap,
): Promise<MessageResponse> {
  const parsed = ExtensionMessageSchema.safeParse(rawMessage);
  if (!parsed.success) {
    logger.warn('Incoming message failed schema validation');
    return createErrorResponse(
      'VALIDATION_ERROR',
      'Incoming message failed schema validation',
      parsed.error.flatten(),
    );
  }

  const message = parsed.data;
  // A website content script only needs to report its own product captures.
  if (
    (sender.url ?? sender.tab?.url)?.match(/^https?:/i) &&
    !message.type.endsWith('_PRODUCT_EXTRACTED')
  ) {
    return createErrorResponse('UNSUPPORTED_CONTEXT', 'This action requires an extension page.');
  }
  const handler = handlers[message.type] as
    | ((
        msg: ExtensionMessage,
        sender: RuntimeMessageSender,
      ) => Promise<MessageResponse> | MessageResponse)
    | undefined;

  if (!handler) {
    return createErrorResponse('NOT_FOUND', `No handler registered for "${message.type}"`);
  }

  try {
    return await handler(message, sender);
  } catch (error) {
    logger.error(`Handler error for ${message.type}`, error);
    return createErrorResponse(
      'INTERNAL_ERROR',
      error instanceof Error ? error.message : 'Unhandled message handler error',
    );
  }
}

/**
 * Registers a Chrome MV3 & Safari compatible `runtime.onMessage` listener
 * using `sendResponse` + `return true` for async handlers.
 */
export function registerMessageRouter(handlers: MessageHandlerMap): () => void {
  const listener = (
    rawMessage: unknown,
    sender: RuntimeMessageSender,
    sendResponse: (response: MessageResponse) => void,
  ): boolean => {
    void dispatchMessage(rawMessage, sender, handlers).then(sendResponse);
    return true;
  };

  browser.runtime.onMessage.addListener(listener);
  return () => browser.runtime.onMessage.removeListener(listener);
}
