/**
 * lib/payment-proof.ts — comprobantes de pago privados.
 *
 * La captura que sube el comprador NO es una imagen pública: identifica un pago
 * y no debe poder abrirse sólo con conocer la URL. Se guarda bajo el prefijo
 * `private/` de `media_assets`, `/api/media` la rechaza y la única forma de
 * leerla es la ruta autenticada del pedido en el panel de la tienda
 * (`/api/merchant/stores/:storeId/orders/:orderId/proof`), que exige sesión y
 * pertenencia a la tienda.
 */

/** Prefijo de las keys que nunca se sirven por `/api/media`. */
export const PRIVATE_MEDIA_PREFIX = 'private/';

/** Forma de key aceptada por `media_assets` (sin `..` ni `//`). */
const MEDIA_KEY_PATTERN = /^[a-z0-9][a-z0-9/_.-]{7,180}$/;

export function isValidMediaKeyShape(key: string): boolean {
  return MEDIA_KEY_PATTERN.test(key) && !key.includes('..') && !key.includes('//');
}

export function isPrivateMediaKey(key: string): boolean {
  return key.startsWith(PRIVATE_MEDIA_PREFIX);
}

/** URL autenticada desde la que el panel de la tienda lee el comprobante. */
export function paymentProofRoute(storeId: string, orderId: string): string {
  return `/api/merchant/stores/${encodeURIComponent(storeId)}/orders/${encodeURIComponent(orderId)}/proof`;
}

function readProofRecord(metadata: unknown): Record<string, unknown> | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const proof = (metadata as Record<string, unknown>).paymentProof;
  if (!proof || typeof proof !== 'object' || Array.isArray(proof)) return null;
  return proof as Record<string, unknown>;
}

export interface PaymentProofKeyOptions {
  /**
   * Base pública del bucket (`R2_PUBLIC_BASE_URL`). Sólo la necesita la
   * migración: los comprobantes viejos guardaron la URL directa de R2 y sin
   * esto no habría forma de saber qué objeto borrar.
   */
  publicBaseUrl?: string | null;
}

/**
 * Key del asset del comprobante.
 *
 * Los comprobantes nuevos guardan `key`. Los anteriores sólo tienen `url`
 * (`/api/media/<key>` o la URL pública de R2), así que se deriva de ahí para
 * poder bloquearla, migrarla y seguir mostrándola en el panel.
 *
 * Sólo se aceptan keys con la forma que admite `media_assets`: la key termina
 * en un `DELETE` de R2 y en un `UPDATE` de metadatos, nunca en una URL ajena.
 */
export function paymentProofKeyFromMetadata(
  metadata: unknown,
  options: PaymentProofKeyOptions = {},
): string | null {
  const record = readProofRecord(metadata);
  if (!record) return null;

  const storedKey = record.key;
  if (typeof storedKey === 'string' && storedKey.trim()) {
    const key = storedKey.trim();
    return isValidMediaKeyShape(key) ? key : null;
  }

  const storedUrl = record.url;
  if (typeof storedUrl !== 'string') return null;

  // Sin query ni fragmento: una key nunca los lleva y así no se cuela basura.
  const absolute = storedUrl.split('#')[0].split('?')[0];
  const base = options.publicBaseUrl?.trim().replace(/\/+$/, '') ?? '';

  // URL pública de R2: se compara contra la base completa (host incluido) para
  // que otro dominio no pueda hacerse pasar por el bucket.
  if (base && absolute.startsWith(`${base}/`)) {
    const key = absolute.slice(base.length + 1);
    return key && isValidMediaKeyShape(key) ? key : null;
  }

  // Proxy propio: se toma sólo el pathname, venga absoluto o relativo.
  let path = absolute;
  if (/^https?:\/\//i.test(absolute)) {
    try {
      path = new URL(absolute).pathname;
    } catch {
      return null;
    }
  }
  const marker = '/api/media/';
  if (!path.startsWith(marker)) return null;
  const key = path.slice(marker.length);
  return key && isValidMediaKeyShape(key) ? key : null;
}
