import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import caveatBold from '@fontsource/caveat/files/caveat-latin-700-normal.woff?url';
import latoBold from '@fontsource/lato/files/lato-latin-700-normal.woff?url';
import latoRegular from '@fontsource/lato/files/lato-latin-400-normal.woff?url';
import loraRegular from '@fontsource/lora/files/lora-latin-400-normal.woff?url';
import loraBold from '@fontsource/lora/files/lora-latin-600-normal.woff?url';
import { t } from '../../../i18n/es-AR.ts';
import type { ExportDocument, ExportRecipe, ExportStyle } from '../domain/exportModel.ts';
import { RecipeExporter } from './recipeExporter.ts';

const abs = (url: string) => new URL(url, window.location.href).href;

/** PDF con pdfmake. Las fuentes están en el bundle (y en el precache): funciona sin internet. */
export class PdfExporter extends RecipeExporter {
  private content: Content[] = [];

  protected async begin(): Promise<void> {
    this.content = [];
  }

  protected cover(doc: ExportDocument, style: ExportStyle): void {
    this.content.push(
      { text: doc.title, font: style.titleFont, fontSize: 40, bold: true, color: style.accent, alignment: 'center', margin: [0, 220, 0, 12] },
      { text: doc.subtitle ?? '', alignment: 'center', color: style.secondary, fontSize: 14 },
      { text: t.export.cover(doc.recipes.length), alignment: 'center', color: style.secondary, margin: [0, 8, 0, 0], pageBreak: 'after' },
    );
  }

  protected index(doc: ExportDocument, style: ExportStyle): void {
    this.content.push(
      { text: t.export.contents, font: style.titleFont, fontSize: 24, bold: true, color: style.accent, margin: [0, 0, 0, 16] },
      { ol: doc.recipes.map((r) => ({ text: r.name, margin: [0, 2, 0, 2] })), pageBreak: 'after' } as Content,
    );
  }

  protected recipe(recipe: ExportRecipe, style: ExportStyle, first: boolean): void {
    const heading = (text: string): Content => ({ text, font: style.titleFont, fontSize: 15, bold: true, color: style.secondary, margin: [0, 14, 0, 6] });
    this.content.push(
      { text: recipe.name, font: style.titleFont, fontSize: 26, bold: true, color: style.accent, margin: [0, 0, 0, 4], ...(first ? {} : { pageBreak: 'before' as const }) },
      { text: recipe.meta, color: style.secondary, fontSize: 10 },
      ...(recipe.tags ? [{ text: recipe.tags, color: style.secondary, fontSize: 10, italics: false } as Content] : []),
      heading(t.recipes.ingredients),
      {
        table: { widths: [70, '*'], body: recipe.ingredients.map((i) => [{ text: i.quantity, bold: true }, i.name]) },
        layout: { hLineWidth: () => 0.5, vLineWidth: () => 0, hLineColor: () => '#E3D6BF', paddingTop: () => 3, paddingBottom: () => 3 },
      },
      heading(t.recipes.steps),
      { ol: recipe.steps.map((s) => ({ text: s, margin: [0, 0, 0, 6] })) } as Content,
    );
    if (recipe.tips.length) this.content.push(heading(t.recipes.tips), { ul: recipe.tips } as Content);
    if (recipe.story) this.content.push(heading(t.recipes.story), { text: recipe.story, italics: false });
    if (recipe.source) this.content.push({ text: `${t.recipes.source}: ${recipe.source}`, fontSize: 9, color: style.secondary, margin: [0, 12, 0, 0] });
  }

  protected async finish(doc: ExportDocument, style: ExportStyle): Promise<Blob> {
    const { default: pdfMake } = await import('pdfmake/build/pdfmake');
    pdfMake.fonts = {
      Lora: { normal: abs(loraRegular), bold: abs(loraBold), italics: abs(loraRegular), bolditalics: abs(loraBold) },
      Lato: { normal: abs(latoRegular), bold: abs(latoBold), italics: abs(latoRegular), bolditalics: abs(latoBold) },
      Caveat: { normal: abs(caveatBold), bold: abs(caveatBold), italics: abs(caveatBold), bolditalics: abs(caveatBold) },
    };
    // Solo se permiten las fuentes de la propia app.
    pdfMake.setUrlAccessPolicy((url: string) => new URL(url).origin === window.location.origin);
    const definition: TDocumentDefinitions = {
      info: { title: doc.title },
      pageSize: 'A4',
      pageMargins: [56, 56, 56, 56],
      defaultStyle: { font: style.bodyFont, fontSize: 11, color: style.text, lineHeight: 1.3 },
      ...(style.page ? { background: (_page: number, size: { width: number; height: number }) => ({ canvas: [{ type: 'rect', x: 0, y: 0, w: size.width, h: size.height, color: style.page! }] }) } : {}),
      content: this.content,
    } as TDocumentDefinitions;
    return pdfMake.createPdf(definition).getBlob();
  }
}
