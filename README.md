# Recetario

PWA privada de recetas, pensada para el celular: guardá recetas, cociná paso a paso con timers, armá la lista de compras y compartí solo con quien quieras. Funciona sin internet.

La especificación completa (única fuente de verdad) está en [ESPECIFICACION.md](ESPECIFICACION.md).

## Instalar la app

Entrá a la landing publicada en GitHub Pages (`https://<usuario>.github.io/recetario/`) desde el celular o la computadora y tocá **Instalar Recetario**, o seguí las instrucciones que aparecen para tu dispositivo.

## Estructura

| Carpeta | Qué es |
|---|---|
| `packages/domain` | Dominio compartido en TypeScript (tiempos, parser, escalado, lista de compras) |
| `frontend` | PWA con React + Vite; la ruta `/` es la landing de instalación |
| `backend` | API con Fastify + TypeScript |
| `.github/workflows` | CI y deploy a GitHub Pages |

## Desarrollo

Requiere Node.js 22 o superior.

```bash
npm install
npm run dev:frontend      # http://localhost:5173
npm run dev:backend       # http://localhost:8080/api/v1/health
npm run check             # lint + tipos + tests + build
```

Base de datos: sin `DATABASE_URL`, el backend usa PGlite (PostgreSQL en WASM) guardado en `backend/.data/`, así que en desarrollo no hace falta Docker. Las migraciones y los datos base (ingredientes, tags y la colección base de `backend/seed/official-recipes.json`) se aplican solos al arrancar.

Para probar con PostgreSQL real:

```bash
cp .env.example .env      # completá DB_PASSWORD y DATABASE_URL
docker compose up -d      # PostgreSQL 16
```

En desarrollo `vite` manda `/api` al backend (mismo origen), así funciona la cookie de sesión.
