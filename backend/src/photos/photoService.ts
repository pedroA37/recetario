import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import type { Database } from '../shared/infrastructure/database.ts';
import { photos } from '../shared/infrastructure/schema.ts';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/** Tipo real por los bytes iniciales (no por la extensión ni el Content-Type). */
export function sniffImage(bytes: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  const at = (i: number) => bytes[i];
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return 'image/jpeg';
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => at(i) === b)) return 'image/png';
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length > 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export class InvalidImage extends Error {}

/**
 * Fotos (CU03): se valida el tipo real, se re-codifica a WebP (máx. 1600 px) y se guarda con
 * un UUID. Re-codificar descarta los metadatos (EXIF, ubicación GPS) y nunca se sirve el original.
 */
export function photoService(db: Database, newId: () => string) {
  return {
    async store(ownerId: string, bytes: Buffer): Promise<string> {
      if (bytes.length > MAX_PHOTO_BYTES || !sniffImage(bytes)) throw new InvalidImage();
      let data: Buffer;
      try {
        data = await sharp(bytes, { limitInputPixels: 40_000_000 })
          .rotate()
          .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 80 })
          .toBuffer();
      } catch {
        throw new InvalidImage();
      }
      const id = newId();
      await db.insert(photos).values({ id, ownerId, mimeType: 'image/webp', sizeBytes: data.length, data });
      return id;
    },

    async get(id: string): Promise<{ mimeType: string; data: Buffer } | null> {
      const [row] = await db.select({ mimeType: photos.mimeType, data: photos.data }).from(photos).where(eq(photos.id, id)).limit(1);
      return row ?? null;
    },
  };
}

export type PhotoService = ReturnType<typeof photoService>;
