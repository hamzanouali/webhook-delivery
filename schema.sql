CREATE TABLE deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL,
  payload jsonb NOT NULL,
  destination text NOT NULL CHECK (destination IN ('success', 'failure', 'slow')),
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  completed_at timestamptz,
  http_status smallint CHECK (http_status BETWEEN 100 AND 599),
  error text CHECK (error IN ('timeout', 'network')),
  CHECK (
    (completed_at IS NULL AND http_status IS NULL AND error IS NULL)
    OR (completed_at IS NOT NULL AND num_nonnulls(http_status, error) = 1)
  )
);

-- The delivery row is also the outbox entry. No second write at intake.
CREATE INDEX deliveries_unpublished ON deliveries (created_at, id)
  WHERE published_at IS NULL;
