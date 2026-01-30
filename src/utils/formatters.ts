/**
 * Response Formatting Utilities
 *
 * Helpers for formatting tool responses in JSON, Markdown, or table format.
 */

import type {
  ColumnInfo,
  ConstraintInfo,
  ExtensionInfo,
  ForeignKeyInfo,
  FunctionInfo,
  IndexInfo,
  PaginatedResponse,
  QueryResult,
  ResponseFormat,
  SchemaInfo,
  TableInfo,
  TableStats,
} from '../types/entities.js';
import { PostgresError, formatErrorForLogging } from './errors.js';

/**
 * MCP tool response type
 */
export interface ToolResponse {
  [key: string]: unknown;
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
}

/**
 * Format a successful response
 */
export function formatResponse(
  data: unknown,
  format: ResponseFormat,
  entityType: string
): ToolResponse {
  if (format === 'markdown') {
    return {
      content: [{ type: 'text', text: formatAsMarkdown(data, entityType) }],
    };
  }
  if (format === 'table') {
    return {
      content: [{ type: 'text', text: formatAsTable(data) }],
    };
  }
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
  };
}

/**
 * Format a query result response
 */
export function formatQueryResult(result: QueryResult, format: ResponseFormat): ToolResponse {
  if (format === 'markdown') {
    return {
      content: [{ type: 'text', text: formatQueryAsMarkdown(result) }],
    };
  }
  if (format === 'table') {
    return {
      content: [{ type: 'text', text: formatQueryAsTable(result) }],
    };
  }
  return {
    content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
  };
}

/**
 * Format an error response
 */
export function formatError(error: unknown): ToolResponse {
  const errorInfo = formatErrorForLogging(error);

  let message: string;
  if (error instanceof PostgresError) {
    message = `Error: ${error.message}`;
    if (error.sqlState) {
      message += ` (SQLSTATE: ${error.sqlState})`;
    }
    if (error.retryable) {
      message += ' (retryable)';
    }
  } else if (error instanceof Error) {
    message = `Error: ${error.message}`;
  } else {
    message = `Error: ${String(error)}`;
  }

  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify({ error: message, details: errorInfo }, null, 2),
      },
    ],
    isError: true,
  };
}

/**
 * Format data as Markdown
 */
function formatAsMarkdown(data: unknown, entityType: string): string {
  if (isPaginatedResponse(data)) {
    return formatPaginatedAsMarkdown(data, entityType);
  }

  if (Array.isArray(data)) {
    return formatArrayAsMarkdown(data, entityType);
  }

  if (typeof data === 'object' && data !== null) {
    return formatObjectAsMarkdown(data as Record<string, unknown>, entityType);
  }

  return String(data);
}

/**
 * Type guard for paginated response
 */
function isPaginatedResponse(data: unknown): data is PaginatedResponse<unknown> {
  return (
    typeof data === 'object' &&
    data !== null &&
    'items' in data &&
    Array.isArray((data as PaginatedResponse<unknown>).items)
  );
}

/**
 * Format paginated response as Markdown
 */
function formatPaginatedAsMarkdown(data: PaginatedResponse<unknown>, entityType: string): string {
  const lines: string[] = [];

  lines.push(`## ${capitalize(entityType)}`);
  lines.push('');

  if (data.total !== undefined) {
    lines.push(`**Total:** ${data.total} | **Showing:** ${data.count}`);
  } else {
    lines.push(`**Showing:** ${data.count}`);
  }

  if (data.hasMore) {
    lines.push(`**More available:** Yes (offset: ${data.nextOffset})`);
  }
  lines.push('');

  if (data.items.length === 0) {
    lines.push('_No items found._');
    return lines.join('\n');
  }

  // Format items based on entity type
  switch (entityType) {
    case 'schemas':
      lines.push(formatSchemasTable(data.items as SchemaInfo[]));
      break;
    case 'tables':
      lines.push(formatTablesTable(data.items as TableInfo[]));
      break;
    case 'columns':
      lines.push(formatColumnsTable(data.items as ColumnInfo[]));
      break;
    case 'indexes':
      lines.push(formatIndexesTable(data.items as IndexInfo[]));
      break;
    case 'constraints':
      lines.push(formatConstraintsTable(data.items as ConstraintInfo[]));
      break;
    case 'foreign_keys':
      lines.push(formatForeignKeysTable(data.items as ForeignKeyInfo[]));
      break;
    case 'extensions':
      lines.push(formatExtensionsTable(data.items as ExtensionInfo[]));
      break;
    case 'functions':
      lines.push(formatFunctionsTable(data.items as FunctionInfo[]));
      break;
    default:
      lines.push(formatGenericTable(data.items));
  }

  return lines.join('\n');
}

/**
 * Format schemas as Markdown table
 */
function formatSchemasTable(schemas: SchemaInfo[]): string {
  const lines: string[] = [];
  lines.push('| Schema | Owner |');
  lines.push('|--------|-------|');

  for (const schema of schemas) {
    lines.push(`| ${schema.schema_name} | ${schema.owner} |`);
  }

  return lines.join('\n');
}

/**
 * Format tables as Markdown table
 */
function formatTablesTable(tables: TableInfo[]): string {
  const lines: string[] = [];
  lines.push('| Schema | Table | Type | Rows (est.) | Size |');
  lines.push('|--------|-------|------|-------------|------|');

  for (const table of tables) {
    lines.push(
      `| ${table.schema_name} | ${table.table_name} | ${table.table_type} | ${formatNumber(table.row_estimate)} | ${table.total_size} |`
    );
  }

  return lines.join('\n');
}

/**
 * Format columns as Markdown table
 */
function formatColumnsTable(columns: ColumnInfo[]): string {
  const lines: string[] = [];
  lines.push('| # | Column | Type | Nullable | Default |');
  lines.push('|---|--------|------|----------|---------|');

  for (const col of columns) {
    let typeStr = col.data_type;
    if (col.character_maximum_length) {
      typeStr += `(${col.character_maximum_length})`;
    } else if (col.numeric_precision) {
      typeStr += `(${col.numeric_precision}${col.numeric_scale ? `,${col.numeric_scale}` : ''})`;
    }

    lines.push(
      `| ${col.ordinal_position} | ${col.column_name} | ${typeStr} | ${col.is_nullable ? 'YES' : 'NO'} | ${col.column_default || '-'} |`
    );
  }

  return lines.join('\n');
}

/**
 * Format indexes as Markdown table
 */
function formatIndexesTable(indexes: IndexInfo[]): string {
  const lines: string[] = [];
  lines.push('| Index | Type | Columns | Unique | Primary | Size |');
  lines.push('|-------|------|---------|--------|---------|------|');

  for (const idx of indexes) {
    lines.push(
      `| ${idx.index_name} | ${idx.index_type} | ${idx.columns.join(', ')} | ${idx.is_unique ? 'YES' : 'NO'} | ${idx.is_primary ? 'YES' : 'NO'} | ${idx.index_size} |`
    );
  }

  return lines.join('\n');
}

/**
 * Format constraints as Markdown table
 */
function formatConstraintsTable(constraints: ConstraintInfo[]): string {
  const lines: string[] = [];
  lines.push('| Constraint | Type | Columns | Definition |');
  lines.push('|------------|------|---------|------------|');

  for (const con of constraints) {
    const colStr = con.columns.join(', ');
    const defStr = con.definition.length > 50 ? con.definition.slice(0, 47) + '...' : con.definition;
    lines.push(`| ${con.constraint_name} | ${con.constraint_type} | ${colStr} | ${defStr} |`);
  }

  return lines.join('\n');
}

/**
 * Format foreign keys as Markdown table
 */
function formatForeignKeysTable(fks: ForeignKeyInfo[]): string {
  const lines: string[] = [];
  lines.push('| Constraint | Columns | References | On Update | On Delete |');
  lines.push('|------------|---------|------------|-----------|-----------|');

  for (const fk of fks) {
    const refStr = `${fk.referenced_schema}.${fk.referenced_table}(${fk.referenced_columns.join(', ')})`;
    lines.push(
      `| ${fk.constraint_name} | ${fk.columns.join(', ')} | ${refStr} | ${fk.on_update} | ${fk.on_delete} |`
    );
  }

  return lines.join('\n');
}

/**
 * Format extensions as Markdown table
 */
function formatExtensionsTable(extensions: ExtensionInfo[]): string {
  const lines: string[] = [];
  lines.push('| Extension | Version | Schema | Installed |');
  lines.push('|-----------|---------|--------|-----------|');

  for (const ext of extensions) {
    lines.push(
      `| ${ext.name} | ${ext.version} | ${ext.schema} | ${ext.installed ? 'YES' : 'NO'} |`
    );
  }

  return lines.join('\n');
}

/**
 * Format functions as Markdown table
 */
function formatFunctionsTable(funcs: FunctionInfo[]): string {
  const lines: string[] = [];
  lines.push('| Function | Arguments | Returns | Type | Language |');
  lines.push('|----------|-----------|---------|------|----------|');

  for (const func of funcs) {
    const argStr =
      func.argument_types.length > 30
        ? func.argument_types.slice(0, 27) + '...'
        : func.argument_types || '-';
    lines.push(
      `| ${func.schema_name}.${func.function_name} | ${argStr} | ${func.result_type} | ${func.function_type} | ${func.language} |`
    );
  }

  return lines.join('\n');
}

/**
 * Format a generic array as Markdown table
 */
function formatGenericTable(items: unknown[]): string {
  if (items.length === 0) return '_No items_';

  const first = items[0] as Record<string, unknown>;
  const keys = Object.keys(first).slice(0, 6); // Limit columns

  const lines: string[] = [];
  lines.push(`| ${keys.join(' | ')} |`);
  lines.push(`|${keys.map(() => '---').join('|')}|`);

  for (const item of items) {
    const record = item as Record<string, unknown>;
    const values = keys.map((k) => formatCellValue(record[k]));
    lines.push(`| ${values.join(' | ')} |`);
  }

  return lines.join('\n');
}

/**
 * Format query result as Markdown
 */
function formatQueryAsMarkdown(result: QueryResult): string {
  const lines: string[] = [];

  lines.push('## Query Result');
  lines.push('');
  lines.push(`**Rows:** ${result.rowCount}`);
  if (result.duration !== undefined) {
    lines.push(`**Duration:** ${result.duration.toFixed(2)}ms`);
  }
  lines.push('');

  if (result.rows.length === 0) {
    lines.push('_No rows returned._');
    return lines.join('\n');
  }

  // Get column names from fields or first row
  const columns =
    result.fields.length > 0
      ? result.fields.map((f) => f.name)
      : Object.keys(result.rows[0] as Record<string, unknown>);

  // Build table
  lines.push(`| ${columns.join(' | ')} |`);
  lines.push(`|${columns.map(() => '---').join('|')}|`);

  for (const row of result.rows) {
    const record = row as Record<string, unknown>;
    const values = columns.map((col) => formatCellValue(record[col]));
    lines.push(`| ${values.join(' | ')} |`);
  }

  return lines.join('\n');
}

/**
 * Format data as ASCII table
 */
function formatAsTable(data: unknown): string {
  if (Array.isArray(data) && data.length > 0) {
    return formatArrayAsAsciiTable(data);
  }
  return JSON.stringify(data, null, 2);
}

/**
 * Format query result as ASCII table
 */
function formatQueryAsTable(result: QueryResult): string {
  if (result.rows.length === 0) {
    return `(0 rows)${result.duration !== undefined ? ` - ${result.duration.toFixed(2)}ms` : ''}`;
  }

  const columns =
    result.fields.length > 0
      ? result.fields.map((f) => f.name)
      : Object.keys(result.rows[0] as Record<string, unknown>);

  // Calculate column widths
  const widths = columns.map((col) => {
    let maxWidth = col.length;
    for (const row of result.rows) {
      const record = row as Record<string, unknown>;
      const value = formatCellValue(record[col]);
      maxWidth = Math.max(maxWidth, value.length);
    }
    return Math.min(maxWidth, 50); // Cap at 50 chars
  });

  const lines: string[] = [];

  // Header
  const header = columns.map((col, i) => col.padEnd(widths[i])).join(' | ');
  lines.push(header);
  lines.push(widths.map((w) => '-'.repeat(w)).join('-+-'));

  // Data rows
  for (const row of result.rows) {
    const record = row as Record<string, unknown>;
    const values = columns.map((col, i) => {
      const val = formatCellValue(record[col]);
      return val.length > widths[i] ? val.slice(0, widths[i] - 3) + '...' : val.padEnd(widths[i]);
    });
    lines.push(values.join(' | '));
  }

  lines.push(
    `(${result.rowCount} row${result.rowCount !== 1 ? 's' : ''})${result.duration !== undefined ? ` - ${result.duration.toFixed(2)}ms` : ''}`
  );

  return lines.join('\n');
}

/**
 * Format array as ASCII table
 */
function formatArrayAsAsciiTable(items: unknown[]): string {
  if (items.length === 0) return '(0 rows)';

  const first = items[0] as Record<string, unknown>;
  const columns = Object.keys(first).slice(0, 8); // Limit columns

  // Calculate column widths
  const widths = columns.map((col) => {
    let maxWidth = col.length;
    for (const item of items) {
      const record = item as Record<string, unknown>;
      const value = formatCellValue(record[col]);
      maxWidth = Math.max(maxWidth, value.length);
    }
    return Math.min(maxWidth, 40);
  });

  const lines: string[] = [];

  // Header
  const header = columns.map((col, i) => col.padEnd(widths[i])).join(' | ');
  lines.push(header);
  lines.push(widths.map((w) => '-'.repeat(w)).join('-+-'));

  // Data rows
  for (const item of items) {
    const record = item as Record<string, unknown>;
    const values = columns.map((col, i) => {
      const val = formatCellValue(record[col]);
      return val.length > widths[i] ? val.slice(0, widths[i] - 3) + '...' : val.padEnd(widths[i]);
    });
    lines.push(values.join(' | '));
  }

  lines.push(`(${items.length} row${items.length !== 1 ? 's' : ''})`);

  return lines.join('\n');
}

/**
 * Format an array as Markdown
 */
function formatArrayAsMarkdown(data: unknown[], entityType: string): string {
  switch (entityType) {
    case 'table_stats':
      return formatTableStatsAsMarkdown(data as TableStats[]);
    default:
      return formatGenericTable(data);
  }
}

/**
 * Format table stats as Markdown
 */
function formatTableStatsAsMarkdown(stats: TableStats[]): string {
  const lines: string[] = [];
  lines.push('| Table | Live Tuples | Dead Tuples | Last Vacuum | Seq Scans | Idx Scans |');
  lines.push('|-------|-------------|-------------|-------------|-----------|-----------|');

  for (const stat of stats) {
    lines.push(
      `| ${stat.schema_name}.${stat.table_name} | ${formatNumber(stat.live_tuples)} | ${formatNumber(stat.dead_tuples)} | ${stat.last_vacuum || '-'} | ${formatNumber(stat.sequential_scans)} | ${formatNumber(stat.index_scans)} |`
    );
  }

  return lines.join('\n');
}

/**
 * Format a single object as Markdown
 */
function formatObjectAsMarkdown(data: Record<string, unknown>, entityType: string): string {
  const lines: string[] = [];
  lines.push(`## ${capitalize(entityType.replace(/_/g, ' '))}`);
  lines.push('');

  for (const [key, value] of Object.entries(data)) {
    if (value === null || value === undefined) continue;

    if (typeof value === 'object') {
      lines.push(`**${formatKey(key)}:**`);
      lines.push('```json');
      lines.push(JSON.stringify(value, null, 2));
      lines.push('```');
    } else {
      lines.push(`**${formatKey(key)}:** ${value}`);
    }
  }

  return lines.join('\n');
}

/**
 * Format a cell value for display
 */
function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) {
    return 'NULL';
  }
  if (typeof value === 'object') {
    const str = JSON.stringify(value);
    return str.length > 50 ? str.slice(0, 47) + '...' : str;
  }
  const str = String(value);
  // Escape pipe characters for markdown tables
  return str.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

/**
 * Format a number with thousand separators
 */
function formatNumber(num: number): string {
  return num.toLocaleString();
}

/**
 * Capitalize first letter
 */
function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Format a key for display (snake_case to Title Case)
 */
function formatKey(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}
