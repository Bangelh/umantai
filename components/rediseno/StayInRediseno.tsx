'use client';

/**
 * Mantiene la navegación dentro de `/rediseno`.
 *
 * Las pantallas reales tienen enlaces a `/cart`, `/[tienda]`, etc. Este escucha
 * intercepta esos clics en fase de captura (antes de que Next navegue) y los
 * manda a `/rediseno/...`. Proxy se encarga de servir la pantalla real.
 */

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';

const PREFIX = '/rediseno';

function shouldKeep(href: string): boolean {
  if (!href.startsWith('/') || href.startsWith('//')) return false;
  if (href === PREFIX || href.startsWith(`${PREFIX}/`) || href.startsWith(`${PREFIX}?`)) return false;
  if (href.startsWith('/api/') || href.startsWith('/_next/')) return false;
  return true;
}

export function StayInRediseno() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!pathname.startsWith(PREFIX)) return;

    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target as Element | null;
      const anchor = target?.closest?.('a');
      if (!anchor) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;

      const href = anchor.getAttribute('href');
      if (!href || !shouldKeep(href)) return;

      event.preventDefault();
      event.stopPropagation();
      router.push(`${PREFIX}${href}`);
    };

    const onSubmit = (event: SubmitEvent) => {
      const form = event.target as HTMLFormElement | null;
      if (!form) return;
      const method = (form.getAttribute('method') ?? 'get').toLowerCase();
      if (method !== 'get') return;
      const action = form.getAttribute('action') ?? pathname;
      if (!shouldKeep(action)) return;
      form.setAttribute('action', `${PREFIX}${action}`);
    };

    document.addEventListener('click', onClick, true);
    document.addEventListener('submit', onSubmit, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('submit', onSubmit, true);
    };
  }, [pathname, router]);

  return null;
}
