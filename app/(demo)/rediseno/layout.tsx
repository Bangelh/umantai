import type { Metadata } from 'next';
import { LangProvider } from './i18n';
import { AppShell, DemoProvider } from './ui';
import './redesign.css';
import './redesign-shop.css';
import './redesign-panels.css';

export const metadata: Metadata = {
  title: 'UMANTAI · El Mapa del Barrio',
  description:
    'Rediseño completo de UMANTAI: buscar en el barrio, comprar, pagar y recoger. Demo con datos simulados.',
  robots: { index: false, follow: false },
};

export default function RedisenoLayout({ children }: { children: React.ReactNode }) {
  return (
    <LangProvider>
      <DemoProvider>
        <AppShell>{children}</AppShell>
      </DemoProvider>
    </LangProvider>
  );
}
