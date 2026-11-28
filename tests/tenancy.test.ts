import test from 'node:test';
import assert from 'node:assert/strict';

import {
  RESERVED_STORE_SLUGS,
  TenancyError,
  isReservedStoreName,
  canManageStoreMembers,
  canOperateStore,
  isUuid,
  normalizeStoreSlug,
  roleAtLeast,
  storeProductPath,
  validateStoreSlug,
} from '../lib/tenancy';

test('normaliza nombres comerciales a slugs', () => {
  assert.equal(normalizeStoreSlug('Telas del Sur'), 'telas-del-sur');
  assert.equal(normalizeStoreSlug('Café & Té Ñandú'), 'cafe-te-nandu');
  assert.equal(normalizeStoreSlug('  A--B  '), 'a-b');
  assert.equal(normalizeStoreSlug('Abarrotes   La  Esquina'), 'abarrotes-la-esquina');
});

test('slug válido: minúsculas, números y guiones', () => {
  const result = validateStoreSlug('Bodega La Esquina 2');
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.slug, 'bodega-la-esquina-2');
});

test('slug reservado se rechaza (admin, api, legal, products…)', () => {
  for (const reserved of ['admin', 'api', 'login', 'legal', 'contacto', 'products', 'cart', 'cuenta', 'vender', 'umantai']) {
    const result = validateStoreSlug(reserved);
    assert.equal(result.ok, false, `${reserved} debería estar reservado`);
    if (!result.ok) assert.equal(result.code, 'slug_reserved');
  }
  assert.ok(RESERVED_STORE_SLUGS.has('admin'));
});

test('el nombre de la plataforma no se puede usar como tienda', () => {
  for (const name of [
    'umantai',
    'UMANTAI',
    '  Umántai  ',
    'Umantai Store',
    'Bodega UMANTAI',
    'Comercial Umantai SAC',
  ]) {
    assert.equal(isReservedStoreName(name), true, `${name} debería estar bloqueado`);
  }
  assert.equal(isReservedStoreName('Juan’s Store'), false);
  assert.equal(isReservedStoreName('Umanta'), false);
});

test('ningún slug que contenga la marca se acepta', () => {
  for (const slug of ['umantai-store', 'tienda-umantai', 'UMANTAI-SHOP']) {
    const result = validateStoreSlug(slug);
    assert.equal(result.ok, false, `${slug} debería estar bloqueado`);
    if (!result.ok) assert.equal(result.code, 'slug_reserved');
  }
  assert.equal(validateStoreSlug('umanta-store').ok, true);
});

test('slug demasiado corto o inválido', () => {
  assert.equal(validateStoreSlug('ab').ok, false);
  const invalid = validateStoreSlug('---');
  assert.equal(invalid.ok, false);
});

test('roles: admin opera, owner gestiona miembros', () => {
  assert.equal(canOperateStore('admin'), true);
  assert.equal(canOperateStore('owner'), true);
  assert.equal(canOperateStore(null), false);
  assert.equal(canManageStoreMembers('admin'), false);
  assert.equal(canManageStoreMembers('owner'), true);
  assert.equal(roleAtLeast('owner', 'admin'), true);
  assert.equal(roleAtLeast('admin', 'owner'), false);
});

test('errores de tenancy traen status HTTP coherente', () => {
  assert.equal(new TenancyError('not_authenticated', 'x').status, 401);
  assert.equal(new TenancyError('store_forbidden', 'x').status, 403);
  assert.equal(new TenancyError('store_not_found', 'x').status, 404);
  assert.equal(new TenancyError('store_slug_taken', 'x').status, 409);
  assert.equal(new TenancyError('invalid_store_input', 'x').status, 400);
});

test('rutas públicas de tienda y producto', () => {
  assert.equal(storeProductPath('telas-del-sur', 'tela-lino'), '/telas-del-sur/p/tela-lino');
});

test('isUuid sólo acepta el formato UUID', () => {
  assert.equal(isUuid('c0edaef2-99d8-401a-9eaf-4b2897af2972'), true);
  assert.equal(isUuid('00000000-0000-0000-0000-000000000000'), true);
  assert.equal(isUuid('C0EDAEF2-99D8-401A-9EAF-4B2897AF2972'), true);
  assert.equal(isUuid('no-es-uuid'), false);
  assert.equal(isUuid('c0edaef2-99d8-401a-9eaf'), false);
  assert.equal(isUuid(''), false);
});

test('un storeId que no es UUID responde 404 sin llegar a la base', async () => {
  // El portero debe cortar antes del `WHERE s.id = $1::uuid`: si el id llegara
  // a Postgres, el error 22P02 se traduciría en un 500 en vez de un 404.
  const { requireStoreAccess } = await import('../lib/stores.server');
  await assert.rejects(
    () => requireStoreAccess('usuario-de-prueba', 'no-es-un-uuid'),
    (error: unknown) =>
      error instanceof TenancyError && error.code === 'store_not_found' && error.status === 404,
  );
});
