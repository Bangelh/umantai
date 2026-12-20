import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Restablecer contraseña',
  description: 'Elige una contraseña nueva para tu cuenta de UMANTAI.',
  robots: { index: false, follow: false },
};

export default function ResetLayout({ children }: { children: React.ReactNode }) {
  return children;
}
