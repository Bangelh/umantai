import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reelPalette, seedHue } from '../lib/hsl-color';

test('el tono es estable y cae dentro del círculo cromático', () => {
  assert.equal(seedHue('bodega-la-esquina'), seedHue('bodega-la-esquina'));
  for (const seed of ['', 'bodega-la-esquina', 'tienda:abc', 'ñandú']) {
    const hue = seedHue(seed);
    assert.ok(Number.isInteger(hue));
    assert.ok(hue >= 0 && hue < 360, `tono fuera de rango: ${hue}`);
  }
});

test('semillas distintas no comparten siempre el mismo tono', () => {
  const hues = new Set(['a', 'b', 'tienda-1', 'tienda-2', 'producto-x'].map(seedHue));
  assert.ok(hues.size > 1);
});

test('la paleta devuelve un fondo oscuro con HSL y un acento válido', () => {
  const palette = reelPalette('bodega-la-esquina');
  assert.match(palette.background, /^linear-gradient\(.*hsl\(/);
  assert.match(palette.glow, /hsl\(/);
  assert.match(palette.accent, /^hsl\(\d+ 88% 74%\)$/);
  assert.equal(palette.hue, seedHue('bodega-la-esquina'));
});
