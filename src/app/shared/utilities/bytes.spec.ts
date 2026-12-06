import { formatBytes } from './bytes';

describe('formatBytes', () => {
  it.each([
    [800, '۸۰۰ بایت'],
    [1024, '۱ کیلوبایت'],
    [1536, '۱٫۵ کیلوبایت'],
    [5 * 1024 * 1024, '۵ مگابایت'],
  ])('formats %s', (n, out) => expect(formatBytes(n)).toBe(out));
  it('handles invalid input', () => {
    expect(formatBytes(-1)).toBe('—');
    expect(formatBytes(NaN)).toBe('—');
  });
});
