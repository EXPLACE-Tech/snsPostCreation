import { buildApp } from './app.js';

const PORT = Number(process.env.PORT) || 3001;
const app = buildApp({
  schedulerEnabled: true,
  authEnabled: true,
  anthropicApiKey: process.env.ANTHROPIC_API_KEY,
});

app.listen({ port: PORT, host: '0.0.0.0' }, (err, address) => {
  if (err) {
    app.log.error(err);
    process.exit(1);
  }
  app.log.info(`Server listening on ${address}`);
});
