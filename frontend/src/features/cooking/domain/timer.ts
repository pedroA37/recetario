// Timer del modo cocina (CU11). Se basa en marcas de tiempo, no en contadores, para
// sobrevivir a la app en segundo plano o cerrada: al volver se recalcula con la hora real.
// Patrón State (Running, Paused, MinReached, Done) y Observer (TimerListener).

export type TimerStateName = 'RUNNING' | 'PAUSED' | 'MIN_REACHED' | 'DONE';

export interface TimerSnapshot {
  readonly id: string;
  readonly label: string;
  readonly stepIndex: number;
  readonly minSeconds: number;
  readonly maxSeconds: number;
  readonly startedAt: number;
  readonly pausedAt: number | null;
  readonly pausedMs: number;
  readonly minNotified: boolean;
  readonly doneNotified: boolean;
}

export interface TimerListener {
  /** Rango alcanzó el mínimo: aviso suave ("Fijate cómo va"). */
  onMinReached?(timer: Timer): void;
  /** Llegó al máximo: alarma. */
  onDone?(timer: Timer): void;
}

interface TimerState {
  readonly name: TimerStateName;
  tick(timer: Timer, now: number): void;
  pause(timer: Timer, now: number): void;
  resume(timer: Timer, now: number): void;
}

const Running: TimerState = {
  name: 'RUNNING',
  tick(timer, now) {
    if (timer.elapsedSeconds(now) >= timer.maxSeconds) timer.transitionTo(Done);
    else if (timer.hasRange && timer.elapsedSeconds(now) >= timer.minSeconds) timer.transitionTo(MinReached);
  },
  pause(timer, now) {
    timer.markPaused(now);
    timer.transitionTo(Paused);
  },
  resume() {},
};

const MinReached: TimerState = {
  name: 'MIN_REACHED',
  tick(timer, now) {
    if (timer.elapsedSeconds(now) >= timer.maxSeconds) timer.transitionTo(Done);
  },
  pause(timer, now) {
    timer.markPaused(now);
    timer.transitionTo(Paused);
  },
  resume() {},
};

const Paused: TimerState = {
  name: 'PAUSED',
  tick() {},
  pause() {},
  resume(timer, now) {
    timer.markResumed(now);
    timer.transitionTo(Running);
    Running.tick(timer, now);
  },
};

const Done: TimerState = {
  name: 'DONE',
  tick() {},
  pause() {},
  resume() {},
};

export class Timer {
  readonly id: string;
  readonly label: string;
  readonly stepIndex: number;
  readonly minSeconds: number;
  readonly maxSeconds: number;
  private readonly startedAt: number;
  private pausedAt: number | null;
  private pausedMs: number;
  private minNotified: boolean;
  private doneNotified: boolean;
  private state: TimerState;
  private readonly listeners = new Set<TimerListener>();

  private constructor(snapshot: TimerSnapshot) {
    this.id = snapshot.id;
    this.label = snapshot.label;
    this.stepIndex = snapshot.stepIndex;
    this.minSeconds = snapshot.minSeconds;
    this.maxSeconds = snapshot.maxSeconds;
    this.startedAt = snapshot.startedAt;
    this.pausedAt = snapshot.pausedAt;
    this.pausedMs = snapshot.pausedMs;
    this.minNotified = snapshot.minNotified;
    this.doneNotified = snapshot.doneNotified;
    this.state = snapshot.pausedAt !== null ? Paused : snapshot.doneNotified ? Done : snapshot.minNotified ? MinReached : Running;
  }

  static start(input: { id: string; label: string; stepIndex: number; minSeconds: number; maxSeconds: number }, now: number): Timer {
    return new Timer({ ...input, startedAt: now, pausedAt: null, pausedMs: 0, minNotified: false, doneNotified: false });
  }

  static restore(snapshot: TimerSnapshot): Timer {
    return new Timer(snapshot);
  }

  get stateName(): TimerStateName {
    return this.state.name;
  }

  get hasRange(): boolean {
    return this.minSeconds < this.maxSeconds;
  }

  elapsedSeconds(now: number): number {
    return ((this.pausedAt ?? now) - this.startedAt - this.pausedMs) / 1000;
  }

  /** Segundos que faltan para el máximo (0 si ya terminó). */
  remainingSeconds(now: number): number {
    return Math.max(0, Math.ceil(this.maxSeconds - this.elapsedSeconds(now)));
  }

  subscribe(listener: TimerListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  tick(now: number): void {
    this.state.tick(this, now);
  }

  pause(now: number): void {
    this.state.pause(this, now);
  }

  resume(now: number): void {
    this.state.resume(this, now);
  }

  /** Uso interno de los estados. */
  transitionTo(next: TimerState): void {
    this.state = next;
    if (next === MinReached && !this.minNotified) {
      this.minNotified = true;
      this.listeners.forEach((l) => l.onMinReached?.(this));
    }
    if (next === Done && !this.doneNotified) {
      this.doneNotified = true;
      this.listeners.forEach((l) => l.onDone?.(this));
    }
  }

  markPaused(now: number): void {
    this.pausedAt = now;
  }

  markResumed(now: number): void {
    if (this.pausedAt !== null) this.pausedMs += now - this.pausedAt;
    this.pausedAt = null;
  }

  snapshot(): TimerSnapshot {
    return {
      id: this.id, label: this.label, stepIndex: this.stepIndex, minSeconds: this.minSeconds, maxSeconds: this.maxSeconds,
      startedAt: this.startedAt, pausedAt: this.pausedAt, pausedMs: this.pausedMs, minNotified: this.minNotified, doneNotified: this.doneNotified,
    };
  }
}

/** "04:59", "1:02:03". */
export function formatClock(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
