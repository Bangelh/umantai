'use client';

/**
 * real-map.tsx — plano real de la portada del rediseño.
 *
 * · Mapa: MapLibre + teselas ráster de OpenStreetMap (misma configuración que
 *   `components/map/MapCanvas`, sin key ni proveedor atado).
 * · Ubicación: `navigator.geolocation`; si el visitante no da permiso se usa
 *   Miraflores como ubicación de ejemplo, avisando en pantalla.
 * · Tiendas: `/api/search` (PostgreSQL real de UMANTAI) con las coordenadas
 *   públicas de cada tienda activa dentro de 15 km.
 * · Sin base de datos o sin tiendas en la zona: la maqueta cae a las tiendas de
 *   ejemplo para que la portada nunca quede vacía.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Map as MapLibreMap, Marker as MapLibreMarker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Crosshair, Loader2, MapPin } from 'lucide-react';
import { DEMO_STORES } from './mock';
import { useLang } from './i18n';
import { SearchForm } from './ui';

type Point = { latitude: number; longitude: number };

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

const LIMA: Point = { latitude: -12.1219, longitude: -77.0297 };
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

const asNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const asString = (value: unknown): string | null =>
  typeof value === 'string' && value.trim().length > 0 ? value : null;

/**
 * Coordenadas de ejemplo en tierra (Miraflores y Surquillo) para las tiendas
 * simuladas: el respaldo no debe poner pines en el mar.
 */
const DEMO_POINTS: Record<string, Point> = {
  'telas-del-sur': { latitude: -12.121, longitude: -77.018 },
  'hilos-y-estilo': { latitude: -12.116, longitude: -77.025 },
  'bodega-san-martin': { latitude: -12.1255, longitude: -77.0225 },
  'libreria-quevedo': { latitude: -12.128, longitude: -77.0265 },
  'ferreteria-el-tornillo': { latitude: -12.1245, longitude: -77.015 },
  'panaderia-la-espiga': { latitude: -12.1195, longitude: -77.0295 },
  'botica-santa-rosa': { latitude: -12.113, longitude: -77.021 },
};

/** Último recurso si una tienda de ejemplo no tiene punto propio. */
function demoPoint(x: number, y: number): Point {
  return {
    latitude: LIMA.latitude + (50 - y) * 0.0004,
    longitude: LIMA.longitude + 0.004 + (x - 50) * 0.0004,
  };
}

export function RealMap() {
  const { t, tf } = useLang();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<MapLibreMarker[]>([]);
  const bootedRef = useRef(false);

  const [mapReady, setMapReady] = useState(false);
  const [userPoint, setUserPoint] = useState<Point | null>(null);
  const [geo, setGeo] = useState<'locating' | 'real' | 'denied' | 'unsupported'>('locating');
  const [stores, setStores] = useState<{ status: 'loading' | 'ok' | 'error'; rows: StoreRow[] }>({
    status: 'loading',
    rows: [],
  });

  const fetchNearby = useCallback(async (point: Point) => {
    setStores((prev) => ({ ...prev, status: 'loading' }));
    try {
      const query = new URLSearchParams({
        lat: point.latitude.toFixed(6),
        lng: point.longitude.toFixed(6),
        radius: String(RADIUS_KM),
        limit: '1',
      });
      const response = await fetch(`/api/search?${query.toString()}`, {
        headers: { accept: 'application/json' },
      });
      if (!response.ok) throw new Error(`search_${response.status}`);
      const payload = (await response.json()) as { stores?: unknown };
      const raw = Array.isArray(payload.stores) ? payload.stores : [];
      const rows: StoreRow[] = raw.flatMap((item) => {
        const store = item as Record<string, unknown>;
        const lat = asNumber(store.latitude);
        const lng = asNumber(store.longitude);
        const slug = asString(store.slug);
        const name = asString(store.name);
        if (lat === null || lng === null || !slug || !name) return [];
        return [
          {
            slug,
            name,
            category: asString(store.category),
            address: asString(store.address),
            distanceKm: asNumber(store.distanceKm),
            latitude: lat,
            longitude: lng,
          },
        ];
      });
      setStores({ status: 'ok', rows });
    } catch {
      setStores({ status: 'error', rows: [] });
    }
  }, []);

  const locate = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGeo('unsupported');
      setUserPoint(LIMA);
      void fetchNearby(LIMA);
      return;
    }

    setGeo('locating');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const point = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        };
        setUserPoint(point);
        setGeo('real');
        void fetchNearby(point);
      },
      () => {
        setUserPoint(LIMA);
        setGeo('denied');
        void fetchNearby(LIMA);
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 },
    );
  }, [fetchNearby]);

  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    locate();
  }, [locate]);

  // El mapa se crea una sola vez; pines y centro se sincronizan en otro efecto.
  useEffect(() => {
    let cancelled = false;

    async function boot() {
      const container = containerRef.current;
      if (!container) return;
      const maplibregl = await import('maplibre-gl');
      if (cancelled || !containerRef.current) return;

      // El worker que arma el bundler no resuelve con Next 16; se sirve el
      // worker autocontenido del paquete desde /public.
      maplibregl.setWorkerUrl('/maplibre/maplibre-gl-worker.mjs');

      const map = new maplibregl.Map({
        container,
        style: rasterStyle(),
        center: [LIMA.longitude, LIMA.latitude],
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
  }, []);

  const realPins = useMemo<MapPin[]>(
    () =>
      stores.rows.map((store) => ({
        key: store.slug,
        name: store.name,
        detail: `${store.distanceKm === null ? '' : `${store.distanceKm.toFixed(1).replace('.', ',')} km · `}${
          store.category ?? store.address ?? t('Tienda del barrio')
        }`,
        href: `/${store.slug}`,
        real: true,
        point: { latitude: store.latitude, longitude: store.longitude },
      })),
    [stores.rows, t],
  );

  const demoPins = useMemo<MapPin[]>(
    () =>
      DEMO_STORES.filter((store) => store.status === 'activa').map((store) => ({
        key: `demo-${store.slug}`,
        name: store.name,
        detail: `${store.distanceKm.toFixed(1).replace('.', ',')} km · ${t(store.category)}`,
        href: `/rediseno/tienda/${store.slug}`,
        real: false,
        point: DEMO_POINTS[store.slug] ?? demoPoint(store.x, store.y),
      })),
    [t],
  );

  const pins = useMemo<MapPin[]>(() => {
    if (stores.status === 'error') return demoPins;
    if (realPins.length > 0) return realPins;
    if (geo === 'real') return [];
    return demoPins;
  }, [stores.status, realPins, demoPins, geo]);

  const usingDemo = pins.length > 0 && !pins[0].real;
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
      : stores.status === 'error'
        ? { tone: 'is-warn', icon: <MapPin size={13} aria-hidden="true" />, label: t('No pudimos cargar las tiendas reales') }
        : geo === 'real'
          ? pins.length === 0 && stores.status === 'ok'
            ? { tone: 'is-warn', icon: <MapPin size={13} aria-hidden="true" />, label: t('Todavía no hay tiendas UMANTAI cerca de ti') }
            : { tone: 'is-ok', icon: <Crosshair size={13} aria-hidden="true" />, label: t('Tu ubicación real') }
          : { tone: '', icon: <MapPin size={13} aria-hidden="true" />, label: t('Ubicación de ejemplo · Miraflores') };

  return (
    <>
      <div className="rd-maphero-scrim" aria-hidden="true" />
      <div
        ref={containerRef}
        className="rd-map-canvas"
        role="application"
        aria-label={t('Mapa real de tiendas cerca de ti')}
      />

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
            ? usingDemo
              ? tf('{count} tiendas de ejemplo', { count: pins.length })
              : tf('{count} tiendas UMANTAI cerca de ti', { count: pins.length })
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
