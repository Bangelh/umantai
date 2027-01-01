'use client';

import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { useLang } from '@/app/(demo)/rediseno/i18n';

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice?: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

/**
 * Registra el service worker de la PWA y ofrece instalar UMANTAI como app.
 *
 * Al instalarla (o con "Agregar a pantalla de inicio" en Chrome), UMANTAI
 * aparece en el menú "Compartir" de Android, al lado de WhatsApp.
 */
export function InstallAppButton() {
  const { t } = useLang();
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js').catch(() => null);
    }

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return;

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as InstallPromptEvent);
    };
    const onInstalled = () => setPromptEvent(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (!promptEvent) return null;

  return (
    <button
      type="button"
      className="rd-btn rd-btn-ghost"
      onClick={() => {
        void promptEvent.prompt().finally(() => setPromptEvent(null));
      }}
    >
      <Download size={14} aria-hidden="true" />
      {t('Instalar UMANTAI')}
    </button>
  );
}
