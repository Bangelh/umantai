import test from 'node:test';
import assert from 'node:assert/strict';

import sharp from 'sharp';
import { createHeadlessEditor } from '@lexical/headless';
import { withDOM } from '@lexical/headless/dom';
import { $generateHtmlFromNodes } from '@lexical/html';
import { ParagraphNode, TextNode, $getRoot, $createParagraphNode, $createTextNode } from 'lexical';
import { buildConfig } from 'payload';
import { postgresAdapter } from '@payloadcms/db-postgres';
import { lexicalEditor, convertLexicalToHTML } from '@payloadcms/richtext-lexical';

/**
 * Regresión de la actualización de sharp 0.34 → 0.35 y de la dependencia
 * transitiva de Payload happy-dom 20 → 21 (@lexical/headless).
 *
 * sharp procesa las imágenes de Next y del CMS; happy-dom es el DOM que Payload
 * usa para serializar el rich text del editor. Si alguna de esas cadenas se
 * rompe, la vitrina muestra imágenes rotas y el CMS deja de renderizar su
 * contenido: estas pruebas lo detectan sin levantar la app.
 *
 * Nota: monaco-editor (editor del CMS) trae su propia copia de DOMPurify
 * empaquetada, así que la alerta de DOMPurify sólo desaparece actualizando
 * monaco-editor; no se corrige con un override de npm.
 */

function versionAtLeast(actual: string, minimum: string): boolean {
  const current = actual.split('.').map((part) => Number.parseInt(part, 10));
  const required = minimum.split('.').map((part) => Number.parseInt(part, 10));
  for (let index = 0; index < 3; index += 1) {
    const diff = (current[index] ?? 0) - (required[index] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return true;
}

test('sharp está en la versión con libvips, libheif y librsvg corregidos', () => {
  const installed = sharp.versions.sharp;
  assert.ok(
    versionAtLeast(installed, '0.35.6'),
    `sharp ${installed} sigue en el rango vulnerable de GHSA-f88m-g3jw-g9cj`,
  );
  assert.ok(sharp.versions.vips, 'libvips no está disponible en el binario nativo');
});

test('sharp redimensiona y recodifica imágenes con el binario nativo nuevo', async () => {
  const input = await sharp({
    create: { width: 200, height: 120, channels: 3, background: { r: 10, g: 120, b: 200 } },
  })
    .png()
    .toBuffer();

  const output = await sharp(input).resize(100, 60).webp({ quality: 80 }).toBuffer();
  const metadata = await sharp(output).metadata();

  assert.equal(metadata.format, 'webp');
  assert.equal(metadata.width, 100);
  assert.equal(metadata.height, 60);

  const stats = await sharp(output).stats();
  assert.equal(stats.channels.length, 3);
});

test('sharp rasteriza SVG (librsvg) sin caer', async () => {
  const svg = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#ff0000"/></svg>',
  );

  const { data, info } = await sharp(svg)
    .resize(32, 32)
    .raw()
    .toBuffer({ resolveWithObject: true });

  assert.equal(info.width, 32);
  assert.equal(info.height, 32);
  assert.equal(data[0], 255, 'el píxel superior izquierdo debería ser rojo');
});

test('los paquetes de Payload siguen exportando su API pública', () => {
  assert.equal(typeof buildConfig, 'function');
  assert.equal(typeof postgresAdapter, 'function');
  assert.equal(typeof lexicalEditor, 'function');
  assert.equal(typeof convertLexicalToHTML, 'function');
});

test('el rich text se convierte a HTML con happy-dom', () => {
  const html = withDOM(() => {
    const editor = createHeadlessEditor({
      nodes: [ParagraphNode, TextNode],
      onError: (error) => {
        throw error;
      },
    });

    editor.update(
      () => {
        const paragraph = $createParagraphNode();
        paragraph.append($createTextNode('Guía de compra'));
        $getRoot().append(paragraph);
      },
      { discrete: true },
    );

    return editor.getEditorState().read(() => $generateHtmlFromNodes(editor, null));
  });

  assert.match(html, /<p>/);
  assert.match(html, /Guía de compra/);
});
