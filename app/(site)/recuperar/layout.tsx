import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Recuperar contraseña',
  description: 'Pide un enlace para recuperar el acceso a tu cuenta de UMANTAI.',
  robots: { index: false, follow: false },
};

export default function RecoverLayout({ children }: { children: React.ReactNode }) {
  return children;
}
