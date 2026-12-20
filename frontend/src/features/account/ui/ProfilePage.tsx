import { ALLERGENS, type Allergen } from '@recetario/domain';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import { Button, ButtonLink } from '../../../shared/ui/Button.tsx';
import forms from '../../../shared/ui/forms.module.css';
import { Icon, type IconName } from '../../../shared/ui/Icon.tsx';
import page from '../../../shared/ui/Page.module.css';
import { downloadJson, exportBackup, importBackup } from '../../backup/index.ts';
import { applyFontScale, profileRepository, useProfile } from '../../profile/index.ts';
import { FONT_SCALES } from '../../profile/domain/profile.ts';
import { session } from '../data/session.ts';
import styles from './ProfilePage.module.css';
import { useSession } from './useSession.ts';

const copy = t.account;
const p = t.profile;

/** Perfil (Stitch 16; CU01, CU02, CU20). */
export function ProfilePage() {
  const user = useSession();
  const profile = useProfile();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pendingAllergens, setPendingAllergens] = useState<readonly Allergen[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  function toggleAllergen(allergen: Allergen) {
    const current = pendingAllergens ?? profile.avoidedAllergens;
    const next = current.includes(allergen) ? current.filter((a) => a !== allergen) : [...current, allergen];
    if (!profile.allergensConsent) {
      // Sin consentimiento no se guarda nada: se pide primero.
      setPendingAllergens(next);
      return;
    }
    void profileRepository.setAllergens(next);
  }

  async function acceptConsent() {
    await profileRepository.save({ allergensConsent: true, avoidedAllergens: pendingAllergens ?? [] });
    setPendingAllergens(null);
  }

  async function importFile(file: File) {
    try {
      const count = await importBackup(await file.text());
      setMessage(p.importDone(count));
    } catch {
      setMessage(p.importError);
    }
  }

  const checked = pendingAllergens ?? profile.avoidedAllergens;
  const initials = user?.displayName.split(/\s+/).map((w) => w.charAt(0)).join('').slice(0, 2).toUpperCase();

  return (
    <main className={page.page}>
      {user ? (
        <header className={styles.identity}>
          <span className={styles.avatar} aria-hidden="true">
            {initials}
          </span>
          <h1>{user.displayName}</h1>
          <p>{user.email}</p>
        </header>
      ) : (
        <section className={styles.anonymous}>
          <h1>{copy.anonymousTitle}</h1>
          <p>{copy.anonymousBody}</p>
          <div className={styles.authButtons}>
            <ButtonLink to="/registro" block>
              {copy.registerTitle}
            </ButtonLink>
            <ButtonLink to="/ingresar" variant="secondary" block>
              {copy.loginTitle}
            </ButtonLink>
          </div>
        </section>
      )}

      <section className={styles.card} aria-labelledby="allergens-title">
        <h2 id="allergens-title">{p.allergensTitle}</h2>
        <p className={page.muted}>{p.allergensHint}</p>
        {!profile.allergensConsent && pendingAllergens !== null && (
          <div className={styles.consent} role="alertdialog" aria-labelledby="consent-title" aria-describedby="consent-body">
            <h3 id="consent-title">{p.consentTitle}</h3>
            <p id="consent-body">{p.consentBody}</p>
            <div className={styles.consentActions}>
              <Button onClick={() => void acceptConsent()}>{p.consentAccept}</Button>
              <Button variant="secondary" onClick={() => setPendingAllergens(null)}>
                {p.consentCancel}
              </Button>
            </div>
          </div>
        )}
        <div className={styles.allergens}>
          {ALLERGENS.map((allergen) => (
            <label key={allergen} className={forms.checkbox}>
              <input type="checkbox" checked={checked.includes(allergen)} onChange={() => toggleAllergen(allergen)} />
              {t.allergens[allergen]}
            </label>
          ))}
        </div>
        {profile.allergensConsent && (
          <Button variant="danger" onClick={() => void profileRepository.withdrawConsent()}>
            {p.withdraw}
          </Button>
        )}
      </section>

      <section className={styles.card} aria-labelledby="units-title">
        <h2 id="units-title">{p.unitsTitle}</h2>
        <div className={styles.segmented} role="group" aria-labelledby="units-title">
          {(['METRIC', 'US'] as const).map((unit) => (
            <button key={unit} type="button" aria-pressed={profile.unitPreference === unit} onClick={() => void profileRepository.save({ unitPreference: unit })}>
              {unit === 'METRIC' ? p.unitsMetric : p.unitsUs}
            </button>
          ))}
        </div>
      </section>

      <section className={styles.card} aria-labelledby="font-title">
        <h2 id="font-title">{p.fontTitle}</h2>
        <div className={styles.segmented} role="group" aria-labelledby="font-title">
          {FONT_SCALES.map((scale) => (
            <button
              key={scale}
              type="button"
              aria-pressed={profile.fontScale === scale}
              onClick={() => {
                applyFontScale(scale);
                void profileRepository.save({ fontScale: scale });
              }}
            >
              {p.fontScales[scale]}
            </button>
          ))}
        </div>
      </section>

      <nav className={styles.links} aria-label={p.dataTitle}>
        <RowLink to="/compras/comercios" icon="storefront" label={p.stores} />
        <RowLink to="/coleccion" icon="menu_book" label={p.collection} />
        <button type="button" className={styles.row} onClick={() => void exportBackup().then((b) => downloadJson(b, `recetario-respaldo-${b.exportedAt.slice(0, 10)}.json`))}>
          <Icon name="cloud_download" size="lg" />
          <span>{p.exportBackup}</span>
          <Icon name="chevron_right" size="lg" />
        </button>
        <button type="button" className={styles.row} onClick={() => fileRef.current?.click()}>
          <Icon name="upload_file" size="lg" />
          <span>{p.importBackup}</span>
          <Icon name="chevron_right" size="lg" />
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void importFile(file);
            e.target.value = '';
          }}
        />
        <RowLink to="/" icon="install_mobile" label={p.install} />
        {user && (
          <button type="button" className={styles.row} onClick={() => void session.logout()}>
            <Icon name="logout" size="lg" />
            <span>{copy.logout}</span>
          </button>
        )}
      </nav>
      {message && <p role="status">{message}</p>}
    </main>
  );
}

function RowLink({ to, icon, label }: { to: string; icon: IconName; label: string }) {
  return (
    <Link to={to} className={styles.row}>
      <Icon name={icon} size="lg" />
      <span>{label}</span>
      <Icon name="chevron_right" size="lg" />
    </Link>
  );
}
