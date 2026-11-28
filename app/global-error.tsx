'use client';

import { useEffect, useState } from 'react';

import { translate } from '@/lib/i18n';
import { resolveLocale, type Locale } from '@/lib/i18n/config';

/**
 * Error de último recurso: cubre fallos del layout raíz, que ningún `error.tsx`
 * de segmento puede atrapar.
 *
 * Reemplaza al layout raíz cuando está activo, así que declara su propio
 * `html`/`body` y usa estilos en línea (globals.css y las fuentes no se cargan
 * aquí). Los colores del sistema respetan el tema claro/oscuro del navegador.
 */
export default function GlobalError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  // `global-error` reemplaza al layout raíz: no hay I18nProvider montado, así
  // que el idioma se resuelve del `lang` del documento ya renderizado.
  const [locale] = useState<Locale>(() =>
    typeof document === 'undefined' ? 'es' : resolveLocale(document.documentElement.lang),
  );

  useEffect(() => {
    // El digest es el identificador que Next también deja en el log del servidor.
    console.error('[app] error no controlado', { digest: error.digest });
  }, [error]);

  return (
    <html lang="es">
      <body
        style={{
          margin: 0,
          background: 'Canvas',
          color: 'CanvasText',
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        }}
      >
        <main style={{ maxWidth: 480, margin: '0 auto', padding: '18vh 24px', textAlign: 'center' }}>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 600 }}>
            {translate(locale, 'error.globalTitle')}
          </h1>
          <p style={{ marginTop: 12, fontSize: 14, lineHeight: 1.6, opacity: 0.75 }}>
            {translate(locale, 'error.globalBody')}
          </p>
          {error.digest ? (
            <p style={{ marginTop: 8, fontSize: 12, opacity: 0.7 }}>
              {translate(locale, 'error.globalDigest', { digest: error.digest })}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => unstable_retry()}
            style={{
              marginTop: 24,
              padding: '10px 18px',
              borderRadius: 10,
              border: '1px solid currentColor',
              background: 'transparent',
              color: 'inherit',
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            {translate(locale, 'error.globalRetry')}
          </button>
        </main>
      </body>
    </html>
  );
}
