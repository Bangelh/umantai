"use client";

import React, { useState } from "react";
import { usePathname } from "next/navigation";
import { isCartPath } from "@/lib/cart-path";

/**
 * Botón flotante de WhatsApp.
 *
 * Los números llegan SIEMPRE por props desde `app/layout.tsx`, que los lee de
 * `config/business.ts` (con override por entorno). Antes había un fallback
 * hardcodeado `15551234567` que se mostraba cuando nadie configuraba la
 * variable: un número de EE. UU. falso en el sitio público. Ya no existe.
 *
 * Si ventas y atención comparten el mismo número (caso actual), se muestra un
 * solo botón en vez de dos que llevan al mismo chat.
 */

const DEFAULT_SALES_MESSAGE = "Hola, quisiera saber más sobre los productos de Umantai.";
const DEFAULT_SUPPORT_MESSAGE = "Hola, necesito ayuda con mi pedido o mi cuenta.";

interface FloatingWhatsAppProps {
  salesPhone?: string | null;
  supportPhone?: string | null;
  salesMessage?: string | null;
  supportMessage?: string | null;
}

function normalizePhone(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 8 ? digits : null;
}

export function FloatingWhatsApp({
  salesPhone,
  supportPhone,
  salesMessage,
  supportMessage,
}: FloatingWhatsAppProps) {
  const [isOpen, setIsOpen] = useState(false);
  const pathname = usePathname();

  const salesNumber = normalizePhone(salesPhone);
  const supportNumber = normalizePhone(supportPhone);
  const numbers = new Set([salesNumber, supportNumber].filter(Boolean));

  if (numbers.size === 0) return null;

  // En el panel y en la terminal de retiro no va: el botón se monta sobre las
  // tablas y los botones del operador, y ese canal es de atención al comprador.
  if (pathname?.startsWith('/admin') || pathname?.startsWith('/kiosk')) return null;

  // En carrito y en el detalle del pedido tampoco: ahí los importes van
  // alineados a la derecha y el botón flotante tapaba el Total (visto en un
  // celular de 390 px). La acción principal de esas pantallas es pagar, no
  // abrir un chat.
  if (isCartPath(pathname) || pathname?.startsWith('/pedido')) return null;

  // Formularios de contacto y reclamos: el globo se montaba encima del campo de
  // mensaje. En su lugar, la acción de WhatsApp ya está en el propio formulario.
  if (
    pathname === '/contacto' ||
    pathname?.startsWith('/libro-de-reclamaciones') ||
    pathname === '/ingresar'
  ) {
    return null;
  }

  const sharedNumber = numbers.size === 1;

  // Generate contextual message based on current page
  const getContextualMessage = (baseMessage: string): string => {
    if (pathname?.startsWith("/products/")) {
      const slug = pathname.split("/products/")[1];
      if (slug) {
        const productName = slug
          .split("-")
          .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
          .join(" ");
        return `Hello! I'm interested in the ${productName}.`;
      }
    }
    if (pathname === "/kiosk") {
      return "Hello! I'd like more information about the Ready for Pickup Kiosk.";
    }
    return baseMessage;
  };

  const salesUrl = `https://wa.me/${salesNumber ?? supportNumber}?text=${encodeURIComponent(
    getContextualMessage(salesMessage || DEFAULT_SALES_MESSAGE),
  )}`;
  const supportUrl = `https://wa.me/${supportNumber ?? salesNumber}?text=${encodeURIComponent(
    getContextualMessage(supportMessage || DEFAULT_SUPPORT_MESSAGE),
  )}`;

  const toggleMenu = () => setIsOpen(!isOpen);

  return (
    // Sólo escritorio. En el celular el globo se montaba sobre los precios
    // alineados a la derecha de las listas (y sobre el Total del pedido), así que
    // ahí el canal vive como pestaña fija de `MobileBottomNav`.
    <div className="fixed bottom-6 right-6 z-40 hidden flex-col items-end gap-2 lg:flex">
      {/* Options Menu: solo cuando ventas y atención son números distintos */}
      {!sharedNumber && isOpen && (
        <div className="flex flex-col gap-2 mb-2">
          <a
            href={salesUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 bg-[#25D366] text-white px-4 py-2.5 rounded-full shadow-lg hover:bg-[#1da851] transition-all"
            onClick={() => setIsOpen(false)}
          >
            <span className="text-sm font-medium">💬 Sales</span>
          </a>

          <a
            href={supportUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 bg-[#0088CC] text-white px-4 py-2.5 rounded-full shadow-lg hover:bg-[#0077b3] transition-all"
            onClick={() => setIsOpen(false)}
          >
            <span className="text-sm font-medium">🛠 Support</span>
          </a>
        </div>
      )}

      {/* Main Floating Button */}
      {sharedNumber ? (
        <a
          href={salesUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="wa-float flex h-14 items-center justify-center gap-2 rounded-full bg-[#25D366] px-4 shadow-xl transition-all hover:scale-105 hover:bg-[#20bd5a] active:scale-95"
          aria-label="WhatsApp"
        >
          <WhatsAppIcon />
          <span className="text-sm font-semibold text-white">WhatsApp</span>
        </a>
      ) : (
        <button
          onClick={toggleMenu}
          className="wa-float flex h-14 items-center justify-center gap-2 rounded-full bg-[#25D366] px-4 shadow-xl transition-all hover:scale-105 hover:bg-[#20bd5a] active:scale-95"
          aria-label="WhatsApp"
        >
          <WhatsAppIcon />
          <span className="text-sm font-semibold text-white">WhatsApp</span>
        </button>
      )}
    </div>
  );
}

/** Icono local (inline SVG): sin requests externos. */
function WhatsAppIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="30"
      height="30"
      viewBox="0 0 24 24"
      fill="white"
      aria-hidden="true"
    >
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.198-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.372-.025-.521-.075-.149-.67-1.612-.92-2.206-.247-.593-.5-.51-.67-.51-.172 0-.37-.01-.567-.01-.197 0-.52.074-.793.372-.272.298-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
      <path d="M12 2C6.477 2 2 6.477 2 12c0 1.89.525 3.66 1.438 5.168L2 22l4.832-1.438A9.96 9.96 0 0012 22c5.523 0 10-4.477 10-10S17.523 2 12 2zm0 18c-1.476 0-2.886-.4-4.1-1.1l-.3-.2-2.9.85.85-2.85-.2-.3A7.96 7.96 0 014 12c0-4.411 3.589-8 8-8s8 3.589 8 8-3.589 8-8 8z" />
    </svg>
  );
}
