/**
 * Waits for a set of jobs, but not longer than `ms`. Jobs that have finished by then contribute their result; the others are
 * reported with `pending(i)` and carry on running in the background. This keeps a request that posts to several platforms
 * under the proxy's timeout (nginx gives up at 60 seconds) instead of turning one slow platform into a 502 for all of them.
 *
 * The jobs must handle their own errors: a job that rejects is treated as still pending rather than thrown.
 */
export async function settleWithin<T>(jobs: Promise<T>[], ms: number, pending: (index: number) => T): Promise<T[]> {
  const out: (T | undefined)[] = new Array(jobs.length).fill(undefined);
  const done = new Array<boolean>(jobs.length).fill(false);
  const running = jobs.map((job, i) =>
    job.then(
      (value) => {
        out[i] = value;
        done[i] = true;
      },
      () => undefined,
    ),
  );
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms);
  });
  try {
    await Promise.race([Promise.all(running), deadline]);
  } finally {
    if (timer) clearTimeout(timer);
  }
  return jobs.map((_, i) => (done[i] ? (out[i] as T) : pending(i)));
}
