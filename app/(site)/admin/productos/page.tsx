import { redirect } from 'next/navigation';

/** El antiguo “Catálogo del sitio” se unió al catálogo maestro. */
export default function AdminLegacyCatalogRedirectPage() {
  redirect('/admin/catalogo');
}
