/**
 * PostgreSQL Entity Types
 *
 * Data structures for PostgreSQL database operations.
 */

// =============================================================================
// Query Results
// =============================================================================

export interface QueryResult<T = Record<string, unknown>> {
  /** Array of rows returned */
  rows: T[];
  /** Number of rows returned */
  rowCount: number;
  /** Column metadata */
  fields: FieldInfo[];
  /** Execution time in milliseconds */
  duration?: number;
}

export interface FieldInfo {
  name: string;
  dataTypeID: number;
  dataTypeName?: string;
}

export interface ExecuteResult {
  /** Number of rows affected */
  rowCount: number;
  /** Command executed (INSERT, UPDATE, DELETE, etc.) */
  command: string;
  /** Execution time in milliseconds */
  duration?: number;
}

// =============================================================================
// Schema Introspection
// =============================================================================

export interface SchemaInfo {
  schema_name: string;
  owner: string;
}

export interface TableInfo {
  schema_name: string;
  table_name: string;
  table_type: 'BASE TABLE' | 'VIEW' | 'FOREIGN TABLE';
  row_estimate: number;
  total_size: string;
  table_size: string;
  index_size: string;
  comment?: string;
}

export interface ColumnInfo {
  schema_name: string;
  table_name: string;
  column_name: string;
  ordinal_position: number;
  data_type: string;
  udt_name: string;
  character_maximum_length?: number;
  numeric_precision?: number;
  numeric_scale?: number;
  is_nullable: boolean;
  column_default?: string;
  is_identity: boolean;
  is_generated: boolean;
  generation_expression?: string;
  comment?: string;
}

export interface IndexInfo {
  schema_name: string;
  table_name: string;
  index_name: string;
  is_unique: boolean;
  is_primary: boolean;
  index_type: string;
  columns: string[];
  index_definition: string;
  index_size: string;
}

export interface ConstraintInfo {
  schema_name: string;
  table_name: string;
  constraint_name: string;
  constraint_type: 'PRIMARY KEY' | 'FOREIGN KEY' | 'UNIQUE' | 'CHECK' | 'EXCLUSION';
  columns: string[];
  definition: string;
  referenced_table?: string;
  referenced_columns?: string[];
  on_update?: string;
  on_delete?: string;
}

export interface ForeignKeyInfo {
  constraint_name: string;
  schema_name: string;
  table_name: string;
  columns: string[];
  referenced_schema: string;
  referenced_table: string;
  referenced_columns: string[];
  on_update: string;
  on_delete: string;
}

// =============================================================================
// Database Information
// =============================================================================

export interface DatabaseInfo {
  version: string;
  version_num: number;
  database_name: string;
  database_size: string;
  current_user: string;
  current_schema: string;
  server_encoding: string;
  client_encoding: string;
  timezone: string;
  max_connections: number;
  active_connections: number;
  uptime?: string;
}

export interface ExtensionInfo {
  name: string;
  version: string;
  schema: string;
  description?: string;
  installed: boolean;
  available: boolean;
}

export interface TableStats {
  schema_name: string;
  table_name: string;
  row_estimate: number;
  dead_tuples: number;
  live_tuples: number;
  last_vacuum?: string;
  last_autovacuum?: string;
  last_analyze?: string;
  last_autoanalyze?: string;
  sequential_scans: number;
  sequential_tuples_read: number;
  index_scans: number;
  index_tuples_fetched: number;
  inserts: number;
  updates: number;
  deletes: number;
}

// =============================================================================
// Query Plan
// =============================================================================

export interface QueryPlan {
  plan: QueryPlanNode;
  execution_time?: number;
  planning_time?: number;
  total_cost: number;
  triggers?: TriggerInfo[];
}

export interface QueryPlanNode {
  'Node Type': string;
  'Startup Cost'?: number;
  'Total Cost'?: number;
  'Plan Rows'?: number;
  'Plan Width'?: number;
  'Actual Startup Time'?: number;
  'Actual Total Time'?: number;
  'Actual Rows'?: number;
  'Actual Loops'?: number;
  Plans?: QueryPlanNode[];
  [key: string]: unknown;
}

export interface TriggerInfo {
  name: string;
  relation: string;
  time: number;
  calls: number;
}

// =============================================================================
// Functions and Procedures
// =============================================================================

export interface FunctionInfo {
  schema_name: string;
  function_name: string;
  result_type: string;
  argument_types: string;
  function_type: 'function' | 'procedure' | 'aggregate' | 'window';
  volatility: 'IMMUTABLE' | 'STABLE' | 'VOLATILE';
  is_strict: boolean;
  security_definer: boolean;
  language: string;
  source?: string;
  comment?: string;
}

// =============================================================================
// Triggers
// =============================================================================

export interface TriggerDefinition {
  schema_name: string;
  table_name: string;
  trigger_name: string;
  event: string;
  timing: 'BEFORE' | 'AFTER' | 'INSTEAD OF';
  level: 'ROW' | 'STATEMENT';
  function_schema: string;
  function_name: string;
  enabled: boolean;
  definition: string;
}

// =============================================================================
// Sequences
// =============================================================================

export interface SequenceInfo {
  schema_name: string;
  sequence_name: string;
  data_type: string;
  start_value: number;
  min_value: number;
  max_value: number;
  increment: number;
  cycle: boolean;
  cache_size: number;
  last_value?: number;
  owner_table?: string;
  owner_column?: string;
}

// =============================================================================
// Roles and Permissions
// =============================================================================

export interface RoleInfo {
  role_name: string;
  is_superuser: boolean;
  can_create_db: boolean;
  can_create_role: boolean;
  can_login: boolean;
  inherit: boolean;
  replication: boolean;
  connection_limit: number;
  valid_until?: string;
  member_of: string[];
}

export interface TablePrivilege {
  schema_name: string;
  table_name: string;
  grantee: string;
  privilege_type: string;
  is_grantable: boolean;
}

// =============================================================================
// Connection and Session
// =============================================================================

export interface ConnectionInfo {
  pid: number;
  database: string;
  user: string;
  application_name?: string;
  client_addr?: string;
  client_port?: number;
  backend_start: string;
  state: string;
  query?: string;
  query_start?: string;
  wait_event_type?: string;
  wait_event?: string;
}

// =============================================================================
// Pagination
// =============================================================================

export interface PaginationParams {
  /** Number of items to return */
  limit?: number;
  /** Offset for pagination */
  offset?: number;
}

export interface PaginatedResponse<T> {
  /** Array of items */
  items: T[];
  /** Number of items in this response */
  count: number;
  /** Total count (if available) */
  total?: number;
  /** Whether more items are available */
  hasMore: boolean;
  /** Offset for next page */
  nextOffset?: number;
}

// =============================================================================
// Response Format
// =============================================================================

export type ResponseFormat = 'json' | 'markdown' | 'table';
