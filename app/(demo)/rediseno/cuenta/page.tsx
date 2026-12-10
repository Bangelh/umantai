import type { Metadata } from 'next';
import { AccountView } from '../account-views';

export const metadata: Metadata = {
  title: 'Mi cuenta | UMANTAI',
  robots: { index: false, follow: false },
};

export default function CuentaPage() {
  return <AccountView />;
}
