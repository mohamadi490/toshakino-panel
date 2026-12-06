import { MediaRead } from '../app/core/api/schemas';

export const mediaItem = (id: number, over: Partial<MediaRead> = {}): MediaRead => ({
  id,
  url: `https://api.tashkino.ir/media/${id}.png`,
  originalName: `photo-${id}.png`,
  contentType: 'image/png',
  size: 2048,
  alt: null,
  createdAt: '2026-03-21T12:00:00Z',
  ...over,
});

/** jsdom cannot assign `input.files`; this defines it and fires the change event like a user selection. */
export function selectFiles(input: HTMLInputElement, files: File[]): void {
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  input.dispatchEvent(new Event('change'));
}

export const pngFile = (name = 'a.png', bytes = 10, type = 'image/png') =>
  new File([new Uint8Array(bytes)], name, { type });
