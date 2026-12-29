import { buildApi } from './app.ts';
import { database } from './db.ts';

const db = database();
const app = buildApi(db);
app.addHook('onClose', () => db.end());
const address = await app.listen({ host: process.env.HOST ?? '127.0.0.1', port: 3000 });
console.log('API listening at', address);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => app.close());
}
