/** UUID v4 generado en el cliente (los IDs nacen offline). */
export function newId(): string {
  return crypto.randomUUID();
}
