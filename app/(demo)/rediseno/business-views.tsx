'use client';

import Link from 'next/link';
import { AlertTriangle, Check, ClipboardList, Lock, Monitor, Package, Plus, Store } from 'lucide-react';
import { useState } from 'react';
import {
  PLANS,
  SALES_7D,
  STORE_CATEGORIES,
  formatDate,
  money,
  type Order,
  type OrderStatus,
} from './mock';
import { useLang } from './i18n';
import { DemoNote, Field } from './parts';
import { OrderStatusPill, PageIntro, StatusPill, useDemo } from './ui';

const MERCHANT_STORE = 'telas-del-sur';

type MerchantTab = 'resumen' | 'pedidos' | 'catalogo' | 'inventario' | 'ajustes';
type AdminTab = 'resumen' | 'tiendas' | 'planes' | 'productos' | 'inventario' | 'analitica' | 'reclamos';

const MERCHANT_TABS: Array<{ id: MerchantTab; label: string }> = [
  { id: 'resumen', label: 'Resumen' },
  { id: 'pedidos', label: 'Pedidos' },
  { id: 'catalogo', label: 'Catálogo' },
  { id: 'inventario', label: 'Inventario' },
  { id: 'ajustes', label: 'Ajustes' },
];

const ADMIN_TABS: Array<{ id: AdminTab; label: string }> = [
  { id: 'resumen', label: 'Resumen' },
  { id: 'tiendas', label: 'Tiendas' },
  { id: 'planes', label: 'Planes' },
  { id: 'productos', label: 'Productos' },
  { id: 'inventario', label: 'Inventario' },
  { id: 'analitica', label: 'Analítica' },
  { id: 'reclamos', label: 'Reclamos' },
];

const STATUS_FILTERS: Array<{ id: 'todos' | OrderStatus; label: string }> = [
  { id: 'todos', label: 'Todos' },
  { id: 'pago_en_revision', label: 'Por confirmar' },
  { id: 'en_preparacion', label: 'En preparación' },
  { id: 'listo', label: 'Listos' },
  { id: 'entregado', label: 'Entregados' },
  { id: 'cancelado', label: 'Cancelados' },
];

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <article className="rd-kpi">
      <span>{label}</span>
      <b>{value}</b>
      <small>{hint}</small>
    </article>
  );
}

function EmptyRow({ colSpan, text }: { colSpan: number; text: string }) {
  return (
    <tr>
      <td colSpan={colSpan} className="rd-table-empty">
        {text}
      </td>
    </tr>
  );
}

export function MerchantView() {
  const {
    stores,
    products,
    orders,
    movements,
    complaints,
    settings,
    updateOrder,
    addProduct,
    updateProduct,
    adjustStock,
    updateStore,
    updateSettings,
    notify,
  } = useDemo();
  const { t, tf } = useLang();
  const store = stores.find((item) => item.slug === MERCHANT_STORE) ?? stores[0];
  const storeOrders = orders.filter((order) => order.storeSlug === store.slug);
  const storeProducts = products.filter((product) => product.storeSlug === store.slug);

  const [tab, setTab] = useState<MerchantTab>('resumen');
  const [statusFilter, setStatusFilter] = useState<'todos' | OrderStatus>('todos');
  const [openOrder, setOpenOrder] = useState<string | null>(null);
  const [showProductForm, setShowProductForm] = useState(false);
  const [productForm, setProductForm] = useState({
    name: '',
    category: 'Telas',
    price: '',
    unit: 'metro',
    stock: '',
    description: '',
  });
  const [receipt, setReceipt] = useState({ productId: String(storeProducts[0]?.id ?? 1), qty: '10', reason: 'Ingreso de proveedor' });
  const [identity, setIdentity] = useState({
    name: store.name,
    category: store.category,
    address: store.address,
    whatsapp: store.whatsapp,
    description: store.description,
  });

  const pendingPayments = storeOrders.filter((order) => order.status === 'pago_en_revision');
  const preparing = storeOrders.filter((order) => order.status === 'en_preparacion');
  const lowStock = storeProducts.filter((product) => product.stock <= 10);
  const salesToday = storeOrders.reduce((sum, order) => sum + order.total, 0);
  const activeComplaints = complaints.filter((complaint) => complaint.status !== 'respondido');
  const maxSale = Math.max(...SALES_7D.map((item) => item.value));

  const filteredOrders = storeOrders.filter(
    (order) => statusFilter === 'todos' || order.status === statusFilter,
  );
  const selectedOrder = storeOrders.find((order) => order.code === openOrder) ?? null;

  const tabs = MERCHANT_TABS.map((item) => ({
    ...item,
    count:
      item.id === 'pedidos'
        ? pendingPayments.length
        : item.id === 'catalogo'
          ? storeProducts.length
          : item.id === 'inventario'
            ? lowStock.length
            : 0,
  }));

  function advance(order: Order, status: OrderStatus, message: string) {
    updateOrder(order.code, { status });
    notify(message, 'success');
  }

  /** El efectivo no se cobra por adelantado: la tienda acepta el método. */
  function decideCash(order: Order, accepted: boolean) {
    updateOrder(
      order.code,
      accepted
        ? { cashDecision: 'aceptado', status: 'en_preparacion' }
        : { cashDecision: 'rechazado', status: 'cancelado' },
    );
    notify(
      accepted
        ? t('Aceptaste el efectivo. El pedido pasó a preparación.')
        : t('No aceptaste el efectivo. El pedido se canceló y el cliente verá el aviso.'),
      accepted ? 'success' : 'warning',
    );
  }

  function saveProduct(event: React.FormEvent) {
    event.preventDefault();
    const price = Number(productForm.price);
    const stock = Number(productForm.stock);
    if (!productForm.name.trim() || !Number.isFinite(price) || price <= 0 || !Number.isFinite(stock)) {
      notify(t('Completa nombre, precio y stock del producto.'), 'warning');
      return;
    }
    addProduct({
      name: productForm.name,
      category: productForm.category,
      storeSlug: store.slug,
      price,
      unit: productForm.unit,
      stock,
      visible: true,
      description: productForm.description || 'Producto publicado desde el panel del comercio.',
    });
    setProductForm({ name: '', category: 'Telas', price: '', unit: 'metro', stock: '', description: '' });
    setShowProductForm(false);
    notify(t('Producto publicado en la vitrina.'), 'success');
  }

  return (
    <div className="rd-page">
      <PageIntro
        kicker={t('Panel del comercio')}
        title={store.name}
        sub={tf('{category} · {address} · {plan} · datos simulados de la demo', {
          category: t(store.category),
          address: store.address,
          plan: t(store.plan),
        })}
        aside={
          <div className="rd-pageintro-tools">
            <StatusPill tone={settings.paused ? 'red' : 'green'}>
              {settings.paused ? t('Tienda pausada') : t('Tienda activa')}
            </StatusPill>
            <Link href={`/rediseno/tienda/${store.slug}`} className="rd-btn rd-btn-ghost">
              {t('Ver mi vitrina')}
            </Link>
          </div>
        }
      />

      <div className="rd-kpis">
        <Kpi
          label={t('Por confirmar')}
          value={String(pendingPayments.length)}
          hint={t('pagos esperando revisión')}
        />
        <Kpi
          label={t('En preparación')}
          value={String(preparing.length)}
          hint={t('pedidos en el mostrador')}
        />
        <Kpi
          label={t('Ventas registradas')}
          value={money(salesToday)}
          hint={t('pedidos guardados en la demo')}
        />
        <Kpi
          label={t('Stock bajo')}
          value={String(lowStock.length)}
          hint={t('productos con 10 o menos')}
        />
      </div>

      <div className="rd-tabs" role="tablist" aria-label={t('Secciones del panel del comercio')}>
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`rd-tab${tab === item.id ? ' is-active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {t(item.label)}
            {item.count > 0 && <b>{item.count}</b>}
          </button>
        ))}
      </div>

      {tab === 'resumen' && (
        <div className="rd-panelgrid">
          <div className="rd-panelmass">
            <section className="rd-card">
              <div className="rd-cardsplit">
                <h2>{t('Necesita tu atención')}</h2>
                <span className="rd-kicker">
                  {tf('{count} pendientes', {
                    count: activeComplaints.length + pendingPayments.length + lowStock.length,
                  })}
                </span>
              </div>
              <ul className="rd-attention">
                {pendingPayments.map((order) => (
                  <li key={order.code}>
                    <AlertTriangle size={15} aria-hidden="true" />
                    <div>
                      <b>{order.code} · {money(order.total)}</b>
                      <span>
                        {tf('{name} subió un comprobante de {method}.', {
                          name: order.customer.name,
                          method: t(order.method),
                        })}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="rd-btn rd-btn-small rd-btn-ghost"
                      onClick={() => {
                        setTab('pedidos');
                        setOpenOrder(order.code);
                        setStatusFilter('todos');
                      }}
                    >
                      {t('Revisar pago')}
                    </button>
                  </li>
                ))}
                {lowStock.slice(0, 3).map((product) => (
                  <li key={product.id}>
                    <Package size={15} aria-hidden="true" />
                    <div>
                      <b>{product.name}</b>
                      <span>
                        {tf('Quedan {count} {unit} en stock.', {
                          count: product.stock,
                          unit: t(product.unit),
                        })}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="rd-btn rd-btn-small rd-btn-ghost"
                      onClick={() => setTab('inventario')}
                    >
                      {t('Reponer')}
                    </button>
                  </li>
                ))}
                {activeComplaints.slice(0, 2).map((complaint) => (
                  <li key={complaint.code}>
                    <ClipboardList size={15} aria-hidden="true" />
                    <div>
                      <b>{complaint.code}</b>
                      <span>
                        {t(complaint.kind === 'reclamo' ? 'Reclamo' : 'Queja')} · {complaint.name}
                      </span>
                    </div>
                    <Link className="rd-btn rd-btn-small rd-btn-ghost" href="/rediseno/admin">
                      {t('Ver en admin')}
                    </Link>
                  </li>
                ))}
                {pendingPayments.length + lowStock.length + activeComplaints.length === 0 && (
                  <li className="rd-attention-empty">
                    <Check size={15} aria-hidden="true" />
                    <div>
                      <b>{t('Todo al día')}</b>
                      <span>{t('No hay pagos por revisar ni stock crítico.')}</span>
                    </div>
                  </li>
                )}
              </ul>
            </section>

            <section className="rd-card">
              <div className="rd-cardsplit">
                <h2>{t('Últimos pedidos')}</h2>
                <button type="button" className="rd-textlink" onClick={() => setTab('pedidos')}>
                  {t('Ver todos →')}
                </button>
              </div>
              <div className="rd-table-wrap">
                <table className="rd-table">
                  <thead>
                    <tr>
                      <th>{t('Pedido')}</th>
                      <th>{t('Cliente')}</th>
                      <th>{t('Total')}</th>
                      <th>{t('Estado')}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {storeOrders.slice(0, 5).map((order) => (
                      <tr key={order.code}>
                        <td>
                          <b>{order.code}</b>
                          <small>{formatDate(order.createdAt)}</small>
                        </td>
                        <td>{order.customer.name}</td>
                        <td className="rd-num">{money(order.total)}</td>
                        <td>
                          <OrderStatusPill status={order.status} />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="rd-btn rd-btn-small rd-btn-ghost"
                            onClick={() => {
                              setTab('pedidos');
                              setOpenOrder(order.code);
                            }}
                          >
                            {t('Abrir')}
                          </button>
                        </td>
                      </tr>
                    ))}
                    {storeOrders.length === 0 && <EmptyRow colSpan={5} text={t('Aún no hay pedidos.')} />}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <aside className="rd-panelside">
            <section className="rd-card">
              <p className="rd-kicker">{t('Ventas de la semana')}</p>
              <h3>{money(SALES_7D.reduce((sum, item) => sum + item.value, 0))}</h3>
              <div className="rd-bars">
                {SALES_7D.map((item) => (
                  <span key={item.day}>
                    <i style={{ height: `${Math.round((item.value / maxSale) * 100)}%` }} />
                    <small>{t(item.day)}</small>
                  </span>
                ))}
              </div>
              <p className="rd-demonote">
                {t('Serie de ejemplo. En producción sale de las ventas reales.')}
              </p>
            </section>

            <section className="rd-card">
              <p className="rd-kicker">{t('Mi tienda')}</p>
              <ul className="rd-summaryfacts">
                <li>
                  <span>{t('Productos publicados')}</span>
                  <b>{storeProducts.filter((product) => product.visible).length}</b>
                </li>
                <li>
                  <span>{t('Plan')}</span>
                  <b>{t(store.plan)}</b>
                </li>
                <li>
                  <span>{t('Pedidos entregados')}</span>
                  <b>{storeOrders.filter((order) => order.status === 'entregado').length}</b>
                </li>
              </ul>
              <button
                type="button"
                className="rd-btn rd-btn-ink rd-full"
                onClick={() => setTab('ajustes')}
              >
                <Monitor size={15} aria-hidden="true" /> {t('Abrir kiosco')}
              </button>
              <Link href="/rediseno/kiosco" className="rd-textlink rd-center">
                {t('Ir al kiosco de retiro →')}
              </Link>
            </section>
          </aside>
        </div>
      )}

      {tab === 'pedidos' && (
        <div>
          <div className="rd-filterrow">
            {STATUS_FILTERS.map((filter) => (
              <button
                key={filter.id}
                type="button"
                className={`rd-chip${statusFilter === filter.id ? ' is-active' : ''}`}
                aria-pressed={statusFilter === filter.id}
                onClick={() => setStatusFilter(filter.id)}
              >
                {t(filter.label)}
              </button>
            ))}
            <span className="rd-filterrow-count">
              {filteredOrders.length === 1
                ? tf('{count} pedido', { count: filteredOrders.length })
                : tf('{count} pedidos', { count: filteredOrders.length })}
            </span>
          </div>

          <div className="rd-table-wrap rd-card-table">
            <table className="rd-table">
              <thead>
                <tr>
                  <th>{t('Pedido')}</th>
                  <th>{t('Cliente')}</th>
                  <th>{t('Artículos')}</th>
                  <th>{t('Total')}</th>
                  <th>{t('Estado')}</th>
                  <th>{t('Pago')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filteredOrders.map((order) => (
                  <tr key={order.code} className={openOrder === order.code ? 'is-selected' : ''}>
                    <td>
                      <b>{order.code}</b>
                      <small>{formatDate(order.createdAt)}</small>
                    </td>
                    <td>
                      {order.customer.name}
                      <small>{order.customer.phone}</small>
                    </td>
                    <td className="rd-num">{order.items.reduce((sum, item) => sum + item.qty, 0)}</td>
                    <td className="rd-num">{money(order.total)}</td>
                    <td>
                      <OrderStatusPill status={order.status} />
                    </td>
                    <td>
                      <span className="rd-paytag">{t(order.method)}</span>
                      {order.method === 'Efectivo' && order.status === 'pago_en_revision' && (
                        <small className="rd-cashtag">{t('Efectivo por confirmar')}</small>
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="rd-btn rd-btn-small rd-btn-ghost"
                        onClick={() => setOpenOrder(openOrder === order.code ? null : order.code)}
                      >
                        {openOrder === order.code ? t('Cerrar') : t('Abrir')}
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredOrders.length === 0 && (
                  <EmptyRow colSpan={7} text={t('No hay pedidos con ese estado.')} />
                )}
              </tbody>
            </table>
          </div>

          {selectedOrder && (
            <section className="rd-detailpanel">
              <div className="rd-detailpanel-head">
                <div>
                  <p className="rd-kicker">{tf('Pedido {code}', { code: selectedOrder.code })}</p>
                  <h2>{selectedOrder.customer.name}</h2>
                  <p className="rd-muted">
                    {selectedOrder.customer.email} · {selectedOrder.customer.phone} ·{' '}
                    {formatDate(selectedOrder.createdAt)}
                  </p>
                </div>
                <OrderStatusPill status={selectedOrder.status} />
              </div>

              <div className="rd-detailpanel-grid">
                <div>
                  <h3>{t('Artículos')}</h3>
                  <ul className="rd-orderitems">
                    {selectedOrder.items.map((item) => (
                      <li key={item.productId}>
                        <span>
                          {t(item.name)} <small>× {item.qty} {t(item.unit)}</small>
                        </span>
                        <b>{money(item.price * item.qty)}</b>
                      </li>
                    ))}
                  </ul>
                  <p className="rd-detailtotal">
                    {t('Total')} <b>{money(selectedOrder.total)}</b>
                  </p>
                  {selectedOrder.note && (
                    <p className="rd-ordernote">
                      <b>{t('Nota:')}</b> {selectedOrder.note}
                    </p>
                  )}
                </div>

                <div>
                  <h3>{selectedOrder.method === 'Efectivo' ? t('Efectivo') : t('Comprobante')}</h3>
                  {selectedOrder.method === 'Efectivo' ? (
                    <div
                      className={`rd-cashnotice${
                        selectedOrder.cashDecision === 'rechazado' ? ' is-rejected' : ''
                      }`}
                    >
                      <div className="rd-cashnotice-head">
                        <b>{t('El cliente pagará en efectivo al retirar.')}</b>
                        <StatusPill
                          tone={
                            selectedOrder.cashDecision === 'aceptado'
                              ? 'green'
                              : selectedOrder.cashDecision === 'rechazado'
                                ? 'red'
                                : 'gold'
                          }
                        >
                          {selectedOrder.cashDecision === 'aceptado'
                            ? t('Aceptado')
                            : selectedOrder.cashDecision === 'rechazado'
                              ? t('Rechazado')
                              : t('Por confirmar')}
                        </StatusPill>
                      </div>
                      <p>
                        {t(
                          'Confirma que aceptas el efectivo antes de preparar el pedido. El comprador ya tiene cuenta en UMANTAI.',
                        )}
                      </p>
                    </div>
                  ) : selectedOrder.proof ? (
                    <div className="rd-proofreview">
                      <div className="rd-proofthumb" aria-hidden="true">
                        <span>{t(selectedOrder.method)}</span>
                        <b>{money(selectedOrder.total)}</b>
                        <small>{t('Pago registrado')}</small>
                      </div>
                      <div>
                        <b>{selectedOrder.proof}</b>
                        <p className="rd-muted">{t('Captura simulada del comprobante.')}</p>
                        <StatusPill tone={selectedOrder.status === 'pago_en_revision' ? 'gold' : 'green'}>
                          {selectedOrder.status === 'pago_en_revision' ? t('Por revisar') : t('Revisado')}
                        </StatusPill>
                      </div>
                    </div>
                  ) : (
                    <p className="rd-muted">{t('El cliente aún no adjuntó comprobante.')}</p>
                  )}

                  <div className="rd-detailactions">
                    {selectedOrder.status === 'pago_en_revision' &&
                      (selectedOrder.method === 'Efectivo' ? (
                        <>
                          <button
                            type="button"
                            className="rd-btn rd-btn-ink"
                            onClick={() => decideCash(selectedOrder, true)}
                          >
                            {t('Aceptar efectivo')}
                          </button>
                          <button
                            type="button"
                            className="rd-btn rd-btn-danger"
                            onClick={() => decideCash(selectedOrder, false)}
                          >
                            {t('No aceptar efectivo')}
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="rd-btn rd-btn-ink"
                            onClick={() =>
                              advance(
                                selectedOrder,
                                'en_preparacion',
                                t('Pago aprobado. El pedido pasó a preparación.'),
                              )
                            }
                          >
                            {t('Aprobar pago')}
                          </button>
                          <button
                            type="button"
                            className="rd-btn rd-btn-danger"
                            onClick={() =>
                              advance(
                                selectedOrder,
                                'cancelado',
                                t('Pago rechazado y pedido cancelado.'),
                              )
                            }
                          >
                            {t('Rechazar pago')}
                          </button>
                        </>
                      ))}
                    {selectedOrder.status === 'en_preparacion' && (
                      <button
                        type="button"
                        className="rd-btn rd-btn-ink"
                        onClick={() =>
                          advance(
                            selectedOrder,
                            'listo',
                            t('Pedido listo. El cliente ya puede ver su código.'),
                          )
                        }
                      >
                        {t('Marcar listo para recoger')}
                      </button>
                    )}
                    {selectedOrder.status === 'listo' && (
                      <button
                        type="button"
                        className="rd-btn rd-btn-ink"
                        onClick={() =>
                          advance(
                            selectedOrder,
                            'entregado',
                            t('Pedido entregado con el código de retiro.'),
                          )
                        }
                      >
                        {t('Entregar pedido')}
                      </button>
                    )}
                    <Link
                      href={`/rediseno/pedido/${selectedOrder.code}`}
                      className="rd-btn rd-btn-ghost"
                    >
                      {t('Ver como cliente')}
                    </Link>
                  </div>
                  <p className="rd-demonote">
                    {t('Código de retiro del cliente:')} <b>{selectedOrder.pickupCode}</b>
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {tab === 'catalogo' && (
        <div>
          <div className="rd-filterrow">
            <p className="rd-muted">
              {tf('{products} productos · {published} publicados', {
                products: storeProducts.length,
                published: storeProducts.filter((product) => product.visible).length,
              })}
            </p>
            <button
              type="button"
              className="rd-btn rd-btn-ink"
              onClick={() => setShowProductForm(!showProductForm)}
            >
              <Plus size={15} aria-hidden="true" />{' '}
              {showProductForm ? t('Cerrar formulario') : t('Agregar producto')}
            </button>
          </div>

          {showProductForm && (
            <form className="rd-card rd-inlineform" onSubmit={saveProduct}>
              <h2>{t('Nuevo producto')}</h2>
              <div className="rd-formgrid is-2">
                <Field label={t('Nombre')}>
                  <input
                    value={productForm.name}
                    onChange={(event) => setProductForm({ ...productForm, name: event.target.value })}
                    placeholder={t('Tela de lino rústico')}
                  />
                </Field>
                <Field label={t('Categoría')}>
                  <select
                    value={productForm.category}
                    onChange={(event) => setProductForm({ ...productForm, category: event.target.value })}
                  >
                    {['Telas', 'Mercería', 'Abarrotes', 'Librería', 'Ferretería', 'Panadería', 'Botica'].map(
                      (category) => (
                        <option key={category}>{category}</option>
                      ),
                    )}
                  </select>
                </Field>
                <Field label={t('Precio en soles')}>
                  <input
                    value={productForm.price}
                    onChange={(event) => setProductForm({ ...productForm, price: event.target.value })}
                    inputMode="decimal"
                    placeholder="29.90"
                  />
                </Field>
                <Field label={t('Stock inicial')}>
                  <input
                    value={productForm.stock}
                    onChange={(event) => setProductForm({ ...productForm, stock: event.target.value })}
                    inputMode="numeric"
                    placeholder="12"
                  />
                </Field>
                <Field label={t('Unidad')}>
                  <select
                    value={productForm.unit}
                    onChange={(event) => setProductForm({ ...productForm, unit: event.target.value })}
                  >
                    {['metro', 'unidad', 'kilo', 'paquete', 'pliego', 'caja', 'botella', 'docena'].map((unit) => (
                      <option key={unit}>{unit}</option>
                    ))}
                  </select>
                </Field>
                <Field label={t('Descripción')}>
                  <input
                    value={productForm.description}
                    onChange={(event) => setProductForm({ ...productForm, description: event.target.value })}
                    placeholder={t('Qué incluye y para qué sirve')}
                  />
                </Field>
              </div>
              <div className="rd-inlineform-actions">
                <button type="submit" className="rd-btn rd-btn-ink">
                  {t('Publicar producto')}
                </button>
                <button type="button" className="rd-btn rd-btn-ghost" onClick={() => setShowProductForm(false)}>
                  {t('Cancelar')}
                </button>
              </div>
            </form>
          )}

          <div className="rd-table-wrap rd-card-table">
            <table className="rd-table">
              <thead>
                <tr>
                  <th>{t('Producto')}</th>
                  <th>{t('Categoría')}</th>
                  <th>{t('Precio')}</th>
                  <th>{t('Stock')}</th>
                  <th>{t('Vendidos')}</th>
                  <th>{t('Visible')}</th>
                </tr>
              </thead>
              <tbody>
                {storeProducts.map((product) => (
                  <tr key={product.id}>
                    <td>
                      <b>{product.name}</b>
                      <small>{t(product.unit)}</small>
                    </td>
                    <td>{t(product.category)}</td>
                    <td>
                      <input
                        className="rd-table-input"
                        defaultValue={product.price.toFixed(2)}
                        onBlur={(event) => {
                          const price = Number(event.target.value);
                          if (!Number.isFinite(price) || price <= 0) {
                            event.target.value = product.price.toFixed(2);
                            notify(t('El precio debe ser mayor que cero.'), 'warning');
                            return;
                          }
                          updateProduct(product.id, { price });
                          notify(
                            tf('Precio de {name} actualizado.', { name: product.name }),
                            'success',
                          );
                        }}
                        aria-label={`Precio de ${product.name}`}
                      />
                    </td>
                    <td className="rd-num">{product.stock}</td>
                    <td className="rd-num">{product.sold}</td>
                    <td>
                      <label className="rd-check">
                        <input
                          type="checkbox"
                          checked={product.visible}
                          onChange={(event) => {
                            updateProduct(product.id, { visible: event.target.checked });
                            notify(
                              event.target.checked
                                ? tf('{name} publicado en la vitrina.', { name: product.name })
                                : tf('{name} oculto en la vitrina.', { name: product.name }),
                              'info',
                            );
                          }}
                        />
                        {product.visible ? t('Sí') : t('No')}
                      </label>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="rd-demonote">
            {t(
              'Los cambios se reflejan de inmediato en la tienda pública y en la búsqueda del barrio.',
            )}
          </p>
        </div>
      )}

      {tab === 'inventario' && (
        <div className="rd-inventorygrid">
          <div>
            <div className="rd-table-wrap rd-card-table">
              <table className="rd-table">
                <thead>
                  <tr>
                    <th>{t('Producto')}</th>
                    <th>{t('Stock')}</th>
                    <th>{t('Ajuste rápido')}</th>
                  </tr>
                </thead>
                <tbody>
                  {storeProducts.map((product) => (
                    <tr key={product.id} className={product.stock <= 10 ? 'is-warning' : ''}>
                      <td>
                        <b>{product.name}</b>
                        <small>
                          {product.stock <= 10 ? t('Stock bajo') : t('Disponible')} · {t(product.unit)}
                        </small>
                      </td>
                      <td className="rd-num">{product.stock}</td>
                      <td>
                        <div className="rd-stockactions">
                          <button
                            type="button"
                            className="rd-btn rd-btn-small rd-btn-ghost"
                            onClick={() => adjustStock(product.id, -1, 'Ajuste manual')}
                            aria-label={`${t('Quitar uno')}: ${product.name}`}
                          >
                            −1
                          </button>
                          <button
                            type="button"
                            className="rd-btn rd-btn-small rd-btn-ghost"
                            onClick={() => adjustStock(product.id, 1, 'Ajuste manual')}
                            aria-label={`${t('Agregar uno')}: ${product.name}`}
                          >
                            +1
                          </button>
                          <button
                            type="button"
                            className="rd-btn rd-btn-small rd-btn-ghost"
                            onClick={() => adjustStock(product.id, 10, 'Ingreso de proveedor')}
                          >
                            +10
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <section className="rd-card rd-formtop">
              <h2>{t('Ingreso de mercadería')}</h2>
              <p className="rd-muted">
                {t('Suma unidades y deja el motivo en el historial de movimientos.')}
              </p>
              <form
                className="rd-formgrid"
                onSubmit={(event) => {
                  event.preventDefault();
                  const qty = Number(receipt.qty);
                  if (!Number.isFinite(qty) || qty <= 0) {
                    notify(t('Escribe una cantidad mayor que cero.'), 'warning');
                    return;
                  }
                  adjustStock(Number(receipt.productId), qty, receipt.reason || 'Ingreso de proveedor');
                  notify(t('Stock actualizado y movimiento registrado.'), 'success');
                }}
              >
                <div className="rd-formgrid is-2">
                  <Field label={t('Producto')}>
                    <select
                      value={receipt.productId}
                      onChange={(event) => setReceipt({ ...receipt, productId: event.target.value })}
                    >
                      {storeProducts.map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={t('Cantidad')}>
                    <input
                      value={receipt.qty}
                      onChange={(event) => setReceipt({ ...receipt, qty: event.target.value })}
                      inputMode="numeric"
                    />
                  </Field>
                </div>
                <Field label={t('Motivo')}>
                  <input
                    value={receipt.reason}
                    onChange={(event) => setReceipt({ ...receipt, reason: event.target.value })}
                  />
                </Field>
                <button type="submit" className="rd-btn rd-btn-ink">
                  {t('Registrar ingreso')}
                </button>
              </form>
            </section>
          </div>

          <aside className="rd-panelside">
            <section className="rd-card">
              <p className="rd-kicker">{t('Movimientos')}</p>
              <h3>{t('Últimos cambios')}</h3>
              <ul className="rd-movements">
                {movements.slice(0, 8).map((movement) => {
                  const product = products.find((item) => item.id === movement.productId);
                  return (
                    <li key={movement.id}>
                      <span className={movement.delta < 0 ? 'is-out' : 'is-in'}>
                        {movement.delta > 0 ? '+' : ''}
                        {movement.delta}
                      </span>
                      <div>
                        <b>{product?.name ?? t('Producto')}</b>
                        <small>
                          {t(movement.reason)} · {formatDate(movement.at)}
                        </small>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          </aside>
        </div>
      )}

      {tab === 'ajustes' && (
        <div className="rd-settingsgrid">
          <form
            className="rd-card"
            onSubmit={(event) => {
              event.preventDefault();
              updateStore(store.slug, identity);
              notify(t('Identidad de la tienda actualizada.'), 'success');
            }}
          >
            <h2>{t('Identidad de la tienda')}</h2>
            <div className="rd-formgrid is-2 rd-formtop">
              <Field label="Nombre">
                <input value={identity.name} onChange={(event) => setIdentity({ ...identity, name: event.target.value })} />
              </Field>
              <Field label="Categoría">
                <select
                  value={identity.category}
                  onChange={(event) => setIdentity({ ...identity, category: event.target.value })}
                >
                  {STORE_CATEGORIES.map((category) => (
                    <option key={category}>{category}</option>
                  ))}
                </select>
              </Field>
              <Field label={t('Dirección')}>
                <input value={identity.address} onChange={(event) => setIdentity({ ...identity, address: event.target.value })} />
              </Field>
              <Field label={t('WhatsApp')}>
                <input value={identity.whatsapp} onChange={(event) => setIdentity({ ...identity, whatsapp: event.target.value })} />
              </Field>
            </div>
            <Field label={t('Descripción pública')}>
              <textarea
                value={identity.description}
                onChange={(event) => setIdentity({ ...identity, description: event.target.value })}
              />
            </Field>
            <button type="submit" className="rd-btn rd-btn-ink">
              {t('Guardar identidad')}
            </button>
          </form>

          <section className="rd-card">
            <h2>{t('Horarios')}</h2>
            <p className="rd-muted">{t('El comprador ve si estás abierto antes de pedir.')}</p>
            <ul className="rd-daylist">
              {store.days.map((day, index) => (
                <li key={day.day}>
                  <label className="rd-check">
                    <input
                      type="checkbox"
                      checked={day.open}
                      onChange={(event) =>
                        updateStore(store.slug, {
                          days: store.days.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, open: event.target.checked } : item,
                          ),
                        })
                      }
                    />
                    {t(day.day)}
                  </label>
                  <input
                    type="time"
                    value={day.from}
                    disabled={!day.open}
                    onChange={(event) =>
                      updateStore(store.slug, {
                        days: store.days.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, from: event.target.value } : item,
                        ),
                      })
                    }
                    aria-label={`${t('Apertura')} ${t(day.day)}`}
                  />
                  <input
                    type="time"
                    value={day.to}
                    disabled={!day.open}
                    onChange={(event) =>
                      updateStore(store.slug, {
                        days: store.days.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, to: event.target.value } : item,
                        ),
                      })
                    }
                    aria-label={`${t('Cierre')} ${t(day.day)}`}
                  />
                </li>
              ))}
            </ul>
          </section>

          <section className="rd-card">
            <h2>{t('Pagos que aceptas')}</h2>
            <p className="rd-muted">
              {t('El comprador solo verá los medios activos al pagar.')}
            </p>
            <div className="rd-switches">
              {(
                [
                  ['yape', 'Yape', 'Número de Yape de la tienda.'],
                  ['plin', 'Plin', 'Número de Plin de la tienda.'],
                  ['transfer', 'Transferencia', 'Cuenta bancaria para depósitos.'],
                  ['cash', 'Efectivo', 'Pago en el mostrador al recoger.'],
                ] as const
              ).map(([key, label, hint]) => (
                <label key={key} className="rd-switch">
                  <span>
                    <b>{t(label)}</b>
                    <small>{t(hint)}</small>
                  </span>
                  <input
                    type="checkbox"
                    checked={store.payments[key]}
                    onChange={(event) =>
                      updateStore(store.slug, {
                        payments: { ...store.payments, [key]: event.target.checked },
                      })
                    }
                  />
                </label>
              ))}
            </div>
            <div className="rd-formgrid is-2 rd-formtop">
              <Field label={t('Número Yape')}>
                <input
                  value={store.payments.yapeNumber}
                  onChange={(event) =>
                    updateStore(store.slug, {
                      payments: { ...store.payments, yapeNumber: event.target.value },
                    })
                  }
                />
              </Field>
              <Field label={t('Número Plin')}>
                <input
                  value={store.payments.plinNumber}
                  onChange={(event) =>
                    updateStore(store.slug, {
                      payments: { ...store.payments, plinNumber: event.target.value },
                    })
                  }
                />
              </Field>
            </div>
          </section>

          <section className="rd-card">
            <h2>{t('Operación')}</h2>
            <div className="rd-switches">
              <label className="rd-switch">
                <span>
                  <b>{t('Recibir pedidos')}</b>
                  <small>{t('Si lo apagas, la vitrina queda en pausa.')}</small>
                </span>
                <input
                  type="checkbox"
                  checked={!settings.paused}
                  onChange={(event) => updateSettings({ paused: !event.target.checked })}
                />
              </label>
              <label className="rd-switch">
                <span>
                  <b>{t('Avisos por WhatsApp')}</b>
                  <small>{t('Un mensaje cuando entra un pedido nuevo.')}</small>
                </span>
                <input
                  type="checkbox"
                  checked={settings.notifications}
                  onChange={(event) => updateSettings({ notifications: event.target.checked })}
                />
              </label>
              <label className="rd-switch">
                <span>
                  <b>{t('Aceptar pagos automáticamente')}</b>
                  <small>{t('Pasa el pedido a preparación sin revisar la captura.')}</small>
                </span>
                <input
                  type="checkbox"
                  checked={settings.autoAccept}
                  onChange={(event) => updateSettings({ autoAccept: event.target.checked })}
                />
              </label>
            </div>
          </section>

          <section className="rd-card">
            <div className="rd-cardsplit">
              <h2>{tf('Plan {plan}', { plan: t(store.plan) })}</h2>
              <StatusPill tone="green">{t('Activo')}</StatusPill>
            </div>
            <p className="rd-muted">
              {t(
                store.plan === 'Básico'
                  ? 'S/ 0 al mes'
                  : store.plan === 'Barrio'
                    ? 'S/ 39 al mes'
                    : 'S/ 79 al mes',
              )}{' '}
              · {t('sin comisión por venta.')}
            </p>
            <ul className="rd-summaryfacts">
              <li>
                <span>{t('Facturación')}</span>
                <b>{t('Mensual')}</b>
              </li>
              <li>
                <span>{t('Próximo cobro')}</span>
                <b>{t('1 ene 2027')}</b>
              </li>
              <li>
                <span>{t('Método')}</span>
                <b>Yape</b>
              </li>
            </ul>
            <button
              type="button"
              className="rd-btn rd-btn-ghost rd-full"
              onClick={() => notify(t('El cambio de plan es una simulación de la demo.'), 'info')}
            >
              {t('Cambiar de plan')}
            </button>
            <Link href="/rediseno/vender#planes" className="rd-textlink rd-center">
              {t('Ver todos los planes →')}
            </Link>
          </section>

          <section className="rd-card">
            <h2>{t('Kiosco de retiro')}</h2>
            <p className="rd-muted">
              {t(
                'La tablet del mostrador pide un PIN, busca el pedido por código y lo marca como entregado.',
              )}
            </p>
            <Link href="/rediseno/kiosco" className="rd-btn rd-btn-ink rd-full">
              <Monitor size={15} aria-hidden="true" /> {t('Abrir kiosco')}
            </Link>
            <p className="rd-demonote">{t('PIN de demo: 1234')}</p>
          </section>
        </div>
      )}

      <DemoNote />
    </div>
  );
}

export function AdminView() {
  const {
    stores,
    products,
    orders,
    complaints,
    movements,
    updateStore,
    updateProduct,
    adjustStock,
    respondComplaint,
    notify,
  } = useDemo();
  const { t, tf } = useLang();

  const [tab, setTab] = useState<AdminTab>('resumen');
  const [openComplaint, setOpenComplaint] = useState<string | null>(null);
  const [response, setResponse] = useState('');

  const pendingStores = stores.filter((store) => store.status === 'pendiente');
  const activeStores = stores.filter((store) => store.status === 'activa');
  const openComplaints = complaints.filter((complaint) => complaint.status !== 'respondido');
  const gmv = orders.reduce((sum, order) => sum + order.total, 0);
  const mrr = activeStores.reduce((sum, store) => {
    const plan = PLANS.find((item) => item.name === store.plan);
    return sum + (plan?.price ?? 0);
  }, 0);
  // Tiendas que pagan un plan: el plan Básico es gratis y no cuenta.
  const paidStores = activeStores.filter((store) => {
    const plan = PLANS.find((item) => item.name === store.plan);
    return (plan?.price ?? 0) > 0;
  }).length;
  const lowStock = products.filter((product) => product.stock <= 10);
  const maxSale = Math.max(...SALES_7D.map((item) => item.value));
  const topProducts = [...products].sort((a, b) => b.sold - a.sold).slice(0, 6);
  const activeComplaint = complaints.find((complaint) => complaint.code === openComplaint) ?? null;

  const tabs = ADMIN_TABS.map((item) => ({
    ...item,
    count:
      item.id === 'tiendas'
        ? pendingStores.length
        : item.id === 'reclamos'
          ? openComplaints.length
          : item.id === 'inventario'
            ? lowStock.length
            : 0,
  }));

  return (
    <div className="rd-page">
      <PageIntro
        kicker={t('Panel de plataforma')}
        title={t('El barrio, de un vistazo')}
        sub={t(
          'Tiendas, planes, catálogo global, inventario, analítica y reclamaciones. Todo simulado.',
        )}
        aside={
          <div className="rd-pageintro-tools">
            <StatusPill tone="green">{t('Entorno demo')}</StatusPill>
            <Link href="/rediseno/kiosco" className="rd-btn rd-btn-ghost">
              <Monitor size={15} aria-hidden="true" /> {t('Kiosco')}
            </Link>
          </div>
        }
      />

      <div className="rd-kpis">
        <Kpi
          label={t('Ventas demo')}
          value={money(gmv)}
          hint={tf('{count} pedidos guardados', { count: orders.length })}
        />
        <Kpi
          label={t('Tiendas activas')}
          value={String(activeStores.length)}
          hint={tf('{count} por aprobar', { count: pendingStores.length })}
        />
        <Kpi
          label={t('MRR')}
          value={money(mrr)}
          hint={tf('{count} tiendas con plan de pago', { count: paidStores })}
        />
        <Kpi
          label={t('Reclamos abiertos')}
          value={String(openComplaints.length)}
          hint={tf('{count} en total', { count: complaints.length })}
        />
      </div>

      <div className="rd-tabs" role="tablist" aria-label={t('Secciones del panel de plataforma')}>
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`rd-tab${tab === item.id ? ' is-active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {t(item.label)}
            {item.count > 0 && <b>{item.count}</b>}
          </button>
        ))}
      </div>

      {tab === 'resumen' && (
        <div className="rd-panelgrid">
          <div className="rd-panelmass">
            <section className="rd-card">
              <h2>{t('Lo que espera una decisión')}</h2>
              <ul className="rd-attention">
                {pendingStores.map((store) => (
                  <li key={store.slug}>
                    <Store size={15} aria-hidden="true" />
                    <div>
                      <b>{store.name}</b>
                      <span>
                        {store.owner} · {store.district} ·{' '}
                        {tf('plan {plan}', { plan: t(store.plan) })}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="rd-btn rd-btn-small rd-btn-ghost"
                      onClick={() => {
                        updateStore(store.slug, { status: 'activa' });
                        notify(
                          tf('{name} aprobada. Ya aparece en el mapa.', { name: store.name }),
                          'success',
                        );
                      }}
                    >
                      {t('Aprobar tienda')}
                    </button>
                  </li>
                ))}
                {openComplaints.map((complaint) => (
                  <li key={complaint.code}>
                    <ClipboardList size={15} aria-hidden="true" />
                    <div>
                      <b>{complaint.code}</b>
                      <span>
                        {tf('{kind} de {name} · vence {date}', {
                          kind: t(complaint.kind === 'reclamo' ? 'Reclamo' : 'Queja'),
                          name: complaint.name,
                          date: formatDate(complaint.dueAt),
                        })}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="rd-btn rd-btn-small rd-btn-ghost"
                      onClick={() => {
                        setTab('reclamos');
                        setOpenComplaint(complaint.code);
                        setResponse('');
                      }}
                    >
                      {t('Responder')}
                    </button>
                  </li>
                ))}
                {lowStock.slice(0, 3).map((product) => (
                  <li key={product.id}>
                    <Package size={15} aria-hidden="true" />
                    <div>
                      <b>{product.name}</b>
                      <span>
                        {tf('{count} en stock', { count: product.stock })} ·{' '}
                        {stores.find((store) => store.slug === product.storeSlug)?.name}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="rd-btn rd-btn-small rd-btn-ghost"
                      onClick={() => setTab('inventario')}
                    >
                      {t('Ver inventario')}
                    </button>
                  </li>
                ))}
                {pendingStores.length + openComplaints.length + lowStock.length === 0 && (
                  <li className="rd-attention-empty">
                    <Check size={15} aria-hidden="true" />
                    <div>
                      <b>{t('Todo al día')}</b>
                      <span>{t('No hay tiendas pendientes ni reclamos abiertos.')}</span>
                    </div>
                  </li>
                )}
              </ul>
            </section>

            <section className="rd-card">
              <div className="rd-cardsplit">
                <h2>{t('Pedidos recientes del barrio')}</h2>
                <button type="button" className="rd-textlink" onClick={() => setTab('tiendas')}>
                  {t('Ver tiendas →')}
                </button>
              </div>
              <div className="rd-table-wrap">
                <table className="rd-table">
                  <thead>
                    <tr>
                      <th>{t('Pedido')}</th>
                      <th>{t('Tienda')}</th>
                      <th>{t('Total')}</th>
                      <th>{t('Estado')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.slice(0, 6).map((order) => (
                      <tr key={order.code}>
                        <td>
                          <b>{order.code}</b>
                          <small>{formatDate(order.createdAt)}</small>
                        </td>
                        <td>{stores.find((store) => store.slug === order.storeSlug)?.name}</td>
                        <td className="rd-num">{money(order.total)}</td>
                        <td>
                          <OrderStatusPill status={order.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <aside className="rd-panelside">
            <section className="rd-card">
              <p className="rd-kicker">{t('Pedidos por tienda')}</p>
              <ul className="rd-toplist">
                {activeStores.map((store) => {
                  const count = orders.filter((order) => order.storeSlug === store.slug).length;
                  return (
                    <li key={store.slug}>
                      <span className="rd-storelogo is-small" aria-hidden="true">{store.logo}</span>
                      <div>
                        <b>{store.name}</b>
                        <small>{t(store.plan)} · {store.district}</small>
                      </div>
                      <strong>{count}</strong>
                    </li>
                  );
                })}
              </ul>
            </section>
            <section className="rd-card">
              <p className="rd-kicker">{t('Atención')}</p>
              <h3>{t('Cumplimiento')}</h3>
              <p className="rd-muted">
                {t(
                  'El libro de reclamaciones debe responderse en 15 días hábiles. En la demo el plazo se calcula automáticamente.',
                )}
              </p>
              <Link href="/rediseno/reclamaciones" className="rd-btn rd-btn-ghost rd-full">
                {t('Ver libro público')}
              </Link>
            </section>
          </aside>
        </div>
      )}

      {tab === 'tiendas' && (
        <div>
          <ul className="rd-adminfacts">
            <li>
              <b>{stores.length}</b> {t('tiendas en UMANTAI')}
            </li>
            <li>
              <b>{activeStores.length}</b> {t('activas')}
            </li>
            <li>
              <b>{pendingStores.length}</b> {t('por aprobar')}
            </li>
            <li>
              <b>{paidStores}</b> {t('con plan de pago')}
            </li>
            <li>
              <b>{money(mrr)}</b> {t('de suscripciones al mes')}
            </li>
          </ul>
          <p className="rd-demonote">
            {t(
              'Cuando una tienda se registra, el aviso de aprobación llega al correo y al WhatsApp del administrador.',
            )}
          </p>
        <div className="rd-table-wrap rd-card-table">
          <table className="rd-table">
            <thead>
              <tr>
                <th>{t('Tienda')}</th>
                <th>{t('Dueño')}</th>
                <th>{t('Zona')}</th>
                <th>{t('Plan')}</th>
                <th>{t('Estado')}</th>
                <th>{t('Acciones')}</th>
              </tr>
            </thead>
            <tbody>
              {stores.map((store) => (
                <tr key={store.slug}>
                  <td>
                    <b>{store.name}</b>
                    <small>{t(store.category)}</small>
                  </td>
                  <td>{store.owner}</td>
                  <td>{store.district}</td>
                  <td>
                    <span className="rd-paytag">{t(store.plan)}</span>
                  </td>
                  <td>
                    <StatusPill
                      tone={store.status === 'activa' ? 'green' : store.status === 'pendiente' ? 'gold' : 'red'}
                    >
                      {store.status === 'activa'
                        ? t('Activa')
                        : store.status === 'pendiente'
                          ? t('Pendiente')
                          : t('Suspendida')}
                    </StatusPill>
                  </td>
                  <td>
                    <div className="rd-tableactions">
                      {store.status === 'pendiente' && (
                        <button
                          type="button"
                          className="rd-btn rd-btn-small rd-btn-ink"
                          onClick={() => {
                            updateStore(store.slug, { status: 'activa' });
                            notify(tf('{name} aprobada.', { name: store.name }), 'success');
                          }}
                        >
                          {t('Aprobar')}
                        </button>
                      )}
                      {store.status === 'activa' && (
                        <button
                          type="button"
                          className="rd-btn rd-btn-small rd-btn-ghost"
                          onClick={() => {
                            updateStore(store.slug, { status: 'suspendida' });
                            notify(tf('{name} suspendida.', { name: store.name }), 'warning');
                          }}
                        >
                          {t('Suspender')}
                        </button>
                      )}
                      {store.status === 'suspendida' && (
                        <button
                          type="button"
                          className="rd-btn rd-btn-small rd-btn-ghost"
                          onClick={() => {
                            updateStore(store.slug, { status: 'activa' });
                            notify(tf('{name} reactivada.', { name: store.name }), 'success');
                          }}
                        >
                          {t('Reactivar')}
                        </button>
                      )}
                      <Link href={`/rediseno/tienda/${store.slug}`} className="rd-btn rd-btn-small rd-btn-ghost">
                        {t('Vitrina')}
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </div>
      )}

      {tab === 'planes' && (
        <div>
          <div className="rd-plangrid rd-plangrid-admin">
            {PLANS.map((plan) => {
              const count = activeStores.filter((store) => store.plan === plan.name).length;
              return (
                <article key={plan.name} className="rd-plancard">
                  <h3>{t(plan.name)}</h3>
                  <p className="rd-planprice">
                    {plan.price === 0 ? t('Gratis') : money(plan.price)}
                    {plan.price > 0 && <small>{t(' / mes')}</small>}
                  </p>
                  <p className="rd-plancommission">{t(plan.commission)}</p>
                  <ul className="rd-summaryfacts">
                    <li>
                      <span>{t('Tiendas activas')}</span>
                      <b>{count}</b>
                    </li>
                    <li>
                      <span>{t('Ingreso mensual')}</span>
                      <b>{money(count * plan.price)}</b>
                    </li>
                  </ul>
                  <button
                    type="button"
                    className="rd-btn rd-btn-ghost rd-full"
                    onClick={() =>
                      notify(t('La edición de planes no está habilitada en la demo.'), 'info')
                    }
                  >
                    {t('Editar plan')}
                  </button>
                </article>
              );
            })}
          </div>

          <section className="rd-card rd-formtop">
            <h2>{t('Facturación de la plataforma')}</h2>
            <div className="rd-table-wrap">
              <table className="rd-table">
                <thead>
                  <tr>
                    <th>{t('Factura')}</th>
                    <th>{t('Tienda')}</th>
                    <th>{t('Plan')}</th>
                    <th>{t('Monto')}</th>
                    <th>{t('Estado')}</th>
                  </tr>
                </thead>
                <tbody>
                  {activeStores.slice(0, 6).map((store, index) => (
                    <tr key={store.slug}>
                      <td><b>F-2026-{String(120 + index).padStart(4, '0')}</b><small>{t('diciembre 2026')}</small></td>
                      <td>{store.name}</td>
                      <td>{t(store.plan)}</td>
                      <td className="rd-num">
                        {money(PLANS.find((plan) => plan.name === store.plan)?.price ?? 0)}
                      </td>
                      <td><StatusPill tone="green">{t('Pagada')}</StatusPill></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {tab === 'productos' && (
        <div>
          <div className="rd-filterrow">
            <p className="rd-muted">
              {tf('{count} productos en {stores} tiendas', {
                count: products.length,
                stores: stores.length,
              })}
            </p>
            <Link href="/rediseno/buscar" className="rd-btn rd-btn-ghost">
              {t('Ver catálogo público')}
            </Link>
          </div>
          <div className="rd-table-wrap rd-card-table">
            <table className="rd-table">
              <thead>
                <tr>
                  <th>{t('Producto')}</th>
                  <th>{t('Tienda')}</th>
                  <th>{t('Categoría')}</th>
                  <th>{t('Precio')}</th>
                  <th>{t('Stock')}</th>
                  <th>{t('Visible')}</th>
                </tr>
              </thead>
              <tbody>
                {products.map((product) => (
                  <tr key={product.id}>
                    <td>
                      <b>{product.name}</b>
                      <small>/{t(product.unit)}</small>
                    </td>
                    <td>{stores.find((store) => store.slug === product.storeSlug)?.name}</td>
                    <td>{t(product.category)}</td>
                    <td className="rd-num">{money(product.price)}</td>
                    <td className="rd-num">{product.stock}</td>
                    <td>
                      <label className="rd-check">
                        <input
                          type="checkbox"
                          checked={product.visible}
                          onChange={(event) => {
                            updateProduct(product.id, { visible: event.target.checked });
                            notify(
                              event.target.checked
                                ? tf('{name} visible.', { name: product.name })
                                : tf('{name} oculto.', { name: product.name }),
                              'info',
                            );
                          }}
                        />
                        {product.visible ? t('Sí') : t('No')}
                      </label>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'inventario' && (
        <div className="rd-panelgrid">
          <div className="rd-panelmass">
            <section className="rd-card">
              <h2>{t('Stock crítico')}</h2>
              <div className="rd-table-wrap">
                <table className="rd-table">
                  <thead>
                    <tr>
                      <th>{t('Producto')}</th>
                      <th>{t('Tienda')}</th>
                      <th>{t('Stock')}</th>
                      <th>{t('Ajuste')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lowStock.map((product) => (
                      <tr key={product.id}>
                        <td><b>{product.name}</b><small>{t(product.unit)}</small></td>
                        <td>{stores.find((store) => store.slug === product.storeSlug)?.name}</td>
                        <td className="rd-num">{product.stock}</td>
                        <td>
                          <button
                            type="button"
                            className="rd-btn rd-btn-small rd-btn-ghost"
                            onClick={() => {
                              adjustStock(product.id, 10, 'Reposición de plataforma');
                              notify(tf('{name}: +10 unidades.', { name: product.name }), 'success');
                            }}
                          >
                            +10
                          </button>
                        </td>
                      </tr>
                    ))}
                    {lowStock.length === 0 && (
                      <EmptyRow colSpan={4} text={t('Sin stock crítico.')} />
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
          <aside className="rd-panelside">
            <section className="rd-card">
              <p className="rd-kicker">{t('Movimientos globales')}</p>
              <ul className="rd-movements">
                {movements.slice(0, 10).map((movement) => {
                  const product = products.find((item) => item.id === movement.productId);
                  return (
                    <li key={movement.id}>
                      <span className={movement.delta < 0 ? 'is-out' : 'is-in'}>
                        {movement.delta > 0 ? '+' : ''}
                        {movement.delta}
                      </span>
                      <div>
                        <b>{product?.name ?? 'Producto'}</b>
                        <small>{movement.reason} · {formatDate(movement.at)}</small>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          </aside>
        </div>
      )}

      {tab === 'analitica' && (
        <div className="rd-analyticagrid">
          <section className="rd-card">
            <div className="rd-cardsplit">
              <h2>{t('Ventas de los últimos 7 días')}</h2>
              <span className="rd-pill is-blue">{money(SALES_7D.reduce((sum, item) => sum + item.value, 0))}</span>
            </div>
            <div className="rd-bars is-large">
              {SALES_7D.map((item) => (
                <span key={item.day}>
                  <i style={{ height: `${Math.round((item.value / maxSale) * 100)}%` }} />
                  <small>{t(item.day)}</small>
                  <em>{money(item.value)}</em>
                </span>
              ))}
            </div>
            <p className="rd-demonote">
              {t('Serie de ejemplo para recorrer la interfaz, no son ventas reales.')}
            </p>
          </section>

          <section className="rd-card">
            <h2>{t('Indicadores')}</h2>
            <ul className="rd-summaryfacts">
              <li>
                <span>{t('Ticket promedio')}</span>
                <b>{money(gmv / Math.max(1, orders.length))}</b>
              </li>
              <li>
                <span>{t('Pedidos por día')}</span>
                <b>{(orders.length / 7).toFixed(1).replace('.', ',')}</b>
              </li>
              <li><span>{t('Retiro a tiempo')}</span><b>94%</b></li>
              <li><span>{t('Pagos observados')}</span><b>6%</b></li>
            </ul>
            <p className="rd-demonote">{t('Métricas inventadas para la maqueta.')}</p>
          </section>

          <section className="rd-card rd-analitica-wide">
            <h2>{t('Productos más vendidos')}</h2>
            <div className="rd-toplist">
              {topProducts.map((product) => (
                <li key={product.id}>
                  <span className="rd-toprank">{topProducts.indexOf(product) + 1}</span>
                  <div>
                    <b>{product.name}</b>
                    <small>{stores.find((store) => store.slug === product.storeSlug)?.name}</small>
                  </div>
                  <strong>{product.sold}</strong>
                </li>
              ))}
            </div>
          </section>

          <section className="rd-card">
            <h2>{t('Salud del catálogo')}</h2>
            <ul className="rd-summaryfacts">
              <li>
                <span>{t('Productos publicados')}</span>
                <b>{products.filter((product) => product.visible).length}</b>
              </li>
              <li>
                <span>{t('Sin stock')}</span>
                <b>{products.filter((product) => product.stock === 0).length}</b>
              </li>
              <li><span>{t('Stock bajo')}</span><b>{lowStock.length}</b></li>
            </ul>
            <Link href="/rediseno/buscar" className="rd-btn rd-btn-ghost rd-full">
              {t('Ver el catálogo como cliente')}
            </Link>
          </section>
        </div>
      )}

      {tab === 'reclamos' && (
        <div>
          <div className="rd-table-wrap rd-card-table">
            <table className="rd-table">
              <thead>
                <tr>
                  <th>{t('Código')}</th>
                  <th>{t('Tipo')}</th>
                  <th>{t('Consumidor')}</th>
                  <th>{t('Pedido')}</th>
                  <th>{t('Vence')}</th>
                  <th>{t('Estado')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {complaints.map((complaint) => (
                  <tr key={complaint.code}>
                    <td><b>{complaint.code}</b><small>{formatDate(complaint.createdAt)}</small></td>
                    <td>{t(complaint.kind === 'reclamo' ? 'Reclamo' : 'Queja')}</td>
                    <td>{complaint.name}</td>
                    <td>{complaint.item}</td>
                    <td className="rd-num">{formatDate(complaint.dueAt)}</td>
                    <td>
                      <StatusPill
                        tone={complaint.status === 'respondido' ? 'green' : complaint.status === 'en_proceso' ? 'blue' : 'gold'}
                      >
                        {t(
                          complaint.status === 'respondido'
                            ? 'Respondido'
                            : complaint.status === 'en_proceso'
                              ? 'En proceso'
                              : 'Recibido',
                        )}
                      </StatusPill>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="rd-btn rd-btn-small rd-btn-ghost"
                        onClick={() => {
                          setOpenComplaint(openComplaint === complaint.code ? null : complaint.code);
                          setResponse(complaint.response ?? '');
                        }}
                      >
                        {openComplaint === complaint.code ? t('Cerrar') : t('Abrir')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {activeComplaint && (
            <section className="rd-detailpanel">
              <div className="rd-detailpanel-head">
                <div>
                  <p className="rd-kicker">{activeComplaint.code}</p>
                  <h2>{activeComplaint.name}</h2>
                  <p className="rd-muted">
                    {activeComplaint.email} · {activeComplaint.phone} · {activeComplaint.item}
                  </p>
                </div>
                <StatusPill
                  tone={activeComplaint.status === 'respondido' ? 'green' : activeComplaint.status === 'en_proceso' ? 'blue' : 'gold'}
                >
                  {t(
                    activeComplaint.status === 'respondido'
                      ? 'Respondido'
                      : activeComplaint.status === 'en_proceso'
                        ? 'En proceso'
                        : 'Recibido',
                  )}
                </StatusPill>
              </div>
              <div className="rd-detailpanel-grid">
                <div>
                  <h3>{t('Detalle')}</h3>
                  <p className="rd-muted">{activeComplaint.detail}</p>
                  <p className="rd-ordernote">
                    <b>{t('Pedido del consumidor:')}</b> {activeComplaint.request}
                  </p>
                </div>
                <div>
                  <h3>{t('Respuesta')}</h3>
                  <textarea
                    className="rd-responsebox"
                    value={response}
                    onChange={(event) => setResponse(event.target.value)}
                    placeholder={t('Escribe la respuesta que verá el consumidor con su código.')}
                  />
                  <button
                    type="button"
                    className="rd-btn rd-btn-ink"
                    onClick={() => {
                      if (response.trim().length < 10) {
                        notify(t('La respuesta necesita al menos 10 caracteres.'), 'warning');
                        return;
                      }
                      respondComplaint(activeComplaint.code, response.trim());
                      notify(
                        t('Reclamo respondido. El consumidor puede verlo con su código.'),
                        'success',
                      );
                    }}
                  >
                    {t('Enviar respuesta')}
                  </button>
                  <p className="rd-demonote">
                    {t('Plazo legal: 15 días hábiles desde el registro.')}
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      <DemoNote />
    </div>
  );
}

export function KioskView() {
  const { orders, stores, updateOrder, notify } = useDemo();
  const { t, tf } = useLang();
  const store = stores.find((item) => item.slug === MERCHANT_STORE) ?? stores[0];
  const storeOrders = orders.filter((order) => order.storeSlug === store.slug);

  const [pin, setPin] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [pinError, setPinError] = useState('');
  const [code, setCode] = useState('');
  const [found, setFound] = useState<Order | null>(null);
  const [searchError, setSearchError] = useState('');
  const [delivered, setDelivered] = useState<Order | null>(null);
  const [listTab, setListTab] = useState<'listos' | 'preparacion'>('listos');

  const ready = storeOrders.filter((order) => order.status === 'listo');
  const preparing = storeOrders.filter((order) => order.status === 'en_preparacion');
  const list = listTab === 'listos' ? ready : preparing;

  const keypad = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'enter'];

  function pressPin(key: string) {
    setPinError('');
    if (key === 'clear') {
      setPin('');
      return;
    }
    if (key === 'enter') {
      if (pin === '1234') {
        setUnlocked(true);
        setPin('');
      } else {
        setPinError(t('PIN incorrecto. Prueba con 1234.'));
        setPin('');
      }
      return;
    }
    const next = `${pin}${key}`.slice(0, 4);
    setPin(next);
    if (next.length === 4) {
      if (next === '1234') {
        setUnlocked(true);
        setPin('');
      } else {
        setPinError(t('PIN incorrecto. Prueba con 1234.'));
        setPin('');
      }
    }
  }

  function search() {
    setSearchError('');
    setDelivered(null);
    const normalized = code.replace(/\D/g, '');
    if (normalized.length !== 6) {
      setSearchError(t('El código de retiro tiene 6 dígitos.'));
      return;
    }
    const order = storeOrders.find((item) => item.pickupCode === normalized);
    if (!order) {
      setSearchError(t('No encontramos un pedido con ese código en esta tienda.'));
      setFound(null);
      return;
    }
    setFound(order);
  }

  return (
    <div className="rd-kiosk">
      <header className="rd-kiosk-head">
        <div className="rd-kiosk-brand">
          <span className="rd-kiosk-mark" aria-hidden="true">U</span>
          <div>
            <b>{t('UMANTAI · Kiosco de retiro')}</b>
            <span>{store.name} · {store.address}</span>
          </div>
        </div>
        <div className="rd-kiosk-tools">
          <StatusPill tone="green">{t('Terminal activa')}</StatusPill>
          {unlocked && (
            <button
              type="button"
              className="rd-btn rd-btn-ghost rd-btn-small"
              onClick={() => {
                setUnlocked(false);
                setFound(null);
                setDelivered(null);
                setCode('');
              }}
            >
              <Lock size={13} aria-hidden="true" /> {t('Bloquear')}
            </button>
          )}
        </div>
      </header>

      {!unlocked ? (
        <section className="rd-kiosk-gate">
          <div className="rd-kiosk-gatecard">
            <p className="rd-kicker">{t('Terminal del mostrador')}</p>
            <h1>{t('Ingresa el PIN del dispositivo')}</h1>
            <p className="rd-muted">
              {tf(
                'Esta tablet está vinculada a {store}. El PIN evita que un cliente entre al panel.',
                { store: store.name },
              )}
            </p>

            <div
              className="rd-pindots"
              aria-label={tf('PIN ingresado: {count} de 4', { count: pin.length })}
            >
              {[0, 1, 2, 3].map((index) => (
                <span key={index} className={index < pin.length ? 'is-filled' : ''} />
              ))}
            </div>

            {pinError && <p className="rd-formerror">{pinError}</p>}

            <div className="rd-keypad">
              {keypad.map((key) => (
                <button
                  key={key}
                  type="button"
                  className={key === 'enter' ? 'is-enter' : key === 'clear' ? 'is-clear' : ''}
                  onClick={() => pressPin(key)}
                >
                  {key === 'clear' ? '⌫' : key === 'enter' ? 'OK' : key}
                </button>
              ))}
            </div>

            <p className="rd-demonote">{t('PIN de demostración: 1234')}</p>
          </div>
        </section>
      ) : (
        <section className="rd-kiosk-body">
          <div className="rd-kiosk-orders">
            <div className="rd-kiosk-orders-head">
              <div>
                <p className="rd-kicker">{t('Mostrador')}</p>
                <h2>{t('Pedidos del día')}</h2>
              </div>
              <div className="rd-kiosk-tabs">
                <button
                  type="button"
                  className={listTab === 'listos' ? 'is-active' : ''}
                  onClick={() => setListTab('listos')}
                >
                  {tf('Listos ({count})', { count: ready.length })}
                </button>
                <button
                  type="button"
                  className={listTab === 'preparacion' ? 'is-active' : ''}
                  onClick={() => setListTab('preparacion')}
                >
                  {tf('En preparación ({count})', { count: preparing.length })}
                </button>
              </div>
            </div>

            {list.length === 0 ? (
              <div className="rd-kiosk-empty">
                <Package size={24} strokeWidth={1.3} aria-hidden="true" />
                <p>
                  {listTab === 'listos'
                    ? t(
                        'No hay pedidos listos para entregar. Marca uno como listo desde el panel del comercio.',
                      )
                    : t('No hay pedidos en preparación.')}
                </p>
              </div>
            ) : (
              <ul className="rd-kiosk-list">
                {list.map((order) => (
                  <li key={order.code}>
                    <div>
                      <b>{order.customer.name}</b>
                      <span>
                        {order.code} ·{' '}
                        {order.items.length === 1
                          ? tf('{count} artículo', { count: order.items.length })
                          : tf('{count} artículos', { count: order.items.length })}{' '}
                        · {money(order.total)}
                      </span>
                    </div>
                    <strong>{order.pickupCode.slice(0, 3)} {order.pickupCode.slice(3)}</strong>
                    <button
                      type="button"
                      className="rd-btn rd-btn-small rd-btn-ghost"
                      onClick={() => {
                        setCode(order.pickupCode);
                        setSearchError('');
                        setFound(order);
                      }}
                    >
                      {t('Cargar')}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rd-kiosk-panel">
            {delivered ? (
              <div className="rd-kiosk-success">
                <span className="rd-kiosk-check" aria-hidden="true">✓</span>
                <p className="rd-kicker">{t('Entregado')}</p>
                <h2>{tf('Pedido {code}', { code: delivered.code })}</h2>
                <p className="rd-muted">
                  {tf('Entrega registrada a nombre de {name}. El pedido ya no aparece como listo.', {
                    name: delivered.customer.name,
                  })}
                </p>
                <button
                  type="button"
                  className="rd-btn rd-btn-ink rd-full"
                  onClick={() => {
                    setDelivered(null);
                    setFound(null);
                    setCode('');
                  }}
                >
                  {t('Siguiente pedido')}
                </button>
              </div>
            ) : found ? (
              <div className="rd-kiosk-found">
                <p className="rd-kicker">{tf('Código {code}', { code: found.pickupCode })}</p>
                <h2>{found.customer.name}</h2>
                <p className="rd-muted">{found.code} · {formatDate(found.createdAt)}</p>
                <ul className="rd-orderitems">
                  {found.items.map((item) => (
                    <li key={item.productId}>
                      <span>{t(item.name)} <small>× {item.qty}</small></span>
                      <b>{money(item.price * item.qty)}</b>
                    </li>
                  ))}
                </ul>
                <p className="rd-detailtotal">
                  {t('Total')} <b>{money(found.total)}</b>
                </p>
                {found.status === 'listo' ? (
                  <button
                    type="button"
                    className="rd-btn rd-btn-ink rd-full"
                    onClick={() => {
                      updateOrder(found.code, { status: 'entregado' });
                      setDelivered(found);
                      setFound(null);
                      notify(tf('Pedido {code} entregado.', { code: found.code }), 'success');
                    }}
                  >
                    <Check size={15} aria-hidden="true" /> {t('Entregar pedido')}
                  </button>
                ) : (
                  <p className="rd-formerror">
                    {t(
                      'Este pedido está en preparación. La tienda debe marcarlo como listo antes de entregarlo.',
                    )}
                  </p>
                )}
                <button
                  type="button"
                  className="rd-btn rd-btn-ghost rd-full"
                  onClick={() => {
                    setFound(null);
                    setCode('');
                  }}
                >
                  {t('Volver a buscar')}
                </button>
              </div>
            ) : (
              <div className="rd-kiosk-search">
                <p className="rd-kicker">{t('Entrega')}</p>
                <h2>{t('Busca el código de retiro')}</h2>
                <p className="rd-muted">{t('Pídele al cliente los 6 dígitos de su pedido.')}</p>
                <label className="rd-kiosk-codeinput">
                  <span>{t('Código')}</span>
                  <input
                    value={code}
                    onChange={(event) => {
                      setCode(event.target.value.replace(/\D/g, '').slice(0, 6));
                      setSearchError('');
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') search();
                    }}
                    inputMode="numeric"
                    placeholder="482916"
                    aria-label={t('Código de retiro')}
                  />
                </label>
                {searchError && <p className="rd-formerror">{searchError}</p>}
                <button type="button" className="rd-btn rd-btn-ink rd-full" onClick={search}>
                  {t('Buscar pedido')}
                </button>
                <p className="rd-demonote">
                  {t('Prueba con 482916 o 731045. Los códigos son de la demo.')}
                </p>
                <div className="rd-kiosk-hint">
                  <Monitor size={16} aria-hidden="true" />
                  <p>
                    {t(
                      'Al entregar, el pedido pasa a «Entregado» y el código deja de estar activo. El cliente lo ve actualizado en su seguimiento.',
                    )}
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
