import type { Metadata } from 'next';
import { ComplaintsView } from '../support-views';

export const metadata: Metadata = {
  title: 'Libro de Reclamaciones | UMANTAI',
  robots: { index: false, follow: false },
};

export default function ReclamacionesPage() {
  return <ComplaintsView />;
}
