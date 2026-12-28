import { AnalysisQueue } from '../../../src/modules/analysis/analysisQueue';

/** A worker whose jobs finish only when the test says so. */
function controllableWorker() {
  const started: string[] = [];
  const finishers = new Map<string, () => void>();
  const worker = jest.fn(
    (id: string) =>
      new Promise<void>((resolve) => {
        started.push(id);
        finishers.set(id, resolve);
      }),
  );
  const finish = async (id: string) => {
    finishers.get(id)!();
    await new Promise((r) => setImmediate(r));
  };
  return { worker, started, finish };
}

const tick = () => new Promise((r) => setImmediate(r));

describe('AnalysisQueue', () => {
  it('runs jobs in the background, without making enqueue wait', () => {
    const { worker } = controllableWorker();
    const queue = new AnalysisQueue(worker);
    expect(queue.enqueue('a')).toBeUndefined();
  });

  it('runs one job at a time, in order', async () => {
    const { worker, started, finish } = controllableWorker();
    const queue = new AnalysisQueue(worker);

    queue.enqueue('a');
    queue.enqueue('b');
    await tick();
    expect(started).toEqual(['a']);

    await finish('a');
    expect(started).toEqual(['a', 'b']);
    await finish('b');
    await queue.drain();
  });

  it('skips an id that is already waiting', async () => {
    const { worker, started, finish } = controllableWorker();
    const queue = new AnalysisQueue(worker);

    queue.enqueue('a');
    queue.enqueue('b');
    queue.enqueue('b');
    await tick();
    await finish('a');
    await finish('b');
    await queue.drain();

    expect(started).toEqual(['a', 'b']);
  });

  it('queues an id again if it is enqueued while it runs (the text may have changed)', async () => {
    const { worker, started, finish } = controllableWorker();
    const queue = new AnalysisQueue(worker);

    queue.enqueue('a');
    await tick();
    queue.enqueue('a');
    await finish('a');
    await finish('a');
    await queue.drain();

    expect(started).toEqual(['a', 'a']);
  });

  it('keeps going after a job fails, and reports the failure', async () => {
    const onError = jest.fn();
    const worker = jest
      .fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(undefined);
    const queue = new AnalysisQueue(worker, onError);

    queue.enqueue('a');
    queue.enqueue('b');
    await queue.drain();

    expect(worker).toHaveBeenCalledTimes(2);
    expect(onError).toHaveBeenCalledWith('a', expect.objectContaining({ message: 'boom' }));
  });

  it('drain() resolves at once when there is nothing to do', async () => {
    await expect(new AnalysisQueue(jest.fn()).drain()).resolves.toBeUndefined();
  });

  it('drain() waits for jobs added while it waits', async () => {
    const order: string[] = [];
    const queue = new AnalysisQueue(async (id) => {
      order.push(id);
      if (id === 'a') queue.enqueue('c');
    });

    queue.enqueue('a');
    queue.enqueue('b');
    await queue.drain();

    expect(order).toEqual(['a', 'b', 'c']);
    expect(queue.size).toBe(0);
  });
});
