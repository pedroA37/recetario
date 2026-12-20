import { useRef, useState } from 'react';
import { t } from '../../../i18n/es-AR.ts';
import { api } from '../../../shared/api/httpClient.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import forms from '../../../shared/ui/forms.module.css';
import { useSession } from '../../account/index.ts';
import styles from './RecipeEditor.module.css';

const copy = t.photo;

/** Foto de la receta (CU03): se sube al servidor, que la valida y le quita los metadatos. */
export function PhotoField({ value, onChange }: { value: string | null; onChange: (url: string | null) => void }) {
  const user = useSession();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function upload(file: File) {
    setBusy(true);
    setError(false);
    try {
      const form = new FormData();
      form.append('file', file);
      onChange((await api<{ url: string }>('/photos', { method: 'POST', body: form })).url);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const canUpload = !!user && navigator.onLine;
  return (
    <div className={forms.field}>
      <span className={forms.label}>{copy.label}</span>
      {value && <img src={value} alt="" className={styles.photoPreview} />}
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void upload(file);
          e.target.value = '';
        }}
      />
      <div className={styles.photoActions}>
        <Button variant="secondary" icon="add_a_photo" disabled={!canUpload || busy} onClick={() => fileRef.current?.click()}>
          {busy ? copy.uploading : value ? copy.change : copy.add}
        </Button>
        {value && (
          <Button variant="ghost" icon="delete" onClick={() => onChange(null)}>
            {copy.remove}
          </Button>
        )}
      </div>
      {!canUpload && <span className={forms.hint}>{copy.needsAccount}</span>}
      {error && (
        <p role="alert" className={forms.error}>
          {copy.error}
        </p>
      )}
    </div>
  );
}
