/**
 * scripts/create-platform-admin.ts — crea la cuenta y le da acceso al panel.
 *
 * Uso:
 *   node --env-file=.env.local --import tsx scripts/create-platform-admin.ts \
 *     correo@dominio.com "Nombre Apellido" 'contraseña'
 *
 * · Si el usuario no existe, lo crea con Better Auth (mismo hash de contraseña
 *   que usa el login del sitio).
 * · Marca el correo como verificado: en Producción el login exige verificación y
 *   esta cuenta la crea el equipo, no el visitante.
 * · Inserta la fila en `platform_admins`.
 *
 * No imprime contraseñas.
 */

import { createSqlClient } from '../lib/db-driver.server';
import { getDatabaseUrl } from '../lib/db';
import { closeAuthPool, getAuthServer } from '../lib/auth.server';

async function main() {
  const [emailArg, nameArg, password] = process.argv.slice(2);
  const email = (emailArg ?? '').trim().toLowerCase();
  const name = (nameArg ?? '').trim();

  if (!email.includes('@') || !name || !password || password.length < 8) {
    console.error(
      'Uso: node --import tsx scripts/create-platform-admin.ts correo@dominio.com "Nombre Apellido" \'contraseña\'',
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

  if (!userId) {
    const auth = getAuthServer();
    const result = await auth.api.signUpEmail({
      body: { email, password, name },
    });
    userId = String((result as { user?: { id?: string } })?.user?.id ?? '');
    if (!userId) throw new Error('Better Auth no devolvió el usuario creado.');
    console.info(`Cuenta creada: ${email}`);
  } else {
    console.info(`La cuenta ya existía: ${email}`);
  }

  await sql`
    UPDATE users
       SET "emailVerified" = TRUE,
           name = ${name},
           "updatedAt" = NOW()
     WHERE id = ${userId}
  `;

  await sql`
    INSERT INTO platform_admins (user_id)
    VALUES (${userId})
    ON CONFLICT (user_id) DO NOTHING
  `;

  const check = await sql`
    SELECT u.email, u.name, u."emailVerified" AS verified
      FROM platform_admins pa
      JOIN users u ON u.id = pa.user_id
     WHERE u.id = ${userId}
  `;

  console.info(JSON.stringify({ ok: true, admin: check[0] }, null, 2));
}

main()
  .catch((error) => {
    console.error('[create-platform-admin] falló', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => closeAuthPool());
