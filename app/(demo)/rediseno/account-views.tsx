'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BadgeCheck, Check, LogOut, ShieldCheck, Store } from 'lucide-react';
import { useState } from 'react';
import { DEMO_PROFILE, PLANS, STORE_CATEGORIES, formatDate, money } from './mock';
import { useLang } from './i18n';
import { DemoNote, EmptyState, Field, SectionHead } from './parts';
import { LangToggle, OrderStatusPill, PageIntro, StatusPill, useDemo } from './ui';

type AccountTab = 'perfil' | 'pedidos' | 'seguridad' | 'preferencias';

const ACCOUNT_TABS: Array<{ id: AccountTab; label: string }> = [
  { id: 'perfil', label: 'Perfil' },
  { id: 'pedidos', label: 'Mis pedidos' },
  { id: 'seguridad', label: 'Seguridad' },
  { id: 'preferencias', label: 'Preferencias' },
];

export function AccountView() {
  const {
    profile,
    orders,
    stores,
    signIn,
    signOut,
    updateProfile,
    notify,
  } = useDemo();
  const { lang, t, tf } = useLang();
  const [tab, setTab] = useState<AccountTab>('perfil');
  const [form, setForm] = useState({
    name: profile?.name ?? '',
    email: profile?.email ?? '',
    phone: profile?.phone ?? '',
    document: profile?.document ?? '',
  });
  const [passwords, setPasswords] = useState({ current: '', next: '', repeat: '' });
  const [prefs, setPrefs] = useState({ email: true, whatsapp: true, orders: true, offers: false });
  const [login, setLogin] = useState({ email: 'ana@correo.pe', password: 'demo1234' });

  if (!profile) {
    return (
      <div className="rd-page">
        <PageIntro
          kicker={t('Mi cuenta')}
          title={t('Entra para ver tus pedidos')}
          sub={t(
            'En esta demo puedes entrar con la cuenta de ejemplo: no se envía ningún correo ni se crea un usuario real.',
          )}
        />
        <div className="rd-authcard rd-authcard-inline">
          <h2>{t('Ingresar')}</h2>
          <form
            className="rd-formgrid"
            onSubmit={(event) => {
              event.preventDefault();
              if (!login.email.includes('@')) {
                notify(t('Escribe un correo válido.'), 'warning');
                return;
              }
              signIn(login.email);
              setForm({
                name: DEMO_PROFILE.name,
                email: login.email,
                phone: DEMO_PROFILE.phone,
                document: DEMO_PROFILE.document,
              });
              notify(t('Sesión de demostración iniciada.'), 'success');
            }}
          >
            <Field label={t('Correo')}>
              <input
                type="email"
                value={login.email}
                onChange={(event) => setLogin({ ...login, email: event.target.value })}
                autoComplete="email"
              />
            </Field>
            <Field label={t('Contraseña')} hint={t('Cualquier contraseña funciona en la demo.')}>
              <input
                type="password"
                value={login.password}
                onChange={(event) => setLogin({ ...login, password: event.target.value })}
                autoComplete="current-password"
              />
            </Field>
            <button type="submit" className="rd-btn rd-btn-ink rd-full">
              {t('Entrar con la cuenta demo')}
            </button>
            <Link href="/rediseno/ingresar" className="rd-textlink rd-center">
              {t('Crear una cuenta')}
            </Link>
          </form>
        </div>
        <DemoNote />
      </div>
    );
  }

  const myOrders = orders;

  function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    if (!form.name.trim() || !form.email.includes('@')) {
      notify(t('Revisa tu nombre y correo antes de guardar.'), 'warning');
      return;
    }
    updateProfile(form);
    notify(t('Perfil actualizado.'), 'success');
  }

  function changePassword(event: React.FormEvent) {
    event.preventDefault();
    if (passwords.next.length < 8) {
      notify(t('La nueva contraseña necesita al menos 8 caracteres.'), 'warning');
      return;
    }
    if (passwords.next !== passwords.repeat) {
      notify(t('Las contraseñas no coinciden.'), 'warning');
      return;
    }
    setPasswords({ current: '', next: '', repeat: '' });
    notify(t('Contraseña actualizada (simulado).'), 'success');
  }

  return (
    <div className="rd-page">
      <PageIntro
        kicker={t('Mi cuenta')}
        title={tf('Hola, {name}', { name: profile.name.split(' ')[0] })}
        sub={t('Tus datos, tus pedidos y la seguridad de tu cuenta, todo en un lugar.')}
        aside={
          <button type="button" className="rd-btn rd-btn-ghost" onClick={() => signOut()}>
            <LogOut size={14} aria-hidden="true" /> {t('Cerrar sesión')}
          </button>
        }
      />

      <div className="rd-accounttop">
        <div className="rd-verifycard">
          <BadgeCheck size={19} aria-hidden="true" />
          <div>
            <b>{profile.verified ? t('Correo verificado') : t('Verifica tu correo')}</b>
            <p>
              {profile.verified
                ? tf('{email} · te avisamos ahí cuando un pedido esté listo.', { email: profile.email })
                : t('Te enviamos un enlace para confirmar tu correo.')}
            </p>
          </div>
          <button
            type="button"
            className="rd-btn rd-btn-ghost rd-btn-small"
            onClick={() => {
              updateProfile({ verified: true });
              notify(t('Correo verificado en la demo.'), 'success');
            }}
          >
            {profile.verified ? t('Reenviar enlace') : t('Verificar ahora')}
          </button>
        </div>
        <div className="rd-quicklinks">
          <Link href="/rediseno/pedido/UM-9F3A" className="rd-quicklink">
            <span>{t('Seguir un pedido')}</span>
            <b>UM-9F3A →</b>
          </Link>
          <Link href="/rediseno/reclamaciones" className="rd-quicklink">
            <span>{t('Libro de reclamaciones')}</span>
            <b>{t('Abrir hoja →')}</b>
          </Link>
        </div>
      </div>

      <div className="rd-tabs" role="tablist" aria-label={t('Secciones de la cuenta')}>
        {ACCOUNT_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`rd-tab${tab === item.id ? ' is-active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {t(item.label)}
          </button>
        ))}
      </div>

      {tab === 'perfil' && (
        <div className="rd-accountgrid">
          <form className="rd-card" onSubmit={saveProfile}>
            <h2>{t('Datos personales')}</h2>
            <p className="rd-muted">{t('La tienda ve tu nombre y celular para coordinar el retiro.')}</p>
            <div className="rd-formgrid is-2 rd-formtop">
              <Field label={t('Nombre y apellido')}>
                <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
              </Field>
              <Field label={t('DNI')}>
                <input
                  value={form.document}
                  onChange={(event) => setForm({ ...form, document: event.target.value })}
                  inputMode="numeric"
                />
              </Field>
              <Field label={t('Correo')}>
                <input
                  type="email"
                  value={form.email}
                  onChange={(event) => setForm({ ...form, email: event.target.value })}
                />
              </Field>
              <Field label={t('Celular')}>
                <input
                  value={form.phone}
                  onChange={(event) => setForm({ ...form, phone: event.target.value })}
                  inputMode="tel"
                />
              </Field>
            </div>
            <button type="submit" className="rd-btn rd-btn-ink">
              {t('Guardar cambios')}
            </button>
          </form>

          <aside className="rd-card">
            <p className="rd-kicker">{t('Resumen')}</p>
            <h3>
              {myOrders.length === 1
                ? tf('{count} pedido guardado', { count: myOrders.length })
                : tf('{count} pedidos guardados', { count: myOrders.length })}
            </h3>
            <ul className="rd-summaryfacts">
              <li>
                <span>{t('Pedidos entregados')}</span>
                <b>{myOrders.filter((order) => order.status === 'entregado').length}</b>
              </li>
              <li>
                <span>{t('En curso')}</span>
                <b>{myOrders.filter((order) => order.status !== 'entregado' && order.status !== 'cancelado').length}</b>
              </li>
              <li>
                <span>{t('Tiendas distintas')}</span>
                <b>{new Set(myOrders.map((order) => order.storeSlug)).size}</b>
              </li>
            </ul>
            <button type="button" className="rd-btn rd-btn-ghost rd-full" onClick={() => setTab('pedidos')}>
              {t('Ver mis pedidos')}
            </button>
            <p className="rd-demonote">{t('Los pedidos de esta demo viven en este navegador.')}</p>
          </aside>
        </div>
      )}

      {tab === 'pedidos' && (
        <div className="rd-orderslist">
          {myOrders.length === 0 ? (
            <EmptyState
              title={t('Aún no hay pedidos')}
              body={t(
                'Haz una compra en el barrio y aparecerá acá con su estado y su código de retiro.',
              )}
              action={
                <Link href="/rediseno/buscar" className="rd-btn rd-btn-ink">
                  {t('Buscar productos')}
                </Link>
              }
            />
          ) : (
            myOrders.map((order) => {
              const store = stores.find((item) => item.slug === order.storeSlug);
              return (
                <Link key={order.code} href={`/rediseno/pedido/${order.code}`} className="rd-orderrow">
                  <div className="rd-orderrow-main">
                    <b>{order.code}</b>
                    <span>
                      {store?.name} ·{' '}
                      {order.items.length === 1
                        ? tf('{count} producto', { count: order.items.length })
                        : tf('{count} productos', { count: order.items.length })}
                    </span>
                    <small>{formatDate(order.createdAt)}</small>
                  </div>
                  <div className="rd-orderrow-total">
                    <b>{money(order.total)}</b>
                    <OrderStatusPill status={order.status} />
                  </div>
                  <span className="rd-orderrow-arrow" aria-hidden="true">
                    →
                  </span>
                </Link>
              );
            })
          )}
          <p className="rd-demonote">
            {t(
              'En una cuenta real solo verías tus pedidos. Acá listamos todos los guardados en la demo para que puedas abrir cualquiera.',
            )}
          </p>
        </div>
      )}

      {tab === 'seguridad' && (
        <div className="rd-accountgrid">
          <form className="rd-card" onSubmit={changePassword}>
            <h2>{t('Cambiar contraseña')}</h2>
            <p className="rd-muted">{t('Usa al menos 8 caracteres. En la demo no se guarda nada.')}</p>
            <div className="rd-formgrid rd-formtop">
              <Field label={t('Contraseña actual')}>
                <input
                  type="password"
                  value={passwords.current}
                  onChange={(event) => setPasswords({ ...passwords, current: event.target.value })}
                  autoComplete="current-password"
                />
              </Field>
              <Field label={t('Nueva contraseña')}>
                <input
                  type="password"
                  value={passwords.next}
                  onChange={(event) => setPasswords({ ...passwords, next: event.target.value })}
                  autoComplete="new-password"
                />
              </Field>
              <Field label={t('Repetir nueva contraseña')}>
                <input
                  type="password"
                  value={passwords.repeat}
                  onChange={(event) => setPasswords({ ...passwords, repeat: event.target.value })}
                  autoComplete="new-password"
                />
              </Field>
            </div>
            <button type="submit" className="rd-btn rd-btn-ink">
              {t('Actualizar contraseña')}
            </button>
          </form>

          <div className="rd-card">
            <h2>{t('Sesiones activas')}</h2>
            <ul className="rd-sessions">
              <li>
                <ShieldCheck size={16} aria-hidden="true" />
                <div>
                  <b>{t('Este dispositivo')}</b>
                  <span>{t('Chrome · Lima, Perú · ahora')}</span>
                </div>
                <StatusPill tone="green">{t('Actual')}</StatusPill>
              </li>
              <li>
                <ShieldCheck size={16} aria-hidden="true" />
                <div>
                  <b>{t('Celular')}</b>
                  <span>{t('Android · Lima, Perú · hace 2 días')}</span>
                </div>
                <button
                  type="button"
                  className="rd-textlink"
                  onClick={() => notify(t('Sesión del celular cerrada (simulado).'), 'info')}
                >
                  {t('Cerrar')}
                </button>
              </li>
            </ul>
            <button
              type="button"
              className="rd-btn rd-btn-danger rd-full"
              onClick={() =>
                notify(t('La eliminación de cuenta no está disponible en la demo.'), 'warning')
              }
            >
              {t('Eliminar mi cuenta')}
            </button>
          </div>
        </div>
      )}

      {tab === 'preferencias' && (
        <div className="rd-accountgrid">
          <div className="rd-card">
            <h2>{t('Cuándo te avisamos')}</h2>
            <p className="rd-muted">
              {t('Los avisos de pedido siempre se envían; estos son adicionales.')}
            </p>
            <div className="rd-switches">
              {(
                [
                  ['email', 'Correo', 'Resumen del pedido y comprobante de retiro.'],
                  ['whatsapp', 'WhatsApp', 'Aviso cuando la tienda marca el pedido como listo.'],
                  ['orders', 'Recordatorios', 'Si tu pedido lleva más de 24 horas sin recoger.'],
                  ['offers', 'Novedades del barrio', 'Productos nuevos de tiendas que ya conoces.'],
                ] as const
              ).map(([key, label, hint]) => (
                <label key={key} className="rd-switch">
                  <span>
                    <b>{t(label)}</b>
                    <small>{t(hint)}</small>
                  </span>
                  <input
                    type="checkbox"
                    checked={prefs[key]}
                    onChange={(event) => {
                      setPrefs({ ...prefs, [key]: event.target.checked });
                      notify(
                        tf('{label}: {state}.', {
                          label: t(label),
                          state: t(event.target.checked ? 'activado' : 'desactivado'),
                        }),
                        'info',
                      );
                    }}
                  />
                </label>
              ))}
            </div>
          </div>
          <aside className="rd-card">
            <p className="rd-kicker">{t('Idioma')}</p>
            <h3>{lang === 'es' ? t('Español (Perú)') : t('English (US)')}</h3>
            <div className="rd-formtop">
              <LangToggle />
            </div>
            <p className="rd-muted">
              {t(
                'Cambia toda la maqueta entre español e inglés con el selector del encabezado. La elección queda guardada en este navegador.',
              )}
            </p>
            <p className="rd-kicker rd-formtop">{t('Privacidad')}</p>
            <p className="rd-muted">
              {t(
                'Tu ubicación se usa solo para ordenar tiendas por cercanía y no se guarda en ningún servidor.',
              )}
            </p>
          </aside>
        </div>
      )}

      <DemoNote />
    </div>
  );
}

export function LoginView() {
  const router = useRouter();
  const { signIn, notify } = useDemo();
  const { t } = useLang();
  const [mode, setMode] = useState<'entrar' | 'crear'>('entrar');
  const [form, setForm] = useState({
    name: '',
    email: 'ana@correo.pe',
    phone: '',
    password: 'demo1234',
  });
  const [error, setError] = useState('');

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (!form.email.includes('@')) {
      setError(t('Escribe un correo válido.'));
      return;
    }
    if (form.password.length < 6) {
      setError(t('La contraseña necesita al menos 6 caracteres.'));
      return;
    }
    if (mode === 'crear' && !form.name.trim()) {
      setError(t('Escribe tu nombre para crear la cuenta.'));
      return;
    }
    signIn(form.email, form.name || undefined);
    notify(t('Sesión iniciada. No se envió ningún correo real.'), 'success');
    router.push('/rediseno/cuenta');
  }

  return (
    <div className="rd-page rd-authpage">
      <div className="rd-authsplit">
        <aside className="rd-authart">
          <Image src="/demo/mapa-bg.jpg" alt="" fill sizes="(max-width: 900px) 100vw, 46vw" />
          <div className="rd-authart-veil" aria-hidden="true" />
          <div className="rd-authart-body">
            <p className="rd-kicker is-light">{t('UMANTAI · El Mapa del Barrio')}</p>
            <h2>{t('La tienda de tu barrio, a un código de distancia.')}</h2>
            <p>
              {t(
                'Busca, paga con Yape o Plin y recoge hoy. Sin repartidor y sin comisión para la tienda.',
              )}
            </p>
            <ul className="rd-check-list rd-authlist">
              <li>
                <Check size={13} aria-hidden="true" /> {t('Stock de tiendas reales del barrio.')}
              </li>
              <li>
                <Check size={13} aria-hidden="true" /> {t('Código de retiro de 6 dígitos.')}
              </li>
              <li>
                <Check size={13} aria-hidden="true" /> {t('Libro de reclamaciones siempre disponible.')}
              </li>
            </ul>
          </div>
        </aside>

        <div className="rd-authcard">
          <div className="rd-authtabs" role="tablist" aria-label={t('Acceso')}>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'entrar'}
              className={mode === 'entrar' ? 'is-active' : ''}
              onClick={() => setMode('entrar')}
            >
              {t('Ingresar')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'crear'}
              className={mode === 'crear' ? 'is-active' : ''}
              onClick={() => setMode('crear')}
            >
              {t('Crear cuenta')}
            </button>
          </div>

          <h1>{mode === 'entrar' ? t('Hola de nuevo') : t('Únete al barrio')}</h1>
          <p className="rd-muted">
            {mode === 'entrar'
              ? t('Entra para seguir tus pedidos y guardar tus tiendas favoritas.')
              : t('Crea una cuenta de demostración: no se envía correo ni se guarda en un servidor.')}
          </p>

          <form className="rd-formgrid rd-formtop" onSubmit={submit}>
            {mode === 'crear' && (
              <Field label={t('Nombre y apellido')}>
                <input
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                  placeholder="Ana Quispe"
                  autoComplete="name"
                />
              </Field>
            )}
            <Field label={t('Correo')}>
              <input
                type="email"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                placeholder="ana@correo.pe"
                autoComplete="email"
              />
            </Field>
            {mode === 'crear' && (
              <Field label={t('Celular')}>
                <input
                  value={form.phone}
                  onChange={(event) => setForm({ ...form, phone: event.target.value })}
                  placeholder="987 654 321"
                  autoComplete="tel"
                />
              </Field>
            )}
            <Field
              label={t('Contraseña')}
              hint={t('En la demo cualquier contraseña de 6+ caracteres funciona.')}
            >
              <input
                type="password"
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
                autoComplete={mode === 'entrar' ? 'current-password' : 'new-password'}
              />
            </Field>

            {error && <p className="rd-formerror">{error}</p>}

            <button type="submit" className="rd-btn rd-btn-ink rd-full">
              {mode === 'entrar' ? t('Entrar') : t('Crear cuenta demo')}
            </button>
          </form>

          <div className="rd-authlinks">
            <button
              type="button"
              className="rd-textlink"
              onClick={() =>
                notify(t('Te enviaríamos un enlace, pero esta demo no envía correos.'), 'info')
              }
            >
              {t('Olvidé mi contraseña')}
            </button>
            <Link href="/rediseno/vender" className="rd-textlink">
              {t('Quiero vender')}
            </Link>
          </div>

          <p className="rd-demonote">
            {t(
              'Demo sin base de datos. No escribas contraseñas reales: la sesión se guarda solo en este navegador.',
            )}
          </p>
        </div>
      </div>
    </div>
  );
}

export function SellView() {
  const { notify } = useDemo();
  const { t, tf } = useLang();
  const [selectedPlan, setSelectedPlan] = useState('Barrio');
  const [sent, setSent] = useState(false);
  const [form, setForm] = useState({
    store: '',
    category: 'Telas y costura',
    district: 'Miraflores',
    address: '',
    whatsapp: '',
    description: '',
  });
  const [error, setError] = useState('');

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (!form.store.trim() || !form.address.trim() || form.whatsapp.replace(/\D/g, '').length < 9) {
      setError(t('Completa el nombre de la tienda, la dirección y un WhatsApp de 9 dígitos.'));
      return;
    }
    setSent(true);
    notify(t('Solicitud simulada enviada. No se creó ninguna tienda real.'), 'success');
  }

  return (
    <div className="rd-page rd-sellpage">
      <section className="rd-sellhero">
        <div>
          <p className="rd-kicker">{t('Para comercios del barrio')}</p>
          <h1>{t('Tu tienda ya tiene clientes a pocas cuadras.')}</h1>
          <p>
            {t(
              'Publica tu catálogo con stock real, recibe pedidos con comprobante y entrega con código de retiro. Tú sigues atendiendo el mostrador como siempre.',
            )}
          </p>
          <div className="rd-sellhero-actions">
            <a href="#solicitud" className="rd-btn rd-btn-ink">
              {t('Empezar solicitud')}
            </a>
            <a href="#planes" className="rd-btn rd-btn-ghost">
              {t('Ver planes')}
            </a>
          </div>
          <ul className="rd-sellstats">
            <li>
              <b>0%</b>
              <span>{t('comisión por venta')}</span>
            </li>
            <li>
              <b>1</b>
              <span>{t('código para entregar')}</span>
            </li>
            <li>
              <b>15 min</b>
              <span>{t('para publicar tu catálogo')}</span>
            </li>
          </ul>
        </div>
        <div className="rd-sellhero-art">
          <Image src="/demo/mapa-apples.jpg" alt="" fill sizes="(max-width: 900px) 100vw, 420px" />
          <span className="rd-sellhero-note">{t('Tu vitrina, dentro del mapa del barrio.')}</span>
        </div>
      </section>

      <section className="rd-section rd-section-flat">
        <SectionHead kicker={t('Qué ganas')} title={t('Menos intermediarios, más vecinos')} />
        <div className="rd-benefits">
          <article>
            <Store size={20} aria-hidden="true" />
            <h3>{t('Tu vitrina, con tu nombre')}</h3>
            <p>
              {t(
                'La tienda conserva su identidad, sus horarios y sus medios de pago. No la escondemos detrás de un catálogo genérico.',
              )}
            </p>
          </article>
          <article>
            <BadgeCheck size={20} aria-hidden="true" />
            <h3>{t('Stock que se puede cumplir')}</h3>
            <p>
              {t(
                'Publicas lo que tienes y el comprador ve disponibilidad real antes de pedir. Menos mensajes de «¿te queda?».',
              )}
            </p>
          </article>
          <article>
            <ShieldCheck size={20} aria-hidden="true" />
            <h3>{t('Pago directo, sin pasarela')}</h3>
            <p>
              {t(
                'Yape, Plin, transferencia o efectivo. El comprador sube su captura y tú la apruebas desde el celular.',
              )}
            </p>
          </article>
        </div>
      </section>

      <section className="rd-section" id="solicitud">
        <SectionHead kicker={t('Solicitud')} title={t('Cuéntanos de tu tienda')} />
        {sent ? (
          <div className="rd-card rd-successcard">
            <span className="rd-successmark" aria-hidden="true">
              ✓
            </span>
            <h2>{t('Recibimos tu solicitud')}</h2>
            <p className="rd-muted">
              {tf(
                'En una operación real revisaríamos {store} en menos de 24 horas. En esta demo no se creó nada: el formulario es parte del recorrido visual.',
                { store: form.store || t('tu tienda') },
              )}
            </p>
            <ol className="rd-steps">
              <li>
                <span>1</span>
                <div>
                  <b>{t('Revisión de la tienda')}</b>
                  <p>{t('Validamos RUC, dirección y categoría.')}</p>
                </div>
              </li>
              <li>
                <span>2</span>
                <div>
                  <b>{t('Catálogo y pagos')}</b>
                  <p>{t('Cargas productos, horarios y tus números de Yape/Plin.')}</p>
                </div>
              </li>
              <li>
                <span>3</span>
                <div>
                  <b>{t('Primer pedido')}</b>
                  <p>{t('Te avisamos por WhatsApp y entregas con el código de retiro.')}</p>
                </div>
              </li>
            </ol>
            <div className="rd-modal-actions">
              <button type="button" className="rd-btn rd-btn-ghost" onClick={() => setSent(false)}>
                {t('Enviar otra solicitud')}
              </button>
              <Link href="/rediseno/negocio" className="rd-btn rd-btn-ink">
                {t('Ver el panel del comercio')}
              </Link>
            </div>
          </div>
        ) : (
          <form className="rd-card rd-sellform" onSubmit={submit}>
            <div className="rd-sellform-grid">
              <Field label={t('Nombre de la tienda')}>
                <input
                  value={form.store}
                  onChange={(event) => setForm({ ...form, store: event.target.value })}
                  placeholder="Telas del Sur"
                />
              </Field>
              <Field label={t('Categoría')}>
                <select
                  value={form.category}
                  onChange={(event) => setForm({ ...form, category: event.target.value })}
                >
                  {STORE_CATEGORIES.map((category) => (
                    <option key={category}>{t(category)}</option>
                  ))}
                </select>
              </Field>
              <Field label={t('Distrito')}>
                <select
                  value={form.district}
                  onChange={(event) => setForm({ ...form, district: event.target.value })}
                >
                  {['Miraflores', 'Surquillo', 'Barranco', 'San Isidro', 'Lince'].map((district) => (
                    <option key={district}>{district}</option>
                  ))}
                </select>
              </Field>
              <Field label={t('Dirección')}>
                <input
                  value={form.address}
                  onChange={(event) => setForm({ ...form, address: event.target.value })}
                  placeholder="Av. Grau 1240"
                />
              </Field>
              <Field label="WhatsApp">
                <input
                  value={form.whatsapp}
                  onChange={(event) => setForm({ ...form, whatsapp: event.target.value })}
                  placeholder="999 111 222"
                  inputMode="tel"
                />
              </Field>
              <Field label={t('Plan de interés')}>
                <select value={selectedPlan} onChange={(event) => setSelectedPlan(event.target.value)}>
                  {PLANS.map((plan) => (
                    <option key={plan.name}>{t(plan.name)}</option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label={t('¿Qué vendes?')}>
              <textarea
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
                placeholder={t('Telas por metro, hilos y botones para costura de barrio.')}
              />
            </Field>
            {error && <p className="rd-formerror">{error}</p>}
            <div className="rd-sellform-foot">
              <p className="rd-muted">{t('Sin costo de alta. Puedes cambiar de plan cuando quieras.')}</p>
              <button type="submit" className="rd-btn rd-btn-ink">
                {t('Enviar solicitud')}
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="rd-section" id="planes">
        <SectionHead kicker={t('Planes')} title={t('Elige cuánto necesitas hoy')} />
        <div className="rd-plangrid">
          {PLANS.map((plan) => (
            <article
              key={plan.name}
              className={`rd-plancard${plan.name === 'Barrio' ? ' is-featured' : ''}`}
            >
              {plan.name === 'Barrio' && <span className="rd-planflag">{t('Más elegido')}</span>}
              <h3>{t(plan.name)}</h3>
              <p className="rd-muted">{t(plan.tagline)}</p>
              <p className="rd-planprice">
                {plan.price === 0 ? t('Gratis') : money(plan.price)}
                {plan.price > 0 && <small>{t(' / mes')}</small>}
              </p>
              <p className="rd-plancommission">{t(plan.commission)}</p>
              <ul className="rd-check-list">
                {plan.features.map((feature) => (
                  <li key={feature}>
                    <Check size={13} aria-hidden="true" /> {t(feature)}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className={`rd-btn rd-full ${plan.name === 'Barrio' ? 'rd-btn-ink' : 'rd-btn-ghost'}`}
                onClick={() => {
                  setSelectedPlan(plan.name);
                  setSent(false);
                  notify(tf('Plan {plan} seleccionado en la solicitud.', { plan: t(plan.name) }), 'info');
                  document.getElementById('solicitud')?.scrollIntoView({ behavior: 'smooth' });
                }}
              >
                {tf('Elegir {plan}', { plan: t(plan.name) })}
              </button>
            </article>
          ))}
        </div>
      </section>

      <section className="rd-section">
        <SectionHead kicker={t('Antes de empezar')} title={t('Preguntas de comerciantes')} />
        <div className="rd-faq">
          <details>
            <summary>{t('¿Necesito RUC para vender?')}</summary>
            <p>
              {t(
                'Sí, para operar como comercio formal en Perú. En la demo no se valida ningún documento.',
              )}
            </p>
          </details>
          <details>
            <summary>{t('¿UMANTAI cobra comisión por venta?')}</summary>
            <p>
              {t('No. Se paga solo el plan mensual. El pago va directo del comprador a la tienda.')}
            </p>
          </details>
          <details>
            <summary>{t('¿Quién entrega el pedido?')}</summary>
            <p>
              {t(
                'El cliente lo recoge en tu mostrador con un código de 6 dígitos. No hay flota ni logística propia.',
              )}
            </p>
          </details>
          <details>
            <summary>{t('¿Puedo pausar mi tienda?')}</summary>
            <p>{t('Sí. Desde el panel del comercio puedes pausar pedidos sin borrar tu catálogo.')}</p>
          </details>
        </div>
      </section>

      <DemoNote />
    </div>
  );
}
