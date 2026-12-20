import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import forms from '../../../shared/ui/forms.module.css';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { cookbookRepository } from '../../cookbooks/index.ts';
import { session } from '../data/session.ts';
import { afterSignIn } from './afterSignIn.ts';
import { errorMessage } from './errorMessage.ts';
import { returnPath } from './returnPath.ts';
import styles from './AuthPages.module.css';

const copy = t.account;

function useSubmit(action: () => Promise<void>) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return { error, busy, submit };
}

function BowlLogo() {
  return (
    <span className={styles.logo} aria-hidden="true">
      <svg width="44" height="44" viewBox="0 0 48 48" fill="none" stroke="var(--color-primary)" strokeLinecap="round">
        <path d="M16 14C16 11 18 10 18 7" strokeWidth="2.5" />
        <path d="M24 13C24 10 26 9 26 6" strokeWidth="2.5" />
        <path d="M32 14C32 11 34 10 34 7" strokeWidth="2.5" />
        <path d="M8 22H40C40 31.3888 32.8366 39 24 39C15.1634 39 8 31.3888 8 22Z" strokeWidth="2.8" strokeLinejoin="round" />
        <path d="M17 42H31" strokeWidth="2.8" />
      </svg>
    </span>
  );
}

/** Pantalla de cuenta (Stitch 17): logo, selector Ingresar / Crear cuenta y formulario en tarjeta. */
function AuthLayout({ title, tabs, children }: { title: string; tabs?: boolean; children: ReactNode }) {
  const { search } = useLocation();
  return (
    <main className={styles.page}>
      <header className={styles.brand}>
        <BowlLogo />
        <p className={styles.appName}>{copy.appName}</p>
        <p className={styles.tagline}>{copy.tagline}</p>
      </header>
      {tabs && (
        <nav className={styles.tabs} aria-label={copy.accountNav}>
          <NavLink to={{ pathname: '/ingresar', search }} replace className={({ isActive }) => (isActive ? `${styles.tab} ${styles.tabActive}` : styles.tab)}>
            {copy.loginTitle}
          </NavLink>
          <NavLink to={{ pathname: '/registro', search }} replace className={({ isActive }) => (isActive ? `${styles.tab} ${styles.tabActive}` : styles.tab)}>
            {copy.registerTitle}
          </NavLink>
        </nav>
      )}
      <h1 className={tabs ? styles.visuallyHidden : styles.title}>{title}</h1>
      {children}
    </main>
  );
}

function LocalRecipesNotice() {
  return (
    <p className={styles.notice}>
      <Icon name="cloud_done" size="md" />
      {copy.localRecipesNotice}
    </p>
  );
}

function Field({ label, hint, ...input }: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={forms.field}>
      <span className={forms.label}>{label}</span>
      <input className={forms.input} {...input} />
      {hint && <span className={forms.hint}>{hint}</span>}
    </label>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { error, busy, submit } = useSubmit(async () => {
    await session.login(email, password);
    await afterSignIn(undefined);
    navigate(returnPath(params), { replace: true });
  });
  return (
    <AuthLayout title={copy.loginTitle} tabs>
      <form onSubmit={submit} noValidate className={styles.card}>
        <Field label={copy.email} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <Field label={copy.password} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && <p role="alert" className={forms.error}>{error}</p>}
        <Button type="submit" disabled={busy} block>
          {busy ? copy.sending : copy.login}
        </Button>
      </form>
      <p className={styles.links}>
        <Link to="/recuperar">{copy.forgot}</Link>
      </p>
      <LocalRecipesNotice />
    </AuthLayout>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { error, busy, submit } = useSubmit(async () => {
    const res = await session.register({ email, password, displayName, localCookbookId: await cookbookRepository.defaultId() });
    await afterSignIn(res.defaultCookbookId);
    navigate(returnPath(params), { replace: true });
  });
  return (
    <AuthLayout title={copy.registerTitle} tabs>
      <form onSubmit={submit} noValidate className={styles.card}>
        <Field label={copy.displayName} autoComplete="name" value={displayName} maxLength={120} onChange={(e) => setDisplayName(e.target.value)} required />
        <Field label={copy.email} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <Field label={copy.password} hint={copy.passwordHint} type="password" autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && <p role="alert" className={forms.error}>{error}</p>}
        <Button type="submit" disabled={busy} block>
          {busy ? copy.sending : copy.register}
        </Button>
      </form>
      <LocalRecipesNotice />
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const { error, busy, submit } = useSubmit(async () => {
    await session.requestPasswordReset(email);
    setSent(true);
  });
  return (
    <AuthLayout title={copy.forgotTitle}>
      {sent ? (
        <p role="status" className={styles.card}>
          {copy.linkSent}
        </p>
      ) : (
        <form onSubmit={submit} noValidate className={styles.card}>
          <Field label={copy.email} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          {error && <p role="alert" className={forms.error}>{error}</p>}
          <Button type="submit" disabled={busy} block>
            {busy ? copy.sending : copy.sendLink}
          </Button>
        </form>
      )}
      <p className={styles.links}>
        <Link to="/ingresar">{copy.loginTitle}</Link>
      </p>
    </AuthLayout>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const { error, busy, submit } = useSubmit(async () => {
    await session.resetPassword(params.get('token') ?? '', password);
    setDone(true);
  });
  return (
    <AuthLayout title={copy.resetTitle}>
      {done ? (
        <p role="status" className={styles.card}>
          {copy.resetDone}
        </p>
      ) : (
        <form onSubmit={submit} noValidate className={styles.card}>
          <Field label={copy.newPassword} hint={copy.passwordHint} type="password" autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
          {error && <p role="alert" className={forms.error}>{error}</p>}
          <Button type="submit" disabled={busy} block>
            {busy ? copy.sending : copy.saveNewPassword}
          </Button>
        </form>
      )}
      <p className={styles.links}>
        <Link to="/ingresar">{copy.loginTitle}</Link>
      </p>
    </AuthLayout>
  );
}
