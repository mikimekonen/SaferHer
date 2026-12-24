import { randomUUID } from 'crypto';
import { Pool } from 'pg';
import Redis from 'ioredis';

describe('isolated infrastructure', () => {
  it('verifies PostgreSQL, PostGIS and transactional spatial operations', async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
    const client = await pool.connect();
    try {
      const version = await client.query('SELECT version(), PostGIS_Version() AS postgis');
      expect(version.rows[0].postgis).toBeTruthy();
      await client.query('BEGIN');
      await client.query('CREATE TEMP TABLE safeher_spatial_test (id int PRIMARY KEY, location geography(Point,4326)) ON COMMIT DROP');
      await client.query('CREATE INDEX ON safeher_spatial_test USING GIST (location)');
      await client.query('INSERT INTO safeher_spatial_test VALUES (1, ST_SetSRID(ST_MakePoint(0,0),4326)::geography)');
      const nearby = await client.query('SELECT id FROM safeher_spatial_test WHERE ST_DWithin(location, ST_SetSRID(ST_MakePoint(0,0),4326)::geography, 100)');
      expect(nearby.rows).toEqual([{ id: 1 }]);
      expect((await client.query('UPDATE safeher_spatial_test SET id=2 WHERE id=1 RETURNING id')).rows).toEqual([{ id: 2 }]);
      expect((await client.query('DELETE FROM safeher_spatial_test WHERE id=2 RETURNING id')).rows).toEqual([{ id: 2 }]);
    } finally {
      await client.query('ROLLBACK').catch(() => undefined);
      client.release();
      await pool.end();
    }
  });

  it('verifies Redis connectivity and key expiration using an isolated key', async () => {
    const redis = new Redis(process.env.REDIS_URL!, { lazyConnect: true, connectTimeout: 5000, maxRetriesPerRequest: 1 });
    const key = 'safeher:integration:' + randomUUID();
    try {
      await redis.connect();
      expect(await redis.ping()).toBe('PONG');
      await redis.set(key, 'synthetic', 'EX', 30);
      expect(await redis.get(key)).toBe('synthetic');
      expect(await redis.ttl(key)).toBeGreaterThan(0);
    } finally {
      if (redis.status === 'ready') await redis.del(key);
      redis.disconnect();
    }
  });
});
