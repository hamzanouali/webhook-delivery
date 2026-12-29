import { setTimeout as sleep } from 'node:timers/promises';
import Fastify from 'fastify';

const app = Fastify();
app.addHook('onRequest', async (request) => {
  if (request.url === '/health') return;
  console.log('Received', request.headers['x-delivery-id'], request.url);
});
app.get('/health', async () => ({ status: 'ok' }));
app.post('/success', async (_, reply) => reply.code(204).send());
app.post('/failure', async (_, reply) => reply.code(503).send());
app.post('/slow', async (_, reply) => {
  await sleep(5000);
  return reply.code(204).send();
});

const address = await app.listen({ host: process.env.HOST ?? '127.0.0.1', port: 4000 });
console.log('Receiver listening at', address);
