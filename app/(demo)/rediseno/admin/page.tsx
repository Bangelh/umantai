import type { Metadata } from 'next';
import { AdminView } from '../business-views';

export const metadata: Metadata = {
  title: 'Panel de plataforma | UMANTAI',
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <AdminView />;
}
