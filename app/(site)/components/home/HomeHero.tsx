/**
 * app/(site)/components/home/HomeHero.tsx — apertura de la portada.
 *
 * MODO: Operate. Quien llega acá viene a buscar un producto en una tienda
 * cercana, así que arriba solo va lo que responde a esa pregunta: el título y
 * una línea de contexto. Nada más compite con el buscador, que vive en
 * `DiscoveryHome` justo debajo.
 *
 * El tono de la atmósfera sale del acento de marca (`AuroraBackdrop` sin tono
 * explícito), así la portada se ve igual con catálogo y sin catálogo: no hay
 * un color distinto que aparezca cuando llegan los datos.
 */

import { AuroraBackdrop } from '@/components/ui/AuroraBackdrop';

export interface HomeHeroCopy {
  title: string;
  subtitle: string;
}

export function HomeHero({ copy }: { copy: HomeHeroCopy }) {
  return (
    <section className="relative isolate overflow-hidden">
      <AuroraBackdrop />
      <div className="relative mx-auto max-w-5xl px-4 pb-1 pt-12 sm:px-6 sm:pt-16">
        <h1 className="max-w-2xl text-balance text-[2.1rem] font-semibold leading-[1.04] tracking-[-0.03em] sm:text-[3.4rem]">
          {copy.title}
        </h1>
        <p className="mt-3 max-w-xl text-pretty text-body-lg text-secondary sm:mt-4">
          {copy.subtitle}
        </p>
      </div>
    </section>
  );
}
