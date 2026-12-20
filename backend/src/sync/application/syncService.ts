import type { Database } from '../../shared/infrastructure/database.ts';
import { syncOperations } from '../../shared/infrastructure/schema.ts';
import { and, eq } from 'drizzle-orm';
import type { CookbookService, MutationResult } from '../../cookbooks/application/cookbookService.ts';
import type { IngredientService } from '../../ingredients/application/ingredientService.ts';
import type { RecipeService } from '../../recipes/application/recipeService.ts';
import type { PersonalService } from '../../personal/application/personalService.ts';
import {
  cookbookPayload,
  cookLogPayload,
  ingredientPayload,
  profilePayload,
  recipePayload,
  sectionPayload,
  shoppingListPayload,
  shortcutPayload,
  storesPayload,
  type SyncCommand,
} from '../api/payloadSchemas.ts';

export interface SyncResult {
  readonly operationId: string;
  readonly entity: SyncCommand['entity'];
  readonly entityId: string;
  readonly status: 'APPLIED' | 'DUPLICATE' | 'NOT_FOUND' | 'INVALID';
  readonly conflict: boolean;
  readonly version?: number;
  /** Estado final de la entidad (null = borrada). */
  readonly data?: unknown;
  readonly message?: string;
}

interface Deps {
  db: Database;
  cookbooks: CookbookService;
  recipes: RecipeService;
  ingredients: IngredientService;
  personal: PersonalService;
  now: () => Date;
}

/**
 * POST /sync (ESPECIFICACION.md §8): aplica los comandos en orden. Cada operationId se aplica
 * una sola vez (idempotencia). Si la versión base no coincide, gana el último cambio y se
 * responde `conflict: true` para que el celular avise.
 */
export function syncService(deps: Deps) {
  async function apply(userId: string, command: SyncCommand): Promise<MutationResult<unknown>> {
    const now = deps.now();
    const invalid = (message: string): MutationResult<unknown> => ({ status: 'INVALID', message });
    switch (command.entity) {
      case 'COOKBOOK': {
        if (command.operation === 'DELETE') return deps.cookbooks.delete(userId, command.entityId, command.baseVersion);
        const payload = cookbookPayload.safeParse(command.payload);
        return payload.success ? deps.cookbooks.upsert(userId, command.entityId, command.baseVersion, payload.data, now) : invalid('INVALID_PAYLOAD');
      }
      case 'INGREDIENT': {
        if (command.operation === 'DELETE') return invalid('UNSUPPORTED');
        const payload = ingredientPayload.safeParse(command.payload);
        return payload.success ? deps.ingredients.upsert(userId, command.entityId, payload.data) : invalid('INVALID_PAYLOAD');
      }
      case 'RECIPE': {
        if (command.operation === 'DELETE') return deps.recipes.delete(userId, command.entityId, command.baseVersion);
        const payload = recipePayload.safeParse(command.payload);
        if (!payload.success || payload.data.id !== command.entityId) return invalid('INVALID_PAYLOAD');
        return deps.recipes.upsert(userId, payload.data, command.baseVersion, now);
      }
      case 'SECTION': {
        if (command.operation === 'DELETE') return deps.personal.deleteSection(userId, command.entityId);
        const payload = sectionPayload.safeParse(command.payload);
        return payload.success ? deps.personal.upsertSection(userId, command.entityId, payload.data) : invalid('INVALID_PAYLOAD');
      }
      case 'PROFILE': {
        if (command.operation === 'DELETE') return invalid('UNSUPPORTED');
        const payload = profilePayload.safeParse(command.payload);
        return payload.success ? deps.personal.saveProfile(userId, payload.data) : invalid('INVALID_PAYLOAD');
      }
      case 'COOK_LOG': {
        if (command.operation === 'DELETE') return deps.personal.deleteCookLog(userId, command.entityId);
        const payload = cookLogPayload.safeParse(command.payload);
        return payload.success ? deps.personal.upsertCookLog(userId, command.entityId, payload.data) : invalid('INVALID_PAYLOAD');
      }
      case 'SHOPPING_LIST': {
        if (command.operation === 'DELETE') return deps.personal.deleteShoppingList(userId, command.entityId);
        const payload = shoppingListPayload.safeParse(command.payload);
        return payload.success ? deps.personal.upsertShoppingList(userId, command.entityId, command.baseVersion, payload.data, now) : invalid('INVALID_PAYLOAD');
      }
      case 'STORES': {
        if (command.operation === 'DELETE') return invalid('UNSUPPORTED');
        const payload = storesPayload.safeParse(command.payload);
        return payload.success ? deps.personal.saveStores(userId, payload.data) : invalid('INVALID_PAYLOAD');
      }
      case 'SHORTCUT': {
        if (command.operation === 'DELETE') return deps.personal.deleteShortcut(userId, command.entityId);
        const payload = shortcutPayload.safeParse(command.payload);
        return payload.success ? deps.personal.upsertShortcut(userId, command.entityId, payload.data) : invalid('INVALID_PAYLOAD');
      }
    }
  }

  return {
    async process(userId: string, commands: readonly SyncCommand[]): Promise<SyncResult[]> {
      const results: SyncResult[] = [];
      for (const command of commands) {
        const base = { operationId: command.operationId, entity: command.entity, entityId: command.entityId };
        const [seen] = await deps.db
          .select({ id: syncOperations.operationId })
          .from(syncOperations)
          .where(and(eq(syncOperations.operationId, command.operationId), eq(syncOperations.userId, userId)))
          .limit(1);
        if (seen) {
          results.push({ ...base, status: 'DUPLICATE', conflict: false });
          continue;
        }
        const outcome = await apply(userId, command);
        if (outcome.status === 'APPLIED') {
          await deps.db.insert(syncOperations).values({ operationId: command.operationId, userId }).onConflictDoNothing();
          results.push({ ...base, status: 'APPLIED', conflict: outcome.conflict, version: outcome.version, data: outcome.data });
        } else {
          results.push({ ...base, status: outcome.status, conflict: false, ...(outcome.message ? { message: outcome.message } : {}) });
        }
      }
      return results;
    },
  };
}

export type SyncService = ReturnType<typeof syncService>;
