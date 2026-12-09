import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Dos formas de entrar al barrio | UMANTAI',
  robots: { index: false, follow: false },
};

/**
 * Portada de la demo: dos cards, un mundo cada una.
 * Todo es HTML/CSS, sin imágenes ni datos: lo que se elige acá se puede abrir
 * de inmediato y no depende de la base de datos.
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
        <Link href="/rediseno/vitrina" className="hub-card hub-card-vitrina">
          <div className="hub-preview pv-vitrina" aria-hidden="true">
            <span className="pv-v-brand">UMANTAI</span>
            <span className="pv-v-search">tela</span>
            <span className="pv-v-label">
              <b>Tela de algodón</b>
              <em>S/ 15,00</em>
            </span>
            <span className="pv-v-label is-second">
              <b>Tela de lino</b>
              <em>S/ 49,90</em>
            </span>
          </div>
          <div className="hub-body">
            <div className="hub-title">
              <h2>La Vitrina</h2>
              <span>#1</span>
            </div>
            <p>
              La tienda se asoma a la calle: vidrio, etiquetas de papel kraft y el precio a la
              vista.
            </p>
            <span className="hub-open">Abrir la demo →</span>
          </div>
        </Link>

        <Link href="/rediseno/mapa" className="hub-card hub-card-mapa">
          <div className="hub-preview pv-mapa" aria-hidden="true">
            <svg viewBox="0 0 300 200" className="pv-m-streets">
              <g fill="#fffdf6" stroke="#3a5590" strokeWidth="1.1" opacity="0.85">
                <rect x="18" y="26" width="80" height="54" rx="3" />
                <rect x="120" y="10" width="70" height="42" rx="3" />
                <rect x="212" y="40" width="74" height="58" rx="3" />
                <rect x="28" y="112" width="66" height="66" rx="3" />
                <rect x="130" y="96" width="58" height="50" rx="3" />
              </g>
              <path d="M104 0v200M0 96h300" stroke="#3a5590" strokeWidth="1.4" opacity="0.35" />
            </svg>
            <span className="pv-m-pin pv-m-pin-1">1</span>
            <span className="pv-m-pin pv-m-pin-2">2</span>
            <span className="pv-m-sheet">
              <b>3 resultados cerca</b>
              <em>Tela de algodón · S/ 15,00</em>
            </span>
          </div>
          <div className="hub-body">
            <div className="hub-title">
              <h2>El Mapa del Barrio</h2>
              <span>#2</span>
            </div>
            <p>
              El barrio dibujado a mano: tiendas cercanas, stock y distancia sobre el mapa.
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
