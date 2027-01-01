// Older .env files contain the starter project's placeholder.
export function resolveApiBaseUrl(value?: string): string {
  const url = value?.trim().replace(/\/+$/, '');
  return !url || url === 'https://api.example.com' ? 'http://127.0.0.1:8000' : url;
}
