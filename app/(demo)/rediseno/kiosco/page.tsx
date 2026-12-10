import type { Metadata } from 'next';
import { KioskView } from '../business-views';

export const metadata: Metadata = {
  title: 'Kiosco de retiro | UMANTAI',
  robots: { index: false, follow: false },
};

export default function KioscoPage() {
  return <KioskView />;
}
