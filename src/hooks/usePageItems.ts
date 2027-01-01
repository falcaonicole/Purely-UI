import { useCallback, useEffect, useRef, useState } from 'react';
import { workspaceStorage } from '@/lib/storage';
import type { CreatePageItemInput, PageItem, UpdatePageItemInput } from '@/schemas/workspace';
import {
  clearPageItems,
  deletePageItem,
  listPageItems,
  savePageItem,
  updatePageItem,
} from '@/services/workspaceService';

export function usePageItems() {
  const [items, setItems] = useState<PageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++generation.current;
    try {
      const sorted = await listPageItems();
      if (request === generation.current) setItems(sorted);
    } catch {
      if (request === generation.current)
        setError('Could not read the workspace. Stored data was left unchanged.');
    } finally {
      if (request === generation.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unwatch = workspaceStorage.watch(() => void refresh());
    void refresh();
    const invalidate = () => {
      generation.current++;
    };
    return () => {
      invalidate();
      unwatch();
    };
  }, [refresh]);

  async function write(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      return true;
    } catch {
      setError('Could not save your changes. Check the input and available extension storage.');
      return false;
    }
  }

  return {
    items,
    loading,
    error,
    refresh,
    capturePage: (input: CreatePageItemInput) => write(() => savePageItem(input, true)),
    saveItem: (input: CreatePageItemInput) => write(() => savePageItem(input)),
    updateItem: (input: UpdatePageItemInput) => write(() => updatePageItem(input)),
    togglePin: (item: PageItem) =>
      write(() => updatePageItem({ id: item.id, pinned: !item.pinned })),
    removeItem: (id: string) => write(() => deletePageItem(id)),
    clearAll: () => write(clearPageItems),
  };
}
