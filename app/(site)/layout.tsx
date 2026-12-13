import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
/*
 * Piel del rediseño para las pantallas reales servidas bajo `/rediseno`:
 * encabezado, pie y paleta de El Mapa del Barrio. El sitio normal no la usa.
 */
import "@/app/(demo)/rediseno/redesign.css";
import "@/app/(demo)/rediseno/redesign-site.css";
import Link from "next/link";
import { cookies, headers } from "next/headers";
import { Toaster } from "sonner";
import { NavActions } from "./components/NavActions";
import { HeaderNav } from "./components/HeaderNav";
import { RouteChrome } from "./components/RouteChrome";
import { MobileBottomNav } from "./components/MobileBottomNav";
import { StayInRediseno } from "@/components/rediseno/StayInRediseno";
import { LangProvider } from "@/app/(demo)/rediseno/i18n";
import { AppShell } from "@/app/(demo)/rediseno/shell";
import { fraunces, poppins } from "@/app/(demo)/fonts";
import { currentPath } from "@/lib/current-path.server";
import { SiteFooter } from "./components/SiteFooter";
import { AuthLink } from "@/components/brand/AuthLink";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { businessConfig } from "@/config/business";
import { I18nProvider } from "@/components/i18n/I18nProvider";
import { DEFAULT_LOCALE } from "@/lib/i18n/config";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { createTranslator } from "@/lib/i18n";
import { isProductionRuntime } from "@/lib/runtime-environment.server";

/**
 * Staging/preview NUNCA se indexan: evita competir con Producción por las
 * mismas URLs y evita que un catálogo de prueba aparezca en buscadores.
 */
const INDEXABLE = isProductionRuntime();
const SHOW_STAGING_BANNER = !isProductionRuntime();

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const SITE_NAME = businessConfig.name;
const DEFAULT_TITLE = `${SITE_NAME} | Productos y comercios cerca de ti`;
const DEFAULT_DESCRIPTION =
  "Busca productos en las tiendas de UMANTAI: abarrotes, ropa, telas, ferretería y más. Precio, distancia y disponibilidad en una sola lista.";

/**
 * Metadata raíz.
 *
 * `title.template` permite que cada página defina solo su título
 * (`Contacto`, `Privacidad`…) y el layout agregue la marca.
 * `metadataBase` es obligatorio para que Open Graph y canonical resuelvan a
 * URLs absolutas.
 */
export const metadata: Metadata = {
  metadataBase: new URL(businessConfig.siteUrl),
  title: {
    default: DEFAULT_TITLE,
    template: `%s | ${SITE_NAME}`,
  },
  description: DEFAULT_DESCRIPTION,
  applicationName: SITE_NAME,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "es_PE",
    url: "/",
    siteName: SITE_NAME,
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
  },
  robots: {
    index: INDEXABLE,
    follow: INDEXABLE,
    googleBot: { index: INDEXABLE, follow: INDEXABLE },
  },
  icons: {
    icon: "/favicon.ico",
  },
};

export const viewport: Viewport = {
  themeColor: "#0a0a0a",
  colorScheme: "dark light",
  width: "device-width",
  initialScale: 1,
  // La barra inferior y los modales usan env(safe-area-inset-bottom): sin esto
  // el home-indicator de iOS se come el último control.
  viewportFit: "cover",
};

/**
 * Aplica el tema antes del primer paint. Lee la cookie (accesible desde JS a
 * propósito) y cae a localStorage/sistema. Nunca interpola datos del usuario.
 */
const THEME_INIT_SCRIPT = `(function(){try{var m=document.cookie.match(/(?:^|; )umantai_theme=([^;]+)/);var stored=m?decodeURIComponent(m[1]):null;if(stored!=='light'&&stored!=='dark'&&stored!=='system'){stored=window.localStorage.getItem('umantai_theme')||'system';}var dark=window.matchMedia('(prefers-color-scheme: dark)').matches;var resolved=stored==='system'?(dark?'dark':'light'):stored;if(resolved!=='light'&&resolved!=='dark'){resolved='dark';}document.documentElement.dataset.theme=resolved;document.documentElement.style.colorScheme=resolved;}catch(e){}})();`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();
  const t = createTranslator(locale);
  const cookieStore = await cookies();
  // El nonce lo genera `proxy.ts` en cada request; el script de tema lo lleva
  // para que la CSP sin `'unsafe-inline'` lo permita.
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const preferredTheme = cookieStore.get('umantai_theme')?.value;
  const initialTheme =
    preferredTheme === 'light' || preferredTheme === 'dark' ? preferredTheme : 'dark';

  // `/rediseno/...` sirve la pantalla real con el marco del mapa y no con el
  // encabezado y pie del sitio (`proxy.ts` reescribe la ruta). La terminal de
  // retiro se queda sin marco: se usa en una tablet de mostrador.
  const pathname = await currentPath('/');
  const inRediseno = pathname === '/rediseno' || pathname.startsWith('/rediseno/');
  const isKiosk =
    pathname === '/rediseno/kiosco' || pathname === '/rediseno/kiosk';

  const mapTheme = inRediseno && !isKiosk;

  return (
    <html
      lang={locale}
      data-theme={initialTheme}
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${
        mapTheme ? `${poppins.variable} ${fraunces.variable}` : ''
      } h-full antialiased`}
    >
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col bg-background text-primary">
        <StayInRediseno />
        <a href="#contenido" className="skip-link">
          {t('skip.link')}
        </a>

        <I18nProvider
          locale={locale}
          messages={getMessages(locale)}
          fallbackMessages={getMessages(DEFAULT_LOCALE)}
        >
          {mapTheme ? (
            <LangProvider>
              <AppShell contentElement="div">
                <div id="contenido" tabIndex={-1} className="rd-content flex-1 outline-none">
                  {children}
                </div>
              </AppShell>
            </LangProvider>
          ) : (
            <>
          <RouteChrome
            banner={
              SHOW_STAGING_BANNER ? (
                <div
                  role="note"
                  className="border-b border-warning/30 bg-warning/10 px-4 py-2 text-center text-xs font-medium text-warning sm:text-sm"
                >
                  {t('staging.banner')}
                </div>
              ) : null
            }
            header={
              /* Top Navigation */
              <nav aria-label={t('nav.primary')} className="border-b border-border bg-background/80 backdrop-blur sticky top-0 z-50">
                <div className="max-w-7xl mx-auto px-5 sm:px-8 h-20 flex items-center justify-between gap-4">
                  <Link href="/" className="shrink-0" aria-label={t('nav.homeAria')}>
                    <BrandLogo />
                  </Link>
                  <HeaderNav />
                  <div className="flex items-center gap-2 sm:gap-4">
                    <AuthLink />
                    <NavActions />
                  </div>
                </div>
              </nav>
            }
            footer={<SiteFooter />}
          >
            {/* tabIndex -1: el enlace "Saltar al contenido" mueve el foco acá. */}
            <div id="contenido" tabIndex={-1} className="flex-1 outline-none">
              {children}
            </div>
          </RouteChrome>

          {/*
            La barra inferior es `fixed`: sin este espaciador se come el final del
            footer (los enlaces legales quedaban tapados en un celular). Va AL
            FINAL del documento, no como padding del contenido, para no abrir un
            hueco entre el contenido y el footer.
          */}
          <div
            aria-hidden="true"
            className="h-[calc(4rem+env(safe-area-inset-bottom))] lg:hidden"
          />

          <MobileBottomNav />
            </>
          )}
        </I18nProvider>

        <Toaster
          position="top-center"
          richColors
          closeButton
          duration={4000}
          className="font-sans"
        />
      </body>
    </html>
  );
}
