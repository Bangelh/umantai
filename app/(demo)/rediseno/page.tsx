import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Dos formas de entrar al barrio | UMANTAI',
  robots: { index: false, follow: false },
};

/**
 * Portada de la demo: dos cards con la vista previa real de cada mundo.
 * Todo HTML/CSS sobre las mismas imágenes que usa el recorrido.
 */
export default function RedisenoHub() {
  return (
    <main className="umd-hub">
      <header className="hub-head">
        <span className="hub-brand">UMANTAI</span>
        <span className="hub-tag">Rediseño de portada · demo</span>
      </header>

      <div className="hub-intro">
        <h1>Dos formas de entrar al barrio</h1>
        <p>
          Elige un mundo y recorre la compra completa de un cliente: buscar, elegir, pagar y
          recibir su código. Una guía flotante te dice qué tocar en cada paso.
        </p>
      </div>

      <div className="hub-grid">
        <Link href="/rediseno/vitrina" className="hub-card">
          <div className="hub-preview pv-vitrina">
            <Image src="/demo/vitrina-bg.jpg" alt="" fill sizes="(max-width: 820px) 100vw, 510px" />
            <span className="pv-v-bar">UMANTAI</span>
            <span className="pv-v-paper">
              <b>Tela de algodón /</b>
              <em>Telas del Sur · 1,2 km</em>
              <span>S/ 15,00</span>
            </span>
            <span className="pv-v-nav">Inicio · Tienda · Carrito · Comercio</span>
          </div>
          <div className="hub-body">
            <div className="hub-title">
              <h2>La Vitrina</h2>
              <span>#1</span>
            </div>
            <p>
              La tienda se asoma a la calle: vidrio, etiquetas de papel kraft escritas a mano y el
              precio a la vista.
            </p>
            <span className="hub-open">Abrir la demo →</span>
          </div>
        </Link>

        <Link href="/rediseno/mapa" className="hub-card">
          <div className="hub-preview pv-mapa">
            <Image src="/demo/mapa-bg.jpg" alt="" fill sizes="(max-width: 820px) 100vw, 510px" />
            <span className="pv-m-label">
              <b>Tela de algodón</b>
              <em>Telas del Sur · 1,2 km</em>
              <span>S/ 15,00</span>
            </span>
            <span className="pv-m-sheet">
              <b>3 resultados cerca</b>
              <span>Tela de algodón · S/ 15,00</span>
            </span>
          </div>
          <div className="hub-body">
            <div className="hub-title">
              <h2>El Mapa del Barrio</h2>
              <span>#2</span>
            </div>
            <p>
              El barrio dibujado a tinta: tiendas cercanas, stock y distancia sobre el mapa.
            </p>
            <span className="hub-open">Abrir la demo →</span>
          </div>
        </Link>
      </div>

      <p className="hub-foot">
        Demo sin base de datos: no se crea ningún pedido. Los datos son de ejemplo.
      </p>
    </main>
  );
}
