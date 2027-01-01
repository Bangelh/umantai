'use client';

/**
 * real-map.tsx — plano real de la portada del rediseño.
 *
 * · Mapa: MapLibre + teselas ráster de OpenStreetMap (misma configuración que
 *   `components/map/MapCanvas`, sin key ni proveedor atado).
 * · Ubicación: `navigator.geolocation`; si el visitante no da permiso se usa
 *   Miraflores como ubicación de ejemplo, avisando en pantalla.
 * · Tiendas: las que ya llegaron del servidor en la portada. Los pines y las
 *   distancias se calculan en el navegador, sin un fetch extra a `/api/search`.
 * · Si no hay tiendas con coordenadas, la leyenda lo indica sin romper el mapa.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Map as MapLibreMap, Marker as MapLibreMarker } from 'maplibre-gl';
import { Crosshair, Loader2, Map as MapIcon, MapPin } from 'lucide-react';
import type { DiscoveryStore } from '@/lib/discovery';
import { haversineKm, type GeoPoint } from '@/lib/geo';
import { useLang } from './i18n';
import { SearchForm } from './shell';

type Point = GeoPoint;

type MapPin = {
  key: string;
  name: string;
  detail: string;
  href: string;
  real: boolean;
  point: Point;
};

type StoreRow = {
  slug: string;
  name: string;
  category: string | null;
  address: string | null;
  distanceKm: number | null;
  latitude: number;
  longitude: number;
};

// Punto medio entre la Comisaría PNP y el grifo Primax de Máncora.
const MANCORA: Point = { latitude: -4.104853, longitude: -81.042739 };
const RADIUS_KM = 15;

const TILES_URL =
  process.env.NEXT_PUBLIC_MAP_TILES_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/** Estilo mínimo con teselas ráster: sin key ni servicios de terceros atados. */
function rasterStyle() {
  return {
    version: 8 as const,
    sources: {
      base: {
        type: 'raster' as const,
        tiles: [TILES_URL],
        tileSize: 256,
        maxzoom: 19,
        attribution: '© OpenStreetMap contributors',
      },
    },
    layers: [{ id: 'base', type: 'raster' as const, source: 'base' }],
  };
}

export function RealMap({ stores: initialStores = [] }: { stores?: DiscoveryStore[] }) {
  const { t, tf } = useLang();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<MapLibreMarker[]>([]);
  const bootedRef = useRef(false);

  const [mapActive, setMapActive] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [userPoint, setUserPoint] = useState<Point | null>(null);
  const [geo, setGeo] = useState<'locating' | 'real' | 'denied' | 'unsupported'>('locating');

  const baseStores = useMemo<StoreRow[]>(
    () =>
      initialStores.flatMap((store) => {
        if (store.latitude === null || store.longitude === null) return [];
        return [
          {
            slug: store.slug,
            name: store.name,
            category: store.category,
            address: store.address,
            distanceKm: null,
            latitude: store.latitude,
            longitude: store.longitude,
          },
        ];
      }),
    [initialStores],
  );

  const locate = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGeo('unsupported');
      setUserPoint(MANCORA);
      return;
    }

    setGeo('locating');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserPoint({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        setGeo('real');
      },
      () => {
        setUserPoint(MANCORA);
        setGeo('denied');
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 },
    );
  }, []);

  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    locate();
  }, [locate]);

  // El mapa se crea una sola vez, después de pulsar el botón; pines y centro se
  // sincronizan en otro efecto.
  useEffect(() => {
    if (!mapActive) return;
    let cancelled = false;

    async function boot() {
      const container = containerRef.current;
      if (!container) return;
      const [maplibregl] = await Promise.all([
        import('maplibre-gl'),
        import('maplibre-gl/dist/maplibre-gl.css'),
      ]);
      if (cancelled || !containerRef.current) return;

      // El worker que arma el bundler no resuelve con Next 16; se sirve el
      // worker autocontenido del paquete desde /public.
      maplibregl.setWorkerUrl('/maplibre/maplibre-gl-worker.mjs');

      const map = new maplibregl.Map({
        container,
        style: rasterStyle(),
        center: [MANCORA.longitude, MANCORA.latitude],
        zoom: 13,
        minZoom: 9,
        maxZoom: 18,
        attributionControl: false,
        dragRotate: false,
      });
      mapRef.current = map;
      map.on('load', () => {
        if (!cancelled) setMapReady(true);
      });
    }

    void boot();

    return () => {
      cancelled = true;
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [mapActive]);

  const nearbyStores = useMemo<StoreRow[]>(() => {
    if (!userPoint) return baseStores;
    const withDistance = baseStores.map((store) => ({
      ...store,
      distanceKm: haversineKm(userPoint, {
        latitude: store.latitude,
        longitude: store.longitude,
      }),
    }));
    return withDistance
      .filter((store) => (store.distanceKm ?? Infinity) <= RADIUS_KM)
      .sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
  }, [baseStores, userPoint]);

  const realPins = useMemo<MapPin[]>(
    () =>
      nearbyStores.map((store) => ({
        key: store.slug,
        name: store.name,
        detail: `${store.distanceKm === null ? '' : `${store.distanceKm.toFixed(1).replace('.', ',')} km · `}${
          store.category ?? store.address ?? t('Tienda del barrio')
        }`,
        href: `/${store.slug}`,
        real: true,
        point: { latitude: store.latitude, longitude: store.longitude },
      })),
    [nearbyStores, t],
  );

  const pins = realPins;

  const userLabel = geo === 'real' ? t('Tu ubicación') : t('Ubicación de ejemplo');

  // Pines y marcador del visitante.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    let cancelled = false;
    (async () => {
      const maplibregl = await import('maplibre-gl');
      if (cancelled) return;

      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];

      for (const pin of pins) {
        const element = document.createElement('a');
        element.className = `rd-map-marker${pin.real ? '' : ' is-demo'}`;
        element.href = pin.href;
        element.setAttribute('aria-label', `${pin.name}, ${pin.detail}`);
        const card = document.createElement('span');
        card.className = 'rd-pin-card';
        const name = document.createElement('b');
        name.textContent = pin.name;
        const detail = document.createElement('em');
        detail.textContent = pin.detail;
        card.append(name, detail);
        const dot = document.createElement('span');
        dot.className = 'rd-pin-dot';
        dot.setAttribute('aria-hidden', 'true');
        element.append(card, dot);

        markersRef.current.push(
          new maplibregl.Marker({ element, anchor: 'bottom' })
            .setLngLat([pin.point.longitude, pin.point.latitude])
            .addTo(map),
        );
      }

      if (userPoint) {
        const element = document.createElement('div');
        element.className = 'rd-user-marker';
        const label = document.createElement('span');
        label.className = 'rd-pin-card';
        label.textContent = userLabel;
        const dot = document.createElement('span');
        dot.className = 'rd-pin-dot';
        dot.setAttribute('aria-hidden', 'true');
        // El pin de ubicación lleva la etiqueta DEBAJO del punto: los carteles
        // de las tiendas van arriba y así no se pisan cuando hay una cerca.
        element.append(dot, label);
        markersRef.current.push(
          new maplibregl.Marker({ element, anchor: 'top', offset: [0, -8] })
            .setLngLat([userPoint.longitude, userPoint.latitude])
            .addTo(map),
        );
      }

      const points: [number, number][] = pins.map((pin) => [pin.point.longitude, pin.point.latitude]);
      if (userPoint) points.push([userPoint.longitude, userPoint.latitude]);

      if (points.length > 1) {
        const lngs = points.map(([lng]) => lng);
        const lats = points.map(([, lat]) => lat);
        const narrow = window.innerWidth <= 860;
        map.fitBounds(
          [
            [Math.min(...lngs), Math.min(...lats)],
            [Math.max(...lngs), Math.max(...lats)],
          ],
          {
            // Espacio para el buscador, los avisos y los carteles de los pines.
            padding: { top: narrow ? 200 : 160, bottom: 150, left: 50, right: 50 },
            maxZoom: 15,
            duration: 700,
          },
        );
      } else if (userPoint) {
        map.easeTo({ center: [userPoint.longitude, userPoint.latitude], zoom: 14, duration: 600 });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pins, userPoint, userLabel, mapReady]);

  const status =
    geo === 'locating'
      ? { tone: '', icon: <Loader2 size={13} className="rd-spin" aria-hidden="true" />, label: t('Buscando tu ubicación…') }
      : geo === 'real'
        ? pins.length === 0
          ? { tone: 'is-warn', icon: <MapPin size={13} aria-hidden="true" />, label: t('Todavía no hay tiendas UMANTAI cerca de ti') }
          : { tone: 'is-ok', icon: <Crosshair size={13} aria-hidden="true" />, label: t('Tu ubicación real') }
        : { tone: '', icon: <MapPin size={13} aria-hidden="true" />, label: t('Ubicación de ejemplo · Máncora') };

  return (
    <>
      <div className="rd-maphero-scrim" aria-hidden="true" />
      <div
        ref={containerRef}
        className="rd-map-canvas"
        role="application"
        aria-hidden={!mapReady}
        aria-label={t('Mapa real de tiendas cerca de ti')}
      />

      {!mapReady && (
        <div className="rd-map-placeholder">
          <button
            type="button"
            className="rd-mapload"
            onClick={() => setMapActive(true)}
            disabled={mapActive}
          >
            {mapActive ? (
              <Loader2 size={15} className="rd-spin" aria-hidden="true" />
            ) : (
              <MapIcon size={15} aria-hidden="true" />
            )}
            {mapActive ? t('Cargando el mapa…') : t('Ver el mapa')}
          </button>
        </div>
      )}

      <div className="rd-maphero-search">
        <SearchForm />
      </div>

      <div className="rd-maphero-info">
        <span className={`rd-map-status ${status.tone}`}>{status.icon}{status.label}</span>
        <button type="button" className="rd-maplocate" onClick={locate}>
          <Crosshair size={14} aria-hidden="true" />
          {t('Usar mi ubicación')}
        </button>
      </div>

      <div className="rd-maphero-foot">
        <p className="rd-maphero-legend">
          <MapPin size={13} aria-hidden="true" />
          {pins.length > 0
            ? tf('{count} tiendas UMANTAI cerca de ti', { count: pins.length })
            : t('Sin tiendas UMANTAI cerca')}
        </p>
        <a
          className="rd-map-attrib"
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          © OpenStreetMap
        </a>
        <a href="#tiendas" className="rd-maphero-scroll">
          {t('Ver las tiendas')} ↓
        </a>
      </div>
    </>
  );
}
