import type { Metadata } from 'next';
import { DEMO_STORES } from '../../mock';
import { StoreView } from '../../shop-views';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const store = DEMO_STORES.find((item) => item.slug === slug);
  return {
    title: store ? `${store.name} | UMANTAI` : 'Tienda del barrio | UMANTAI',
    robots: { index: false, follow: false },
  };
}

export default async function TiendaPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <StoreView slug={slug} />;
}
