'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useI18n } from '@/components/i18n/I18nProvider';

const LAST_ORDER_KEY = 'umantai:last-order-token';

function readToken(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  const match = text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  return match ? match[0] : null;
}

/**
 * Confirma el pedido al que pertenece la captura compartida desde Yape.
 *
 * Si el comprador creó el pedido en este mismo celular, el enlace se completa
 * solo desde `localStorage`. Si no, puede pegar el enlace o el código.
 */
export function ShareProofForm({
  shareKey,
  errorCode,
}: {
  shareKey: string | null;
  errorCode: string | null;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [tokenInput, setTokenInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LAST_ORDER_KEY);
      if (saved) setTokenInput((current) => current || `/pedido/${saved}`);
    } catch {
      // almacenamiento bloqueado: se escribe a mano
    }
  }, []);

  useEffect(() => {
    if (errorCode === 'muy-grande') setError(t('share.errorTooLarge'));
    else if (errorCode) setError(t('share.errorInvalid'));
  }, [errorCode, t]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !shareKey) return;
    const token = readToken(tokenInput);
    if (!token) {
      setError(t('share.missingOrder'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/compartir/proof', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, shareId: shareKey }),
      });
      const payload = (await response.json().catch(() => null)) as
        | { error?: string; code?: string }
        | null;
      if (!response.ok) {
        if (payload?.code === 'share_missing') {
          throw new Error(t('share.missingCapture'));
        }
        if (payload?.code === 'invalid_token') {
          throw new Error(t('share.missingOrder'));
        }
        throw new Error(payload?.error ?? t('share.failed'));
      }
      router.push(`/pedido/${token}`);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : t('share.failed'));
    } finally {
      setBusy(false);
    }
  };

  if (!shareKey) {
    return (
      <div className="mt-4 rounded-2xl border border-info/40 bg-info/10 p-4 text-sm text-info">
        <p className="font-semibold">{t('share.noCaptureTitle')}</p>
        <p className="mt-1 text-secondary">{t('share.noCaptureBody')}</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="mt-5 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <label htmlFor="share-order" className="field-label">
        {t('share.orderLabel')}
      </label>
      <input
        id="share-order"
        value={tokenInput}
        onChange={(event) => setTokenInput(event.target.value)}
        placeholder={t('share.orderPlaceholder')}
        autoComplete="off"
        spellCheck={false}
        className="field-input"
      />
      <p className="mt-1 text-xs text-tertiary">{t('share.orderHelp')}</p>

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="mt-4 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-brand px-5 text-body font-semibold text-background hover:opacity-90 disabled:opacity-50 sm:w-auto"
      >
        {busy ? t('share.submitting') : t('share.submit')}
      </button>
    </form>
  );
}
