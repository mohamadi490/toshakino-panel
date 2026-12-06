import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MediaRead } from '../../core/api/schemas';
import { NotificationService } from '../../core/error-handling/notification.service';
import { ConfirmService } from '../../shared/ui/confirm';
import { expectApi, signIn } from '../../../testing/api-test-utils';
import { mediaItem, pngFile, selectFiles } from '../../../testing/media-fixtures';
import { MediaLibraryPage } from './media-library.page';

const pageOf = (items: MediaRead[], page = 1, totalPages = 1) => ({
  data: items,
  pagination: { page, pageSize: 24, totalItems: items.length, totalPages },
});
const toast = () => TestBed.inject(NotificationService).toasts().at(-1)?.message;

/** Defines only `navigator.clipboard` (replacing the whole navigator breaks jsdom/Angular internals). */
function stubClipboard(writeText: (text: string) => Promise<void>): void {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
}

describe('MediaLibraryPage', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'clipboard');
  });
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    signIn();
  });
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  async function open(
    items = [mediaItem(1), mediaItem(2, { alt: 'متن', size: 1536 })],
    totalPages = 1,
  ) {
    const f = TestBed.createComponent(MediaLibraryPage);
    await f.whenStable();
    const req = expectApi('GET', '/admin/media');
    req.flush(pageOf(items, 1, totalPages));
    await f.whenStable();
    return { f, el: f.nativeElement as HTMLElement, req };
  }
  const fileInput = (el: HTMLElement) => el.querySelector<HTMLInputElement>('#media-files')!;

  it('shows the images with name, Persian size/date and an alt fallback', async () => {
    const { el, req } = await open();
    expect(req.request.params.get('pageSize')).toBe('24');
    expect(el.querySelectorAll('ul[class*="grid"] > li').length).toBe(2);
    expect(el.textContent).toContain('۱٫۵ کیلوبایت');
    expect(el.querySelectorAll('img')[0]!.getAttribute('alt')).toBe('photo-1.png');
    expect(el.querySelectorAll('img')[1]!.getAttribute('alt')).toBe('متن');
  });

  it('shows an empty state and an error with retry', async () => {
    const empty = await open([]);
    expect(empty.el.textContent).toContain('هنوز تصویری آپلود نشده است.');
    const f = TestBed.createComponent(MediaLibraryPage);
    await f.whenStable();
    expectApi('GET', '/admin/media').flush(
      { code: 'internal_error' },
      { status: 500, statusText: 'x' },
    );
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    expectApi('GET', '/admin/media').flush(pageOf([]));
  });

  it('pages through the library', async () => {
    const { f, el } = await open([mediaItem(1)], 3);
    Array.from(el.querySelectorAll<HTMLButtonElement>('app-pagination button'))
      .find((b) => b.textContent!.includes('بعدی'))!
      .click();
    const req = expectApi('GET', '/admin/media');
    expect(req.request.params.get('page')).toBe('2');
    req.flush(pageOf([mediaItem(9)], 2, 3));
    await f.whenStable();
    expect(el.textContent).toContain('photo-9.png');
  });

  it('uploads files one at a time with the alt text, shows progress, then refreshes the grid', async () => {
    const { f, el } = await open();
    const alt = el.querySelector<HTMLInputElement>('#media-alt')!;
    alt.value = 'نمونه';
    alt.dispatchEvent(new Event('input'));
    selectFiles(fileInput(el), [pngFile('a.png'), pngFile('b.png')]);
    await f.whenStable();

    const first = expectApi('POST', '/admin/media');
    expect((first.request.body as FormData).get('alt')).toBe('نمونه');
    expect(((first.request.body as FormData).get('file') as File).name).toBe('a.png');
    first.event({ type: HttpEventType.UploadProgress, loaded: 30, total: 100 });
    await f.whenStable();
    expect(el.querySelector('ul[aria-label="وضعیت آپلودها"]')!.textContent).toContain('۳۰٪');
    expect(el.querySelector('ul[aria-label="وضعیت آپلودها"]')!.textContent).toContain('در صف'); // b.png waits

    first.flush({ data: mediaItem(10) });
    await f.whenStable();
    const second = expectApi('POST', '/admin/media');
    expect(((second.request.body as FormData).get('file') as File).name).toBe('b.png');
    second.flush({ data: mediaItem(11) });
    await f.whenStable();

    expectApi('GET', '/admin/media').flush(pageOf([mediaItem(11), mediaItem(10)]));
    await f.whenStable();
    expect(el.querySelector('ul[aria-label="وضعیت آپلودها"]')!.textContent).toContain('آپلود شد');
  });

  it('rejects invalid files locally, keeps the valid ones going, and sends no request for the invalid', async () => {
    const { f, el } = await open();
    selectFiles(fileInput(el), [
      pngFile('big.png', 5 * 1024 * 1024 + 1),
      pngFile('doc.txt', 5, 'text/plain'),
      pngFile('ok.png'),
    ]);
    await f.whenStable();
    const list = el.querySelector('ul[aria-label="وضعیت آپلودها"]')!.textContent!;
    expect(list).toContain('۵ مگابایت');
    expect(list).toContain('فقط تصویر');
    const only = expectApi('POST', '/admin/media');
    expect(((only.request.body as FormData).get('file') as File).name).toBe('ok.png');
    only.flush({ data: mediaItem(5) });
    await f.whenStable();
    expectApi('GET', '/admin/media').flush(pageOf([mediaItem(5)]));
  });

  it('a server rejection is shown per file in Persian and the queue continues', async () => {
    const { f, el } = await open();
    selectFiles(fileInput(el), [pngFile('a.png'), pngFile('b.png')]);
    await f.whenStable();
    expectApi('POST', '/admin/media').flush(
      { code: 'media_too_large' },
      { status: 413, statusText: 'Payload Too Large' },
    );
    await f.whenStable();
    expect(el.querySelector('ul[aria-label="وضعیت آپلودها"]')!.textContent).toContain(
      'حجم فایل از ۵ مگابایت بیشتر است.',
    );
    expectApi('POST', '/admin/media').flush({ data: mediaItem(6) });
    await f.whenStable();
    expectApi('GET', '/admin/media').flush(pageOf([mediaItem(6)]));
  });

  it('blocks uploads while the alt text is longer than the contract limit', async () => {
    const { f, el } = await open();
    const alt = el.querySelector<HTMLInputElement>('#media-alt')!;
    alt.value = 'x'.repeat(201);
    alt.dispatchEvent(new Event('input'));
    selectFiles(fileInput(el), [pngFile('a.png')]);
    await f.whenStable();
    expect(el.textContent).toContain('حداکثر ۲۰۰ کاراکتر');
  });

  it('supports drag and drop', async () => {
    const { f, el } = await open();
    const zone = el.querySelector('section')!;
    const drop = new Event('drop', { cancelable: true }) as Event & {
      dataTransfer: { files: File[] };
    };
    drop.dataTransfer = { files: [pngFile('dropped.png')] };
    zone.dispatchEvent(drop);
    await f.whenStable();
    const req = expectApi('POST', '/admin/media');
    expect(((req.request.body as FormData).get('file') as File).name).toBe('dropped.png');
    req.flush({ data: mediaItem(8) });
    await f.whenStable();
    expectApi('GET', '/admin/media').flush(pageOf([mediaItem(8)]));
  });

  it('warns that usage is not checked before deleting, and sends nothing when declined', async () => {
    const { f, el } = await open([mediaItem(1)]);
    const spy = vi.spyOn(TestBed.inject(ConfirmService), 'confirm').mockResolvedValue(false);
    Array.from(el.querySelectorAll<HTMLButtonElement>('li button'))
      .find((b) => b.textContent!.includes('حذف'))!
      .click();
    await f.whenStable();
    expect(spy.mock.calls[0]![0].message).toContain('لینک شکسته');
    expect(spy.mock.calls[0]![0].danger).toBe(true);
  });

  it('deletes after confirmation (204) and reloads the same page', async () => {
    const { f, el } = await open([mediaItem(1), mediaItem(2)]);
    vi.spyOn(TestBed.inject(ConfirmService), 'confirm').mockResolvedValue(true);
    Array.from(el.querySelectorAll<HTMLButtonElement>('li button'))
      .find((b) => b.textContent!.includes('حذف'))!
      .click();
    await f.whenStable();
    expectApi('DELETE', '/admin/media/1').flush(null, { status: 204, statusText: 'No Content' });
    const reload = expectApi('GET', '/admin/media');
    expect(reload.request.params.get('page')).toBe('1');
    reload.flush(pageOf([mediaItem(2)]));
    await f.whenStable();
    expect(toast()).toBe('تصویر حذف شد.');
  });

  it('goes back one page when the last item of a later page is deleted', async () => {
    const f = TestBed.createComponent(MediaLibraryPage);
    await f.whenStable();
    expectApi('GET', '/admin/media').flush(pageOf([mediaItem(1)], 1, 2));
    await f.whenStable();
    Array.from(
      (f.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('app-pagination button'),
    )
      .find((b) => b.textContent!.includes('بعدی'))!
      .click();
    expectApi('GET', '/admin/media').flush(pageOf([mediaItem(9)], 2, 2));
    await f.whenStable();
    vi.spyOn(TestBed.inject(ConfirmService), 'confirm').mockResolvedValue(true);
    Array.from((f.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('li button'))
      .find((b) => b.textContent!.includes('حذف'))!
      .click();
    await f.whenStable();
    expectApi('DELETE', '/admin/media/9').flush(null, { status: 204, statusText: 'No Content' });
    expect(expectApi('GET', '/admin/media').request.params.get('page')).toBe('1');
  });

  it('copies the absolute URL to the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText);
    const { f, el } = await open([mediaItem(3, { url: '/media/3.png' })]);
    Array.from(el.querySelectorAll<HTMLButtonElement>('li button'))
      .find((b) => b.textContent!.includes('کپی'))!
      .click();
    await f.whenStable();
    expect(writeText).toHaveBeenCalledWith('https://api.tashkino.ir/media/3.png');
    expect(toast()).toBe('آدرس تصویر کپی شد.');
  });

  it('reports a clipboard failure instead of staying silent', async () => {
    stubClipboard(vi.fn().mockRejectedValue(new Error('denied')));
    const { f, el } = await open([mediaItem(3)]);
    Array.from(el.querySelectorAll<HTMLButtonElement>('li button'))
      .find((b) => b.textContent!.includes('کپی'))!
      .click();
    await f.whenStable();
    expect(toast()).toContain('کپی انجام نشد');
  });

  it('opens the image in a new tab without leaking the opener', async () => {
    const { el } = await open([mediaItem(1)]);
    const link = Array.from(el.querySelectorAll<HTMLAnchorElement>('li a')).find((a) =>
      a.textContent!.includes('باز کردن'),
    )!;
    expect(link.target).toBe('_blank');
    expect(link.rel).toContain('noopener');
  });
});
