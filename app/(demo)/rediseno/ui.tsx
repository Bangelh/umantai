'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MapPin, Search, ShoppingBag, UserRound } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  DEMO_COMPLAINTS,
  DEMO_MOVEMENTS,
  DEMO_ORDERS,
  DEMO_PRODUCTS,
  DEMO_PROFILE,
  DEMO_STORES,
  ORDER_STATUS,
  makeComplaintCode,
  makeOrderCode,
  makePickupCode,
  money,
  slugify,
  type CartLine,
  type Complaint,
  type InventoryMovement,
  type MerchantSettings,
  type Order,
  type OrderStatus,
  type PaymentMethod,
  type Product,
  type Profile,
  type Store,
} from './mock';
import { localizeProduct, localizeStore, useLang } from './i18n';

type ToastTone = 'info' | 'success' | 'warning';

type Cart = { storeSlug: string; lines: CartLine[] };

type DemoState = {
  products: Product[];
  orders: Order[];
  complaints: Complaint[];
  movements: InventoryMovement[];
  stores: Store[];
  profile: Profile | null;
  cart: Cart;
  settings: MerchantSettings;
};

type PlaceOrderInput = {
  name: string;
  email: string;
  phone: string;
  document: string;
  note: string;
  method: PaymentMethod;
  proof: string | null;
};

type ComplaintInput = {
  kind: 'reclamo' | 'queja';
  name: string;
  document: string;
  email: string;
  phone: string;
  item: string;
  amount: number | null;
  detail: string;
  request: string;
};

type DemoContextValue = DemoState & {
  ready: boolean;
  cartCount: number;
  cartTotal: number;
  cartStore: Store | null;
  cartDetailed: Array<{ product: Product; qty: number }>;
  addToCart: (productId: number, qty?: number) => 'ok' | 'conflict' | 'out';
  setQuantity: (productId: number, qty: number) => void;
  removeLine: (productId: number) => void;
  clearCart: () => void;
  confirmSwitch: () => void;
  cancelSwitch: () => void;
  conflictProduct: Product | null;
  placeOrder: (input: PlaceOrderInput) => Order;
  updateOrder: (code: string, patch: Partial<Order>) => void;
  addProduct: (input: Omit<Product, 'id' | 'slug' | 'sold'>) => void;
  updateProduct: (id: number, patch: Partial<Product>) => void;
  adjustStock: (id: number, delta: number, reason: string) => void;
  updateStore: (slug: string, patch: Partial<Store>) => void;
  updateSettings: (patch: Partial<MerchantSettings>) => void;
  signIn: (email: string, name?: string) => void;
  signOut: () => void;
  updateProfile: (patch: Partial<Profile>) => void;
  addComplaint: (input: ComplaintInput) => Complaint;
  respondComplaint: (code: string, response: string) => void;
  notify: (message: string, tone?: ToastTone) => void;
};

const STORAGE_KEY = 'umantai:rediseno:v1';

const EMPTY_CART: Cart = { storeSlug: '', lines: [] };

const DEFAULT_STATE: DemoState = {
  products: DEMO_PRODUCTS,
  orders: DEMO_ORDERS,
  complaints: DEMO_COMPLAINTS,
  movements: DEMO_MOVEMENTS,
  stores: DEMO_STORES,
  profile: null,
  cart: EMPTY_CART,
  settings: { notifications: true, autoAccept: false, paused: false },
};

const DemoContext = createContext<DemoContextValue | null>(null);

export function useDemo(): DemoContextValue {
  const value = useContext(DemoContext);
  if (!value) throw new Error('useDemo debe usarse dentro de <DemoProvider>');
  return value;
}

function readSaved(): DemoState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DemoState>;
    if (!Array.isArray(parsed.products) || !Array.isArray(parsed.orders)) return null;
    return {
      ...DEFAULT_STATE,
      ...parsed,
      cart: parsed.cart && Array.isArray(parsed.cart.lines) ? parsed.cart : EMPTY_CART,
      settings: { ...DEFAULT_STATE.settings, ...parsed.settings },
    };
  } catch {
    return null;
  }
}

export function DemoProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DemoState>(DEFAULT_STATE);
  const [ready, setReady] = useState(false);
  const [conflict, setConflict] = useState<{ productId: number; qty: number } | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: ToastTone } | null>(null);
  const stateRef = useRef<DemoState>(DEFAULT_STATE);

  /**
   * Toda mutación se persiste en el mismo instante. Con un efecto de guardado
   * se perdía el pedido recién creado: `placeOrder` y el `router.push` al
   * seguimiento ocurren en el mismo evento, antes de que el efecto alcance a
   * escribir en localStorage. El panel del comercio abría el estado anterior.
   */
  const commit = useCallback((updater: (current: DemoState) => DemoState) => {
    const next = updater(stateRef.current);
    stateRef.current = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* almacenamiento lleno o bloqueado: la demo sigue en memoria */
    }
    setState(next);
  }, []);

  useEffect(() => {
    // La lectura del navegador se aplaza un tick: el HTML del servidor y el
    // primer render del cliente deben coincidir para no romper la hidratación.
    const id = window.setTimeout(() => {
      const saved = readSaved();
      if (saved) {
        stateRef.current = saved;
        setState(saved);
      }
      setReady(true);
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const notify = useCallback((message: string, tone: ToastTone = 'info') => {
    setToast({ message, tone });
  }, []);

  const { lang, t, tf } = useLang();
  const products = useMemo(
    () => state.products.map((product) => localizeProduct(product, lang)),
    [state.products, lang],
  );
  const stores = useMemo(
    () => state.stores.map((store) => localizeStore(store, lang)),
    [state.stores, lang],
  );

  const findProduct = useCallback(
    (id: number) => products.find((product) => product.id === id) ?? null,
    [products],
  );

  const cartDetailed = useMemo(
    () =>
      state.cart.lines
        .map((line) => {
          const product = products.find((item) => item.id === line.productId);
          return product ? { product, qty: line.qty } : null;
        })
        .filter((item): item is { product: Product; qty: number } => item !== null),
    [state.cart, products],
  );

  const cartCount = cartDetailed.reduce((sum, item) => sum + item.qty, 0);
  const cartTotal = cartDetailed.reduce((sum, item) => sum + item.qty * item.product.price, 0);
  const cartStore = stores.find((store) => store.slug === state.cart.storeSlug) ?? null;
  const conflictProduct = conflict ? findProduct(conflict.productId) : null;

  const addToCart = useCallback(
    (productId: number, qty = 1): 'ok' | 'conflict' | 'out' => {
      const product = state.products.find((item) => item.id === productId);
      if (!product || product.stock <= 0 || !product.visible) return 'out';
      if (state.cart.storeSlug && state.cart.storeSlug !== product.storeSlug && state.cart.lines.length > 0) {
        setConflict({ productId, qty });
        return 'conflict';
      }
      commit((current) => {
        const sameStore = current.cart.storeSlug === product.storeSlug;
        const lines = sameStore ? current.cart.lines : [];
        const existing = lines.find((line) => line.productId === productId);
        const nextLines = existing
          ? lines.map((line) =>
              line.productId === productId
                ? { ...line, qty: Math.min(product.stock, line.qty + qty) }
                : line,
            )
          : [...lines, { productId, qty: Math.min(product.stock, qty) }];
        return { ...current, cart: { storeSlug: product.storeSlug, lines: nextLines } };
      });
      setToast({
        message: tf('{name} se agregó al carrito.', {
          name: localizeProduct(product, lang).name,
        }),
        tone: 'success',
      });
      return 'ok';
    },
    [commit, lang, state.cart, state.products, tf],
  );

  const setQuantity = useCallback((productId: number, qty: number) => {
    commit((current) => {
      const product = current.products.find((item) => item.id === productId);
      const max = product ? product.stock : 99;
      const safe = Math.max(1, Math.min(max, qty));
      return {
        ...current,
        cart: {
          ...current.cart,
          lines: current.cart.lines.map((line) =>
            line.productId === productId ? { ...line, qty: safe } : line,
          ),
        },
      };
    });
  }, [commit]);

  const removeLine = useCallback((productId: number) => {
    commit((current) => {
      const lines = current.cart.lines.filter((line) => line.productId !== productId);
      return {
        ...current,
        cart: lines.length === 0 ? EMPTY_CART : { ...current.cart, lines },
      };
    });
  }, [commit]);

  const clearCart = useCallback(() => {
    commit((current) => ({ ...current, cart: EMPTY_CART }));
  }, [commit]);

  const confirmSwitch = useCallback(() => {
    if (!conflict) return;
    const product = state.products.find((item) => item.id === conflict.productId);
    if (!product) return;
    commit((current) => ({
      ...current,
      cart: {
        storeSlug: product.storeSlug,
        lines: [{ productId: product.id, qty: Math.min(product.stock, conflict.qty) }],
      },
    }));
    setConflict(null);
    const storeName =
      state.stores.find((store) => store.slug === product.storeSlug)?.name ??
      product.storeSlug.replace(/-/g, ' ');
    setToast({ message: tf('Carrito cambiado a {store}.', { store: storeName }), tone: 'info' });
  }, [commit, conflict, state.products, state.stores, tf]);

  const cancelSwitch = useCallback(() => setConflict(null), []);

  const placeOrder = useCallback(
    (input: PlaceOrderInput): Order => {
      const store = state.stores.find((item) => item.slug === state.cart.storeSlug);
      const items = state.cart.lines
        .map((line) => {
          const product = state.products.find((item) => item.id === line.productId);
          if (!product) return null;
          return {
            productId: product.id,
            name: product.name,
            qty: line.qty,
            price: product.price,
            unit: product.unit,
          };
        })
        .filter((item): item is Order['items'][number] => item !== null);

      const subtotal = items.reduce((sum, item) => sum + item.qty * item.price, 0);
      const order: Order = {
        code: makeOrderCode(),
        storeSlug: state.cart.storeSlug || 'telas-del-sur',
        customer: {
          name: input.name,
          email: input.email,
          phone: input.phone,
          document: input.document,
        },
        items,
        subtotal,
        total: subtotal,
        method: input.method,
        status: 'pago_en_revision',
        cashDecision: input.method === 'Efectivo' ? 'pendiente' : undefined,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        pickupCode: makePickupCode(),
        proof: input.proof,
        note: input.note,
      };
      void store;

      commit((current) => {
        const nextProducts = current.products.map((product) => {
          const sold = items.find((item) => item.productId === product.id);
          return sold ? { ...product, stock: Math.max(0, product.stock - sold.qty) } : product;
        });
        const nextMovements: InventoryMovement[] = items.map((item, index) => ({
          id: `MV-${1042 + index}`,
          productId: item.productId,
          delta: -item.qty,
          reason: `Pedido ${order.code}`,
          at: order.createdAt,
        }));
        return {
          ...current,
          products: nextProducts,
          orders: [order, ...current.orders],
          movements: [...nextMovements, ...current.movements],
          cart: EMPTY_CART,
        };
      });

      return order;
    },
    [commit, state.cart, state.products, state.stores],
  );

  const updateOrder = useCallback((code: string, patch: Partial<Order>) => {
    commit((current) => ({
      ...current,
      orders: current.orders.map((order) => (order.code === code ? { ...order, ...patch } : order)),
    }));
  }, [commit]);

  const addProduct = useCallback((input: Omit<Product, 'id' | 'slug' | 'sold'>) => {
    commit((current) => {
      const id = Math.max(0, ...current.products.map((product) => product.id)) + 1;
      const product: Product = {
        ...input,
        id,
        slug: `${slugify(input.name)}-${id}`,
        sold: 0,
      };
      return { ...current, products: [product, ...current.products] };
    });
  }, [commit]);

  const updateProduct = useCallback((id: number, patch: Partial<Product>) => {
    commit((current) => ({
      ...current,
      products: current.products.map((product) =>
        product.id === id ? { ...product, ...patch } : product,
      ),
    }));
  }, [commit]);

  const adjustStock = useCallback((id: number, delta: number, reason: string) => {
    commit((current) => {
      const product = current.products.find((item) => item.id === id);
      if (!product) return current;
      const nextStock = Math.max(0, product.stock + delta);
      const movement: InventoryMovement = {
        id: `MV-${Math.floor(1000 + Math.random() * 8999)}`,
        productId: id,
        delta: nextStock - product.stock,
        reason,
        at: new Date().toISOString(),
      };
      return {
        ...current,
        products: current.products.map((item) =>
          item.id === id ? { ...item, stock: nextStock } : item,
        ),
        movements: [movement, ...current.movements],
      };
    });
  }, [commit]);

  const updateStore = useCallback((slug: string, patch: Partial<Store>) => {
    commit((current) => ({
      ...current,
      stores: current.stores.map((store) => (store.slug === slug ? { ...store, ...patch } : store)),
    }));
  }, [commit]);

  const updateSettings = useCallback((patch: Partial<MerchantSettings>) => {
    commit((current) => ({ ...current, settings: { ...current.settings, ...patch } }));
  }, [commit]);

  const signIn = useCallback((email: string, name?: string) => {
    commit((current) => ({
      ...current,
      profile: {
        ...DEMO_PROFILE,
        email: email || DEMO_PROFILE.email,
        name: name || DEMO_PROFILE.name,
        verified: true,
      },
    }));
  }, [commit]);

  const signOut = useCallback(() => {
    commit((current) => ({ ...current, profile: null }));
  }, [commit]);

  const updateProfile = useCallback((patch: Partial<Profile>) => {
    commit((current) =>
      current.profile ? { ...current, profile: { ...current.profile, ...patch } } : current,
    );
  }, [commit]);

  const addComplaint = useCallback((input: ComplaintInput): Complaint => {
    const complaint: Complaint = {
      ...input,
      code: makeComplaintCode(input.kind, 99 + Math.floor(Math.random() * 900)),
      status: 'recibido',
      createdAt: new Date().toISOString(),
      dueAt: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString(),
      response: null,
    };
    commit((current) => ({ ...current, complaints: [complaint, ...current.complaints] }));
    return complaint;
  }, [commit]);

  const respondComplaint = useCallback((code: string, response: string) => {
    commit((current) => ({
      ...current,
      complaints: current.complaints.map((complaint) =>
        complaint.code === code
          ? { ...complaint, response, status: 'respondido' as const }
          : complaint,
      ),
    }));
  }, [commit]);

  const value: DemoContextValue = {
    ...state,
    products,
    stores,
    ready,
    cartCount,
    cartTotal,
    cartStore,
    cartDetailed,
    addToCart,
    setQuantity,
    removeLine,
    clearCart,
    confirmSwitch,
    cancelSwitch,
    conflictProduct,
    placeOrder,
    updateOrder,
    addProduct,
    updateProduct,
    adjustStock,
    updateStore,
    updateSettings,
    signIn,
    signOut,
    updateProfile,
    addComplaint,
    respondComplaint,
    notify,
  };

  return (
    <DemoContext.Provider value={value}>
      {!ready ? (
        <div className="rd-boot" role="status" aria-live="polite">
          <span className="rd-boot-mark" aria-hidden="true">◎</span>
          <p>{t('Cargando el barrio…')}</p>
        </div>
      ) : (
        children
      )}
      {ready && conflictProduct && (
        <div className="rd-modal-backdrop" role="presentation">
          <div className="rd-modal rd-modal-small" role="dialog" aria-modal="true" aria-labelledby="rd-conflict-title">
            <p className="rd-kicker">{t('Un carrito por tienda')}</p>
            <h2 id="rd-conflict-title">{t('Tu carrito es de otra tienda')}</h2>
            <p className="rd-muted">
              {conflictProduct.name}{' '}
              {t('se vende en')}{' '}
              <b>{state.stores.find((store) => store.slug === conflictProduct.storeSlug)?.name}</b>.{' '}
              {t('Si continúas, vaciamos lo que llevas de')}{' '}
              <b>{cartStore?.name ?? t('la tienda anterior')}</b>.
            </p>
            <div className="rd-modal-actions">
              <button type="button" className="rd-btn rd-btn-ink" onClick={confirmSwitch}>
                {t('Cambiar de tienda')}
              </button>
              <button type="button" className="rd-btn rd-btn-ghost" onClick={cancelSwitch}>
                {t('Mantener carrito')}
              </button>
            </div>
          </div>
        </div>
      )}
      {ready && toast && (
        <div className={`rd-toast is-${toast.tone}`} role="status" aria-live="polite">
          {toast.message}
        </div>
      )}
    </DemoContext.Provider>
  );
}

const BARE_ROUTES = ['/rediseno/vitrina', '/rediseno/mapa', '/rediseno/kiosco'];

function isBare(pathname: string): boolean {
  return BARE_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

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

export function SearchForm({ initial = '', compact = false }: { initial?: string; compact?: boolean }) {
  const { t } = useLang();
  return (
    <form
      className={compact ? 'rd-search is-compact' : 'rd-search'}
      action="/rediseno/buscar"
      method="get"
      role="search"
    >
      <Search aria-hidden="true" size={compact ? 16 : 19} />
      <input
        type="search"
        name="q"
        defaultValue={initial}
        placeholder={compact ? t('Buscar en el barrio') : t('¿Qué necesitas? Prueba «tela»')}
        aria-label={t('Buscar productos')}
        autoComplete="off"
      />
      <button type="submit">{t('Buscar')}</button>
    </form>
  );
}

export function StatusPill({ tone, children }: { tone: 'gold' | 'blue' | 'green' | 'muted' | 'red'; children: ReactNode }) {
  return <span className={`rd-pill is-${tone}`}>{children}</span>;
}

export function OrderStatusPill({ status }: { status: OrderStatus }) {
  const { t } = useLang();
  const meta = ORDER_STATUS[status];
  return <StatusPill tone={meta.tone}>{t(meta.label)}</StatusPill>;
}

export function PageIntro({
  kicker,
  title,
  sub,
  aside,
}: {
  kicker: string;
  title: string;
  sub?: string;
  aside?: ReactNode;
}) {
  return (
    <header className="rd-pageintro">
      <div>
        <p className="rd-kicker">{kicker}</p>
        <h1>{title}</h1>
        {sub && <p className="rd-pageintro-sub">{sub}</p>}
      </div>
      {aside && <div className="rd-pageintro-aside">{aside}</div>}
    </header>
  );
}

export function Money({ value, className }: { value: number; className?: string }) {
  return <span className={className}>{money(value)}</span>;
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { cartCount, profile, ready } = useDemo();
  const { t } = useLang();

  if (isBare(pathname)) return <>{children}</>;

  const navLinks = [
    { href: '/rediseno', label: t('El barrio'), active: pathname === '/rediseno' },
    { href: '/rediseno/buscar', label: t('Buscar'), active: pathname.startsWith('/rediseno/buscar') },
    {
      href: '/rediseno/reclamaciones',
      label: t('Reclamaciones'),
      active: pathname.startsWith('/rediseno/reclamaciones'),
    },
  ];

  return (
    <div className="rd-root">
      <div className="rd-ribbon">
        <span>{t('Rediseño · El Mapa del Barrio')}</span>
        <span className="rd-ribbon-note">{t('Tiendas reales · pedidos simulados.')}</span>
        <Link href="/rediseno/mapa">{t('Ver el recorrido guiado →')}</Link>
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
                <Link href="/rediseno/negocio">{t('Panel del comercio')}</Link>
                <Link href="/rediseno/admin">{t('Panel de plataforma')}</Link>
                <Link href="/rediseno/kiosco">{t('Kiosco de retiro')}</Link>
              </div>
            </details>
          </nav>

          <div className="rd-header-search">
            <SearchForm compact />
          </div>

          <div className="rd-header-actions">
            <LangToggle />
            <Link
              href="/rediseno/carrito"
              id="cart-target"
              className="rd-cartbtn"
              aria-label={t('Carrito')}
            >
              <ShoppingBag size={18} aria-hidden="true" />
              <span>{t('Carrito')}</span>
              {ready && cartCount > 0 && <b className="rd-cartcount">{cartCount}</b>}
            </Link>
            <Link href={profile ? '/rediseno/cuenta' : '/rediseno/ingresar'} className="rd-accountbtn">
              <UserRound size={18} aria-hidden="true" />
              <span>{profile ? profile.name.split(' ')[0] : t('Entrar')}</span>
            </Link>
            <Link href="/rediseno/vender" className="rd-btn rd-btn-ink rd-header-cta">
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
              {t(
                'Comprar en la tienda de tu barrio, pagar por Yape o Plin y recoger el mismo día.',
              )}
            </p>
            <p className="rd-footer-demo">
              {t('Maqueta de rediseño. Ningún pedido se envía a una tienda real.')}
            </p>
            <LangToggle />
          </div>
          <div>
            <p className="rd-footer-title">{t('Comprar')}</p>
            <Link href="/rediseno">{t('El barrio')}</Link>
            <Link href="/rediseno/buscar">{t('Buscar productos')}</Link>
            <Link href="/rediseno/carrito">{t('Carrito')}</Link>
            <Link href="/rediseno/cuenta">{t('Mi cuenta')}</Link>
          </div>
          <div>
            <p className="rd-footer-title">{t('Comercios')}</p>
            <Link href="/rediseno/vender">{t('Vender en UMANTAI')}</Link>
            <Link href="/rediseno/vender#planes">{t('Planes')}</Link>
            <Link href="/rediseno/negocio">{t('Panel del comercio')}</Link>
            <Link href="/rediseno/admin">{t('Panel de plataforma')}</Link>
          </div>
          <div>
            <p className="rd-footer-title">{t('Ayuda')}</p>
            <Link href="/rediseno/reclamaciones">{t('Libro de reclamaciones')}</Link>
            <Link href="/rediseno/contacto">{t('Contacto')}</Link>
            <Link href="/rediseno/kiosco">{t('Kiosco de retiro')}</Link>
            <Link href="/rediseno/mapa">{t('Recorrido guiado')}</Link>
          </div>
        </div>
        <div className="rd-footer-base">
          <span>{t('© 2026 UMANTAI · Demo de rediseño')}</span>
          <span>{t('Lima, Perú · Precios en soles')}</span>
        </div>
      </footer>

      <nav className="rd-tabbar" aria-label={t('Navegación móvil')}>
        <Link href="/rediseno" className={pathname === '/rediseno' ? 'is-active' : ''}>
          <MapPin size={19} aria-hidden="true" />
          <span>{t('Barrio')}</span>
        </Link>
        <Link href="/rediseno/buscar" className={pathname.startsWith('/rediseno/buscar') ? 'is-active' : ''}>
          <Search size={19} aria-hidden="true" />
          <span>{t('Buscar')}</span>
        </Link>
        <Link href="/rediseno/carrito" className={pathname.startsWith('/rediseno/carrito') ? 'is-active' : ''}>
          <ShoppingBag size={19} aria-hidden="true" />
          <span>{t('Carrito')}{ready && cartCount > 0 ? ` · ${cartCount}` : ''}</span>
        </Link>
        <Link href="/rediseno/cuenta" className={pathname.startsWith('/rediseno/cuenta') ? 'is-active' : ''}>
          <UserRound size={19} aria-hidden="true" />
          <span>{t('Cuenta')}</span>
        </Link>
      </nav>
    </div>
  );
}
