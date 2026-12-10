'use client';

import Link from 'next/link';
import { Check, Clock, Mail, MapPin, MessageCircle, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { COMPLAINT_STATUS, formatDate, formatDay, type Complaint } from './mock';
import { useLang } from './i18n';
import { DemoNote, Field } from './parts';
import { PageIntro, StatusPill, useDemo } from './ui';

const COMPLAINT_STEPS: Array<{ id: Complaint['status']; label: string; hint: string }> = [
  { id: 'recibido', label: 'Recibido', hint: 'La hoja quedó registrada con su código.' },
  { id: 'en_proceso', label: 'En proceso', hint: 'La tienda está revisando el caso.' },
  { id: 'respondido', label: 'Respondido', hint: 'Ya hay una respuesta para el consumidor.' },
];

export function ComplaintsView() {
  const { complaints, addComplaint, notify } = useDemo();
  const { t, tf } = useLang();
  const [form, setForm] = useState({
    kind: 'reclamo' as 'reclamo' | 'queja',
    name: '',
    document: '',
    email: '',
    phone: '',
    item: '',
    amount: '',
    detail: '',
    request: '',
    consent: false,
  });
  const [error, setError] = useState('');
  const [created, setCreated] = useState<Complaint | null>(null);
  const [lookup, setLookup] = useState('');
  const [lookupError, setLookupError] = useState('');
  const [found, setFound] = useState<Complaint | null>(null);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (form.name.trim().length < 3) {
      setError(t('Escribe tu nombre completo.'));
      return;
    }
    if (form.document.replace(/\D/g, '').length !== 8) {
      setError(t('El DNI debe tener 8 dígitos.'));
      return;
    }
    if (!form.email.includes('@')) {
      setError(t('Necesitamos un correo válido para responderte.'));
      return;
    }
    if (form.phone.replace(/\D/g, '').length < 9) {
      setError(t('El celular debe tener 9 dígitos.'));
      return;
    }
    if (!form.item.trim()) {
      setError(t('Indica el producto o servicio relacionado.'));
      return;
    }
    if (form.detail.trim().length < 20) {
      setError(t('Cuéntanos qué pasó con al menos 20 caracteres.'));
      return;
    }
    if (form.request.trim().length < 10) {
      setError(t('Escribe qué solución esperas.'));
      return;
    }
    if (!form.consent) {
      setError(t('Necesitamos tu consentimiento para tratar la reclamación.'));
      return;
    }

    const complaint = addComplaint({
      kind: form.kind,
      name: form.name.trim(),
      document: form.document.replace(/\D/g, ''),
      email: form.email.trim(),
      phone: form.phone.trim(),
      item: form.item.trim(),
      amount: form.amount ? Number(form.amount) : null,
      detail: form.detail.trim(),
      request: form.request.trim(),
    });
    setCreated(complaint);
    notify(tf('Hoja registrada con el código {code}.', { code: complaint.code }), 'success');
  }

  function search(event: React.FormEvent) {
    event.preventDefault();
    setLookupError('');
    const code = lookup.trim().toUpperCase();
    if (!code) {
      setLookupError(t('Escribe el código de tu hoja.'));
      return;
    }
    const complaint = complaints.find((item) => item.code.toUpperCase() === code);
    if (!complaint) {
      setFound(null);
      setLookupError(t('No encontramos una hoja con ese código en este navegador.'));
      return;
    }
    setFound(complaint);
  }

  return (
    <div className="rd-page">
      <PageIntro
        kicker={t('Libro de Reclamaciones')}
        title={t('Hoja de reclamación virtual')}
        sub={t(
          'Conforme al Código de Protección y Defensa del Consumidor. Registrar tu reclamo es gratuito y no necesitas iniciar sesión.',
        )}
        aside={
          <span className="rd-legalbadge">
            <ShieldCheck size={15} aria-hidden="true" /> {t('Plazo legal: 15 días hábiles')}
          </span>
        }
      />

      <div className="rd-complaintlayout">
        <div className="rd-complaintmain">
          {created ? (
            <section className="rd-card rd-successcard">
              <span className="rd-successmark" aria-hidden="true">✓</span>
              <p className="rd-kicker">{t('Hoja registrada')}</p>
              <h2>{created.code}</h2>
              <p className="rd-muted">
                {tf('Guarda este código: con él puedes seguir la respuesta. La fecha límite es el {date}.', {
                  date: formatDay(created.dueAt),
                })}
              </p>
              <div className="rd-codeactions">
                <button
                  type="button"
                  className="rd-btn rd-btn-ink"
                  onClick={() => {
                    void navigator.clipboard?.writeText(created.code).catch(() => {});
                    notify(t('Código copiado.'), 'success');
                  }}
                >
                  {t('Copiar código')}
                </button>
                <button type="button" className="rd-btn rd-btn-ghost" onClick={() => window.print()}>
                  {t('Imprimir hoja')}
                </button>
              </div>
              <div className="rd-legalnote">
                <b>{t('¿Qué sigue?')}</b>
                <p>
                  {t(
                    'La tienda recibe la hoja y responde por correo. En esta demo la podrás seguir con el código en el buscador de abajo; no se envía ningún correo real.',
                  )}
                </p>
              </div>
              <button
                type="button"
                className="rd-textlink"
                onClick={() => {
                  setCreated(null);
                  setForm({
                    kind: 'reclamo',
                    name: '',
                    document: '',
                    email: '',
                    phone: '',
                    item: '',
                    amount: '',
                    detail: '',
                    request: '',
                    consent: false,
                  });
                }}
              >
                {t('Registrar otra hoja')}
              </button>
            </section>
          ) : (
            <form className="rd-card rd-complaintform" onSubmit={submit}>
              <div className="rd-complainthead">
                <div>
                  <p className="rd-kicker">{t('Hoja de reclamación')}</p>
                  <h2>{t('Cuéntanos qué pasó')}</h2>
                </div>
                <span className="rd-complaintnum">{t('N.º de hoja · se asigna al enviar')}</span>
              </div>

              <fieldset className="rd-kindfield">
                <legend>{t('Tipo')}</legend>
                <label className={form.kind === 'reclamo' ? 'is-active' : ''}>
                  <input
                    type="radio"
                    name="kind"
                    checked={form.kind === 'reclamo'}
                    onChange={() => setForm({ ...form, kind: 'reclamo' })}
                  />
                  <b>{t('Reclamo')}</b>
                  <span>{t('El producto o servicio no llegó como esperabas.')}</span>
                </label>
                <label className={form.kind === 'queja' ? 'is-active' : ''}>
                  <input
                    type="radio"
                    name="kind"
                    checked={form.kind === 'queja'}
                    onChange={() => setForm({ ...form, kind: 'queja' })}
                  />
                  <b>{t('Queja')}</b>
                  <span>{t('Maltrato o descontento con la atención, sin afectar el producto.')}</span>
                </label>
              </fieldset>

              <div className="rd-formgrid is-2">
                <Field label={t('Nombre completo')}>
                  <input
                    value={form.name}
                    onChange={(event) => setForm({ ...form, name: event.target.value })}
                    placeholder="Luis Ramos"
                    autoComplete="name"
                  />
                </Field>
                <Field label={t('DNI')}>
                  <input
                    value={form.document}
                    onChange={(event) => setForm({ ...form, document: event.target.value })}
                    placeholder="12345678"
                    inputMode="numeric"
                    maxLength={8}
                  />
                </Field>
                <Field label={t('Correo')}>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(event) => setForm({ ...form, email: event.target.value })}
                    placeholder="luis@correo.pe"
                    autoComplete="email"
                  />
                </Field>
                <Field label={t('Celular')}>
                  <input
                    value={form.phone}
                    onChange={(event) => setForm({ ...form, phone: event.target.value })}
                    placeholder="955 123 456"
                    inputMode="tel"
                    autoComplete="tel"
                  />
                </Field>
                <Field label={t('Producto o servicio')}>
                  <input
                    value={form.item}
                    onChange={(event) => setForm({ ...form, item: event.target.value })}
                    placeholder={t('Pedido UM-7C12 · Tela dril')}
                  />
                </Field>
                <Field label={t('Monto reclamado (opcional)')}>
                  <input
                    value={form.amount}
                    onChange={(event) => setForm({ ...form, amount: event.target.value })}
                    placeholder="96.00"
                    inputMode="decimal"
                  />
                </Field>
              </div>

              <Field label={t('Detalle de lo ocurrido')}>
                <textarea
                  value={form.detail}
                  onChange={(event) => setForm({ ...form, detail: event.target.value })}
                  placeholder={t(
                    'Describe qué pasó, cuándo y en qué tienda. Mínimo 20 caracteres.',
                  )}
                  maxLength={1200}
                />
              </Field>
              <Field label={t('¿Qué solución esperas?')}>
                <textarea
                  value={form.request}
                  onChange={(event) => setForm({ ...form, request: event.target.value })}
                  placeholder={t('Cambio del producto, devolución, corrección de la atención…')}
                  maxLength={600}
                />
              </Field>

              <label className="rd-consent">
                <input
                  type="checkbox"
                  checked={form.consent}
                  onChange={(event) => setForm({ ...form, consent: event.target.checked })}
                />
                <span>
                  {t(
                    'Autorizo el tratamiento de mis datos para atender esta reclamación y recibir la respuesta por correo.',
                  )}
                </span>
              </label>

              {error && <p className="rd-formerror">{error}</p>}

              <div className="rd-complaintfoot">
                <p className="rd-demonote">
                  {t('Esta hoja es parte de la maqueta: no se envía a ninguna tienda ni a INDECOPI.')}
                </p>
                <button type="submit" className="rd-btn rd-btn-ink">
                  {t('Registrar hoja')}
                </button>
              </div>
            </form>
          )}

          <section className="rd-card rd-tracking" id="seguimiento">
            <div className="rd-cardsplit">
              <h2>{t('Sigue tu hoja')}</h2>
              <span className="rd-muted">{t('Código de 6 dígitos con prefijo UMT')}</span>
            </div>
            <form className="rd-trackingform" onSubmit={search}>
              <input
                value={lookup}
                onChange={(event) => setLookup(event.target.value)}
                placeholder="UMT-R-2026-000098"
                aria-label={t('Código de la hoja de reclamación')}
              />
              <button type="submit" className="rd-btn rd-btn-ink">
                {t('Buscar')}
              </button>
            </form>
            {lookupError && <p className="rd-formerror">{lookupError}</p>}
            {!found && (
              <button
                type="button"
                className="rd-textlink"
                onClick={() => {
                  setLookup('UMT-R-2026-000098');
                  setFound(complaints.find((item) => item.code === 'UMT-R-2026-000098') ?? null);
                  setLookupError('');
                }}
              >
                {t('Probar con la hoja de ejemplo →')}
              </button>
            )}

            {found && (
              <div className="rd-trackingresult">
                <div className="rd-trackingresult-head">
                  <div>
                    <b>{found.code}</b>
                    <span>
                      {found.kind === 'reclamo' ? t('Reclamo') : t('Queja')} ·{' '}
                      {formatDate(found.createdAt)}
                    </span>
                  </div>
                  <StatusPill
                    tone={found.status === 'respondido' ? 'green' : found.status === 'en_proceso' ? 'blue' : 'gold'}
                  >
                    {t(COMPLAINT_STATUS[found.status].label)}
                  </StatusPill>
                </div>
                <ol className="rd-complaintsteps">
                  {COMPLAINT_STEPS.map((step) => {
                    const order = COMPLAINT_STEPS.findIndex((item) => item.id === found.status);
                    const index = COMPLAINT_STEPS.findIndex((item) => item.id === step.id);
                    return (
                      <li key={step.id} className={index <= order ? 'is-done' : ''}>
                        <span>{index + 1}</span>
                        <div>
                          <b>{t(step.label)}</b>
                          <small>{t(step.hint)}</small>
                        </div>
                      </li>
                    );
                  })}
                </ol>
                <p className="rd-legalnote">
                  <b>{t('Respuesta:')}</b>{' '}
                  {found.response ??
                    tf('Aún no hay respuesta. El plazo vence el {date}.', {
                      date: formatDay(found.dueAt),
                    })}
                </p>
                <p className="rd-muted">{found.detail}</p>
              </div>
            )}
          </section>
        </div>

        <aside className="rd-complaintaside">
          <section className="rd-card">
            <p className="rd-kicker">{t('Proveedor')}</p>
            <h3>UMANTAI S.A.C. <span className="rd-demo-tag">demo</span></h3>
            <ul className="rd-legaldata">
              <li><span>RUC</span><b>20600000000</b></li>
              <li><span>{t('Domicilio')}</span><b>Av. Larco 880, Miraflores, Lima</b></li>
              <li><span>{t('Correo')}</span><b>reclamos@umantai.com</b></li>
            </ul>
            <p className="rd-demonote">{t('Datos de demostración. No corresponden a una empresa real.')}</p>
          </section>

          <section className="rd-card">
            <p className="rd-kicker">{t('Recuerda')}</p>
            <ul className="rd-check-list">
              <li>
                <Check size={13} aria-hidden="true" /> {t('El reclamo es gratuito y no exige compra.')}
              </li>
              <li>
                <Check size={13} aria-hidden="true" />{' '}
                {t('Debes dejar un correo o teléfono real para la respuesta.')}
              </li>
              <li>
                <Check size={13} aria-hidden="true" />{' '}
                {t('La tienda tiene 15 días hábiles para responder.')}
              </li>
              <li>
                <Check size={13} aria-hidden="true" />{' '}
                {t('Si no hay respuesta, puedes acudir a INDECOPI.')}
              </li>
            </ul>
            <Link href="/rediseno/contacto" className="rd-btn rd-btn-ghost rd-full">
              {t('¿Dudas? Escríbenos')}
            </Link>
          </section>

          <section className="rd-card rd-side-note">
            <Clock size={17} aria-hidden="true" />
            <p>
              {t(
                'Una hoja por hecho. Si tu caso tiene varios productos o pedidos distintos, registra una hoja para cada uno.',
              )}
            </p>
          </section>
        </aside>
      </div>

      <DemoNote />
    </div>
  );
}

export function ContactView() {
  const { notify } = useDemo();
  const { t, tf } = useLang();
  const [form, setForm] = useState({ name: '', email: '', topic: 'Una compra', message: '' });
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (!form.name.trim() || !form.email.includes('@') || form.message.trim().length < 10) {
      setError(t('Completa tu nombre, un correo válido y un mensaje de al menos 10 caracteres.'));
      return;
    }
    setSent(true);
    notify(t('Mensaje simulado. No se envió ningún correo real.'), 'success');
  }

  return (
    <div className="rd-page">
      <PageIntro
        kicker={t('Contacto')}
        title={t('Hablemos del barrio')}
        sub={t(
          'Dudas de una compra, de tu tienda o de la plataforma. En la demo ningún mensaje sale de este navegador.',
        )}
      />

      <div className="rd-contactlayout">
        <div className="rd-contactmain">
          {sent ? (
            <section className="rd-card rd-successcard">
              <span className="rd-successmark" aria-hidden="true">✓</span>
              <h2>{t('Mensaje recibido')}</h2>
              <p className="rd-muted">
                {tf(
                  'Gracias, {name}. En una operación real te responderíamos a {email} en menos de un día hábil. Acá no se envió nada.',
                  { name: form.name.split(' ')[0] || t('vecino'), email: form.email },
                )}
              </p>
              <button type="button" className="rd-btn rd-btn-ghost" onClick={() => setSent(false)}>
                {t('Escribir otro mensaje')}
              </button>
            </section>
          ) : (
            <form className="rd-card" onSubmit={submit}>
              <h2>{t('Escríbenos')}</h2>
              <div className="rd-formgrid is-2 rd-formtop">
                <Field label={t('Nombre')}>
                  <input
                    value={form.name}
                    onChange={(event) => setForm({ ...form, name: event.target.value })}
                    placeholder="Ana Quispe"
                    autoComplete="name"
                  />
                </Field>
                <Field label={t('Correo')}>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(event) => setForm({ ...form, email: event.target.value })}
                    placeholder="ana@correo.pe"
                    autoComplete="email"
                  />
                </Field>
              </div>
              <Field label={t('¿Sobre qué nos escribes?')}>
                <select value={form.topic} onChange={(event) => setForm({ ...form, topic: event.target.value })}>
                  {['Una compra', 'Mi cuenta', 'Quiero vender', 'Un reclamo', 'Otro'].map((topic) => (
                    <option key={topic}>{t(topic)}</option>
                  ))}
                </select>
              </Field>
              <Field label={t('Mensaje')}>
                <textarea
                  value={form.message}
                  onChange={(event) => setForm({ ...form, message: event.target.value })}
                  placeholder={t('Cuéntanos qué necesitas.')}
                />
              </Field>
              {error && <p className="rd-formerror">{error}</p>}
              <button type="submit" className="rd-btn rd-btn-ink">
                {t('Enviar mensaje')}
              </button>
            </form>
          )}

          <section className="rd-card rd-formtop">
            <h2>{t('Preguntas frecuentes')}</h2>
            <div className="rd-faq">
              <details>
                <summary>{t('¿Cómo sé si mi pedido está listo?')}</summary>
                <p>
                  {t(
                    'La tienda cambia el estado a «Listo para recoger» y el código de 6 dígitos se habilita en el seguimiento del pedido.',
                  )}
                </p>
              </details>
              <details>
                <summary>{t('¿Puedo cambiar la tienda de un pedido?')}</summary>
                <p>
                  {t(
                    'No. Cada pedido pertenece a una tienda y a un retiro. Si necesitas algo de otra tienda, haz un pedido nuevo.',
                  )}
                </p>
              </details>
              <details>
                <summary>{t('¿Qué pasa si la tienda rechaza mi comprobante?')}</summary>
                <p>
                  {t(
                    'El pedido se cancela y puedes volver a comprar. En la demo puedes simular ese flujo desde el panel del comercio.',
                  )}
                </p>
              </details>
              <details>
                <summary>{t('¿UMANTAI hace envíos a domicilio?')}</summary>
                <p>
                  {t(
                    'No. El modelo es retiro en tienda: el vecino pasa por el mostrador con su código.',
                  )}
                </p>
              </details>
            </div>
          </section>
        </div>

        <aside className="rd-contactaside">
          <section className="rd-card">
            <p className="rd-kicker">{t('Canales')}</p>
            <ul className="rd-contactchannels">
              <li>
                <MessageCircle size={16} aria-hidden="true" />
                <div>
                  <b>WhatsApp</b>
                  <span>{t('999 000 111 · Lun–Sáb, 9–19 h')}</span>
                </div>
              </li>
              <li>
                <Mail size={16} aria-hidden="true" />
                <div>
                  <b>{t('Correo')}</b>
                  <span>hola@umantai.com</span>
                </div>
              </li>
              <li>
                <MapPin size={16} aria-hidden="true" />
                <div>
                  <b>{t('Oficina')}</b>
                  <span>Av. Larco 880, Miraflores, Lima</span>
                </div>
              </li>
            </ul>
            <p className="rd-demonote">{t('Canales de ejemplo. No escribas datos personales reales.')}</p>
          </section>

          <section className="rd-card">
            <p className="rd-kicker">{t('Para comercios')}</p>
            <h3>{t('¿Quieres vender acá?')}</h3>
            <p className="rd-muted">
              {t('Publica tu catálogo y recibe pedidos con retiro en tienda. Sin comisión por venta.')}
            </p>
            <Link href="/rediseno/vender" className="rd-btn rd-btn-ink rd-full">
              {t('Quiero vender')}
            </Link>
            <Link href="/rediseno/negocio" className="rd-textlink rd-center">
              {t('Ver el panel del comercio →')}
            </Link>
          </section>

          <section className="rd-card rd-side-note">
            <ShieldCheck size={17} aria-hidden="true" />
            <p>
              {t(
                'Para un reclamo formal usa el libro de reclamaciones: queda registrado con un código y un plazo legal de respuesta.',
              )}
            </p>
            <Link href="/rediseno/reclamaciones" className="rd-btn rd-btn-ghost rd-full">
              {t('Ir al libro de reclamaciones')}
            </Link>
          </section>
        </aside>
      </div>

      <DemoNote />
    </div>
  );
}
