import { browser } from '#imports';
import { PageMetadataSchema } from '@/schemas/workspace';

export async function readMetadata(tab: {
  id?: number;
  url?: string;
  title?: string;
  favIconUrl?: string;
}) {
  if (!tab.id || !tab.url) return null;
  try {
    const raw =
      import.meta.env.MANIFEST_VERSION === 3
        ? (
            await browser.scripting.executeScript({
              target: { tabId: tab.id },
              files: ['/metadata.js'],
            })
          )[0]?.result
        : (await browser.tabs.executeScript(tab.id, { file: '/metadata.js' }))?.[0];
    const result = PageMetadataSchema.safeParse(raw);
    if (result.success && result.data.url === tab.url) return result.data;
  } catch {
    // Restricted pages and tabs without an activeTab grant can still be bookmarked.
  }
  return PageMetadataSchema.parse({
    title: (tab.title?.trim() || tab.url).slice(0, 300),
    url: tab.url,
  });
}
