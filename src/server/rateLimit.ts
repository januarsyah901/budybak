interface RateEntry {
  timestamps: number[];
}

export class SlidingWindowLimiter {
  private readonly buckets = new Map<string, RateEntry>();
  private readonly maxEvents: number;
  private readonly windowMs: number;

  constructor(maxEvents: number, windowMs: number) {
    this.maxEvents = maxEvents;
    this.windowMs = windowMs;
  }

  public allow(key: string, now = Date.now()): boolean {
    const cutoff = now - this.windowMs;
    const entry = this.buckets.get(key);
    if (!entry) {
      this.buckets.set(key, { timestamps: [now] });
      return true;
    }

    const fresh = entry.timestamps.filter((t) => t > cutoff);
    if (fresh.length >= this.maxEvents) {
      entry.timestamps = fresh;
      return false;
    }

    fresh.push(now);
    entry.timestamps = fresh;
    return true;
  }

  public prune(now = Date.now()): void {
    const cutoff = now - this.windowMs;
    for (const [key, entry] of this.buckets.entries()) {
      const fresh = entry.timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) {
        this.buckets.delete(key);
      } else {
        entry.timestamps = fresh;
      }
    }
  }
}
