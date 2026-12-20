import { Link } from 'react-router';
import { t } from '../i18n/es-AR.ts';

export function NotFoundPage() {
  return (
    <main style={{ padding: '1.5rem 1.25rem', maxWidth: '44rem', margin: '0 auto' }}>
      <h1>{t.notFound.title}</h1>
      <Link to="/">{t.notFound.back}</Link>
    </main>
  );
}
