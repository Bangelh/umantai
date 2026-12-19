import { redirect } from 'next/navigation';

/** /admin/analytics era el panel de ventas de tiendas; ahora deriva a ganancias. */
export default function AdminAnalyticsRedirectPage() {
  redirect('/admin/ganancias');
}
