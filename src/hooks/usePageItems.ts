import { useCallback, useEffect, useState } from 'react';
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

  const refresh = useCallback(async () => {
    const sorted = await listPageItems();
    setItems(sorted);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
    const unwatch = workspaceStorage.watch(() => {
      void refresh();
    });
    return () => unwatch();
  }, [refresh]);

  const addOrUpdate = useCallback(async (input: CreatePageItemInput) => {
    const saved = await savePageItem(input);
    return saved;
  }, []);

  const patch = useCallback(async (input: UpdatePageItemInput) => {
    return updatePageItem(input);
  }, []);

  const togglePin = useCallback(async (item: PageItem) => {
    return updatePageItem({ id: item.id, pinned: !item.pinned });
  }, []);

  const remove = useCallback(async (id: string) => {
    await deletePageItem(id);
  }, []);

  const clearAll = useCallback(async () => {
    await clearPageItems();
  }, []);

  return {
    items,
    loading,
    refresh,
    saveItem: addOrUpdate,
    updateItem: patch,
    togglePin,
    removeItem: remove,
    clearAll,
  };
}
