/**
 * scripts/seed-demo-orders.ts — pedidos de ejemplo para revisar el panel del
 * comercio con datos (una tienda y varias tiendas del mismo dueño).
 *
 * Idempotente: cada pedido lleva `idempotency_key = 'demo-owner-v1:<slug>:<n>'`
 * y no se duplica. También carga Yape/Plin de ejemplo en `stores.metadata`.
 *
 * Uso: node --env-file=.env.local --import tsx scripts/seed-demo-orders.ts
 */

import { getDatabaseUrl } from '../lib/db';
import { createSqlClient } from '../lib/db-driver.server';

const DEMO_EMAIL = 'demo@umantai.com';
const BUYERS = ['Ana Quispe', 'Luis Paredes', 'Rosa Medina'];
const DEMO_HOLDER = 'Tienda de ejemplo';

const YAPE = '999 111 222';
const PLIN = '999 333 444';

/** status, horas atrás, método de pago. */
const PLAN: Record<string, Array<{ status: string; hoursAgo: number; method: string }>> = {
  'bodega-la-esquina': [
    { status: 'pending_payment', hoursAgo: 1, method: 'yape' },
    { status: 'confirmed', hoursAgo: 5, method: 'plin' },
    { status: 'ready_for_pickup', hoursAgo: 9, method: 'yape' },
  ],
  'telas-del-sur': [
    { status: 'pending_payment', hoursAgo: 2, method: 'yape' },
    { status: 'confirmed', hoursAgo: 6, method: 'plin' },
    { status: 'ready_for_pickup', hoursAgo: 20, method: 'yape' },
  ],
  'hilos-y-estilo': [
    { status: 'pending_payment', hoursAgo: 3, method: 'plin' },
    { status: 'confirmed', hoursAgo: 8, method: 'yape' },
  ],
  'ferreteria-central': [{ status: 'pending_payment', hoursAgo: 4, method: 'yape' }],
};

async function main() {
  const url = getDatabaseUrl();
  if (!url) throw new Error('Falta la URL de PostgreSQL.');
  const sql = createSqlClient(url);

  const created: string[] = [];

  for (const [slug, plan] of Object.entries(PLAN)) {
    const storeRows = await sql`SELECT id, metadata FROM stores WHERE slug = ${slug} LIMIT 1`;
    const storeId = storeRows[0]?.id ? String(storeRows[0].id) : null;
    if (!storeId) {
      console.warn('sin tienda', slug);
      continue;
    }

    const metadata = (storeRows[0]?.metadata as Record<string, unknown> | null) ?? {};
    await sql`
      UPDATE stores
         SET metadata = ${JSON.stringify({
           ...metadata,
           payments: {
             yape: YAPE,
             plin: PLIN,
             bankAccount: null,
             holder: DEMO_HOLDER,
             cash: true,
           },
         })}::jsonb
       WHERE id = ${storeId}::uuid
    `;

    const products = await sql`
      SELECT slug, name, brand, price_cents
        FROM store_products
       WHERE store_id = ${storeId}::uuid
         AND visible = TRUE
         AND archived_at IS NULL
       ORDER BY slug
       LIMIT 2
    `;
    if (products.length === 0) {
      console.warn('sin productos', slug);
      continue;
    }

    for (const [index, step] of plan.entries()) {
      const key = `demo-owner-v1:${slug}:${index + 1}`;
      const buyer = BUYERS[index % BUYERS.length]!;
      const metadata = JSON.stringify({ buyer: { fullName: buyer, phone: '999 888 777' } });
      const existing = await sql`SELECT id FROM orders WHERE idempotency_key = ${key} LIMIT 1`;
      if (existing.length > 0) {
        // El nombre del comprador vive en metadata: se puede corregir sin tocar la orden.
        await sql`
          UPDATE orders SET metadata = ${metadata}::jsonb WHERE idempotency_key = ${key}
        `;
        continue;
      }

      // Las líneas solo se pueden escribir mientras el pedido está por pagar:
      // se crea así, se cargan los artículos y después se avanza el estado.

      const items = products.map((row, itemIndex) => {
        const unit = Number(row.price_cents) / 100;
        const quantity = itemIndex === 0 ? 1 : 1;
        return {
          slug: String(row.slug),
          name: String(row.name),
          brand: (row.brand as string | null) ?? null,
          quantity,
          unit,
          lineTotal: Number((quantity * unit).toFixed(2)),
        };
      });
      const total = Number(items.reduce((sum, item) => sum + item.lineTotal, 0).toFixed(2));
      const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

      const orderRows = await sql`
        INSERT INTO orders (
          store_id, idempotency_key, contact_email, channel, fulfillment_type,
          status, payment_status, payment_method, subtotal, total, item_count,
          currency, pickup_instructions, metadata, created_at, updated_at
        ) VALUES (
          ${storeId}::uuid, ${key}, ${DEMO_EMAIL}, 'web', 'pickup_counter',
          'pending_payment'::order_status,
          'pending'::payment_status,
          ${step.method}, ${total}, ${total}, ${itemCount},
          'PEN', 'Pago de ejemplo para el recorrido guiado', ${metadata}::jsonb,
          NOW() - (${step.hoursAgo} || ' hours')::interval,
          NOW() - (${step.hoursAgo} || ' hours')::interval
        )
        RETURNING id
      `;
      const orderId = orderRows[0]?.id;
      if (!orderId) continue;

      for (const [itemIndex, item] of items.entries()) {
        await sql`
          INSERT INTO order_items (
            order_id, line_number, product_slug, product_name, product_brand,
            variant_key, quantity, unit_price, line_total
          ) VALUES (
            ${orderId}::uuid, ${itemIndex + 1}, ${item.slug}, ${item.name}, ${item.brand},
            '', ${item.quantity}, ${item.unit}, ${item.lineTotal}
          )
        `;
      }

      if (step.status !== 'pending_payment') {
        await sql`
          UPDATE orders
             SET status = 'confirmed'::order_status, payment_status = 'paid'::payment_status, updated_at = NOW()
           WHERE id = ${orderId}::uuid
        `;
        if (step.status === 'ready_for_pickup') {
          // confirmed → preparing → ready_for_pickup: la base no permite saltos.
          await sql`
            UPDATE orders
               SET status = 'preparing'::order_status, updated_at = NOW()
             WHERE id = ${orderId}::uuid
          `;
          await sql`
            UPDATE orders
               SET status = 'ready_for_pickup'::order_status, updated_at = NOW()
             WHERE id = ${orderId}::uuid
          `;
        }
      }

      created.push(`${slug} ${step.status}`);
    }
  }

  const summary = await sql`
    SELECT s.slug, count(o.id)::int AS orders
      FROM stores s
      LEFT JOIN orders o ON o.store_id = s.id
     WHERE s.slug = ANY(${Object.keys(PLAN)}::text[])
     GROUP BY s.slug
     ORDER BY s.slug
  `;

  console.info(JSON.stringify({ ok: true, created, summary }, null, 2));
}

main().catch((error) => {
  console.error('[seed-demo-orders] falló', error);
  process.exitCode = 1;
});
