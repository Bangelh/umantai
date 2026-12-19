import { redirect } from 'next/navigation';

/** El inventario de plataforma se retiró: el catálogo maestro vive en /admin/catalogo. */
export default function AdminInventoryRedirectPage() {
  redirect('/admin/catalogo');
}
