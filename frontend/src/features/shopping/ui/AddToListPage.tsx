import { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { shoppingRepository } from '../data/shoppingRepository.ts';
import { defaultListName } from '../domain/listName.ts';

/** "Agregar a la lista" desde la ficha: suma la receta a la lista actual (o crea una) y la abre. */
export function AddToListPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const recipeId = params.get('receta');
    void (async () => {
      let list = await shoppingRepository.latest();
      if (recipeId) {
        list = list ? await shoppingRepository.addRecipe(list.id, recipeId) : await shoppingRepository.generate(defaultListName(), [{ recipeId, factor: 1 }]);
      }
      navigate(list ? `/compras?lista=${list.id}` : '/compras', { replace: true });
    })();
  }, [params, navigate]);
  return null;
}
