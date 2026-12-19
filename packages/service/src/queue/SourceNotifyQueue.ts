/**
 * @module queue/SourceNotifyQueue
 * In-memory notify queue for source documents, keyed by reference: pending notifications merge, in-flight ones mark the reference dirty for exactly one re-run. Runs each reference through the source operations; records an issue when a run rejects unexpectedly.
 */

import type { DocumentResult } from '@karmaniverous/jeeves-watcher-core';
import type pino from 'pino';

import {
  failedSourceResult,
  reportFailure,
  UNTAGGED_ISSUE_TYPE,
} from '../processor/issueRecording';
import type { SourceOperationsInterface } from '../processor/SourceOperations';
import { IdleSignals } from './idleSignals';
import type { PausableQueue } from './pausable';
import {
  type InFlight,
  type Job,
  type ProcessNowOptions,
  rejectAll,
  type SourceNotifyQueueOptions,
  sourceNotifyQueueOptionsSchema,
  SourceNotifyQueueStoppedError,
  type SourceQueueIssues,
  type Waiter,
} from './sourceNotifyTypes';

export {
  DEFAULT_SOURCE_NOTIFY_CONCURRENCY,
  type ProcessNowOptions,
  type SourceNotifyQueueOptions,
  sourceNotifyQueueOptionsSchema,
  SourceNotifyQueueStoppedError,
  type SourceQueueIssues,
} from './sourceNotifyTypes';

/** What the queue runs: one reference with its designated rule. */
export type SourceProcess = Pick<SourceOperationsInterface, 'process'>;

/** Options of the internal schedule step. */
interface ScheduleOptions {
  /** Re-embed unchanged content (merged as OR). */
  force: boolean;
  /** Caller waiting for the run's result (`processNow`). */
  waiter?: Waiter;
}

/** Operation recorded on the issue of an unexpected rejection. */
const UNEXPECTED_OPERATION = 'Source notify run failed unexpectedly';

/**
 * Coalescing queue for source-document notifications (Decision 12).
 *
 * - A notification for a **pending** reference is merged into it (the latest
 *   rule wins; the reference keeps its place in line).
 * - One for an **in-flight** reference marks it dirty: when the current run
 *   ends the reference is queued once more (at the back), however many
 *   notifications arrived meanwhile.
 * - Every run calls `process`, which retrieves current state, so a
 *   burst on one reference costs at most two retrievals and the final state
 *   wins. Runs never overlap for the same reference.
 *
 * References are compared exactly (case-sensitive), like source point IDs.
 * The queue holds work until {@link start}; {@link pause} (prune) stops new
 * runs without rejecting enqueues. Failures never escape: `process`
 * records issues itself, and an unexpected rejection becomes a `failed`
 * result and an `extraction_error` issue (with the designated rule).
 *
 * Reindex runs go through {@link processNow} as well, so a notification and
 * a reindex of one reference never run in parallel and the latest state wins.
 */
export class SourceNotifyQueue implements PausableQueue {
  private concurrency: number;
  private started = false;
  private paused = false;
  private stopped = false;

  private readonly pending = new Map<string, Job>();
  private readonly inFlight = new Map<string, InFlight>();

  private readonly signals = new IdleSignals();

  /**
   * @param processor - Processes one reference with its designated rule
   *   (source operations).
   * @param options - Queue options (validated).
   * @param logger - Logger for unexpected processing rejections.
   * @param issues - Issues store for unexpected processing rejections.
   */
  constructor(
    private readonly processor: SourceProcess,
    options: SourceNotifyQueueOptions = {},
    private readonly logger?: pino.Logger,
    private readonly issues?: SourceQueueIssues,
  ) {
    this.concurrency =
      sourceNotifyQueueOptionsSchema.parse(options).concurrency;
  }

  /**
   * Change how many runs are in flight at once (`embedding.concurrency`,
   * live on reload): a higher value starts more at once, a lower one lets
   * in-flight runs finish and starts no more until under it.
   *
   * @param concurrency - Runs in flight at once (at least 1).
   */
  setConcurrency(concurrency: number): void {
    this.concurrency = Math.max(1, Math.floor(concurrency));
    this.pump();
  }

  /**
   * Notify that a source document changed (fire and forget).
   *
   * @param ref - The exact `<name>://<id>` reference.
   * @param rule - The designated rule name.
   * @returns `false` when the queue is stopped and the notification was dropped.
   */
  enqueue(ref: string, rule: string): boolean {
    if (this.stopped) return false;
    this.schedule(ref, rule, { force: false });
    this.pump();
    return true;
  }

  /**
   * Process a reference and resolve with the result of a run that started
   * after this call, so the result reflects the source's state at or after
   * the call (the `?wait=true` path). Coalesces with other notifications:
   * if the reference is pending, this joins that run; if it is in flight,
   * this waits for the current run and then the one dirty re-run.
   *
   * @param ref - The exact `<name>://<id>` reference.
   * @param rule - The designated rule name.
   * @param options - `force` re-embeds unchanged content.
   * @returns The per-document result.
   * @throws {@link SourceNotifyQueueStoppedError} (as a rejection) when the
   *   queue is stopped before the run starts.
   */
  processNow(
    ref: string,
    rule: string,
    options: ProcessNowOptions = {},
  ): Promise<DocumentResult> {
    if (this.stopped) {
      return Promise.reject(new SourceNotifyQueueStoppedError());
    }
    const force = options.force ?? false;
    const result = new Promise<DocumentResult>((resolve, reject) => {
      this.schedule(ref, rule, { force, waiter: { resolve, reject } });
    });
    this.pump();
    return result;
  }

  /** Start processing (work enqueued earlier is held until now). */
  start(): void {
    this.started = true;
    this.pump();
  }

  /** {@inheritDoc PausableQueue.pause} */
  pause(): void {
    this.paused = true;
  }

  /** {@inheritDoc PausableQueue.resume} */
  resume(): void {
    this.paused = false;
    this.pump();
  }

  /** {@inheritDoc PausableQueue.waitForIdleWorkers} */
  waitForIdleWorkers(): Promise<void> {
    return this.signals.waitForIdleWorkers(this.inFlight.size === 0);
  }

  /** Resolve once nothing is pending, owed (dirty) or in flight. */
  drain(): Promise<void> {
    return this.signals.drain(this.isIdle());
  }

  /**
   * Stop: drop pending and owed runs (their `processNow` callers reject with
   * {@link SourceNotifyQueueStoppedError}), refuse new work, and resolve once
   * in-flight runs finish.
   */
  async stop(): Promise<void> {
    this.stopped = true;
    const error = new SourceNotifyQueueStoppedError();
    for (const job of this.pending.values()) rejectAll(job, error);
    this.pending.clear();
    for (const run of this.inFlight.values()) {
      if (run.dirty) rejectAll(run.dirty, error);
      run.dirty = undefined;
    }
    this.settle();
    await this.waitForIdleWorkers();
  }

  private schedule(
    ref: string,
    rule: string,
    { force, waiter }: ScheduleOptions,
  ): void {
    const waiters = waiter ? [waiter] : [];
    const running = this.inFlight.get(ref);
    const job = running
      ? (running.dirty ??= { ref, rule, force, waiters: [] })
      : this.pending.get(ref);
    if (!job) {
      this.pending.set(ref, { ref, rule, force, waiters });
      return;
    }
    job.rule = rule;
    job.force ||= force;
    job.waiters.push(...waiters);
  }

  private pump(): void {
    if (this.started && !this.paused && !this.stopped) {
      while (this.inFlight.size < this.concurrency) {
        const next = this.pending.values().next();
        if (next.done) break;
        this.pending.delete(next.value.ref);
        this.run(next.value);
      }
    }
    this.settle();
  }

  private run(job: Job): void {
    const state: InFlight = {};
    this.inFlight.set(job.ref, state);
    void this.execute(job).then((result) => {
      this.inFlight.delete(job.ref);
      for (const waiter of job.waiters) waiter.resolve(result);
      if (state.dirty) this.pending.set(job.ref, state.dirty);
      this.pump();
    });
  }

  private async execute(job: Job): Promise<DocumentResult> {
    const { ref, rule, force } = job;
    try {
      return await this.processor.process(ref, rule, { force });
    } catch (error) {
      const failure = reportFailure(
        { logger: this.logger, issuesManager: this.issues },
        {
          key: ref,
          operation: UNEXPECTED_OPERATION,
          issueType: UNTAGGED_ISSUE_TYPE,
          rule,
        },
        error,
      );
      return failedSourceResult(ref, failure);
    }
  }

  private isIdle(): boolean {
    return this.inFlight.size === 0 && this.pending.size === 0;
  }

  private settle(): void {
    this.signals.settle({
      idleWorkers: this.inFlight.size === 0,
      drained: this.isIdle(),
    });
  }
}
