// A real Postgres running inside Node, for local development and tests only.
// It runs the same migration as production and needs no account or network.
import { mkdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { DbError } from './db.js';

const MIGRATION = new URL('../supabase/migrations/20261224000000_hiring.sql', import.meta.url);

export async function createLocalDb(dataDir) {
  if (dataDir) await mkdir(dataDir, { recursive: true });
  const pg = await PGlite.create({ dataDir, extensions: { btree_gist } });
  const { rows } = await pg.query("select to_regnamespace('hiring') is not null as ready");
  const fresh = !rows[0].ready;
  if (fresh) {
    await pg.exec('create role anon; create role authenticated; create role service_role;');
    await pg.exec(await readFile(MIGRATION, 'utf8'));
  }
  const db = async (name, args = {}) => {
    try {
      const result = await pg.query(`select public.hiring_${name}($1::jsonb) as data`, [JSON.stringify(args)]);
      return result.rows[0].data;
    } catch (error) {
      throw new DbError(error.message);
    }
  };
  return { db, pg, fresh };
}
