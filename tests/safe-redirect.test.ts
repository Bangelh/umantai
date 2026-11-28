import test from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_LOGIN_REDIRECT, safeInternalPath } from '../lib/safe-redirect';

test('acepta rutas internas incluyendo query y hash', () => {
  assert.equal(safeInternalPath('/cuenta'), '/cuenta');
  assert.equal(safeInternalPath('/negocio/abc/pedidos/1'), '/negocio/abc/pedidos/1');
  assert.equal(safeInternalPath('/products?page=2#top'), '/products?page=2#top');
});

test('cae al destino por defecto cuando no hay valor', () => {
  assert.equal(safeInternalPath(undefined), DEFAULT_LOGIN_REDIRECT);
  assert.equal(safeInternalPath(''), DEFAULT_LOGIN_REDIRECT);
  assert.equal(safeInternalPath([]), DEFAULT_LOGIN_REDIRECT);
});

test('rechaza URLs absolutas y protocol-relative', () => {
  assert.equal(safeInternalPath('https://evil.example'), DEFAULT_LOGIN_REDIRECT);
  assert.equal(safeInternalPath('//evil.example'), DEFAULT_LOGIN_REDIRECT);
  assert.equal(safeInternalPath('javascript:alert(1)'), DEFAULT_LOGIN_REDIRECT);
  assert.equal(safeInternalPath('cuenta'), DEFAULT_LOGIN_REDIRECT);
});

test('rechaza la barra invertida que el navegador normaliza a `/`', () => {
  assert.equal(safeInternalPath('/\\evil.example'), DEFAULT_LOGIN_REDIRECT);
  assert.equal(safeInternalPath('/\\\\evil.example'), DEFAULT_LOGIN_REDIRECT);
  assert.equal(safeInternalPath('/\\/evil.example'), DEFAULT_LOGIN_REDIRECT);
  assert.equal(safeInternalPath('/cuenta\\..\\..\\evil.example'), DEFAULT_LOGIN_REDIRECT);
});

test('rechaza caracteres de control que el parser de URL descarta', () => {
  assert.equal(safeInternalPath('/\t/evil.example'), DEFAULT_LOGIN_REDIRECT);
  assert.equal(safeInternalPath('/\n/evil.example'), DEFAULT_LOGIN_REDIRECT);
  assert.equal(safeInternalPath('/\r/evil.example'), DEFAULT_LOGIN_REDIRECT);
  assert.equal(safeInternalPath('/\u0000evil.example'), DEFAULT_LOGIN_REDIRECT);
});

test('usa el primer valor cuando el parámetro viene repetido', () => {
  assert.equal(safeInternalPath(['/cuenta', '/evil.example']), '/cuenta');
  assert.equal(safeInternalPath(['//evil.example', '/cuenta']), DEFAULT_LOGIN_REDIRECT);
});

test('respeta un fallback propio', () => {
  assert.equal(safeInternalPath('//evil.example', '/admin'), '/admin');
});
