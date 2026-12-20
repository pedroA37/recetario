import type { Recipe } from '@recetario/domain';
import { useCallback, useEffect, useReducer, useState } from 'react';
import { cookingSessionStore } from '../data/cookingSessionStore.ts';
import { soundAndVibration } from '../data/soundAndVibration.ts';
import { CookingSession } from '../domain/cookingSession.ts';

/**
 * Crea o retoma la sesión de cocina de una receta, la hace avanzar cada segundo
 * y la guarda en Dexie en cada cambio.
 */
export function useCookingSession(recipe: Recipe | undefined) {
  const [session, setSession] = useState<CookingSession | null>(null);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  /** Hora del último tick: los componentes calculan lo que falta con esto, no con Date.now(). */
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!recipe) return;
    let cancelled = false;
    let unsubscribe = () => {};
    void cookingSessionStore.load().then((snapshot) => {
      if (cancelled) return;
      const next =
        snapshot && snapshot.recipeId === recipe.id ? CookingSession.restore(snapshot, recipe.steps) : CookingSession.start(recipe.id, recipe.steps);
      unsubscribe = next.subscribe(soundAndVibration);
      next.tick(Date.now());
      void cookingSessionStore.save(next.snapshot());
      setSession(next);
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [recipe]);

  useEffect(() => {
    if (!session) return;
    const tick = () => {
      const before = session.timers.map((t) => t.stateName).join();
      const current = Date.now();
      session.tick(current);
      if (session.timers.map((t) => t.stateName).join() !== before) void cookingSessionStore.save(session.snapshot());
      setNow(current);
    };
    const interval = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [session]);

  const act = useCallback(
    (action: (s: CookingSession) => void) => {
      if (!session) return;
      action(session);
      void cookingSessionStore.save(session.snapshot());
      setNow(Date.now());
      rerender();
    },
    [session],
  );

  return { session, act, now };
}
