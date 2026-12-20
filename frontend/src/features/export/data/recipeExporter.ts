import type { ExportDocument, ExportRecipe, ExportStyle } from '../domain/exportModel.ts';

/**
 * Template Method (CU18): el orden es siempre el mismo (portada, índice, recetas) y cada
 * formato implementa cómo se dibuja cada parte.
 */
export abstract class RecipeExporter {
  async export(doc: ExportDocument, style: ExportStyle): Promise<Blob> {
    await this.begin(doc, style);
    if (doc.withCoverAndIndex) {
      this.cover(doc, style);
      this.index(doc, style);
    }
    doc.recipes.forEach((recipe, i) => this.recipe(recipe, style, i === 0 && !doc.withCoverAndIndex));
    return this.finish(doc, style);
  }

  protected abstract begin(doc: ExportDocument, style: ExportStyle): Promise<void>;
  protected abstract cover(doc: ExportDocument, style: ExportStyle): void;
  protected abstract index(doc: ExportDocument, style: ExportStyle): void;
  protected abstract recipe(recipe: ExportRecipe, style: ExportStyle, first: boolean): void;
  protected abstract finish(doc: ExportDocument, style: ExportStyle): Promise<Blob>;
}
