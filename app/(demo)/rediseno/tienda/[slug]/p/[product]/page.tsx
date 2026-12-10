import type { Metadata } from 'next';
import { DEMO_PRODUCTS } from '../../../../mock';
import { ProductView } from '../../../../shop-views';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; product: string }>;
}): Promise<Metadata> {
  const { slug, product } = await params;
  const found = DEMO_PRODUCTS.find((item) => item.storeSlug === slug && item.slug === product);
  return {
    title: found ? `${found.name} | UMANTAI` : 'Producto del barrio | UMANTAI',
    robots: { index: false, follow: false },
  };
}

export default async function ProductoPage({
  params,
}: {
  params: Promise<{ slug: string; product: string }>;
}) {
  const { slug, product } = await params;
  return <ProductView storeSlug={slug} productSlug={product} />;
}
