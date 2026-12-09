'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';

export type DemoWorld = 'vitrina' | 'mapa';

type View = 'search' | 'cart' | 'pay' | 'code';
type Proof = 'none' | 'picked' | 'sent';

const PRICE = 15;
const SHIPPING = 4.5;
const PICKUP_CODE = '482916';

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
        body: 'Toca AGREGAR en «Tela de algodón · Telas del Sur».',
      };
    case 2:
      return view === 'cart'
        ? {
            title: 'Revisa tu carrito',
            body: 'La cantidad se ajusta con – y +. Cuando esté, toca «Confirmar compra».',
          }
        : {
            title: 'Revisa tu carrito',
            body: 'Toca el carrito de arriba para ver lo que llevas.',
          };
    case 3:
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
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
      <path
        d="M3 4h2l2.2 10.2a2 2 0 0 0 2 1.6h6.9a2 2 0 0 0 2-1.5L20 8H6"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="9.5" cy="19.5" r="1.5" fill="currentColor" />
      <circle cx="17.5" cy="19.5" r="1.5" fill="currentColor" />
    </svg>
  );
}

function PageBar({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <header className="d-pagebar">
      <button type="button" onClick={onBack} aria-label="Volver">
        ←
      </button>
      <h2>{title}</h2>
      <span aria-hidden="true" />
    </header>
  );
}

function MapArt() {
  return (
    <svg
      className="m-art"
      viewBox="0 0 390 844"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <g fill="#fffdf6" stroke="#3a5590" strokeWidth="1.3" strokeLinejoin="round" opacity="0.9">
        <rect x="-20" y="54" width="150" height="176" rx="4" />
        <rect x="214" y="38" width="196" height="196" rx="4" />
        <rect x="-20" y="276" width="136" height="220" rx="4" />
        <rect x="214" y="268" width="200" height="228" rx="4" />
        <rect x="-20" y="606" width="146" height="200" rx="4" />
        <rect x="210" y="604" width="210" height="220" rx="4" />
      </g>
      <g fill="none" stroke="#3a5590" strokeWidth="1.1" opacity="0.55">
        <path d="M12 104h98v70H12zM236 84h58v54h-58zM304 150h64v46h-64zM8 318h88v96H8z" />
        <path d="M236 310h66v84h-66zM318 312h62v56h-62zM20 654h92v88H20zM244 652h70v92h-70z" />
        <path d="M330 668h58v62h-58z" />
      </g>
      <g stroke="#3a5590" strokeWidth="1.2" opacity="0.6" fill="none">
        <path d="M24 82h76M248 62h60M314 128h52M18 300h70M250 292h52M330 290h40" />
        <path d="M26 212h66M250 208h56M24 520h112M256 500h84" />
      </g>
      <g stroke="#3a5590" strokeWidth="1.1" opacity="0.45" strokeDasharray="7 9" fill="none">
        <path d="M164 0v844M0 554h390" />
      </g>
      <g opacity="0.65">
        <g fill="#f3ecd8" stroke="#3a5590" strokeWidth="1.2">
          <circle cx="86" cy="486" r="17" />
          <circle cx="330" cy="566" r="15" />
          <circle cx="250" cy="750" r="16" />
          <circle cx="60" cy="760" r="14" />
        </g>
        <g stroke="#3a5590" strokeWidth="1.2">
          <path d="M86 503v14M330 581v13M250 766v12M60 774v12" />
        </g>
      </g>
      <g fill="#fffdf6" stroke="#3a5590" strokeWidth="1.1" opacity="0.75">
        <rect x="272" y="504" width="34" height="34" rx="3" />
        <path d="M272 512h34M280 504v-8h18v8" fill="none" />
      </g>
    </svg>
  );
}

function CodeArt() {
  return (
    <svg className="d-apples" viewBox="0 0 390 600" aria-hidden="true">
      <g fill="none" stroke="#2f4f92" strokeWidth="1.4" opacity="0.4">
        <circle cx="52" cy="80" r="26" />
        <circle cx="76" cy="86" r="22" />
        <path d="M62 50c4-12 2-18-2-24M62 78c-8-8-16-8-22-4M64 78c8-8 16-8 22-4" />
        <circle cx="330" cy="520" r="26" />
        <circle cx="306" cy="528" r="22" />
        <path d="M318 490c-4-12-2-18 2-24M318 518c-8-8-16-8-22-4M316 518c8-8 16-8 22-4" />
        <path d="M20 240c22-14 44-14 66 0M304 180c20-12 40-12 60 0" />
      </g>
    </svg>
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
      setNudge('En esta demo compramos la Tela de algodón. Toca su AGREGAR.');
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
    setNudge('');
    window.setTimeout(() => inputRef.current?.focus(), 60);
  }

  const productButton = (product: Product) => {
    const isAdded = added && product.id === 'algodon';
    const guided = step === 1 && product.id === 'algodon' && view === 'search';
    return (
      <button
        type="button"
        className={`d-add${isAdded ? ' is-added' : ''}${guided ? ' is-guided' : ''}`}
        onClick={() => addProduct(product.id)}
        disabled={isAdded}
      >
        {isAdded ? 'Agregado ✓' : 'Agregar'}
      </button>
    );
  };

  return (
    <main className="umd" data-world={world}>
      <Link href="/rediseno" className="umd-back">
        ← Cambiar de mundo
      </Link>

      <div className="umd-phone">
        <div className="umd-screen">
          {view === 'search' && world === 'vitrina' && (
            <section className="v-stage">
              <div className="v-streaks" aria-hidden="true" />
              <header className="v-head">
                <span className="v-brand">UMANTAI</span>
                <button
                  type="button"
                  className={`v-cart${step === 2 && view === 'search' ? ' is-guided' : ''}`}
                  onClick={openCart}
                  aria-label={`Carrito, ${cartCount} artículos`}
                >
                  <CartIcon />
                  <span className="v-badge">{cartCount}</span>
                </button>
              </header>

              <form className={`v-search${step === 0 ? ' is-guided' : ''}`} onSubmit={handleSearch}>
                <input
                  ref={inputRef}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="¿Qué buscas hoy?"
                  aria-label="Buscar productos"
                  autoComplete="off"
                />
                <button type="submit">Buscar</button>
              </form>

              {!searchDone ? (
                <div className="v-empty">
                  <p className="v-empty-title">Abarrotes, telas, ferretería…</p>
                  <p className="v-empty-copy">Lo que buscas está en la vitrina de tu barrio.</p>
                </div>
              ) : (
                <div className="v-shelf">
                  <p className="v-results">{PRODUCTS.length} resultados cerca</p>
                  {PRODUCTS.map((product) => (
                    <article className="v-label" key={product.id}>
                      <span className="v-tape" aria-hidden="true" />
                      <div className="v-label-head">
                        <h3>{product.name}</h3>
                        <span className="v-price">{money(product.price)}</span>
                      </div>
                      <p className="v-label-meta">
                        {product.store} · {product.distance} · por {product.unit}
                      </p>
                      <div className="v-label-foot">
                        <span>{product.id === 'algodon' ? 'Hay stock' : 'Últimas unidades'}</span>
                        {productButton(product)}
                      </div>
                    </article>
                  ))}
                </div>
              )}

              <div className="v-counter" aria-hidden="true" />
            </section>
          )}

          {view === 'search' && world === 'mapa' && (
            <section className="m-stage">
              <MapArt />
              <header className="m-head">
                <span className="m-brand">UMANTAI</span>
                <button
                  type="button"
                  className={`m-cart${step === 2 && view === 'search' ? ' is-guided' : ''}`}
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
                  placeholder="Busca en tu barrio"
                  aria-label="Buscar productos"
                  autoComplete="off"
                />
                <button type="submit">Buscar</button>
              </form>

              {searchDone && (
                <div className="m-pins" aria-hidden="true">
                  <span className="m-pin m-pin-1">1</span>
                  <span className="m-pin m-pin-2">2</span>
                  <span className="m-pin m-pin-3">3</span>
                </div>
              )}

              <div className={`m-sheet${searchDone ? ' is-open' : ''}`}>
                {!searchDone ? (
                  <div className="m-prompt">
                    <p className="m-prompt-title">¿Qué necesitas hoy?</p>
                    <p>
                      Busca un producto y te mostramos las tiendas más cercanas que lo tienen.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="m-sheet-head">
                      <h2>{PRODUCTS.length} resultados cerca</h2>
                      <span>Tela · 2 km</span>
                    </div>
                    <ul className="m-results">
                      {PRODUCTS.map((product, index) => (
                        <li className="m-result" key={product.id}>
                          <span className="m-num">{index + 1}</span>
                          <div className="m-result-body">
                            <h3>{product.name}</h3>
                            <p>
                              {product.store} · {product.distance}
                            </p>
                          </div>
                          <div className="m-result-side">
                            <b>{money(product.price)}</b>
                            {productButton(product)}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            </section>
          )}

          {view === 'cart' && (
            <section className="d-view">
              <PageBar
                title="Tu carrito"
                onBack={() => {
                  setView('search');
                }}
              />
              <div className="d-scroll">
                <p className="d-store">Telas del Sur · 1,2 km</p>

                <article className="d-lineitem">
                  <div className="d-thumb" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </div>
                  <div className="d-lineitem-body">
                    <h3>Tela de algodón</h3>
                    <p>{money(PRICE)} por metro</p>
                    <div className="d-qty">
                      <button type="button" onClick={() => editQty(-1)} aria-label="Quitar uno">
                        –
                      </button>
                      <span>{qty}</span>
                      <button type="button" onClick={() => editQty(1)} aria-label="Agregar uno">
                        +
                      </button>
                    </div>
                  </div>
                  <b className="d-lineitem-total">{money(subtotal)}</b>
                </article>

                <dl className="d-lines">
                  <div>
                    <dt>Subtotal</dt>
                    <dd>{money(subtotal)}</dd>
                  </div>
                  <div>
                    <dt>Envío</dt>
                    <dd>{money(SHIPPING)}</dd>
                  </div>
                  <div className="d-total-row">
                    <dt>Total</dt>
                    <dd>{money(total)}</dd>
                  </div>
                </dl>

                <p className="d-note">
                  Reservamos tus artículos por 15 minutos después de confirmar el pedido.
                </p>

                <button
                  type="button"
                  className={`d-cta${step === 2 ? ' is-guided' : ''}`}
                  onClick={() => {
                    setView('pay');
                    setStep(3);
                    setNudge('');
                  }}
                >
                  Confirmar compra
                </button>
              </div>
            </section>
          )}

          {view === 'pay' && (
            <section className="d-view">
              <PageBar
                title="Paga a la tienda"
                onBack={() => {
                  setView('cart');
                  setStep(2);
                  setProof('none');
                }}
              />
              <div className="d-scroll">
                <p className="d-kicker">PAGO</p>

                <div className="d-paycard">
                  <button type="button" className="d-method is-selected">
                    <span>Yape</span>
                    <b>999 999 999</b>
                    <em>Copiar</em>
                  </button>
                  <button type="button" className="d-method">
                    <span>Plin</span>
                    <b>999 999 999</b>
                    <em>Copiar</em>
                  </button>
                  <p className="d-small">
                    Paga por Yape o Plin directo a la tienda y sube aquí la captura.{' '}
                    <span className="d-example">Número de ejemplo.</span>
                  </p>
                </div>

                <div className="d-summary">
                  <div>
                    <span>Productos ({qty})</span>
                    <b>{money(subtotal)}</b>
                  </div>
                  <div>
                    <span>Envío</span>
                    <b>{money(SHIPPING)}</b>
                  </div>
                  <div className="d-total-row">
                    <span>Total</span>
                    <b>{money(total)}</b>
                  </div>
                </div>

                {proof === 'none' && (
                  <button
                    type="button"
                    className={`d-cta${step === 3 ? ' is-guided' : ''}`}
                    onClick={() => {
                      setProof('picked');
                      setNudge('');
                    }}
                  >
                    Subir captura del pago
                  </button>
                )}

                {proof !== 'none' && (
                  <div className="d-proof">
                    <div className="d-shot" aria-hidden="true">
                      <span className="d-shot-app">Yape</span>
                      <span className="d-shot-ok">✓</span>
                      <span className="d-shot-amount">{money(total)}</span>
                      <span className="d-shot-time">12:41</span>
                    </div>
                    <p>{proof === 'sent' ? 'Comprobante enviado.' : 'Captura lista para enviar.'}</p>
                  </div>
                )}

                {proof === 'picked' && (
                  <button
                    type="button"
                    className={`d-cta${step === 3 ? ' is-guided' : ''}`}
                    onClick={sendProof}
                  >
                    Enviar comprobante
                  </button>
                )}

                {proof === 'sent' && (
                  <p className="d-status">
                    {verifying ? 'Revisando tu pago…' : 'Pago confirmado por la tienda.'}
                  </p>
                )}

                <p className="d-countdown">Tienes 14:58 para completar el pago.</p>
              </div>
            </section>
          )}

          {view === 'code' && (
            <section className="d-view d-code">
              {world === 'mapa' && <CodeArt />}
              <div className="d-scroll d-code-scroll">
                <span className="d-badge">Listo para recoger</span>
                <div className="d-ticket">
                  <p className="d-kicker">TU CÓDIGO DE RETIRO</p>
                  <p className="d-digits">{PICKUP_CODE.split('').join(' ')}</p>
                  <p className="d-code-copy">Muéstralo en el mostrador para llevarte tu pedido.</p>
                  <dl className="d-receipt">
                    <div>
                      <dt>Retira en</dt>
                      <dd>Telas del Sur · 1,2 km</dd>
                    </div>
                    <div>
                      <dt>Pedido</dt>
                      <dd>#A7K2 · {money(total)}</dd>
                    </div>
                    <div>
                      <dt>Estado</dt>
                      <dd>Pagado · 12:41</dd>
                    </div>
                  </dl>
                </div>

                <button type="button" className="d-cta" onClick={reset}>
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
