import { RecipeDraftBuilder } from '@recetario/domain';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { t } from '../../../i18n/es-AR.ts';
import { Button } from '../../../shared/ui/Button.tsx';
import forms from '../../../shared/ui/forms.module.css';
import { PageHeader } from '../../../shared/ui/PageHeader.tsx';
import page from '../../../shared/ui/Page.module.css';
import { draftStore } from '../data/draftStore.ts';

const copy = t.paste;

export function PasteRecipePage() {
  const [text, setText] = useState('');
  const [error, setError] = useState(false);
  const navigate = useNavigate();

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!text.trim()) {
      setError(true);
      return;
    }
    draftStore.save(new RecipeDraftBuilder().text(text).build());
    navigate('/recetas/revisar');
  }

  return (
    <main className={page.page}>
      <PageHeader title={copy.title} backTo="/recetas" />
      <p className={page.muted}>{copy.hint}</p>
      <form onSubmit={handleSubmit} noValidate>
        <label className={forms.field}>
          <span className={forms.label}>{copy.label}</span>
          <textarea
            className={forms.textarea}
            rows={14}
            value={text}
            placeholder={copy.placeholder}
            onChange={(e) => {
              setText(e.target.value);
              setError(false);
            }}
          />
        </label>
        {error && (
          <p role="alert" className={forms.error}>
            {copy.empty}
          </p>
        )}
        <div className={page.stickyBar}>
          <Button type="submit">{copy.submit}</Button>
        </div>
      </form>
    </main>
  );
}
