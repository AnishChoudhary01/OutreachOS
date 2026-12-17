import { readFileSync } from 'node:fs';
import { prisma } from '../dist/apps/backend/src/db.js';

// Runs only in the operator setup image, using the migration/admin connection.
export async function setupDatabaseAccount() {
  const user=process.env.POSTGRES_APP_USER||'outreachos_runtime';
  const database=process.env.POSTGRES_DB||'outreachos';
  const password=readFileSync('/run/secrets/postgres_app_password','utf8').replace(/\r?\n$/,'');
  if(!/^[a-z][a-z0-9_]{0,62}$/.test(user)||!/^[a-z][a-z0-9_]{0,62}$/.test(database)||user===process.env.POSTGRES_USER||!/^[a-f0-9]{64}$/.test(password))throw new Error('Invalid separate runtime database account configuration');
  const rows=await prisma.$queryRaw`SELECT rolname FROM pg_roles WHERE rolname=${user}`;
  // Identifiers and the generated hexadecimal literal are strictly validated above.
  await prisma.$executeRawUnsafe(`${rows.length?'ALTER':'CREATE'} ROLE "${user}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '${password}'`);
  await prisma.$executeRawUnsafe(`GRANT CONNECT ON DATABASE "${database}" TO "${user}"`);
  await prisma.$executeRawUnsafe('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
  await prisma.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO "${user}"`);
  const tables=await prisma.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename<>'_prisma_migrations'`;
  for(const row of tables){const name=row.tablename.replaceAll('"','""');await prisma.$executeRawUnsafe(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."${name}" TO "${user}"`);}
  await prisma.$executeRawUnsafe(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "${user}"`);
  await prisma.$executeRawUnsafe(`REVOKE ALL ON TABLE public."_prisma_migrations" FROM "${user}"`);
}
