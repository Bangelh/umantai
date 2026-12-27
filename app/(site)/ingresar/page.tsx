/**
 * /ingresar — una sola identidad para clientes y comerciantes.
 *
 * No hay dos formularios ni dos tablas de usuarios: quien se registra puede
 * comprar y, más adelante, crear una tienda (`/vender`) con la misma cuenta.
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthForm } from './AuthForm';
import { getCurrentUser } from '@/lib/current-user.server';
import { isPlatformAdminUser } from '@/lib/platform-admin.server';
import { getTranslator } from '@/lib/i18n/server';
import { safeInternalPath } from '@/lib/safe-redirect';
import { currentPath } from '@/lib/current-path.server';
import { isRedisenoPath, REDISENO_PREFIX, withinRediseno } from '@/lib/rediseno-paths';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return {
    title: t('nav.login'),
    description: t('home.subtitle'),
    robots: { index: false, follow: false },
  };
}

interface PageProps {
  searchParams: Promise<{ next?: string | string[]; mode?: string | string[] }>;
}

export default async function LoginPage({ searchParams }: PageProps) {
  const { t } = await getTranslator();
  const user = await getCurrentUser();
  const { next, mode } = await searchParams;
  const requested = safeInternalPath(next);
  // Si el visitante entró desde el rediseño, el destino también se queda ahí:
  // `/rediseno/ingresar?next=/cart` vuelve a `/rediseno/cart`.
  const inside = isRedisenoPath(await currentPath('/ingresar'));
  const destination = inside && !isRedisenoPath(requested) ? withinRediseno(requested) : requested;
  const requestedMode = Array.isArray(mode) ? mode[0] : mode;
  const initialMode = requestedMode === 'register' ? ('register' as const) : ('login' as const);
  // Quien llega desde el panel del comercio necesita saber por qué se le pide
  // la cuenta: el mismo formulario sirve para comprar.
  const innerDestination = destination.startsWith(REDISENO_PREFIX)
    ? destination.slice(REDISENO_PREFIX.length)
    : destination;
  const merchantGate = innerDestination.startsWith('/negocio');

  if (user) {
    if (await isPlatformAdminUser({ id: user.id, email: user.email })) {
      redirect(inside ? withinRediseno('/admin') : '/admin');
    }
    redirect(destination);
  }

  return (
    <main className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-5 py-10">
      <div className="rounded-3xl border border-border bg-surface p-6 sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight">
          {initialMode === 'register' ? t('auth.registerTab') : t('nav.login')}
        </h1>
        <p className="mt-1 text-sm text-secondary">
          {merchantGate ? t('merchant.loginGate') : t('auth.guest')}
        </p>
        <AuthForm next={destination} initialMode={initialMode} />
      </div>

      <p className="mt-5 text-center text-xs text-muted">
        <Link href="/legal/terminos" className="underline underline-offset-2 hover:text-primary">
          {t('legal.terms')}
        </Link>{' '}
        ·{' '}
        <Link href="/legal/privacidad" className="underline underline-offset-2 hover:text-primary">
          {t('legal.privacy')}
        </Link>
      </p>
    </main>
  );
}
