// Load apps/server/.env if present (Node 20.12+). Hosting providers set real env vars instead.
try {
  process.loadEnvFile?.();
} catch {
  /* no .env file */
}

const env = process.env;

export const isProd = env.NODE_ENV === 'production';

export const config = {
  port: Number(env.PORT ?? 4000),
  /** Comma-separated list of allowed web origins, or "*" (dev only). */
  webOrigins: (env.WEB_ORIGIN ?? '*').split(',').map((s) => s.trim()).filter(Boolean),
  tokenSecret: env.TOKEN_SECRET ?? 'dev-only-secret-change-me',
  supabaseUrl: env.SUPABASE_URL ?? '',
  supabaseServiceKey: env.SUPABASE_SERVICE_ROLE_KEY ?? '',
  dataDir: env.DATA_DIR ?? './data',
};

if (isProd && !env.TOKEN_SECRET) {
  throw new Error('TOKEN_SECRET must be set in production (any long random string).');
}

export const corsOrigin = config.webOrigins.includes('*') ? true : config.webOrigins;
