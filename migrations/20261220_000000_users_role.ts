import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Rol del usuario del CMS (`payload.users`) para restringir escrituras por rol.
 * - Usuarios existentes quedan como 'admin' para no perder acceso.
 * - Usuarios nuevos reciben 'editor' por defecto (mínimo privilegio).
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    DO $$ BEGIN
      CREATE TYPE "payload"."enum_users_role" AS ENUM ('admin', 'editor');
    EXCEPTION WHEN duplicate_object THEN null;
    END $$;

    ALTER TABLE "payload"."users"
      ADD COLUMN IF NOT EXISTS "role" "payload"."enum_users_role";

    UPDATE "payload"."users" SET "role" = 'admin' WHERE "role" IS NULL;

    ALTER TABLE "payload"."users"
      ALTER COLUMN "role" SET DEFAULT 'editor',
      ALTER COLUMN "role" SET NOT NULL;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "payload"."users" DROP COLUMN IF EXISTS "role";
    DROP TYPE IF EXISTS "payload"."enum_users_role";
  `)
}
