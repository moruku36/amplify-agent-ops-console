export const AGENT_ROLES = ['media', 'research', 'development', 'sales'] as const;
export type AgentRole = (typeof AGENT_ROLES)[number];

export const TASK_STATUSES = ['active', 'waiting', 'needs_review', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const STATUS_UPDATE_STATUSES = ['done', 'active', 'waiting'] as const;
export type StatusUpdateStatus = (typeof STATUS_UPDATE_STATUSES)[number];

export const SOURCE_KEYS = ['tasks', 'quotas', 'status'] as const;
export type SourceKey = (typeof SOURCE_KEYS)[number];

/** An ISO-8601 timestamp normalized to UTC by the schema validator. */
export type IsoTimestamp = string;

export type Task = {
  readonly id: string;
  readonly agentRole: AgentRole;
  readonly title: string;
  readonly status: TaskStatus;
  readonly updatedAt: IsoTimestamp;
  readonly dueAt?: IsoTimestamp;
  readonly sourceRef?: string;
};

/**
 * A comparable earlier measurement for the same service, scope and unit.
 * A sample from another reset window is not comparable and must not be used.
 */
export type QuotaPreviousSample = {
  readonly remaining: number;
  readonly observedAt: IsoTimestamp;
};

export type Quota = {
  readonly id: string;
  readonly service: string;
  readonly scope: string;
  readonly unit: string;
  /** `null` means unknown. It must never be rendered as zero. */
  readonly remaining: number | null;
  readonly observedAt: IsoTimestamp;
  readonly limit?: number;
  readonly resetAt?: IsoTimestamp;
  readonly previous?: QuotaPreviousSample;
};

export type StatusUpdate = {
  readonly id: string;
  readonly agentRole: AgentRole;
  readonly status: StatusUpdateStatus;
  readonly summary: string;
  readonly publishedAt: IsoTimestamp;
  readonly sourceRef: string;
};

export type ReadMark = {
  readonly ownerId: string;
  readonly statusId: string;
  readonly readAt: IsoTimestamp;
};

export type TaskSnapshot = {
  readonly schemaVersion: 1;
  readonly source: 'tasks';
  readonly revision: string;
  readonly observedAt: IsoTimestamp;
  readonly items: readonly Task[];
};

export type QuotaSnapshot = {
  readonly schemaVersion: 1;
  readonly source: 'quotas';
  readonly revision: string;
  readonly observedAt: IsoTimestamp;
  readonly items: readonly Quota[];
};

export type StatusSnapshot = {
  readonly schemaVersion: 1;
  readonly source: 'status';
  readonly revision: string;
  readonly observedAt: IsoTimestamp;
  readonly items: readonly StatusUpdate[];
};

export type SourceSnapshot = TaskSnapshot | QuotaSnapshot | StatusSnapshot;

export type SnapshotFor<S extends SourceKey> = Extract<SourceSnapshot, { source: S }>;
