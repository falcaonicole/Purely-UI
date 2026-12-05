import { browser } from '#imports';
import { createLogger } from '@/lib/logger';
import {
  createErrorResponse,
  ExtensionMessageSchema,
  type ExtensionMessage,
  type MessageResponse,
} from '@/schemas/messages';

const logger = createLogger('tabs');

export interface ActiveTabSummary {
  id: number;
  title: string;
  url: string;
  favIconUrl?: string;
  windowId: number;
}

export async function getActiveTab(): Promise<ActiveTabSummary | null> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url) {
    return null;
  }

  return {
    id: tab.id,
    title: tab.title ?? tab.url,
    url: tab.url,
    favIconUrl: tab.favIconUrl,
    windowId: tab.windowId,
  };
}

export function isScriptableUrl(url: string): boolean {
  return url.startsWith('http://') || url.startsWith('https://');
}

export async function sendMessageToTab<TResponse = unknown>(
  tabId: number,
  message: ExtensionMessage,
): Promise<MessageResponse<TResponse>> {
  const parsed = ExtensionMessageSchema.safeParse(message);
  if (!parsed.success) {
    return createErrorResponse('VALIDATION_ERROR', 'Invalid tab message payload', parsed.error);
  }

  try {
    const response = (await browser.tabs.sendMessage(
      tabId,
      parsed.data,
    )) as MessageResponse<TResponse>;
    return response ?? createErrorResponse('INTERNAL_ERROR', 'Empty response from content script');
  } catch (error) {
    logger.warn('Failed to message tab content script', { tabId, error });
    return createErrorResponse(
      'UNSUPPORTED_CONTEXT',
      'Content script is unavailable on this page',
      error instanceof Error ? error.message : String(error),
    );
  }
}
