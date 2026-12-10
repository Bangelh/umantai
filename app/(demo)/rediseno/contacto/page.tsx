import type { Metadata } from 'next';
import { ContactView } from '../support-views';

export const metadata: Metadata = {
  title: 'Contacto | UMANTAI',
  robots: { index: false, follow: false },
};

export default function ContactoPage() {
  return <ContactView />;
}
