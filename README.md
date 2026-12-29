# Webhook delivery

Submit a JSON event, get a delivery ID, and check how the receiver responded.
This local demo uses Node.js 24, TypeScript, Fastify, PostgreSQL and Kafka.
The included receiver can accept an event, reject it, or respond too late.

## Run the demo

With Docker and Compose v2 running, start the stack and run the smoke test.

```sh
docker compose up --build -d --wait
docker compose exec -T api npm run smoke
```

The smoke test sends three events and prints each delivery ID. Only the API
is published to the host, on `127.0.0.1:3000`. If the port is busy, prefix
the first command with `API_PORT=3100` and use that port in the examples.

| Destination | Receiver behavior | Recorded result |
| --- | --- | --- |
| `success` | Responds with 204 | `delivered` |
| `failure` | Responds with 503 | `failed` with HTTP status 503 |
| `slow` | Waits five seconds before responding | `failed` with `timeout` after two seconds |

### Send an event by hand

```sh
curl -i http://127.0.0.1:3000/events \
  -H 'Content-Type: application/json' \
  -d '{"type":"order.created","payload":{"orderId":"demo-1"},"destination":"success"}'
```

A `202 Accepted` response means the event is stored in PostgreSQL. Copy the
path from the `Location` header and fetch it to see the result.

```sh
curl "http://127.0.0.1:3000/deliveries/<replace-with-id>"
```

The delivery starts as `pending`. Check again for `delivered` or `failed`.
To see the queue in action, run `docker compose stop worker`, submit an event,
and check its status. Run `docker compose start worker` and check the same ID
again. Compare the ID with `docker compose logs receiver`.

Run `docker compose down` to stop the demo. Named volumes preserve data.
The database runs `schema.sql` on first initialization only.

## What happens after acceptance?

```text
POST /events ──► PostgreSQL ──► outbox publisher ──► Kafka (delivery IDs)
                     ▲                                      │
GET /deliveries/:id ─┘                                      ▼
                 PostgreSQL ◄──── result ──────────── delivery worker ──► receiver
```

1. The API inserts one row. A null `published_at` marks it for publication,
   so intake needs no separate write to Kafka.
2. The worker process polls for unpublished rows and sends their IDs in batches
   of up to 50. It marks them published only after Kafka acknowledges the batch.
3. A consumer in the same process reads the event from PostgreSQL and posts
   `{ id, type, payload }` with an `X-Delivery-Id` header. It records the HTTP
   status or transport error before returning from the Kafka handler.

**Duplicate deliveries are possible.** The consumer skips completed rows when
an ID is published twice. If the receiver processes a request and the worker
crashes before saving its result, the request may be sent again. A timeout
also leaves the receiver's outcome unknown. Consumers should deduplicate by
delivery ID.

## Scope

This first version assumes one worker, one Kafka partition and one local
receiver. Callers choose a named destination. They cannot supply a URL, and
the worker does not follow HTTP redirects. The API has no authentication or
tenant isolation. Use synthetic data and keep it local.

A failed HTTP attempt is terminal in this version. Planned work includes
signed requests, idempotent intake, retries with backoff, dead-letter replay
and tracing. Kafka retention and loss of broker data can strand published
events, so this demo provides no delivery guarantee beyond the local setup.

## Develop

Use Node.js 24 and npm. The unit tests run without Docker.

```sh
npm ci
npm run build
npm test
```

To run the processes outside Docker, use a fresh PostgreSQL database and
a local Kafka broker (tested with PostgreSQL 17 and Kafka 3.9.1). Set
`DATABASE_URL` and `KAFKA_BROKER` (default `127.0.0.1:9092`), initialize
the database with `psql "$DATABASE_URL" -f schema.sql`, then run
`npm run api`, `npm run receiver` and `npm run worker` in separate terminals.
Use `npm run smoke` to check the live system.
