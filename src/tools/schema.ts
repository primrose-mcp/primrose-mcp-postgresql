/**
 * Schema Introspection Tools
 *
 * MCP tools for exploring database schema structure.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { PostgresClient } from '../client.js';
import { formatError, formatResponse } from '../utils/formatters.js';

/**
 * Register schema introspection tools
 */
export function registerSchemaTools(server: McpServer, client: PostgresClient): void {
  // ===========================================================================
  // List Schemas
  // ===========================================================================
  server.tool(
    'postgresql_list_schemas',
    `List all database schemas.

Returns all user-created schemas in the database, excluding system schemas
(pg_catalog, information_schema, pg_toast).

Returns:
  List of schemas with name and owner.`,
    {
      format: z.enum(['json', 'markdown']).default('json').describe('Response format'),
    },
    async ({ format }) => {
      try {
        const schemas = await client.listSchemas();
        return formatResponse({ items: schemas, count: schemas.length, hasMore: false }, format, 'schemas');
      } catch (error) {
        return formatError(error);
      }
    }
  );

  // ===========================================================================
  // List Tables
  // ===========================================================================
  server.tool(
    'postgresql_list_tables',
    `List all tables in a schema.

Returns tables, views, and foreign tables with size information.

Args:
  - schema: Schema name (default: 'public')
  - format: Response format

Returns:
  List of tables with:
  - Table name and type (BASE TABLE, VIEW, FOREIGN TABLE)
  - Estimated row count
  - Total size, table size, index size`,
    {
      schema: z.string().default('public').describe('Schema name'),
      format: z.enum(['json', 'markdown']).default('json').describe('Response format'),
    },
    async ({ schema, format }) => {
      try {
        const tables = await client.listTables(schema);
        return formatResponse({ items: tables, count: tables.length, hasMore: false }, format, 'tables');
      } catch (error) {
        return formatError(error);
      }
    }
  );

  // ===========================================================================
  // Describe Table
  // ===========================================================================
  server.tool(
    'postgresql_describe_table',
    `Get complete information about a table.

Returns detailed information including columns, indexes, constraints,
and foreign keys for the specified table.

Args:
  - table: Table name (required)
  - schema: Schema name (default: 'public')

Returns:
  Complete table structure:
  - Table info (type, size, row estimate)
  - All columns with types, nullability, defaults
  - All indexes with columns and types
  - All constraints (PK, FK, UNIQUE, CHECK)
  - Foreign key relationships`,
    {
      table: z.string().describe('Table name'),
      schema: z.string().default('public').describe('Schema name'),
      format: z.enum(['json', 'markdown']).default('json').describe('Response format'),
    },
    async ({ table, schema, format }) => {
      try {
        const description = await client.describeTable(table, schema);

        if (format === 'markdown') {
          const lines: string[] = [];
          lines.push(`# Table: ${schema}.${table}`);
          lines.push('');
          lines.push(`**Type:** ${description.table.table_type}`);
          lines.push(`**Row Estimate:** ${description.table.row_estimate.toLocaleString()}`);
          lines.push(`**Total Size:** ${description.table.total_size}`);
          lines.push(`**Table Size:** ${description.table.table_size}`);
          lines.push(`**Index Size:** ${description.table.index_size}`);
          if (description.table.comment) {
            lines.push(`**Comment:** ${description.table.comment}`);
          }
          lines.push('');

          // Columns
          lines.push('## Columns');
          lines.push('');
          lines.push('| # | Column | Type | Nullable | Default |');
          lines.push('|---|--------|------|----------|---------|');
          for (const col of description.columns) {
            let typeStr = col.data_type;
            if (col.character_maximum_length) {
              typeStr += `(${col.character_maximum_length})`;
            }
            lines.push(`| ${col.ordinal_position} | ${col.column_name} | ${typeStr} | ${col.is_nullable ? 'YES' : 'NO'} | ${col.column_default || '-'} |`);
          }
          lines.push('');

          // Indexes
          if (description.indexes.length > 0) {
            lines.push('## Indexes');
            lines.push('');
            lines.push('| Index | Type | Columns | Unique | Primary |');
            lines.push('|-------|------|---------|--------|---------|');
            for (const idx of description.indexes) {
              lines.push(`| ${idx.index_name} | ${idx.index_type} | ${idx.columns.join(', ')} | ${idx.is_unique ? 'YES' : 'NO'} | ${idx.is_primary ? 'YES' : 'NO'} |`);
            }
            lines.push('');
          }

          // Constraints
          if (description.constraints.length > 0) {
            lines.push('## Constraints');
            lines.push('');
            lines.push('| Constraint | Type | Columns |');
            lines.push('|------------|------|---------|');
            for (const con of description.constraints) {
              lines.push(`| ${con.constraint_name} | ${con.constraint_type} | ${con.columns.join(', ')} |`);
            }
            lines.push('');
          }

          // Foreign Keys
          if (description.foreignKeys.length > 0) {
            lines.push('## Foreign Keys');
            lines.push('');
            lines.push('| Constraint | Columns | References |');
            lines.push('|------------|---------|------------|');
            for (const fk of description.foreignKeys) {
              const refStr = `${fk.referenced_schema}.${fk.referenced_table}(${fk.referenced_columns.join(', ')})`;
              lines.push(`| ${fk.constraint_name} | ${fk.columns.join(', ')} | ${refStr} |`);
            }
          }

          return {
            content: [{ type: 'text', text: lines.join('\n') }],
          };
        }

        return formatResponse(description, format, 'table_description');
      } catch (error) {
        return formatError(error);
      }
    }
  );

  // ===========================================================================
  // List Columns
  // ===========================================================================
  server.tool(
    'postgresql_list_columns',
    `List all columns in a table.

Args:
  - table: Table name (required)
  - schema: Schema name (default: 'public')

Returns:
  List of columns with:
  - Column name and position
  - Data type with precision/length
  - Nullability and default value
  - Identity/generated column info
  - Comments`,
    {
      table: z.string().describe('Table name'),
      schema: z.string().default('public').describe('Schema name'),
      format: z.enum(['json', 'markdown']).default('json').describe('Response format'),
    },
    async ({ table, schema, format }) => {
      try {
        const columns = await client.listColumns(table, schema);
        return formatResponse({ items: columns, count: columns.length, hasMore: false }, format, 'columns');
      } catch (error) {
        return formatError(error);
      }
    }
  );

  // ===========================================================================
  // List Indexes
  // ===========================================================================
  server.tool(
    'postgresql_list_indexes',
    `List all indexes on a table.

Args:
  - table: Table name (required)
  - schema: Schema name (default: 'public')

Returns:
  List of indexes with:
  - Index name and type (btree, hash, gin, gist, etc.)
  - Indexed columns
  - Unique/primary flags
  - Index size
  - Full definition`,
    {
      table: z.string().describe('Table name'),
      schema: z.string().default('public').describe('Schema name'),
      format: z.enum(['json', 'markdown']).default('json').describe('Response format'),
    },
    async ({ table, schema, format }) => {
      try {
        const indexes = await client.listIndexes(table, schema);
        return formatResponse({ items: indexes, count: indexes.length, hasMore: false }, format, 'indexes');
      } catch (error) {
        return formatError(error);
      }
    }
  );

  // ===========================================================================
  // List Constraints
  // ===========================================================================
  server.tool(
    'postgresql_list_constraints',
    `List all constraints on a table.

Args:
  - table: Table name (required)
  - schema: Schema name (default: 'public')

Returns:
  List of constraints:
  - PRIMARY KEY
  - FOREIGN KEY (with references)
  - UNIQUE
  - CHECK
  - EXCLUSION`,
    {
      table: z.string().describe('Table name'),
      schema: z.string().default('public').describe('Schema name'),
      format: z.enum(['json', 'markdown']).default('json').describe('Response format'),
    },
    async ({ table, schema, format }) => {
      try {
        const constraints = await client.listConstraints(table, schema);
        return formatResponse({ items: constraints, count: constraints.length, hasMore: false }, format, 'constraints');
      } catch (error) {
        return formatError(error);
      }
    }
  );

  // ===========================================================================
  // List Foreign Keys
  // ===========================================================================
  server.tool(
    'postgresql_list_foreign_keys',
    `List all foreign keys for a table.

Args:
  - table: Table name (required)
  - schema: Schema name (default: 'public')

Returns:
  List of foreign keys with:
  - Constraint name
  - Local columns
  - Referenced table and columns
  - ON UPDATE and ON DELETE actions`,
    {
      table: z.string().describe('Table name'),
      schema: z.string().default('public').describe('Schema name'),
      format: z.enum(['json', 'markdown']).default('json').describe('Response format'),
    },
    async ({ table, schema, format }) => {
      try {
        const foreignKeys = await client.listForeignKeys(table, schema);
        return formatResponse({ items: foreignKeys, count: foreignKeys.length, hasMore: false }, format, 'foreign_keys');
      } catch (error) {
        return formatError(error);
      }
    }
  );
}
