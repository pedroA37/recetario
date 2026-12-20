import { Link } from 'react-router';
import { t } from '../i18n/es-AR.ts';

// Pantalla provisoria: la reemplaza el recetario real en CU03.
export function HomePage() {
  return (
    <main style={{ padding: '1.5rem 1.25rem', maxWidth: '44rem', margin: '0 auto' }}>
      <h1>{t.home.title}</h1>
      <p>{t.home.empty}</p>
      <Link to="/">{t.home.installLink}</Link>
    </main>
  );
}
