import {
  AGENT_ROLES,
  SOURCE_KEYS,
  STATUS_UPDATE_STATUSES,
  TASK_STATUSES,
  type AgentRole,
  type Quota,
  type QuotaPreviousSample,
  type SourceKey,
  type SourceSnapshot,
  type StatusUpdate,
  type StatusUpdateStatus,
  type Task,
  type TaskStatus,
} from './types';

export const SCHEMA_VERSION = 1 as const;
export const MAX_ITEMS_PER_SNAPSHOT = 100;
export const MAX_SNAPSHOT_BYTES = 64 * 1024;

export const TEXT_LIMITS = {
  id: 128,
  revision: 200,
  short: 200,
  summary: 500,
  service: 80,
  scope: 120,
  unit: 40,
  reference: 2_048,
} as const;

const MAX_ISSUES = 20;

const UTC_TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/;

const FORBIDDEN_CONTROL_PATTERN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

export type ValidationIssueCode =
  | 'not_an_object'
  | 'invalid_json'
  | 'too_large'
  | 'missing_field'
  | 'unknown_field'
  | 'invalid_type'
  | 'invalid_value'
  | 'empty_value'
  | 'too_long'
  | 'invalid_schema_version'
  | 'invalid_enum'
  | 'invalid_timestamp'
  | 'invalid_reference'
  | 'duplicate_id'
  | 'too_many_items';

export type ValidationIssue = {
  readonly path: string;
  readonly code: ValidationIssueCode;
  readonly message: string;
};

export type ValidationSuccess = {
  readonly ok: true;
  readonly snapshot: SourceSnapshot;
};

export type ValidationFailure = {
  readonly ok: false;
  readonly issues: readonly ValidationIssue[];
};

export type ValidationResult = ValidationSuccess | ValidationFailure;

type JsonObject = Record<string, unknown>;

class IssueCollector {
  readonly issues: ValidationIssue[] = [];

  add(path: string, code: ValidationIssueCode, message: string): void {
    if (this.issues.length >= MAX_ISSUES) return;
    this.issues.push({ path, code, message });
  }

  get failed(): boolean {
    return this.issues.length > 0;
  }
}

function failure(issues: readonly ValidationIssue[]): ValidationFailure {
  return { ok: false, issues };
}

const encoder = new TextEncoder();

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function utf8Bytes(text: string): number {
  return encoder.encode(text).byteLength;
}

function sizeofAsJson(value: unknown): number | undefined {
  try {
    const json = JSON.stringify(value);
    return json === undefined ? undefined : utf8Bytes(json);
  } catch {
    return undefined;
  }
}

function checkFieldSet(
  value: JsonObject,
  path: string,
  required: readonly string[],
  optional: readonly string[],
  issues: IssueCollector,
): void {
  for (const key of required) {
    if (!Object.hasOwn(value, key)) {
      issues.add(`${path}.${key}`, 'missing_field', '必須項目がありません。');
    }
  }

  const allowed = new Set([...required, ...optional]);
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      issues.add(`${path}.${key}`, 'unknown_field', '使用できない項目です。');
    }
  }
}

function readString(
  value: JsonObject,
  key: string,
  path: string,
  maxLength: number,
  issues: IssueCollector,
): string | undefined {
  const field = value[key];
  if (typeof field !== 'string') {
    issues.add(path, 'invalid_type', '文字列である必要があります。');
    return undefined;
  }
  if (field.trim().length === 0) {
    issues.add(path, 'empty_value', '空の値は使用できません。');
    return undefined;
  }
  if (field.length > maxLength) {
    issues.add(path, 'too_long', `${maxLength}文字以内である必要があります。`);
    return undefined;
  }
  if (FORBIDDEN_CONTROL_PATTERN.test(field)) {
    issues.add(path, 'invalid_value', '制御文字を含めることはできません。');
    return undefined;
  }
  return field;
}

function readOptionalString(
  value: JsonObject,
  key: string,
  path: string,
  maxLength: number,
  issues: IssueCollector,
): string | undefined {
  if (!Object.hasOwn(value, key)) return undefined;
  return readString(value, key, path, maxLength, issues);
}

function readEnum<T extends string>(
  value: JsonObject,
  key: string,
  path: string,
  allowed: readonly T[],
  issues: IssueCollector,
): T | undefined {
  const field = value[key];
  if (typeof field !== 'string') {
    issues.add(path, 'invalid_type', '文字列である必要があります。');
    return undefined;
  }
  if (!(allowed as readonly string[]).includes(field)) {
    issues.add(path, 'invalid_enum', `次のいずれかである必要があります: ${allowed.join(', ')}`);
    return undefined;
  }
  return field as T;
}

/**
 * Accepts only UTC ISO-8601 timestamps and returns the canonical
 * `YYYY-MM-DDTHH:mm:ss.sssZ` representation used for comparisons.
 */
export function normalizeUtcTimestamp(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const match = UTC_TIMESTAMP_PATTERN.exec(value);
  if (match === null) return undefined;

  const [, year, month, day, hour, minute, second, fraction = '0'] = match;
  const date = new Date(0);
  date.setUTCFullYear(Number(year), Number(month) - 1, Number(day));
  date.setUTCHours(
    Number(hour),
    Number(minute),
    Number(second),
    Number(fraction.padEnd(3, '0')),
  );

  const expected = `${year}-${month}-${day}T${hour}:${minute}:${second}`;
  if (date.toISOString().slice(0, 19) !== expected) return undefined;
  return date.toISOString();
}

function readTimestamp(
  value: JsonObject,
  key: string,
  path: string,
  issues: IssueCollector,
): string | undefined {
  const field = value[key];
  if (typeof field !== 'string') {
    issues.add(path, 'invalid_type', '文字列である必要があります。');
    return undefined;
  }
  const normalized = normalizeUtcTimestamp(field);
  if (normalized === undefined) {
    issues.add(path, 'invalid_timestamp', 'UTCのISO-8601形式である必要があります。');
    return undefined;
  }
  return normalized;
}

function readOptionalTimestamp(
  value: JsonObject,
  key: string,
  path: string,
  issues: IssueCollector,
): string | undefined {
  if (!Object.hasOwn(value, key)) return undefined;
  return readTimestamp(value, key, path, issues);
}

function readNumber(
  value: JsonObject,
  key: string,
  path: string,
  issues: IssueCollector,
  options: { readonly minimum?: number; readonly exclusiveMinimum?: boolean } = {},
): number | undefined {
  const field = value[key];
  if (typeof field !== 'number' || !Number.isFinite(field)) {
    issues.add(path, 'invalid_type', '有限の数値である必要があります。');
    return undefined;
  }
  if (options.minimum !== undefined) {
    const tooSmall = options.exclusiveMinimum
      ? field <= options.minimum
      : field < options.minimum;
    if (tooSmall) {
      issues.add(
        path,
        'invalid_value',
        options.exclusiveMinimum
          ? `${options.minimum}より大きい値である必要があります。`
          : `${options.minimum}以上の値である必要があります。`,
      );
      return undefined;
    }
  }
  return field;
}

function readRemaining(
  value: JsonObject,
  path: string,
  issues: IssueCollector,
): number | null | undefined {
  if (!Object.hasOwn(value, 'remaining')) {
    issues.add(path, 'missing_field', '必須項目がありません。');
    return undefined;
  }
  if (value.remaining === null) return null;
  return readNumber(value, 'remaining', path, issues, { minimum: 0 });
}

function readSourceRef(
  value: JsonObject,
  path: string,
  issues: IssueCollector,
  required: boolean,
): string | undefined {
  const field = required
    ? readString(value, 'sourceRef', path, TEXT_LIMITS.reference, issues)
    : readOptionalString(value, 'sourceRef', path, TEXT_LIMITS.reference, issues);
  if (field === undefined) return undefined;

  let url: URL;
  try {
    url = new URL(field);
  } catch {
    issues.add(path, 'invalid_reference', '有効なURLである必要があります。');
    return undefined;
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') {
    issues.add(path, 'invalid_reference', '認証情報を含まないHTTPSのURLである必要があります。');
    return undefined;
  }
  return field;
}

function validateTask(value: unknown, path: string, issues: IssueCollector): Task | undefined {
  if (!isJsonObject(value)) {
    issues.add(path, 'not_an_object', 'オブジェクトである必要があります。');
    return undefined;
  }

  checkFieldSet(
    value,
    path,
    ['id', 'agentRole', 'title', 'status', 'updatedAt'],
    ['dueAt', 'sourceRef'],
    issues,
  );

  const id = readString(value, 'id', `${path}.id`, TEXT_LIMITS.id, issues);
  const agentRole = readEnum<AgentRole>(
    value,
    'agentRole',
    `${path}.agentRole`,
    AGENT_ROLES,
    issues,
  );
  const title = readString(value, 'title', `${path}.title`, TEXT_LIMITS.short, issues);
  const status = readEnum<TaskStatus>(
    value,
    'status',
    `${path}.status`,
    TASK_STATUSES,
    issues,
  );
  const updatedAt = readTimestamp(value, 'updatedAt', `${path}.updatedAt`, issues);
  const dueAt = readOptionalTimestamp(value, 'dueAt', `${path}.dueAt`, issues);
  const sourceRef = readSourceRef(value, `${path}.sourceRef`, issues, false);

  if (
    id === undefined ||
    agentRole === undefined ||
    title === undefined ||
    status === undefined ||
    updatedAt === undefined
  ) {
    return undefined;
  }

  return {
    id,
    agentRole,
    title,
    status,
    updatedAt,
    ...(dueAt === undefined ? {} : { dueAt }),
    ...(sourceRef === undefined ? {} : { sourceRef }),
  };
}

function validatePreviousSample(
  value: unknown,
  path: string,
  quotaObservedAt: string | undefined,
  issues: IssueCollector,
): QuotaPreviousSample | undefined {
  if (!isJsonObject(value)) {
    issues.add(path, 'not_an_object', 'オブジェクトである必要があります。');
    return undefined;
  }

  checkFieldSet(value, path, ['remaining', 'observedAt'], [], issues);

  const remaining = readNumber(value, 'remaining', `${path}.remaining`, issues, {
    minimum: 0,
  });
  const observedAt = readTimestamp(value, 'observedAt', `${path}.observedAt`, issues);

  if (
    remaining !== undefined &&
    observedAt !== undefined &&
    quotaObservedAt !== undefined &&
    Date.parse(observedAt) >= Date.parse(quotaObservedAt)
  ) {
    issues.add(
      `${path}.observedAt`,
      'invalid_value',
      '前回値は現在の観測時刻より前である必要があります。',
    );
    return undefined;
  }

  if (remaining === undefined || observedAt === undefined) return undefined;
  return { remaining, observedAt };
}

function validateQuota(
  value: unknown,
  path: string,
  issues: IssueCollector,
): Quota | undefined {
  if (!isJsonObject(value)) {
    issues.add(path, 'not_an_object', 'オブジェクトである必要があります。');
    return undefined;
  }

  checkFieldSet(
    value,
    path,
    ['id', 'service', 'scope', 'unit', 'remaining', 'observedAt'],
    ['limit', 'resetAt', 'previous'],
    issues,
  );

  const id = readString(value, 'id', `${path}.id`, TEXT_LIMITS.id, issues);
  const service = readString(
    value,
    'service',
    `${path}.service`,
    TEXT_LIMITS.service,
    issues,
  );
  const scope = readString(value, 'scope', `${path}.scope`, TEXT_LIMITS.scope, issues);
  const unit = readString(value, 'unit', `${path}.unit`, TEXT_LIMITS.unit, issues);
  const remaining = readRemaining(value, `${path}.remaining`, issues);
  const observedAt = readTimestamp(value, 'observedAt', `${path}.observedAt`, issues);
  const limit = Object.hasOwn(value, 'limit')
    ? readNumber(value, 'limit', `${path}.limit`, issues, {
        minimum: 0,
        exclusiveMinimum: true,
      })
    : undefined;
  const resetAt = readOptionalTimestamp(value, 'resetAt', `${path}.resetAt`, issues);
  const previous = Object.hasOwn(value, 'previous')
    ? validatePreviousSample(value.previous, `${path}.previous`, observedAt, issues)
    : undefined;

  if (
    id === undefined ||
    service === undefined ||
    scope === undefined ||
    unit === undefined ||
    remaining === undefined ||
    observedAt === undefined
  ) {
    return undefined;
  }

  return {
    id,
    service,
    scope,
    unit,
    remaining,
    observedAt,
    ...(limit === undefined ? {} : { limit }),
    ...(resetAt === undefined ? {} : { resetAt }),
    ...(previous === undefined ? {} : { previous }),
  };
}

function validateStatusUpdate(
  value: unknown,
  path: string,
  issues: IssueCollector,
): StatusUpdate | undefined {
  if (!isJsonObject(value)) {
    issues.add(path, 'not_an_object', 'オブジェクトである必要があります。');
    return undefined;
  }

  checkFieldSet(
    value,
    path,
    ['id', 'agentRole', 'status', 'summary', 'publishedAt', 'sourceRef'],
    [],
    issues,
  );

  const id = readString(value, 'id', `${path}.id`, TEXT_LIMITS.id, issues);
  const agentRole = readEnum<AgentRole>(
    value,
    'agentRole',
    `${path}.agentRole`,
    AGENT_ROLES,
    issues,
  );
  const status = readEnum<StatusUpdateStatus>(
    value,
    'status',
    `${path}.status`,
    STATUS_UPDATE_STATUSES,
    issues,
  );
  const summary = readString(
    value,
    'summary',
    `${path}.summary`,
    TEXT_LIMITS.summary,
    issues,
  );
  const publishedAt = readTimestamp(
    value,
    'publishedAt',
    `${path}.publishedAt`,
    issues,
  );
  const sourceRef = readSourceRef(value, `${path}.sourceRef`, issues, true);

  if (
    id === undefined ||
    agentRole === undefined ||
    status === undefined ||
    summary === undefined ||
    publishedAt === undefined ||
    sourceRef === undefined
  ) {
    return undefined;
  }

  return { id, agentRole, status, summary, publishedAt, sourceRef };
}

function validateItems(
  source: SourceKey,
  value: unknown,
  path: string,
  issues: IssueCollector,
): readonly Task[] | readonly Quota[] | readonly StatusUpdate[] | undefined {
  if (!Array.isArray(value)) {
    issues.add(path, 'invalid_type', '配列である必要があります。');
    return undefined;
  }
  if (value.length > MAX_ITEMS_PER_SNAPSHOT) {
    issues.add(
      path,
      'too_many_items',
      `1件の取込につき${MAX_ITEMS_PER_SNAPSHOT}件までです。`,
    );
    return undefined;
  }

  const seenIds = new Set<string>();
  const items: (Task | Quota | StatusUpdate)[] = [];

  for (const [index, entry] of value.entries()) {
    const itemPath = `${path}[${index}]`;
    const item =
      source === 'tasks'
        ? validateTask(entry, itemPath, issues)
        : source === 'quotas'
          ? validateQuota(entry, itemPath, issues)
          : validateStatusUpdate(entry, itemPath, issues);

    if (item === undefined) continue;
    if (seenIds.has(item.id)) {
      issues.add(`${itemPath}.id`, 'duplicate_id', '同じ取込内でIDが重複しています。');
      continue;
    }
    seenIds.add(item.id);
    items.push(item);
  }

  return items as readonly Task[] | readonly Quota[] | readonly StatusUpdate[];
}

function validateStructure(value: unknown): ValidationResult {
  const issues = new IssueCollector();

  if (!isJsonObject(value)) {
    issues.add('$', 'not_an_object', '取込データはオブジェクトである必要があります。');
    return failure(issues.issues);
  }

  checkFieldSet(
    value,
    '$',
    ['schemaVersion', 'source', 'revision', 'observedAt', 'items'],
    [],
    issues,
  );

  if (Object.hasOwn(value, 'schemaVersion') && value.schemaVersion !== SCHEMA_VERSION) {
    issues.add(
      '$.schemaVersion',
      'invalid_schema_version',
      `schemaVersionは${SCHEMA_VERSION}である必要があります。`,
    );
  }

  const source = readEnum<SourceKey>(value, 'source', '$.source', SOURCE_KEYS, issues);
  const revision = readString(
    value,
    'revision',
    '$.revision',
    TEXT_LIMITS.revision,
    issues,
  );
  const observedAt = readTimestamp(value, 'observedAt', '$.observedAt', issues);
  const items = Object.hasOwn(value, 'items')
    ? source === undefined
      ? undefined
      : validateItems(source, value.items, '$.items', issues)
    : undefined;

  if (issues.failed || source === undefined || revision === undefined || observedAt === undefined) {
    return failure(issues.issues);
  }
  if (items === undefined) {
    // validateItems always records an issue before returning undefined.
    return failure(
      issues.issues.length > 0
        ? issues.issues
        : [{ path: '$.items', code: 'invalid_type', message: '配列である必要があります。' }],
    );
  }

  const envelope = { schemaVersion: SCHEMA_VERSION, source, revision, observedAt };

  if (source === 'tasks') {
    return { ok: true, snapshot: { ...envelope, source, items: items as readonly Task[] } };
  }
  if (source === 'quotas') {
    return { ok: true, snapshot: { ...envelope, source, items: items as readonly Quota[] } };
  }
  return {
    ok: true,
    snapshot: { ...envelope, source, items: items as readonly StatusUpdate[] },
  };
}

/**
 * Validates a parsed snapshot against the versioned import contract.
 * Unknown fields are rejected so a typo cannot silently drop data.
 */
export function validateSnapshot(value: unknown): ValidationResult {
  const bytes = sizeofAsJson(value);
  if (bytes === undefined) {
    return failure([
      { path: '$', code: 'invalid_value', message: 'JSONとして解釈できません。' },
    ]);
  }
  if (bytes > MAX_SNAPSHOT_BYTES) {
    return failure([
      {
        path: '$',
        code: 'too_large',
        message: `取込データは${MAX_SNAPSHOT_BYTES}バイト以下である必要があります。`,
      },
    ]);
  }
  return validateStructure(value);
}

/** Validates a JSON document before parsing, including its UTF-8 byte size. */
export function parseSnapshotJson(text: string): ValidationResult {
  const bytes = utf8Bytes(text);
  if (bytes > MAX_SNAPSHOT_BYTES) {
    return failure([
      {
        path: '$',
        code: 'too_large',
        message: `取込データは${MAX_SNAPSHOT_BYTES}バイト以下である必要があります。`,
      },
    ]);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return failure([
      { path: '$', code: 'invalid_json', message: 'JSONとして解釈できません。' },
    ]);
  }

  return validateSnapshot(parsed);
}
