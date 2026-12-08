import test from 'node:test';
import assert from 'node:assert/strict';

import { isPooledDatabaseUrl } from '../lib/db-url';

const POOLED =
  'postgresql://user:pass@ep-morning-base-aqvr3j2n-pooler.c-8.us-east-1.aws.neon.tech/neondb?sslmode=require';
const DIRECT =
  'postgresql://user:pass@ep-morning-base-aqvr3j2n.c-8.us-east-1.aws.neon.tech/neondb?sslmode=require';

test('detecta la cadena pooled de Neon', () => {
  assert.equal(isPooledDatabaseUrl(POOLED), true);
});

test('la cadena directa no se considera pooled', () => {
  assert.equal(isPooledDatabaseUrl(DIRECT), false);
});

test('una URL inválida no se considera pooled', () => {
  assert.equal(isPooledDatabaseUrl('no-es-una-url'), false);
});
