import type { Metadata } from 'next';
import { MerchantView } from '../business-views';

export const metadata: Metadata = {
  title: 'Panel del comercio | UMANTAI',
  robots: { index: false, follow: false },
};

export default function NegocioPage() {
  return <MerchantView />;
}
