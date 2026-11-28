import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PRIVATE_MEDIA_PREFIX,
  isPrivateMediaKey,
  isValidMediaKeyShape,
  paymentProofKeyFromMetadata,
  paymentProofRoute,
} from '../lib/payment-proof';

test('reconoce las keys privadas', () => {
  assert.equal(isPrivateMediaKey(`${PRIVATE_MEDIA_PREFIX}store_banner/x/y.jpg`), true);
  assert.equal(isPrivateMediaKey('store_banner/x/y.jpg'), false);
  assert.equal(isPrivateMediaKey('private-ish/x.jpg'), false);
});

test('arma la ruta autenticada del panel', () => {
  assert.equal(
    paymentProofRoute('store-1', 'order-1'),
    '/api/merchant/stores/store-1/orders/order-1/proof',
  );
});

test('lee la key guardada explícitamente', () => {
  const metadata = {
    paymentProof: { key: 'private/store_banner/s/o.jpg', url: '/api/media/otra.jpg' },
  };
  assert.equal(paymentProofKeyFromMetadata(metadata), 'private/store_banner/s/o.jpg');
});

test('deriva la key de la URL pública antigua', () => {
  assert.equal(
    paymentProofKeyFromMetadata({ paymentProof: { url: '/api/media/store_banner/s/o.jpg' } }),
    'store_banner/s/o.jpg',
  );
  assert.equal(
    paymentProofKeyFromMetadata({
      paymentProof: { url: 'https://cdn.example.com/api/media/store_banner/s/o.jpg?x=1#y' },
    }),
    'store_banner/s/o.jpg',
  );
  assert.equal(
    paymentProofKeyFromMetadata({
      paymentProof: { url: 'https://bucket.r2.dev/store_banner/s/o.jpg' },
    }),
    null,
  );
});

test('deriva la key de la URL pública de R2 para migrarla', () => {
  const publicBaseUrl = 'https://media.example.com/';
  assert.equal(
    paymentProofKeyFromMetadata(
      { paymentProof: { url: 'https://media.example.com/store_banner/s/o.jpg' } },
      { publicBaseUrl },
    ),
    'store_banner/s/o.jpg',
  );

  // Otro host no puede hacerse pasar por el bucket.
  assert.equal(
    paymentProofKeyFromMetadata(
      { paymentProof: { url: 'https://evil.example/store_banner/s/o.jpg' } },
      { publicBaseUrl },
    ),
    null,
  );
  assert.equal(
    paymentProofKeyFromMetadata(
      { paymentProof: { url: 'https://evil.example/?u=https://media.example.com/store_banner/s/o.jpg' } },
      { publicBaseUrl },
    ),
    null,
  );
});

test('nunca devuelve una key con forma inválida', () => {
  assert.equal(isValidMediaKeyShape('store_banner/s/o.jpg'), true);
  assert.equal(isValidMediaKeyShape('store_banner/../../etc/passwd'), false);
  assert.equal(isValidMediaKeyShape('store_banner//o.jpg'), false);
  assert.equal(
    paymentProofKeyFromMetadata({
      paymentProof: { url: '/api/media/store_banner/../../etc/passwd' },
    }),
    null,
  );
});

test('devuelve null cuando no hay comprobante', () => {
  assert.equal(paymentProofKeyFromMetadata(null), null);
  assert.equal(paymentProofKeyFromMetadata({}), null);
  assert.equal(paymentProofKeyFromMetadata({ paymentProof: [] }), null);
  assert.equal(paymentProofKeyFromMetadata({ paymentProof: {} }), null);
});
