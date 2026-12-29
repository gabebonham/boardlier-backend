// DATABASE_URL vem do global-setup.
Object.assign(process.env, {
  JWT_SECRET: 'segredo-so-para-testes',
  JWT_EXPIRES_IN: '30d',
  JWT_ISSUER: 'boardlier',
  JWT_AUDIENCE: 'boardlier-app',
  CRON_SECRET: 'cron-so-para-testes',
  CORS_ORIGINS: 'http://localhost:4200',
});
