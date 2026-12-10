import type { Metadata } from 'next';
import { LoginView } from '../account-views';

export const metadata: Metadata = {
  title: 'Ingresar | UMANTAI',
  robots: { index: false, follow: false },
};

export default function IngresarPage() {
  return <LoginView />;
}
