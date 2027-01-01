import { storage } from '#imports';
import { parseAmazonProductUrl } from '@/lib/extractors/amazon/url';
import { parseBlinkitProductUrl } from '@/lib/extractors/blinkit/url';
import { parseZeptoProductUrl } from '@/lib/extractors/zepto/url';
import {
  analysisStorage,
  amazonStorage,
  blinkitStorage,
  zeptoStorage,
  workspaceStorage,
  withStorageLock,
} from '@/lib/storage';
import {
  CreatePageItemInputSchema,
  UpdatePageItemInputSchema,
  type CreatePageItemInput,
  type PageItem,
  type UpdatePageItemInput,
  type WorkspaceState,
} from '@/schemas/workspace';
import { toFlatProductJson, type ProductPayloadShape } from './productPayload';

const stores = { amazon: amazonStorage, blinkit: blinkitStorage, zepto: zeptoStorage };
type Product = NonNullable<PageItem['product']>;

const parsers = {
  amazon: parseAmazonProductUrl,
  blinkit: parseBlinkitProductUrl,
  zepto: parseZeptoProductUrl,
};

// Older workspace entries use a site tag and keep product JSON in notes.
// Preserve those notes verbatim because the user may have edited them.
function productIdentity(item: PageItem) {
  if (item.product) return item.product;
  for (const marketplace of ['amazon', 'blinkit', 'zepto'] as const) {
    if (!item.tags.includes(marketplace)) continue;
    const parsed = parsers[marketplace](item.url);
    if (parsed) return { marketplace, productId: parsed.productId };
  }
  return null;
}

export async function listPageItems(): Promise<PageItem[]> {
  const state = await workspaceStorage.get();
  return [...state.items].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export function matchesPage(item: PageItem, search: string): boolean {
  const query = search.trim().toLowerCase();
  return (
    !query ||
    [item.title, item.url, item.notes, ...Object.entries(item.product?.fields ?? {}).flat()].some(
      (text) => text.toLowerCase().includes(query),
    )
  );
}

function upsert(
  state: WorkspaceState,
  input: CreatePageItemInput,
  product?: Product,
  preserveNotes = false,
): PageItem {
  const marketplace =
    product?.marketplace ??
    (Object.keys(parsers) as Product['marketplace'][]).find((site) => parsers[site](input.url));
  const productId =
    product?.productId ?? (marketplace && parsers[marketplace](input.url)?.productId);
  const existing =
    state.items.find((item) => item.url === input.url) ??
    (marketplace
      ? state.items.find((item) => {
          const identity = productIdentity(item);
          return identity?.marketplace === marketplace && identity.productId === productId;
        })
      : undefined);
  const now = new Date().toISOString();
  const tags = input.tags ?? existing?.tags ?? [];
  const saved: PageItem = {
    id: existing?.id ?? crypto.randomUUID(),
    title: input.title,
    url: input.url,
    notes: (preserveNotes && existing?.notes) || (input.notes ?? existing?.notes ?? ''),
    product: product ?? existing?.product,
    tags:
      product && !tags.includes(product.marketplace) && tags.length < 10
        ? [...tags, product.marketplace]
        : tags,
    pinned: input.pinned ?? existing?.pinned ?? false,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  state.items = [saved, ...state.items.filter((item) => item.id !== saved.id)];
  return saved;
}

export async function savePageItem(
  input: CreatePageItemInput,
  preserveNotes = false,
): Promise<PageItem> {
  const parsed = CreatePageItemInputSchema.parse(input);
  return withStorageLock(async () => {
    const state = await workspaceStorage.get();
    const saved = upsert(state, parsed, undefined, preserveNotes);
    await workspaceStorage.set(state);
    return saved;
  });
}

export async function recordProduct(
  marketplace: Product['marketplace'],
  payload: ProductPayloadShape,
): Promise<void> {
  const store = stores[marketplace];
  const { productId, url } = payload;
  const title = payload.productName ?? payload.productTitle ?? payload.productSlug;
  await withStorageLock(async () => {
    const [state, cache] = await Promise.all([workspaceStorage.get(), store.get()]);
    upsert(
      state,
      { title: title.slice(0, 300), url },
      {
        marketplace,
        productId,
        fields: toFlatProductJson(payload),
      },
    );
    // Validate both values before issuing a single local storage write.
    await storage.setItems([
      workspaceStorage.batchEntry(state),
      store.batchEntry({
        ...cache,
        lastExtractedProductId: productId,
        productsById: { ...cache.productsById, [productId]: payload },
      }),
    ]);
  });
}

export async function updatePageItem(input: UpdatePageItemInput): Promise<PageItem | null> {
  const parsed = UpdatePageItemInputSchema.parse(input);
  let updatedItem: PageItem | null = null;
  await workspaceStorage.update((state) => {
    const item = state.items.find((item) => item.id === parsed.id);
    if (item) {
      item.title = parsed.title ?? item.title;
      item.notes = parsed.notes ?? item.notes;
      item.tags = parsed.tags ?? item.tags;
      item.pinned = parsed.pinned ?? item.pinned;
      item.updatedAt = new Date().toISOString();
      updatedItem = item;
    }
    return state;
  });
  return updatedItem;
}

export async function deletePageItem(id: string): Promise<void> {
  await withStorageLock(async () => {
    const state = await workspaceStorage.get();
    const item = state.items.find((item) => item.id === id);
    if (!item) return;
    const product = productIdentity(item);
    state.items = state.items.filter((item) => item.id !== id);
    const stillLinked =
      product &&
      state.items.some((other) => {
        const identity = productIdentity(other);
        return (
          identity?.marketplace === product.marketplace && identity.productId === product.productId
        );
      });
    if (!product || stillLinked) {
      await workspaceStorage.set(state);
      return;
    }
    const store = stores[product.marketplace];
    const [cache, analyses] = await Promise.all([store.get(), analysisStorage.get()]);
    delete cache.productsById[product.productId];
    if (cache.lastExtractedProductId === product.productId) delete cache.lastExtractedProductId;
    await storage.setItems([
      workspaceStorage.batchEntry(state),
      store.batchEntry(cache),
      analysisStorage.batchEntry(
        analyses.filter(
          (entry) =>
            entry.marketplace !== product.marketplace || entry.productId !== product.productId,
        ),
      ),
    ]);
  });
}

export async function clearPageItems(): Promise<void> {
  await withStorageLock(() =>
    storage.setItems([
      workspaceStorage.defaultEntry,
      analysisStorage.defaultEntry,
      ...Object.values(stores).map((store) => store.defaultEntry),
    ]),
  );
}
