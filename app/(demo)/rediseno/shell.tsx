'use client';

/** Marco de la portada del rediseño: encabezado, pie y barra móvil. */

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MapPin, Search, ShoppingBag, UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { useLang } from './i18n';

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

export function SearchForm({ compact = false }: { compact?: boolean }) {
  const { t } = useLang();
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
        placeholder={compact ? t('Buscar en el barrio') : t('¿Qué necesitas? Prueba «tela»')}
        aria-label={t('Buscar productos')}
        autoComplete="off"
      />
      <button type="submit">{t('Buscar')}</button>
    </form>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { t } = useLang();

  const navLinks = [
    { href: '/rediseno', label: t('El barrio'), active: pathname === '/rediseno' },
    { href: '/', label: t('Buscar'), active: pathname === '/' },
    {
      href: '/libro-de-reclamaciones',
      label: t('Reclamaciones'),
      active: pathname.startsWith('/libro-de-reclamaciones'),
    },
  ];

  return (
    <div className="rd-root">
      <div className="rd-ribbon">
        <span>{t('Rediseño · El Mapa del Barrio')}</span>
        <span className="rd-ribbon-note">{t('Catálogo real · Lima, Perú')}</span>
      </div>

      <header className="rd-header">
        <div className="rd-header-inner">
          <Link href="/rediseno" className="rd-logo" aria-label={t('UMANTAI, ir al barrio')}>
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
                <Link href="/kiosk">{t('Kiosco de retiro')}</Link>
              </div>
            </details>
          </nav>

          <div className="rd-header-search">
            <SearchForm compact />
          </div>

          <div className="rd-header-actions">
            <LangToggle />
            <Link href="/cart" id="cart-target" className="rd-cartbtn" aria-label={t('Carrito')}>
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

      <main className="rd-main">{children}</main>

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
            <Link href="/rediseno">{t('El barrio')}</Link>
            <Link href="/">{t('Buscar productos')}</Link>
            <Link href="/cart">{t('Carrito')}</Link>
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
            <Link href="/kiosk">{t('Kiosco de retiro')}</Link>
            <Link href="/legal/privacidad">{t('Privacidad')}</Link>
          </div>
        </div>
        <div className="rd-footer-base">
          <span>{t('© 2026 UMANTAI')}</span>
          <span>{t('Lima, Perú · Precios en soles')}</span>
        </div>
      </footer>

      <nav className="rd-tabbar" aria-label={t('Navegación móvil')}>
        <Link href="/rediseno" className={pathname === '/rediseno' ? 'is-active' : ''}>
          <MapPin size={19} aria-hidden="true" />
          <span>{t('Barrio')}</span>
        </Link>
        <Link href="/" className={pathname === '/' ? 'is-active' : ''}>
          <Search size={19} aria-hidden="true" />
          <span>{t('Buscar')}</span>
        </Link>
        <Link href="/cart" className={pathname.startsWith('/cart') ? 'is-active' : ''}>
          <ShoppingBag size={19} aria-hidden="true" />
          <span>{t('Carrito')}</span>
        </Link>
        <Link href="/cuenta" className={pathname.startsWith('/cuenta') ? 'is-active' : ''}>
          <UserRound size={19} aria-hidden="true" />
          <span>{t('Cuenta')}</span>
        </Link>
      </nav>
    </div>
  );
}
