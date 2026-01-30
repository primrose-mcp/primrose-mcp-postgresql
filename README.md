# PostgreSQL MCP Server

[![Primrose MCP](https://img.shields.io/badge/Primrose-MCP-blue)](https://primrose.dev/mcp/postgresql)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

A Model Context Protocol (MCP) server for PostgreSQL databases. This server enables AI assistants to interact with PostgreSQL databases, executing queries and exploring database schemas.

## Features

- **Query** - Execute SQL queries safely
- **Schema** - Explore database structure
- **Database** - Database management operations

## Quick Start

The easiest way to get started is using the [Primrose SDK](https://github.com/primrose-ai/primrose-mcp):

```bash
npm install primrose-mcp
```

```typescript
import { createMCPClient } from 'primrose-mcp';

const client = createMCPClient('postgresql', {
  headers: {
    'X-Postgres-Connection-String': 'postgresql://user:password@host:5432/database?sslmode=require'
  }
});
```

## Manual Installation

Clone and install dependencies:

```bash
git clone https://github.com/primrose-ai/primrose-mcp-postgresql.git
cd primrose-mcp-postgresql
npm install
```

## Configuration

### Connection String (Recommended)

| Header | Description |
|--------|-------------|
| `X-Postgres-Connection-String` | Full PostgreSQL connection string |

Example: `postgresql://user:password@host:5432/database?sslmode=require`

### Individual Components (Alternative)

| Header | Description |
|--------|-------------|
| `X-Postgres-Host` | Database host |
| `X-Postgres-Port` | Database port (default: 5432) |
| `X-Postgres-Database` | Database name |
| `X-Postgres-User` | Database user |
| `X-Postgres-Password` | Database password |
| `X-Postgres-SSL` | Enable SSL (true/false) |

## Available Tools

### Query Tools
- `postgres_query` - Execute a read-only SQL query
- `postgres_execute` - Execute a SQL statement (INSERT, UPDATE, DELETE)
- `postgres_explain` - Explain a query execution plan

### Schema Tools
- `postgres_list_schemas` - List all schemas in the database
- `postgres_list_tables` - List tables in a schema
- `postgres_describe_table` - Get table structure and columns
- `postgres_list_columns` - List columns in a table
- `postgres_list_indexes` - List indexes on a table
- `postgres_list_constraints` - List table constraints
- `postgres_list_functions` - List database functions
- `postgres_list_views` - List views in a schema
- `postgres_get_table_size` - Get table size statistics

### Database Tools
- `postgres_list_databases` - List all databases
- `postgres_get_version` - Get PostgreSQL version
- `postgres_get_settings` - Get database settings
- `postgres_list_extensions` - List installed extensions
- `postgres_list_active_connections` - List active connections

## Usage Examples

### Executing Queries

```typescript
// Run a SELECT query
const result = await client.callTool('postgres_query', {
  sql: 'SELECT * FROM users WHERE status = $1 LIMIT 10',
  params: ['active']
});
```

### Exploring Schema

```typescript
// List all tables
const tables = await client.callTool('postgres_list_tables', {
  schema: 'public'
});

// Describe a table
const structure = await client.callTool('postgres_describe_table', {
  schema: 'public',
  table: 'users'
});
```

### Executing Statements

```typescript
// Insert data
const result = await client.callTool('postgres_execute', {
  sql: 'INSERT INTO users (name, email) VALUES ($1, $2)',
  params: ['John Doe', 'john@example.com']
});

// Update data
const result = await client.callTool('postgres_execute', {
  sql: 'UPDATE users SET status = $1 WHERE id = $2',
  params: ['inactive', 123]
});
```

## Security Considerations

- Use parameterized queries to prevent SQL injection
- Connect with a user that has minimal required permissions
- Enable SSL for production connections
- Consider using read-only connections when possible
- Set appropriate query timeouts

## Development

```bash
# Install dependencies
npm install

# Run in development mode
npm run dev

# Build for production
npm run build

# Run tests
npm test

# Type check
npm run typecheck

# Lint
npm run lint
```

## Related Resources

- [Primrose SDK](https://github.com/primrose-ai/primrose-mcp) - Unified SDK for all Primrose MCP servers
- [PostgreSQL Documentation](https://www.postgresql.org/docs/)
- [node-postgres](https://node-postgres.com/)
- [Model Context Protocol](https://modelcontextprotocol.io/)
