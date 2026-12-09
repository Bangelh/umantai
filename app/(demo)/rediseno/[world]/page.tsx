import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import DemoFlow, { type DemoWorld } from './DemoFlow';

const WORLDS = ['vitrina', 'mapa'] as const;

function isDemoWorld(value: string): value is DemoWorld {
  return (WORLDS as readonly string[]).includes(value);
}

export function generateStaticParams() {
  return WORLDS.map((world) => ({ world }));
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
  return <DemoFlow world={world} />;
}
