import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import styles from './Button.module.css';
import { Icon, type IconName } from './Icon.tsx';

type Variant = 'primary' | 'secondary' | 'tonal' | 'ghost' | 'danger';

interface Common {
  variant?: Variant;
  icon?: IconName;
  /** Ícono después del texto (p. ej. "Siguiente →"). */
  iconEnd?: IconName;
  block?: boolean;
}

function classes({ variant = 'primary', block }: { variant: Variant | undefined; block: boolean | undefined }) {
  return [styles.button, styles[variant], block ? styles.block : ''].join(' ').trim();
}

function content(icon: IconName | undefined, iconEnd: IconName | undefined, children: ReactNode) {
  return (
    <>
      {icon && <Icon name={icon} size="md" />}
      {children}
      {iconEnd && <Icon name={iconEnd} size="md" />}
    </>
  );
}

export function Button({ variant, icon, iconEnd, block, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & Common) {
  return (
    <button type="button" {...props} className={classes({ variant, block })}>
      {content(icon, iconEnd, children)}
    </button>
  );
}

export function ButtonLink({ variant, icon, iconEnd, block, children, ...props }: LinkProps & Common) {
  return (
    <Link {...props} className={classes({ variant, block })}>
      {content(icon, iconEnd, children)}
    </Link>
  );
}

/** Botón redondo con ícono; `label` es obligatorio porque es lo único que lee un lector de pantalla. */
export function IconButton({ icon, label, className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string }) {
  return (
    <button type="button" aria-label={label} {...props} className={`${styles.iconButton} ${className ?? ''}`.trim()}>
      <Icon name={icon} size="lg" />
    </button>
  );
}

export function IconLink({ icon, label, ...props }: LinkProps & { icon: IconName; label: string }) {
  return (
    <Link aria-label={label} {...props} className={styles.iconButton}>
      <Icon name={icon} size="lg" />
    </Link>
  );
}
