import { localeFor } from './locale';

/**
 * Datos simulados del rediseño completo (`/rediseno`).
 *
 * Nada sale de la base de datos: tiendas, catálogo, pedidos, reclamaciones y
 * métricas son de ejemplo y viven en el navegador. La demo existe para recorrer
 * todas las interfaces de UMANTAI con la piel de El Mapa del Barrio.
 */

export type PlanName = 'Básico' | 'Barrio' | 'Pro';
export type StoreStatus = 'activa' | 'pendiente' | 'suspendida';

export type StoreDay = {
  day: string;
  open: boolean;
  from: string;
  to: string;
};

export type StorePayments = {
  yape: boolean;
  plin: boolean;
  transfer: boolean;
  cash: boolean;
  yapeNumber: string;
  plinNumber: string;
};

export type Store = {
  slug: string;
  name: string;
  category: string;
  district: string;
  address: string;
  distanceKm: number;
  open: boolean;
  hours: string;
  whatsapp: string;
  since: number;
  description: string;
  plan: PlanName;
  status: StoreStatus;
  owner: string;
  x: number;
  y: number;
  logo: string;
  days: StoreDay[];
  payments: StorePayments;
};

export type Product = {
  id: number;
  slug: string;
  name: string;
  category: string;
  storeSlug: string;
  price: number;
  unit: string;
  stock: number;
  visible: boolean;
  description: string;
  sold: number;
};

export type CartLine = { productId: number; qty: number };

export type OrderStatus =
  | 'pago_en_revision'
  | 'en_preparacion'
  | 'listo'
  | 'entregado'
  | 'cancelado';

export type PaymentMethod = 'Yape' | 'Plin' | 'Transferencia' | 'Efectivo';

export type OrderItem = {
  productId: number;
  name: string;
  qty: number;
  price: number;
  unit: string;
};

export type Order = {
  code: string;
  storeSlug: string;
  customer: { name: string; email: string; phone: string; document: string };
  items: OrderItem[];
  subtotal: number;
  total: number;
  method: PaymentMethod;
  status: OrderStatus;
  /**
   * Solo para pedidos en efectivo: la tienda debe aceptar el método antes de
   * preparar. `undefined` en pedidos con pago por adelantado.
   */
  cashDecision?: 'pendiente' | 'aceptado' | 'rechazado';
  createdAt: string;
  /** Fin de la reserva de stock (15 minutos desde la confirmación). */
  expiresAt?: string;
  pickupCode: string;
  proof: string | null;
  note: string;
};

export type ComplaintStatus = 'recibido' | 'en_proceso' | 'respondido';

export type Complaint = {
  code: string;
  kind: 'reclamo' | 'queja';
  name: string;
  document: string;
  email: string;
  phone: string;
  item: string;
  amount: number | null;
  detail: string;
  request: string;
  status: ComplaintStatus;
  createdAt: string;
  dueAt: string;
  response: string | null;
};

export type InventoryMovement = {
  id: string;
  productId: number;
  delta: number;
  reason: string;
  at: string;
};

export type Profile = {
  name: string;
  email: string;
  phone: string;
  document: string;
  verified: boolean;
};

export type MerchantSettings = {
  notifications: boolean;
  autoAccept: boolean;
  paused: boolean;
};

export type Plan = {
  name: PlanName;
  price: number;
  tagline: string;
  commission: string;
  features: string[];
  current?: boolean;
};

export const CATEGORIES = [
  'Todas',
  'Telas',
  'Mercería',
  'Abarrotes',
  'Librería',
  'Ferretería',
  'Panadería',
  'Botica',
] as const;

export const DAYS = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
] as const;

export const PICKUP_STEPS = [
  'Pedido enviado',
  'Pago en revisión',
  'En preparación',
  'Listo para recoger',
  'Entregado',
] as const;

export const ORDER_STATUS: Record<
  OrderStatus,
  { label: string; step: number; tone: 'gold' | 'blue' | 'green' | 'muted' | 'red' }
> = {
  pago_en_revision: { label: 'Pago en revisión', step: 1, tone: 'gold' },
  en_preparacion: { label: 'En preparación', step: 2, tone: 'blue' },
  listo: { label: 'Listo para recoger', step: 3, tone: 'green' },
  entregado: { label: 'Entregado', step: 4, tone: 'muted' },
  cancelado: { label: 'Cancelado', step: 0, tone: 'red' },
};

export const COMPLAINT_STATUS: Record<
  ComplaintStatus,
  { label: string; tone: 'gold' | 'blue' | 'green' }
> = {
  recibido: { label: 'Recibido', tone: 'gold' },
  en_proceso: { label: 'En proceso', tone: 'blue' },
  respondido: { label: 'Respondido', tone: 'green' },
};

export const STORE_CATEGORIES = [
  'Telas y costura',
  'Mercería',
  'Abarrotes',
  'Librería',
  'Ferretería',
  'Panadería',
  'Botica',
  'Otro',
] as const;

const week = (from: string, to: string, sundayClosed = true): StoreDay[] =>
  DAYS.map((day) => ({
    day,
    open: !(sundayClosed && day === 'Domingo'),
    from: day === 'Sábado' ? from : from,
    to: day === 'Sábado' ? to.replace(/(\d+):/, (_, h: string) => `${Math.max(13, Number(h) - 1)}:`) : to,
  }));

export const DEMO_STORES: Store[] = [
  {
    slug: 'telas-del-sur',
    name: 'Telas del Sur',
    category: 'Telas y costura',
    district: 'Miraflores',
    address: 'Av. Grau 1240, Miraflores',
    distanceKm: 1.2,
    open: true,
    hours: 'Lun–Sáb · 9:00–19:00',
    whatsapp: '999 111 222',
    since: 2019,
    description:
      'Telas por metro, hilos y botones para costura de barrio. Cortamos al mostrador y guardamos tu pedido hasta el cierre.',
    plan: 'Barrio',
    status: 'activa',
    owner: 'Rosa Medina',
    x: 24,
    y: 34,
    logo: 'TS',
    days: week('09:00', '19:00'),
    payments: {
      yape: true,
      plin: true,
      transfer: false,
      cash: true,
      yapeNumber: '999 111 222',
      plinNumber: '999 111 222',
    },
  },
  {
    slug: 'hilos-y-estilo',
    name: 'Hilos & Estilo',
    category: 'Mercería',
    district: 'Miraflores',
    address: 'Calle Berlín 318, Miraflores',
    distanceKm: 0.4,
    open: true,
    hours: 'Lun–Sáb · 10:00–20:00',
    whatsapp: '999 222 333',
    since: 2021,
    description:
      'Mercería fina: cierres, encajes, cintas y prendas básicas de algodón pima. Atención a costureras y talleres pequeños.',
    plan: 'Pro',
    status: 'activa',
    owner: 'Elena Paredes',
    x: 52,
    y: 27,
    logo: 'HE',
    days: week('10:00', '20:00'),
    payments: {
      yape: true,
      plin: false,
      transfer: true,
      cash: true,
      yapeNumber: '999 222 333',
      plinNumber: '999 222 333',
    },
  },
  {
    slug: 'bodega-san-martin',
    name: 'Bodega San Martín',
    category: 'Abarrotes',
    district: 'Surquillo',
    address: 'Jr. San Martín 145, Surquillo',
    distanceKm: 0.7,
    open: true,
    hours: 'Todos los días · 7:00–22:00',
    whatsapp: '999 333 444',
    since: 2015,
    description:
      'La bodega de la esquina: abarrotes, bebidas y café molido. Preparamos tu bolsa para que solo pases a recogerla.',
    plan: 'Básico',
    status: 'activa',
    owner: 'Jorge Salas',
    x: 70,
    y: 45,
    logo: 'SM',
    days: week('07:00', '22:00', false),
    payments: {
      yape: true,
      plin: true,
      transfer: false,
      cash: true,
      yapeNumber: '999 333 444',
      plinNumber: '999 333 444',
    },
  },
  {
    slug: 'libreria-quevedo',
    name: 'Librería Quevedo',
    category: 'Librería',
    district: 'Miraflores',
    address: 'Av. Larco 880, Miraflores',
    distanceKm: 0.9,
    open: false,
    hours: 'Lun–Sáb · 9:30–18:30',
    whatsapp: '999 444 555',
    since: 2008,
    description:
      'Útiles escolares, cuadernos y material de dibujo. Si no lo tenemos, lo pedimos para el día siguiente.',
    plan: 'Barrio',
    status: 'activa',
    owner: 'Carmen Quevedo',
    x: 39,
    y: 62,
    logo: 'LQ',
    days: week('09:30', '18:30'),
    payments: {
      yape: true,
      plin: true,
      transfer: true,
      cash: true,
      yapeNumber: '999 444 555',
      plinNumber: '999 444 555',
    },
  },
  {
    slug: 'ferreteria-el-tornillo',
    name: 'Ferretería El Tornillo',
    category: 'Ferretería',
    district: 'Surquillo',
    address: 'Av. Angamos 2210, Surquillo',
    distanceKm: 1.6,
    open: true,
    hours: 'Lun–Sáb · 8:00–18:00',
    whatsapp: '999 555 666',
    since: 2012,
    description:
      'Herramientas y repuestos para el hogar. Te asesoramos por WhatsApp antes de que vengas a recoger.',
    plan: 'Básico',
    status: 'activa',
    owner: 'Miguel Chávez',
    x: 78,
    y: 66,
    logo: 'ET',
    days: week('08:00', '18:00'),
    payments: {
      yape: false,
      plin: false,
      transfer: false,
      cash: true,
      yapeNumber: '999 555 666',
      plinNumber: '999 555 666',
    },
  },
  {
    slug: 'panaderia-la-espiga',
    name: 'Panadería La Espiga',
    category: 'Panadería',
    district: 'Miraflores',
    address: 'Calle Shell 240, Miraflores',
    distanceKm: 0.3,
    open: true,
    hours: 'Todos los días · 6:00–21:00',
    whatsapp: '999 666 777',
    since: 2017,
    description:
      'Pan del día, empanadas y café pasado. Reserva tu pedido en la mañana y recógelo tibio al mediodía.',
    plan: 'Barrio',
    status: 'activa',
    owner: 'María Yupanqui',
    x: 15,
    y: 55,
    logo: 'LE',
    days: week('06:00', '21:00', false),
    payments: {
      yape: true,
      plin: true,
      transfer: false,
      cash: true,
      yapeNumber: '999 666 777',
      plinNumber: '999 666 777',
    },
  },
  {
    slug: 'botica-santa-rosa',
    name: 'Botica Santa Rosa',
    category: 'Botica',
    district: 'Surquillo',
    address: 'Av. Paseo de la República 310, Surquillo',
    distanceKm: 1.1,
    open: false,
    hours: 'Lun–Sáb · 8:00–22:00',
    whatsapp: '999 777 888',
    since: 2010,
    description:
      'Cuidado personal y primeros auxilios. Consulta disponibilidad antes de acercarte.',
    plan: 'Básico',
    status: 'pendiente',
    owner: 'Patricia Rojas',
    x: 88,
    y: 24,
    logo: 'SR',
    days: week('08:00', '22:00'),
    payments: {
      yape: true,
      plin: false,
      transfer: false,
      cash: true,
      yapeNumber: '999 777 888',
      plinNumber: '999 777 888',
    },
  },
];

export const DEMO_PRODUCTS: Product[] = [
  {
    id: 1,
    slug: 'tela-de-algodon',
    name: 'Tela de algodón',
    category: 'Telas',
    storeSlug: 'telas-del-sur',
    price: 15,
    unit: 'metro',
    stock: 42,
    visible: true,
    description:
      'Algodón 100% de tejido plano, ideal para camisas y forros. Se vende por metro y viene en blanco crudo, azul y terracota.',
    sold: 128,
  },
  {
    id: 2,
    slug: 'tela-de-lino',
    name: 'Tela de lino',
    category: 'Telas',
    storeSlug: 'telas-del-sur',
    price: 49.9,
    unit: 'metro',
    stock: 18,
    visible: true,
    description:
      'Lino medio con caída suave para pantalones y mantelería. Recomendado lavar en frío antes de cortar.',
    sold: 64,
  },
  {
    id: 3,
    slug: 'tela-dril',
    name: 'Tela dril',
    category: 'Telas',
    storeSlug: 'telas-del-sur',
    price: 32,
    unit: 'metro',
    stock: 9,
    visible: true,
    description: 'Dril de algodón resistente para uniformes y mochilas. Ancho 1,50 m.',
    sold: 87,
  },
  {
    id: 4,
    slug: 'hilo-poliester',
    name: 'Hilo de poliéster',
    category: 'Mercería',
    storeSlug: 'telas-del-sur',
    price: 6.5,
    unit: 'unidad',
    stock: 60,
    visible: true,
    description: 'Cono de 1.000 m, resistente al lavado. Colores surtidos, sujeto a stock.',
    sold: 210,
  },
  {
    id: 5,
    slug: 'botones-nacar',
    name: 'Botones de nácar',
    category: 'Mercería',
    storeSlug: 'telas-del-sur',
    price: 4.5,
    unit: 'paquete',
    stock: 25,
    visible: true,
    description: 'Paquete de 12 botones de 15 mm con acabado nácar.',
    sold: 45,
  },
  {
    id: 6,
    slug: 'polo-pima',
    name: 'Polo de algodón pima',
    category: 'Mercería',
    storeSlug: 'hilos-y-estilo',
    price: 49.9,
    unit: 'unidad',
    stock: 12,
    visible: true,
    description:
      'Polo de algodón pima peruano, corte regular. Disponible en blanco y negro; consulta tu talla por WhatsApp.',
    sold: 96,
  },
  {
    id: 7,
    slug: 'hilo-de-algodon',
    name: 'Hilo de algodón',
    category: 'Mercería',
    storeSlug: 'hilos-y-estilo',
    price: 5.5,
    unit: 'unidad',
    stock: 48,
    visible: true,
    description: 'Hilo para costura a mano y bordado, madeja de 100 m.',
    sold: 132,
  },
  {
    id: 8,
    slug: 'cinta-al-bies',
    name: 'Cinta al bies',
    category: 'Mercería',
    storeSlug: 'hilos-y-estilo',
    price: 3.8,
    unit: 'metro',
    stock: 70,
    visible: true,
    description: 'Cinta de algodón para bordes y acabados. Colores por confirmar.',
    sold: 301,
  },
  {
    id: 9,
    slug: 'agujas-de-maquina',
    name: 'Agujas de máquina',
    category: 'Mercería',
    storeSlug: 'hilos-y-estilo',
    price: 7.9,
    unit: 'set',
    stock: 34,
    visible: true,
    description: 'Set de 10 agujas universales 80/12 para máquina doméstica.',
    sold: 58,
  },
  {
    id: 10,
    slug: 'arroz-extra',
    name: 'Arroz extra',
    category: 'Abarrotes',
    storeSlug: 'bodega-san-martin',
    price: 4.2,
    unit: 'kilo',
    stock: 120,
    visible: true,
    description: 'Arroz extra de grano largo, a granel. Bolsa de 1 kg.',
    sold: 540,
  },
  {
    id: 11,
    slug: 'aceite-girasol',
    name: 'Aceite de girasol',
    category: 'Abarrotes',
    storeSlug: 'bodega-san-martin',
    price: 9.9,
    unit: 'botella',
    stock: 36,
    visible: true,
    description: 'Botella de 1 L de aceite vegetal de girasol.',
    sold: 276,
  },
  {
    id: 12,
    slug: 'azucar-rubia',
    name: 'Azúcar rubia',
    category: 'Abarrotes',
    storeSlug: 'bodega-san-martin',
    price: 4.8,
    unit: 'kilo',
    stock: 64,
    visible: true,
    description: 'Azúcar rubia a granel, bolsa de 1 kg.',
    sold: 198,
  },
  {
    id: 13,
    slug: 'cafe-molido',
    name: 'Café molido',
    category: 'Abarrotes',
    storeSlug: 'bodega-san-martin',
    price: 18.5,
    unit: 'paquete',
    stock: 22,
    visible: true,
    description: 'Café peruano tostado y molido, paquete de 250 g.',
    sold: 144,
  },
  {
    id: 14,
    slug: 'huevos-de-gallina',
    name: 'Huevos de gallina',
    category: 'Abarrotes',
    storeSlug: 'bodega-san-martin',
    price: 12.9,
    unit: 'docena',
    stock: 30,
    visible: true,
    description: 'Docena de huevos frescos de corral.',
    sold: 320,
  },
  {
    id: 15,
    slug: 'cuaderno-a5',
    name: 'Cuaderno A5',
    category: 'Librería',
    storeSlug: 'libreria-quevedo',
    price: 7.5,
    unit: 'unidad',
    stock: 40,
    visible: true,
    description: 'Cuaderno rayado de 100 hojas, tapa dura, formato A5.',
    sold: 175,
  },
  {
    id: 16,
    slug: 'lapiz-2b',
    name: 'Lápiz 2B',
    category: 'Librería',
    storeSlug: 'libreria-quevedo',
    price: 1.5,
    unit: 'unidad',
    stock: 150,
    visible: true,
    description: 'Lápiz grafito 2B para escritura y dibujo.',
    sold: 610,
  },
  {
    id: 17,
    slug: 'cartulina',
    name: 'Cartulina',
    category: 'Librería',
    storeSlug: 'libreria-quevedo',
    price: 2.2,
    unit: 'pliego',
    stock: 6,
    visible: true,
    description: 'Cartulina de color, pliego 70 × 100 cm.',
    sold: 230,
  },
  {
    id: 18,
    slug: 'cinta-metrica',
    name: 'Cinta métrica',
    category: 'Ferretería',
    storeSlug: 'ferreteria-el-tornillo',
    price: 18.9,
    unit: 'unidad',
    stock: 14,
    visible: true,
    description: 'Cinta métrica de 5 m con freno y gancho magnético.',
    sold: 52,
  },
  {
    id: 19,
    slug: 'focos-led',
    name: 'Focos LED',
    category: 'Ferretería',
    storeSlug: 'ferreteria-el-tornillo',
    price: 12,
    unit: 'unidad',
    stock: 28,
    visible: true,
    description: 'Foco LED de 9 W, luz cálida, rosca E27.',
    sold: 190,
  },
  {
    id: 20,
    slug: 'pan-integral',
    name: 'Pan integral',
    category: 'Panadería',
    storeSlug: 'panaderia-la-espiga',
    price: 8.5,
    unit: 'unidad',
    stock: 20,
    visible: true,
    description: 'Pan integral de masa madre, horneado cada mañana.',
    sold: 470,
  },
  {
    id: 21,
    slug: 'empanada-de-carne',
    name: 'Empanada de carne',
    category: 'Panadería',
    storeSlug: 'panaderia-la-espiga',
    price: 3.5,
    unit: 'unidad',
    stock: 35,
    visible: true,
    description: 'Empanada de carne al horno, masa hojaldrada.',
    sold: 890,
  },
  {
    id: 22,
    slug: 'alcohol-96',
    name: 'Alcohol 96°',
    category: 'Botica',
    storeSlug: 'botica-santa-rosa',
    price: 9.5,
    unit: 'botella',
    stock: 18,
    visible: true,
    description: 'Alcohol etílico de 96°, botella de 500 ml.',
    sold: 208,
  },
  {
    id: 23,
    slug: 'mascarillas-quirurgicas',
    name: 'Mascarillas quirúrgicas',
    category: 'Botica',
    storeSlug: 'botica-santa-rosa',
    price: 8,
    unit: 'caja',
    stock: 0,
    visible: true,
    description: 'Caja de 50 mascarillas de tres capas.',
    sold: 310,
  },
];

const at = (day: number, hour: string) => `2026-12-${String(day).padStart(2, '0')}T${hour}:00-05:00`;

export const DEMO_ORDERS: Order[] = [
  {
    code: 'UM-9F3A',
    storeSlug: 'telas-del-sur',
    customer: { name: 'Ana Quispe', email: 'ana@correo.pe', phone: '987 654 321', document: '45678912' },
    items: [{ productId: 1, name: 'Tela de algodón', qty: 2, price: 15, unit: 'metro' }],
    subtotal: 30,
    total: 30,
    method: 'Yape',
    status: 'en_preparacion',
    createdAt: at(9, '10:24'),
    pickupCode: '482916',
    proof: 'yape-30-00.jpg',
    note: 'Cortar en dos tramos de un metro, por favor.',
  },
  {
    code: 'UM-4K7B',
    storeSlug: 'telas-del-sur',
    customer: { name: 'Rosa Tello', email: 'rosa@correo.pe', phone: '912 345 678', document: '09876543' },
    items: [
      { productId: 2, name: 'Tela de lino', qty: 1, price: 49.9, unit: 'metro' },
      { productId: 5, name: 'Botones de nácar', qty: 2, price: 4.5, unit: 'paquete' },
    ],
    subtotal: 58.9,
    total: 58.9,
    method: 'Plin',
    status: 'pago_en_revision',
    createdAt: at(9, '09:41'),
    pickupCode: '731045',
    proof: 'plin-58-90.png',
    note: '',
  },
  {
    code: 'UM-7C12',
    storeSlug: 'telas-del-sur',
    customer: { name: 'Luis Ramos', email: 'luis@correo.pe', phone: '955 123 456', document: '12345678' },
    items: [{ productId: 3, name: 'Tela dril', qty: 3, price: 32, unit: 'metro' }],
    subtotal: 96,
    total: 96,
    method: 'Efectivo',
    status: 'listo',
    createdAt: at(8, '16:10'),
    pickupCode: '609214',
    proof: null,
    note: 'Pasa a las 6 pm.',
  },
  {
    code: 'UM-2H8D',
    storeSlug: 'telas-del-sur',
    customer: { name: 'María Yupanqui', email: 'maria@correo.pe', phone: '944 876 543', document: '87654321' },
    items: [{ productId: 4, name: 'Hilo de poliéster', qty: 4, price: 6.5, unit: 'unidad' }],
    subtotal: 26,
    total: 26,
    method: 'Yape',
    status: 'entregado',
    createdAt: at(7, '11:05'),
    pickupCode: '158703',
    proof: 'yape-26-00.jpg',
    note: '',
  },
];

export const DEMO_COMPLAINTS: Complaint[] = [
  {
    code: 'UMT-R-2026-000098',
    kind: 'reclamo',
    name: 'Luis Ramos',
    document: '12345678',
    email: 'luis@correo.pe',
    phone: '955 123 456',
    item: 'Pedido UM-7C12 · Tela dril',
    amount: 96,
    detail:
      'Al recoger el pedido, uno de los tres metros de tela presentaba una mancha en el borde. El resto del pedido estaba conforme.',
    request: 'Cambio del tramo de tela afectado o devolución proporcional.',
    status: 'en_proceso',
    createdAt: at(8, '17:20'),
    dueAt: '2026-12-23T17:20:00-05:00',
    response: null,
  },
  {
    code: 'UMT-Q-2026-000097',
    kind: 'queja',
    name: 'Carla Núñez',
    document: '44556677',
    email: 'carla@correo.pe',
    phone: '933 221 100',
    item: 'Atención en tienda',
    amount: null,
    detail: 'La atención en el mostrador fue lenta y no había nadie para orientarme durante varios minutos.',
    request: 'Mejorar el tiempo de atención en horario de tarde.',
    status: 'respondido',
    createdAt: at(6, '12:02'),
    dueAt: '2026-12-21T12:02:00-05:00',
    response:
      'Gracias por avisarnos. Coordinamos un refuerzo para la franja de 3 a 6 pm y te contactamos por correo cuando esté implementado.',
  },
];

export const DEMO_MOVEMENTS: InventoryMovement[] = [
  { id: 'MV-1041', productId: 1, delta: 20, reason: 'Ingreso de proveedor', at: at(9, '08:15') },
  { id: 'MV-1040', productId: 2, delta: -2, reason: 'Venta en mostrador', at: at(9, '09:20') },
  { id: 'MV-1039', productId: 3, delta: -1, reason: 'Pedido UM-7C12', at: at(8, '16:12') },
  { id: 'MV-1038', productId: 5, delta: 12, reason: 'Conteo físico', at: at(8, '11:40') },
  { id: 'MV-1037', productId: 1, delta: -2, reason: 'Pedido UM-9F3A', at: at(9, '10:25') },
];

export const DEMO_PROFILE: Profile = {
  name: 'Ana Quispe',
  email: 'ana@correo.pe',
  phone: '987 654 321',
  document: '45678912',
  verified: true,
};

export const PLANS: Plan[] = [
  {
    name: 'Básico',
    price: 0,
    tagline: 'Para empezar a mostrarse en el barrio.',
    commission: '0% de comisión por venta',
    features: ['Vitrina pública', 'Hasta 20 productos', 'Pedidos con retiro en tienda', 'Libro de reclamaciones'],
  },
  {
    name: 'Barrio',
    price: 39,
    tagline: 'La tienda de siempre, con su inventario al día.',
    commission: '0% de comisión por venta',
    features: [
      'Todo lo del plan Básico',
      'Productos ilimitados',
      'Inventario y movimientos',
      'Horarios y pagos propios',
      'Panel de pedidos',
    ],
  },
  {
    name: 'Pro',
    price: 79,
    tagline: 'Para tiendas con más de un mostrador o turno.',
    commission: '0% de comisión por venta',
    features: [
      'Todo lo del plan Barrio',
      'Analítica de ventas',
      'Kiosco de retiro con PIN',
      'Hasta 3 usuarios',
      'Soporte prioritario',
    ],
  },
];

export const SALES_7D = [
  { day: 'Mié', value: 268 },
  { day: 'Jue', value: 342 },
  { day: 'Vie', value: 415 },
  { day: 'Sáb', value: 508 },
  { day: 'Dom', value: 196 },
  { day: 'Lun', value: 274 },
  { day: 'Hoy', value: 328 },
];

export function money(value: number): string {
  return `S/ ${value.toFixed(2).replace('.', ',')}`;
}

export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export function productIdFromSlug(slug: string): number | null {
  const found = DEMO_PRODUCTS.find((product) => product.slug === slug);
  return found ? found.id : null;
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(localeFor(), {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(localeFor(), { day: '2-digit', month: 'long', year: 'numeric' }).format(date);
}

export function makePickupCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function makeOrderCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let tail = '';
  for (let index = 0; index < 4; index += 1) {
    tail += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `UM-${tail}`;
}

export function makeComplaintCode(kind: 'reclamo' | 'queja', sequence: number): string {
  return `UMT-${kind === 'reclamo' ? 'R' : 'Q'}-2026-${String(sequence).padStart(6, '0')}`;
}
