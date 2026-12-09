'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';

export type DemoWorld = 'vitrina' | 'mapa';

type View = 'search' | 'cart' | 'confirm' | 'pay' | 'code';
type Proof = 'none' | 'picked' | 'sent';

const PRICE = 15;
const SHIPPING = 4.5;
const PICKUP_CODE = '482916';
const EXAMPLE_NUMBER = '999 999 999';

type Product = {
  id: string;
  name: string;
  store: string;
  distance: string;
  price: number;
  unit: string;
};

const PRODUCTS: Product[] = [
  {
    id: 'algodon',
    name: 'Tela de algodón',
    store: 'Telas del Sur',
    distance: '1,2 km',
    price: 15,
    unit: 'metro',
  },
  {
    id: 'lino',
    name: 'Tela de lino',
    store: 'Telas del Sur',
    distance: '1,2 km',
    price: 49.9,
    unit: 'metro',
  },
  {
    id: 'pima',
    name: 'Polo algodón pima',
    store: 'Hilos & Estilo',
    distance: '400 m',
    price: 49.9,
    unit: 'unidad',
  },
];

const STEP_LABELS = ['Buscar', 'Elegir', 'Carrito', 'Pagar', 'Retirar'];

const WORLD_META: Record<DemoWorld, { other: DemoWorld; otherName: string }> = {
  vitrina: { other: 'mapa', otherName: 'El Mapa del Barrio' },
  mapa: { other: 'vitrina', otherName: 'La Vitrina' },
};

function money(value: number) {
  return `S/ ${value.toFixed(2).replace('.', ',')}`;
}

function coachCopy(step: number, view: View, proof: Proof) {
  switch (step) {
    case 0:
      return {
        title: 'Busca lo que necesitas',
        body: 'Escribe «tela» en el buscador y toca Buscar. Puedes escribir de verdad.',
      };
    case 1:
      return {
        title: 'Elige y agrega',
        body: 'Toca «Agregar» en «Tela de algodón · Telas del Sur».',
      };
    case 2:
      return view === 'cart'
        ? {
            title: 'Revisa tu carrito',
            body: 'La cantidad se ajusta con – y +. Cuando esté, toca «Confirmar compra».',
          }
        : {
            title: 'Revisa tu carrito',
            body: 'Toca el carrito para ver lo que llevas.',
          };
    case 3:
      if (view === 'confirm') {
        return {
          title: 'Revisa el pago',
          body: 'Copia el número y paga desde tu app. Cuando esté, toca «Confirmar compra».',
        };
      }
      return proof === 'picked'
        ? {
            title: 'Avisa a la tienda',
            body: 'Toca «Enviar comprobante» para que la tienda revise tu pago.',
          }
        : {
            title: 'Paga y sube tu captura',
            body: 'Toca «Subir captura del pago». Simulamos la captura de Yape.',
          };
    default:
      return {
        title: 'Tu código de retiro',
        body: 'Con este código de 6 dígitos te llevas el pedido en el mostrador.',
      };
  }
}

function CartIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true">
      <path
        d="M3 4h2l2.2 10.2a2 2 0 0 0 2 1.6h6.9a2 2 0 0 0 2-1.5L20 8H6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="9.5" cy="19.5" r="1.5" fill="currentColor" />
      <circle cx="17.5" cy="19.5" r="1.5" fill="currentColor" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="6.5" stroke="currentColor" strokeWidth="2" />
      <path d="m15.5 15.5 4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function StatusBar({ tone = 'light' }: { tone?: 'light' | 'onMetal' | 'dark' }) {
  return (
    <div className={`umd-status is-${tone}`} aria-hidden="true">
      <span className="umd-status-time">9:41</span>
      <span className="umd-status-icons">
        <i className="umd-signal" />
        <i className="umd-wifi" />
        <i className="umd-battery" />
      </span>
    </div>
  );
}

function VitrinaTabs({ active, onCart }: { active: string; onCart?: () => void }) {
  return (
    <nav className="v-tabbar" aria-label="Navegación de la demo">
      <span className={active === 'inicio' ? 'is-active' : ''}>Inicio</span>
      <span>Tienda</span>
      {onCart ? (
        <button
          type="button"
          className={active === 'carrito' ? 'is-active' : ''}
          onClick={onCart}
        >
          Carrito
        </button>
      ) : (
        <span className={active === 'carrito' ? 'is-active' : ''}>Carrito</span>
      )}
      <span>Comercio</span>
    </nav>
  );
}

export default function DemoFlow({ world }: { world: DemoWorld }) {
  const [step, setStep] = useState(0);
  const [view, setView] = useState<View>('search');
  const [query, setQuery] = useState('');
  const [searchDone, setSearchDone] = useState(false);
  const [added, setAdded] = useState(false);
  const [qty, setQty] = useState(1);
  const [proof, setProof] = useState<Proof>('none');
  const [verifying, setVerifying] = useState(false);
  const [copied, setCopied] = useState(false);
  const [nudge, setNudge] = useState('');

  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    if (!nudge) return;
    const id = setTimeout(() => setNudge(''), 5000);
    return () => clearTimeout(id);
  }, [nudge]);

  const subtotal = PRICE * qty;
  const total = subtotal + SHIPPING;
  const cartCount = added ? qty : 0;
  const copy = coachCopy(step, view, proof);
  const other = WORLD_META[world];

  function handleSearch(event: FormEvent) {
    event.preventDefault();
    if (query.trim().length < 2) {
      setNudge('Escribe al menos una palabra, por ejemplo «tela».');
      inputRef.current?.focus();
      return;
    }
    setSearchDone(true);
    setStep(1);
    setNudge('');
  }

  function addProduct(id: string) {
    if (id !== 'algodon') {
      setNudge('En esta demo compramos la Tela de algodón. Toca su botón Agregar.');
      return;
    }
    setAdded(true);
    setQty(1);
    setStep(2);
    setNudge('');
  }

  function editQty(delta: number) {
    setQty((current) => Math.min(5, Math.max(1, current + delta)));
  }

  function openCart() {
    if (!added) {
      setNudge('Tu carrito está vacío: primero agrega la Tela de algodón.');
      return;
    }
    setView('cart');
    setNudge('');
  }

  function openCartFromPay() {
    setProof('none');
    setView('cart');
    setStep(2);
    setNudge('');
  }

  function copyNumber() {
    navigator.clipboard?.writeText(EXAMPLE_NUMBER).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  }

  function sendProof() {
    setProof('sent');
    setVerifying(true);
    timer.current = setTimeout(() => {
      setVerifying(false);
      setView('code');
      setStep(4);
    }, 1400);
  }

  function reset() {
    if (timer.current) clearTimeout(timer.current);
    setStep(0);
    setView('search');
    setQuery('');
    setSearchDone(false);
    setAdded(false);
    setQty(1);
    setProof('none');
    setVerifying(false);
    setCopied(false);
    setNudge('');
    window.setTimeout(() => inputRef.current?.focus(), 60);
  }

  return (
    <main className="umd" data-world={world}>
      <Link href="/rediseno" className="umd-back">
        ← Cambiar de mundo
      </Link>

      <div className="umd-phone">
        <div className="umd-screen">
          {view === 'search' && world === 'vitrina' && (
            <section className="v-stage">
              <Image
                className="v-photo"
                src="/demo/vitrina-bg.jpg"
                alt=""
                fill
                sizes="390px"
                priority
              />
              <div className="v-glass" aria-hidden="true" />

              <header className="v-bar">
                <span className="v-brand">UMANTAI</span>
                <button
                  type="button"
                  className={`v-cart${step === 2 ? ' is-guided' : ''}`}
                  onClick={openCart}
                  aria-label={`Carrito, ${cartCount} unidades`}
                >
                  <CartIcon />
                  <span className="v-cart-badge">{cartCount} u</span>
                </button>
              </header>

              <form
                className={`v-search${step === 0 ? ' is-guided' : ''}`}
                onSubmit={handleSearch}
              >
                <input
                  ref={inputRef}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="tela"
                  aria-label="Buscar productos"
                  autoComplete="off"
                />
                <button type="submit" aria-label="Buscar">
                  <SearchIcon />
                </button>
              </form>

              {!searchDone ? (
                <div className="v-glass-tags">
                  <span className="v-glass-tag v-open">Abierto</span>
                  <span className="v-glass-tag">Telas del Sur</span>
                  <p className="v-glass-hint">
                    Escribe lo que buscas y la vitrina te muestra lo que hay.
                  </p>
                </div>
              ) : (
                <div className="v-shelf">
                  <p className="v-count">{PRODUCTS.length} resultados cerca</p>
                  {PRODUCTS.map((product) => {
                    const isAdded = added && product.id === 'algodon';
                    const guided = step === 1 && product.id === 'algodon';
                    return (
                      <article className="v-paper" key={product.id}>
                        <h3>
                          {product.name} <span>/</span>
                        </h3>
                        <p>
                          {product.store} · {product.distance} · {money(product.price)}
                        </p>
                        <div className="v-paper-foot">
                          <span className="v-stock">
                            {product.id === 'algodon' ? 'Hay stock' : 'Últimas unidades'}
                          </span>
                          <button
                            type="button"
                            className={`v-chip${isAdded ? ' is-added' : ''}${
                              guided ? ' is-guided' : ''
                            }`}
                            onClick={() => addProduct(product.id)}
                            disabled={isAdded}
                          >
                            {isAdded ? 'Agregado ✓' : 'Agregar'}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              <nav className="v-nav" aria-label="Navegación de la demo">
                <span>Inicio</span>
                <span>Tienda</span>
                <button
                  type="button"
                  className={step === 2 ? 'is-guided' : ''}
                  onClick={openCart}
                >
                  Carrito
                </button>
                <span>Comercio</span>
              </nav>
            </section>
          )}

          {view === 'search' && world === 'mapa' && (
            <section className="m-stage">
              <Image
                className="m-photo"
                src="/demo/mapa-bg.jpg"
                alt=""
                fill
                sizes="390px"
                priority
              />
              <header className="m-head">
                <span className="m-brand">UMANTAI</span>
                <button
                  type="button"
                  className={`m-cart${step === 2 ? ' is-guided' : ''}`}
                  onClick={openCart}
                >
                  Carrito · {cartCount}
                </button>
              </header>

              <form className={`m-search${step === 0 ? ' is-guided' : ''}`} onSubmit={handleSearch}>
                <input
                  ref={inputRef}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="tela"
                  aria-label="Buscar productos"
                  autoComplete="off"
                />
                <button type="submit">Buscar</button>
              </form>

              {searchDone && (
                <div className="m-labels" aria-hidden="true">
                  <span className="m-label m-label-1">
                    <b>Tela de algodón</b>
                    <i>Telas del Sur</i>
                    <em>1,2 km · S/ 15,00</em>
                  </span>
                  <span className="m-label m-label-2">
                    <b>Tela de lino</b>
                    <i>Telas del Sur</i>
                    <em>1,2 km · S/ 49,90</em>
                  </span>
                  <span className="m-label m-label-3">
                    <b>Polo pima</b>
                    <i>Hilos &amp; Estilo</i>
                    <em>400 m · S/ 49,90</em>
                  </span>
                  <span className="m-pin" />
                </div>
              )}

              <div className={`m-sheet${searchDone ? ' is-open' : ''}`}>
                {!searchDone ? (
                  <div className="m-prompt">
                    <span className="m-sheet-icon" aria-hidden="true">
                      ◎
                    </span>
                    <p className="m-prompt-title">¿Qué necesitas hoy?</p>
                    <p>Busca un producto y te mostramos las tiendas más cercanas que lo tienen.</p>
                  </div>
                ) : (
                  <>
                    <div className="m-sheet-head">
                      <span className="m-sheet-icon" aria-hidden="true">
                        ◎
                      </span>
                      <h2>{PRODUCTS.length} resultados cerca</h2>
                      <span>Tela · 2 km</span>
                    </div>

                    {added ? (
                      <div className="m-selected">
                        <div className="m-selected-line">
                          <b>Tela de algodón</b>
                          <span>{money(PRICE)}</span>
                        </div>
                        <p className="m-selected-meta">Telas del Sur · 1,2 km · 1 metro</p>
                        <button type="button" className="m-selected-state" disabled>
                          Agregado ▾
                        </button>
                        <button type="button" className="m-cartrow" onClick={openCart}>
                          <span>Carrito · {qty}</span>
                          <b>{money(subtotal)}</b>
                        </button>
                      </div>
                    ) : (
                      <ul className="m-results">
                        {PRODUCTS.map((product) => {
                          const guided = step === 1 && product.id === 'algodon';
                          return (
                            <li className="m-result" key={product.id}>
                              <div className="m-result-body">
                                <h3>{product.name}</h3>
                                <p>
                                  {product.store} · {product.distance} · {money(product.price)}
                                </p>
                              </div>
                              <button
                                type="button"
                                className={`m-add${guided ? ' is-guided' : ''}`}
                                onClick={() => addProduct(product.id)}
                              >
                                Agregar
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </>
                )}
              </div>
            </section>
          )}

          {view === 'cart' && world === 'vitrina' && (
            <section className="d-view">
              <Image className="d-bg" src="/demo/vitrina-bg.jpg" alt="" fill sizes="390px" />
              <div className="v-glass" aria-hidden="true" />
              <StatusBar tone="light" />
              <header className="d-top">
                <button type="button" onClick={() => setView('search')} aria-label="Volver">
                  ←
                </button>
                <span className="d-top-brand">UMANTAI</span>
                <span />
              </header>
              <div className="d-scroll">
                <h2 className="v-title">Tu carrito</h2>
                <p className="v-sub">Telas del Sur · retiro en tienda</p>

                <div className="v-paper v-paper-wide">
                  <p className="v-line">
                    Tela de algodón <b>{money(subtotal)}</b>
                  </p>
                  <div className="v-qtyline">
                    <button type="button" onClick={() => editQty(-1)} aria-label="Quitar uno">
                      –
                    </button>
                    <span>{qty} m</span>
                    <button type="button" onClick={() => editQty(1)} aria-label="Agregar uno">
                      +
                    </button>
                  </div>
                </div>

                <div className="v-paper v-paper-small">
                  <p>
                    Subtotal <span>{money(subtotal)}</span>
                  </p>
                  <p>
                    Retiro en tienda <span>{money(SHIPPING)}</span>
                  </p>
                  <p className="v-total">
                    Total <span>{money(total)}</span>
                  </p>
                </div>

                <div className="v-form">
                  <label>
                    Tu nombre
                    <input defaultValue="Ana Quispe" readOnly />
                  </label>
                  <label>
                    Tu correo
                    <input defaultValue="ana@correo.pe" readOnly />
                  </label>
                  <button
                    type="button"
                    className={`v-confirm${step === 2 ? ' is-guided' : ''}`}
                    onClick={() => {
                      setView('confirm');
                      setStep(3);
                      setNudge('');
                    }}
                  >
                    Confirmar compra
                  </button>
                  <p className="v-tiny">Guardamos tus artículos 30 minutos</p>
                </div>
              </div>
              <VitrinaTabs active="carrito" onCart={openCart} />
            </section>
          )}

          {view === 'cart' && world === 'mapa' && (
            <section className="d-view m-page">
              <div className="m-wash" aria-hidden="true" />
              <header className="m-topbar">
                <button type="button" onClick={() => setView('search')} aria-label="Volver">
                  ←
                </button>
                <span>UMANTAI</span>
                <span />
              </header>
              <div className="d-scroll">
                <h2 className="m-title">Tu carrito</h2>
                <p className="m-sub">Telas del Sur · 1,2 km</p>

                <div className="m-cartlines">
                  <div>
                    <span>
                      Tela de algodón <b>{money(subtotal)}</b>
                    </span>
                    <span className="m-qty">
                      <button type="button" onClick={() => editQty(-1)} aria-label="Quitar uno">
                        –
                      </button>
                      <b>{qty}</b>
                      <button type="button" onClick={() => editQty(1)} aria-label="Agregar uno">
                        +
                      </button>
                    </span>
                  </div>
                  <div>
                    <span>Envío · retiro en tienda</span>
                    <b>{money(SHIPPING)}</b>
                  </div>
                </div>

                <div className="m-formcard">
                  <label>
                    Tu nombre
                    <input defaultValue="Ana Quispe" readOnly />
                  </label>
                  <label>
                    Tu correo
                    <input defaultValue="ana@correo.pe" readOnly />
                  </label>
                  <div className="m-totals">
                    <span>Subtotal {money(subtotal)}</span>
                    <b>Total {money(total)}</b>
                  </div>
                  <button
                    type="button"
                    className={`m-cta${step === 2 ? ' is-guided' : ''}`}
                    onClick={() => {
                      setView('confirm');
                      setStep(3);
                      setNudge('');
                    }}
                  >
                    Confirmar compra
                  </button>
                  <p className="m-tiny">Guardamos tus artículos 30 minutos</p>
                </div>
              </div>
            </section>
          )}

          {view === 'confirm' && world === 'vitrina' && (
            <section className="d-view v-buyview">
              <Image className="d-bg" src="/demo/vitrina-bg.jpg" alt="" fill sizes="390px" />
              <div className="v-glass" aria-hidden="true" />
              <StatusBar tone="light" />
              <header className="d-top v-navy">
                <button
                  type="button"
                  onClick={() => {
                    setView('cart');
                    setStep(2);
                  }}
                  aria-label="Volver"
                >
                  ←
                </button>
                <span className="d-top-brand">UMANTAI</span>
                <span />
              </header>

              <div className="d-scroll">
                <h2 className="v-title">Confirmar compra</h2>
                <p className="v-sub">Telas del Sur · 1,2 km</p>

                <div className="v-paper v-paycard">
                  <p className="v-pay-title">PAGO</p>
                  <div className="v-payrows">
                    <button type="button" className="v-payrow" onClick={copyNumber}>
                      <span>
                        Yape / <b>{EXAMPLE_NUMBER}</b>
                      </span>
                      <em>{copied ? 'Copiado' : 'Copiar'}</em>
                    </button>
                    <button type="button" className="v-payrow" onClick={copyNumber}>
                      <span>
                        Plin / <b>{EXAMPLE_NUMBER}</b>
                      </span>
                      <em>{copied ? 'Copiado' : 'Copiar'}</em>
                    </button>
                  </div>
                  <p className="v-payhint">
                    Copia el número y paga desde tu app. <em>Número de ejemplo.</em>
                  </p>
                </div>

                <div className="v-paper v-paper-small v-resumencard">
                  <p>
                    {qty} producto{qty > 1 ? 's' : ''} <span>{money(subtotal)}</span>
                  </p>
                  <p className="v-total">
                    Total <span>{money(total)}</span>
                  </p>
                  <button
                    type="button"
                    className="v-confirm"
                    onClick={() => {
                      setView('pay');
                      setStep(3);
                      setNudge('');
                    }}
                  >
                    Confirmar compra
                  </button>
                  <p className="v-tiny">Guardamos tu pedido · 29:41</p>
                </div>
              </div>
              <VitrinaTabs active="carrito" onCart={openCartFromPay} />
            </section>
          )}

          {view === 'confirm' && world === 'mapa' && (
            <section className="d-view m-page m-confirmview">
              <div className="m-apples-strip" aria-hidden="true">
                <Image src="/demo/mapa-apples.jpg" alt="" fill sizes="390px" />
              </div>
              <div className="d-scroll">
                <div className="m-confirmcard">
                  <h2 className="m-confirm-title">Confirmar compra</h2>
                  <p className="m-sub">Telas del Sur · 1,2 km</p>

                  <div className="m-payblock">
                    <div className="m-payhead">
                      <span>PAGO</span>
                      <span aria-hidden="true">×</span>
                    </div>
                    <button type="button" className="m-payrow" onClick={copyNumber}>
                      <span>
                        Yape / <b>{EXAMPLE_NUMBER}</b>
                      </span>
                      <em>{copied ? 'Copiado' : 'Copiar'}</em>
                    </button>
                    <button type="button" className="m-payrow" onClick={copyNumber}>
                      <span>
                        Plin / <b>{EXAMPLE_NUMBER}</b>
                      </span>
                      <em>{copied ? 'Copiado' : 'Copiar'}</em>
                    </button>
                    <p className="m-copyhint">
                      Copia el número y paga desde tu app. <em>Número de ejemplo.</em>
                    </p>
                  </div>

                  <div className="m-resumen">
                    <h3>Resumen</h3>
                    <p>
                      {qty} producto{qty > 1 ? 's' : ''} <b>{money(subtotal)}</b>
                    </p>
                    <p>
                      Envío · retiro en tienda <b>{money(SHIPPING)}</b>
                    </p>
                    <p className="m-resumen-total">
                      Total <b>{money(total)}</b>
                    </p>
                  </div>

                  <div className="m-timer">
                    <span aria-hidden="true">◷</span> Guardamos tu pedido · 29:41
                  </div>

                  <button
                    type="button"
                    className="m-cta"
                    onClick={() => {
                      setView('pay');
                      setStep(3);
                      setNudge('');
                    }}
                  >
                    Confirmar compra
                  </button>
                </div>
              </div>
            </section>
          )}

          {view === 'pay' && world === 'vitrina' && (
            <section className="d-view v-proofview">
              <Image className="d-bg" src="/demo/vitrina-bg.jpg" alt="" fill sizes="390px" />
              <div className="v-glass" aria-hidden="true" />
              <StatusBar tone="light" />
              <header className="d-top">
                <button
                  type="button"
                  onClick={() => {
                    setView('confirm');
                    setProof('none');
                    setStep(3);
                  }}
                  aria-label="Volver"
                >
                  ←
                </button>
                <span className="d-top-brand">UMANTAI</span>
                <span className="v-seal">
                  Pendiente
                  <br />
                  de pago
                </span>
              </header>

              <div className="d-scroll">
                <h2 className="v-title v-left">Pedido #A7K2</h2>
                <p className="v-sub v-left">Telas del Sur · retiro en tienda</p>

                <div className="v-paper v-pay">
                  <p className="v-pay-title">PAGO</p>
                  <p>
                    Yape / <b>{EXAMPLE_NUMBER}</b>
                  </p>
                  <p>
                    Plin / <b>{EXAMPLE_NUMBER}</b> <span className="v-copy">Copiar</span>
                  </p>
                  <p className="v-copied">Cop. Copiado</p>
                </div>

                {proof === 'none' && (
                  <button
                    type="button"
                    className={`v-white${step === 3 ? ' is-guided' : ''}`}
                    onClick={() => {
                      setProof('picked');
                      setNudge('');
                    }}
                  >
                    Subir captura del pago
                  </button>
                )}

                <p className="v-hint">
                  Adjunta una captura del pago (JPG o PNG, máximo 2 MB).{' '}
                  <em>Número de ejemplo.</em>
                </p>

                {proof !== 'none' && (
                  <div className="v-upload">
                    <div className="v-proofshot" aria-hidden="true">
                      <span className="v-proofshot-top">Yape</span>
                      <span className="v-proofshot-ok">✓</span>
                      <b>{money(total)}</b>
                      <span className="v-proofshot-meta">Pago exitoso · 12:41</span>
                    </div>
                    <p>{proof === 'sent' ? 'Comprobante enviado' : 'Captura lista'}</p>
                  </div>
                )}

                {proof === 'picked' && (
                  <button
                    type="button"
                    className={`v-white${step === 3 ? ' is-guided' : ''}`}
                    onClick={sendProof}
                  >
                    Enviar comprobante
                  </button>
                )}

                {proof !== 'none' && (
                  <div className="v-band">
                    <p>
                      <span>✓</span>{' '}
                      {proof === 'sent' ? 'Comprobante recibido.' : 'Comprobante listo.'}
                    </p>
                    <p>
                      <span>✓</span>{' '}
                      {proof === 'sent'
                        ? 'La tienda está revisando tu pago.'
                        : 'Envíalo para que la tienda lo revise.'}
                    </p>
                  </div>
                )}

                {verifying && <p className="v-verifying">Revisando tu pago…</p>}

                <div className="v-summary">
                  <p>
                    {qty} producto{qty > 1 ? 's' : ''}
                  </p>
                  <p>
                    Total <b>{money(total)}</b>
                  </p>
                </div>
              </div>
              <VitrinaTabs active="carrito" onCart={openCartFromPay} />
              <div className="v-countdown">Guardamos tu pedido · 27:12</div>
            </section>
          )}

          {view === 'pay' && world === 'mapa' && (
            <section className="d-view m-page m-proofview">
              <header className="m-head m-head-pay">
                <span className="m-brand">UMANTAI</span>
                <span className="m-gold">Pendiente de pago</span>
              </header>
              <div className="d-scroll">
                <div className="m-ordercard">
                  <h2>Pedido #A7K2</h2>
                  <p>Telas del Sur · 1,2 km</p>

                  <div className="m-payblock">
                    <div className="m-payhead">
                      <span>PAGO</span>
                      <span aria-hidden="true">×</span>
                    </div>
                    <button type="button" className="m-payrow" onClick={copyNumber}>
                      <span>
                        Yape / <b>{EXAMPLE_NUMBER}</b>
                      </span>
                      <em>{copied ? 'Copiado' : 'Copiar'}</em>
                    </button>
                    <button type="button" className="m-payrow" onClick={copyNumber}>
                      <span>
                        Plin / <b>{EXAMPLE_NUMBER}</b>
                      </span>
                      <em>{copied ? 'Copiado' : 'Copiar'}</em>
                    </button>
                    <p className="m-copyhint">
                      Copia el número y paga desde tu app. <em>Número de ejemplo.</em>
                    </p>
                  </div>

                  {proof === 'none' && (
                    <button
                      type="button"
                      className={`m-cta${step === 3 ? ' is-guided' : ''}`}
                      onClick={() => {
                        setProof('picked');
                        setNudge('');
                      }}
                    >
                      Subir captura del pago
                    </button>
                  )}

                  <p className="m-uploadhint">
                    Adjunta una captura del pago (JPG o PNG, máximo 2 MB).
                  </p>

                  {proof !== 'none' && (
                    <div className="m-upload">
                      <p>{proof === 'sent' ? 'Comprobante enviado' : 'Captura lista'}</p>
                      <div className="m-proofshot" aria-hidden="true">
                        <span>Yape</span>
                        <span>✓</span>
                        <b>{money(total)}</b>
                      </div>
                    </div>
                  )}

                  {proof === 'picked' && (
                    <button
                      type="button"
                      className={`m-cta${step === 3 ? ' is-guided' : ''}`}
                      onClick={sendProof}
                    >
                      Enviar comprobante
                    </button>
                  )}

                  {proof !== 'none' && (
                    <div className="m-confirmbox">
                      <span>✓</span>
                      <p>
                        {proof === 'sent'
                          ? 'Comprobante recibido. La tienda está revisando tu pago.'
                          : 'Comprobante listo para enviar.'}
                      </p>
                    </div>
                  )}

                  {verifying && <p className="m-verifying">Revisando tu pago…</p>}

                  <div className="m-paytotals">
                    <p>
                      {qty} producto{qty > 1 ? 's' : ''}
                    </p>
                    <p>
                      Total <b>{money(total)}</b>
                    </p>
                  </div>
                </div>
              </div>
              <div className="m-goldbar">Guardamos tu pedido · 27:12</div>
            </section>
          )}

          {view === 'code' && world === 'vitrina' && (
            <section className="d-view v-codeview">
              <Image className="d-bg" src="/demo/vitrina-bg.jpg" alt="" fill sizes="390px" />
              <div className="v-glass" aria-hidden="true" />
              <StatusBar tone="onMetal" />
              <header className="v-code-top">
                <span className="v-code-back" />
                <span className="d-top-brand">UMANTAI</span>
                <span className="v-seal v-seal-green">
                  Listo
                  <br />
                  para recoger
                </span>
              </header>

              <div className="d-scroll d-code-scroll">
                <div className="v-ticket">
                  <span className="v-ticket-stamp">UMANTAI</span>
                  <p className="v-ticket-kicker">Tu código de retiro</p>
                  <p className="v-code-digits">
                    {PICKUP_CODE.split('').map((digit) => (
                      <span key={digit}>{digit}</span>
                    ))}
                  </p>
                  <p className="v-ticket-copy">
                    Muéstralo en el mostrador para llevarte tu pedido.
                  </p>
                  <dl className="v-receipt">
                    <div>
                      <dt>Retira en</dt>
                      <dd>Telas del Sur · 1,2 km</dd>
                    </div>
                    <div>
                      <dt>Código válido hasta</dt>
                      <dd>16 dic · 19:50</dd>
                    </div>
                    <div>
                      <dt>Pedido</dt>
                      <dd>#A7K2 · {money(total)}</dd>
                    </div>
                    <div>
                      <dt>Estado</dt>
                      <dd>Pagado · en preparación</dd>
                    </div>
                  </dl>
                </div>

                <button type="button" className="v-white" onClick={reset}>
                  Volver a empezar
                </button>
                <Link className="d-ghost" href={`/rediseno/${other.other}`}>
                  Ver {other.otherName} →
                </Link>
              </div>
              <VitrinaTabs active="carrito" />
            </section>
          )}

          {view === 'code' && world === 'mapa' && (
            <section className="d-view m-page m-code">
              <Image
                className="m-apples-photo"
                src="/demo/mapa-apples.jpg"
                alt=""
                fill
                sizes="390px"
                priority
              />
              <StatusBar tone="dark" />
              <header className="m-head m-head-code">
                <span className="m-brand">UMANTAI</span>
                <span className="m-green">Listo para recoger</span>
              </header>

              <div className="d-scroll d-code-scroll">
                <div className="m-ticket">
                  <p className="m-kicker">Tu código de retiro</p>
                  <p className="m-code-digits">
                    {PICKUP_CODE.split('').map((digit) => (
                      <span key={digit}>{digit}</span>
                    ))}
                  </p>
                  <p className="m-ticket-copy">
                    Muéstralo en el mostrador para llevarte tu pedido.
                  </p>
                  <dl className="m-receipt">
                    <div>
                      <dt>Retira en</dt>
                      <dd>Telas del Sur · 1,2 km</dd>
                    </div>
                    <div>
                      <dt>Código válido hasta</dt>
                      <dd>16 dic · 19:50</dd>
                    </div>
                    <div>
                      <dt>Pedido</dt>
                      <dd>#A7K2 · {money(total)}</dd>
                    </div>
                    <div>
                      <dt>Estado</dt>
                      <dd>Pagado · en preparación</dd>
                    </div>
                  </dl>
                </div>

                <button type="button" className="m-cta" onClick={reset}>
                  Volver a empezar
                </button>
                <Link className="d-ghost" href={`/rediseno/${other.other}`}>
                  Ver {other.otherName} →
                </Link>
              </div>
            </section>
          )}
        </div>
      </div>

      <aside className="umd-coach" aria-live="polite">
        <div className="coach-top">
          <span>
            Paso {step + 1} de 5 · {STEP_LABELS[step]}
          </span>
          <Link href="/rediseno">Cambiar mundo</Link>
        </div>
        <h2>{copy.title}</h2>
        <p>{copy.body}</p>
        {nudge && <p className="coach-nudge">{nudge}</p>}

        <div className="coach-dots" aria-hidden="true">
          {STEP_LABELS.map((label, index) => (
            <span key={label} className={index <= step ? 'is-done' : ''} />
          ))}
        </div>

        <div className="coach-actions">
          {step === 0 && (
            <button
              type="button"
              onClick={() => {
                setQuery('tela');
                inputRef.current?.focus();
              }}
            >
              Escribir «tela» por mí
            </button>
          )}
          <button type="button" onClick={reset}>
            Reiniciar
          </button>
        </div>
      </aside>
    </main>
  );
}
