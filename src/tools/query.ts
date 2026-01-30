/**
 * Query Execution Tools
 *
 * MCP tools for executing SQL queries and commands.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { PostgresClient } from '../client.js';
import { formatError, formatQueryResult, formatResponse } from '../utils/formatters.js';

/**
 * Register query execution tools
 */
export function registerQueryTools(server: McpServer, client: PostgresClient): void {
  // ===========================================================================
  // Execute Query (SELECT only)
  // ===========================================================================
  server.tool(
    'postgresql_query',
    `Execute a read-only SQL query (SELECT, WITH, EXPLAIN, SHOW).

This tool is for querying data from the database. It only allows read operations
for safety. Use postgresql_execute for write operations.

Args:
  - sql: The SQL query to execute (must be SELECT, WITH, EXPLAIN, or SHOW)
  - params: Optional array of parameters for parameterized queries (prevents SQL injection)
  - format: Response format ('json', 'markdown', or 'table')

Examples:
  - SELECT * FROM users WHERE active = $1
  - WITH cte AS (SELECT ...) SELECT * FROM cte
  - SHOW search_path

Returns:
  Query results with rows, row count, column info, and execution time.`,
    {
      sql: z.string().describe('SQL query to execute (SELECT, WITH, EXPLAIN, SHOW only)'),
      params: z.array(z.unknown()).optional().describe('Query parameters (for $1, $2, etc.)'),
      format: z.enum(['json', 'markdown', 'table']).default('json').describe('Response format'),
    },
    async ({ sql, params, format }) => {
      try {
        const result = await client.executeQuery(sql, params);
        return formatQueryResult(result, format);
      } catch (error) {
        return formatError(error);
      }
    }
  );

  // ===========================================================================
  // Execute Write (INSERT, UPDATE, DELETE, DDL)
  // ===========================================================================
  server.tool(
    'postgresql_execute',
    `Execute a write SQL command (INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, etc.).

This tool executes commands that modify the database. Use with caution.
For safety, always use parameterized queries to prevent SQL injection.

Args:
  - sql: The SQL command to execute
  - params: Optional array of parameters for parameterized queries

Examples:
  - INSERT INTO users (name, email) VALUES ($1, $2)
  - UPDATE users SET active = $1 WHERE id = $2
  - DELETE FROM users WHERE id = $1
  - CREATE TABLE new_table (id serial PRIMARY KEY, name text)

Returns:
  Command result with affected row count and execution time.`,
    {
      sql: z.string().describe('SQL command to execute'),
      params: z.array(z.unknown()).optional().describe('Query parameters (for $1, $2, etc.)'),
    },
    async ({ sql, params }) => {
      try {
        const result = await client.executeWrite(sql, params);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  success: true,
                  command: result.command,
                  rowCount: result.rowCount,
                  duration: result.duration ? `${result.duration}ms` : undefined,
                },
                null,
                2
              ),
            },
          ],
        };
      } catch (error) {
        return formatError(error);
      }
    }
  );

  // ===========================================================================
  // Explain Query
  // ===========================================================================
  server.tool(
    'postgresql_explain',
    `Get the execution plan for a SQL query.

Analyzes how PostgreSQL will execute the query without actually running it.
Use ANALYZE option to execute the query and see actual timings.

Args:
  - sql: The SQL query to explain
  - params: Optional query parameters
  - analyze: Run the query and show actual timings (default: false)
  - buffers: Show buffer usage information (requires analyze)
  - format: Output format ('json' or 'text')

Returns:
  Query execution plan showing:
  - Scan types (sequential, index, etc.)
  - Join strategies
  - Cost estimates
  - Actual timings (if analyze=true)`,
    {
      sql: z.string().describe('SQL query to explain'),
      params: z.array(z.unknown()).optional().describe('Query parameters'),
      analyze: z.boolean().default(false).describe('Execute query and show actual timings'),
      buffers: z.boolean().default(false).describe('Show buffer usage (requires analyze)'),
      format: z.enum(['json', 'text']).default('json').describe('Output format'),
    },
    async ({ sql, params, analyze, buffers, format }) => {
      try {
        const result = await client.explainQuery(sql, params, {
          analyze,
          buffers: buffers && analyze,
          format,
        });

        if (typeof result === 'string') {
          return {
            content: [{ type: 'text', text: result }],
          };
        }

        return formatResponse(result, 'json', 'query_plan');
      } catch (error) {
        return formatError(error);
      }
    }
  );
}
