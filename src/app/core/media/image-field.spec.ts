import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { Permissions } from '../authorization/permissions';
import { expectApi, signIn } from '../../../testing/api-test-utils';
import { mediaItem } from '../../../testing/media-fixtures';
import { ImageFieldComponent } from './image-field';

@Component({
  imports: [ImageFieldComponent],
  template: `<app-image-field label="تصویر" for="img" [control]="url" [altControl]="alt" />`,
})
class Host {
  readonly url = new FormControl('', { nonNullable: true });
  readonly alt = new FormControl('', { nonNullable: true });
}

describe('ImageFieldComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
  });
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  async function mount(perms: string[] = Object.values(Permissions), value = '') {
    signIn(perms);
    const f = TestBed.createComponent(Host);
    f.componentInstance.url.setValue(value);
    await f.whenStable();
    return { f, host: f.componentInstance, el: f.nativeElement as HTMLElement };
  }
  const chooseBtn = (el: HTMLElement) =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent!.includes('انتخاب از کتابخانه'),
    );

  it('with media.write offers the library; picking stores the absolute URL and fills an empty alt', async () => {
    const { f, host, el } = await mount();
    chooseBtn(el)!.click();
    await f.whenStable();
    expectApi('GET', '/admin/media').flush({
      data: [mediaItem(4, { alt: 'متن تصویر' })],
      pagination: { page: 1, pageSize: 24, totalItems: 1, totalPages: 1 },
    });
    await f.whenStable();
    el.querySelector<HTMLButtonElement>('li button')!.click();
    await f.whenStable();
    expect(host.url.value).toBe('https://api.tashkino.ir/media/4.png');
    expect(host.url.dirty).toBe(true);
    expect(host.alt.value).toBe('متن تصویر');
  });

  it('resolves a server path from the library to an absolute URL', async () => {
    const { f, host, el } = await mount();
    chooseBtn(el)!.click();
    await f.whenStable();
    expectApi('GET', '/admin/media').flush({
      data: [mediaItem(4, { url: '/media/4.png' })],
      pagination: { page: 1, pageSize: 24, totalItems: 1, totalPages: 1 },
    });
    await f.whenStable();
    el.querySelector<HTMLButtonElement>('li button')!.click();
    expect(host.url.value).toBe('https://api.tashkino.ir/media/4.png');
  });

  it('never overwrites an alt text the user already wrote', async () => {
    const { f, host, el } = await mount();
    host.alt.setValue('متن من');
    chooseBtn(el)!.click();
    await f.whenStable();
    expectApi('GET', '/admin/media').flush({
      data: [mediaItem(4, { alt: 'متن سرور' })],
      pagination: { page: 1, pageSize: 24, totalItems: 1, totalPages: 1 },
    });
    await f.whenStable();
    el.querySelector<HTMLButtonElement>('li button')!.click();
    expect(host.alt.value).toBe('متن من');
  });

  it('without media.write there is no library button and the URL can still be typed', async () => {
    const { f, host, el } = await mount([Permissions.CategoriesWrite]);
    expect(chooseBtn(el)).toBeUndefined();
    expect(el.querySelector('app-media-picker')).toBeNull();
    const input = el.querySelector<HTMLInputElement>('#img')!;
    input.value = 'https://cdn.x.ir/a.png';
    input.dispatchEvent(new Event('input'));
    await f.whenStable();
    expect(host.url.value).toBe('https://cdn.x.ir/a.png');
  });

  it('previews only a valid http(s) URL', async () => {
    const { f, host, el } = await mount([Permissions.CategoriesWrite], 'https://cdn.x.ir/a.png');
    expect(el.querySelector('img')!.getAttribute('src')).toBe('https://cdn.x.ir/a.png');
    host.url.setValue('javascript:alert(1)');
    await f.whenStable();
    expect(el.querySelector('img')).toBeNull();
  });

  it('clears the value', async () => {
    const { f, host, el } = await mount([Permissions.CategoriesWrite], 'https://cdn.x.ir/a.png');
    Array.from(el.querySelectorAll<HTMLButtonElement>('button'))
      .find((b) => b.textContent!.trim() === 'حذف')!
      .click();
    await f.whenStable();
    expect(host.url.value).toBe('');
    expect(host.url.dirty).toBe(true);
  });

  it('hides the actions when the control is disabled (read-only form)', async () => {
    const { f, host, el } = await mount(Object.values(Permissions), 'https://cdn.x.ir/a.png');
    host.url.disable();
    await f.whenStable();
    expect(chooseBtn(el)).toBeUndefined();
    expect(
      Array.from(el.querySelectorAll('button')).some((b) => b.textContent!.trim() === 'حذف'),
    ).toBe(false);
  });
});
