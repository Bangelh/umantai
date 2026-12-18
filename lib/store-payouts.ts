/**
 * lib/store-payouts.ts — dominio compartido de los pagos a tiendas.
 *
 * Cuando un comprador paga en línea, el dinero entra a la cuenta de Mercado
 * Pago de UMANTAI. A cada tienda le corresponde el total de sus pedidos
 * pagados en línea; UMANTAI se los paga por Yape, Plin o transferencia y el
 * panel admin lleva el registro. Este módulo no toca la base: tipos, métodos
 * permitidos y sumas puras (testeables sin servidor).
 */

import type { MessageKey } from './i18n/dictionaries';

export const PAYOUT_METHODS = ['yape', 'plin', 'transfer', 'cash', 'other'] as const;
export type PayoutMethod = (typeof PAYOUT_METHODS)[number];

export function isPayoutMethod(value: unknown): value is PayoutMethod {
  return typeof value === 'string' && (PAYOUT_METHODS as readonly string[]).includes(value);
}

export const PAYOUT_METHOD_LABEL_KEYS: Record<PayoutMethod, MessageKey> = {
  yape: 'adminPayouts.methodYape',
  plin: 'adminPayouts.methodPlin',
  transfer: 'adminPayouts.methodTransfer',
  cash: 'adminPayouts.methodCash',
  other: 'adminPayouts.methodOther',
};

export interface PendingPayoutOrder {
  orderId: string;
  orderNumber: string;
  /** Monto en centavos (unidad canónica de dinero). */
  totalCents: number;
  currency: string;
  paymentMethod: string | null;
  /** Fecha en que se confirmó el pago (o de creación si no hay). */
  paidAt: string | null;
  createdAt: string;
}

export interface PendingStorePayout {
  storeId: string;
  storeName: string;
  storeSlug: string;
  pendingCents: number;
  pendingCount: number;
  orders: PendingPayoutOrder[];
}

export interface StorePayoutRecord {
  id: string;
  storeId: string;
  storeName: string;
  storeSlug: string;
  amountCents: number;
  currency: string;
  method: PayoutMethod;
  reference: string | null;
  note: string | null;
  createdBy: string | null;
  paidAt: string;
  orderCount: number;
  orderNumbers: string[];
}

export const PAYOUT_REQUEST_STATUSES = ['requested', 'fulfilled', 'dismissed'] as const;
export type StorePayoutRequestStatus = (typeof PAYOUT_REQUEST_STATUSES)[number];

export interface StorePayoutRequest {
  id: string;
  storeId: string;
  storeName: string;
  storeSlug: string;
  /** Saldo pendiente al momento de solicitar (centavos). */
  amountCents: number;
  currency: string;
  status: StorePayoutRequestStatus;
  requestedByUserId: string | null;
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
}

/** Saldo que UMANTAI le debe a una tienda y su solicitud abierta, si existe. */
export interface StorePayoutBalance {
  storeId: string;
  pendingCents: number;
  pendingCount: number;
  currency: string;
  openRequest: StorePayoutRequest | null;
}

export interface StorePayoutsOverview {
  generatedAt: string;
  stores: PendingStorePayout[];
  payouts: StorePayoutRecord[];
  /** Solicitudes de depósito abiertas (aún sin atender). */
  requests: StorePayoutRequest[];
  totals: {
    pendingCents: number;
    paidOutCents: number;
  };
}

export interface RecordedStorePayout {
  id: string;
  storeId: string;
  amountCents: number;
  currency: string;
  method: PayoutMethod;
  paidAt: string;
  orderCount: number;
}

/** Error de dominio con código HTTP para las rutas del panel. */
export class StorePayoutError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, status: number, message: string) {
    super(message);
    this.name = 'StorePayoutError';
    this.code = code;
    this.status = status;
  }
}

/** Suma los totales en centavos de los pedidos seleccionados. */
export function sumPayoutOrdersCents(
  orders: readonly Pick<PendingPayoutOrder, 'totalCents'>[],
): number {
  return orders.reduce((sum, order) => {
    const cents =
      Number.isFinite(order.totalCents) && order.totalCents > 0 ? Math.round(order.totalCents) : 0;
    return sum + cents;
  }, 0);
}
