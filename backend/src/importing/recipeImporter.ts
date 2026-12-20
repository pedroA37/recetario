import type { RecipeDraft } from '@recetario/domain';

/**
 * Template Method (CU06, CU07): `import` siempre lee, extrae y arma borradores; cada importador
 * implementa los pasos. Ningún borrador se guarda: el usuario lo revisa antes.
 */
export abstract class RecipeImporter<Source, Raw, Extracted> {
  async import(source: Source): Promise<RecipeDraft[]> {
    const raw = await this.read(source);
    const extracted = await this.extract(raw);
    return this.toDrafts(extracted);
  }

  protected abstract read(source: Source): Promise<Raw>;
  protected abstract extract(raw: Raw): Promise<Extracted>;
  protected abstract toDrafts(extracted: Extracted): Promise<RecipeDraft[]>;
}

export class NoRecipeFound extends Error {}
export class InvalidFile extends Error {}
