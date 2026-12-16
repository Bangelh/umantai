/**
 * tests/store-payouts.test.ts — dominio y navegación de los pagos a tiendas.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { MESSAGES } from '../lib/i18n/dictionaries';
import { ADMIN_NAV_LINKS } from '../lib/navigation';
import {
  PAYOUT_METHODS,
  PAYOUT_METHOD_LABEL_KEYS,
  isPayoutMethod,
  sumPayoutOrdersCents,
} from '../lib/store-payouts';

test('solo acepta los métodos de pago conocidos', () => {
  for (const method of PAYOUT_METHODS) {
    assert.equal(isPayoutMethod(method), true);
  }
  assert.equal(isPayoutMethod('bitcoin'), false);
  assert.equal(isPayoutMethod(''), false);
  assert.equal(isPayoutMethod(null), false);
});

test('cada método tiene su etiqueta en español e inglés', () => {
  for (const method of PAYOUT_METHODS) {
    const key = PAYOUT_METHOD_LABEL_KEYS[method];
    assert.ok((MESSAGES.es as Record<string, string>)[key], `falta es.${key}`);
    assert.ok((MESSAGES.en as Record<string, string>)[key], `falta en.${key}`);
  }
});

test('suma los totales en centavos de los pedidos seleccionados', () => {
  assert.equal(sumPayoutOrdersCents([]), 0);
  assert.equal(sumPayoutOrdersCents([{ totalCents: 3050 }, { totalCents: 2050 }]), 5100);
  // Defensivo: valores inválidos no rompen la suma.
  assert.equal(
    sumPayoutOrdersCents([{ totalCents: -100 }, { totalCents: Number.NaN }, { totalCents: 120 }]),
    120,
  );
});

test('el menú de admin incluye la pantalla de pagos a tiendas', () => {
  const link = ADMIN_NAV_LINKS.find((item) => item.href === '/admin/pagos');
  assert.ok(link, 'falta /admin/pagos en el menú');
  assert.ok((MESSAGES.es as Record<string, string>)[link.labelKey], 'falta la etiqueta en es');
  assert.ok((MESSAGES.en as Record<string, string>)[link.labelKey], 'falta la etiqueta en en');
});
