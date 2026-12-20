/**
 * lib/i18n/client-messages.ts — diccionario mínimo para el cliente.
 *
 * El layout raíz envía a `I18nProvider` solo las claves que necesitan los
 * componentes de cliente de la ruta actual. Los Server Components usan su
 * propio traductor y no dependen de este subconjunto. Antes se serializaban
 * las 1500 claves (~90 KB) en el HTML de todas las páginas.
 *
 * Si una ruta no está en la lista, se envía el diccionario completo: es el
 * comportamiento seguro para paneles privados y rutas nuevas.
 */

import { redisenoTarget } from '@/lib/rediseno-paths';
import type { Locale } from './config';
import { MESSAGES, messagesFor, type MessageKey } from './dictionaries';

const CHROME = ['nav', 'navLink', 'theme', 'language', 'common'] as const;

const MERCHANT_PAYMENT_KEYS = [
  'merchant.paymentsBank',
  'merchant.paymentsCash',
  'merchant.paymentsCashHint',
  'merchant.paymentsHolder',
  'merchant.paymentsHolderPlaceholder',
  'merchant.paymentsPlin',
  'merchant.paymentsYape',
] as const satisfies readonly MessageKey[];

type MessageSpec = {
  namespaces?: readonly string[];
  keys?: readonly MessageKey[];
};

function normalizePath(pathname: string): string {
  const target = redisenoTarget(pathname) ?? pathname;
  const clean = target.split(/[?#]/, 1)[0] || '/';
  return clean.length > 1 && clean.endsWith('/') ? clean.slice(0, -1) : clean;
}

function specForPath(pathname: string): MessageSpec | null {
  const path = normalizePath(pathname);

  // Paneles privados: diccionario completo.
  if (
    path === '/admin' ||
    path.startsWith('/admin/') ||
    path === '/negocio' ||
    path.startsWith('/negocio/')
  ) {
    return null;
  }

  if (path === '/') {
    return {
      namespaces: [...CHROME, 'home', 'search', 'geo', 'store', 'product'],
      keys: ['cart.closeConfirm'],
    };
  }

  if (path === '/cart' || path === '/carrito') {
    return { namespaces: [...CHROME, 'cart'], keys: ['product.added'] };
  }

  if (path === '/ingresar' || path === '/recuperar') {
    return { namespaces: [...CHROME, 'auth'] };
  }

  if (path === '/restablecer') {
    return { namespaces: [...CHROME, 'auth', 'account'] };
  }

  if (path === '/cuenta' || path === '/cuenta/verificado') {
    return { namespaces: [...CHROME, 'account', 'verify'] };
  }

  if (path === '/contacto') {
    return { namespaces: [...CHROME, 'contact'] };
  }

  if (path === '/vender') {
    return {
      namespaces: [...CHROME, 'sell', 'onboarding'],
      keys: MERCHANT_PAYMENT_KEYS,
    };
  }

  if (path === '/libro-de-reclamaciones' || path.startsWith('/libro-de-reclamaciones/')) {
    return {
      namespaces: [...CHROME, 'complaints'],
      keys: ['contact.emailPlaceholder'],
    };
  }

  if (path.startsWith('/pedido/')) {
    return { namespaces: [...CHROME, 'order', 'orderStatus', 'status', 'paymentStatus'] };
  }

  if (
    path === '/legal' ||
    path.startsWith('/legal/') ||
    path === '/products' ||
    path.startsWith('/products/')
  ) {
    return { namespaces: CHROME };
  }

  // Vitrina pública: /<store> y /<store>/p/<slug>.
  if (/^\/[^/]+$/.test(path) || /^\/[^/]+\/p\/[^/]+$/.test(path)) {
    return {
      namespaces: [...CHROME, 'store', 'product', 'search'],
      keys: ['cart.closeConfirm'],
    };
  }

  return null;
}

export function messagesForRoute(locale: Locale, pathname: string): Record<string, string> {
  const spec = specForPath(pathname);
  if (!spec) return messagesFor(locale);

  const source = MESSAGES[locale] as Record<string, string>;
  const namespaces = new Set(spec.namespaces ?? []);
  const keys = new Set<string>(spec.keys ?? []);
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (namespaces.has(key.slice(0, key.indexOf('.'))) || keys.has(key)) {
      out[key] = value;
    }
  }
  return out;
}
