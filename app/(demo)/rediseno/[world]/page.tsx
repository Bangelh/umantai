import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import DemoFlow, { type DemoWorld } from './DemoFlow';
import MapaRecorrido from './MapaRecorrido';

// Sin `generateStaticParams`: el layout de la demo se renderiza por request para
// que los scripts lleven el nonce de la CSP.
const WORLDS = ['vitrina', 'mapa'] as const;

function isDemoWorld(value: string): value is DemoWorld {
  return (WORLDS as readonly string[]).includes(value);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ world: string }>;
}): Promise<Metadata> {
  const { world } = await params;
  const name = world === 'mapa' ? 'El Mapa del Barrio' : 'La Vitrina';
  return {
    title: `Demo del cliente · ${name} | UMANTAI`,
    robots: { index: false, follow: false },
  };
}

export default async function DemoWorldPage({
  params,
}: {
  params: Promise<{ world: string }>;
}) {
  const { world } = await params;
  if (!isDemoWorld(world)) notFound();
  // El mapa se recorre con la interfaz actual (cliente, comercio y admin).
  // La vitrina conserva su recorrido propio, que sí es una piel ilustrada.
  if (world === 'mapa') return <MapaRecorrido />;
  return <DemoFlow world={world} />;
}
