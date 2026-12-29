import { Pool } from 'pg';

export function database() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  pool.on('error', (error) => console.error('Idle database client failed', error));
  return pool;
}
