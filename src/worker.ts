import { setTimeout as sleep } from 'node:timers/promises';
import { Kafka, Partitioners } from 'kafkajs';
import { database } from './db.ts';
import { deliver, type Delivery } from './deliver.ts';

const db = database();
const receiver = new URL(process.env.RECEIVER_URL ?? 'http://127.0.0.1:4000');
const topic = 'webhook-deliveries';
const kafka = new Kafka({
  clientId: 'webhook-delivery',
  brokers: [process.env.KAFKA_BROKER ?? '127.0.0.1:9092'],
});
const producer = kafka.producer({ createPartitioner: Partitioners.DefaultPartitioner });
const consumer = kafka.consumer({ groupId: 'delivery-workers' });

async function publishBatch() {
  const { rows } = await db.query<{ id: string }>(
    'SELECT id FROM deliveries WHERE published_at IS NULL ORDER BY created_at, id LIMIT 50',
  );
  if (!rows.length) return false;
  const ids = rows.map(({ id }) => id);
  await producer.send({
    topic,
    messages: ids.map((id) => ({ key: id, value: id })),
  });
  // A crash here can publish an ID twice. The consumer skips completed rows.
  await db.query('UPDATE deliveries SET published_at = now() WHERE id = ANY($1::uuid[])', [ids]);
  return true;
}

async function processDelivery(id: string) {
  const { rows } = await db.query<Delivery>(
    `SELECT id, event_type AS type, payload, destination FROM deliveries
     WHERE id = $1 AND completed_at IS NULL`,
    [id],
  );
  const event = rows[0];
  if (!event) return;
  const { httpStatus, error } = await deliver(event, receiver);
  await db.query(
    `UPDATE deliveries SET completed_at = now(), http_status = $2, error = $3
     WHERE id = $1 AND completed_at IS NULL`,
    [id, httpStatus, error],
  );
  console.log('Delivery', id, httpStatus ?? error);
}

let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => { stopping = true; });
}
consumer.on(consumer.events.CRASH, ({ payload }) => {
  if (!payload.restart) {
    process.exitCode = 1;
    stopping = true;
  }
});

const admin = kafka.admin();
try {
  await admin.connect();
  await admin.createTopics({
    topics: [{ topic, numPartitions: 1, replicationFactor: 1 }],
  });
} finally {
  await admin.disconnect();
}

try {
  await producer.connect();
  await consumer.connect();
  await consumer.subscribe({ topic, fromBeginning: true });
  await consumer.run({
    eachMessage: async ({ message }) => {
      if (message.value) await processDelivery(message.value.toString());
    },
  });

  while (!stopping) {
    try {
      if (!(await publishBatch())) await sleep(250);
    } catch (error) {
      console.error('Outbox publish failed, retrying', error);
      await sleep(2000);
    }
  }
} finally {
  await consumer.disconnect();
  await producer.disconnect();
  await db.end();
}
