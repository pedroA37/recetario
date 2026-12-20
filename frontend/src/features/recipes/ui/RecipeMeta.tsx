import { t } from '../../../i18n/es-AR.ts';
import { Icon } from '../../../shared/ui/Icon.tsx';
import styles from './RecipeMeta.module.css';

/** Costo de 1 a 5 como íconos de billete (los apagados en gris). */
export function CostLevel({ level }: { level: number | null }) {
  if (!level) return null;
  return (
    <span className={styles.cost} role="img" aria-label={t.recipes.cost(level)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Icon key={n} name="paid" size="md" className={n <= level ? styles.on : styles.off} />
      ))}
    </span>
  );
}

/** Ilustración de línea para recetas sin foto (bol y cuchara, terracota y oliva). */
export function NoPhoto({ className }: { className?: string | undefined }) {
  return (
    <span className={`${styles.noPhoto} ${className ?? ''}`} aria-hidden="true">
      <svg width="44" height="44" viewBox="0 0 48 48" fill="none">
        <path d="M12 24H36C36 31.5 30.6 37 24 37C17.4 37 12 31.5 12 24Z" stroke="var(--color-primary)" strokeWidth="2" strokeLinejoin="round" />
        <path d="M18 37L17 40H31L30 37" stroke="var(--color-primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M27 24L34 11" stroke="var(--color-primary)" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M17 19C17 14 20 11 24 11C24 15 21 19 17 19Z" stroke="var(--color-accent)" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M17 19C14 17 13 13 15 10C18 11 19 15 17 19Z" stroke="var(--color-accent)" strokeWidth="1.8" strokeLinejoin="round" />
      </svg>
    </span>
  );
}
