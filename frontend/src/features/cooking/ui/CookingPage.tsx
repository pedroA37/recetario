import type { Recipe } from '@recetario/domain';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import { newId } from '../../../shared/ids.ts';
import { Button, IconButton } from '../../../shared/ui/Button.tsx';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { CookLogForm, CookLogHistory } from '../../cooklog/index.ts';
import { formatQuantity, recipeRepository } from '../../recipes/index.ts';
import { cookingSessionStore } from '../data/cookingSessionStore.ts';
import { askNotificationPermission, unlockAudio } from '../data/soundAndVibration.ts';
import { keepScreenOn } from '../data/wakeLockAdapter.ts';
import type { CookingSession } from '../domain/cookingSession.ts';
import { formatClock } from '../domain/timer.ts';
import styles from './CookingPage.module.css';
import { TimerBar } from './TimerBar.tsx';
import { useCookingSession } from './useCookingSession.ts';

const copy = t.cooking;

/** Modo cocina (CU11): pantalla completa, sin navegación inferior. */
export function CookingPage() {
  const { id = '' } = useParams();
  const recipe = useLiveQuery(() => recipeRepository.get(id), [id], null);
  const { session, act, now } = useCookingSession(recipe ?? undefined);
  const navigate = useNavigate();
  const wakeLockSupported = 'wakeLock' in navigator;

  useEffect(() => {
    const handle = keepScreenOn();
    return () => handle.release();
  }, []);

  if (recipe === null) return null;
  if (!recipe) {
    return (
      <main className={styles.page}>
        <p>{t.recipes.notFound}</p>
        <Link to="/recetas">{copy.goToRecipes}</Link>
      </main>
    );
  }
  if (!session) return null;

  const exit = () => navigate(`/recetas/${recipe.id}`);

  const state = session.stateName;
  const headerLabel = state === 'ON_STEP' ? copy.stepOf(session.currentStep + 1, session.stepCount) : state === 'PREPARING' ? copy.prepareTitle : copy.finishedLabel;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerRow}>
          {state === 'PREPARING' ? (
            <IconButton icon="arrow_back" label={copy.backToRecipeLabel} onClick={exit} />
          ) : (
            <IconButton icon="close" label={copy.close} onClick={exit} />
          )}
          <div className={styles.headerText}>
            <p className={styles.recipeName}>{recipe.name}</p>
            {state === 'FINISHED' ? <p className={styles.stepOf}>{headerLabel}</p> : <h1 className={styles.stepOf}>{headerLabel}</h1>}
          </div>
        </div>
        {state !== 'FINISHED' && (
          <div className={styles.headerRow}>
            {state === 'ON_STEP' && (
              <div className={styles.progress} aria-hidden="true">
                <div style={{ width: `${((session.currentStep + 1) / session.stepCount) * 100}%` }} />
              </div>
            )}
            <span className={wakeLockSupported ? styles.wakeLock : `${styles.wakeLock} ${styles.wakeLockWarn}`}>
              <Icon name="smartphone" size="sm" />
              {wakeLockSupported ? copy.wakeLockOn : copy.wakeLockUnavailable}
            </span>
          </div>
        )}
      </header>

      <div className={styles.body}>
        {state === 'PREPARING' && <PrepareAll recipe={recipe} session={session} act={act} />}
        {state === 'ON_STEP' && <StepView recipe={recipe} session={session} act={act} now={now} />}
        {state === 'FINISHED' && (
          <>
            <CookLogForm recipeId={recipe.id} onSaved={() => void cookingSessionStore.clear().then(exit)} onSkip={() => void cookingSessionStore.clear().then(exit)} />
            <CookLogHistory recipeId={recipe.id} />
          </>
        )}
      </div>

      <footer className={styles.footer}>
        <TimerBar session={session} act={act} now={now} />
        {state !== 'FINISHED' && session.stepCount > 0 && (
          <div className={state === 'ON_STEP' ? styles.nav : styles.navSingle}>
            {state === 'ON_STEP' && (
              <Button variant="secondary" icon="arrow_back" onClick={() => act((s) => s.previous())}>
                {copy.previous}
              </Button>
            )}
            <Button
              onClick={() => act((s) => s.next())}
              iconEnd={state === 'ON_STEP' && session.currentStep === session.stepCount - 1 ? 'check' : 'arrow_forward'}
            >
              {state === 'PREPARING' ? copy.start : session.currentStep === session.stepCount - 1 ? copy.finish : copy.next}
            </Button>
          </div>
        )}
      </footer>
    </main>
  );
}

interface ViewProps {
  recipe: Recipe;
  session: CookingSession;
  act: (action: (s: CookingSession) => void) => void;
}

function IngredientCheck({ id, label, session, act, chip }: { id: string; label: string; chip?: boolean } & Pick<ViewProps, 'session' | 'act'>) {
  const checked = session.isChecked(id);
  return (
    <label className={[chip ? styles.chip : styles.check, checked ? styles.checked : ''].join(' ')}>
      <input type="checkbox" checked={checked} onChange={() => act((s) => s.toggleIngredient(id))} />
      <span>{label}</span>
    </label>
  );
}

function ingredientLabel(item: Recipe['ingredients'][number]): string {
  const quantity = formatQuantity(item.quantity);
  return item.quantity.unit === 'TO_TASTE' ? `${item.name} (${quantity})` : `${quantity} ${item.name}`;
}

function PrepareAll({ recipe, session, act }: ViewProps) {
  return (
    <>
      <p className={styles.hint}>{copy.prepareHint}</p>
      <div className={styles.checks}>
        {recipe.ingredients.map((item) => (
          <IngredientCheck key={item.id} id={item.id} label={ingredientLabel(item)} session={session} act={act} />
        ))}
      </div>
      {recipe.steps.length === 0 && <p>{copy.noSteps}</p>}
    </>
  );
}

function StepView({ recipe, session, act, now }: ViewProps & { now: number }) {
  const index = session.currentStep;
  const step = recipe.steps[index];
  if (!step) return null;
  const ingredients = recipe.ingredients.filter((i) => step.ingredientIds.includes(i.id));
  const running = session.timerFor(index);
  const durationLabel =
    step.durationMinMinutes === null
      ? null
      : step.durationMaxMinutes !== null
        ? `${step.durationMinMinutes}–${step.durationMaxMinutes} min`
        : `${step.durationMinMinutes} min`;

  return (
    <>
      <p className={styles.stepText}>{step.text}</p>
      {ingredients.length > 0 && (
        <section>
          <h2 className={styles.label}>
            {copy.stepIngredients} <span>({copy.stepIngredientsHint})</span>
          </h2>
          <div className={styles.chips}>
            {ingredients.map((item) => (
              <IngredientCheck key={item.id} id={item.id} label={ingredientLabel(item)} session={session} act={act} chip />
            ))}
          </div>
        </section>
      )}
      {durationLabel &&
        (running ? (
          <p className={styles.runningNote}>
            <Icon name="hourglass_bottom" size="md" /> {copy.timerRunning}: {formatClock(running.remainingSeconds(now))}
          </p>
        ) : (
          <Button
            variant="tonal"
            icon="timer"
            block
            onClick={() => {
              unlockAudio();
              void askNotificationPermission();
              act((s) => s.startTimer(index, newId(), Date.now()));
            }}
          >
            {copy.startTimer(durationLabel)}
          </Button>
        ))}
    </>
  );
}
