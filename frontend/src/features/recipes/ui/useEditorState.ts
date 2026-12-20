import { useCallback, useState } from 'react';
import { newId } from '../../../shared/ids.ts';
import { emptyIngredient, emptyStep, type EditorIngredient, type EditorState, type EditorStep, type EditorTip } from '../domain/editorModel.ts';

type ListKey = 'ingredients' | 'steps' | 'tips';
type ItemOf<K extends ListKey> = K extends 'ingredients' ? EditorIngredient : K extends 'steps' ? EditorStep : EditorTip;

/** Estado del editor con ayudas para editar listas (ingredientes, pasos, consejos). */
export function useEditorState(initial: () => EditorState) {
  const [state, setState] = useState(initial);

  const set = useCallback(<F extends keyof EditorState>(field: F, value: EditorState[F]) => {
    setState((s) => ({ ...s, [field]: value }));
  }, []);

  const updateItem = useCallback(<K extends ListKey>(list: K, key: string, patch: Partial<ItemOf<K>>) => {
    setState((s) => ({ ...s, [list]: (s[list] as readonly ItemOf<K>[]).map((item) => (item.key === key ? { ...item, ...patch } : item)) }));
  }, []);

  const removeItem = useCallback((list: ListKey, key: string) => {
    setState((s) => {
      const next = { ...s, [list]: (s[list] as readonly { key: string }[]).filter((item) => item.key !== key) };
      if (list === 'ingredients') {
        next.steps = next.steps.map((step) => ({ ...step, ingredientKeys: step.ingredientKeys.filter((k) => k !== key) }));
      }
      return next;
    });
  }, []);

  const addIngredient = useCallback(() => setState((s) => ({ ...s, ingredients: [...s.ingredients, emptyIngredient(newId())] })), []);
  const addStep = useCallback(() => setState((s) => ({ ...s, steps: [...s.steps, emptyStep(newId())] })), []);
  const addTip = useCallback(() => setState((s) => ({ ...s, tips: [...s.tips, { key: newId(), type: 'AUTHOR' as const, text: '' }] })), []);

  return { state, set, updateItem, removeItem, addIngredient, addStep, addTip };
}

export type EditorApi = ReturnType<typeof useEditorState>;
