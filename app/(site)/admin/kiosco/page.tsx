import { redirect } from 'next/navigation';

/** El kiosco de plataforma no está disponible para el administrador. */
export default function AdminKioscoRedirectPage() {
  redirect('/admin');
}
