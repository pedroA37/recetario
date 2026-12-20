import { useEffect } from 'react';
import { NavLink, Outlet } from 'react-router';
import { applyFontScale, useProfile } from '../features/profile/index.ts';
import { SyncIndicator, SyncNoticesBar } from '../features/sync/index.ts';
import { t } from '../i18n/es-AR.ts';
import { Icon, type IconName } from '../shared/ui/Icon.tsx';
import styles from './AppLayout.module.css';

const TABS: readonly { to: string; label: string; icon: IconName }[] = [
  { to: '/recetas', label: t.nav.recipes, icon: 'menu_book' },
  { to: '/cocinar', label: t.nav.cook, icon: 'skillet' },
  { to: '/compras', label: t.nav.shopping, icon: 'shopping_basket' },
  { to: '/perfil', label: t.nav.profile, icon: 'person' },
];

/** Estructura de la app: barra de sincronización arriba y navegación inferior con 4 secciones. */
export function AppLayout() {
  // El tamaño de letra puede cambiar desde otro dispositivo (sincronización).
  const { fontScale } = useProfile();
  useEffect(() => applyFontScale(fontScale), [fontScale]);
  return (
    <div className={styles.shell}>
      <SyncIndicator />
      <div className={styles.content}>
        <Outlet />
      </div>
      <SyncNoticesBar />
      <nav className={styles.bottomNav} aria-label={t.nav.label}>
        {TABS.map((tab) => (
          <NavLink key={tab.to} to={tab.to} className={({ isActive }) => (isActive ? `${styles.tab} ${styles.active}` : styles.tab)}>
            <Icon name={tab.icon} size="lg" />
            {tab.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
