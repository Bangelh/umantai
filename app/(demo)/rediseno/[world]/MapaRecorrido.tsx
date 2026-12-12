'use client';

/**
 * MapaRecorrido — recorrido guiado en un celular, con la interfaz ACTUAL.
 *
 * Antes `/rediseno/mapa` mostraba una maqueta con una foto de fondo y pantallas
 * dibujadas a mano: no se parecía a lo que el visitante ve en el sitio. Ahora el
 * teléfono muestra las mismas pantallas que existen hoy, en tres recorridos:
 *
 *   · Cliente: el mapa real (MapLibre + tiendas de UMANTAI), resultados,
 *     carrito y código de retiro.
 *   · Comercio: el panel de la tienda, el comprobante de pago y el pedido listo.
 *   · Admin: tiendas por aprobar, plan de cada una y resumen de ingresos.
 *
 * Las pantallas del cliente dentro del mapa son el componente `RealMap` real
 * (mismo mapa, mismas tiendas), así que el recorrido no se puede desactualizar
 * de la portada.
 */

import Link from 'next/link';
import { useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Check,
  ChevronLeft,
  Clock,
  MapPin,
  Search,
  ShieldCheck,
  ShoppingBag,
  Store,
  Wallet,
} from 'lucide-react';
import { RealMap } from '../real-map';
import '../recorrido.css';

type Role = 'cliente' | 'comercio' | 'admin';

type StepCopy = { title: string; body: string };

const ROLES: Array<{
  id: Role;
  label: string;
  kicker: string;
  real: string;
  realLabel: string;
  steps: StepCopy[];
}> = [
  {
    id: 'cliente',
    label: 'Cliente',
    kicker: 'Compra en el barrio',
    real: '/rediseno',
    realLabel: 'Ver el mapa real',
    steps: [
      {
        title: 'El mapa del barrio',
        body: 'Es el mapa de verdad, con las tiendas de UMANTAI que tienen stock cerca. Toca «Buscar» para seguir.',
      },
      {
        title: 'Resultados con stock real',
        body: 'Precio, distancia y disponibilidad en una lista. La hoja se levanta sobre el mapa.',
      },
      {
        title: 'Carrito y pago',
        body: 'Retiro en tienda, pago por Yape o Plin. La tienda valida el comprobante.',
      },
      {
        title: 'Código de retiro',
        body: 'Con este código de 6 dígitos el cliente recoge el pedido en el mostrador.',
      },
    ],
  },
  {
    id: 'comercio',
    label: 'Comercio',
    kicker: 'El señor de la tienda',
    real: '/rediseno/negocio',
    realLabel: 'Ver el panel del comercio',
    steps: [
      {
        title: 'Pedidos del día',
        body: 'Telas del Sur entra a su panel y ve los pedidos que llegaron, con su estado.',
      },
      {
        title: 'Revisar el comprobante',
        body: 'El comercio aprueba el pago desde el celular, sin llamar a nadie.',
      },
      {
        title: 'Pedido listo para recoger',
        body: 'Al aprobar, el pedido queda listo y el cliente recibe su código de retiro.',
      },
    ],
  },
  {
    id: 'admin',
    label: 'Admin',
    kicker: 'Tú y Omar',
    real: '/rediseno/admin',
    realLabel: 'Ver el panel de plataforma',
    steps: [
      {
        title: 'Tiendas por aprobar',
        body: 'El equipo de UMANTAI ve qué tienda pide entrar, con su plan y su estado.',
      },
      {
        title: 'Resumen del negocio',
        body: 'Cuántas tiendas hay, cuántas tienen plan de pago y cuánto ingresa por suscripciones.',
      },
    ],
  },
];

const PRODUCTS = [
  { name: 'Tela de algodón', store: 'Telas del Sur', distance: '1,2 km', price: 'S/ 15,00' },
  { name: 'Tela de lino', store: 'Telas del Sur', distance: '1,2 km', price: 'S/ 49,90' },
  { name: 'Polo pima', store: 'Hilos & Estilo', distance: '400 m', price: 'S/ 49,90' },
];

function PhoneBar({ title, back }: { title: string; back?: () => void }) {
  return (
    <div className="rec-bar">
      {back ? (
        <button type="button" onClick={back} aria-label="Volver">
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
      ) : (
        <span aria-hidden="true" />
      )}
      <b>{title}</b>
      <span aria-hidden="true" />
    </div>
  );
}

export default function MapaRecorrido() {
  const [role, setRole] = useState<Role>('cliente');
  const [step, setStep] = useState(0);

  const meta = ROLES.find((item) => item.id === role) ?? ROLES[0];
  const lastStep = meta.steps.length - 1;
  const copy = meta.steps[Math.min(step, lastStep)];

  const changeRole = (next: Role) => {
    setRole(next);
    setStep(0);
  };

  const go = (next: number) => setStep(Math.max(0, Math.min(lastStep, next)));

  return (
    <main className="rec-hub">
      <header className="rec-head">
        <p className="rec-kicker">Recorrido guiado · tiendas reales, pedidos de ejemplo</p>
        <h1>Tres interfaces, un mismo barrio</h1>
        <p className="rec-sub">
          El cliente compra, el comercio despacha y UMANTAI aprueba. Las pantallas de abajo son
          las de hoy.
        </p>
        <Link href="/rediseno" className="rec-back">
          ← Volver al mapa
        </Link>
      </header>

      <div className="rec-roles" role="tablist" aria-label="Interfaces del recorrido">
        {ROLES.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={role === item.id}
            className={role === item.id ? 'is-active' : ''}
            onClick={() => changeRole(item.id)}
          >
            <span>{item.label}</span>
            <small>{item.kicker}</small>
          </button>
        ))}
      </div>

      <div className="rec-stage">
        <div className="rec-phone">
          <div className="rec-screen">
            <div className="rec-status" aria-hidden="true">
              <span>9:41</span>
              <span className="rec-status-icons">
                <i />
                <i />
                <i />
              </span>
            </div>

            {/* ------------------------------- CLIENTE ------------------------------- */}
            {role === 'cliente' && step === 0 && (
              <div className="rec-mapwrap rd-root">
                <RealMap />
                <div className="rec-sheet">
                  <p className="rec-sheet-title">¿Qué necesitas hoy?</p>
                  <p className="rec-muted">
                    Buscamos en las tiendas del barrio y te decimos cuál lo tiene.
                  </p>
                  <button type="button" className="rec-cta" onClick={() => go(1)}>
                    <Search size={16} aria-hidden="true" />
                    Buscar «tela»
                  </button>
                </div>
              </div>
            )}

            {role === 'cliente' && step === 1 && (
              <div className="rec-view rec-paper">
                <PhoneBar title="3 resultados · 2 km" back={() => go(0)} />
                <div className="rec-scroll">
                  <div className="rec-chips">
                    <span className="is-active">Todas</span>
                    <span>Telas</span>
                    <span>Mercería</span>
                  </div>
                  <ul className="rec-list">
                    {PRODUCTS.map((product, index) => (
                      <li key={product.name}>
                        <div>
                          <b>{product.name}</b>
                          <p>
                            {product.store} · {product.distance}
                          </p>
                        </div>
                        <div className="rec-list-end">
                          <span className="rec-price">{product.price}</span>
                          <button
                            type="button"
                            className={index === 0 ? 'rec-add is-guided' : 'rec-add'}
                            onClick={() => go(index === 0 ? 2 : 1)}
                          >
                            Agregar
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="rec-tabbar" aria-hidden="true">
                  <MapPin size={17} />
                  <Search size={17} />
                  <ShoppingBag size={17} />
                  <Store size={17} />
                </div>
              </div>
            )}

            {role === 'cliente' && step === 2 && (
              <div className="rec-view rec-paper">
                <PhoneBar title="Tu carrito" back={() => go(1)} />
                <div className="rec-scroll">
                  <div className="rec-card">
                    <div className="rec-line">
                      <span>Tela de algodón</span>
                      <b>S/ 15,00</b>
                    </div>
                    <div className="rec-qty">
                      <button type="button" aria-label="Quitar uno">
                        –
                      </button>
                      <span>1 metro</span>
                      <button type="button" aria-label="Agregar uno">
                        +
                      </button>
                    </div>
                    <p className="rec-muted">Telas del Sur · 1,2 km · retiro en tienda</p>
                  </div>

                  <div className="rec-card rec-small">
                    <p>
                      Subtotal <span>S/ 15,00</span>
                    </p>
                    <p>
                      Retiro en tienda <span>S/ 4,50</span>
                    </p>
                    <p className="rec-total">
                      Total <span>S/ 19,50</span>
                    </p>
                  </div>

                  <div className="rec-card rec-small">
                    <p className="rec-label">PAGO</p>
                    <div className="rec-pay">
                      <Wallet size={16} aria-hidden="true" />
                      <span>
                        Yape / Plin · <b>999 999 999</b>
                      </span>
                    </div>
                    <p className="rec-muted">Después subes la captura del pago.</p>
                  </div>

                  <button type="button" className="rec-cta" onClick={() => go(3)}>
                    Confirmar compra
                  </button>
                  <p className="rec-tiny">Guardamos tus artículos 30 minutos</p>
                </div>
              </div>
            )}

            {role === 'cliente' && step === 3 && (
              <div className="rec-view rec-paper rec-code">
                <PhoneBar title="Pedido U-2481" back={() => go(2)} />
                <div className="rec-scroll rec-center">
                  <span className="rec-badge is-green">
                    <Check size={16} aria-hidden="true" /> Pago aprobado
                  </span>
                  <p className="rec-code-title">Tu código de retiro</p>
                  <p className="rec-bigcode">482916</p>
                  <p className="rec-muted">Muéstralo en el mostrador de Telas del Sur.</p>
                  <div className="rec-card rec-small">
                    <p>
                      1 metro de tela de algodón <span>S/ 19,50</span>
                    </p>
                    <p>
                      Retiro <span>Av. La Mar 1234, Miraflores</span>
                    </p>
                    <p>
                      Horario <span>Hoy hasta 20:00</span>
                    </p>
                  </div>
                  <button type="button" className="rec-cta rec-ghost" onClick={() => go(0)}>
                    Volver al mapa
                  </button>
                </div>
              </div>
            )}

            {/* ------------------------------- COMERCIO ------------------------------- */}
            {role === 'comercio' && step === 0 && (
              <div className="rec-view rec-paper">
                <PhoneBar title="Telas del Sur" />
                <div className="rec-scroll">
                  <div className="rec-storehead">
                    <span className="rec-avatar">TS</span>
                    <div>
                      <b>Telas del Sur</b>
                      <p className="rec-muted">Plan Barrio · abierto ahora</p>
                    </div>
                  </div>

                  <div className="rec-kpis">
                    <div>
                      <b>8</b>
                      <span>Pedidos hoy</span>
                    </div>
                    <div>
                      <b>S/ 412</b>
                      <span>Vendido</span>
                    </div>
                    <div>
                      <b>1</b>
                      <span>Por revisar</span>
                    </div>
                  </div>

                  <p className="rec-label">POR REVISAR</p>
                  <div className="rec-card rec-order">
                    <div className="rec-line">
                      <span>
                        <b>Ana Quispe</b>
                        <p className="rec-muted">2 min · Yape</p>
                      </span>
                      <b>S/ 19,50</b>
                    </div>
                    <button type="button" className="rec-cta" onClick={() => go(1)}>
                      Revisar comprobante
                    </button>
                  </div>

                  <p className="rec-label">LISTOS</p>
                  <div className="rec-card rec-small">
                    <div className="rec-line">
                      <span>Luis Paredes · 482913</span>
                      <b>S/ 32,00</b>
                    </div>
                    <div className="rec-line">
                      <span>Rosa Medina · 482914</span>
                      <b>S/ 8,50</b>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {role === 'comercio' && step === 1 && (
              <div className="rec-view rec-paper">
                <PhoneBar title="Comprobante" back={() => go(0)} />
                <div className="rec-scroll">
                  <div className="rec-proof" aria-hidden="true">
                    <span>Yape</span>
                    <b>S/ 19,50</b>
                    <small>Ana Quispe · 21:04</small>
                  </div>
                  <div className="rec-card rec-small">
                    <p>
                      Pedido <span>U-2481</span>
                    </p>
                    <p>
                      Cliente <span>Ana Quispe</span>
                    </p>
                    <p>
                      Artículos <span>1 m de algodón</span>
                    </p>
                    <p className="rec-total">
                      Total <span>S/ 19,50</span>
                    </p>
                  </div>
                  <button type="button" className="rec-cta" onClick={() => go(2)}>
                    <BadgeCheck size={16} aria-hidden="true" />
                    Aprobar pago
                  </button>
                  <button type="button" className="rec-cta rec-ghost" onClick={() => go(0)}>
                    Rechazar comprobante
                  </button>
                </div>
              </div>
            )}

            {role === 'comercio' && step === 2 && (
              <div className="rec-view rec-paper rec-center">
                <PhoneBar title="Pedido listo" back={() => go(1)} />
                <div className="rec-scroll rec-center">
                  <span className="rec-badge is-green">
                    <Check size={16} aria-hidden="true" /> Pago aprobado
                  </span>
                  <p className="rec-code-title">Código de retiro</p>
                  <p className="rec-bigcode">482916</p>
                  <div className="rec-card rec-small">
                    <p>
                      Cliente <span>Ana Quispe</span>
                    </p>
                    <p>
                      Avísale <span>WhatsApp enviado</span>
                    </p>
                    <p>
                      Estado <span>Listo para recoger</span>
                    </p>
                  </div>
                  <button type="button" className="rec-cta" onClick={() => go(0)}>
                    Marcar como entregado
                  </button>
                </div>
              </div>
            )}

            {/* -------------------------------- ADMIN -------------------------------- */}
            {role === 'admin' && step === 0 && (
              <div className="rec-view rec-paper">
                <PhoneBar title="UMANTAI · Plataforma" />
                <div className="rec-scroll">
                  <div className="rec-adminhead">
                    <ShieldCheck size={18} aria-hidden="true" />
                    <div>
                      <b>Admin de plataforma</b>
                      <p className="rec-muted">Acceso separado del comprador</p>
                    </div>
                  </div>

                  <div className="rec-kpis">
                    <div>
                      <b>7</b>
                      <span>Tiendas</span>
                    </div>
                    <div>
                      <b>S/ 237</b>
                      <span>Al mes</span>
                    </div>
                    <div>
                      <b>2</b>
                      <span>Por aprobar</span>
                    </div>
                  </div>

                  <p className="rec-label">TIENDAS POR APROBAR</p>
                  <ul className="rec-list">
                    <li>
                      <div>
                        <b>Bodega La Esquina</b>
                        <p>Plan Básico · S/ 0</p>
                      </div>
                      <button type="button" className="rec-add" onClick={() => go(1)}>
                        Aprobar
                      </button>
                    </li>
                    <li>
                      <div>
                        <b>Hilos &amp; Estilo</b>
                        <p>Plan Pro · S/ 79</p>
                      </div>
                      <button type="button" className="rec-add" onClick={() => go(1)}>
                        Aprobar
                      </button>
                    </li>
                  </ul>
                </div>
              </div>
            )}

            {role === 'admin' && step === 1 && (
              <div className="rec-view rec-paper">
                <PhoneBar title="Resumen" back={() => go(0)} />
                <div className="rec-scroll">
                  <div className="rec-card rec-small">
                    <p>
                      Tiendas activas <span>7</span>
                    </p>
                    <p>
                      Planes de pago <span>3</span>
                    </p>
                    <p>
                      Suscripciones al mes <span>S/ 197</span>
                    </p>
                    <p className="rec-total">
                      Ingreso mensual <span>S/ 237</span>
                    </p>
                  </div>

                  <div className="rec-card rec-small">
                    <p className="rec-label">AVISOS</p>
                    <p>
                      Pago aprobado · Telas del Sur <span>Hace 2 min</span>
                    </p>
                    <p>
                      Tienda nueva por aprobar <span>WhatsApp enviado</span>
                    </p>
                  </div>

                  <button type="button" className="rec-cta rec-ghost" onClick={() => go(0)}>
                    <ArrowRight size={16} aria-hidden="true" />
                    Aprobar la siguiente tienda
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <aside className="rec-coach" aria-live="polite">
          <p className="rec-kicker">{meta.kicker}</p>
          <h2>{copy.title}</h2>
          <p>{copy.body}</p>

          <div className="rec-dots" role="group" aria-label="Paso del recorrido">
            {meta.steps.map((item, index) => (
              <button
                key={item.title}
                type="button"
                aria-label={`Paso ${index + 1}: ${item.title}`}
                aria-current={index === step ? 'step' : undefined}
                className={index === step ? 'is-active' : ''}
                onClick={() => go(index)}
              />
            ))}
          </div>

          <div className="rec-nav">
            <button type="button" className="rec-ghost" onClick={() => go(step - 1)} disabled={step === 0}>
              Anterior
            </button>
            <button type="button" onClick={() => go(step + 1)} disabled={step === lastStep}>
              Siguiente
            </button>
          </div>

          <p className="rec-note">
            <Clock size={14} aria-hidden="true" />
            Pedidos, stock y pagos son de ejemplo y se quedan en este navegador.
          </p>

          <Link href={meta.real} className="rec-real">
            {meta.realLabel}
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </aside>
      </div>
    </main>
  );
}
