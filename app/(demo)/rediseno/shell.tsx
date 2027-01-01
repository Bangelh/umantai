'use client';

/**
 * Marco del rediseño: encabezado, pie y barra móvil.
 *
 * Lo usan la portada (`/rediseno`) y todas las pantallas reales que se sirven
 * bajo `/rediseno/...`, así que los enlaces son explícitos: funcionan incluso
 * antes de que se hidrate el interceptor de clics.
 */

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MapPin, Search, ShoppingBag, UserRound } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useLang } from './i18n';
import { InstallAppButton } from '@/components/rediseno/InstallAppButton';

export function LangToggle() {
  const { lang, setLang } = useLang();
  return (
    <div className="rd-lang" role="group" aria-label="Idioma / Language">
      <button
        type="button"
        className={`rd-chip${lang === 'es' ? ' is-active' : ''}`}
        aria-pressed={lang === 'es'}
        onClick={() => setLang('es')}
      >
        ES
      </button>
      <button
        type="button"
        className={`rd-chip${lang === 'en' ? ' is-active' : ''}`}
        aria-pressed={lang === 'en'}
        onClick={() => setLang('en')}
      >
        EN
      </button>
    </div>
  );
}

const SEARCH_EXAMPLES = ['tela', 'arroz', 'polo', 'martillo', 'zapato', 'yogur'];

export function SearchForm({ compact = false }: { compact?: boolean }) {
  const { t } = useLang();
  const [exampleIndex, setExampleIndex] = useState(0);
  useEffect(() => {
    if (compact) return;
    const timer = window.setInterval(
      () => setExampleIndex((index) => (index + 1) % SEARCH_EXAMPLES.length),
      3000,
    );
    return () => window.clearInterval(timer);
  }, [compact]);
  const base = t('¿Qué necesitas? Prueba «tela»');
  const placeholder = compact ? t('Buscar') : base.replace('tela', SEARCH_EXAMPLES[exampleIndex]);
  return (
    <form
      className={compact ? 'rd-search is-compact' : 'rd-search'}
      action="/"
      method="get"
      role="search"
    >
      <Search aria-hidden="true" size={compact ? 16 : 19} />
      <input
        type="search"
        name="q"
        placeholder={placeholder}
        aria-label={t('Buscar productos')}
        autoComplete="off"
      />
      <button type="submit">{t('Buscar')}</button>
    </form>
  );
}

export function AppShell({
  children,
  contentElement: Content = 'main',
}: {
  children: ReactNode;
  /**
   * Las pantallas reales del sitio ya traen su propio `<main>`: ahí el marco usa
   * un `div` para no anidar dos hitos de navegación.
   */
  contentElement?: 'main' | 'div';
}) {
  const pathname = usePathname();
  const { t, lang } = useLang();
  const cartHref = lang === 'en' ? '/cart' : '/carrito';

  const inArea = (base: string) => pathname === base || pathname.startsWith(`${base}/`);
  const inCart = inArea('/carrito') || inArea('/cart');

  const navLinks = [
    {
      href: '/',
      label: t('El barrio'),
      active: pathname === '/',
    },
    { href: '/#tiendas', label: t('Buscar'), active: false },
    {
      href: '/libro-de-reclamaciones',
      label: t('Reclamaciones'),
      active: inArea('/libro-de-reclamaciones'),
    },
  ];

  return (
    <div className="rd-root" data-theme="light">
      <header className="rd-header">
        <div className="rd-header-inner">
          <Link href="/" className="rd-logo" aria-label={t('UMANTAI, ir al barrio')}>
            <span className="rd-logo-mark">
              <MapPin size={17} aria-hidden="true" />
            </span>
            <span className="rd-logo-text">
              UMANTAI
              <small>{t('mapa del barrio')}</small>
            </span>
          </Link>

          <nav className="rd-nav" aria-label={t('Navegación principal')}>
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={`rd-nav-link${link.active ? ' is-active' : ''}`}
                aria-current={link.active ? 'page' : undefined}
              >
                {link.label}
              </Link>
            ))}
            <details className="rd-menu">
              <summary className="rd-nav-link">{t('Paneles')}</summary>
              <div className="rd-menu-panel">
                <Link href="/negocio">{t('Panel del comercio')}</Link>
                <Link href="/admin">{t('Panel de plataforma')}</Link>
                <Link href="/admin/kiosco">{t('Kiosco de retiro')}</Link>
              </div>
            </details>
          </nav>

          <div className="rd-header-search">
            <SearchForm compact />
          </div>

          <div className="rd-header-actions">
            <LangToggle />
            <Link href={cartHref} id="cart-target" className="rd-cartbtn" aria-label={t('Carrito')}>
              <ShoppingBag size={18} aria-hidden="true" />
              <span>{t('Carrito')}</span>
            </Link>
            <Link href="/cuenta" className="rd-accountbtn">
              <UserRound size={18} aria-hidden="true" />
              <span>{t('Mi cuenta')}</span>
            </Link>
            <Link href="/vender" className="rd-btn rd-btn-ink rd-header-cta">
              {t('Vender')}
            </Link>
          </div>
        </div>
      </header>

      <Content className="rd-main">{children}</Content>

      <footer className="rd-footer">
        <div className="rd-footer-grid">
          <div className="rd-footer-brand">
            <span className="rd-logo-text">
              UMANTAI
              <small>mapa del barrio</small>
            </span>
            <p>
              {t('Comprar en la tienda de tu barrio, pagar por Yape o Plin y recoger el mismo día.')}
            </p>
            <LangToggle />
          </div>
          <div>
            <p className="rd-footer-title">{t('Comprar')}</p>
            <Link href="/">{t('El barrio')}</Link>
            <Link href="/#tiendas">{t('Buscar productos')}</Link>
            <Link href={cartHref}>{t('Carrito')}</Link>
            <Link href="/cuenta">{t('Mi cuenta')}</Link>
          </div>
          <div>
            <p className="rd-footer-title">{t('Comercios')}</p>
            <Link href="/vender">{t('Vender en UMANTAI')}</Link>
            <Link href="/vender">{t('Planes')}</Link>
            <Link href="/negocio">{t('Panel del comercio')}</Link>
            <Link href="/admin">{t('Panel de plataforma')}</Link>
          </div>
          <div>
            <p className="rd-footer-title">{t('Ayuda')}</p>
            <Link href="/libro-de-reclamaciones">{t('Libro de reclamaciones')}</Link>
            <Link href="/contacto">{t('Contacto')}</Link>
            <Link href="/admin/kiosco">{t('Kiosco de retiro')}</Link>
            <Link href="/legal/privacidad">{t('Privacidad')}</Link>
          </div>
        </div>
        <div className="rd-footer-base">
          <span>{t('© 2026 UMANTAI')}</span>
          <InstallAppButton />
          <span>{t('Máncora, Perú · Precios en soles')}</span>
        </div>
      </footer>

      <nav className="rd-tabbar" aria-label={t('Navegación móvil')}>
        <Link
          href="/"
          className={pathname === '/' ? 'is-active' : ''}
        >
          <MapPin size={19} aria-hidden="true" />
          <span>{t('Barrio')}</span>
        </Link>
        <Link href="/#tiendas">
          <Search size={19} aria-hidden="true" />
          <span>{t('Buscar')}</span>
        </Link>
        <Link href={cartHref} className={inCart ? 'is-active' : ''}>
          <ShoppingBag size={19} aria-hidden="true" />
          <span>{t('Carrito')}</span>
        </Link>
        <Link href="/cuenta" className={inArea('/cuenta') ? 'is-active' : ''}>
          <UserRound size={19} aria-hidden="true" />
          <span>{t('Cuenta')}</span>
        </Link>
      </nav>
    </div>
  );
}
