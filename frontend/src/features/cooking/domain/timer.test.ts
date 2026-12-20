import { describe, expect, it, vi } from 'vitest';
import { formatClock, Timer } from './timer.ts';

const MIN = 60_000;

function rangeTimer(now = 0) {
  return Timer.start({ id: 't', label: 'Saltear', stepIndex: 0, minSeconds: 180, maxSeconds: 300 }, now);
}

describe('Timer (CU11)', () => {
  it('con rango: aviso suave al mínimo y alarma al máximo, una sola vez cada uno', () => {
    const timer = rangeTimer();
    const onMinReached = vi.fn();
    const onDone = vi.fn();
    timer.subscribe({ onMinReached, onDone });

    timer.tick(2 * MIN);
    expect(timer.stateName).toBe('RUNNING');
    timer.tick(3 * MIN);
    expect(timer.stateName).toBe('MIN_REACHED');
    timer.tick(4 * MIN);
    expect(onMinReached).toHaveBeenCalledOnce();
    timer.tick(5 * MIN);
    timer.tick(6 * MIN);
    expect(timer.stateName).toBe('DONE');
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('sin rango no pasa por el aviso suave', () => {
    const timer = Timer.start({ id: 't', label: 'Hervir', stepIndex: 0, minSeconds: 600, maxSeconds: 600 }, 0);
    const onMinReached = vi.fn();
    timer.subscribe({ onMinReached });
    timer.tick(10 * MIN);
    expect(timer.stateName).toBe('DONE');
    expect(onMinReached).not.toHaveBeenCalled();
  });

  it('pausado no avanza y al reanudar descuenta la pausa', () => {
    const timer = rangeTimer();
    timer.pause(1 * MIN);
    timer.tick(10 * MIN);
    expect(timer.stateName).toBe('PAUSED');
    expect(timer.remainingSeconds(10 * MIN)).toBe(240);
    timer.resume(10 * MIN);
    expect(timer.remainingSeconds(11 * MIN)).toBe(180);
  });

  it('se recalcula con la hora real al restaurarse (app cerrada)', () => {
    const snapshot = rangeTimer(0).snapshot();
    const restored = Timer.restore(snapshot);
    const onDone = vi.fn();
    restored.subscribe({ onDone });
    restored.tick(20 * MIN);
    expect(restored.stateName).toBe('DONE');
    expect(onDone).toHaveBeenCalledOnce();
    expect(restored.remainingSeconds(20 * MIN)).toBe(0);
  });

  it('no vuelve a sonar al restaurar un timer que ya había avisado', () => {
    const timer = rangeTimer();
    timer.tick(6 * MIN);
    const restored = Timer.restore(timer.snapshot());
    const onDone = vi.fn();
    restored.subscribe({ onDone });
    restored.tick(7 * MIN);
    expect(onDone).not.toHaveBeenCalled();
  });

  it('formatea el reloj', () => {
    expect(formatClock(299)).toBe('04:59');
    expect(formatClock(3723)).toBe('1:02:03');
  });
});
