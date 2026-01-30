/**
 * Database Information Tools
 *
 * MCP tools for database-level information and statistics.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { PostgresClient } from '../client.js';
import { formatError, formatResponse } from '../utils/formatters.js';

/**
 * Register database information tools
 */
export function registerDatabaseTools(server: McpServer, client: PostgresClient): void {
  // ===========================================================================
  // Database Info
  // ===========================================================================
  server.tool(
    'postgresql_database_info',
    `Get information about the connected database.

Returns comprehensive database information including:
- PostgreSQL version
- Database name and size
- Current user and schema
- Server encoding and timezone
- Connection limits and active connections`,
    {
      format: z.enum(['json', 'markdown']).default('json').describe('Response format'),
    },
    async ({ format }) => {
      try {
        const info = await client.getDatabaseInfo();

        if (format === 'markdown') {
          const lines: string[] = [];
          lines.push('# Database Information');
          lines.push('');
          lines.push(`**Version:** ${info.version}`);
          lines.push(`**Database:** ${info.database_name}`);
          lines.push(`**Size:** ${info.database_size}`);
          lines.push(`**Current User:** ${info.current_user}`);
          lines.push(`**Current Schema:** ${info.current_schema}`);
          lines.push('');
          lines.push('## Server Settings');
          lines.push('');
          lines.push(`**Server Encoding:** ${info.server_encoding}`);
          lines.push(`**Client Encoding:** ${info.client_encoding}`);
          lines.push(`**Timezone:** ${info.timezone}`);
          lines.push('');
          lines.push('## Connections');
          lines.push('');
          lines.push(`**Max Connections:** ${info.max_connections}`);
          lines.push(`**Active Connections:** ${info.active_connections}`);

          return {
            content: [{ type: 'text', text: lines.join('\n') }],
          };
        }

        return formatResponse(info, format, 'database_info');
      } catch (error) {
        return formatError(error);
      }
    }
  );

  // ===========================================================================
  // List Extensions
  // ===========================================================================
  server.tool(
    'postgresql_list_extensions',
    `List installed PostgreSQL extensions.

Returns all extensions currently installed in the database.

Returns:
  List of extensions with:
  - Extension name and version
  - Schema where installed
  - Description`,
    {
      format: z.enum(['json', 'markdown']).default('json').describe('Response format'),
    },
    async ({ format }) => {
      try {
        const extensions = await client.listExtensions();
        return formatResponse({ items: extensions, count: extensions.length, hasMore: false }, format, 'extensions');
      } catch (error) {
        return formatError(error);
      }
    }
  );

  // ===========================================================================
  // Table Statistics
  // ===========================================================================
  server.tool(
    'postgresql_table_stats',
    `Get statistics for a table.

Returns detailed statistics about table usage and maintenance.

Args:
  - table: Table name (required)
  - schema: Schema name (default: 'public')

Returns:
  Table statistics including:
  - Live and dead tuple counts
  - Last vacuum/analyze timestamps
  - Sequential and index scan counts
  - Insert/update/delete counts`,
    {
      table: z.string().describe('Table name'),
      schema: z.string().default('public').describe('Schema name'),
      format: z.enum(['json', 'markdown']).default('json').describe('Response format'),
    },
    async ({ table, schema, format }) => {
      try {
        const stats = await client.getTableStats(table, schema);

        if (format === 'markdown') {
          const lines: string[] = [];
          lines.push(`# Table Statistics: ${schema}.${table}`);
          lines.push('');
          lines.push('## Tuple Counts');
          lines.push('');
          lines.push(`**Estimated Rows:** ${stats.row_estimate.toLocaleString()}`);
          lines.push(`**Live Tuples:** ${stats.live_tuples.toLocaleString()}`);
          lines.push(`**Dead Tuples:** ${stats.dead_tuples.toLocaleString()}`);
          lines.push('');
          lines.push('## Maintenance');
          lines.push('');
          lines.push(`**Last Vacuum:** ${stats.last_vacuum || 'Never'}`);
          lines.push(`**Last Autovacuum:** ${stats.last_autovacuum || 'Never'}`);
          lines.push(`**Last Analyze:** ${stats.last_analyze || 'Never'}`);
          lines.push(`**Last Autoanalyze:** ${stats.last_autoanalyze || 'Never'}`);
          lines.push('');
          lines.push('## Access Patterns');
          lines.push('');
          lines.push(`**Sequential Scans:** ${stats.sequential_scans.toLocaleString()}`);
          lines.push(`**Sequential Tuples Read:** ${stats.sequential_tuples_read.toLocaleString()}`);
          lines.push(`**Index Scans:** ${stats.index_scans.toLocaleString()}`);
          lines.push(`**Index Tuples Fetched:** ${stats.index_tuples_fetched.toLocaleString()}`);
          lines.push('');
          lines.push('## Modifications');
          lines.push('');
          lines.push(`**Inserts:** ${stats.inserts.toLocaleString()}`);
          lines.push(`**Updates:** ${stats.updates.toLocaleString()}`);
          lines.push(`**Deletes:** ${stats.deletes.toLocaleString()}`);

          return {
            content: [{ type: 'text', text: lines.join('\n') }],
          };
        }

        return formatResponse(stats, format, 'table_stats');
      } catch (error) {
        return formatError(error);
      }
    }
  );

  // ===========================================================================
  // List Functions
  // ===========================================================================
  server.tool(
    'postgresql_list_functions',
    `List functions and procedures in a schema.

Args:
  - schema: Schema name (default: 'public')

Returns:
  List of functions with:
  - Function name and type (function, procedure, aggregate, window)
  - Arguments and return type
  - Volatility (IMMUTABLE, STABLE, VOLATILE)
  - Language (SQL, plpgsql, etc.)`,
    {
      schema: z.string().default('public').describe('Schema name'),
      format: z.enum(['json', 'markdown']).default('json').describe('Response format'),
    },
    async ({ schema, format }) => {
      try {
        const functions = await client.listFunctions(schema);
        return formatResponse({ items: functions, count: functions.length, hasMore: false }, format, 'functions');
      } catch (error) {
        return formatError(error);
      }
    }
  );

  // ===========================================================================
  // Get Function Definition
  // ===========================================================================
  server.tool(
    'postgresql_get_function',
    `Get the full definition of a function or procedure.

Args:
  - name: Function name (required)
  - schema: Schema name (default: 'public')

Returns:
  Complete function definition including:
  - CREATE FUNCTION statement
  - All parameters and return type
  - Function body`,
    {
      name: z.string().describe('Function name'),
      schema: z.string().default('public').describe('Schema name'),
    },
    async ({ name, schema }) => {
      try {
        const definition = await client.getFunctionDefinition(name, schema);
        return {
          content: [
            {
              type: 'text',
              text: `-- Function: ${schema}.${name}\n\n${definition}`,
            },
          ],
        };
      } catch (error) {
        return formatError(error);
      }
    }
  );

  // ===========================================================================
  // List Triggers
  // ===========================================================================
  server.tool(
    'postgresql_list_triggers',
    `List triggers on a table or all triggers in a schema.

Args:
  - table: Table name (optional - if omitted, lists all triggers in schema)
  - schema: Schema name (default: 'public')

Returns:
  List of triggers with:
  - Trigger name and table
  - Event (INSERT, UPDATE, DELETE, TRUNCATE)
  - Timing (BEFORE, AFTER, INSTEAD OF)
  - Level (ROW, STATEMENT)
  - Associated function`,
    {
      table: z.string().optional().describe('Table name (optional)'),
      schema: z.string().default('public').describe('Schema name'),
      format: z.enum(['json', 'markdown']).default('json').describe('Response format'),
    },
    async ({ table, schema, format }) => {
      try {
        const triggers = await client.listTriggers(table, schema);
        return formatResponse({ items: triggers, count: triggers.length, hasMore: false }, format, 'triggers');
      } catch (error) {
        return formatError(error);
      }
    }
  );

  // ===========================================================================
  // List Sequences
  // ===========================================================================
  server.tool(
    'postgresql_list_sequences',
    `List all sequences in a schema.

Args:
  - schema: Schema name (default: 'public')

Returns:
  List of sequences with:
  - Sequence name and data type
  - Start, min, max values
  - Increment and cycle settings
  - Current/last value
  - Owner table (if serial/identity column)`,
    {
      schema: z.string().default('public').describe('Schema name'),
      format: z.enum(['json', 'markdown']).default('json').describe('Response format'),
    },
    async ({ schema, format }) => {
      try {
        const sequences = await client.listSequences(schema);
        return formatResponse({ items: sequences, count: sequences.length, hasMore: false }, format, 'sequences');
      } catch (error) {
        return formatError(error);
      }
    }
  );

  // ===========================================================================
  // List Roles
  // ===========================================================================
  server.tool(
    'postgresql_list_roles',
    `List database roles.

Returns all user-created roles (excluding system roles starting with pg_).

Returns:
  List of roles with:
  - Role name and capabilities
  - Login/superuser/createdb permissions
  - Connection limit
  - Role memberships`,
    {
      format: z.enum(['json', 'markdown']).default('json').describe('Response format'),
    },
    async ({ format }) => {
      try {
        const roles = await client.listRoles();
        return formatResponse({ items: roles, count: roles.length, hasMore: false }, format, 'roles');
      } catch (error) {
        return formatError(error);
      }
    }
  );

  // ===========================================================================
  // List Table Privileges
  // ===========================================================================
  server.tool(
    'postgresql_list_privileges',
    `List privileges granted on a table.

Args:
  - table: Table name (required)
  - schema: Schema name (default: 'public')

Returns:
  List of privileges with:
  - Grantee (role name)
  - Privilege type (SELECT, INSERT, UPDATE, DELETE, etc.)
  - Whether privilege is grantable`,
    {
      table: z.string().describe('Table name'),
      schema: z.string().default('public').describe('Schema name'),
      format: z.enum(['json', 'markdown']).default('json').describe('Response format'),
    },
    async ({ table, schema, format }) => {
      try {
        const privileges = await client.listTablePrivileges(table, schema);
        return formatResponse({ items: privileges, count: privileges.length, hasMore: false }, format, 'privileges');
      } catch (error) {
        return formatError(error);
      }
    }
  );

  // ===========================================================================
  // List Active Connections
  // ===========================================================================
  server.tool(
    'postgresql_list_connections',
    `List active database connections.

Returns all active connections to the current database.

Returns:
  List of connections with:
  - Process ID (pid)
  - User and application name
  - Client address and port
  - Connection state and current query
  - Wait events (if blocking)`,
    {
      format: z.enum(['json', 'markdown']).default('json').describe('Response format'),
    },
    async ({ format }) => {
      try {
        const connections = await client.listConnections();
        return formatResponse({ items: connections, count: connections.length, hasMore: false }, format, 'connections');
      } catch (error) {
        return formatError(error);
      }
    }
  );

  // ===========================================================================
  // Get Settings
  // ===========================================================================
  server.tool(
    'postgresql_get_settings',
    `Get PostgreSQL configuration settings.

Args:
  - pattern: Filter settings by name pattern (optional)
    e.g., 'work_mem', 'shared', 'log'

Returns:
  List of settings with:
  - Setting name
  - Current value
  - Description`,
    {
      pattern: z.string().optional().describe('Filter pattern for setting names'),
      format: z.enum(['json', 'markdown']).default('json').describe('Response format'),
    },
    async ({ pattern, format }) => {
      try {
        const settings = await client.getSettings(pattern);
        return formatResponse({ items: settings, count: settings.length, hasMore: false }, format, 'settings');
      } catch (error) {
        return formatError(error);
      }
    }
  );
}
