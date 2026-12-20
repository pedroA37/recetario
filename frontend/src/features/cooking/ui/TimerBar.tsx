import { t } from '../../../i18n/es-AR.ts';
import { Icon } from '../../../shared/ui/Icon.tsx';
import type { CookingSession } from '../domain/cookingSession.ts';
import { formatClock, type Timer } from '../domain/timer.ts';
import styles from './CookingPage.module.css';

const copy = t.cooking;

const STATE_CLASS: Record<Timer['stateName'], string | undefined> = {
  RUNNING: undefined,
  PAUSED: styles.timerPaused,
  MIN_REACHED: styles.timerSoft,
  DONE: styles.timerDone,
};

/** Barra fija con todos los timers activos; tocar uno lleva a su paso (CU11). */
export function TimerBar({ session, act, now }: { session: CookingSession; act: (action: (s: CookingSession) => void) => void; now: number }) {
  if (session.timers.length === 0) return null;
  return (
    <ul className={styles.timers} aria-label={copy.timers} aria-live="polite">
      {session.timers.map((timer) => {
        const status =
          timer.stateName === 'DONE' ? copy.done : timer.stateName === 'MIN_REACHED' ? copy.checkSoft : timer.stateName === 'PAUSED' ? copy.paused : null;
        return (
          <li key={timer.id} className={`${styles.timer} ${STATE_CLASS[timer.stateName] ?? ''}`}>
            <button type="button" className={styles.timerMain} onClick={() => act((s) => s.goToStep(timer.stepIndex))} aria-label={copy.goToStep(timer.stepIndex + 1)}>
              <Icon name={timer.stateName === 'DONE' ? 'notifications_active' : timer.stateName === 'PAUSED' ? 'timer' : 'hourglass_bottom'} size="lg" />
              <span className={styles.timerText}>
                <span className={styles.timerLabel}>
                  {timer.label} · {copy.stepOf(timer.stepIndex + 1, session.stepCount)}
                </span>
                {status && <span className={styles.timerStatus}>{status}</span>}
              </span>
              <strong className={styles.clock}>{formatClock(timer.remainingSeconds(now))}</strong>
            </button>
            {timer.stateName === 'PAUSED' ? (
              <button type="button" className={styles.timerAction} onClick={() => act(() => timer.resume(Date.now()))}>
                {copy.resumeTimer}
              </button>
            ) : timer.stateName !== 'DONE' ? (
              <button type="button" className={styles.timerAction} onClick={() => act(() => timer.pause(Date.now()))}>
                {copy.pause}
              </button>
            ) : null}
            <button type="button" className={styles.timerAction} onClick={() => act((s) => s.dismissTimer(timer.id))}>
              {copy.dismiss}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
