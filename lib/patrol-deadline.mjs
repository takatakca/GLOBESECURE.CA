// One deadline includes body consumption. Even a transport which ignores
// abort must release the UI, and can never publish its late result. The
// caller separately checks its own signal before updating a mounted view.
export async function withPatrolDeadline(signal, work, clock = globalThis) {
  if (signal.aborted) return null;
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort, { once: true });
  const stopped = new Promise(resolve => {
    controller.signal.addEventListener("abort", () => resolve(null), { once: true });
  });
  const timer = clock.setTimeout(abort, 15000);
  try {
    const result = await Promise.race([stopped, work(controller.signal)]);
    return controller.signal.aborted ? null : result;
  } catch {
    return null;
  } finally {
    clock.clearTimeout(timer);
    signal.removeEventListener("abort", abort);
    controller.abort();
  }
}
