import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pool } from 'pg';
import { buildApi } from '../src/app.ts';

const event = { type: 'order.created', payload: { orderId: '123' }, destination: 'success' };
const id = 'ae604077-d874-4f5a-8779-55627299077f';

test('returns the stored ID and a URL to check delivery', async (t) => {
  const db = new Pool();
  const query = t.mock.method(db, 'query', async () => ({ rows: [{ id }] }));
  const api = buildApi(db);
  t.after(() => api.close());

  const response = await api.inject({ method: 'POST', url: '/events', payload: event });
  assert.equal(response.statusCode, 202);
  assert.deepEqual(response.json(), { id });
  assert.equal(response.headers.location, '/deliveries/' + id);
  assert.deepEqual(query.mock.calls[0].arguments[1], [event.type, event.payload, event.destination]);
});

test('rejects invalid inputs before writing to the database', async (t) => {
  const db = new Pool();
  const query = t.mock.method(db, 'query', async () => assert.fail());
  const api = buildApi(db);
  t.after(() => api.close());

  for (const patch of [
    { type: ' ' }, { payload: null }, { payload: [] },
    { destination: 'https://example.com' }, { url: 'https://example.com' },
  ]) {
    const response = await api.inject({ method: 'POST', url: '/events', payload: { ...event, ...patch } });
    assert.equal(response.statusCode, 400);
  }
  assert.equal((await api.inject('/deliveries/invalid')).statusCode, 400);
  assert.equal(query.mock.callCount(), 0);
});

test('an unsuccessful insert never returns an acknowledgement', async (t) => {
  const db = new Pool();
  t.mock.method(db, 'query', async () => { throw new Error('database offline'); });
  const api = buildApi(db);
  t.after(() => api.close());
  const response = await api.inject({ method: 'POST', url: '/events', payload: event });
  assert.equal(response.statusCode, 500);
});

test('an unknown delivery returns 404', async (t) => {
  const db = new Pool();
  t.mock.method(db, 'query', async () => ({ rows: [] }));
  const api = buildApi(db);
  t.after(() => api.close());
  assert.equal((await api.inject('/deliveries/' + id)).statusCode, 404);
});
