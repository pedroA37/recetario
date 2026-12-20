import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import type { LookupAddress } from 'node:dns';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.ts';
import { loadConfig } from '../shared/config/config.ts';
import { openDatabase } from '../shared/infrastructure/database.ts';
import { registerUser } from '../shared/testing/testApp.ts';
import { extractRecipe, isoDurationToMinutes, toDraft } from './linkImporter.ts';
import { BlockedUrlError, isBlockedAddress, safeFetch } from './safeFetch.ts';
import { splitSections } from './wordImporter.ts';

const jsonLd = (data: unknown) => `<html><head><meta property="og:site_name" content="Cocina Fácil"><script type="application/ld+json">${JSON.stringify(data)}</script></head><body></body></html>`;
const recipe = {
  '@type': 'Recipe',
  name: 'Budín de limón',
  recipeYield: ['8 porciones'],
  prepTime: 'PT15M',
  cookTime: 'PT45M',
  image: { '@type': 'ImageObject', url: '/budin.jpg' },
  recipeIngredient: ['250 g de harina 0000', '3 huevos', 'Ralladura de 1 limón'],
  recipeInstructions: [{ '@type': 'HowToSection', itemListElement: [{ '@type': 'HowToStep', text: 'Batir los huevos con el azúcar.' }] }, { '@type': 'HowToStep', text: 'Hornear &amp; dejar enfriar.' }],
};

describe('Importar desde link (CU06): extracción', () => {
  it('JSON-LD simple', () => {
    const extracted = extractRecipe(jsonLd(recipe), 'https://www.cocina.test/budin')!;
    expect(extracted).toMatchObject({ name: 'Budín de limón', siteName: 'Cocina Fácil', imageUrl: '/budin.jpg', prepMinutes: 15, cookMinutes: 45 });
    expect(extracted.steps).toEqual(['Batir los huevos con el azúcar.', 'Hornear & dejar enfriar.']);
    const draft = toDraft(extracted, null);
    expect(draft).toMatchObject({ name: 'Budín de limón', servings: 8, sourceUrl: 'https://www.cocina.test/budin', sourceName: 'Cocina Fácil' });
    expect(draft.ingredients.map((i) => [i.amount, i.unit]).slice(0, 2)).toEqual([[250, 'G'], [3, 'UNIT']]);
    expect(draft.ingredients).toHaveLength(3);
    expect(draft.steps.map((s) => s.durationMinMinutes)).toEqual([15, 45]);
  });

  it('dentro de @graph', () => {
    const html = jsonLd({ '@context': 'https://schema.org', '@graph': [{ '@type': 'WebPage' }, { ...recipe, '@type': ['Recipe', 'NewsArticle'] }] });
    expect(extractRecipe(html, 'https://cocina.test/x')?.name).toBe('Budín de limón');
  });

  it('microdatos', () => {
    const html = `<div itemscope itemtype="https://schema.org/Recipe"><h1 itemprop="name">Arroz con leche</h1><span itemprop="recipeIngredient">1 l de leche</span><span itemprop="recipeIngredient">100 g de arroz</span><ol itemprop="recipeInstructions"><li>Hervir.</li><li>Revolver.</li></ol></div>`;
    expect(extractRecipe(html, 'https://cocina.test/arroz')).toMatchObject({ name: 'Arroz con leche', ingredients: ['1 l de leche', '100 g de arroz'], steps: ['Hervir.', 'Revolver.'], siteName: 'cocina.test' });
  });

  it('sin receta', () => {
    expect(extractRecipe('<html><body><p>Hola</p><script type="application/ld+json">{roto</script></body></html>', 'https://cocina.test')).toBeNull();
  });

  it('duraciones ISO 8601', () => {
    expect(isoDurationToMinutes('PT1H30M')).toBe(90);
    expect(isoDurationToMinutes('P1DT2H')).toBe(1560);
    expect(isoDurationToMinutes('30 minutos')).toBeNull();
  });
});

describe('Protección SSRF', () => {
  it('bloquea IPs internas, loopback, link-local y metadata', () => {
    for (const ip of ['10.1.2.3', '172.20.0.1', '192.168.1.1', '127.0.0.1', '169.254.169.254', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:a9fe:a9fe']) {
      expect(isBlockedAddress(ip), ip).toBe(true);
    }
    expect(isBlockedAddress('8.8.8.8')).toBe(false);
    expect(isBlockedAddress('::ffff:8.8.8.8')).toBe(false);
    expect(isBlockedAddress('2001:4860:4860::8888')).toBe(false);
  });

  it('rechaza protocolos, IPs privadas literales, puertos raros y hosts que resuelven a IP privada', async () => {
    await expect(safeFetch('file:///etc/passwd', { maxBytes: 100 })).rejects.toBeInstanceOf(BlockedUrlError);
    await expect(safeFetch('http://169.254.169.254/latest/meta-data', { maxBytes: 100 })).rejects.toBeInstanceOf(BlockedUrlError);
    await expect(safeFetch('http://[::1]/', { maxBytes: 100 })).rejects.toBeInstanceOf(BlockedUrlError);
    await expect(safeFetch('http://example.com:8080/', { maxBytes: 100 })).rejects.toBeInstanceOf(BlockedUrlError);
    const resolveTo = (address: string) => ((_h: string, _o: unknown, cb: (e: null, a: LookupAddress[]) => void) => cb(null, [{ address, family: 4 }])) as never;
    await expect(safeFetch('http://interno.test/', { maxBytes: 100, resolve: resolveTo('192.168.0.10') })).rejects.toBeInstanceOf(BlockedUrlError);
  });
});

describe('Importar (rutas)', () => {
  let server: http.Server;
  let port = 0;
  let app: ReturnType<typeof buildApp>;
  let close: () => Promise<void>;
  let jpeg: Buffer;

  beforeAll(async () => {
    jpeg = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#B5532F' } }).jpeg().withMetadata({ exif: { IFD0: { Artist: 'Secreto' } } }).toBuffer();
    // Servidor "de afuera": en estos tests se permite 127.0.0.1 como si fuera un sitio público.
    server = http.createServer((req, res) => {
      if (req.url === '/receta') return res.writeHead(200, { 'Content-Type': 'text/html' }).end(jsonLd(recipe));
      if (req.url === '/budin.jpg') return res.writeHead(200, { 'Content-Type': 'image/jpeg' }).end(jpeg);
      if (req.url === '/redirige') return res.writeHead(302, { Location: 'http://10.0.0.5/admin' }).end();
      if (req.url === '/nada') return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<p>Sin receta</p>');
      res.writeHead(404).end();
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    port = (server.address() as AddressInfo).port;
    const database = await openDatabase({ url: undefined, pgliteDir: undefined });
    app = buildApp(loadConfig({ NODE_ENV: 'test', JWT_SECRET: 'x'.repeat(48), FRONTEND_URL: 'https://recetario.test' }), {
      db: database.db,
      emailSender: { send: async () => {} },
      fetchOptions: {
        resolve: ((_h: string, _o: unknown, cb: (e: null, a: LookupAddress[]) => void) => cb(null, [{ address: '127.0.0.1', family: 4 }])) as never,
        isBlocked: (ip) => ip !== '127.0.0.1' && isBlockedAddress(ip),
        allowAnyPort: true,
      },
    });
    await app.ready();
    close = async () => {
      await app.close();
      await database.close();
      server.close();
    };
  });
  afterAll(() => close());

  // "sitio.test" resuelve al servidor de prueba local.
  const url = (path: string) => `http://sitio.test:${port}${path}`;

  it('importa el link con su foto, sin metadatos', async () => {
    const user = await registerUser({ app } as never);
    const res = await app.inject({ method: 'POST', url: '/api/v1/import/link', headers: user.auth, payload: { url: url('/receta') } });
    expect(res.statusCode, res.body).toBe(200);
    const [draft] = res.json().drafts;
    expect(draft).toMatchObject({ name: 'Budín de limón', sourceName: 'Cocina Fácil' });
    expect(draft.photoUrl).toMatch(/\/api\/v1\/photos\/[0-9a-f-]{36}$/);
    const photo = await app.inject({ method: 'GET', url: new URL(draft.photoUrl).pathname });
    expect(photo.headers['content-type']).toBe('image/webp');
    const meta = await sharp(photo.rawPayload).metadata();
    expect(meta.exif).toBeUndefined();
  });

  it('redirección a una IP privada: rechazada', async () => {
    const user = await registerUser({ app } as never);
    const res = await app.inject({ method: 'POST', url: '/api/v1/import/link', headers: user.auth, payload: { url: url('/redirige') } });
    expect(res.json()).toMatchObject({ code: 'IMPORT_URL_NOT_ALLOWED' });
  });

  it('página sin receta: pide pegar el texto', async () => {
    const user = await registerUser({ app } as never);
    const res = await app.inject({ method: 'POST', url: '/api/v1/import/link', headers: user.auth, payload: { url: url('/nada') } });
    expect(res.json()).toMatchObject({ code: 'IMPORT_NO_RECIPE', message: 'No pudimos leer esta receta. Copiá el texto y pegalo.' });
  });

  it('Word con 3 recetas', async () => {
    const doc = new Document({
      sections: [
        {
          children: [
            new Paragraph({ heading: HeadingLevel.HEADING_1, text: 'Panqueques' }),
            new Paragraph('Ingredientes'),
            new Paragraph('2 huevos'),
            new Paragraph('250 ml de leche'),
            new Paragraph('Preparación'),
            new Paragraph('Mezclar todo y cocinar en sartén.'),
            new Paragraph({ children: [new TextRun({ text: 'Salsa blanca', bold: true })] }),
            new Paragraph('Ingredientes'),
            new Paragraph('50 g de manteca'),
            new Paragraph('Preparación'),
            new Paragraph('Derretir la manteca.'),
            new Paragraph({ heading: HeadingLevel.HEADING_2, text: 'Ensalada' }),
            new Paragraph('Ingredientes'),
            new Paragraph('1 tomate'),
            new Paragraph('Preparación'),
            new Paragraph('Cortar y condimentar.'),
          ],
        },
      ],
    });
    const bytes = await Packer.toBuffer(doc);
    const user = await registerUser({ app } as never);
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(bytes)]), 'recetas.docx');
    const req = new Request('http://x/', { method: 'POST', body: form });
    const res = await app.inject({ method: 'POST', url: '/api/v1/import/word', headers: { ...user.auth, 'content-type': req.headers.get('content-type')! }, payload: Buffer.from(await req.arrayBuffer()) });
    expect(res.statusCode, res.body).toBe(200);
    const drafts = res.json().drafts as { name: string; ingredients: unknown[]; steps: unknown[] }[];
    expect(drafts.map((d) => d.name)).toEqual(['Panqueques', 'Salsa blanca', 'Ensalada']);
    expect(drafts[0]!.ingredients).toHaveLength(2);
    expect(drafts[0]!.steps).toHaveLength(1);
  });

  it('un archivo que no es .docx se rechaza aunque se llame .docx', async () => {
    const user = await registerUser({ app } as never);
    const form = new FormData();
    form.append('file', new Blob(['<html>no soy word</html>']), 'trampa.docx');
    const req = new Request('http://x/', { method: 'POST', body: form });
    const res = await app.inject({ method: 'POST', url: '/api/v1/import/word', headers: { ...user.auth, 'content-type': req.headers.get('content-type')! }, payload: Buffer.from(await req.arrayBuffer()) });
    expect(res.statusCode).toBe(415);
  });

  it('fotos: rechaza lo que no es imagen', async () => {
    const user = await registerUser({ app } as never);
    const form = new FormData();
    form.append('file', new Blob(['GIF89a nope']), 'foto.jpg');
    const req = new Request('http://x/', { method: 'POST', body: form });
    const res = await app.inject({ method: 'POST', url: '/api/v1/photos', headers: { ...user.auth, 'content-type': req.headers.get('content-type')! }, payload: Buffer.from(await req.arrayBuffer()) });
    expect(res.statusCode).toBe(415);
  });

  it('separa recetas por títulos y negritas', () => {
    expect(splitSections('<h1>A</h1><p>1 huevo</p><p><strong>B</strong></p><ul><li>2 papas</li></ul>').map((s) => s.title)).toEqual(['A', 'B']);
  });

});
