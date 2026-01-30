/**
 * PostgreSQL MCP Server - Main Entry Point
 *
 * This file sets up the MCP server using Cloudflare's Agents SDK.
 * It supports both stateless (McpServer) and stateful (McpAgent) modes.
 *
 * MULTI-TENANT ARCHITECTURE:
 * Tenant credentials (PostgreSQL connection strings) are parsed from request headers,
 * allowing a single server deployment to serve multiple customers.
 *
 * Required Headers (one of):
 * - X-Postgres-Connection-String: Full connection string
 *   Example: postgresql://user:password@host:5432/database?sslmode=require
 *
 * OR individual components:
 * - X-Postgres-Host: Database host
 * - X-Postgres-Database: Database name
 * - X-Postgres-User: Database user
 * - X-Postgres-Password: Database password
 *
 * Optional Headers:
 * - X-Postgres-Port: Database port (default: 5432)
 * - X-Postgres-SSL: Enable SSL (default: true)
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { McpAgent } from 'agents/mcp';
import { createPostgresClient } from './client.js';
import { registerDatabaseTools } from './tools/database.js';
import { registerQueryTools } from './tools/query.js';
import { registerSchemaTools } from './tools/schema.js';
import {
  type Env,
  type PostgresCredentials,
  parsePostgresCredentials,
  validateCredentials,
} from './types/env.js';

// =============================================================================
// MCP Server Configuration
// =============================================================================

const SERVER_NAME = 'primrose-mcp-postgresql';
const SERVER_VERSION = '1.0.0';

// =============================================================================
// MCP Agent (Stateful - uses Durable Objects)
// =============================================================================

/**
 * McpAgent provides stateful MCP sessions backed by Durable Objects.
 *
 * NOTE: For multi-tenant deployments, use the stateless mode (Option 2) instead.
 * The stateful McpAgent is better suited for single-tenant deployments where
 * credentials can be stored as wrangler secrets.
 *
 * @deprecated For multi-tenant support, use stateless mode with per-request credentials
 */
export class PostgresMcpAgent extends McpAgent<Env> {
  server = new McpServer({
    name: SERVER_NAME,
    version: SERVER_VERSION,
  });

  async init() {
    // NOTE: Stateful mode requires credentials to be configured differently.
    // For multi-tenant, use the stateless endpoint at /mcp instead.
    throw new Error(
      'Stateful mode (McpAgent) is not supported for multi-tenant deployments. ' +
        'Use the stateless /mcp endpoint with X-Postgres-Connection-String header instead.'
    );
  }
}

// =============================================================================
// Stateless MCP Server (Recommended - no Durable Objects needed)
// =============================================================================

/**
 * Creates a stateless MCP server instance with tenant-specific credentials.
 *
 * MULTI-TENANT: Each request provides credentials via headers, allowing
 * a single server deployment to serve multiple tenants.
 *
 * @param credentials - Tenant credentials parsed from request headers
 */
function createStatelessServer(credentials: PostgresCredentials): McpServer {
  const server = new McpServer({
    name: SERVER_NAME,
    version: SERVER_VERSION,
  });

  // Create client with tenant-specific credentials
  const client = createPostgresClient(credentials);

  // Register all tool categories
  registerQueryTools(server, client);
  registerSchemaTools(server, client);
  registerDatabaseTools(server, client);

  // Test connection tool
  server.tool(
    'postgresql_test_connection',
    'Test the connection to the PostgreSQL database',
    {},
    async () => {
      try {
        const result = await client.testConnection();
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        };
      } catch (error) {
        return {
          content: [
            {
              type: 'text',
              text: `Connection failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  return server;
}

// =============================================================================
// Worker Export
// =============================================================================

export default {
  /**
   * Main fetch handler for the Worker
   */
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Health check endpoint
    if (url.pathname === '/health') {
      return new Response(JSON.stringify({ status: 'ok', server: SERVER_NAME }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // ==========================================================================
    // Option 1: Stateful MCP with McpAgent (requires Durable Objects)
    // ==========================================================================
    // Uncomment to use McpAgent for stateful sessions:
    //
    // if (url.pathname === '/sse' || url.pathname === '/mcp') {
    //   return PostgresMcpAgent.serveSSE('/sse').fetch(request, env, ctx);
    // }

    // ==========================================================================
    // Option 2: Stateless MCP with Streamable HTTP (Recommended for multi-tenant)
    // ==========================================================================
    if (url.pathname === '/mcp' && request.method === 'POST') {
      // Parse tenant credentials from request headers
      const credentials = parsePostgresCredentials(request);

      // Validate credentials are present
      try {
        validateCredentials(credentials);
      } catch (error) {
        return new Response(
          JSON.stringify({
            error: 'Unauthorized',
            message: error instanceof Error ? error.message : 'Invalid credentials',
            required_headers: {
              option1: 'X-Postgres-Connection-String',
              option2: ['X-Postgres-Host', 'X-Postgres-Database', 'X-Postgres-User', 'X-Postgres-Password'],
            },
            optional_headers: ['X-Postgres-Port', 'X-Postgres-SSL'],
          }),
          {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      }

      // Create server with tenant-specific credentials
      const server = createStatelessServer(credentials);

      // Import and use createMcpHandler for streamable HTTP
      const { createMcpHandler } = await import('agents/mcp');
      const handler = createMcpHandler(server);
      return handler(request, env, ctx);
    }

    // SSE endpoint for legacy clients
    if (url.pathname === '/sse') {
      return new Response('SSE endpoint requires Durable Objects. Enable in wrangler.jsonc.', {
        status: 501,
      });
    }

    // Default response - API documentation
    return new Response(
      JSON.stringify({
        name: SERVER_NAME,
        version: SERVER_VERSION,
        description: 'Multi-tenant PostgreSQL MCP Server',
        endpoints: {
          mcp: '/mcp (POST) - Streamable HTTP MCP endpoint',
          health: '/health - Health check',
        },
        authentication: {
          description: 'Pass PostgreSQL credentials via request headers',
          option1: {
            header: 'X-Postgres-Connection-String',
            description: 'Full PostgreSQL connection string',
            example: 'postgresql://user:password@host:5432/database?sslmode=require',
          },
          option2: {
            required_headers: {
              'X-Postgres-Host': 'Database host',
              'X-Postgres-Database': 'Database name',
              'X-Postgres-User': 'Database user',
              'X-Postgres-Password': 'Database password',
            },
            optional_headers: {
              'X-Postgres-Port': 'Database port (default: 5432)',
              'X-Postgres-SSL': 'Enable SSL (default: true)',
            },
          },
        },
        tools: [
          // Query Execution
          'postgresql_query - Execute read-only SQL queries (SELECT, WITH, etc.)',
          'postgresql_execute - Execute write commands (INSERT, UPDATE, DELETE, DDL)',
          'postgresql_explain - Get query execution plan',
          // Schema Introspection
          'postgresql_list_schemas - List database schemas',
          'postgresql_list_tables - List tables in a schema',
          'postgresql_describe_table - Get complete table information',
          'postgresql_list_columns - List table columns',
          'postgresql_list_indexes - List table indexes',
          'postgresql_list_constraints - List table constraints',
          'postgresql_list_foreign_keys - List foreign key relationships',
          // Database Information
          'postgresql_database_info - Get database information',
          'postgresql_list_extensions - List installed extensions',
          'postgresql_table_stats - Get table statistics',
          'postgresql_list_functions - List functions and procedures',
          'postgresql_get_function - Get function definition',
          'postgresql_list_triggers - List triggers',
          'postgresql_list_sequences - List sequences',
          'postgresql_list_roles - List database roles',
          'postgresql_list_privileges - List table privileges',
          'postgresql_list_connections - List active connections',
          'postgresql_get_settings - Get PostgreSQL settings',
          // Connection
          'postgresql_test_connection - Test database connection',
        ],
      }),
      {
        headers: { 'Content-Type': 'application/json' },
      }
    );
  },
};
