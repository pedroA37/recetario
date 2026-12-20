import { useState } from 'react';
import { t } from '../../../i18n/es-AR.ts';
import { Button, ButtonLink } from '../../../shared/ui/Button.tsx';
import styles from './InstallPage.module.css';
import { useInstall } from './useInstall.ts';

const copy = t.install;

/** Landing pública: presenta la app y la instala en el celular o la computadora. */
export function InstallPage() {
  const { method, promptInstall } = useInstall();
  const [installing, setInstalling] = useState(false);

  async function handleInstall() {
    setInstalling(true);
    try {
      await promptInstall();
    } finally {
      setInstalling(false);
    }
  }

  const instructions = method === 'installed' || method === 'prompt' ? null : copy.methods[method];

  return (
    <>
      <header className={styles.hero}>
        <img className={styles.logo} src={`${import.meta.env.BASE_URL}logo.svg`} alt="" width={64} height={64} />
        <p className={styles.eyebrow}>{copy.eyebrow}</p>
        <h1 className={styles.title}>
          {copy.title}
          <span>{copy.subtitle}</span>
        </h1>
        <p className={styles.lead}>{copy.lead}</p>

        <div className={styles.actions}>
          {method === 'installed' ? (
            <>
              <p role="status">{copy.installed}</p>
              <ButtonLink to="/recetas">{copy.openApp}</ButtonLink>
            </>
          ) : (
            <>
              {method === 'prompt' && (
                <Button onClick={handleInstall} disabled={installing}>
                  {installing ? copy.installing : copy.installButton}
                </Button>
              )}
              <ButtonLink to="/recetas" variant="ghost">
                {copy.useInBrowser}
              </ButtonLink>
            </>
          )}
        </div>

        {instructions && (
          <section className={styles.howTo} aria-labelledby="como-instalar">
            <h2 id="como-instalar">{instructions.title}</h2>
            <ol>
              {instructions.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </section>
        )}
      </header>

      <main className={styles.main}>
        <section aria-labelledby="que-hace">
          <h2 id="que-hace">{copy.featuresTitle}</h2>
          <ul className={styles.grid}>
            {copy.features.map((feature) => (
              <li key={feature.title}>
                <h3>{feature.title}</h3>
                <p>{feature.text}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className={styles.footer}>{copy.footer}</footer>
    </>
  );
}
