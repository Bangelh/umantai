"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCartStore } from "@/lib/cartStore";
import { cartPathFor } from "@/lib/cart-path";
import { useHydrated } from "@/lib/useHydrated";
import { useI18n } from "@/components/i18n/I18nProvider";

/**
 * Acciones del header.
 *
 * Antes cada acción era `<Link><button>`, un control interactivo dentro de otro
 * (HTML inválido y confuso para teclado/lectores). Ahora el `<Link>` ES el botón.
 *
 * En móvil el header deja solo el carrito: la navegación inferior
 * (`MobileBottomNav`) ya cubre inicio, búsqueda y kiosco, y tres pastillas no
 * entran en 320 px.
 */
export function NavActions() {
  // Ambos stores se persisten en localStorage: sus contadores no se pueden pintar
  // hasta después del montaje (ver `lib/useHydrated.ts`).
  const hydrated = useHydrated();
  const { locale, t } = useI18n();
  const pathname = usePathname();
  const cartCount = useCartStore((state) => state.getTotalItems());

  // En el panel no hay carrito del comprador: el botón era ruido al lado de
  // las acciones reales (aprobar tiendas, responder reclamos).
  if (pathname?.startsWith('/admin')) return null;

  return (
    <div className="flex items-center gap-2 sm:gap-4">
      {/* El enlace a /kiosk se retiró: era una demo del template, no el retiro
          real. La pantalla operativa vive en /admin/kiosco. */}
      <Link
        id="cart-target"
        href={cartPathFor(locale)}
        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-4 py-1.5 text-sm font-medium text-background transition-transform hover:opacity-90 data-[bump=true]:scale-110"
        aria-label={
          hydrated && cartCount > 0
            ? t('nav.cartAriaCount', { count: cartCount })
            : t('nav.cartAria')
        }
      >
        <span aria-hidden="true">{t('nav.cart')}</span>
        {hydrated && cartCount > 0 && (
          <span
            aria-hidden="true"
            className="flex items-center justify-center min-w-[18px] h-[18px] px-1.5 text-[11px] font-medium bg-background text-primary rounded-full"
          >
            {cartCount}
          </span>
        )}
      </Link>
    </div>
  );
}
