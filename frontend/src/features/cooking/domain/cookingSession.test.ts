import { describe, expect, it, vi } from 'vitest';
import { CookingSession } from './cookingSession.ts';

const steps = [
  { id: 's1', text: 'Batir', durationMinMinutes: null, durationMaxMinutes: null },
  { id: 's2', text: 'Saltear', durationMinMinutes: 3, durationMaxMinutes: 5 },
  { id: 's3', text: 'Hornear', durationMinMinutes: 40, durationMaxMinutes: null },
];

describe('CookingSession (CU11)', () => {
  it('recorre Preparar todo → pasos → terminada, y vuelve', () => {
    const session = CookingSession.start('r1', steps);
    expect(session.stateName).toBe('PREPARING');
    session.next();
    expect([session.stateName, session.currentStep]).toEqual(['ON_STEP', 0]);
    session.next();
    session.next();
    expect(session.currentStep).toBe(2);
    session.next();
    expect(session.stateName).toBe('FINISHED');
    session.previous();
    expect([session.stateName, session.currentStep]).toEqual(['ON_STEP', 2]);
    session.goToStep(0);
    session.previous();
    expect(session.stateName).toBe('PREPARING');
  });

  it('tacha ingredientes', () => {
    const session = CookingSession.start('r1', steps);
    session.toggleIngredient('i1');
    expect(session.isChecked('i1')).toBe(true);
    session.toggleIngredient('i1');
    expect(session.isChecked('i1')).toBe(false);
  });

  it('varios timers a la vez; no duplica el timer de un mismo paso; ignora pasos sin duración', () => {
    const session = CookingSession.start('r1', steps);
    expect(session.startTimer(0, 'a', 0)).toBeNull();
    const t1 = session.startTimer(1, 'b', 0);
    const again = session.startTimer(1, 'c', 1000);
    session.startTimer(2, 'd', 0);
    expect(again).toBe(t1);
    expect(session.timers.map((t) => [t.id, t.minSeconds, t.maxSeconds])).toEqual([
      ['b', 180, 300],
      ['d', 2400, 2400],
    ]);
  });

  it('los timers siguen aunque cambie de paso y avisan a los suscriptores', () => {
    const session = CookingSession.start('r1', steps);
    const onDone = vi.fn();
    session.subscribe({ onDone });
    session.next();
    session.goToStep(1);
    session.startTimer(1, 't', 0);
    session.next();
    session.tick(5 * 60_000);
    expect(onDone).toHaveBeenCalledOnce();
    expect(session.currentStep).toBe(2);
  });

  it('snapshot y restore retoman paso, tachados y timers', () => {
    const session = CookingSession.start('r1', steps);
    session.next();
    session.goToStep(1);
    session.toggleIngredient('i2');
    session.startTimer(1, 't', 0);
    const json = JSON.parse(JSON.stringify(session.snapshot()));

    const restored = CookingSession.restore(json, steps);
    expect([restored.stateName, restored.currentStep, restored.isChecked('i2')]).toEqual(['ON_STEP', 1, true]);
    expect(restored.timers[0]?.remainingSeconds(60_000)).toBe(240);
  });
});
