/** Non-overlapping bounded batches; errors back off until the next tick. */
export function startBackgroundLoop(batch: (signal: AbortSignal) => Promise<unknown>, intervalMs = 1000) {
  const controller = new AbortController();
  let stopped = false; let timer: ReturnType<typeof setTimeout> | undefined;
  let current: Promise<unknown> = Promise.resolve();
  const run = () => {
    current = Promise.resolve().then(() => batch(controller.signal)).catch(() => console.warn('Background batch deferred; durable intent retained'))
      .finally(() => { if (!stopped) timer = setTimeout(run, intervalMs); });
  };
  run();
  return { close: async () => { stopped = true; controller.abort(); clearTimeout(timer); await current; } };
}
