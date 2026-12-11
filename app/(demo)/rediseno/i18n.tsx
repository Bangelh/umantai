'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { localeFor, setActiveLang, type Lang } from './locale';
import type { Product, Store } from './mock';

export type { Lang } from './locale';

const STORAGE_KEY = 'umantai:rediseno:lang';

/**
 * Textos de la interfaz. La clave es el texto en español: si falta una
 * traducción, la interfaz sigue mostrando español en vez de una clave rota.
 */
const EN: Record<string, string> = {
  // Estructura compartida
  'Rediseño · El Mapa del Barrio': 'Redesign · The Neighborhood Map',
  'Datos simulados, sin base de datos.': 'Simulated data, no database.',
  'Ver el recorrido guiado →': 'See the guided tour →',
  'UMANTAI, ir al barrio': 'UMANTAI, go to the neighborhood',
  'mapa del barrio': 'neighborhood map',
  'Navegación principal': 'Main navigation',
  'El barrio': 'The neighborhood',
  Buscar: 'Search',
  Reclamaciones: 'Complaints',
  Paneles: 'Dashboards',
  'Panel del comercio': 'Merchant dashboard',
  'Panel de plataforma': 'Platform dashboard',
  'Kiosco de retiro': 'Pickup kiosk',
  'Buscar en el barrio': 'Search the neighborhood',
  '¿Qué necesitas? Prueba «tela»': 'What do you need? Try “fabric”',
  'Buscar productos': 'Search products',
  Carrito: 'Cart',
  Entrar: 'Sign in',
  Vender: 'Sell',
  'Comprar en la tienda de tu barrio, pagar por Yape o Plin y recoger el mismo día.':
    'Shop at your neighborhood store, pay with Yape or Plin and pick up the same day.',
  'Maqueta de rediseño. Ningún pedido se envía a una tienda real.':
    'Redesign mock-up. No order is sent to a real store.',
  Comprar: 'Shop',
  Comercios: 'Merchants',
  Ayuda: 'Help',
  'Mi cuenta': 'My account',
  'Vender en UMANTAI': 'Sell on UMANTAI',
  Planes: 'Plans',
  Contacto: 'Contact',
  'Libro de reclamaciones': 'Complaints book',
  'Recorrido guiado': 'Guided tour',
  '© 2026 UMANTAI · Demo de rediseño': '© 2026 UMANTAI · Redesign demo',
  'Lima, Perú · Precios en soles': 'Lima, Peru · Prices in soles',
  'Navegación móvil': 'Mobile navigation',
  Barrio: 'Neighborhood',
  Cuenta: 'Account',
  'Cargando el barrio…': 'Loading the neighborhood…',
  'Un carrito por tienda': 'One cart per store',
  'Tu carrito es de otra tienda': 'Your cart belongs to another store',
  'Si continúas, vaciamos lo que llevas de': 'If you continue, we empty what you have from',
  'se vende en': 'is sold at',
  'la tienda anterior': 'the previous store',
  'Cambiar de tienda': 'Switch store',
  'Mantener carrito': 'Keep cart',
  '{name} se agregó al carrito.': '{name} was added to your cart.',
  'Carrito cambiado a {store}.': 'Cart switched to {store}.',
  'Carrito, {count} unidades': 'Cart, {count} items',
  'Ir a mi cuenta': 'Go to my account',

  // Portada
  'Miraflores · Surquillo': 'Miraflores · Surquillo',
  'El barrio que ya conoces,': 'The neighborhood you know,',
  ' ahora te alcanza.': ' now within reach.',
  'Mapa de tiendas del barrio': 'Neighborhood store map',
  'Mapa real de tiendas cerca de ti': 'Real map of stores near you',
  'Tu ubicación': 'Your location',
  'Tu ubicación real': 'Your real location',
  'Ubicación de ejemplo': 'Sample location',
  'Ubicación de ejemplo · Miraflores': 'Sample location · Miraflores',
  'Buscando tu ubicación…': 'Finding your location…',
  '{count} tiendas UMANTAI cerca de ti': '{count} UMANTAI stores near you',
  '{count} tiendas de ejemplo': '{count} sample stores',
  'Sin tiendas UMANTAI cerca': 'No UMANTAI stores nearby',
  'Todavía no hay tiendas UMANTAI cerca de ti': 'There are no UMANTAI stores near you yet',
  'No pudimos cargar las tiendas reales': 'We could not load the real stores',
  'Ver las tiendas': 'See the stores',
  '{store}, a {distance} km': '{store}, {distance} km away',
  'Tiendas reales · pedidos simulados.': 'Real stores · simulated orders.',
  'Maqueta de rediseño: el mapa y las tiendas son reales. Los pedidos, el stock y los pagos son de ejemplo y se quedan en este navegador.':
    'Redesign mock-up: the map and the stores are real. Orders, stock and payments are samples and stay in this browser.',
  'Busca lo que necesitas, mira qué tienda cercana lo tiene y recógelo hoy. Sin filas y sin esperar al repartidor.':
    'Find what you need, see which nearby store has it and pick it up today. No queues, no waiting for a courier.',
  Categorías: 'Categories',
  '{stores} tiendas activas · {products} productos · retiro el mismo día':
    '{stores} active stores · {products} products · same-day pickup',
  'con stock': 'in stock',
  'A pocas cuadras': 'A few blocks away',
  'Tiendas cerca de ti': 'Stores near you',
  'Tiendas en UMANTAI': 'Stores on UMANTAI',
  'Ver todo el catálogo': 'See the whole catalog',
  'Lo que más se mueve': 'What moves the most',
  'Pedidos que el barrio repite': 'Orders the neighborhood repeats',
  'Buscar otra cosa': 'Search for something else',
  'Así de simple': 'As simple as this',
  'Tres pasos y pasas por la tienda': 'Three steps and you stop by the store',
  'Busca por lo que necesitas': 'Search for what you need',
  'Escribe «tela» o mira las tiendas del mapa. Verás precio, distancia y stock real.':
    'Type “fabric” or browse the stores on the map. You will see price, distance and real stock.',
  'Paga como ya pagas': 'Pay the way you already pay',
  'Yape, Plin, transferencia o efectivo al recoger. Subes tu captura y la tienda la revisa.':
    'Yape, Plin, bank transfer or cash on pickup. Upload your receipt and the store reviews it.',
  'Recoge con tu código': 'Pick up with your code',
  'Cuando el pedido esté listo, muestras el código de 6 dígitos en el mostrador.':
    'When the order is ready, show the 6-digit code at the counter.',
  'Tu actividad': 'Your activity',
  'Pedidos en curso': 'Orders in progress',
  'Todavía no hay pedidos. Cuando hagas uno, aquí verás su estado y su código de retiro.':
    'No orders yet. Once you place one, its status and pickup code will show up here.',
  'Ver pedido {code}': 'View order {code}',
  'Para comercios del barrio': 'For neighborhood merchants',
  'Tu vitrina, tu stock y tus pedidos en un solo lugar':
    'Your storefront, your stock and your orders in one place',
  'Publica tu catálogo, recibe pedidos con comprobante y entrega con código. Sin comisión por venta y sin cambiar cómo atiendes el mostrador.':
    'Publish your catalog, take orders with a receipt and hand them over with a code. No sales commission, and no change to how you run the counter.',
  'Ver el panel del comercio': 'See the merchant dashboard',
  'Maqueta de rediseño con datos de ejemplo. No hay base de datos ni pedidos reales: todo lo que hagas se queda en este navegador.':
    'Redesign mock-up with sample data. There is no database and no real orders: everything you do stays in this browser.',

  // Tarjetas y campos
  'En revisión': 'Under review',
  Suspendida: 'Suspended',
  Abierto: 'Open',
  Cerrado: 'Closed',
  abierto: 'open',
  cerrado: 'closed',
  Tienda: 'Store',
  producto: 'product',
  productos: 'products',
  'productos con stock': 'products in stock',
  ' · {count} productos con stock': ' · {count} products in stock',
  'Tienda del barrio': 'Neighborhood store',
  cerca: 'nearby',
  'Sin stock': 'Out of stock',
  Agregar: 'Add',
  'Quitar uno': 'Remove one',
  'Agregar uno': 'Add one',
  'Datos de demostración: no se contacta a ninguna tienda ni se cobra nada.':
    'Demo data: no store is contacted and nothing is charged.',
  'Abierto ahora': 'Open now',
  'Cerrado ahora': 'Closed now',
  'Datos de demostración: no se contacta a ninguna tienda ni se cobra nada. ':
    'Demo data: no store is contacted and nothing is charged. ',

  // Catálogo y tiendas
  Todas: 'All',
  Telas: 'Fabrics',
  Mercería: 'Haberdashery',
  Abarrotes: 'Groceries',
  Librería: 'Stationery',
  Ferretería: 'Hardware',
  Panadería: 'Bakery',
  Botica: 'Pharmacy',
  'Telas y costura': 'Fabrics & sewing',
  Lunes: 'Monday',
  Martes: 'Tuesday',
  Miércoles: 'Wednesday',
  Jueves: 'Thursday',
  Viernes: 'Friday',
  Sábado: 'Saturday',
  Domingo: 'Sunday',
  metro: 'meter',
  unidad: 'unit',
  paquete: 'pack',
  kilo: 'kilo',
  botella: 'bottle',
  set: 'set',
  docena: 'dozen',
  pliego: 'sheet',
  caja: 'box',
  'Pago en revisión': 'Payment under review',
  'En preparación': 'Being prepared',
  'Listo para recoger': 'Ready for pickup',
  Entregado: 'Delivered',
  Cancelado: 'Cancelled',
  Recibido: 'Received',
  'En proceso': 'In progress',
  Respondido: 'Answered',
  'Pedido enviado': 'Order sent',
  Transferencia: 'Bank transfer',
  Efectivo: 'Cash',
  'Efectivo al recoger': 'Cash on pickup',
  Yape: 'Yape',
  Plin: 'Plin',
  Mié: 'Wed',
  Jue: 'Thu',
  Vie: 'Fri',
  Sáb: 'Sat',
  Dom: 'Sun',
  Lun: 'Mon',
  Hoy: 'Today',
  'Ingreso de proveedor': 'Supplier intake',
  'Venta en mostrador': 'Counter sale',
  'Conteo físico': 'Physical count',
  'Para empezar a mostrarse en el barrio.': 'To start showing up in the neighborhood.',
  'La tienda de siempre, con su inventario al día.': 'The shop you know, with its inventory up to date.',
  'Para tiendas con más de un mostrador o turno.': 'For shops with more than one counter or shift.',
  '0% de comisión por venta': '0% commission per sale',
  'Vitrina pública': 'Public storefront',
  'Hasta 20 productos': 'Up to 20 products',
  'Pedidos con retiro en tienda': 'Orders with in-store pickup',
  'Todo lo del plan Básico': 'Everything in the Basic plan',
  'Productos ilimitados': 'Unlimited products',
  'Inventario y movimientos': 'Inventory and movements',
  'Horarios y pagos propios': 'Your own hours and payment methods',
  'Panel de pedidos': 'Orders dashboard',
  'Todo lo del plan Barrio': 'Everything in the Neighborhood plan',
  'Analítica de ventas': 'Sales analytics',
  'Kiosco de retiro con PIN': 'Pickup kiosk with PIN',
  'Hasta 3 usuarios': 'Up to 3 users',
  'Soporte prioritario': 'Priority support',
  Básico: 'Basic',
  Pro: 'Pro',

  // Búsqueda
  'Resultados para «{q}»': 'Results for “{q}”',
  'Todo el barrio, en una búsqueda': 'The whole neighborhood, in one search',
  'Filtra por categoría, distancia y stock. Solo ves tiendas activas y productos disponibles.':
    'Filter by category, distance and stock. You only see active stores and available products.',
  'Miraflores centro': 'Central Miraflores',
  'Usar mi ubicación': 'Use my location',
  'Ubicación simulada': 'Simulated location',
  Radios: 'Radius',
  Orden: 'Sort',
  'Más cerca': 'Closest',
  'Menor precio': 'Lowest price',
  'Más vendidos': 'Best sellers',
  'Solo con stock': 'In stock only',
  '{count} productos en {stores} tiendas': '{count} products in {stores} stores',
  '{count} productos en {stores} tienda': '{count} products in {stores} store',
  'productos en {stores} tienda': 'products in {stores} store',
  'productos en {stores} tiendas': 'products in {stores} stores',
  ' a menos de {km} km': ' within {km} km',
  'Limpiar búsqueda': 'Clear search',
  'No hay nada con ese filtro': 'Nothing matches that filter',
  'Prueba con otra palabra, amplía el radio o vuelve a «Todas» las categorías. El catálogo de la demo tiene 23 productos.':
    'Try another word, widen the radius or go back to “All” categories. The demo catalog has 23 products.',
  'Dónde encontrarlo': 'Where to find it',
  'Tiendas que atienden esta zona': 'Stores serving this area',
  'Volver al mapa': 'Back to the map',
  'Ninguna tienda en ese radio': 'No stores within that radius',
  'Amplía la distancia para ver más tiendas del barrio.':
    'Widen the distance to see more stores in the neighborhood.',

  // Tienda
  'No encontramos esa tienda': 'We could not find that store',
  'Puede que haya cambiado de dirección o que el enlace sea de otra demo.':
    'It may have moved, or the link belongs to another demo.',
  'Migas de pan': 'Breadcrumbs',
  'desde': 'since',
  'Retiro en tienda': 'In-store pickup',
  'Escribir por WhatsApp': 'Message on WhatsApp',
  '{count} producto': '{count} product',
  '{count} productos': '{count} products',
  'Catálogo de la tienda': 'Store catalog',
  'Filtrar en esta tienda': 'Filter this store',
  'Filtrar productos de la tienda': 'Filter store products',
  'No hay productos con ese filtro': 'No products match that filter',
  'Prueba con otra palabra. El catálogo de la tienda sigue disponible completo.':
    'Try another word. The full store catalog is still available.',
  'Cómo funciona': 'How it works',
  'Pides hoy, recoges hoy': 'Order today, pick up today',
  'Pagas por Yape, Plin o efectivo al recoger.': 'Pay with Yape, Plin or cash on pickup.',
  'Subes tu comprobante desde el pedido.': 'Upload your receipt from the order page.',
  'La tienda revisa y te avisa cuando esté listo.': 'The store reviews it and tells you when it is ready.',
  'Muestras tu código de 6 dígitos y te lo llevas.': 'Show your 6-digit code and take it home.',
  'Agregar el más pedido': 'Add the best seller',
  Horario: 'Hours',
  'Esta semana': 'This week',
  'Retiro en tienda, sin repartidor. Si algo no está como lo pediste, puedes abrir un reclamo desde el pedido.':
    'In-store pickup, no courier. If something is not as ordered, you can file a complaint from the order.',
  'Libro de reclamaciones →': 'Complaints book →',

  // Producto
  'Ese producto ya no está': 'That product is gone',
  'Puede que la tienda lo haya ocultado del catálogo. Mira el resto de productos disponibles.':
    'The store may have hidden it from the catalog. Browse the other available products.',
  'Buscar en el barrio ': 'Search the neighborhood ',
  'por {unit}': 'per {unit}',
  '{count} disponibles': '{count} available',
  'Comprar ahora': 'Buy now',
  'Agregar al carrito': 'Add to cart',
  'Retiro en {store}': 'Pickup at {store}',
  '{address} · {hours}. Te avisamos cuando esté listo para recoger.':
    '{address} · {hours}. We will let you know when it is ready for pickup.',
  Pago: 'Payment',
  'Misma tienda': 'Same store',
  'Más de {store}': 'More from {store}',
  'Ver catálogo completo': 'See full catalog',
  'Escanea o copia el número y sube tu captura.': 'Scan or copy the number and upload your receipt.',
  'Igual que Yape: el número es el de la tienda.': 'Just like Yape: the number is the store’s.',
  'Te mostramos los datos de la cuenta.': 'We show you the account details.',
  'Pagas al recoger en el mostrador.': 'Pay at the counter on pickup.',

  // Carrito
  'Tu carrito está vacío': 'Your cart is empty',
  'Cuando agregues algo de una tienda del barrio, lo vas a ver acá con su precio y su disponibilidad.':
    'When you add something from a neighborhood store, you will see it here with its price and availability.',
  'Todavía no elegiste nada': 'You have not chosen anything yet',
  'Empieza con «tela» y mira las tiendas cercanas que tienen stock, o recorre las tiendas del mapa.':
    'Start with “fabric” and see nearby stores that have stock, or browse the stores on the map.',
  'Buscar «tela»': 'Search “fabric”',
  'Otras tiendas': 'Other stores',
  'Quizá te sirva': 'You might like',
  'Revisa tu pedido': 'Review your order',
  'Revisar pedido': 'Review order',
  'Vista rápida': 'Quick view',
  'Ver carrito': 'View cart',
  'En tu carrito: {count}': 'In your cart: {count}',
  'Todavía no está en tu carrito.': 'Not in your cart yet.',
  'Ver ficha completa': 'See full details',
  'Un carrito por tienda: así el retiro y el pago quedan en un solo lugar.':
    'One cart per store: that way pickup and payment stay in one place.',
  '{count} artículo': '{count} item',
  '{count} artículos': '{count} items',
  'Cambiar productos': 'Change products',
  Productos: 'Products',
  'Vaciar carrito': 'Empty cart',
  Quitar: 'Remove',
  'Paso 1': 'Step 1',
  'Tus datos': 'Your details',
  'La tienda los usa solo para avisarte del pedido. No se envía nada en esta demo.':
    'The store only uses them to notify you about the order. Nothing is sent in this demo.',
  'Nombre y apellido': 'Full name',
  DNI: 'ID number',
  Correo: 'Email',
  Celular: 'Mobile phone',
  'Nota para la tienda (opcional)': 'Note for the store (optional)',
  'Por ejemplo: cortar la tela en dos tramos de un metro.':
    'For example: cut the fabric into two one-meter pieces.',
  'Paso 2': 'Step 2',
  'Cómo pagas': 'How you pay',
  'No hay pasarela de tarjetas: pagas por tu app y subes el comprobante.':
    'There is no card gateway: you pay in your app and upload the receipt.',
  'Datos para pagar': 'Payment details',
  'Copiar número': 'Copy number',
  'Número copiado. En la demo no se cobra nada.': 'Number copied. Nothing is charged in the demo.',
  'Adjunta una captura (JPG o PNG, máximo 2 MB)': 'Attach a screenshot (JPG or PNG, max 2 MB)',
  'Cambiar captura': 'Change screenshot',
  'Subir captura': 'Upload screenshot',
  'Usar una captura de ejemplo': 'Use a sample screenshot',
  'Pagas al recoger.': 'You pay on pickup.',
  ' La tienda prepara el pedido y te muestra el total en el mostrador.':
    ' The store prepares the order and shows you the total at the counter.',
  Resumen: 'Summary',
  'Subtotal · {count} u': 'Subtotal · {count} u',
  Gratis: 'Free',
  Total: 'Total',
  'Retiras en {store}': 'Pick up at {store}',
  'Enviando pedido…': 'Sending order…',
  'Confirmar pedido': 'Confirm order',
  'Si pagas por Yape o Plin, sube la captura para que la tienda revise el pago.':
    'If you pay with Yape or Plin, upload the receipt so the store can review the payment.',
  'Guardamos tu pedido 30 minutos. Te avisamos cuando esté listo.':
    'We hold your order for 30 minutes. We will let you know when it is ready.',
  'Pago directo a la tienda, sin comisión.': 'Payment straight to the store, no commission.',
  'Código de retiro de 6 dígitos.': '6-digit pickup code.',
  'Demo sin base de datos: el pedido vive en este navegador y puedes verlo también en el panel del comercio.':
    'Demo without a database: the order lives in this browser and you can also see it in the merchant dashboard.',
  'Completa tu nombre, correo y celular para que la tienda pueda ubicarte.':
    'Fill in your name, email and mobile so the store can reach you.',
  'Faltan tus datos de contacto.': 'Your contact details are missing.',
  'El correo no parece válido. La tienda envía ahí el aviso de retiro.':
    'That email does not look valid. The store sends the pickup notice there.',
  'Adjunta la captura del pago o elige «Efectivo al recoger» para continuar.':
    'Attach the payment screenshot or choose “Cash on pickup” to continue.',
  'Falta la captura del pago.': 'The payment screenshot is missing.',
  'Pedido {code} enviado a {store}.': 'Order {code} sent to {store}.',
  'Quitar del carrito': 'Remove from cart',
  'Suma algo más': 'Add something else',
  'Complementa tu compra': 'Complete your purchase',
  'Productos de la misma tienda que puedes necesitar.':
    'Products from the same store that you may need.',
  'Tus datos se llenaron desde tu cuenta.': 'Your details were filled in from your account.',
  'Inicia sesión para pagar en efectivo.': 'Sign in to pay in cash.',
  'El efectivo solo está disponible con una cuenta.': 'Cash is only available with an account.',
  'Reserva de 15 minutos': '15-minute hold',
  'Al confirmar, guardamos tu stock mientras pagas.':
    'When you confirm, we hold your stock while you pay.',
  'Si no completas el pago, el stock vuelve a la tienda.':
    'If you do not complete the payment, the stock goes back to the store.',
  '¿Confirmar esta compra?': 'Confirm this purchase?',
  'Revisa el total y el método de pago. Al confirmar, la tienda recibe tu pedido y guardamos el stock 15 minutos.':
    'Check the total and the payment method. When you confirm, the store receives your order and we hold the stock for 15 minutes.',
  'Confirmar compra': 'Confirm purchase',
  'Volver al carrito': 'Back to cart',
  'Te avisamos cuando el pedido esté listo para recoger.':
    'We will let you know when the order is ready for pickup.',
  'Tiempo para pagar': 'Time to pay',
  'Reserva vencida': 'Hold expired',
  'La reserva venció. La tienda puede liberar el stock; escríbele para retomarlo.':
    'The hold expired. The store may release the stock; message them to resume it.',
  'Reservamos tu stock 15 minutos desde que confirmaste la compra.':
    'We hold your stock for 15 minutes from the moment you confirm the purchase.',
  'Pago pendiente': 'Payment pending',
  'Efectivo por confirmar': 'Cash pending confirmation',
  Aceptado: 'Accepted',
  Rechazado: 'Rejected',
  'El cliente pagará en efectivo al retirar.': 'The customer will pay cash on pickup.',
  'Confirma que aceptas el efectivo antes de preparar el pedido. El comprador ya tiene cuenta en UMANTAI.':
    'Confirm you accept cash before preparing the order. The buyer already has a UMANTAI account.',
  'Aceptar efectivo': 'Accept cash',
  'No aceptar efectivo': 'Do not accept cash',
  'Aceptaste el efectivo. El pedido pasó a preparación.':
    'You accepted cash. The order moved to preparation.',
  'No aceptaste el efectivo. El pedido se canceló y el cliente verá el aviso.':
    'You did not accept cash. The order was cancelled and the customer will see the notice.',
  'Esperando confirmación': 'Waiting for confirmation',
  'Efectivo confirmado': 'Cash confirmed',
  'Efectivo no aceptado': 'Cash not accepted',
  'Falta que la tienda confirme el efectivo.': 'The store still needs to confirm cash.',
  'Le avisamos a {store}. Cuando acepte, el pedido pasa a preparación.':
    'We notified {store}. Once it accepts, the order moves to preparation.',
  'Pagas {total} en el mostrador al recoger.':
    'You pay {total} at the counter on pickup.',
  '{store} aceptó el efectivo. Lleva el importe exacto si puedes.':
    '{store} accepted cash. Bring the exact amount if you can.',
  'La tienda no aceptó el efectivo para este pedido.':
    'The store did not accept cash for this order.',
  'El pedido quedó cancelado y no se preparó.':
    'The order was cancelled and was not prepared.',
  'Mientras {store} confirma el efectivo, guardamos tu stock 15 minutos.':
    'While {store} confirms cash, we hold your stock for 15 minutes.',

  // Pedido
  Seguimiento: 'Tracking',
  'Pedido no encontrado': 'Order not found',
  'Los pedidos de la demo se guardan en este navegador. Si cambiaste de dispositivo o borraste los datos, no aparecen.':
    'Demo orders are stored in this browser. If you changed device or cleared the data, they will not show up.',
  'No tenemos el pedido {code}': 'We do not have order {code}',
  'Puedes volver al barrio y hacer uno nuevo en menos de un minuto.':
    'You can go back to the neighborhood and place a new one in under a minute.',
  'Pedido {code}': 'Order {code}',
  'Tu pedido en el barrio': 'Your order in the neighborhood',
  '{store} · creado el {date}': '{store} · created on {date}',
  Completado: 'Completed',
  Ahora: 'Now',
  Pendiente: 'Pending',
  'Este pedido fue cancelado. No se preparó ni se cobró.':
    'This order was cancelled. It was neither prepared nor charged.',
  'Código de retiro': 'Pickup code',
  'Muéstralo en {store}. Válido hasta el cierre de la tienda.':
    'Show it at {store}. Valid until the store closes.',
  'Se habilita cuando la tienda confirma tu pago.': 'It unlocks when the store confirms your payment.',
  Copiado: 'Copied',
  'Copiar código': 'Copy code',
  'Ver la tienda': 'View the store',
  'Pedido cancelado': 'Order cancelled',
  'Pago aprobado': 'Payment approved',
  'Total {total} · {method}': 'Total {total} · {method}',
  ' al recoger': ' on pickup',
  'Comprobante adjunto: {file}': 'Receipt attached: {file}',
  'Falta la captura del pago': 'Payment screenshot missing',
  'Comprobante adjuntado. La tienda lo revisará.': 'Receipt attached. The store will review it.',
  'Pagas al recoger, no hace falta comprobante.': 'You pay on pickup, no receipt needed.',
  'Lo que pediste': 'What you ordered',
  Subtotal: 'Subtotal',
  'Nota para la tienda:': 'Note for the store:',
  Retiro: 'Pickup',
  'Escribir a la tienda': 'Message the store',
  'Lado comercio': 'Merchant side',
  'Esta demo también tiene el otro lado: abre el panel del comercio para aprobar el pago, marcar el pedido como listo o entregarlo con el código.':
    'This demo also has the other side: open the merchant dashboard to approve the payment, mark the order ready or hand it over with the code.',
  'Abrir el panel del comercio': 'Open the merchant dashboard',
  'Cancelar pedido': 'Cancel order',
  'Pedido cancelado. La tienda ya no lo preparará.': 'Order cancelled. The store will not prepare it.',

  // Cuenta
  Perfil: 'Profile',
  'Mis pedidos': 'My orders',
  Seguridad: 'Security',
  Preferencias: 'Preferences',
  'Entra para ver tus pedidos': 'Sign in to see your orders',
  'En esta demo puedes entrar con la cuenta de ejemplo: no se envía ningún correo ni se crea un usuario real.':
    'In this demo you can sign in with the sample account: no email is sent and no real user is created.',
  Ingresar: 'Sign in',
  'Escribe un correo válido.': 'Enter a valid email.',
  Contraseña: 'Password',
  'Cualquier contraseña funciona en la demo.': 'Any password works in the demo.',
  'Entrar con la cuenta demo': 'Sign in with the demo account',
  'Crear una cuenta': 'Create an account',
  'Sesión de demostración iniciada.': 'Demo session started.',
  'Revisa tu nombre y correo antes de guardar.': 'Check your name and email before saving.',
  'Perfil actualizado.': 'Profile updated.',
  'La nueva contraseña necesita al menos 8 caracteres.': 'The new password needs at least 8 characters.',
  'Las contraseñas no coinciden.': 'The passwords do not match.',
  'Contraseña actualizada (simulado).': 'Password updated (simulated).',
  'Hola, {name}': 'Hi, {name}',
  'Tus datos, tus pedidos y la seguridad de tu cuenta, todo en un lugar.':
    'Your details, your orders and your account security, all in one place.',
  'Cerrar sesión': 'Sign out',
  'Correo verificado': 'Email verified',
  'Verifica tu correo': 'Verify your email',
  '{email} · te avisamos ahí cuando un pedido esté listo.':
    '{email} · we let you know there when an order is ready.',
  'Te enviamos un enlace para confirmar tu correo.': 'We send you a link to confirm your email.',
  'Correo verificado en la demo.': 'Email verified in the demo.',
  'Reenviar enlace': 'Resend link',
  'Verificar ahora': 'Verify now',
  'Seguir un pedido': 'Track an order',
  'Abrir hoja →': 'Open form →',
  'Secciones de la cuenta': 'Account sections',
  'Datos personales': 'Personal details',
  'La tienda ve tu nombre y celular para coordinar el retiro.':
    'The store sees your name and mobile to coordinate pickup.',
  'Guardar cambios': 'Save changes',
  '{count} pedido guardado': '{count} saved order',
  '{count} pedidos guardados': '{count} saved orders',
  'Pedidos entregados': 'Delivered orders',
  'En curso': 'In progress',
  'Tiendas distintas': 'Different stores',
  'Ver mis pedidos': 'See my orders',
  'Los pedidos de esta demo viven en este navegador.': 'This demo’s orders live in this browser.',
  'Aún no hay pedidos': 'No orders yet',
  'Haz una compra en el barrio y aparecerá acá con su estado y su código de retiro.':
    'Make a purchase in the neighborhood and it will show up here with its status and pickup code.',
  'En una cuenta real solo verías tus pedidos. Acá listamos todos los guardados en la demo para que puedas abrir cualquiera.':
    'In a real account you would only see your own orders. Here we list every order saved in the demo so you can open any of them.',
  'Cambiar contraseña': 'Change password',
  'Usa al menos 8 caracteres. En la demo no se guarda nada.':
    'Use at least 8 characters. Nothing is stored in the demo.',
  'Contraseña actual': 'Current password',
  'Nueva contraseña': 'New password',
  'Repetir nueva contraseña': 'Repeat new password',
  'Actualizar contraseña': 'Update password',
  'Sesiones activas': 'Active sessions',
  'Este dispositivo': 'This device',
  'Chrome · Lima, Perú · ahora': 'Chrome · Lima, Peru · now',
  Actual: 'Current',
  'Android · Lima, Perú · hace 2 días': 'Android · Lima, Peru · 2 days ago',
  'Sesión del celular cerrada (simulado).': 'Mobile session closed (simulated).',
  'La eliminación de cuenta no está disponible en la demo.':
    'Account deletion is not available in the demo.',
  'Eliminar mi cuenta': 'Delete my account',
  'Cuándo te avisamos': 'When we notify you',
  'Los avisos de pedido siempre se envían; estos son adicionales.':
    'Order notifications are always sent; these are extra.',
  'Resumen del pedido y comprobante de retiro.': 'Order summary and pickup receipt.',
  'Aviso cuando la tienda marca el pedido como listo.':
    'A notice when the store marks the order as ready.',
  'Si tu pedido lleva más de 24 horas sin recoger.':
    'If your order has been waiting more than 24 hours.',
  'Productos nuevos de tiendas que ya conoces.': 'New products from stores you already know.',
  Recordatorios: 'Reminders',
  'Novedades del barrio': 'Neighborhood news',
  WhatsApp: 'WhatsApp',
  activado: 'on',
  desactivado: 'off',
  Idioma: 'Language',
  'Español (Perú)': 'Spanish (Peru)',
  'English (US)': 'English (US)',
  'Cambia toda la maqueta entre español e inglés con el selector del encabezado. La elección queda guardada en este navegador.':
    'Switch the whole mock-up between Spanish and English with the header selector. Your choice is saved in this browser.',
  Privacidad: 'Privacy',
  'Tu ubicación se usa solo para ordenar tiendas por cercanía y no se guarda en ningún servidor.':
    'Your location is only used to sort stores by distance and is not stored on any server.',

  // Acceso
  'La tienda de tu barrio, a un código de distancia.': 'Your neighborhood store, one code away.',
  'Busca, paga con Yape o Plin y recoge hoy. Sin repartidor y sin comisión para la tienda.':
    'Search, pay with Yape or Plin and pick up today. No courier, no commission for the store.',
  'Stock de tiendas reales del barrio.': 'Stock from real neighborhood stores.',
  'Libro de reclamaciones siempre disponible.': 'Complaints book always available.',
  Acceso: 'Access',
  'Crear cuenta': 'Create account',
  'Hola de nuevo': 'Welcome back',
  'Únete al barrio': 'Join the neighborhood',
  'Entra para seguir tus pedidos y guardar tus tiendas favoritas.':
    'Sign in to track your orders and save your favorite stores.',
  'Crea una cuenta de demostración: no se envía correo ni se guarda en un servidor.':
    'Create a demo account: no email is sent and nothing is stored on a server.',
  'En la demo cualquier contraseña de 6+ caracteres funciona.':
    'In the demo any password of 6+ characters works.',
  'La contraseña necesita al menos 6 caracteres.': 'The password needs at least 6 characters.',
  'Escribe tu nombre para crear la cuenta.': 'Enter your name to create the account.',
  'Sesión iniciada. No se envió ningún correo real.': 'Signed in. No real email was sent.',
  'Crear cuenta demo': 'Create demo account',
  'Te enviaríamos un enlace, pero esta demo no envía correos.':
    'We would send you a link, but this demo sends no email.',
  'Olvidé mi contraseña': 'I forgot my password',
  'Quiero vender': 'I want to sell',
  'Demo sin base de datos. No escribas contraseñas reales: la sesión se guarda solo en este navegador.':
    'Demo without a database. Do not type real passwords: the session is stored only in this browser.',

  // Vender
  'Tu tienda ya tiene clientes a pocas cuadras.': 'Your store already has customers a few blocks away.',
  'Publica tu catálogo con stock real, recibe pedidos con comprobante y entrega con código de retiro. Tú sigues atendiendo el mostrador como siempre.':
    'Publish your catalog with real stock, take orders with a receipt and hand them over with a pickup code. You keep running the counter as always.',
  'Empezar solicitud': 'Start application',
  'Ver planes': 'See plans',
  'comisión por venta': 'commission per sale',
  'código para entregar': 'code to hand over',
  'para publicar tu catálogo': 'to publish your catalog',
  'Tu vitrina, dentro del mapa del barrio.': 'Your storefront, inside the neighborhood map.',
  'Qué ganas': 'What you get',
  'Menos intermediarios, más vecinos': 'Fewer middlemen, more neighbors',
  'Tu vitrina, con tu nombre': 'Your storefront, with your name',
  'La tienda conserva su identidad, sus horarios y sus medios de pago. No la escondemos detrás de un catálogo genérico.':
    'Your store keeps its identity, its hours and its payment methods. We do not hide it behind a generic catalog.',
  'Stock que se puede cumplir': 'Stock you can actually fulfill',
  'Publicas lo que tienes y el comprador ve disponibilidad real antes de pedir. Menos mensajes de «¿te queda?».':
    'You publish what you have and buyers see real availability before ordering. Fewer “do you have any left?” messages.',
  'Pago directo, sin pasarela': 'Direct payment, no gateway',
  'Yape, Plin, transferencia o efectivo. El comprador sube su captura y tú la apruebas desde el celular.':
    'Yape, Plin, bank transfer or cash. The buyer uploads their receipt and you approve it from your phone.',
  Solicitud: 'Application',
  'Cuéntanos de tu tienda': 'Tell us about your store',
  'Recibimos tu solicitud': 'We received your application',
  'En una operación real revisaríamos {store} en menos de 24 horas. En esta demo no se creó nada: el formulario es parte del recorrido visual.':
    'In a real operation we would review {store} within 24 hours. Nothing was created in this demo: the form is part of the visual tour.',
  'Revisión de la tienda': 'Store review',
  'Validamos RUC, dirección y categoría.': 'We validate tax ID, address and category.',
  'Catálogo y pagos': 'Catalog and payments',
  'Cargas productos, horarios y tus números de Yape/Plin.':
    'You upload products, hours and your Yape/Plin numbers.',
  'Primer pedido': 'First order',
  'Te avisamos por WhatsApp y entregas con el código de retiro.':
    'We notify you on WhatsApp and you hand over with the pickup code.',
  'Enviar otra solicitud': 'Send another application',
  'Nombre de la tienda': 'Store name',
  Categoría: 'Category',
  Distrito: 'District',
  Dirección: 'Address',
  'Plan de interés': 'Plan of interest',
  '¿Qué vendes?': 'What do you sell?',
  'Telas por metro, hilos y botones para costura de barrio.':
    'Fabric by the meter, thread and buttons for neighborhood sewing.',
  'Sin costo de alta. Puedes cambiar de plan cuando quieras.':
    'No setup fee. You can change plans whenever you want.',
  'Enviar solicitud': 'Send application',
  'Elige cuánto necesitas hoy': 'Choose how much you need today',
  'Más elegido': 'Most chosen',
  ' / mes': ' / month',
  'Elegir {plan}': 'Choose {plan}',
  'Plan {plan} seleccionado en la solicitud.': 'Plan {plan} selected in the application.',
  'Antes de empezar': 'Before you start',
  'Preguntas de comerciantes': 'Merchant questions',
  '¿Necesito RUC para vender?': 'Do I need a tax ID to sell?',
  'Sí, para operar como comercio formal en Perú. En la demo no se valida ningún documento.':
    'Yes, to operate as a formal business in Peru. No document is validated in the demo.',
  '¿UMANTAI cobra comisión por venta?': 'Does UMANTAI charge a sales commission?',
  'No. Se paga solo el plan mensual. El pago va directo del comprador a la tienda.':
    'No. You only pay the monthly plan. Payment goes straight from the buyer to the store.',
  '¿Quién entrega el pedido?': 'Who delivers the order?',
  'El cliente lo recoge en tu mostrador con un código de 6 dígitos. No hay flota ni logística propia.':
    'The customer picks it up at your counter with a 6-digit code. There is no fleet or in-house logistics.',
  '¿Puedo pausar mi tienda?': 'Can I pause my store?',
  'Sí. Desde el panel del comercio puedes pausar pedidos sin borrar tu catálogo.':
    'Yes. From the merchant dashboard you can pause orders without deleting your catalog.',
  'Completa el nombre de la tienda, la dirección y un WhatsApp de 9 dígitos.':
    'Fill in the store name, address and a 9-digit WhatsApp number.',
  'Solicitud simulada enviada. No se creó ninguna tienda real.':
    'Simulated application sent. No real store was created.',
  'tu tienda': 'your store',
  vecino: 'neighbor',

  // Reclamaciones
  'La hoja quedó registrada con su código.': 'The form was registered with its code.',
  'La tienda está revisando el caso.': 'The store is reviewing the case.',
  'Ya hay una respuesta para el consumidor.': 'There is a response for the consumer.',
  'Escribe tu nombre completo.': 'Enter your full name.',
  'El DNI debe tener 8 dígitos.': 'The ID number must have 8 digits.',
  'Necesitamos un correo válido para responderte.': 'We need a valid email to reply to you.',
  'El celular debe tener 9 dígitos.': 'The mobile number must have 9 digits.',
  'Indica el producto o servicio relacionado.': 'State the related product or service.',
  'Cuéntanos qué pasó con al menos 20 caracteres.': 'Tell us what happened in at least 20 characters.',
  'Escribe qué solución esperas.': 'Write down the solution you expect.',
  'Necesitamos tu consentimiento para tratar la reclamación.':
    'We need your consent to handle the complaint.',
  'Hoja registrada con el código {code}.': 'Form registered with code {code}.',
  'Escribe el código de tu hoja.': 'Enter your form code.',
  'No encontramos una hoja con ese código en este navegador.':
    'We could not find a form with that code in this browser.',
  'Libro de Reclamaciones': 'Complaints Book',
  'Hoja de reclamación virtual': 'Virtual complaint form',
  'Conforme al Código de Protección y Defensa del Consumidor. Registrar tu reclamo es gratuito y no necesitas iniciar sesión.':
    'Under the Consumer Protection and Defense Code. Filing your complaint is free and you do not need to sign in.',
  'Plazo legal: 15 días hábiles': 'Legal deadline: 15 business days',
  'Hoja registrada': 'Form registered',
  'Guarda este código: con él puedes seguir la respuesta. La fecha límite es el {date}.':
    'Keep this code: you can use it to track the response. The deadline is {date}.',
  'Código copiado.': 'Code copied.',
  'Imprimir hoja': 'Print form',
  '¿Qué sigue?': 'What happens next?',
  'La tienda recibe la hoja y responde por correo. En esta demo la podrás seguir con el código en el buscador de abajo; no se envía ningún correo real.':
    'The store receives the form and replies by email. In this demo you can track it with the code in the search box below; no real email is sent.',
  'Registrar otra hoja': 'File another form',
  'Hoja de reclamación': 'Complaint form',
  'Cuéntanos qué pasó': 'Tell us what happened',
  'N.º de hoja · se asigna al enviar': 'Form no. · assigned on submit',
  Tipo: 'Type',
  Reclamo: 'Complaint',
  'El producto o servicio no llegó como esperabas.':
    'The product or service did not arrive as expected.',
  Queja: 'Grievance',
  'Maltrato o descontento con la atención, sin afectar el producto.':
    'Mistreatment or dissatisfaction with the service, without affecting the product.',
  'Nombre completo': 'Full name',
  'Monto reclamado (opcional)': 'Amount claimed (optional)',
  'Detalle de lo ocurrido': 'What happened in detail',
  'Describe qué pasó, cuándo y en qué tienda. Mínimo 20 caracteres.':
    'Describe what happened, when and at which store. At least 20 characters.',
  '¿Qué solución esperas?': 'What solution do you expect?',
  'Cambio del producto, devolución, corrección de la atención…':
    'Product exchange, refund, service correction…',
  'Autorizo el tratamiento de mis datos para atender esta reclamación y recibir la respuesta por correo.':
    'I authorize the processing of my data to handle this complaint and receive the response by email.',
  'Esta hoja es parte de la maqueta: no se envía a ninguna tienda ni a INDECOPI.':
    'This form is part of the mock-up: it is not sent to any store or to INDECOPI.',
  'Registrar hoja': 'File form',
  'Sigue tu hoja': 'Track your form',
  'Código de 6 dígitos con prefijo UMT': '6-digit code with the UMT prefix',
  'Código de la hoja de reclamación': 'Complaint form code',
  'Probar con la hoja de ejemplo →': 'Try the sample form →',
  'Respuesta:': 'Response:',
  'Aún no hay respuesta. El plazo vence el {date}.':
    'No response yet. The deadline is {date}.',
  Proveedor: 'Provider',
  Domicilio: 'Address',
  'Datos de demostración. No corresponden a una empresa real.':
    'Demo data. They do not belong to a real company.',
  Recuerda: 'Remember',
  'El reclamo es gratuito y no exige compra.': 'The complaint is free and requires no purchase.',
  'Debes dejar un correo o teléfono real para la respuesta.':
    'You must leave a real email or phone for the response.',
  'La tienda tiene 15 días hábiles para responder.': 'The store has 15 business days to reply.',
  'Si no hay respuesta, puedes acudir a INDECOPI.': 'If there is no reply, you can go to INDECOPI.',
  '¿Dudas? Escríbenos': 'Questions? Write to us',
  'Una hoja por hecho. Si tu caso tiene varios productos o pedidos distintos, registra una hoja para cada uno.':
    'One form per incident. If your case involves several products or orders, file one form for each.',

  // Contacto
  'Completa tu nombre, un correo válido y un mensaje de al menos 10 caracteres.':
    'Fill in your name, a valid email and a message of at least 10 characters.',
  'Mensaje simulado. No se envió ningún correo real.': 'Simulated message. No real email was sent.',
  'Hablemos del barrio': 'Let’s talk about the neighborhood',
  'Dudas de una compra, de tu tienda o de la plataforma. En la demo ningún mensaje sale de este navegador.':
    'Questions about a purchase, your store or the platform. In the demo no message leaves this browser.',
  'Mensaje recibido': 'Message received',
  'Gracias, {name}. En una operación real te responderíamos a {email} en menos de un día hábil. Acá no se envió nada.':
    'Thanks, {name}. In a real operation we would reply to {email} within one business day. Nothing was sent here.',
  'Escribir otro mensaje': 'Write another message',
  'Escríbenos': 'Write to us',
  Nombre: 'Name',
  '¿Sobre qué nos escribes?': 'What is this about?',
  'Una compra': 'A purchase',
  'Un reclamo': 'A complaint',
  Mensaje: 'Message',
  'Cuéntanos qué necesitas.': 'Tell us what you need.',
  'Enviar mensaje': 'Send message',
  'Preguntas frecuentes': 'Frequently asked questions',
  '¿Cómo sé si mi pedido está listo?': 'How do I know my order is ready?',
  'La tienda cambia el estado a «Listo para recoger» y el código de 6 dígitos se habilita en el seguimiento del pedido.':
    'The store changes the status to “Ready for pickup” and the 6-digit code unlocks in the order tracking.',
  '¿Puedo cambiar la tienda de un pedido?': 'Can I change the store of an order?',
  'No. Cada pedido pertenece a una tienda y a un retiro. Si necesitas algo de otra tienda, haz un pedido nuevo.':
    'No. Each order belongs to one store and one pickup. If you need something from another store, place a new order.',
  '¿Qué pasa si la tienda rechaza mi comprobante?': 'What if the store rejects my receipt?',
  'El pedido se cancela y puedes volver a comprar. En la demo puedes simular ese flujo desde el panel del comercio.':
    'The order is cancelled and you can buy again. In the demo you can simulate that flow from the merchant dashboard.',
  '¿UMANTAI hace envíos a domicilio?': 'Does UMANTAI deliver to your home?',
  'No. El modelo es retiro en tienda: el vecino pasa por el mostrador con su código.':
    'No. The model is in-store pickup: the neighbor stops by the counter with their code.',
  Canales: 'Channels',
  '999 000 111 · Lun–Sáb, 9–19 h': '999 000 111 · Mon–Sat, 9 am–7 pm',
  Oficina: 'Office',
  'Canales de ejemplo. No escribas datos personales reales.':
    'Sample channels. Do not write real personal data.',
  'Para comercios': 'For merchants',
  '¿Quieres vender acá?': 'Want to sell here?',
  'Publica tu catálogo y recibe pedidos con retiro en tienda. Sin comisión por venta.':
    'Publish your catalog and take orders with in-store pickup. No sales commission.',
  'Ver el panel del comercio →': 'See the merchant dashboard →',
  'Para un reclamo formal usa el libro de reclamaciones: queda registrado con un código y un plazo legal de respuesta.':
    'For a formal complaint use the complaints book: it is recorded with a code and a legal response deadline.',
  'Ir al libro de reclamaciones': 'Go to the complaints book',

  // Paneles
  Otro: 'Other',
  Pedidos: 'Orders',
  Catálogo: 'Catalog',
  Inventario: 'Inventory',
  Ajustes: 'Settings',
  Tiendas: 'Stores',
  Analítica: 'Analytics',
  Reclamos: 'Complaints',
  Todos: 'All',
  'Por confirmar': 'To confirm',
  Listos: 'Ready',
  Entregados: 'Delivered',
  Cancelados: 'Cancelled',
  'Tienda pausada': 'Store paused',
  'Tienda activa': 'Store active',
  'Ver mi vitrina': 'See my storefront',
  'pagos esperando revisión': 'payments awaiting review',
  'pedidos en el mostrador': 'orders at the counter',
  'Ventas registradas': 'Recorded sales',
  'pedidos guardados en la demo': 'orders saved in the demo',
  'productos con 10 o menos': 'products with 10 or fewer',
  '{category} · {address} · {plan} · datos simulados de la demo':
    '{category} · {address} · {plan} · simulated demo data',
  'Secciones del panel del comercio': 'Merchant dashboard sections',
  'Secciones del panel de plataforma': 'Platform dashboard sections',
  'Necesita tu atención': 'Needs your attention',
  '{count} pendientes': '{count} pending',
  '{name} subió un comprobante de {method}.': '{name} uploaded a {method} receipt.',
  'Revisar pago': 'Review payment',
  'Quedan {count} {unit} en stock.': '{count} {unit} left in stock.',
  Reponer: 'Restock',
  'Ver en admin': 'See in admin',
  'Todo al día': 'All caught up',
  'No hay pagos por revisar ni stock crítico.': 'No payments to review and no critical stock.',
  'Últimos pedidos': 'Latest orders',
  'Ver todos →': 'See all →',
  Pedido: 'Order',
  Cliente: 'Customer',
  Estado: 'Status',
  Abrir: 'Open',
  'Aún no hay pedidos.': 'No orders yet.',
  'Ventas de la semana': 'This week’s sales',
  'Serie de ejemplo. En producción sale de las ventas reales.':
    'Sample series. In production it comes from real sales.',
  'Mi tienda': 'My store',
  'Abrir kiosco': 'Open kiosk',
  'Ir al kiosco de retiro →': 'Go to the pickup kiosk →',
  '{count} pedido': '{count} order',
  '{count} pedidos': '{count} orders',
  Artículos: 'Items',
  Cerrar: 'Close',
  'No hay pedidos con ese estado.': 'No orders with that status.',
  'Nota:': 'Note:',
  Comprobante: 'Receipt',
  'Pago registrado': 'Payment recorded',
  'Captura simulada del comprobante.': 'Simulated receipt screenshot.',
  'Por revisar': 'To review',
  Revisado: 'Reviewed',
  'Pago en efectivo al recoger.': 'Cash payment on pickup.',
  'El cliente aún no adjuntó comprobante.': 'The customer has not attached a receipt yet.',
  'Aprobar pago': 'Approve payment',
  'Rechazar pago': 'Reject payment',
  'Marcar listo para recoger': 'Mark ready for pickup',
  'Entregar pedido': 'Hand over order',
  'Ver como cliente': 'View as customer',
  'Código de retiro del cliente:': 'Customer pickup code:',
  '{products} productos · {published} publicados': '{products} products · {published} published',
  'Cerrar formulario': 'Close form',
  'Agregar producto': 'Add product',
  'Nuevo producto': 'New product',
  'Precio en soles': 'Price in soles',
  'Stock inicial': 'Initial stock',
  Unidad: 'Unit',
  Descripción: 'Description',
  'Publicar producto': 'Publish product',
  Cancelar: 'Cancel',
  Producto: 'Product',
  Precio: 'Price',
  Stock: 'Stock',
  Vendidos: 'Sold',
  Visible: 'Visible',
  Sí: 'Yes',
  No: 'No',
  'Los cambios se reflejan de inmediato en la tienda pública y en la búsqueda del barrio.':
    'Changes show up immediately in the public store and in neighborhood search.',
  'Stock bajo': 'Low stock',
  Disponible: 'Available',
  'Ajuste rápido': 'Quick adjust',
  'Ingreso de mercadería': 'Goods intake',
  'Suma unidades y deja el motivo en el historial de movimientos.':
    'Add units and keep the reason in the movement history.',
  Cantidad: 'Quantity',
  Motivo: 'Reason',
  'Registrar ingreso': 'Record intake',
  Movimientos: 'Movements',
  'Últimos cambios': 'Latest changes',
  'Escribe una cantidad mayor que cero.': 'Enter a quantity greater than zero.',
  'Identidad de la tienda': 'Store identity',
  'Descripción pública': 'Public description',
  'Guardar identidad': 'Save identity',
  Horarios: 'Opening hours',
  'El comprador ve si estás abierto antes de pedir.':
    'Buyers see whether you are open before ordering.',
  'Pagos que aceptas': 'Payments you accept',
  'El comprador solo verá los medios activos al pagar.':
    'Buyers only see active methods at checkout.',
  'Número Yape': 'Yape number',
  'Número Plin': 'Plin number',
  Operación: 'Operations',
  'Recibir pedidos': 'Take orders',
  'Si lo apagas, la vitrina queda en pausa.': 'If you turn it off, the storefront pauses.',
  'Avisos por WhatsApp': 'WhatsApp notifications',
  'Un mensaje cuando entra un pedido nuevo.': 'A message when a new order comes in.',
  'Aceptar pagos automáticamente': 'Accept payments automatically',
  'Pasa el pedido a preparación sin revisar la captura.':
    'Move the order to preparation without reviewing the screenshot.',
  'Plan {plan}': '{plan} plan',
  Activo: 'Active',
  Activa: 'Active',
  '{name} visible.': '{name} visible.',
  '{name} oculto.': '{name} hidden.',
  'S/ 0 al mes': 'S/ 0 per month',
  'S/ 39 al mes': 'S/ 39 per month',
  'S/ 79 al mes': 'S/ 79 per month',
  'sin comisión por venta.': 'no sales commission.',
  Facturación: 'Billing',
  Mensual: 'Monthly',
  'Próximo cobro': 'Next charge',
  '1 ene 2027': 'Jan 1, 2027',
  Método: 'Method',
  'Cambiar de plan': 'Change plan',
  'Ver todos los planes →': 'See all plans →',
  'La tablet del mostrador pide un PIN, busca el pedido por código y lo marca como entregado.':
    'The counter tablet asks for a PIN, finds the order by code and marks it delivered.',
  'PIN de demo: 1234': 'Demo PIN: 1234',
  'Completa nombre, precio y stock del producto.': 'Fill in the product name, price and stock.',
  'Producto publicado en la vitrina.': 'Product published in the storefront.',
  'Identidad de la tienda actualizada.': 'Store identity updated.',
  'El cambio de plan es una simulación de la demo.': 'Changing plans is simulated in the demo.',
  'El precio debe ser mayor que cero.': 'The price must be greater than zero.',
  'Precio de {name} actualizado.': 'Price of {name} updated.',
  '{name} publicado en la vitrina.': '{name} published in the storefront.',
  '{name} oculto en la vitrina.': '{name} hidden from the storefront.',
  'Stock actualizado y movimiento registrado.': 'Stock updated and movement recorded.',
  'Ajuste manual': 'Manual adjustment',
  'Reposición de plataforma': 'Platform restock',
  Apertura: 'Opening',
  Cierre: 'Closing',
  'Número de Yape de la tienda.': 'The store’s Yape number.',
  'Número de Plin de la tienda.': 'The store’s Plin number.',
  'Cuenta bancaria para depósitos.': 'Bank account for deposits.',
  'Pago en el mostrador al recoger.': 'Pay at the counter on pickup.',
  'Qué incluye y para qué sirve': 'What it includes and what it is for',
  'Pago aprobado. El pedido pasó a preparación.': 'Payment approved. The order moved to preparation.',
  'Pago rechazado y pedido cancelado.': 'Payment rejected and order cancelled.',
  'Pedido listo. El cliente ya puede ver su código.':
    'Order ready. The customer can now see their code.',
  'Pedido entregado con el código de retiro.': 'Order handed over with the pickup code.',

  // Panel de plataforma
  'El barrio, de un vistazo': 'The neighborhood at a glance',
  'Tiendas, planes, catálogo global, inventario, analítica y reclamaciones. Todo simulado.':
    'Stores, plans, global catalog, inventory, analytics and complaints. All simulated.',
  'Entorno demo': 'Demo environment',
  Kiosco: 'Kiosk',
  'Ventas demo': 'Demo sales',
  'Tiendas activas': 'Active stores',
  '{count} por aprobar': '{count} awaiting approval',
  MRR: 'MRR',
  'suma de planes activos': 'sum of active plans',
  'Reclamos abiertos': 'Open complaints',
  '{count} en total': '{count} in total',
  'Lo que espera una decisión': 'Waiting for a decision',
  'plan {plan}': '{plan} plan',
  'Aprobar tienda': 'Approve store',
  '{name} aprobada. Ya aparece en el mapa.': '{name} approved. It now appears on the map.',
  '{kind} de {name} · vence {date}': '{kind} from {name} · due {date}',
  Responder: 'Reply',
  '{count} en stock': '{count} in stock',
  'Ver inventario': 'View inventory',
  'No hay tiendas pendientes ni reclamos abiertos.': 'No pending stores or open complaints.',
  'Pedidos recientes del barrio': 'Recent neighborhood orders',
  'Ver tiendas →': 'See stores →',
  'Pedidos por tienda': 'Orders per store',
  Atención: 'Support',
  Cumplimiento: 'Compliance',
  'El libro de reclamaciones debe responderse en 15 días hábiles. En la demo el plazo se calcula automáticamente.':
    'The complaints book must be answered within 15 business days. In the demo the deadline is calculated automatically.',
  'Ver libro público': 'See public book',
  Dueño: 'Owner',
  Zona: 'Area',
  Acciones: 'Actions',
  Aprobar: 'Approve',
  Suspender: 'Suspend',
  Reactivar: 'Reactivate',
  Vitrina: 'Storefront',
  '{name} aprobada.': '{name} approved.',
  '{name} suspendida.': '{name} suspended.',
  '{name} reactivada.': '{name} reactivated.',
  'Ingreso mensual': 'Monthly revenue',
  'Editar plan': 'Edit plan',
  'La edición de planes no está habilitada en la demo.': 'Plan editing is not enabled in the demo.',
  'Facturación de la plataforma': 'Platform billing',
  Factura: 'Invoice',
  Monto: 'Amount',
  Pagada: 'Paid',
  'diciembre 2026': 'December 2026',
  'Ver catálogo público': 'See public catalog',
  'Stock crítico': 'Critical stock',
  Ajuste: 'Adjustment',
  '{name}: +10 unidades.': '{name}: +10 units.',
  'Sin stock crítico.': 'No critical stock.',
  'Movimientos globales': 'Global movements',
  'Ventas de los últimos 7 días': 'Sales over the last 7 days',
  'Serie de ejemplo para recorrer la interfaz, no son ventas reales.':
    'Sample series to explore the interface; these are not real sales.',
  Indicadores: 'Indicators',
  'Ticket promedio': 'Average ticket',
  'Pedidos por día': 'Orders per day',
  'Retiro a tiempo': 'On-time pickup',
  'Pagos observados': 'Flagged payments',
  'Métricas inventadas para la maqueta.': 'Metrics invented for the mock-up.',
  'Productos más vendidos': 'Best-selling products',
  'Salud del catálogo': 'Catalog health',
  'Ver el catálogo como cliente': 'See the catalog as a customer',
  Código: 'Code',
  Consumidor: 'Consumer',
  Vence: 'Due',
  Detalle: 'Detail',
  'Pedido del consumidor:': 'Consumer request:',
  Respuesta: 'Response',
  'Escribe la respuesta que verá el consumidor con su código.':
    'Write the response the consumer will see with their code.',
  'La respuesta necesita al menos 10 caracteres.': 'The response needs at least 10 characters.',
  'Reclamo respondido. El consumidor puede verlo con su código.':
    'Complaint answered. The consumer can see it with their code.',
  'Enviar respuesta': 'Send response',
  'Plazo legal: 15 días hábiles desde el registro.':
    'Legal deadline: 15 business days from registration.',

  // Kiosco
  'UMANTAI · Kiosco de retiro': 'UMANTAI · Pickup kiosk',
  'Terminal activa': 'Terminal active',
  Bloquear: 'Lock',
  'Terminal del mostrador': 'Counter terminal',
  'Ingresa el PIN del dispositivo': 'Enter the device PIN',
  'Esta tablet está vinculada a {store}. El PIN evita que un cliente entre al panel.':
    'This tablet is linked to {store}. The PIN keeps customers out of the dashboard.',
  'PIN ingresado: {count} de 4': 'PIN entered: {count} of 4',
  'PIN incorrecto. Prueba con 1234.': 'Wrong PIN. Try 1234.',
  'PIN de demostración: 1234': 'Demo PIN: 1234',
  Mostrador: 'Counter',
  'Pedidos del día': 'Today’s orders',
  'Listos ({count})': 'Ready ({count})',
  'En preparación ({count})': 'Being prepared ({count})',
  'No hay pedidos listos para entregar. Marca uno como listo desde el panel del comercio.':
    'No orders ready to hand over. Mark one ready from the merchant dashboard.',
  'No hay pedidos en preparación.': 'No orders being prepared.',
  Cargar: 'Load',
  'Entrega registrada a nombre de {name}. El pedido ya no aparece como listo.':
    'Handover recorded to {name}. The order no longer appears as ready.',
  'Siguiente pedido': 'Next order',
  'Código {code}': 'Code {code}',
  'Este pedido está en preparación. La tienda debe marcarlo como listo antes de entregarlo.':
    'This order is being prepared. The store must mark it ready before handing it over.',
  'Volver a buscar': 'Search again',
  Entrega: 'Handover',
  'Busca el código de retiro': 'Find the pickup code',
  'Pídele al cliente los 6 dígitos de su pedido.': 'Ask the customer for the 6 digits of their order.',
  'Buscar pedido': 'Find order',
  'Prueba con 482916 o 731045. Los códigos son de la demo.':
    'Try 482916 or 731045. The codes belong to the demo.',
  'Al entregar, el pedido pasa a «Entregado» y el código deja de estar activo. El cliente lo ve actualizado en su seguimiento.':
    'On handover the order becomes “Delivered” and the code stops working. The customer sees it updated in their tracking.',
  'El código de retiro tiene 6 dígitos.': 'The pickup code has 6 digits.',
  'No encontramos un pedido con ese código en esta tienda.':
    'We could not find an order with that code in this store.',
  'Pedido {code} entregado.': 'Order {code} delivered.',
  '{label}: {state}.': '{label}: {state}.',
  'UMANTAI · El Mapa del Barrio': 'UMANTAI · The Neighborhood Map',
  'Productos publicados': 'Published products',
  Plan: 'Plan',
  'Producto o servicio': 'Product or service',
  'Tela de lino rústico': 'Rustic linen fabric',
  'Pedido UM-7C12 · Tela dril': 'Order UM-7C12 · Drill fabric',
};

export function tr(text: string, lang: Lang): string {
  if (lang === 'es') return text;
  return EN[text] ?? text;
}

type LangContextValue = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  toggle: () => void;
  t: (text: string) => string;
  tf: (text: string, vars: Record<string, string | number>) => string;
};

const LangContext = createContext<LangContextValue | null>(null);

export function useLang(): LangContextValue {
  const value = useContext(LangContext);
  if (!value) throw new Error('useLang debe usarse dentro de <LangProvider>');
  return value;
}

function readSavedLang(): Lang {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === 'en' ? 'en' : 'es';
  } catch {
    return 'es';
  }
}

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>('es');

  useEffect(() => {
    // Se lee en el siguiente tick, como el estado de la demo: así el HTML del
    // servidor y el primer render coinciden y no se encadenan renders.
    const id = window.setTimeout(() => {
      const saved = readSavedLang();
      setActiveLang(saved);
      document.documentElement.lang = saved;
      if (saved === 'en') setLangState(saved);
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  const setLang = useCallback((next: Lang) => {
    setActiveLang(next);
    setLangState(next);
    document.documentElement.lang = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* almacenamiento bloqueado: el idioma sigue en memoria */
    }
  }, []);

  const value = useMemo<LangContextValue>(() => {
    const t = (text: string) => tr(text, lang);
    const tf = (text: string, vars: Record<string, string | number>) =>
      Object.entries(vars).reduce(
        (acc, [key, value]) => acc.replaceAll(`{${key}}`, String(value)),
        t(text),
      );
    return { lang, setLang, toggle: () => setLang(lang === 'es' ? 'en' : 'es'), t, tf };
  }, [lang, setLang]);

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

/* ---------------------------------- Datos --------------------------------- */

const STORE_EN: Record<string, { description: string; hours: string }> = {
  'telas-del-sur': {
    description:
      'Fabric by the meter, thread and buttons for neighborhood sewing. We cut at the counter and hold your order until closing.',
    hours: 'Mon–Sat · 9:00–19:00',
  },
  'hilos-y-estilo': {
    description:
      'Fine haberdashery: zippers, lace, ribbons and basic pima cotton garments. Serving seamstresses and small workshops.',
    hours: 'Mon–Sat · 10:00–20:00',
  },
  'bodega-san-martin': {
    description:
      'The corner grocery: staples, drinks and ground coffee. We bag your order so you only stop by to pick it up.',
    hours: 'Every day · 7:00–22:00',
  },
  'libreria-quevedo': {
    description:
      'School supplies, notebooks and drawing material. If we do not have it, we order it for the next day.',
    hours: 'Mon–Sat · 9:30–18:30',
  },
  'ferreteria-el-tornillo': {
    description:
      'Tools and home spare parts. We advise you on WhatsApp before you come to pick up.',
    hours: 'Mon–Sat · 8:00–18:00',
  },
  'panaderia-la-espiga': {
    description:
      'Fresh bread, empanadas and brewed coffee. Reserve in the morning and pick it up warm at noon.',
    hours: 'Every day · 6:00–21:00',
  },
  'botica-santa-rosa': {
    description: 'Personal care and first aid. Check availability before stopping by.',
    hours: 'Mon–Sat · 8:00–22:00',
  },
};

const PRODUCT_EN: Record<string, { name: string; description: string }> = {
  'tela-de-algodon': {
    name: 'Cotton fabric',
    description:
      '100% plain-weave cotton, ideal for shirts and linings. Sold by the meter in natural white, blue and terracotta.',
  },
  'tela-de-lino': {
    name: 'Linen fabric',
    description:
      'Medium-weight linen with a soft drape for trousers and table linen. Wash cold before cutting.',
  },
  'tela-dril': {
    name: 'Drill fabric',
    description: 'Sturdy cotton drill for uniforms and backpacks. 1.50 m wide.',
  },
  'hilo-poliester': {
    name: 'Polyester thread',
    description: '1,000 m cone, wash-resistant. Assorted colors, subject to stock.',
  },
  'botones-nacar': {
    name: 'Mother-of-pearl buttons',
    description: 'Pack of 12 buttons, 15 mm, with a mother-of-pearl finish.',
  },
  'polo-pima': {
    name: 'Pima cotton polo',
    description:
      'Peruvian pima cotton polo, regular fit. Available in white and black; ask for your size on WhatsApp.',
  },
  'hilo-de-algodon': {
    name: 'Cotton thread',
    description: 'Thread for hand sewing and embroidery, 100 m skein.',
  },
  'cinta-al-bies': {
    name: 'Bias tape',
    description: 'Cotton tape for edges and finishes. Colors to be confirmed.',
  },
  'agujas-de-maquina': {
    name: 'Machine needles',
    description: 'Set of 10 universal 80/12 needles for domestic machines.',
  },
  'arroz-extra': { name: 'Premium rice', description: 'Long-grain premium rice, sold loose. 1 kg bag.' },
  'aceite-girasol': {
    name: 'Sunflower oil',
    description: '1 L bottle of sunflower vegetable oil.',
  },
  'azucar-rubia': { name: 'Brown sugar', description: 'Brown sugar sold loose, 1 kg bag.' },
  'cafe-molido': { name: 'Ground coffee', description: 'Peruvian roasted and ground coffee, 250 g pack.' },
  'huevos-de-gallina': { name: 'Hen eggs', description: 'Dozen fresh free-range eggs.' },
  'cuaderno-a5': { name: 'A5 notebook', description: '100-sheet lined notebook, hard cover, A5 format.' },
  'lapiz-2b': { name: '2B pencil', description: '2B graphite pencil for writing and drawing.' },
  cartulina: { name: 'Cardstock', description: 'Colored cardstock, 70 × 100 cm sheet.' },
  'cinta-metrica': {
    name: 'Measuring tape',
    description: '5 m measuring tape with brake and magnetic hook.',
  },
  'focos-led': { name: 'LED bulbs', description: '9 W LED bulb, warm light, E27 base.' },
  'pan-integral': { name: 'Wholemeal bread', description: 'Sourdough wholemeal bread, baked every morning.' },
  'empanada-de-carne': { name: 'Beef empanada', description: 'Baked beef empanada, flaky pastry.' },
  'alcohol-96': { name: '96° alcohol', description: '96° ethyl alcohol, 500 ml bottle.' },
  'mascarillas-quirurgicas': {
    name: 'Surgical masks',
    description: 'Box of 50 three-layer masks.',
  },
};

export function localizeProduct(product: Product, lang: Lang): Product {
  if (lang === 'es') return product;
  const copy = PRODUCT_EN[product.slug];
  return copy ? { ...product, name: copy.name, description: copy.description } : product;
}

export function localizeStore(store: Store, lang: Lang): Store {
  if (lang === 'es') return store;
  const copy = STORE_EN[store.slug];
  return copy ? { ...store, description: copy.description, hours: copy.hours } : store;
}

export { localeFor };
