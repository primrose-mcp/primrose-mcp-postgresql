/**
 * Error Handling Utilities
 *
 * Custom error classes and error handling helpers for PostgreSQL operations.
 */

/**
 * Base PostgreSQL API error
 */
export class PostgresError extends Error {
  public statusCode?: number;
  public code: string;
  public retryable: boolean;
  public sqlState?: string;

  constructor(
    message: string,
    statusCode?: number,
    code?: string,
    retryable = false,
    sqlState?: string
  ) {
    super(message);
    this.name = 'PostgresError';
    this.statusCode = statusCode;
    this.code = code || 'POSTGRES_ERROR';
    this.retryable = retryable;
    this.sqlState = sqlState;
  }
}

/**
 * Connection error
 */
export class ConnectionError extends PostgresError {
  constructor(message: string) {
    super(message, 503, 'CONNECTION_FAILED', true);
    this.name = 'ConnectionError';
  }
}

/**
 * Authentication error
 */
export class AuthenticationError extends PostgresError {
  constructor(message: string) {
    super(message, 401, 'AUTHENTICATION_FAILED', false);
    this.name = 'AuthenticationError';
  }
}

/**
 * Query error
 */
export class QueryError extends PostgresError {
  public query?: string;
  public position?: number;

  constructor(message: string, sqlState?: string, query?: string, position?: number) {
    super(message, 400, 'QUERY_ERROR', false, sqlState);
    this.name = 'QueryError';
    this.query = query;
    this.position = position;
  }
}

/**
 * Permission denied error
 */
export class PermissionError extends PostgresError {
  constructor(message: string) {
    super(message, 403, 'PERMISSION_DENIED', false);
    this.name = 'PermissionError';
  }
}

/**
 * Not found error
 */
export class NotFoundError extends PostgresError {
  constructor(entityType: string, identifier: string) {
    super(`${entityType} '${identifier}' not found`, 404, 'NOT_FOUND', false);
    this.name = 'NotFoundError';
  }
}

/**
 * Timeout error
 */
export class TimeoutError extends PostgresError {
  constructor(message: string) {
    super(message, 504, 'QUERY_TIMEOUT', true);
    this.name = 'TimeoutError';
  }
}

/**
 * Validation error
 */
export class ValidationError extends PostgresError {
  public details: Record<string, string[]>;

  constructor(message: string, details: Record<string, string[]> = {}) {
    super(message, 400, 'VALIDATION_ERROR', false);
    this.name = 'ValidationError';
    this.details = details;
  }
}

/**
 * Check if an error is retryable
 */
export function isRetryableError(error: unknown): boolean {
  if (error instanceof PostgresError) {
    return error.retryable;
  }
  if (error instanceof Error) {
    // Network errors are typically retryable
    return (
      error.message.includes('network') ||
      error.message.includes('timeout') ||
      error.message.includes('ECONNRESET') ||
      error.message.includes('ETIMEDOUT')
    );
  }
  return false;
}

/**
 * Format an error for logging
 */
export function formatErrorForLogging(error: unknown): Record<string, unknown> {
  if (error instanceof PostgresError) {
    return {
      name: error.name,
      message: error.message,
      code: error.code,
      statusCode: error.statusCode,
      retryable: error.retryable,
      sqlState: error.sqlState,
      ...(error instanceof QueryError && {
        query: error.query,
        position: error.position,
      }),
      ...(error instanceof ValidationError && { details: error.details }),
    };
  }
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
    };
  }
  return { error: String(error) };
}

/**
 * Convert a database error to our error types
 */
export function convertDatabaseError(error: unknown): PostgresError {
  if (error instanceof PostgresError) {
    return error;
  }

  const err = error as {
    code?: string;
    message?: string;
    sqlState?: string;
    position?: string;
    query?: string;
  };

  // PostgreSQL error codes
  // https://www.postgresql.org/docs/current/errcodes-appendix.html
  const sqlState = err.code || err.sqlState;
  const message = err.message || 'Unknown database error';

  // Connection errors (Class 08)
  if (sqlState?.startsWith('08') || message.includes('connection')) {
    return new ConnectionError(message);
  }

  // Authentication errors (Class 28)
  if (sqlState?.startsWith('28') || message.includes('authentication')) {
    return new AuthenticationError(message);
  }

  // Insufficient privilege (Class 42501)
  if (sqlState === '42501' || message.includes('permission denied')) {
    return new PermissionError(message);
  }

  // Query cancelled / timeout
  if (sqlState === '57014' || message.includes('timeout')) {
    return new TimeoutError(message);
  }

  // Syntax errors, undefined table/column (Class 42)
  if (sqlState?.startsWith('42')) {
    return new QueryError(
      message,
      sqlState,
      err.query,
      err.position ? parseInt(err.position, 10) : undefined
    );
  }

  // Default to generic query error
  return new QueryError(message, sqlState, err.query);
}
