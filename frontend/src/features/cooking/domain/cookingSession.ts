import type { Step } from '@recetario/domain';
import { Timer, type TimerListener, type TimerSnapshot } from './timer.ts';

// Sesión de cocina (CU11) con patrón State: Preparando → En un paso → Terminada.

export type CookingStateName = 'PREPARING' | 'ON_STEP' | 'FINISHED';

export interface SessionSnapshot {
  readonly recipeId: string;
  readonly state: CookingStateName;
  readonly currentStep: number;
  readonly checkedIngredients: readonly string[];
  readonly timers: readonly TimerSnapshot[];
}

type CookingStep = Pick<Step, 'id' | 'text' | 'durationMinMinutes' | 'durationMaxMinutes'>;

interface CookingState {
  readonly name: CookingStateName;
  next(session: CookingSession): void;
  previous(session: CookingSession): void;
}

const Preparing: CookingState = {
  name: 'PREPARING',
  next(session) {
    session.goTo(OnStep, 0);
  },
  previous() {},
};

const OnStep: CookingState = {
  name: 'ON_STEP',
  next(session) {
    if (session.currentStep < session.stepCount - 1) session.goTo(OnStep, session.currentStep + 1);
    else session.goTo(Finished, session.currentStep);
  },
  previous(session) {
    if (session.currentStep > 0) session.goTo(OnStep, session.currentStep - 1);
    else session.goTo(Preparing, 0);
  },
};

const Finished: CookingState = {
  name: 'FINISHED',
  next() {},
  previous(session) {
    session.goTo(OnStep, session.stepCount - 1);
  },
};

const STATES: Record<CookingStateName, CookingState> = { PREPARING: Preparing, ON_STEP: OnStep, FINISHED: Finished };

export class CookingSession {
  readonly recipeId: string;
  private readonly steps: readonly CookingStep[];
  private state: CookingState;
  private step: number;
  private readonly checked: Set<string>;
  private timerList: Timer[];
  private readonly listeners = new Set<TimerListener>();

  private constructor(recipeId: string, steps: readonly CookingStep[], snapshot: SessionSnapshot | null) {
    this.recipeId = recipeId;
    this.steps = steps;
    this.state = snapshot ? STATES[snapshot.state] : Preparing;
    this.step = snapshot ? Math.min(snapshot.currentStep, Math.max(steps.length - 1, 0)) : 0;
    this.checked = new Set(snapshot?.checkedIngredients ?? []);
    this.timerList = (snapshot?.timers ?? []).map((t) => this.attach(Timer.restore(t)));
  }

  static start(recipeId: string, steps: readonly CookingStep[]): CookingSession {
    return new CookingSession(recipeId, steps, null);
  }

  /** Retoma paso, tachados y timers (los timers se recalculan con la hora real en el próximo tick). */
  static restore(snapshot: SessionSnapshot, steps: readonly CookingStep[]): CookingSession {
    return new CookingSession(snapshot.recipeId, steps, snapshot);
  }

  get stateName(): CookingStateName {
    return this.state.name;
  }

  get currentStep(): number {
    return this.step;
  }

  get stepCount(): number {
    return this.steps.length;
  }

  get timers(): readonly Timer[] {
    return this.timerList;
  }

  isChecked(ingredientId: string): boolean {
    return this.checked.has(ingredientId);
  }

  toggleIngredient(ingredientId: string): void {
    if (this.checked.has(ingredientId)) this.checked.delete(ingredientId);
    else this.checked.add(ingredientId);
  }

  next(): void {
    this.state.next(this);
  }

  previous(): void {
    this.state.previous(this);
  }

  finish(): void {
    this.goTo(Finished, this.step);
  }

  /** Lleva directo a un paso (p. ej. al tocar un timer de la barra). */
  goToStep(index: number): void {
    if (index >= 0 && index < this.steps.length) this.goTo(OnStep, index);
  }

  /** Uso interno de los estados. */
  goTo(state: CookingState, step: number): void {
    this.state = state;
    this.step = step;
  }

  /** Inicia el timer de un paso con duración. Si ya hay uno activo para ese paso, no crea otro. */
  startTimer(stepIndex: number, id: string, now: number): Timer | null {
    const step = this.steps[stepIndex];
    if (!step || step.durationMinMinutes === null) return null;
    const existing = this.timerList.find((t) => t.stepIndex === stepIndex && t.stateName !== 'DONE');
    if (existing) return existing;
    const minSeconds = step.durationMinMinutes * 60;
    const maxSeconds = (step.durationMaxMinutes ?? step.durationMinMinutes) * 60;
    const timer = this.attach(Timer.start({ id, label: step.text, stepIndex, minSeconds, maxSeconds }, now));
    this.timerList = [...this.timerList, timer];
    return timer;
  }

  timerFor(stepIndex: number): Timer | undefined {
    return this.timerList.find((t) => t.stepIndex === stepIndex && t.stateName !== 'DONE');
  }

  dismissTimer(id: string): void {
    this.timerList = this.timerList.filter((t) => t.id !== id);
  }

  tick(now: number): void {
    this.timerList.forEach((t) => t.tick(now));
  }

  /** Observer: los avisos (barra, sonido, vibración, notificación) se suscriben acá. */
  subscribe(listener: TimerListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  snapshot(): SessionSnapshot {
    return {
      recipeId: this.recipeId,
      state: this.state.name,
      currentStep: this.step,
      checkedIngredients: [...this.checked],
      timers: this.timerList.map((t) => t.snapshot()),
    };
  }

  private attach(timer: Timer): Timer {
    timer.subscribe({
      onMinReached: (t) => this.listeners.forEach((l) => l.onMinReached?.(t)),
      onDone: (t) => this.listeners.forEach((l) => l.onDone?.(t)),
    });
    return timer;
  }
}
