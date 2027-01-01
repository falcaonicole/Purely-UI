// Subscribe before reading so that a slower initial read cannot replace a new result.
export function watchStoredValue<T>(
  store: { get(): Promise<T>; watch(callback: (value: T) => void): () => void },
  show: (value: T) => void,
  onError: () => void,
) {
  let initial = true;
  const unwatch = store.watch((value) => {
    initial = false;
    show(value);
  });
  void store.get().then(
    (value) => {
      if (initial) show(value);
    },
    () => {
      if (initial) onError();
    },
  );
  return () => {
    initial = false;
    unwatch();
  };
}
