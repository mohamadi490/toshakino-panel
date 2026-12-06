import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { mediaItem, pngFile } from '../../../testing/media-fixtures';
import { MEDIA_MAX_BYTES, MediaApi, UploadEvent } from './media.api';

const BASE = 'https://api.tashkino.ir/api/v1';

describe('MediaApi', () => {
  let http: HttpTestingController;
  let api: MediaApi;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(MediaApi);
  });
  afterEach(() => http.verify());

  it('lists a page of the library (page + pageSize 24 by default)', () => {
    api.list(2).subscribe();
    const req = http.expectOne((r) => r.url === `${BASE}/admin/media`);
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('24');
    req.flush({ data: [], pagination: { page: 2, pageSize: 24, totalItems: 0, totalPages: 0 } });
  });

  it('uploads multipart with the `file` field, an optional trimmed alt, and NO manual Content-Type', () => {
    const events: UploadEvent[] = [];
    api.upload(pngFile('x.png'), '  لوگو  ').subscribe((e) => events.push(e));
    const req = http.expectOne(`${BASE}/admin/media`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBeInstanceOf(FormData);
    const form = req.request.body as FormData;
    expect((form.get('file') as File).name).toBe('x.png');
    expect(form.get('alt')).toBe('لوگو');
    expect(req.request.headers.has('Content-Type')).toBe(false); // the browser adds the multipart boundary
    req.event({ type: HttpEventType.UploadProgress, loaded: 50, total: 100 });
    req.flush({ data: mediaItem(7) });
    expect(events.map((e) => e.progress)).toEqual([50, 100]);
    expect(events.at(-1)?.media?.id).toBe(7);
  });

  it('omits an empty alt', () => {
    api.upload(pngFile()).subscribe();
    const req = http.expectOne(`${BASE}/admin/media`);
    expect((req.request.body as FormData).has('alt')).toBe(false);
    req.flush({ data: mediaItem(1) });
  });

  it('propagates server errors', () => {
    let failed = false;
    api.upload(pngFile()).subscribe({ error: () => (failed = true) });
    http
      .expectOne(`${BASE}/admin/media`)
      .flush({ code: 'media_too_large' }, { status: 413, statusText: 'Payload Too Large' });
    expect(failed).toBe(true);
  });

  it('deletes by id', () => {
    api.delete(5).subscribe();
    const req = http.expectOne(`${BASE}/admin/media/5`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('resolves URLs to absolute ones', () => {
    expect(api.src('https://x.y/a.png')).toBe('https://x.y/a.png');
    expect(api.src('/media/a.png')).toBe('https://api.tashkino.ir/media/a.png');
  });

  describe('validate (client hint; the server is the authority)', () => {
    it('accepts the four allowed image types', () => {
      for (const t of ['image/jpeg', 'image/png', 'image/gif', 'image/webp'])
        expect(api.validate(pngFile('a', 10, t))).toBeNull();
    });
    it('rejects SVG and other types', () => {
      expect(api.validate(pngFile('a.svg', 10, 'image/svg+xml'))).toContain('فقط تصویر');
      expect(api.validate(pngFile('a.txt', 10, 'text/plain'))).toContain('فقط تصویر');
    });
    it('rejects empty and over-5MB files', () => {
      expect(api.validate(pngFile('a', 0))).toContain('خالی');
      expect(api.validate(pngFile('a', MEDIA_MAX_BYTES + 1))).toContain('۵ مگابایت');
      expect(api.validate(pngFile('a', MEDIA_MAX_BYTES))).toBeNull();
    });
  });
});
