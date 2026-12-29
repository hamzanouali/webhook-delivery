import assert from 'node:assert/strict';
import { test } from 'node:test';
import Fastify from 'fastify';
import { deliver, type Delivery } from '../src/deliver.ts';

const event: Delivery = {
  id: '397285de-9a60-4124-ac51-2d2f28cdae21',
  type: 'order.created',
  payload: { orderId: 'demo-1' },
  destination: 'success',
};

test('sends the stable delivery ID and payload without following redirects', async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  let body, header;
  app.post('/success', async (request, reply) => {
    body = request.body;
    header = request.headers['x-delivery-id'];
    return reply.redirect('/other', 307);
  });
  const receiver = new URL(await app.listen({ host: '127.0.0.1', port: 0 }));
  assert.deepEqual(await deliver(event, receiver), { httpStatus: 307, error: null });
  assert.deepEqual(body, { id: event.id, type: event.type, payload: event.payload });
  assert.equal(header, event.id);
});

test('records a network failure if the receiver is offline', async () => {
  const app = Fastify();
  const receiver = new URL(await app.listen({ host: '127.0.0.1', port: 0 }));
  await app.close();
  assert.deepEqual(await deliver(event, receiver), { httpStatus: null, error: 'network' });
});
