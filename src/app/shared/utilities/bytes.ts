/** Human readable size with Persian digits: 800 -> "۸۰۰ بایت", 1536 -> "۱٫۵ کیلوبایت", 5 MB -> "۵ مگابایت". */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  const fmt = (n: number) => new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 1 }).format(n);
  if (bytes < 1024) return `${fmt(bytes)} بایت`;
  if (bytes < 1024 * 1024) return `${fmt(bytes / 1024)} کیلوبایت`;
  return `${fmt(bytes / (1024 * 1024))} مگابایت`;
}
