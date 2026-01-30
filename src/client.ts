/**
 * PostgreSQL Client
 *
 * This file handles all database communication with PostgreSQL.
 * Uses @neondatabase/serverless for Cloudflare Workers compatibility.
 *
 * MULTI-TENANT: This client receives connection credentials per-request,
 * allowing a single server to serve multiple tenants with different databases.
 */

import { neon } from '@neondatabase/serverless';
import type {
  ColumnInfo,
  ConstraintInfo,
  DatabaseInfo,
  ExecuteResult,
  ExtensionInfo,
  ForeignKeyInfo,
  FunctionInfo,
  IndexInfo,
  QueryPlan,
  QueryResult,
  SchemaInfo,
  SequenceInfo,
  TableInfo,
  TableStats,
  TriggerDefinition,
  ConnectionInfo,
  RoleInfo,
  TablePrivilege,
} from './types/entities.js';
import { type PostgresCredentials, buildConnectionString } from './types/env.js';
import { ConnectionError, QueryError, convertDatabaseError } from './utils/errors.js';

// =============================================================================
// PostgreSQL Client Interface
// =============================================================================

export interface PostgresClient {
  // Connection
  testConnection(): Promise<{ connected: boolean; message: string; version?: string }>;

  // Query Execution
  executeQuery<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<QueryResult<T>>;
  executeWrite(sql: string, params?: unknown[]): Promise<ExecuteResult>;

  // Schema Introspection
  listSchemas(): Promise<SchemaInfo[]>;
  listTables(schema?: string): Promise<TableInfo[]>;
  describeTable(table: string, schema?: string): Promise<{
    table: TableInfo;
    columns: ColumnInfo[];
    indexes: IndexInfo[];
    constraints: ConstraintInfo[];
    foreignKeys: ForeignKeyInfo[];
  }>;
  listColumns(table: string, schema?: string): Promise<ColumnInfo[]>;
  listIndexes(table: string, schema?: string): Promise<IndexInfo[]>;
  listConstraints(table: string, schema?: string): Promise<ConstraintInfo[]>;
  listForeignKeys(table: string, schema?: string): Promise<ForeignKeyInfo[]>;

  // Query Analysis
  explainQuery(
    sql: string,
    params?: unknown[],
    options?: { analyze?: boolean; buffers?: boolean; format?: 'text' | 'json' }
  ): Promise<QueryPlan | string>;

  // Database Information
  getDatabaseInfo(): Promise<DatabaseInfo>;
  listExtensions(): Promise<ExtensionInfo[]>;
  getTableStats(table: string, schema?: string): Promise<TableStats>;

  // Functions and Procedures
  listFunctions(schema?: string): Promise<FunctionInfo[]>;
  getFunctionDefinition(name: string, schema?: string): Promise<string>;

  // Triggers
  listTriggers(table?: string, schema?: string): Promise<TriggerDefinition[]>;

  // Sequences
  listSequences(schema?: string): Promise<SequenceInfo[]>;

  // Roles and Permissions
  listRoles(): Promise<RoleInfo[]>;
  listTablePrivileges(table: string, schema?: string): Promise<TablePrivilege[]>;

  // Active Connections
  listConnections(): Promise<ConnectionInfo[]>;

  // Settings
  getSettings(pattern?: string): Promise<Array<{ name: string; setting: string; description: string }>>;
}

// =============================================================================
// PostgreSQL Client Implementation
// =============================================================================

type NeonQueryFunction = ReturnType<typeof neon>;

class PostgresClientImpl implements PostgresClient {
  private sql: NeonQueryFunction;
  private connectionString: string;

  constructor(credentials: PostgresCredentials) {
    this.connectionString = buildConnectionString(credentials);
    this.sql = neon(this.connectionString);
  }

  // ===========================================================================
  // Helper Methods
  // ===========================================================================

  private async query<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<{ rows: T[]; rowCount: number; fields: { name: string; dataTypeID: number }[] }> {
    try {
      const result = await this.sql(sql, params || []);

      // Neon returns an array directly
      const rows = result as T[];
      return {
        rows,
        rowCount: rows.length,
        fields: rows.length > 0 ? Object.keys(rows[0] as object).map(name => ({ name, dataTypeID: 0 })) : [],
      };
    } catch (error) {
      throw convertDatabaseError(error);
    }
  }

  // ===========================================================================
  // Connection
  // ===========================================================================

  async testConnection(): Promise<{ connected: boolean; message: string; version?: string }> {
    try {
      const result = await this.query<{ version: string }>('SELECT version()');
      return {
        connected: true,
        message: 'Successfully connected to PostgreSQL',
        version: result.rows[0]?.version,
      };
    } catch (error) {
      if (error instanceof ConnectionError) {
        return { connected: false, message: error.message };
      }
      return {
        connected: false,
        message: error instanceof Error ? error.message : 'Connection failed',
      };
    }
  }

  // ===========================================================================
  // Query Execution
  // ===========================================================================

  async executeQuery<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<QueryResult<T>> {
    // Safety check: only allow SELECT, WITH, EXPLAIN, SHOW, etc.
    const normalizedSql = sql.trim().toUpperCase();
    const allowedPrefixes = ['SELECT', 'WITH', 'EXPLAIN', 'SHOW', 'TABLE', 'VALUES'];

    if (!allowedPrefixes.some(prefix => normalizedSql.startsWith(prefix))) {
      throw new QueryError(
        'Only read operations (SELECT, WITH, EXPLAIN, SHOW) are allowed through executeQuery. Use executeWrite for modifications.',
        undefined,
        sql
      );
    }

    const start = Date.now();
    const result = await this.query<T>(sql, params);
    const duration = Date.now() - start;

    return {
      rows: result.rows,
      rowCount: result.rowCount,
      fields: result.fields,
      duration,
    };
  }

  async executeWrite(sql: string, params?: unknown[]): Promise<ExecuteResult> {
    const normalizedSql = sql.trim().toUpperCase();

    // Determine command type
    let command = 'UNKNOWN';
    if (normalizedSql.startsWith('INSERT')) command = 'INSERT';
    else if (normalizedSql.startsWith('UPDATE')) command = 'UPDATE';
    else if (normalizedSql.startsWith('DELETE')) command = 'DELETE';
    else if (normalizedSql.startsWith('CREATE')) command = 'CREATE';
    else if (normalizedSql.startsWith('ALTER')) command = 'ALTER';
    else if (normalizedSql.startsWith('DROP')) command = 'DROP';
    else if (normalizedSql.startsWith('TRUNCATE')) command = 'TRUNCATE';
    else if (normalizedSql.startsWith('GRANT')) command = 'GRANT';
    else if (normalizedSql.startsWith('REVOKE')) command = 'REVOKE';

    const start = Date.now();
    try {
      const result = await this.sql(sql, params || []);
      const duration = Date.now() - start;

      return {
        rowCount: Array.isArray(result) ? result.length : 0,
        command,
        duration,
      };
    } catch (error) {
      throw convertDatabaseError(error);
    }
  }

  // ===========================================================================
  // Schema Introspection
  // ===========================================================================

  async listSchemas(): Promise<SchemaInfo[]> {
    const result = await this.query<SchemaInfo>(`
      SELECT
        schema_name,
        schema_owner as owner
      FROM information_schema.schemata
      WHERE schema_name NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
      ORDER BY schema_name
    `);
    return result.rows;
  }

  async listTables(schema = 'public'): Promise<TableInfo[]> {
    const result = await this.query<TableInfo>(`
      SELECT
        t.table_schema as schema_name,
        t.table_name,
        t.table_type,
        COALESCE(c.reltuples::bigint, 0) as row_estimate,
        pg_size_pretty(pg_total_relation_size(quote_ident(t.table_schema) || '.' || quote_ident(t.table_name))) as total_size,
        pg_size_pretty(pg_table_size(quote_ident(t.table_schema) || '.' || quote_ident(t.table_name))) as table_size,
        pg_size_pretty(pg_indexes_size(quote_ident(t.table_schema) || '.' || quote_ident(t.table_name))) as index_size,
        obj_description((quote_ident(t.table_schema) || '.' || quote_ident(t.table_name))::regclass, 'pg_class') as comment
      FROM information_schema.tables t
      LEFT JOIN pg_class c ON c.relname = t.table_name
        AND c.relnamespace = (SELECT oid FROM pg_namespace WHERE nspname = t.table_schema)
      WHERE t.table_schema = $1
        AND t.table_type IN ('BASE TABLE', 'VIEW', 'FOREIGN TABLE')
      ORDER BY t.table_name
    `, [schema]);
    return result.rows;
  }

  async describeTable(table: string, schema = 'public'): Promise<{
    table: TableInfo;
    columns: ColumnInfo[];
    indexes: IndexInfo[];
    constraints: ConstraintInfo[];
    foreignKeys: ForeignKeyInfo[];
  }> {
    const [tables, columns, indexes, constraints, foreignKeys] = await Promise.all([
      this.query<TableInfo>(`
        SELECT
          t.table_schema as schema_name,
          t.table_name,
          t.table_type,
          COALESCE(c.reltuples::bigint, 0) as row_estimate,
          pg_size_pretty(pg_total_relation_size(quote_ident(t.table_schema) || '.' || quote_ident(t.table_name))) as total_size,
          pg_size_pretty(pg_table_size(quote_ident(t.table_schema) || '.' || quote_ident(t.table_name))) as table_size,
          pg_size_pretty(pg_indexes_size(quote_ident(t.table_schema) || '.' || quote_ident(t.table_name))) as index_size,
          obj_description((quote_ident(t.table_schema) || '.' || quote_ident(t.table_name))::regclass, 'pg_class') as comment
        FROM information_schema.tables t
        LEFT JOIN pg_class c ON c.relname = t.table_name
          AND c.relnamespace = (SELECT oid FROM pg_namespace WHERE nspname = t.table_schema)
        WHERE t.table_schema = $1 AND t.table_name = $2
      `, [schema, table]),
      this.listColumns(table, schema),
      this.listIndexes(table, schema),
      this.listConstraints(table, schema),
      this.listForeignKeys(table, schema),
    ]);

    if (tables.rows.length === 0) {
      throw new QueryError(`Table '${schema}.${table}' not found`, '42P01');
    }

    return {
      table: tables.rows[0],
      columns,
      indexes,
      constraints,
      foreignKeys,
    };
  }

  async listColumns(table: string, schema = 'public'): Promise<ColumnInfo[]> {
    const result = await this.query<ColumnInfo>(`
      SELECT
        c.table_schema as schema_name,
        c.table_name,
        c.column_name,
        c.ordinal_position,
        c.data_type,
        c.udt_name,
        c.character_maximum_length,
        c.numeric_precision,
        c.numeric_scale,
        c.is_nullable = 'YES' as is_nullable,
        c.column_default,
        c.is_identity = 'YES' as is_identity,
        c.is_generated = 'ALWAYS' as is_generated,
        c.generation_expression,
        col_description((quote_ident(c.table_schema) || '.' || quote_ident(c.table_name))::regclass, c.ordinal_position) as comment
      FROM information_schema.columns c
      WHERE c.table_schema = $1 AND c.table_name = $2
      ORDER BY c.ordinal_position
    `, [schema, table]);
    return result.rows;
  }

  async listIndexes(table: string, schema = 'public'): Promise<IndexInfo[]> {
    const result = await this.query<IndexInfo>(`
      SELECT
        schemaname as schema_name,
        tablename as table_name,
        indexname as index_name,
        (SELECT indisunique FROM pg_index WHERE indexrelid = (quote_ident(schemaname) || '.' || quote_ident(indexname))::regclass) as is_unique,
        (SELECT indisprimary FROM pg_index WHERE indexrelid = (quote_ident(schemaname) || '.' || quote_ident(indexname))::regclass) as is_primary,
        (SELECT am.amname FROM pg_index i JOIN pg_class ic ON ic.oid = i.indexrelid JOIN pg_am am ON am.oid = ic.relam WHERE i.indexrelid = (quote_ident(schemaname) || '.' || quote_ident(indexname))::regclass) as index_type,
        (SELECT array_agg(a.attname ORDER BY array_position(i.indkey, a.attnum))
         FROM pg_index i
         JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
         WHERE i.indexrelid = (quote_ident(schemaname) || '.' || quote_ident(indexname))::regclass) as columns,
        indexdef as index_definition,
        pg_size_pretty(pg_relation_size((quote_ident(schemaname) || '.' || quote_ident(indexname))::regclass)) as index_size
      FROM pg_indexes
      WHERE schemaname = $1 AND tablename = $2
      ORDER BY indexname
    `, [schema, table]);
    return result.rows;
  }

  async listConstraints(table: string, schema = 'public'): Promise<ConstraintInfo[]> {
    const result = await this.query<ConstraintInfo>(`
      SELECT
        n.nspname as schema_name,
        c.relname as table_name,
        con.conname as constraint_name,
        CASE con.contype
          WHEN 'p' THEN 'PRIMARY KEY'
          WHEN 'f' THEN 'FOREIGN KEY'
          WHEN 'u' THEN 'UNIQUE'
          WHEN 'c' THEN 'CHECK'
          WHEN 'x' THEN 'EXCLUSION'
        END as constraint_type,
        (SELECT array_agg(a.attname ORDER BY array_position(con.conkey, a.attnum))
         FROM pg_attribute a
         WHERE a.attrelid = c.oid AND a.attnum = ANY(con.conkey)) as columns,
        pg_get_constraintdef(con.oid) as definition,
        CASE WHEN con.confrelid > 0 THEN (SELECT relname FROM pg_class WHERE oid = con.confrelid) END as referenced_table,
        CASE WHEN con.confrelid > 0 THEN
          (SELECT array_agg(a.attname ORDER BY array_position(con.confkey, a.attnum))
           FROM pg_attribute a
           WHERE a.attrelid = con.confrelid AND a.attnum = ANY(con.confkey))
        END as referenced_columns,
        CASE con.confupdtype WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT' WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL' WHEN 'd' THEN 'SET DEFAULT' END as on_update,
        CASE con.confdeltype WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT' WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL' WHEN 'd' THEN 'SET DEFAULT' END as on_delete
      FROM pg_constraint con
      JOIN pg_class c ON c.oid = con.conrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = $1 AND c.relname = $2
      ORDER BY con.conname
    `, [schema, table]);
    return result.rows;
  }

  async listForeignKeys(table: string, schema = 'public'): Promise<ForeignKeyInfo[]> {
    const result = await this.query<ForeignKeyInfo>(`
      SELECT
        con.conname as constraint_name,
        n.nspname as schema_name,
        c.relname as table_name,
        (SELECT array_agg(a.attname ORDER BY array_position(con.conkey, a.attnum))
         FROM pg_attribute a
         WHERE a.attrelid = c.oid AND a.attnum = ANY(con.conkey)) as columns,
        nf.nspname as referenced_schema,
        cf.relname as referenced_table,
        (SELECT array_agg(a.attname ORDER BY array_position(con.confkey, a.attnum))
         FROM pg_attribute a
         WHERE a.attrelid = con.confrelid AND a.attnum = ANY(con.confkey)) as referenced_columns,
        CASE con.confupdtype WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT' WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL' WHEN 'd' THEN 'SET DEFAULT' END as on_update,
        CASE con.confdeltype WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT' WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL' WHEN 'd' THEN 'SET DEFAULT' END as on_delete
      FROM pg_constraint con
      JOIN pg_class c ON c.oid = con.conrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_class cf ON cf.oid = con.confrelid
      JOIN pg_namespace nf ON nf.oid = cf.relnamespace
      WHERE con.contype = 'f' AND n.nspname = $1 AND c.relname = $2
      ORDER BY con.conname
    `, [schema, table]);
    return result.rows;
  }

  // ===========================================================================
  // Query Analysis
  // ===========================================================================

  async explainQuery(
    sql: string,
    params?: unknown[],
    options: { analyze?: boolean; buffers?: boolean; format?: 'text' | 'json' } = {}
  ): Promise<QueryPlan | string> {
    const { analyze = false, buffers = false, format = 'json' } = options;

    // Build EXPLAIN options
    const explainOptions: string[] = [];
    if (analyze) explainOptions.push('ANALYZE');
    if (buffers) explainOptions.push('BUFFERS');
    explainOptions.push(`FORMAT ${format.toUpperCase()}`);

    const explainSql = `EXPLAIN (${explainOptions.join(', ')}) ${sql}`;
    const result = await this.query<{ 'QUERY PLAN': string | object }>(explainSql, params);

    if (format === 'json') {
      // JSON format returns array with single object containing the plan
      const planData = result.rows[0]?.['QUERY PLAN'];
      if (Array.isArray(planData)) {
        const plan = planData[0] as { Plan: QueryPlan['plan']; 'Execution Time'?: number; 'Planning Time'?: number };
        return {
          plan: plan.Plan,
          execution_time: plan['Execution Time'],
          planning_time: plan['Planning Time'],
          total_cost: plan.Plan['Total Cost'] || 0,
        };
      }
    }

    // Text format returns multiple rows
    return result.rows.map(r => r['QUERY PLAN']).join('\n');
  }

  // ===========================================================================
  // Database Information
  // ===========================================================================

  async getDatabaseInfo(): Promise<DatabaseInfo> {
    const result = await this.query<DatabaseInfo>(`
      SELECT
        version() as version,
        current_setting('server_version_num')::int as version_num,
        current_database() as database_name,
        pg_size_pretty(pg_database_size(current_database())) as database_size,
        current_user,
        current_schema() as current_schema,
        current_setting('server_encoding') as server_encoding,
        current_setting('client_encoding') as client_encoding,
        current_setting('TimeZone') as timezone,
        current_setting('max_connections')::int as max_connections,
        (SELECT count(*) FROM pg_stat_activity WHERE datname = current_database())::int as active_connections
    `);
    return result.rows[0];
  }

  async listExtensions(): Promise<ExtensionInfo[]> {
    const result = await this.query<ExtensionInfo>(`
      SELECT
        e.extname as name,
        e.extversion as version,
        n.nspname as schema,
        c.description,
        true as installed,
        true as available
      FROM pg_extension e
      JOIN pg_namespace n ON n.oid = e.extnamespace
      LEFT JOIN pg_description c ON c.objoid = e.oid AND c.classoid = 'pg_extension'::regclass
      ORDER BY e.extname
    `);
    return result.rows;
  }

  async getTableStats(table: string, schema = 'public'): Promise<TableStats> {
    const result = await this.query<TableStats>(`
      SELECT
        schemaname as schema_name,
        relname as table_name,
        n_live_tup as live_tuples,
        n_dead_tup as dead_tuples,
        COALESCE(c.reltuples::bigint, 0) as row_estimate,
        last_vacuum::text,
        last_autovacuum::text,
        last_analyze::text,
        last_autoanalyze::text,
        seq_scan as sequential_scans,
        seq_tup_read as sequential_tuples_read,
        idx_scan as index_scans,
        idx_tup_fetch as index_tuples_fetched,
        n_tup_ins as inserts,
        n_tup_upd as updates,
        n_tup_del as deletes
      FROM pg_stat_user_tables s
      JOIN pg_class c ON c.relname = s.relname AND c.relnamespace = (SELECT oid FROM pg_namespace WHERE nspname = s.schemaname)
      WHERE schemaname = $1 AND relname = $2
    `, [schema, table]);

    if (result.rows.length === 0) {
      throw new QueryError(`Table '${schema}.${table}' not found`, '42P01');
    }

    return result.rows[0];
  }

  // ===========================================================================
  // Functions and Procedures
  // ===========================================================================

  async listFunctions(schema = 'public'): Promise<FunctionInfo[]> {
    const result = await this.query<FunctionInfo>(`
      SELECT
        n.nspname as schema_name,
        p.proname as function_name,
        pg_get_function_result(p.oid) as result_type,
        pg_get_function_arguments(p.oid) as argument_types,
        CASE p.prokind
          WHEN 'f' THEN 'function'
          WHEN 'p' THEN 'procedure'
          WHEN 'a' THEN 'aggregate'
          WHEN 'w' THEN 'window'
        END as function_type,
        CASE p.provolatile
          WHEN 'i' THEN 'IMMUTABLE'
          WHEN 's' THEN 'STABLE'
          WHEN 'v' THEN 'VOLATILE'
        END as volatility,
        p.proisstrict as is_strict,
        p.prosecdef as security_definer,
        l.lanname as language,
        obj_description(p.oid, 'pg_proc') as comment
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      JOIN pg_language l ON l.oid = p.prolang
      WHERE n.nspname = $1
        AND p.prokind IN ('f', 'p', 'a', 'w')
      ORDER BY p.proname
    `, [schema]);
    return result.rows;
  }

  async getFunctionDefinition(name: string, schema = 'public'): Promise<string> {
    const result = await this.query<{ definition: string }>(`
      SELECT pg_get_functiondef(p.oid) as definition
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = $1 AND p.proname = $2
      LIMIT 1
    `, [schema, name]);

    if (result.rows.length === 0) {
      throw new QueryError(`Function '${schema}.${name}' not found`, '42883');
    }

    return result.rows[0].definition;
  }

  // ===========================================================================
  // Triggers
  // ===========================================================================

  async listTriggers(table?: string, schema = 'public'): Promise<TriggerDefinition[]> {
    let sql = `
      SELECT
        n.nspname as schema_name,
        c.relname as table_name,
        t.tgname as trigger_name,
        CASE
          WHEN t.tgtype & 2 = 2 THEN 'BEFORE'
          WHEN t.tgtype & 64 = 64 THEN 'INSTEAD OF'
          ELSE 'AFTER'
        END as timing,
        CASE
          WHEN t.tgtype & 4 = 4 THEN 'INSERT'
          WHEN t.tgtype & 8 = 8 THEN 'DELETE'
          WHEN t.tgtype & 16 = 16 THEN 'UPDATE'
          WHEN t.tgtype & 32 = 32 THEN 'TRUNCATE'
        END as event,
        CASE WHEN t.tgtype & 1 = 1 THEN 'ROW' ELSE 'STATEMENT' END as level,
        pn.nspname as function_schema,
        p.proname as function_name,
        t.tgenabled != 'D' as enabled,
        pg_get_triggerdef(t.oid) as definition
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_proc p ON p.oid = t.tgfoid
      JOIN pg_namespace pn ON pn.oid = p.pronamespace
      WHERE NOT t.tgisinternal
        AND n.nspname = $1
    `;
    const params: string[] = [schema];

    if (table) {
      sql += ' AND c.relname = $2';
      params.push(table);
    }

    sql += ' ORDER BY c.relname, t.tgname';

    const result = await this.query<TriggerDefinition>(sql, params);
    return result.rows;
  }

  // ===========================================================================
  // Sequences
  // ===========================================================================

  async listSequences(schema = 'public'): Promise<SequenceInfo[]> {
    const result = await this.query<SequenceInfo>(`
      SELECT
        schemaname as schema_name,
        sequencename as sequence_name,
        data_type,
        start_value,
        min_value,
        max_value,
        increment_by as increment,
        cycle as cycle,
        cache_size,
        last_value,
        (SELECT d.objid::regclass::text
         FROM pg_depend d
         WHERE d.refobjid = (quote_ident(schemaname) || '.' || quote_ident(sequencename))::regclass
           AND d.deptype = 'a'
         LIMIT 1) as owner_table
      FROM pg_sequences
      WHERE schemaname = $1
      ORDER BY sequencename
    `, [schema]);
    return result.rows;
  }

  // ===========================================================================
  // Roles and Permissions
  // ===========================================================================

  async listRoles(): Promise<RoleInfo[]> {
    const result = await this.query<RoleInfo>(`
      SELECT
        r.rolname as role_name,
        r.rolsuper as is_superuser,
        r.rolcreatedb as can_create_db,
        r.rolcreaterole as can_create_role,
        r.rolcanlogin as can_login,
        r.rolinherit as inherit,
        r.rolreplication as replication,
        r.rolconnlimit as connection_limit,
        r.rolvaliduntil::text as valid_until,
        ARRAY(SELECT b.rolname FROM pg_auth_members m JOIN pg_roles b ON b.oid = m.roleid WHERE m.member = r.oid) as member_of
      FROM pg_roles r
      WHERE r.rolname !~ '^pg_'
      ORDER BY r.rolname
    `);
    return result.rows;
  }

  async listTablePrivileges(table: string, schema = 'public'): Promise<TablePrivilege[]> {
    const result = await this.query<TablePrivilege>(`
      SELECT
        table_schema as schema_name,
        table_name,
        grantee,
        privilege_type,
        is_grantable = 'YES' as is_grantable
      FROM information_schema.table_privileges
      WHERE table_schema = $1 AND table_name = $2
      ORDER BY grantee, privilege_type
    `, [schema, table]);
    return result.rows;
  }

  // ===========================================================================
  // Active Connections
  // ===========================================================================

  async listConnections(): Promise<ConnectionInfo[]> {
    const result = await this.query<ConnectionInfo>(`
      SELECT
        pid,
        datname as database,
        usename as user,
        application_name,
        client_addr::text,
        client_port,
        backend_start::text,
        state,
        query,
        query_start::text,
        wait_event_type,
        wait_event
      FROM pg_stat_activity
      WHERE datname = current_database()
      ORDER BY backend_start
    `);
    return result.rows;
  }

  // ===========================================================================
  // Settings
  // ===========================================================================

  async getSettings(pattern?: string): Promise<Array<{ name: string; setting: string; description: string }>> {
    let sql = `
      SELECT
        name,
        setting,
        short_desc as description
      FROM pg_settings
    `;
    const params: string[] = [];

    if (pattern) {
      sql += ' WHERE name LIKE $1';
      params.push(`%${pattern}%`);
    }

    sql += ' ORDER BY name';

    const result = await this.query<{ name: string; setting: string; description: string }>(sql, params);
    return result.rows;
  }
}

// =============================================================================
// Factory Function
// =============================================================================

/**
 * Create a PostgreSQL client instance with tenant-specific credentials.
 *
 * MULTI-TENANT: Each request provides its own credentials via headers,
 * allowing a single server deployment to serve multiple tenants.
 *
 * @param credentials - Tenant credentials parsed from request headers
 */
export function createPostgresClient(credentials: PostgresCredentials): PostgresClient {
  return new PostgresClientImpl(credentials);
}
