import { buildApp } from './app.ts';
import { loadConfig } from './shared/config/config.ts';
import { openDatabase } from './shared/infrastructure/database.ts';

const config = loadConfig();
const database = await openDatabase({ url: config.DATABASE_URL, pgliteDir: config.PGLITE_DIR });
const app = buildApp(config, { db: database.db });
app.addHook('onClose', () => database.close());

try {
  await app.listen({ port: config.PORT, host: config.HOST });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
