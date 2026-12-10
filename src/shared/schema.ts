export type Source = "task_board" | "daily_quota" | "lounge";
export type StatusState = "done" | "active" | "waiting";
export type TaskState = StatusState | "needs_review";

export type Task = Readonly<{
  id: string;
  agentRole: string;
  title: string;
  status: TaskState;
  updatedAt: string;
  dueAt?: string;
  sourceRef?: string;
}>;

export type QuotaSample = Readonly<{
  service: string;
  scope: string;
  window: string;
  unit: string;
  remaining: number | null;
  observedAt: string;
}>;

export type Quota = QuotaSample & Readonly<{
  id: string;
  limit?: number;
  resetAt?: string;
  previous?: QuotaSample;
}>;

export type Status = Readonly<{
  id: string;
  agentRole: string;
  status: StatusState;
  summary: string;
  publishedAt: string;
  sourceRef: string;
}>;

export type ReadMark = Readonly<{ ownerId: string; statusId: string; readAt: string }>;

type SourceItems = { task_board: Task; daily_quota: Quota; lounge: Status };

export type Snapshot = {
  [S in Source]: Readonly<{
    schemaVersion: 1;
    source: S;
    revision: string;
    observedAt: string;
    items: readonly SourceItems[S][];
  }>;
}[Source];

// Trusted metadata supplied separately, never accepted from the import JSON.
export type SourceSnapshot = Snapshot & Readonly<{ importedAt: string }>;
export type SourceRefAllowlist = Readonly<Partial<Record<Source, ReadonlySet<string>>>>;

const MAX_ITEMS = 100;
const MAX_BYTES = 64 * 1024;

function nonblank(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function finiteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function remaining(value: unknown): boolean {
  return value === null || finiteNumber(value);
}

function isSource(value: unknown): value is Source {
  return value === "task_board" || value === "daily_quota" || value === "lounge";
}

export function isStatusState(value: unknown): value is StatusState {
  return value === "done" || value === "active" || value === "waiting";
}

export function isTaskState(value: unknown): value is TaskState {
  return isStatusState(value) || value === "needs_review";
}

export function isUtcTimestamp(value: unknown): value is string {
  if (typeof value !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?Z$/u.test(value) ||
      !value.endsWith("Z")) return false;
  const millis = Date.parse(value);
  return Number.isFinite(millis) && new Date(millis).toISOString().slice(0, 19) === value.slice(0, 19);
}

export function isAllowedSourceRef(
  source: Source,
  value: unknown,
  allowlist?: SourceRefAllowlist,
): value is string {
  if (typeof value !== "string" || !allowlist?.[source]?.has(value) ||
      !/^https:\/\/[^/?#]+/iu.test(value) || /[\s\\\u0000-\u001f\u007f]/u.test(value)) return false;
  const authority = value.slice("https://".length).split(/[/?#]/u, 1)[0];
  if (authority.includes("@")) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname !== "";
  } catch {
    return false;
  }
}

type Check = (value: unknown) => boolean;
type Fields = Readonly<Record<string, Check>>;
type RecordIssue =
  | { code: "not-object" | "unexpected-field" }
  | { code: "missing-field" | "invalid-field"; field: string };

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function checkRecord(value: unknown, required: Fields, optional: Fields = {}): RecordIssue | undefined {
  if (!object(value)) return { code: "not-object" };
  for (const field of Object.keys(value)) {
    if (!Object.hasOwn(required, field) && !Object.hasOwn(optional, field)) return { code: "unexpected-field" };
  }
  for (const fields of [required, optional]) {
    for (const [field, check] of Object.entries(fields)) {
      if (Object.hasOwn(value, field) && !check(value[field])) return { code: "invalid-field", field };
    }
  }
  for (const field of Object.keys(required)) {
    if (!Object.hasOwn(value, field)) return { code: "missing-field", field };
  }
}

const envelopeFields = {
  schemaVersion: (value: unknown) => value === 1,
  source: isSource,
  revision: nonblank,
  observedAt: isUtcTimestamp,
  items: Array.isArray,
};

const taskFields = {
  id: nonblank, agentRole: nonblank, title: nonblank, status: isTaskState, updatedAt: isUtcTimestamp,
};

const quotaSampleFields = {
  service: nonblank, scope: nonblank, window: nonblank, unit: nonblank, remaining, observedAt: isUtcTimestamp,
};

const quotaFields = { id: nonblank, ...quotaSampleFields };

const statusFields = {
  id: nonblank, agentRole: nonblank, status: isStatusState, summary: nonblank, publishedAt: isUtcTimestamp,
};

export function isComparableQuotaSample(current: QuotaSample, previous: QuotaSample): boolean {
  return current.service === previous.service && current.scope === previous.scope &&
    current.window === previous.window && current.unit === previous.unit &&
    Date.parse(previous.observedAt) < Date.parse(current.observedAt);
}

function checkItem(source: Source, value: unknown, allowlist?: SourceRefAllowlist): RecordIssue | undefined {
  const sourceRef = (ref: unknown) => isAllowedSourceRef(source, ref, allowlist);
  switch (source) {
    case "task_board":
      return checkRecord(value, taskFields, { dueAt: isUtcTimestamp, sourceRef });
    case "lounge":
      return checkRecord(value, { ...statusFields, sourceRef });
    case "daily_quota": {
      const issue = checkRecord(value, quotaFields, {
        limit: finiteNumber,
        resetAt: isUtcTimestamp,
        previous: (sample) => !checkRecord(sample, quotaSampleFields),
      });
      if (issue) return issue;
      const quota = value as Quota;
      if (quota.previous && !isComparableQuotaSample(quota, quota.previous)) {
        return { code: "invalid-field", field: "previous" };
      }
    }
  }
}

export type SnapshotError =
  | { code: "invalid-json" | "too-large" | "too-many-items" }
  | { code: "invalid-envelope"; issue: RecordIssue }
  | { code: "invalid-item"; index: number; issue: RecordIssue }
  | { code: "duplicate-id"; index: number };

type ParseResult = { ok: true; snapshot: Snapshot } | { ok: false; error: SnapshotError };

export function parseSnapshot(input: unknown, allowlist?: SourceRefAllowlist): ParseResult {
  if (typeof input !== "string") return { ok: false, error: { code: "invalid-json" } };
  if (input.length > MAX_BYTES || new TextEncoder().encode(input).byteLength > MAX_BYTES) {
    return { ok: false, error: { code: "too-large" } };
  }

  let payload: unknown;
  try {
    payload = JSON.parse(input);
  } catch {
    return { ok: false, error: { code: "invalid-json" } };
  }

  const issue = checkRecord(payload, envelopeFields);
  if (issue) return { ok: false, error: { code: "invalid-envelope", issue } };

  const { source, items } = payload as { source: Source; items: unknown[] };
  if (items.length > MAX_ITEMS) return { ok: false, error: { code: "too-many-items" } };

  const ids = new Set<string>();
  for (const [index, item] of items.entries()) {
    const issue = checkItem(source, item, allowlist);
    if (issue) return { ok: false, error: { code: "invalid-item", index, issue } };
    const { id } = item as { id: string };
    if (ids.has(id)) return { ok: false, error: { code: "duplicate-id", index } };
    ids.add(id);
  }

  return { ok: true, snapshot: payload as Snapshot };
}
