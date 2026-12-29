import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';

const api = process.env.API_URL ?? 'http://127.0.0.1:3000';

async function check(destination: string, httpStatus: number | null, error: string | null) {
  const response = await fetch(api + '/events', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'order.created', payload: { orderId: 'demo-1' }, destination }),
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 202);
  const { id } = await response.json();
  const path = '/deliveries/' + id;
  assert.equal(response.headers.get('location'), path);
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    const result = await fetch(api + path, { signal: AbortSignal.timeout(5000) });
    assert.equal(result.status, 200);
    const delivery = await result.json();
    assert.equal(delivery.id, id);
    if (delivery.status !== 'pending') {
      assert.equal(delivery.status, httpStatus === 204 ? 'delivered' : 'failed');
      assert.equal(delivery.httpStatus, httpStatus);
      assert.equal(delivery.error, error);
      assert.ok(delivery.completedAt);
      console.log(destination, delivery.status, httpStatus ?? error, id);
      return;
    }
    await sleep(200);
  }
  assert.fail('Delivery still pending after 30 seconds: ' + id);
}

await check('success', 204, null);
await check('failure', 503, null);
await check('slow', null, 'timeout');
