import { readdirSync, readFileSync } from 'node:fs';
import pg from 'pg';

/**
 * Usa o banco de TEST_DATABASE_URL, se houver. Senão, sobe um Postgres com
 * Testcontainers. O banco de teste é apagado e recriado.
 */
export default async function globalSetup() {
  let url = process.env.TEST_DATABASE_URL;
  if (!url) {
    const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
    const container = await new PostgreSqlContainer('postgres:16-alpine').start();
    globalThis.__POSTGRES__ = container;
    url = container.getConnectionUri();
  } else if (!new URL(url).pathname.endsWith('_test')) {
    throw new Error('TEST_DATABASE_URL precisa apontar para um banco terminado em _test');
  }

  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  const root = new URL('../prisma/migrations/', import.meta.url);
  const folders = readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  for (const folder of folders) {
    await client.query(readFileSync(new URL(`${folder}/migration.sql`, root), 'utf8'));
  }
  await client.end();
  process.env.DATABASE_URL = url;
}
