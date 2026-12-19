import { I18nProvider } from '@/components/i18n/I18nProvider';
import { currentPath } from '@/lib/current-path.server';
import { getLocale, getMessages } from '@/lib/i18n/server';

/**
 * Plantilla de las rutas del sitio: se vuelve a montar en cada navegación.
 *
 * El layout raíz no se re-renderiza cuando el visitante cambia de pantalla en
 * el cliente, así que su subconjunto de mensajes quedaba congelado en la ruta
 * de entrada (por ejemplo, claves `cart.*` sin traducir al pasar al carrito).
 * Acá se entrega el diccionario de la ruta actual en cada navegación; el layout
 * raíz conserva el suyo para el encabezado y el pie.
 */
export default async function SiteTemplate({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const pathname = (await currentPath('/')).replace(/\/+$/, '') || '/';

  return (
    <I18nProvider locale={locale} messages={getMessages(locale, pathname)}>
      {children}
    </I18nProvider>
  );
}
