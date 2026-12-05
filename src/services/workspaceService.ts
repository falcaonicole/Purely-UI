import { workspaceStorage } from '@/lib/storage';
import {
  CreatePageItemInputSchema,
  UpdatePageItemInputSchema,
  type CreatePageItemInput,
  type PageItem,
  type UpdatePageItemInput,
} from '@/schemas/workspace';

export async function listPageItems(): Promise<PageItem[]> {
  const state = await workspaceStorage.get();
  return [...state.items].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export async function savePageItem(input: CreatePageItemInput): Promise<PageItem> {
  const parsed = CreatePageItemInputSchema.parse(input);
  const now = new Date().toISOString();

  let savedItem!: PageItem;

  await workspaceStorage.update((state) => {
    const existing = state.items.find((item) => item.url === parsed.url);
    if (existing) {
      savedItem = {
        ...existing,
        title: parsed.title,
        notes: parsed.notes ?? existing.notes,
        tags: parsed.tags ?? existing.tags,
        pinned: parsed.pinned ?? existing.pinned,
        updatedAt: now,
      };
      return {
        ...state,
        items: state.items.map((item) => (item.id === existing.id ? savedItem : item)),
      };
    }

    savedItem = {
      id: crypto.randomUUID(),
      title: parsed.title,
      url: parsed.url,
      notes: parsed.notes ?? '',
      tags: parsed.tags ?? [],
      pinned: parsed.pinned ?? false,
      createdAt: now,
      updatedAt: now,
    };

    return {
      ...state,
      items: [savedItem, ...state.items],
    };
  });

  return savedItem;
}

export async function updatePageItem(input: UpdatePageItemInput): Promise<PageItem | null> {
  const parsed = UpdatePageItemInputSchema.parse(input);
  let updatedItem: PageItem | null = null;

  await workspaceStorage.update((state) => {
    const nextItems = state.items.map((item) => {
      if (item.id !== parsed.id) return item;
      updatedItem = {
        ...item,
        ...(parsed.title !== undefined ? { title: parsed.title } : {}),
        ...(parsed.notes !== undefined ? { notes: parsed.notes } : {}),
        ...(parsed.tags !== undefined ? { tags: parsed.tags } : {}),
        ...(parsed.pinned !== undefined ? { pinned: parsed.pinned } : {}),
        updatedAt: new Date().toISOString(),
      };
      return updatedItem;
    });
    return { ...state, items: nextItems };
  });

  return updatedItem;
}

export async function deletePageItem(id: string): Promise<void> {
  await workspaceStorage.update((state) => ({
    ...state,
    items: state.items.filter((item) => item.id !== id),
  }));
}

export async function clearPageItems(): Promise<void> {
  await workspaceStorage.reset();
}
