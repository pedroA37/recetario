import { t } from '../../../i18n/es-AR.ts';
import type { ExportDocument, ExportRecipe, ExportStyle } from '../domain/exportModel.ts';
import { RecipeExporter } from './recipeExporter.ts';

type Docx = typeof import('docx');
type Paragraph = InstanceType<Docx['Paragraph']>;
type Table = InstanceType<Docx['Table']>;

const hex = (color: string) => color.replace('#', '');

/** Word (.docx) con la librería docx; se genera en el celular, sin servidor. */
export class WordExporter extends RecipeExporter {
  private docx!: Docx;
  private children: (Paragraph | Table)[] = [];

  protected async begin(): Promise<void> {
    this.docx = await import('docx');
    this.children = [];
  }

  private p(text: string, style: ExportStyle, opts: { size?: number; bold?: boolean; color?: string; font?: string; heading?: boolean; pageBreakBefore?: boolean; center?: boolean; numbered?: boolean; bullet?: boolean } = {}) {
    const { Paragraph, TextRun, AlignmentType, HeadingLevel } = this.docx;
    return new Paragraph({
      ...(opts.heading ? { heading: HeadingLevel.HEADING_1 } : {}),
      ...(opts.pageBreakBefore ? { pageBreakBefore: true } : {}),
      ...(opts.center ? { alignment: AlignmentType.CENTER } : {}),
      ...(opts.numbered ? { numbering: { reference: 'steps', level: 0 } } : {}),
      ...(opts.bullet ? { bullet: { level: 0 } } : {}),
      spacing: { after: 120 },
      children: [new TextRun({ text, bold: opts.bold ?? false, size: (opts.size ?? 11) * 2, color: hex(opts.color ?? style.text), font: opts.font ?? style.wordBodyFont })],
    });
  }

  protected cover(doc: ExportDocument, style: ExportStyle): void {
    this.children.push(
      this.p('', style, { size: 60 }),
      this.p(doc.title, style, { size: 40, bold: true, color: style.accent, font: style.wordTitleFont, center: true }),
      this.p(doc.subtitle ?? '', style, { color: style.secondary, center: true }),
      this.p(t.export.cover(doc.recipes.length), style, { color: style.secondary, center: true }),
    );
  }

  protected index(doc: ExportDocument, style: ExportStyle): void {
    this.children.push(this.p(t.export.contents, style, { size: 22, bold: true, color: style.accent, font: style.wordTitleFont, pageBreakBefore: true }));
    doc.recipes.forEach((r, i) => this.children.push(this.p(`${i + 1}. ${r.name}`, style)));
  }

  protected recipe(recipe: ExportRecipe, style: ExportStyle, first: boolean): void {
    const { Table, TableRow, TableCell, WidthType, BorderStyle } = this.docx;
    const heading = (text: string) => this.p(text, style, { size: 14, bold: true, color: style.secondary, font: style.wordTitleFont });
    this.children.push(
      this.p(recipe.name, style, { size: 24, bold: true, color: style.accent, font: style.wordTitleFont, heading: true, pageBreakBefore: !first }),
      this.p(recipe.meta, style, { size: 9, color: style.secondary }),
    );
    if (recipe.tags) this.children.push(this.p(recipe.tags, style, { size: 9, color: style.secondary }));
    this.children.push(heading(t.recipes.ingredients));
    const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
    this.children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: { top: none, bottom: none, left: none, right: none, insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: 'E3D6BF' }, insideVertical: none },
        rows: recipe.ingredients.map(
          (i) =>
            new TableRow({
              children: [
                new TableCell({ width: { size: 25, type: WidthType.PERCENTAGE }, children: [this.p(i.quantity, style, { bold: true })] }),
                new TableCell({ width: { size: 75, type: WidthType.PERCENTAGE }, children: [this.p(i.name, style)] }),
              ],
            }),
        ),
      }),
    );
    this.children.push(heading(t.recipes.steps));
    recipe.steps.forEach((s, i) => this.children.push(this.p(`${i + 1}. ${s}`, style)));
    if (recipe.tips.length) {
      this.children.push(heading(t.recipes.tips));
      recipe.tips.forEach((tip) => this.children.push(this.p(tip, style, { bullet: true })));
    }
    if (recipe.story) this.children.push(heading(t.recipes.story), this.p(recipe.story, style));
    if (recipe.source) this.children.push(this.p(`${t.recipes.source}: ${recipe.source}`, style, { size: 9, color: style.secondary }));
  }

  protected async finish(doc: ExportDocument, style: ExportStyle): Promise<Blob> {
    const { Document, Packer } = this.docx;
    const document = new Document({
      title: doc.title,
      creator: 'Recetario',
      ...(style.page ? { background: { color: hex(style.page) } } : {}),
      sections: [{ properties: {}, children: this.children }],
    });
    return Packer.toBlob(document);
  }
}
