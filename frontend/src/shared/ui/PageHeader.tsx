import type { ReactNode } from 'react';
import { t } from '../../i18n/es-AR.ts';
import { IconLink } from './Button.tsx';
import styles from './Page.module.css';

export function PageHeader({ title, backTo, actions }: { title: string; backTo?: string; actions?: ReactNode }) {
  return (
    <header className={styles.header}>
      {backTo && <IconLink to={backTo} icon="arrow_back" label={t.recipes.back} />}
      <h1>{title}</h1>
      {actions && <div className={styles.headerActions}>{actions}</div>}
    </header>
  );
}
