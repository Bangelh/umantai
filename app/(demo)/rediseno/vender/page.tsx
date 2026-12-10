import type { Metadata } from 'next';
import { SellView } from '../account-views';

export const metadata: Metadata = {
  title: 'Vender en UMANTAI | UMANTAI',
  robots: { index: false, follow: false },
};

export default function VenderPage() {
  return <SellView />;
}
