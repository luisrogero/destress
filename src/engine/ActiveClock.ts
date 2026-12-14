/** Measures played time: paused time is never counted. */
export class ActiveClock {
  private accumulated = 0;
  private startedAt: number | null = null;

  constructor(private readonly now: () => number = () => performance.now()) {}

  get running() {
    return this.startedAt !== null;
  }

  start() {
    if (this.startedAt === null) this.startedAt = this.now();
  }

  pause() {
    if (this.startedAt === null) return;
    this.accumulated += this.now() - this.startedAt;
    this.startedAt = null;
  }

  reset() {
    this.accumulated = 0;
    this.startedAt = null;
  }

  get elapsedMs() {
    return this.accumulated + (this.startedAt === null ? 0 : this.now() - this.startedAt);
  }
}
