import { buildApp } from './app.ts';
import { loadConfig } from './shared/config/config.ts';

const config = loadConfig();
const app = buildApp(config);

try {
  await app.listen({ port: config.PORT, host: config.HOST });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
