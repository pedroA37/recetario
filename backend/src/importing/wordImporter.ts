import { RecipeDraftBuilder, type RecipeDraft } from '@recetario/domain';
import * as cheerio from 'cheerio';
import mammoth from 'mammoth';
import { InvalidFile, NoRecipeFound, RecipeImporter } from './recipeImporter.ts';

export const MAX_WORD_BYTES = 10 * 1024 * 1024;
const MAX_RECIPES = 100;

interface Section {
  title: string;
  lines: string[];
}

/** Un .docx es un ZIP: se verifican los bytes iniciales, no la extensión. */
export function looksLikeDocx(bytes: Uint8Array): boolean {
  return bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

/** Recorre el HTML de mammoth: cada título (h1–h6 o párrafo todo en negrita) empieza una receta. */
export function splitSections(html: string): Section[] {
  const $ = cheerio.load(html);
  const sections: Section[] = [];
  let current: Section | null = null;
  const loose: string[] = [];
  for (const el of $('body').children().toArray()) {
    const node = $(el);
    const text = node.text().replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const tag = el.tagName.toLowerCase();
    const strong = node.children('strong, b');
    const isTitle = /^h[1-6]$/.test(tag) || (tag === 'p' && strong.length > 0 && strong.text().replace(/\s+/g, ' ').trim() === text && text.length <= 120);
    if (isTitle) {
      current = { title: text, lines: [] };
      sections.push(current);
      continue;
    }
    const lines = tag === 'ul' || tag === 'ol' ? node.find('li').toArray().map((li) => $(li).text().replace(/\s+/g, ' ').trim()) : [text];
    (current ? current.lines : loose).push(...lines.filter(Boolean));
  }
  // Sin títulos: todo el documento es una sola receta.
  if (sections.length === 0 && loose.length) return [{ title: '', lines: loose }];
  return sections.filter((s) => s.lines.length > 0);
}

/** CU07: importar desde Word. */
export class WordImporter extends RecipeImporter<Buffer, string, Section[]> {
  protected async read(bytes: Buffer): Promise<string> {
    if (bytes.length > MAX_WORD_BYTES || !looksLikeDocx(bytes)) throw new InvalidFile();
    try {
      return (await mammoth.convertToHtml({ buffer: bytes })).value;
    } catch {
      throw new InvalidFile();
    }
  }

  protected async extract(html: string): Promise<Section[]> {
    const sections = splitSections(html).slice(0, MAX_RECIPES);
    if (!sections.length) throw new NoRecipeFound();
    return sections;
  }

  protected async toDrafts(sections: Section[]): Promise<RecipeDraft[]> {
    return sections
      .map((s) => new RecipeDraftBuilder().name(s.title).text(s.lines.join('\n')).build())
      .filter((d) => d.ingredients.length > 0 || d.steps.length > 0);
  }
}
