import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { ApiError } from '../../core/api/api-error';
import { MediaRead } from '../../core/api/schemas';
import { NotificationService } from '../../core/error-handling/notification.service';
import { MediaApi } from '../../core/media/media.api';
import { PaginationComponent } from '../../shared/tables/pagination';
import { ConfirmService } from '../../shared/ui/confirm';
import { IconComponent } from '../../shared/ui/icon';
import { formatBytes } from '../../shared/utilities/bytes';
import { formatJalaliDate } from '../../shared/utilities/jalali-date';

type UploadStatus = 'waiting' | 'uploading' | 'done' | 'error';
interface UploadItem {
  id: number;
  name: string;
  status: UploadStatus;
  progress: number;
  message?: string;
}

@Component({
  selector: 'app-media-library-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, PaginationComponent, IconComponent],
  template: `
    <header class="mb-4"><h1 class="m-0">کتابخانه رسانه</h1></header>

    <section
      class="mb-5 rounded-lg border border-dashed border-border bg-surface p-5"
      aria-labelledby="upload-h"
      [class.border-primary]="dragging()"
      (dragover)="onDragOver($event)"
      (dragleave)="dragging.set(false)"
      (drop)="onDrop($event)"
    >
      <h2 id="upload-h" class="mb-2 mt-0 text-base">آپلود تصویر</h2>
      <p class="mb-3 mt-0 text-sm text-muted">
        فایل‌ها را اینجا رها کنید یا انتخاب کنید. فقط JPEG، PNG، GIF و WebP تا ۵ مگابایت (SVG مجاز
        نیست).
      </p>
      <div class="flex flex-wrap items-start gap-3">
        <label
          class="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-contrast"
        >
          <app-icon name="upload" [size]="16" /> انتخاب فایل‌ها
          <input
            id="media-files"
            type="file"
            multiple
            class="sr-only"
            accept="image/jpeg,image/png,image/gif,image/webp"
            (change)="onFiles($event)"
          />
        </label>
        <div class="min-w-64 grow">
          <input
            id="media-alt"
            [formControl]="alt"
            placeholder="متن جایگزین (alt) برای فایل‌های این دسته - اختیاری"
            aria-label="متن جایگزین"
            class="h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
          />
          @if (alt.invalid) {
            <p class="m-0 mt-1 text-xs text-danger" role="alert">حداکثر ۲۰۰ کاراکتر.</p>
          }
          <p class="m-0 mt-1 text-xs text-muted">
            متن alt همراه فایل ذخیره می‌شود و بعداً قابل ویرایش نیست.
          </p>
        </div>
      </div>

      @if (queue().length > 0) {
        <ul class="m-0 mt-4 list-none space-y-1 p-0" aria-label="وضعیت آپلودها">
          @for (u of queue(); track u.id) {
            <li class="flex items-center justify-between gap-3 text-sm">
              <span class="truncate">{{ u.name }}</span>
              @switch (u.status) {
                @case ('waiting') {
                  <span class="text-muted">در صف</span>
                }
                @case ('uploading') {
                  <span class="text-info">{{ fa(u.progress) }}٪</span>
                }
                @case ('done') {
                  <span class="text-success">آپلود شد</span>
                }
                @case ('error') {
                  <span class="text-danger" role="alert">{{ u.message }}</span>
                }
              }
            </li>
          }
        </ul>
      }
    </section>

    @if (error(); as e) {
      <div class="rounded-md bg-danger-soft p-4 text-sm text-danger" role="alert">
        <p class="m-0">{{ e }}</p>
        <button
          type="button"
          class="mt-2 cursor-pointer text-primary underline"
          (click)="load(page())"
        >
          تلاش دوباره
        </button>
      </div>
    } @else if (loading() && items().length === 0) {
      <p class="text-sm text-muted" role="status">در حال بارگذاری…</p>
    } @else if (items().length === 0) {
      <p class="rounded-md bg-surface-muted p-6 text-center text-sm text-muted">
        هنوز تصویری آپلود نشده است.
      </p>
    } @else {
      <ul
        class="m-0 grid list-none grid-cols-2 gap-4 p-0 sm:grid-cols-3 lg:grid-cols-4"
        [class.opacity-60]="loading()"
      >
        @for (m of items(); track m.id) {
          <li class="overflow-hidden rounded-lg border border-border bg-surface shadow-card">
            <img
              [src]="api.src(m.url)"
              [alt]="m.alt || m.originalName"
              loading="lazy"
              class="aspect-square w-full bg-surface-muted object-cover"
              referrerpolicy="no-referrer"
            />
            <div class="p-3">
              <p class="m-0 truncate text-sm font-medium" [title]="m.originalName">
                {{ m.originalName }}
              </p>
              <p class="m-0 text-xs text-muted">{{ size(m.size) }} · {{ date(m.createdAt) }}</p>
              <div class="mt-2 flex flex-wrap gap-1">
                <button
                  type="button"
                  class="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md px-2 text-xs hover:bg-surface-muted"
                  (click)="copy(m)"
                >
                  <app-icon name="copy" [size]="14" /> کپی آدرس
                </button>
                <a
                  [href]="api.src(m.url)"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-flex h-8 items-center rounded-md px-2 text-xs text-foreground no-underline hover:bg-surface-muted"
                  >باز کردن</a
                >
                <button
                  type="button"
                  class="inline-flex h-8 cursor-pointer items-center rounded-md px-2 text-xs text-danger hover:bg-surface-muted"
                  (click)="remove(m)"
                >
                  حذف
                </button>
              </div>
            </div>
          </li>
        }
      </ul>
    }

    @if (pagination(); as p) {
      <app-pagination
        [page]="p.page"
        [totalPages]="p.totalPages"
        [totalItems]="p.totalItems"
        (pageChange)="load($event)"
      />
    }
  `,
})
export class MediaLibraryPage {
  protected readonly api = inject(MediaApi);
  private readonly confirm = inject(ConfirmService);
  private readonly notify = inject(NotificationService);

  protected readonly alt = new FormControl('', {
    nonNullable: true,
    validators: [Validators.maxLength(200)],
  });
  protected readonly items = signal<MediaRead[]>([]);
  protected readonly pagination = signal<{
    page: number;
    totalPages: number;
    totalItems: number;
  } | null>(null);
  protected readonly page = computed(() => this.pagination()?.page ?? 1);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly dragging = signal(false);
  protected readonly queue = signal<UploadItem[]>([]);
  private nextId = 1;
  private processing = false;

  protected readonly fa = (n: number) => new Intl.NumberFormat('fa-IR').format(n);
  protected readonly size = formatBytes;
  protected readonly date = (iso: string) => formatJalaliDate(iso);

  constructor() {
    this.load(1);
  }

  protected load(page: number): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.list(page).subscribe({
      next: (res) => {
        this.items.set(res.data);
        this.pagination.set(res.pagination);
        this.loading.set(false);
      },
      error: (e: unknown) => {
        this.error.set(ApiError.from(e).message);
        this.loading.set(false);
      },
    });
  }

  // ---- upload queue (sequential: simple progress, friendly to the 5 MB limit and the server)

  protected onFiles(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    this.enqueue(files);
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(true);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    this.enqueue(Array.from(event.dataTransfer?.files ?? []));
  }

  private readonly files = new Map<number, File>();

  private enqueue(files: File[]): void {
    if (files.length === 0 || this.alt.invalid) return;
    const added: UploadItem[] = files.map((file) => {
      const id = this.nextId++;
      const problem = this.api.validate(file);
      if (problem) return { id, name: file.name, status: 'error', progress: 0, message: problem };
      this.files.set(id, file);
      return { id, name: file.name, status: 'waiting', progress: 0 };
    });
    this.queue.update((q) => [...q, ...added]);
    this.processNext();
  }

  private patch(id: number, change: Partial<UploadItem>): void {
    this.queue.update((q) => q.map((u) => (u.id === id ? { ...u, ...change } : u)));
  }

  private processNext(): void {
    if (this.processing) return;
    const next = this.queue().find((u) => u.status === 'waiting');
    if (!next) {
      this.load(1); // show what was just uploaded
      return;
    }
    const file = this.files.get(next.id);
    if (!file) {
      this.patch(next.id, { status: 'error', message: 'فایل در دسترس نیست.' });
      return this.processNext();
    }
    this.processing = true;
    this.patch(next.id, { status: 'uploading' });
    this.api.upload(file, this.alt.value).subscribe({
      next: (e) => {
        this.patch(next.id, { progress: e.progress });
        if (e.media) {
          this.patch(next.id, { status: 'done', progress: 100 });
          this.files.delete(next.id);
        }
      },
      error: (err: unknown) => {
        this.patch(next.id, { status: 'error', message: ApiError.from(err).message });
        this.files.delete(next.id);
        this.processing = false;
        this.processNext();
      },
      complete: () => {
        this.processing = false;
        this.processNext();
      },
    });
  }

  // ---- item actions

  protected async copy(m: MediaRead): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.api.src(m.url));
      this.notify.success('آدرس تصویر کپی شد.');
    } catch {
      this.notify.error('کپی انجام نشد؛ آدرس را به‌صورت دستی کپی کنید.');
    }
  }

  protected async remove(m: MediaRead): Promise<void> {
    const ok = await this.confirm.confirm({
      title: 'حذف تصویر',
      message: `«${m.originalName}» حذف می‌شود. اگر این تصویر در محصول، دسته‌بندی، برند یا صفحه‌ای استفاده شده باشد، آن‌جا لینک شکسته می‌ماند (سرور استفاده را بررسی نمی‌کند). ادامه می‌دهید؟`,
      confirmLabel: 'حذف',
      danger: true,
    });
    if (!ok) return;
    this.api.delete(m.id).subscribe({
      next: () => {
        this.notify.success('تصویر حذف شد.');
        const wasLastOnPage = this.items().length === 1 && this.page() > 1;
        this.load(wasLastOnPage ? this.page() - 1 : this.page());
      },
      error: (e: unknown) => this.notify.error(ApiError.from(e).message),
    });
  }
}
