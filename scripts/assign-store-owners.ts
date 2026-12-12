/**
 * scripts/assign-store-owners.ts — pone dueño a una o varias tiendas.
 *
 * Uso:
 *   node --env-file=.env.local --import tsx scripts/assign-store-owners.ts \
 *     correo@dominio.com "Nombre Apellido" tienda-1 tienda-2 ...
 *
 * · Si la cuenta no existe, la crea con Better Auth y marca el correo como
 *   verificado. La contraseña se genera al azar y NO se imprime: la persona
 *   entra con «Olvidé mi contraseña» y define la suya.
 * · Inserta la relación en `store_members` con rol `owner` (idempotente).
 */

import { createSqlClient } from '../lib/db-driver.server';
import { getDatabaseUrl } from '../lib/db';
import { closeAuthPool, getAuthServer } from '../lib/auth.server';

async function main() {
  const args = process.argv.slice(2);
  const passwordArg = args.find((arg) => arg.startsWith('--password='));
  const rest = args.filter((arg) => !arg.startsWith('--'));
  const [emailArg, nameArg, ...slugs] = rest;
  const email = (emailArg ?? '').trim().toLowerCase();
  const name = (nameArg ?? '').trim();

  if (!email.includes('@') || !name || slugs.length === 0) {
    console.error(
      'Uso: node --import tsx scripts/assign-store-owners.ts correo@dominio.com "Nombre Apellido" tienda-1 [tienda-2 ...]',
    );
    process.exit(1);
  }

  const url = getDatabaseUrl();
  if (!url) {
    console.error('Falta la URL de PostgreSQL (DATABASE_URL / POSTGRES_URL_NON_POOLING).');
    process.exit(1);
  }

  const sql = createSqlClient(url);

  const existing = await sql`SELECT id FROM users WHERE lower(email) = ${email} LIMIT 1`;
  let userId = existing[0]?.id ? String(existing[0].id) : null;
  const created = !userId;

  if (!userId) {
    const password =
      passwordArg?.slice('--password='.length) ??
      `${crypto.randomUUID()}Aa1!`;
    const auth = getAuthServer();
    const result = await auth.api.signUpEmail({ body: { email, password, name } });
    userId = String((result as { user?: { id?: string } })?.user?.id ?? '');
    if (!userId) throw new Error('Better Auth no devolvió el usuario creado.');
  }

  await sql`
    UPDATE users
       SET "emailVerified" = TRUE,
           name = ${name},
           "updatedAt" = NOW()
     WHERE id = ${userId}
  `;

  const linked = await sql`
    INSERT INTO store_members (store_id, user_id, role)
    SELECT s.id, ${userId}, 'owner'
      FROM stores s
     WHERE s.slug = ANY(${slugs}::text[])
    ON CONFLICT (store_id, user_id) DO UPDATE
      SET role = 'owner',
          updated_at = NOW()
    RETURNING store_id
  `;

  const stores = await sql`
    SELECT s.slug, s.name, s.city
      FROM stores s
     WHERE s.slug = ANY(${slugs}::text[])
     ORDER BY s.city, s.name
  `;

  const missing = slugs.filter(
    (slug) => !(stores as Array<{ slug: string }>).some((store) => store.slug === slug),
  );

  console.info(
    JSON.stringify(
      {
        ok: true,
        email,
        accountCreated: created,
        password: passwordArg ? 'definida por parámetro' : 'generada; usa «Olvidé mi contraseña»',
        linked: linked.length,
        stores,
        missing,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((error) => {
    console.error('[assign-store-owners] falló', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => closeAuthPool());
