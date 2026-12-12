import type { Metadata } from 'next';
import { LangProvider } from './i18n';
import { StayInRediseno } from '@/components/rediseno/StayInRediseno';
import { AppShell } from './shell';
import './redesign.css';
import './redesign-shop.css';
import './redesign-panels.css';

export const metadata: Metadata = {
  title: 'UMANTAI · El Mapa del Barrio',
  description:
    'Rediseño de UMANTAI: tiendas y productos reales del barrio. Busca, paga por Yape o Plin y recoge en la tienda.',
  robots: { index: false, follow: false },
};

export default function RedisenoLayout({ children }: { children: React.ReactNode }) {
  return (
    <LangProvider>
      <StayInRediseno />
      <AppShell>{children}</AppShell>
    </LangProvider>
  );
}
