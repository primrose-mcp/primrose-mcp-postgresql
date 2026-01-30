/**
 * Environment Bindings
 *
 * Type definitions for Cloudflare Worker environment variables and bindings.
 *
 * MULTI-TENANT ARCHITECTURE:
 * This server supports multiple tenants. PostgreSQL connection details
 * are passed via request headers, NOT stored in wrangler secrets.
 * This allows a single server instance to serve multiple customers.
 *
 * Request Headers:
 * - X-Postgres-Connection-String: Full PostgreSQL connection string
 * OR individual components:
 * - X-Postgres-Host: Database host
 * - X-Postgres-Port: Database port (default: 5432)
 * - X-Postgres-Database: Database name
 * - X-Postgres-User: Database user
 * - X-Postgres-Password: Database password
 * - X-Postgres-SSL: Enable SSL (true/false)
 */

// =============================================================================
// Tenant Credentials (parsed from request headers)
// =============================================================================

export interface PostgresCredentials {
  /** Full connection string (from X-Postgres-Connection-String header) */
  connectionString?: string;

  /** Database host (from X-Postgres-Host header) */
  host?: string;

  /** Database port (from X-Postgres-Port header) */
  port?: number;

  /** Database name (from X-Postgres-Database header) */
  database?: string;

  /** Database user (from X-Postgres-User header) */
  user?: string;

  /** Database password (from X-Postgres-Password header) */
  password?: string;

  /** Enable SSL (from X-Postgres-SSL header) */
  ssl?: boolean;
}

/**
 * Parse PostgreSQL credentials from request headers
 */
export function parsePostgresCredentials(request: Request): PostgresCredentials {
  const headers = request.headers;

  const portStr = headers.get('X-Postgres-Port');
  const sslStr = headers.get('X-Postgres-SSL');

  return {
    connectionString: headers.get('X-Postgres-Connection-String') || undefined,
    host: headers.get('X-Postgres-Host') || undefined,
    port: portStr ? parseInt(portStr, 10) : undefined,
    database: headers.get('X-Postgres-Database') || undefined,
    user: headers.get('X-Postgres-User') || undefined,
    password: headers.get('X-Postgres-Password') || undefined,
    ssl: sslStr ? sslStr.toLowerCase() === 'true' : undefined,
  };
}

/**
 * Validate that required credentials are present
 */
export function validateCredentials(credentials: PostgresCredentials): void {
  // If connection string is provided, that's all we need
  if (credentials.connectionString) {
    return;
  }

  // Otherwise, we need host, database, user, and password
  const missing: string[] = [];

  if (!credentials.host) missing.push('X-Postgres-Host');
  if (!credentials.database) missing.push('X-Postgres-Database');
  if (!credentials.user) missing.push('X-Postgres-User');
  if (!credentials.password) missing.push('X-Postgres-Password');

  if (missing.length > 0) {
    throw new Error(
      `Missing credentials. Provide X-Postgres-Connection-String header OR all of: ${missing.join(', ')}`
    );
  }
}

/**
 * Build a connection string from individual credentials
 */
export function buildConnectionString(credentials: PostgresCredentials): string {
  if (credentials.connectionString) {
    return credentials.connectionString;
  }

  const port = credentials.port || 5432;
  const ssl = credentials.ssl !== false ? 'require' : 'disable';

  // URL encode password to handle special characters
  const encodedPassword = encodeURIComponent(credentials.password || '');

  return `postgresql://${credentials.user}:${encodedPassword}@${credentials.host}:${port}/${credentials.database}?sslmode=${ssl}`;
}

// =============================================================================
// Environment Configuration (from wrangler.jsonc vars and bindings)
// =============================================================================

export interface Env {
  // ===========================================================================
  // Environment Variables (from wrangler.jsonc vars)
  // ===========================================================================

  /** Maximum character limit for responses */
  CHARACTER_LIMIT: string;

  /** Default page size for list operations */
  DEFAULT_PAGE_SIZE: string;

  /** Maximum page size allowed */
  MAX_PAGE_SIZE: string;

  /** Query timeout in milliseconds */
  QUERY_TIMEOUT_MS: string;

  // ===========================================================================
  // Bindings (optional)
  // ===========================================================================

  /** Cloudflare AI binding (optional) */
  AI?: Ai;
}

// ===========================================================================
// Helper Functions
// ===========================================================================

/**
 * Get a numeric environment value with a default
 */
export function getEnvNumber(env: Env, key: keyof Env, defaultValue: number): number {
  const value = env[key];
  if (typeof value === 'string') {
    const parsed = parseInt(value, 10);
    return Number.isNaN(parsed) ? defaultValue : parsed;
  }
  return defaultValue;
}

/**
 * Get the character limit from environment
 */
export function getCharacterLimit(env: Env): number {
  return getEnvNumber(env, 'CHARACTER_LIMIT', 50000);
}

/**
 * Get the default page size from environment
 */
export function getDefaultPageSize(env: Env): number {
  return getEnvNumber(env, 'DEFAULT_PAGE_SIZE', 100);
}

/**
 * Get the maximum page size from environment
 */
export function getMaxPageSize(env: Env): number {
  return getEnvNumber(env, 'MAX_PAGE_SIZE', 1000);
}

/**
 * Get the query timeout from environment
 */
export function getQueryTimeout(env: Env): number {
  return getEnvNumber(env, 'QUERY_TIMEOUT_MS', 30000);
}
