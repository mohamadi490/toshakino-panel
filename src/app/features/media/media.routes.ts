import { Routes } from '@angular/router';
import { permissionGuard } from '../../core/auth/auth.guards';
import { Permissions } from '../../core/authorization/permissions';

/** `media.write` covers listing, uploading and deleting (there is no `media.read`). */
export const MEDIA_ROUTES: Routes = [
  {
    path: '',
    canActivate: [permissionGuard],
    data: { permissions: { all: [Permissions.MediaWrite] } },
    loadComponent: () => import('./media-library.page').then((m) => m.MediaLibraryPage),
    title: 'کتابخانه رسانه | تشکینو',
  },
];
