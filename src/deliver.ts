export type Delivery = {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  destination: 'success' | 'failure' | 'slow';
};

export async function deliver(event: Delivery, receiver: URL, timeoutMs = 2000) {
  const { id, type, payload, destination } = event;
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetch(new URL('/' + destination, receiver), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-delivery-id': id },
      body: JSON.stringify({ id, type, payload }),
      redirect: 'manual',
      signal,
    });
    // Acknowledge on response headers. We don't store the receiver's body.
    await response.body?.cancel().catch(() => {});
    return { httpStatus: response.status, error: null };
  } catch {
    return { httpStatus: null, error: signal.aborted ? 'timeout' : 'network' };
  }
}
