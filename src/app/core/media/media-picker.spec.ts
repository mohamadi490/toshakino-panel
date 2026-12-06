import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { expectApi, signIn } from '../../../testing/api-test-utils';
import { mediaItem, pngFile, selectFiles } from '../../../testing/media-fixtures';
import { MediaRead } from '../api/schemas';
import { NotificationService } from '../error-handling/notification.service';
import { MediaPickerComponent } from './media-picker';

const pageOf = (items: MediaRead[], page = 1, totalPages = 1) => ({
  data: items,
  pagination: { page, pageSize: 24, totalItems: items.length, totalPages },
});

describe('MediaPickerComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    signIn();
  });
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  async function open(items = [mediaItem(1), mediaItem(2, { alt: 'متن' })], totalPages = 1) {
    const f = TestBed.createComponent(MediaPickerComponent);
    f.componentRef.setInput('open', false);
    await f.whenStable();
    f.componentRef.setInput('open', true);
    await f.whenStable();
    expectApi('GET', '/admin/media').flush(pageOf(items, 1, totalPages));
    await f.whenStable();
    return { f, el: f.nativeElement as HTMLElement };
  }

  it('loads the library only when opened and shows the images', async () => {
    const f = TestBed.createComponent(MediaPickerComponent);
    f.componentRef.setInput('open', false);
    await f.whenStable(); // verify() fails if a request was made while closed
    const { el } = await open();
    expect(el.querySelectorAll('li button').length).toBe(2);
    expect(el.querySelector('img')!.getAttribute('src')).toBe(
      'https://api.tashkino.ir/media/1.png',
    );
    expect(el.querySelectorAll('img')[1]!.getAttribute('alt')).toBe('متن');
  });

  it('emits the chosen item', async () => {
    const { f, el } = await open();
    const picked: MediaRead[] = [];
    f.componentInstance.picked.subscribe((m) => picked.push(m));
    el.querySelector<HTMLButtonElement>('li button[aria-label="انتخاب photo-2.png"]')!.click();
    expect(picked.map((m) => m.id)).toEqual([2]);
  });

  it('shows an empty state and an error with retry', async () => {
    const empty = await open([]);
    expect(empty.el.textContent).toContain('هنوز تصویری در کتابخانه نیست');
    const f = TestBed.createComponent(MediaPickerComponent);
    f.componentRef.setInput('open', false);
    await f.whenStable();
    f.componentRef.setInput('open', true);
    await f.whenStable();
    expectApi('GET', '/admin/media').flush(
      { code: 'internal_error' },
      { status: 500, statusText: 'x' },
    );
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('[role=alert]')!.textContent).toContain('خطایی در سرور');
    el.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    expectApi('GET', '/admin/media').flush(pageOf([]));
  });

  it('pages through the library', async () => {
    const { f, el } = await open([mediaItem(1)], 3);
    Array.from(el.querySelectorAll<HTMLButtonElement>('button'))
      .find((b) => b.textContent!.includes('بعدی'))!
      .click();
    const req = expectApi('GET', '/admin/media');
    expect(req.request.params.get('page')).toBe('2');
    req.flush(pageOf([mediaItem(9)], 2, 3));
    await f.whenStable();
    expect(el.querySelector('li button')!.getAttribute('aria-label')).toContain('photo-9.png');
  });

  it('uploads a new file with progress and selects it', async () => {
    const { f, el } = await open();
    const picked: MediaRead[] = [];
    f.componentInstance.picked.subscribe((m) => picked.push(m));
    selectFiles(el.querySelector<HTMLInputElement>('input[type=file]')!, [pngFile('new.png')]);
    await f.whenStable();
    const req = expectApi('POST', '/admin/media');
    req.event({ type: HttpEventType.UploadProgress, loaded: 40, total: 100 });
    await f.whenStable();
    expect(el.textContent).toContain('۴۰');
    req.flush({ data: mediaItem(33) });
    expect(picked.map((m) => m.id)).toEqual([33]);
  });

  it('refuses a bad file locally (no request) and explains why', async () => {
    const { f, el } = await open();
    selectFiles(el.querySelector<HTMLInputElement>('input[type=file]')!, [
      pngFile('big.png', 5 * 1024 * 1024 + 1),
    ]);
    await f.whenStable();
    expect(TestBed.inject(NotificationService).toasts().at(-1)?.message).toContain('۵ مگابایت');
  });

  it('shows the server message when the upload is rejected (media_unsupported_type)', async () => {
    const { f, el } = await open();
    selectFiles(el.querySelector<HTMLInputElement>('input[type=file]')!, [pngFile('a.png')]);
    await f.whenStable();
    expectApi('POST', '/admin/media').flush(
      { code: 'media_unsupported_type' },
      { status: 422, statusText: 'x' },
    );
    await f.whenStable();
    expect(TestBed.inject(NotificationService).toasts().at(-1)?.message).toBe(
      'فقط تصویر JPEG، PNG، GIF یا WebP مجاز است.',
    );
  });

  it('emits closed when the close button is pressed', async () => {
    const { f, el } = await open();
    let closed = 0;
    f.componentInstance.closed.subscribe(() => closed++);
    el.querySelector<HTMLButtonElement>('button[aria-label="بستن"]')!.click();
    expect(closed).toBe(1);
  });
});
