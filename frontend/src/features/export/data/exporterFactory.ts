import type { ExportFormat } from '../domain/exportModel.ts';
import { PdfExporter } from './pdfExporter.ts';
import type { RecipeExporter } from './recipeExporter.ts';
import { WordExporter } from './wordExporter.ts';

/** Factory Method (CU18): elige el exportador según el formato. */
export function createExporter(format: ExportFormat): RecipeExporter {
  return format === 'PDF' ? new PdfExporter() : new WordExporter();
}

export const EXTENSIONS: Readonly<Record<ExportFormat, string>> = { PDF: 'pdf', WORD: 'docx' };
