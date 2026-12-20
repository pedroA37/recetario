# Recetario — Especificación completa para el agente

Este documento es la única fuente de verdad para construir la aplicación. Leelo completo antes de escribir código. Si algo es ambiguo o contradictorio, preguntá antes de inventar.

---

## 1. Qué es

**Recetario** es una app web progresiva (PWA), pensada primero para el celular, donde cada persona guarda sus recetas, cocina con ellas paso a paso con timers, arma la lista de compras y comparte recetas con quien quiere.

**Principios**
- Es un recetario **privado**: no hay feed, contenido público, comentarios ni estrellas.
- Se comparte solo por **link**, **PDF/Word** o **invitando colaboradores**.
- El recetario propio **funciona sin internet** y se sincroniza al volver la señal.
- **Sin IA** de ningún tipo (ni APIs de LLM, ni OCR, ni transcripción en la nube).
- **Sin videos.** Fotos sí.
- Los usuarios la usan desde el **teléfono**: todo se diseña primero para 360 px de ancho y una mano.

---

## 2. Stack

| Capa | Tecnología |
|---|---|
| Lenguaje | **TypeScript estricto en todo el proyecto** (Node.js 22 o superior). Monorepo con npm workspaces |
| Dominio compartido | `packages/domain` (`@recetario/domain`): lógica pura que usan frontend y backend |
| Frontend | React 18 + Vite, React Router 7, TanStack Query, `vite-plugin-pwa`, Dexie (IndexedDB), CSS Modules |
| Backend | Fastify 5 + zod (validación de entrada y configuración), `@fastify/helmet`, `@fastify/cors`, JWT, Drizzle ORM con migraciones SQL versionadas |
| Base de datos | PostgreSQL 16 |
| Archivos (fotos) | Interfaz `PhotoStorage` con implementación en disco local (desarrollo) y S3 compatible (producción) |
| Librerías puntuales | Backend: `cheerio` (leer links), `mammoth` (leer .docx), `@node-rs/argon2` (contraseñas). Frontend: `pdfmake` (PDF), `docx` (Word), `browser-image-compression` (fotos) |
| Tests | Vitest en los tres paquetes. Backend: integración contra PostgreSQL real (PGlite, PostgreSQL compilado a WASM, sin Docker). Frontend: Testing Library y Playwright (e2e en viewport de celular) |
| Lint | `oxlint` en la raíz para todo el monorepo |
| Publicación | Frontend (PWA + landing de instalación) en GitHub Pages con GitHub Actions. Backend: hosting a definir cuando se implemente CU01 |

**Estructura del repositorio**
```
recetario/
  packages/domain/          # dominio compartido (sin React, sin Fastify, sin red, sin base)
  frontend/
  backend/
  .github/workflows/        # ci.yml (lint, tipos, tests, build) y pages.yml (deploy)
  ESPECIFICACION.md
  docker-compose.yml        # PostgreSQL para desarrollo
```

**Comandos (desde la raíz):** `npm run dev:frontend`, `npm run dev:backend`, `npm run check` (lint + tipos + tests + build).

---

## 3. Arquitectura

### 3.1 Backend: módulos por dominio y capas

```
backend/src/
  account/        recipes/     cookbooks/    cooking/
  shopping/       sharing/     importing/    sync/
  shared/         # seguridad, errores, configuración, utilidades comunes
  app.ts          # arma la app Fastify (se usa en tests con app.inject)
  server.ts       # arranca el servidor
```

Cada módulo tiene cuatro carpetas:

| Carpeta | Contiene | Puede usar |
|---|---|---|
| `api` | Rutas Fastify y esquemas zod de entrada/salida | `application` |
| `application` | Servicios de caso de uso (una función o método por caso de uso), transacciones | `domain` |
| `domain` | Entidades y lógica propia del servidor, interfaces de repositorio | `domain`, `shared/domain` y `@recetario/domain` |
| `infrastructure` | Repositorios con Drizzle, clientes HTTP, almacenamiento de fotos | `domain` |

**Reglas**
- El dominio no importa Fastify, Drizzle ni nada de infraestructura. Las tablas de Drizzle viven en `infrastructure` y se mapean a/desde el dominio.
- Un módulo usa otro solo a través de su servicio público en `application`, nunca de sus repositorios.
- Dependencias por constructor o por parámetro (los servicios reciben sus repositorios). Sin singletons globales mutables.
- Errores con el `setErrorHandler` de Fastify y formato único: `{ "code": "RECIPE_NOT_FOUND", "message": "..." }` (clase `AppError` en `shared/api/errors.ts`).
- Las migraciones son archivos SQL versionados; una migración aplicada nunca se edita.

### 3.2 Frontend: módulos por dominio

```
frontend/src/
  features/
    account/ recipes/ cookbooks/ cooking/ shopping/ sharing/ importing/ sync/ install/
      domain/     # lógica pura en TypeScript (sin React, sin Dexie, sin fetch)
      data/       # repositorios: leen y escriben en Dexie y encolan cambios para el servidor
      ui/         # pantallas y componentes
      index.ts    # lo único que otros módulos importan
  app/            # router y pantallas de armado general
  shared/         # componentes base, tokens de diseño, cliente HTTP
  i18n/es-AR.ts   # todos los textos del usuario
```

- **La UI lee siempre de Dexie** (local). Los repositorios escriben en Dexie y encolan el cambio para el servidor (ver §8). Así todo funciona sin internet.
- La lógica de dominio que necesitan ambos lados (cálculo de tiempos, parser, escalado, conversión de unidades, lista de compras, alérgenos y detección de ciclos) se escribe **una sola vez** en `packages/domain` y la importan frontend y backend. No se duplica: los tests de §11 corren una vez, en ese paquete.

### 3.3 Patrones y dónde se aplican

| Patrón | Dónde | Para qué |
|---|---|---|
| Repository | Backend `domain` (interfaz) + `infrastructure`; frontend `data/` | Aislar el almacenamiento |
| Experto en información (GRASP) | `Recipe.times()`, `Recipe.allergens()`, `Quantity.scale()` | Cada cálculo donde están los datos |
| Controlador (GRASP) | Un servicio de aplicación por caso de uso | La API no toca el dominio directamente |
| Composite | `IngredientComponent` → `SimpleIngredient` / `SubRecipeIngredient` | Recetas base dentro de recetas |
| Strategy | `ScalingStrategy` y sus 4 implementaciones | Escalar de distintas formas |
| Builder | `RecipeDraftBuilder` | Armar recetas por partes (dictado, parser, importadores) |
| Template Method | `RecipeImporter` (backend), `RecipeExporter` (frontend) | Mismo proceso, distinto formato |
| Factory Method | `ImporterFactory`, `ExporterFactory` | Elegir importador/exportador por tipo |
| Prototype | `Recipe.copyFor(owner, cookbook, section)` | Copiar recetas de la colección base o compartidas |
| Proxy | `ReadOnlyRecipe` para accesos directos; `AuthorizationService` como proxy de protección | Solo lectura y permisos |
| State | `CookingSession` con `CookingState`; `Timer` con `TimerState` | Modo cocina y timers |
| Observer | `TimerListener` | Avisar a la pantalla, sonido y vibración sin acoplarlos |
| Command | `SyncCommand` en la cola offline | Cambios hechos sin internet |
| Adapter | `PhotoStorage`, `ShareAdapter` (Web Share / WhatsApp), `WakeLockAdapter` | Aislar APIs externas |
| Flyweight | Catálogo `Ingredient` compartido; cada receta guarda referencia + cantidad | No duplicar datos de ingredientes |

No agregues patrones fuera de esta tabla sin preguntar.

---

## 4. Diagrama entidad-relación

```mermaid
erDiagram
    USERS ||--o| PROFILES : tiene
    USERS ||--o{ COOKBOOKS : es_dueno
    USERS ||--o{ COLLABORATORS : colabora
    USERS ||--o{ COOK_LOG_ENTRIES : registra
    USERS ||--o{ SHOPPING_LISTS : tiene
    USERS ||--o{ STORES : tiene
    USERS ||--o{ SHORTCUTS : tiene
    USERS ||--o{ INGREDIENTS : crea
    USERS ||--o{ REFRESH_TOKENS : tiene
    USERS ||--o{ SYNC_OPERATIONS : envia

    COOKBOOKS ||--o{ SECTIONS : contiene
    COOKBOOKS ||--o{ RECIPES : contiene
    COOKBOOKS ||--o{ COLLABORATORS : comparte_con
    COOKBOOKS ||--o{ INVITATIONS : invita
    SECTIONS ||--o{ RECIPES : agrupa

    RECIPES ||--o{ STEPS : tiene
    RECIPES ||--o{ RECIPE_INGREDIENTS : lleva
    RECIPES ||--o{ RECIPE_TAGS : etiquetada
    RECIPES ||--o{ TIPS : tiene
    RECIPES ||--o{ COOK_LOG_ENTRIES : registrada_en
    RECIPES ||--o{ SHORTCUTS : apuntada_por
    RECIPES o|--o{ RECIPES : copiada_de
    RECIPES o|--o{ RECIPE_INGREDIENTS : usada_como_base

    INGREDIENTS o|--o{ RECIPE_INGREDIENTS : referenciado
    RECIPE_INGREDIENTS ||--o{ RECIPE_INGREDIENT_STEPS : usado_en
    STEPS ||--o{ RECIPE_INGREDIENT_STEPS : usa
    TAGS ||--o{ RECIPE_TAGS : asignado

    SHOPPING_LISTS ||--o{ SHOPPING_LIST_ITEMS : contiene
    INGREDIENTS o|--o{ SHOPPING_LIST_ITEMS : referenciado
    STORES o|--o{ SHOPPING_LIST_ITEMS : se_compra_en
    STORES ||--o{ STORE_CATEGORIES : vende

    USERS {
        uuid id PK
        string email UK
        string password_hash
        string display_name
        timestamp created_at
    }
    PROFILES {
        uuid user_id PK, FK
        string[] avoided_allergens
        boolean allergens_consent
        string unit_preference "METRIC | US"
        int font_scale
    }
    COOKBOOKS {
        uuid id PK
        uuid owner_id FK
        string name
        string cover_photo_url
        boolean is_official
        timestamp updated_at
    }
    SECTIONS {
        uuid id PK
        uuid cookbook_id FK
        string name
        int position
    }
    RECIPES {
        uuid id PK
        uuid cookbook_id FK
        uuid section_id FK "nullable"
        uuid forked_from_id FK "nullable"
        string name
        string photo_url
        decimal servings
        decimal yield_quantity
        string yield_unit
        string mold_shape "ROUND | RECTANGULAR | null"
        decimal mold_diameter_cm
        decimal mold_width_cm
        decimal mold_length_cm
        string difficulty "EASY | MEDIUM | HARD"
        int cost_level "1-5"
        text story
        string source_url
        string source_name
        int version
        timestamp updated_at
        uuid updated_by FK
    }
    STEPS {
        uuid id PK
        uuid recipe_id FK
        int position
        text text
        string type "PREP | WAIT"
        int duration_min_minutes
        int duration_max_minutes
        string photo_url
    }
    INGREDIENTS {
        uuid id PK
        uuid owner_id FK "null = catalogo global"
        string name
        string[] allergens
        decimal density_g_per_ml
        string store_category
    }
    RECIPE_INGREDIENTS {
        uuid id PK
        uuid recipe_id FK
        uuid ingredient_id FK "XOR sub_recipe_id"
        uuid sub_recipe_id FK "XOR ingredient_id"
        decimal quantity "null = a gusto"
        string unit
        string note
        int position
    }
    RECIPE_INGREDIENT_STEPS {
        uuid recipe_ingredient_id PK, FK
        uuid step_id PK, FK
    }
    TAGS {
        uuid id PK
        string category "DISH | OCCASION | CUISINE | DIET | SEASON"
        string name
    }
    RECIPE_TAGS {
        uuid recipe_id PK, FK
        uuid tag_id PK, FK
    }
    TIPS {
        uuid id PK
        uuid recipe_id FK
        string type "STORAGE | FREEZING | REHEATING | LEFTOVERS | SUBSTITUTION | AUTHOR"
        text text
    }
    COOK_LOG_ENTRIES {
        uuid id PK
        uuid recipe_id FK
        uuid user_id FK
        date cooked_on
        int rating "1-5"
        text note
        text next_time
    }
    SHOPPING_LISTS {
        uuid id PK
        uuid user_id FK
        string name
        timestamp updated_at
    }
    SHOPPING_LIST_ITEMS {
        uuid id PK
        uuid list_id FK
        uuid ingredient_id FK "nullable si es texto libre"
        string free_text
        decimal quantity
        string unit
        uuid store_id FK "nullable"
        boolean checked
    }
    STORES {
        uuid id PK
        uuid user_id FK
        string name
        int position
    }
    STORE_CATEGORIES {
        uuid store_id PK, FK
        string category PK
        int position
    }
    COLLABORATORS {
        uuid cookbook_id PK, FK
        uuid user_id PK, FK
        string role "VIEWER | EDITOR"
    }
    INVITATIONS {
        uuid id PK
        uuid cookbook_id FK
        string email
        string role
        string token UK
        string status "PENDING | ACCEPTED | REVOKED"
        timestamp expires_at
    }
    SHARE_LINKS {
        uuid id PK
        uuid owner_id FK
        string target_type "RECIPE | SECTION | COOKBOOK"
        uuid target_id
        string token UK
        boolean active
        timestamp created_at
    }
    SHORTCUTS {
        uuid id PK
        uuid user_id FK
        uuid recipe_id FK
        uuid section_id FK "nullable"
    }
    SYNC_OPERATIONS {
        uuid operation_id PK "generado por el cliente"
        uuid user_id FK
        timestamp applied_at
    }
    REFRESH_TOKENS {
        uuid id PK
        uuid user_id FK
        string token_hash
        timestamp expires_at
        boolean revoked
    }
```

**Notas del modelo**
- `RECIPE_INGREDIENTS`: restricción `CHECK` para que tenga exactamente uno de `ingredient_id` o `sub_recipe_id`. Una receta no puede contenerse a sí misma, ni directa ni indirectamente (validar en el dominio).
- `SHARE_LINKS.target_id` es polimórfico según `target_type`; se valida en la aplicación.
- La colección base es un `COOKBOOK` con `is_official = true`, dueño = usuario de sistema, legible por todo usuario autenticado y no editable.
- Índices: `recipes(cookbook_id, updated_at)`, `recipes(section_id)`, `recipe_ingredients(recipe_id)`, `recipe_ingredients(sub_recipe_id)`, `steps(recipe_id, position)`, `collaborators(user_id)`, `share_links(token)`, `ingredients(lower(name))`, `cook_log_entries(recipe_id, user_id, cooked_on desc)`.
- Borrado: recetas, secciones y recetarios en cascada a sus hijos. No se puede borrar una receta usada como receta base sin confirmación (ver CU05).
- Unidades válidas (`unit`): `G, KG, ML, L, UNIT, TBSP, TSP, CUP, PINCH, TO_TASTE`.
- Alérgenos válidos: `GLUTEN, DAIRY, EGG, TREE_NUTS, PEANUT, SOY, FISH, SHELLFISH, SESAME`.

---

## 5. Diagrama de clases del dominio

> Los diagramas usan nombres de tipos genéricos. En TypeScript: `UUID` → `string`; `BigDecimal` → `number` (los redondeos los fija CU12); `Duration` → minutos (`number`); `LocalDate` → `string` ISO (`2026-12-20`); `Optional<T>` → `T | undefined`; `Set`/`List`/`Map` → `Set`/`Array`/`Map`. Las clases puras viven en `packages/domain`.

```mermaid
classDiagram
    direction LR

    class Recipe {
        +UUID id
        +UUID cookbookId
        +String name
        +BigDecimal servings
        +Mold mold
        +Difficulty difficulty
        +int costLevel
        +int version
        +List~Step~ steps
        +List~IngredientComponent~ ingredients
        +List~Tip~ tips
        +times() RecipeTimes
        +allergens() Set~Allergen~
        +scale(ScalingStrategy) ScaledRecipe
        +copyFor(UUID owner, UUID cookbook, UUID section) Recipe
        +addStep(Step)
        +addIngredient(IngredientComponent)
    }

    class Step {
        +int position
        +String text
        +StepType type
        +Duration min
        +Duration max
        +effectiveDuration() Duration
    }

    class RecipeTimes {
        +Duration prep
        +Duration wait
        +Duration total
        +showWait() boolean
    }

    class Quantity {
        +BigDecimal amount
        +Unit unit
        +scale(BigDecimal factor) Quantity
        +convertTo(Unit, BigDecimal density) Quantity
        +add(Quantity) Quantity
        +isToTaste() boolean
    }

    class IngredientComponent {
        <<interface>>
        +name() String
        +quantity() Quantity
        +allergens() Set~Allergen~
        +scaled(BigDecimal factor) IngredientComponent
        +flatten(BigDecimal factor) List~SimpleIngredient~
    }
    class SimpleIngredient {
        +Ingredient ingredient
        +Quantity quantity
    }
    class SubRecipeIngredient {
        +Recipe subRecipe
        +Quantity quantity
    }
    class Ingredient {
        +UUID id
        +String name
        +Set~Allergen~ allergens
        +BigDecimal density
        +String storeCategory
    }

    IngredientComponent <|.. SimpleIngredient
    IngredientComponent <|.. SubRecipeIngredient
    SimpleIngredient --> Ingredient : flyweight
    SubRecipeIngredient --> Recipe : composite
    Recipe "1" *-- "many" Step
    Recipe "1" *-- "many" IngredientComponent
    Recipe ..> RecipeTimes
    SimpleIngredient --> Quantity

    class ScalingStrategy {
        <<interface>>
        +factor(Recipe) BigDecimal
    }
    class ServingsScaling {
        +BigDecimal targetServings
    }
    class RoundMoldScaling {
        +BigDecimal targetDiameterCm
    }
    class RectangularMoldScaling {
        +BigDecimal targetWidthCm
        +BigDecimal targetLengthCm
    }
    class LimitingIngredientScaling {
        +UUID ingredientId
        +Quantity available
    }
    ScalingStrategy <|.. ServingsScaling
    ScalingStrategy <|.. RoundMoldScaling
    ScalingStrategy <|.. RectangularMoldScaling
    ScalingStrategy <|.. LimitingIngredientScaling
    Recipe ..> ScalingStrategy

    class RecipeDraftBuilder {
        +name(String) RecipeDraftBuilder
        +ingredientLine(String) RecipeDraftBuilder
        +stepLine(String) RecipeDraftBuilder
        +servings(BigDecimal) RecipeDraftBuilder
        +source(String url, String name) RecipeDraftBuilder
        +build() RecipeDraft
    }
    class IngredientLineParser {
        +parse(String line) ParsedIngredient
    }
    RecipeDraftBuilder --> IngredientLineParser

    class RecipeImporter {
        <<abstract>>
        +importFrom(ImportSource) List~RecipeDraft~
        #read(ImportSource) RawContent
        #extract(RawContent) List~RawRecipe~
        #toDraft(RawRecipe) RecipeDraft
        #validate(RecipeDraft)
    }
    class TextImporter
    class LinkImporter
    class WordImporter
    class ImporterFactory {
        +forType(ImportType) RecipeImporter
    }
    RecipeImporter <|-- TextImporter
    RecipeImporter <|-- LinkImporter
    RecipeImporter <|-- WordImporter
    ImporterFactory ..> RecipeImporter
    RecipeImporter ..> RecipeDraftBuilder

    class Cookbook {
        +UUID id
        +UUID ownerId
        +boolean official
        +List~Section~ sections
        +List~Collaborator~ collaborators
        +roleOf(UUID user) Optional~Role~
    }
    class Section {
        +UUID id
        +String name
        +int position
    }
    class Collaborator {
        +UUID userId
        +Role role
    }
    Cookbook "1" *-- "many" Section
    Cookbook "1" *-- "many" Collaborator
    Recipe --> Cookbook

    class AuthorizationService {
        +requireRead(UUID user, UUID recipeId)
        +requireEdit(UUID user, UUID recipeId)
        +requireOwner(UUID user, UUID cookbookId)
        +canReadViaShareLink(String token, UUID recipeId) boolean
    }
    class ReadOnlyRecipe {
        -Recipe target
        +view() Recipe
    }
    class Shortcut {
        +UUID userId
        +UUID recipeId
        +UUID sectionId
    }
    Shortcut ..> ReadOnlyRecipe
    ReadOnlyRecipe --> Recipe : proxy

    class ShoppingListGenerator {
        +generate(List~RecipeSelection~, List~Store~) ShoppingList
    }
    class ShoppingList {
        +List~ShoppingListItem~ items
        +groupedByStore() Map
        +toShareText() String
    }
    class ShoppingListItem {
        +Ingredient ingredient
        +String freeText
        +Quantity quantity
        +Store store
        +boolean checked
    }
    class Store {
        +String name
        +List~String~ categoriesInOrder
    }
    ShoppingListGenerator ..> IngredientComponent : flatten
    ShoppingListGenerator ..> ShoppingList
    ShoppingList "1" *-- "many" ShoppingListItem
    ShoppingListItem --> Store

    class CookLogEntry {
        +UUID recipeId
        +UUID userId
        +LocalDate cookedOn
        +int rating
        +String note
        +String nextTime
    }
```

### 5.1 Clases del frontend (modo cocina, exportación y offline)

```mermaid
classDiagram
    direction LR

    class CookingSession {
        -CookingState state
        +Recipe recipe
        +Set~string~ checkedIngredients
        +int currentStep
        +next()
        +previous()
        +finish()
        +snapshot() SessionSnapshot
        +restore(SessionSnapshot)
    }
    class CookingState {
        <<interface>>
        +next(CookingSession)
        +previous(CookingSession)
        +name() string
    }
    class PreparingState
    class OnStepState
    class FinishedState
    CookingState <|.. PreparingState
    CookingState <|.. OnStepState
    CookingState <|.. FinishedState
    CookingSession --> CookingState

    class Timer {
        -TimerState state
        +string label
        +number minSeconds
        +number maxSeconds
        +start()
        +pause()
        +resume()
        +tick(now)
        +subscribe(TimerListener)
    }
    class TimerState {
        <<interface>>
    }
    class Running
    class Paused
    class MinReached
    class Done
    TimerState <|.. Running
    TimerState <|.. Paused
    TimerState <|.. MinReached
    TimerState <|.. Done
    Timer --> TimerState
    class TimerListener {
        <<interface>>
        +onMinReached(Timer)
        +onDone(Timer)
    }
    class TimerBar
    class SoundAndVibration
    TimerListener <|.. TimerBar
    TimerListener <|.. SoundAndVibration
    Timer --> TimerListener : observer

    class RecipeExporter {
        <<abstract>>
        +export(ExportTarget, ExportStyle) Blob
        #header()
        #recipeCard(Recipe)
        #ingredients(Recipe)
        #steps(Recipe)
        #tips(Recipe)
        #footer()
    }
    class PdfExporter
    class WordExporter
    class ExportStyle {
        +string name
        +string fontHeading
        +string fontBody
        +string primaryColor
        +string backgroundTexture
    }
    RecipeExporter <|-- PdfExporter
    RecipeExporter <|-- WordExporter
    RecipeExporter --> ExportStyle

    class SyncCommand {
        <<interface>>
        +string operationId
        +string entity
        +execute(ApiClient)
        +applyLocally(Db)
    }
    class UpsertCommand
    class DeleteCommand
    SyncCommand <|.. UpsertCommand
    SyncCommand <|.. DeleteCommand
    class SyncQueue {
        +enqueue(SyncCommand)
        +flush()
        +pending() number
    }
    SyncQueue o-- SyncCommand
```

---

## 6. Casos de uso y cómo resolver cada uno

**Actores:** Usuario (dueño), Colaborador (lector o editor), Visitante (abre un link compartido sin cuenta), Sistema.

Formato: **Criterios** (lo que tiene que cumplir) y **Solución** (cómo construirlo).

### CU01 · Registrarse e iniciar sesión

**Criterios**
- Registro con email y contraseña (mínimo 8 caracteres). Email único.
- Inicio de sesión, cierre de sesión y recuperación de contraseña por email.
- Al registrarse se crea el recetario "Mi recetario".
- Si el usuario cargó recetas antes de registrarse (modo local), se suben a su cuenta.

**Solución**
- Backend `account`: `RegisterUser`, `Login`, `RefreshToken`, `RequestPasswordReset`, `ResetPassword`.
- Contraseñas con Argon2id (`@node-rs/argon2`). Access token JWT de 15 minutos; refresh token de 30 días en cookie `HttpOnly`, `Secure`, `SameSite=Strict`, guardado hasheado en `REFRESH_TOKENS` y rotado en cada uso.
- Límite de intentos de login: 5 por minuto por IP y email.
- Email de recuperación: interfaz `EmailSender` (en desarrollo escribe en el log).
- Frontend: pantallas Login, Registro, Recuperar. Al registrarse, `SyncQueue.flush()` sube lo local.

### CU02 · Configurar perfil

**Criterios**
- Marcar alérgenos que evita; antes de guardarlos, acepta el consentimiento ("Estos datos son de salud. Los usamos solo para avisarte en tus recetas").
- Preferencia de unidades (métrico o tazas/cucharas) y tamaño de letra.

**Solución**
- `PROFILES` con `allergens_consent`. El endpoint rechaza alérgenos si `allergens_consent = false`.
- Los alérgenos nunca se escriben en logs (filtro en el logger).
- Frontend: pantalla Perfil; el tamaño de letra cambia la variable CSS `--font-scale`.

### CU03 · Crear receta

**Criterios**
- Mínimo para guardar: nombre, 1 ingrediente y 1 paso.
- Tres formas de carga: manual, pegar texto y dictado guiado.
- Ingredientes del catálogo, nuevos del usuario o recetas base.
- Pasos con tipo (preparación/espera), duración mínima y máxima opcional y foto opcional. Ingredientes asociables a pasos.
- Ficha con rinde, molde, dificultad, costo (1 a 5), tags, consejos por tipo, historia y fuente.
- Tiempos automáticos: preparación = suma de pasos PREP; espera = suma de pasos WAIT; total = preparación + espera; si hay rango se usa el máximo; **si espera = 0, solo se muestra el total**.

**Solución**
- Dominio: `Recipe.times()` (Experto), `RecipeDraftBuilder` (Builder), `IngredientLineParser`.
- **Reglas del parser** (sin IA):
  - Renglón que empieza con cantidad: `500 g de ricota`, `1/2 taza de leche`, `2 huevos`, `1 cda de sal`, `1,5 kg harina`. Regex: número (entero, decimal con coma o punto, fracción) + unidad opcional (lista de sinónimos: g, gr, gramos, kg, ml, cc, l, litro, cda, cucharada, cdita, cucharadita, taza, pizca, u, unidad) + `de` opcional + nombre.
  - Renglón con "a gusto" o "c/n": cantidad nula, unidad `TO_TASTE`.
  - Encabezados que cambian de sección: `ingredientes`, `preparación`, `pasos`, `procedimiento` (sin importar mayúsculas ni tildes).
  - Sin encabezados: los renglones con cantidad son ingredientes; los demás, pasos.
  - Duraciones en pasos: `30 minutos`, `1 hora`, `de 3 a 5 min`, `3-5 min` → `min`/`max`. Palabras `reposar`, `heladera`, `horno`, `levar`, `enfriar`, `marinar` → tipo WAIT; el resto PREP.
  - Nombre del ingrediente: búsqueda en el catálogo ignorando tildes, mayúsculas y plurales simples; si no existe, ingrediente nuevo del usuario.
- **Dictado guiado:** pantalla de 3 pasos (Nombre → Ingredientes → Pasos) con un campo grande y el texto "Tocá el micrófono de tu teclado y decilos de a uno". Cada renglón pasa por el parser. No usa ninguna API de voz propia.
- Backend `recipes`: `CreateRecipe` valida mínimos, que la receta base no genere ciclos y que el usuario sea dueño o editor del recetario.
- Frontend: pantallas `RecipeForm` (manual), `PasteRecipe`, `DictateRecipe`; todas terminan en la misma pantalla de revisión.

### CU04 · Editar receta

**Criterios**: se edita cualquier campo; funciona sin internet; queda guardado quién y cuándo editó.

**Solución**: `UpdateRecipe` con control de versión (`version`). Ver §8 para conflictos.

### CU05 · Eliminar receta

**Criterios**: pide confirmación. Si otra receta la usa como base, muestra cuáles y pide confirmar de nuevo; en ese caso esas recetas pierden el vínculo y el ingrediente queda como texto con el nombre de la receta.

**Solución**: `DeleteRecipe` consulta `recipe_ingredients.sub_recipe_id`; con `force=true` reemplaza la referencia por un ingrediente de texto.

### CU06 · Importar desde un link

**Criterios**
- Pego un link; si la página tiene datos de receta en formato schema.org/Recipe (JSON-LD o microdatos), se cargan nombre, ingredientes, pasos, porciones, tiempos y foto.
- Si no tiene, aviso: "No pudimos leer esta receta. Copiá el texto y pegalo" (va a CU03 Pegar texto).
- Siempre muestro la revisión antes de guardar. La receta queda privada, con fuente y link.

**Solución**
- `LinkImporter` (Template Method) en el backend con `fetch` + `cheerio`. `read` descarga; `extract` busca `<script type="application/ld+json">` con `@type` Recipe (también dentro de `@graph`); `toDraft` usa `RecipeDraftBuilder`; tiempos ISO 8601 (`PT30M`) a minutos.
- **Protección SSRF obligatoria:** solo `http`/`https`; resolver DNS y rechazar IPs privadas, loopback, link-local y metadata (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `127.0.0.0/8`, `169.254.0.0/16`, `::1`, `fc00::/7`); máximo 3 redirecciones verificando cada una; timeout de 5 s; máximo 2 MB; sin cookies.

### CU07 · Importar desde Word

**Criterios**: subo un `.docx` (máximo 10 MB). Cada título (estilo Título o texto en negrita solo en su renglón) es una receta; el texto debajo pasa por el parser. Veo todas las recetas detectadas, elijo cuáles guardar y en qué sección.

**Solución**: `WordImporter` con `mammoth` (convierte el .docx a HTML y se recorren títulos y negritas), mismo Template Method. Validar el tipo real del archivo, no solo la extensión.

### CU08 · Agregar de la colección base

**Criterios**
- Hay un recetario oficial de solo lectura con recetas clásicas, visible para todo usuario.
- **Acceso directo:** aparece en mi sección elegida, no se puede editar y muestra los cambios de la original.
- **Copia:** receta mía, editable, con "Basada en: [nombre]".

**Solución**
- Acceso directo: fila en `SHORTCUTS`; el frontend la muestra con `ReadOnlyRecipe` (Proxy) y sin botones de edición. El backend rechaza ediciones a recetas de recetarios oficiales.
- Copia: `Recipe.copyFor()` (Prototype) copia pasos, ingredientes, tags y consejos con IDs nuevos y `forked_from_id`. Las recetas base vinculadas se copian también si no son del catálogo oficial.
- Seed: `backend/seed/official-recipes.json` cargado al arrancar el servidor por un proceso idempotente. El agente crea el script y 3 recetas de ejemplo; las demás las escribe Pedro.

### CU09 · Gestionar recetario y secciones

**Criterios**: crear, renombrar, reordenar (arrastrar) y borrar secciones; mover recetas entre secciones; cambiar nombre y portada del recetario. Al borrar una sección con recetas, pregunto si se borran o pasan a "Sin sección".

**Solución**: endpoints de `cookbooks`; `position` entero reordenado en una transacción.

### CU10 · Buscar y filtrar

**Criterios**: búsqueda por nombre o ingrediente (sin importar tildes); filtros por tags, dificultad, costo, tiempo total máximo y "sin mis alérgenos". Funciona sin internet y responde en menos de 200 ms con 500 recetas.

**Solución**: búsqueda local en Dexie con índice de texto normalizado (`normalize('NFD')` sin tildes, minúsculas) guardado en cada receta.

### CU11 · Modo cocina

**Criterios**
- Pantalla "Preparar todo": ingredientes para tachar.
- Un paso por pantalla con letra grande, botones "Anterior" y "Siguiente" de ancho completo, y solo los ingredientes de ese paso.
- La pantalla no se apaga (Wake Lock API; si no está disponible, aviso).
- Paso con duración: botón "Iniciar timer". Varios timers a la vez en una barra fija inferior con nombre y tiempo restante; tocar uno lleva a su paso.
- Rango (3–5 min): aviso suave a los 3 ("Fijate cómo va") y alarma a los 5.
- Alarma con sonido y vibración; los timers siguen aunque cambie de paso.
- Si cierro la app, al volver retomo paso, tachados y timers (recalculados con la hora real).
- Al terminar: "¿Cómo te salió?" (CU13).

**Solución**
- `CookingSession` con patrón State (`PreparingState`, `OnStepState`, `FinishedState`). Snapshot guardado en Dexie en cada cambio.
- `Timer` con estados (`Running`, `Paused`, `MinReached`, `Done`) basado en timestamps de inicio, no en contadores (para sobrevivir a la app en segundo plano). `TimerListener` (Observer) para la barra, sonido y vibración.
- Notificación del sistema al terminar un timer si el usuario dio permiso; si no, solo sonido y vibración con la app abierta.
- `WakeLockAdapter` (Adapter).

### CU12 · Escalar receta

**Criterios**
- Por porciones: de 4 a 6 multiplica todo por 1,5.
- Por molde redondo: factor = (diámetro nuevo / diámetro original)².
- Por molde rectangular: factor = área nueva / área original. De redondo a rectangular: área del círculo π·r² contra largo × ancho.
- Por ingrediente limitante: factor = disponible / cantidad original (en la misma unidad).
- "A gusto" no se escala. Unidades enteras (`UNIT`) se redondean a la media unidad más cercana, mínimo 0,5. Gramos y mililitros se redondean a enteros; tazas y cucharas a cuartos.
- Las recetas base se escalan con el mismo factor.
- Conversión tazas/cucharas ↔ gramos con `density_g_per_ml`: 1 taza = 240 ml, 1 cda = 15 ml, 1 cdita = 5 ml. Sin densidad, no se convierte.
- Escalar no modifica la receta guardada; es una vista.

**Solución**: `ScalingStrategy` (Strategy) con 4 implementaciones; `Recipe.scale(strategy)` devuelve `ScaledRecipe`; `Quantity.scale()` y `Quantity.convertTo()` (Experto); `IngredientComponent.scaled()` recorre recetas base (Composite). Lógica idéntica en frontend y backend, con los mismos casos de test (§11).

### CU13 · Bitácora

**Criterios**: después de cocinar guardo fecha, puntaje 1–5, nota y "para la próxima". En la ficha veo el último "para la próxima" y el historial. Es privada: los colaboradores no la ven.

**Solución**: `COOK_LOG_ENTRIES` filtrado siempre por `user_id` del usuario autenticado.

### CU14 · Lista de compras

**Criterios**
- Elijo recetas y porciones; se arma la lista con los ingredientes de las recetas base incluidos.
- Suma cantidades con unidades compatibles (g con kg; ml con l; tazas con ml si hay densidad). Si no son compatibles, quedan en renglones separados.
- Los "a gusto" aparecen una vez, sin cantidad.
- Tachar, agregar a mano, editar y borrar. Funciona sin internet.

**Solución**: `ShoppingListGenerator` usa `IngredientComponent.flatten(factor)` (Composite) y agrupa por `ingredient_id` + dimensión de unidad (masa, volumen, unidades).

### CU15 · Mis comercios

**Criterios**: cargo comercios con nombre y qué categorías compro en cada uno, en el orden en que recorro el local. La lista se divide por comercio y en ese orden; lo que no tiene comercio va en "Otros".

**Solución**: `STORES` + `STORE_CATEGORIES`; cada ítem toma el comercio según la `store_category` del ingrediente. Categorías fijas: verdulería, carnicería, pescadería, lácteos, almacén, panadería, congelados, bebidas, limpieza, otros.

### CU16 · Enviar lista por WhatsApp

**Criterios**: botón "Enviar" que comparte la lista como texto: título, cada comercio como encabezado y los ítems sin tachar con cantidad.

**Solución**: `ShoppingList.toShareText()`; `ShareAdapter` usa Web Share API y, si no existe, abre `https://wa.me/?text=` con el texto codificado.

### CU17 · Compartir por link

**Criterios**
- Genero un link de solo lectura para una receta, sección o recetario completo. Lo puedo desactivar.
- Quien lo abre ve las recetas sin cuenta, con botón "Guardar en mi recetario" (pide iniciar sesión y hace una copia, CU08).
- Un link desactivado muestra "Este link ya no está disponible".

**Solución**: `SHARE_LINKS` con token aleatorio de 32 bytes (Base64 URL). Endpoint público `GET /api/v1/shared/{token}` que no expone emails, bitácora ni IDs internos de otros usuarios. Ruta del frontend `/s/{token}`.

### CU18 · Exportar a PDF o Word

**Criterios**: receta, sección o recetario completo; estilos rústico, minimalista u hogareño; el recetario completo trae portada e índice; funciona sin internet.

**Solución**: en el frontend con `RecipeExporter` (Template Method) → `PdfExporter` (`pdfmake`) y `WordExporter` (`docx`); `ExporterFactory` (Factory Method); `ExportStyle` define fuentes, colores y textura de cada estilo. Las fuentes se incluyen en el bundle para que funcione offline.

### CU19 · Invitar colaboradores

**Criterios**
- El dueño invita por email con rol **lector** (solo ve) o **editor** (crea, edita y borra recetas y secciones; no puede borrar el recetario ni gestionar colaboradores).
- La invitación vence en 7 días. Si el email no tiene cuenta, se registra desde el link y queda agregado.
- El dueño cambia roles o quita colaboradores. Un colaborador puede salir del recetario.
- Las recetas heredan los permisos del recetario.

**Solución**: `INVITATIONS` + `COLLABORATORS`; `Cookbook.roleOf(user)`; `AuthorizationService` resuelve el rol en cada operación. El recetario compartido aparece en "Compartidos conmigo".

### CU20 · Exportar e importar respaldo

**Criterios**: descargo un JSON con todos mis recetarios, recetas, fotos (como URLs), bitácora, listas y comercios. Puedo importarlo en otra cuenta: se crean copias nuevas sin pisar nada.

**Solución**: `GET /api/v1/backup` y `POST /api/v1/backup`; formato con `schemaVersion: 1`; importación en una transacción con IDs nuevos.

### CU21 · Sincronizar

**Criterios**: todo cambio sin internet se guarda y se sube al volver la señal, en orden. Si la misma entidad cambió en otro dispositivo, gana el último cambio y aviso "Esta receta se actualizó desde otro dispositivo". Un indicador muestra cambios pendientes.

**Solución**: ver §8.

---

## 7. API REST

Base: `/api/v1`. JSON. Autenticación con `Authorization: Bearer <access>` salvo donde se indica.

| Método y ruta | Caso de uso |
|---|---|
| `POST /auth/register` · `POST /auth/login` · `POST /auth/refresh` · `POST /auth/logout` | CU01 (públicos) |
| `POST /auth/password-reset` · `POST /auth/password-reset/confirm` | CU01 (públicos) |
| `GET /me/profile` · `PUT /me/profile` | CU02 |
| `GET /cookbooks` (propios y compartidos) · `POST /cookbooks` · `PATCH /cookbooks/{id}` · `DELETE /cookbooks/{id}` | CU09 |
| `POST /cookbooks/{id}/sections` · `PATCH /sections/{id}` · `DELETE /sections/{id}` · `PUT /cookbooks/{id}/sections/order` | CU09 |
| `GET /cookbooks/{id}/recipes?updatedSince=` | CU10, CU21 |
| `GET /recipes/{id}` · `POST /recipes` · `PUT /recipes/{id}` · `DELETE /recipes/{id}?force=` | CU03–CU05 |
| `POST /recipes/{id}/copy` · `POST /shortcuts` · `DELETE /shortcuts/{id}` | CU08 |
| `GET /official/recipes` | CU08 |
| `POST /import/text` · `POST /import/link` · `POST /import/word` (multipart) → devuelven borradores | CU03, CU06, CU07 |
| `POST /photos` (multipart, máx. 5 MB, JPEG/PNG/WebP) | CU03 |
| `GET /ingredients?q=` · `POST /ingredients` | CU03 |
| `GET /recipes/{id}/cook-log` · `POST /recipes/{id}/cook-log` | CU13 |
| `GET /shopping-lists` · `POST /shopping-lists/generate` · `PUT /shopping-lists/{id}` | CU14 |
| `GET /stores` · `PUT /stores` | CU15 |
| `POST /share-links` · `PATCH /share-links/{id}` · `GET /shared/{token}` (público) | CU17 |
| `POST /cookbooks/{id}/invitations` · `POST /invitations/{token}/accept` · `PATCH /cookbooks/{id}/collaborators/{userId}` · `DELETE /cookbooks/{id}/collaborators/{userId}` | CU19 |
| `GET /backup` · `POST /backup` | CU20 |
| `POST /sync` | CU21 |

---

## 8. Funcionamiento sin internet y sincronización

**En el celular (Dexie)** se guardan: recetarios propios y compartidos, secciones, recetas con pasos e ingredientes, catálogo de ingredientes usado, bitácora, listas, comercios, perfil, sesión de cocina y la cola de sincronización.

**Escritura**
1. El repositorio escribe en Dexie (la UI se actualiza al instante).
2. Crea un `SyncCommand` con `operationId` (UUID), entidad, `id`, `baseVersion` y datos, y lo pone en `SyncQueue`.
3. Si hay conexión, `SyncQueue.flush()` envía los comandos en orden a `POST /sync` en lotes de hasta 50.

**Servidor (`POST /sync`)**
- Por cada comando: si `operationId` ya está en `SYNC_OPERATIONS`, lo ignora (idempotencia).
- Verifica permisos con `AuthorizationService`.
- Si `baseVersion` = versión actual: aplica y suma 1 a `version`.
- Si no coincide: **gana el último cambio** (aplica igual), suma 1 a `version` y responde `conflict: true` para esa entidad.
- Responde el estado final de cada entidad; el cliente lo guarda en Dexie y, si hubo conflicto, muestra el aviso.

**Lectura**
- Al abrir la app y cada 5 minutos con conexión: `GET /cookbooks/{id}/recipes?updatedSince=<última sync>`.
- Las fotos se guardan en la caché del service worker al verlas por primera vez.

**Service worker**: precache de la app (Workbox), `NetworkFirst` para la API con fallback a Dexie, `CacheFirst` para fotos.

---

## 9. Seguridad

- **Autorización en cada operación** vía `AuthorizationService`: dueño, editor o lector según el recetario; acceso directo y links con solo lectura; recetario oficial solo lectura.
- **Cada endpoint tiene un test de integración donde otro usuario recibe 404** (no 403, para no revelar que existe).
- Validación de entrada con esquemas zod en todas las rutas; tamaños máximos de texto (nombre 120, paso 2000, nota 2000).
- Archivos: validar tipo real (bytes iniciales), tamaño máximo, renombrar con UUID, sin servir el original sin procesar.
- Protección SSRF en CU06 (§6).
- CORS solo para el dominio del frontend. Encabezados: CSP, `X-Content-Type-Options`, `Referrer-Policy`, HSTS.
- Límite de requests: login, registro, recuperación e importación.
- Secretos solo en variables de entorno; `.env.example` documentado; nada de secretos en el repo.
- Alérgenos (datos de salud) fuera de logs y de cualquier herramienta de monitoreo.

---

## 10. Interfaz

- **Primero celular:** diseño para 360 × 740 px, una mano, navegación inferior con 4 secciones: **Recetas**, **Cocinar** (última receta en curso), **Compras**, **Perfil**.
- Botones de 48 px de alto mínimo; textos base 16 px escalables; contraste WCAG AA.
- Pantallas: Inicio/Recetario, Ficha de receta, Formulario de receta, Pegar texto, Dictado guiado, Revisión de importación, Modo cocina, Escalar, Bitácora, Lista de compras, Mis comercios, Compartir, Colaboradores, Colección base, Perfil, Login/Registro, Vista pública de link, Instalá la app.
- **Landing de instalación** (ruta `/`, feature `install`): presenta la app y la instala en el celular o la computadora. Si el navegador ofrece el diálogo nativo (`beforeinstallprompt`: Chrome, Edge, Samsung Internet; Android y escritorio) muestra el botón "Instalar Recetario". Si no, muestra instrucciones según el dispositivo: iPhone/iPad (Compartir → Agregar a inicio), Safari en Mac (Archivo → Agregar al Dock), Android (menú ⋮ → Instalar app), Chrome/Edge de escritorio (ícono de instalar en la barra de direcciones) o, si el navegador no permite instalar (Firefox de escritorio), sugiere Chrome o Edge. Si la app ya está instalada, ofrece "Abrir mi recetario". Siempre hay un botón "Usar en el navegador". La app instalada arranca en `/recetas/` (`start_url` del manifiesto), no en la landing.
- Textos en español rioplatense con voseo ("Guardá", "Elegí"), todos en `frontend/src/i18n/es-AR.ts`.
- Aviso fijo en la ficha: "La información de alérgenos depende de lo que cargó el autor. Revisá siempre las etiquetas."
- Estilos de exportación: **rústico** (serif, terracota y oliva, textura de papel), **minimalista** (sans serif, blanco y negro con un acento), **hogareño** (títulos manuscritos, crema y pasteles).

---

## 11. Tests obligatorios

| Área | Casos mínimos |
|---|---|
| Tiempos | Solo PREP; PREP + WAIT; rango (usa máximo); WAIT = 0 oculta espera |
| Parser | 15 recetas de ejemplo con formatos distintos: con y sin encabezados, fracciones, "a gusto", coma decimal, rangos de tiempo |
| Escalado | Cada estrategia; redondeos por unidad; "a gusto" sin cambios; receta base escalada |
| Conversión | Taza ↔ gramos con y sin densidad |
| Composite | Alérgenos heredados; detección de ciclos |
| Lista de compras | Suma g + kg; unidades incompatibles separadas; recetas base incluidas; agrupación por comercio |
| Sincronización | Idempotencia; conflicto de versión; orden de los comandos |
| Permisos | Por cada endpoint: dueño ✓, editor según corresponda, lector solo lectura, otro usuario 404, link desactivado 404 |
| Importación | JSON-LD simple, dentro de `@graph`, sin receta; SSRF con IP privada y redirección a IP privada; Word con 3 recetas |
| E2E (Playwright, 360 px) | Crear receta y cocinarla con timer; armar lista y compartir; crear receta sin conexión y verla sincronizada; compartir por link y abrirlo sin cuenta |

Los casos de tiempos, parser, escalado, conversión, Composite y lista de compras se testean en `packages/domain`, que es el único lugar donde está esa lógica. Frontend y backend la importan, así que calculan igual por construcción.

---

## 12. Reglas para el agente

1. **Antes de cada funcionalidad**, presentá un plan corto (archivos, clases, tests) y esperá aprobación.
2. Trabajá **un caso de uso por vez**, en este orden: CU03 → CU04 → CU05 → CU11 → CU12 → CU01 → CU21 → CU09 → CU10 → CU13 → CU14 → CU15 → CU16 → CU02 → CU08 → CU06 → CU07 → CU17 → CU18 → CU19 → CU20.
   - **Por qué:** primero lo central (cargar, cocinar y escalar) funcionando 100 % local en el celular, en "modo local" sin cuenta, con la cola de sincronización (`SyncQueue`) acumulando cambios desde CU03. Después cuenta (CU01) y sincronización (CU21) juntas, antes de sumar más entidades, para no rehacer la capa de datos.
3. Escribí primero los tests de los criterios de aceptación; después el código.
4. Al terminar cada caso de uso: `npm run check` en verde (lint, tipos, tests y build); proponé el mensaje de commit **en español** con Conventional Commits (tipo y alcance en inglés, descripción en español: `feat(recipes): escalar por molde (CU12)`) y un resumen de qué probar en el celular. **Los commits y los push los hace Pedro**, nunca el agente.
5. **Código en inglés, textos de la interfaz en español.** Nombres: Recetario `Cookbook`, Sección `Section`, Receta `Recipe`, Paso `Step`, Ingrediente `Ingredient`, Consejo `Tip`, Bitácora `CookLog`, Lista de compras `ShoppingList`, Comercio `Store`, Colaborador `Collaborator`, Acceso directo `Shortcut`, Link compartido `ShareLink`.
6. Dependencias nuevas, cambios de stack, de estructura o de modelo de datos: preguntá antes.
7. Prohibido: funciones fuera de este documento, IA, videos, desactivar lint o tests, borrar tests para que pasen, editar migraciones aplicadas (siempre una nueva), `any` en TypeScript, secretos en el código.
8. Si algo es ambiguo o este documento tiene un error, frená y preguntá con 2 opciones.

---

## 13. Decisiones tomadas durante la implementación

Registro de lo que la especificación no fijaba o que se ajustó al implementar.

| Tema | Decisión |
|---|---|
| Recuperar contraseña | Token firmado (JWT de 1 h) atado a la huella del hash de la contraseña actual: sirve una sola vez y no necesita tabla nueva. |
| Refresh token | Rotación en cada uso; si llega uno ya revocado (reuso), se revocan todos los del usuario. |
| Tags | Lista fija en `@recetario/domain` con id estable de texto (`dish-postre`), igual en frontend y backend. |
| Catálogo global | Ingredientes base en `@recetario/domain` con UUID v5 fijos; el backend los siembra al arrancar. |
| Unidad de sincronización | La receta completa (pasos, ingredientes, tags, consejos) viaja como un solo agregado. |
| Cola offline | Compacta: a lo sumo un comando pendiente por entidad, con la versión base original (evita conflictos falsos al editar dos veces sin señal). |
| Borrados remotos | `GET /cookbooks/{id}/recipes` devuelve también `ids` vigentes; el celular borra lo que ya no está. |
| Modo local → cuenta | Al registrarse se usa el mismo ID del recetario local; al ingresar en otro dispositivo, las recetas locales se mueven al recetario de la cuenta. |
| Redondeos sin especificar | kg y l a centésimos; pizcas como unidades (medias, mínimo 0,5). |
| Recetas base en escalado y compras | Si el renglón está en unidades, multiplica las tandas; si la base tiene rinde en la misma unidad, cantidad ÷ rinde; si no, 1 tanda. |
| Pasos con varias duraciones | El parser las suma ("Batir 2 min y luego 3 min" = 5 min). |
| Encabezados del parser | Además de los de §6 se aceptan "Modo de preparación" e "Instrucciones". |
| Base de datos en desarrollo y tests | PGlite (PostgreSQL real en WASM); en producción PostgreSQL vía `DATABASE_URL`. |
| Fotos | `POST /photos` valida el tipo real por bytes, re-codifica a WebP (máx. 1600 px) con `sharp` —eso descarta EXIF y ubicación GPS— y guarda en la base (`bytea`), así no hace falta un disco ni un servicio aparte. `GET /photos/{id}` es público (las `<img>` no mandan token; el ID es un UUID aleatorio). Subir requiere cuenta y conexión: no hay cola offline de fotos. |
| Datos personales y secciones | Viajan por la misma `POST /sync` (entidades `SECTION`, `PROFILE`, `COOK_LOG`, `SHOPPING_LIST`, `STORES`, `SHORTCUT`) en vez de endpoints REST sueltos: una sola cola offline e idempotencia para todo. Se bajan con `GET /me/data`. Las listas tienen versión; el resto gana el último cambio. Los comercios se mandan enteros (con su orden). |
| Colección base | El recetario oficial aparece en `GET /cookbooks` como lector para todos: se sincroniza como cualquier otro y funciona sin internet. Se carga al arrancar desde `backend/seed/official-recipes.json`; es idempotente y no pisa recetas ya cargadas (para cambiar una, nuevo ID). |
| Ingredientes en recetarios compartidos | Un colaborador ve y puede usar los ingredientes propios del dueño que ya están en recetas de ese recetario (alérgenos y edición). |
| Compartir por link | Lo puede crear quien puede editar el recetario. Si esa persona pierde el permiso, el link deja de andar. Al guardar una copia desde un link se copian también las recetas base y los ingredientes propios de la otra persona (como propios, con ID nuevo), sin "Basada en" porque la original no es visible. |
| Invitaciones | El token viaja solo en el email (se guarda el hash). El dueño también recibe el link para mandarlo por WhatsApp: solo sirve con la cuenta del email invitado. |
| Respaldo (CU20) | Se hace en el celular (export/import de lo que hay en Dexie) en vez de `GET/POST /backup`: funciona sin internet y sin cuenta; lo importado entra por la cola de sincronización como copias con ID nuevo. |
| Importar desde link | Si la página no trae tiempos por paso, `prepTime` se asigna al primer paso y `cookTime` al último. La foto se baja con la misma protección SSRF y se guarda como foto propia. Solo puertos 80/443. |
| Lista sin comercios | Si el usuario no cargó comercios, la lista se agrupa por categoría en el orden típico del súper. |

