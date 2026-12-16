// Server-only environment configuration loader.
// Never import this module from frontend React code.

if (typeof (globalThis as { window?: unknown }).window !== 'undefined') {
  throw new Error('Server environment module must never be executed in the browser.');
}

export interface ServerConfig {
  paystackSecretKey: string;
  paystackWebhookSecrets: string[];
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  supabaseStorageBucket: string;
  resendApiKey: string;
  resendFromEmail: string;
  allowedOrigins: string[];
  downloadTokenSecret: string;
  adminApiSecret: string;
  adminTotpSecret: string;
  turnstileSecretKey: string;
  openrouterApiKey: string;
  openrouterModel: string;
}

export function getServerConfig(): ServerConfig {
  const paystackSecretKey = (process.env.PAYSTACK_SECRET_KEY || '').trim();
  // Modern Paystack-Signature uses dedicated webhook signing secrets (whsec_...)
  // kept strictly separate from PAYSTACK_SECRET_KEY (used only for API calls & legacy X-Paystack-Signature).
  const webhookSecrets = [
    process.env.PAYSTACK_WEBHOOK_SECRET || '',
    process.env.PAYSTACK_WEBHOOK_SECRET_PREVIOUS || '',
  ]
    .map((s) => s.trim())
    .filter(Boolean);

  const allowedOrigins = (process.env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  return {
    paystackSecretKey,
    paystackWebhookSecrets: webhookSecrets,
    supabaseUrl: (process.env.SUPABASE_URL || '').trim(),
    supabaseServiceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
    supabaseStorageBucket: (process.env.SUPABASE_STORAGE_BUCKET || 'ebooks').trim(),
    resendApiKey: (process.env.RESEND_API_KEY || '').trim(),
    resendFromEmail: (process.env.RESEND_FROM_EMAIL || '').trim(),
    allowedOrigins,
    downloadTokenSecret: (process.env.DOWNLOAD_TOKEN_SECRET || '').trim(),
    adminApiSecret: (process.env.ADMIN_API_SECRET || '').trim(),
    adminTotpSecret: (process.env.ADMIN_TOTP_SECRET || '').trim(),
    turnstileSecretKey: (process.env.TURNSTILE_SECRET_KEY || '').trim(),
    openrouterApiKey: (process.env.OPENROUTER_API_KEY || '').trim(),
    openrouterModel: (process.env.OPENROUTER_MODEL || '').trim(),
  };
}

export function requireEnvValue(value: string, logicalName: string): string {
  if (!value) {
    // Never include actual secret values or raw env dumps in error messages.
    throw new Error(`Missing required server configuration: ${logicalName}`);
  }
  return value;
}

