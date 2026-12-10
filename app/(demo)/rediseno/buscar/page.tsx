import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SearchView } from '../shop-views';

export const metadata: Metadata = {
  title: 'Buscar en el barrio | UMANTAI',
  robots: { index: false, follow: false },
};

export default function BuscarPage() {
  return (
    <Suspense fallback={<div className="rd-page rd-loading">Cargando el catálogo del barrio…</div>}>
      <SearchView />
    </Suspense>
  );
}
