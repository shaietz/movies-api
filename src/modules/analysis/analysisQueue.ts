export type AnalysisWorker = (reviewId: string) => Promise<void>;
export type AnalysisErrorHandler = (reviewId: string, error: unknown) => void;

const logError: AnalysisErrorHandler = (reviewId, error) => {
  console.error(`Analysis of review ${reviewId} crashed`, error);
};

/**
 * In-process background queue for review analyses.
 *
 * One job at a time: a local model answers one request at a time anyway, so running several
 * at once would only make each one slower. The state of every analysis is also stored on the
 * review (pending / done / failed), so nothing is lost if the process stops; pending ones are
 * queued again on startup.
 */
export class AnalysisQueue {
  private readonly waiting: string[] = [];
  private running = false;
  private idle: Promise<void> = Promise.resolve();
  private markIdle: () => void = () => {};

  constructor(
    private readonly worker: AnalysisWorker,
    private readonly onError: AnalysisErrorHandler = logError,
  ) {}

  /** Jobs waiting or running. */
  get size(): number {
    return this.waiting.length + (this.running ? 1 : 0);
  }

  /** Adds a job and returns at once. An id that is already waiting is not added twice. */
  enqueue(reviewId: string): void {
    if (this.waiting.includes(reviewId)) return;
    this.waiting.push(reviewId);
    if (!this.running) this.start();
  }

  /** Resolves when every job, including ones added meanwhile, has finished. */
  drain(): Promise<void> {
    return this.idle;
  }

  private start(): void {
    this.running = true;
    this.idle = new Promise((resolve) => (this.markIdle = resolve));
    setImmediate(() => void this.loop());
  }

  private async loop(): Promise<void> {
    let reviewId: string | undefined;
    while ((reviewId = this.waiting.shift()) !== undefined) {
      try {
        await this.worker(reviewId);
      } catch (err) {
        this.onError(reviewId, err);
      }
    }
    this.running = false;
    this.markIdle();
  }
}
