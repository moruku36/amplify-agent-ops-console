import assert from "node:assert/strict";
import { test } from "node:test";
import { isAllowedSourceRef, isStatusState, isTaskState, isUtcTimestamp, parseSnapshot } from "../src/shared/schema.ts";
import type { Source } from "../src/shared/schema.ts";
import {
  alertPriority, classifyQuotaBalance, compareAlerts, decideImport, depletionPerHour, isUnread,
  sourceAvailability, taskReviewPriority,
} from "../src/shared/rules.ts";

const T0 = "2000-01-01T00:00:00Z";
const T1 = "2000-01-01T00:00:00.001Z";
const HOUR = 3_600_000;
const utf8 = new TextEncoder();

function empty(source: Source = "task_board", revision = "1", observedAt = T0) {
  return { schemaVersion: 1 as const, source, revision, observedAt, items: [] as never[] };
}

function parseError(input: unknown) {
  const result = parseSnapshot(input);
  if (result.ok) assert.fail("expected validation to fail");
  return result.error;
}

test("only the three normalized sources accept the versioned empty envelope", () => {
  for (const source of ["task_board", "daily_quota", "lounge"] as const) {
    const snapshot = empty(source);
    assert.deepEqual(parseSnapshot(JSON.stringify(snapshot)), { ok: true, snapshot });
  }
  for (const input of ["", "not JSON", new Uint8Array()]) {
    assert.deepEqual(parseError(input), { code: "invalid-json" });
  }
  for (const input of [
    "null", "[]", "{}",
    JSON.stringify({ ...empty(), schemaVersion: "1" }),
    JSON.stringify({ ...empty(), schemaVersion: 2 }),
    JSON.stringify({ ...empty(), source: "__proto__" }),
    JSON.stringify({ ...empty(), revision: " " }),
    JSON.stringify({ ...empty(), observedAt: "2000-01-01" }),
    JSON.stringify({ ...empty(), items: null }),
    JSON.stringify({ ...empty(), importedAt: null }),
    JSON.stringify({ ...empty(), ownerId: null }),
  ]) {
    assert.equal(parseError(input).code, "invalid-envelope");
  }
});

test("the 64 KiB limit is inclusive and counts UTF-8 bytes", () => {
  const body = JSON.stringify(empty("task_board", "é"));
  const input = body.padEnd(body.length + 64 * 1024 - utf8.encode(body).byteLength, " ");
  assert.equal(utf8.encode(input).byteLength, 64 * 1024);
  assert.equal(parseSnapshot(input).ok, true);
  assert.equal(input.length + 1, 64 * 1024);
  assert.equal(parseError(input + " ").code, "too-large");
});

test("the item-count guard applies before strict item validation", () => {
  assert.equal(parseError(JSON.stringify({ ...empty(), items: Array(100).fill(null) })).code, "invalid-item");
  assert.equal(parseError(JSON.stringify({ ...empty(), items: Array(101).fill(null) })).code, "too-many-items");
});

test("strict record rules select by source and reject malformed, missing and foreign fields", () => {
  function issue(source: Source, item: unknown) {
    const result = parseError(JSON.stringify({ ...empty(source), items: [item] }));
    if (result.code !== "invalid-item") assert.fail("expected item validation to fail");
    assert.equal(result.index, 0);
    return result.issue;
  }
  for (const source of ["task_board", "daily_quota", "lounge"] as const) {
    assert.deepEqual(issue(source, null), { code: "not-object" });
    assert.deepEqual(issue(source, []), { code: "not-object" });
    assert.deepEqual(issue(source, {}), { code: "missing-field", field: "id" });
  }
  assert.deepEqual(issue("task_board", { dueAt: null }), { code: "invalid-field", field: "dueAt" });
  assert.deepEqual(issue("task_board", { title: " " }), { code: "invalid-field", field: "title" });
  assert.deepEqual(issue("task_board", { remaining: null }), { code: "unexpected-field" });
  assert.deepEqual(issue("daily_quota", { remaining: "0" }), { code: "invalid-field", field: "remaining" });
  assert.deepEqual(issue("daily_quota", { remaining: null }), { code: "missing-field", field: "id" });
  assert.deepEqual(issue("daily_quota", { remaining: 0 }), { code: "missing-field", field: "id" });
  assert.deepEqual(issue("daily_quota", { resetAt: null }), { code: "invalid-field", field: "resetAt" });
  assert.deepEqual(issue("daily_quota", { previous: {} }), { code: "invalid-field", field: "previous" });
  assert.deepEqual(issue("daily_quota", { sourceRef: null }), { code: "unexpected-field" });
  assert.deepEqual(issue("lounge", { status: "needs_review" }), { code: "invalid-field", field: "status" });
  assert.deepEqual(issue("lounge", { sourceRef: null }), { code: "invalid-field", field: "sourceRef" });
  assert.deepEqual(issue("lounge", { body: null }), { code: "unexpected-field" });
});

test("local states and UTC calendar timestamps are checked without records", () => {
  for (const state of ["active", "waiting", "done"]) {
    assert.equal(isTaskState(state), true);
    assert.equal(isStatusState(state), true);
  }
  assert.equal(isTaskState("needs_review"), true);
  assert.equal(isStatusState("needs_review"), false);
  assert.equal(isTaskState("ACTIVE"), false);
  for (const value of [T0, T1, "2000-02-29T23:59:59.999Z"]) assert.equal(isUtcTimestamp(value), true);
  for (const value of [null, "1900-02-29T00:00:00Z", "2000-01-01T24:00:00Z", "2000-01-01T00:00:00+09:00", `${T0}\n`]) {
    assert.equal(isUtcTimestamp(value), false);
  }
});

test("source references are off by default and require a permitted exact HTTPS URL", () => {
  const ref = "https://a.invalid/";
  const blocked = ["http://a.invalid/", "https:///a.invalid/", "https://@a.invalid/", `${ref}\n`, "https://[invalid]/"];
  const allowlist = { lounge: new Set([ref, ...blocked]) };
  assert.equal(isAllowedSourceRef("lounge", ref), false);
  assert.equal(isAllowedSourceRef("lounge", ref, allowlist), true);
  assert.equal(isAllowedSourceRef("task_board", ref, allowlist), false);
  assert.equal(isAllowedSourceRef("lounge", `${ref}different`, allowlist), false);
  for (const value of blocked) assert.equal(isAllowedSourceRef("lounge", value, allowlist), false);
});

test("revision decisions never replace the last good empty snapshot on rejection or no-op", () => {
  const options = { source: "task_board" as const };
  const current = empty();
  const lastGood = { ...current, importedAt: T1 };
  const retained = { ...options, current: lastGood };
  const raw = JSON.stringify(current);
  assert.deepEqual(decideImport(raw, options), { outcome: "accept", snapshot: current });
  assert.deepEqual(decideImport("{", options), { outcome: "invalid", snapshot: undefined, error: { code: "invalid-json" } });
  const { items, ...envelope } = current;
  const cases = [
    [JSON.stringify({ items, ...envelope }, null, 2), "duplicate"],
    [JSON.stringify(empty("task_board", "1", T1)), "revision-conflict"],
    [JSON.stringify(empty("task_board", "1", "1999-12-31T23:59:59.999Z")), "revision-conflict"],
    [JSON.stringify(empty("task_board", "2", "1999-12-31T23:59:59.999Z")), "stale"],
    [JSON.stringify(empty("lounge")), "source-mismatch"],
    ["{}", "invalid"],
  ] as const;
  for (const [input, outcome] of cases) {
    const decision = decideImport(input, retained);
    assert.equal(decision.outcome, outcome);
    assert.equal(decision.snapshot, lastGood);
  }
  for (const observedAt of [T0, T1]) {
    const next = empty("task_board", "0", observedAt);
    assert.deepEqual(decideImport(JSON.stringify(next), retained), { outcome: "accept", snapshot: next });
  }
});

test("unknown, empty, loading, failed and stale stay separate", () => {
  const now = Date.parse(T0) + 36 * HOUR;
  assert.deepEqual(sourceAvailability(undefined, "failed", now), {
    data: "unknown", freshness: "unknown", attempt: "failed", observedAt: null, importedAt: null,
  });
  assert.equal(sourceAvailability(undefined, "loading", now).attempt, "loading");
  const task = { ...empty("task_board"), importedAt: T1 };
  assert.deepEqual(sourceAvailability(task, "idle", now), {
    data: "empty", freshness: "fresh", attempt: "idle", observedAt: T0, importedAt: T1,
  });
  assert.deepEqual(sourceAvailability(task, "failed", now + 1), {
    data: "empty", freshness: "stale", attempt: "failed", observedAt: T0, importedAt: T1,
  });
  const quota = { ...empty("daily_quota"), importedAt: T1 };
  assert.equal(sourceAvailability(quota, "idle", now + 1).freshness, "stale");
  const lounge = { ...empty("lounge"), importedAt: T1 };
  assert.equal(sourceAvailability(lounge, "idle", now).freshness, "unknown");
  assert.equal(sourceAvailability(lounge, "idle", now, () => 8 * HOUR).freshness, "fresh");
  assert.equal(sourceAvailability(lounge, "idle", now, () => 8 * HOUR + 1).freshness, "stale");
});

test("balance unknown is not zero and exactly 20 percent is low", () => {
  assert.equal(classifyQuotaBalance(null, 100), "unknown");
  assert.equal(classifyQuotaBalance(0, 100), "low");
  assert.equal(classifyQuotaBalance(20, 100), "low");
  assert.equal(classifyQuotaBalance(20.000000000000004, 100), "not-low");
  assert.equal(classifyQuotaBalance(0.14, 0.7), "low");
  assert.equal(classifyQuotaBalance(0.14000000000000004, 0.7), "not-low");
  assert.equal(classifyQuotaBalance(0), "unconfigured");
  assert.equal(classifyQuotaBalance(0, 0), "unconfigured");
  assert.equal(classifyQuotaBalance(0, undefined, { kind: "absolute", value: 0 }), "low");
  assert.equal(classifyQuotaBalance(30, 100, { kind: "ratio", value: 0.3 }), "low");
});

test("pace and alert ordering use deterministic scalar boundaries", () => {
  assert.equal(depletionPerHour(2, 0, 0, 2 * HOUR), 1);
  assert.equal(depletionPerHour(0, 0, 0, HOUR), 0);
  assert.equal(depletionPerHour(null, 0, 0, HOUR), null);
  assert.equal(depletionPerHour(2, 0, 0, 0), null);
  assert.equal(depletionPerHour(2, 0, HOUR, 0), null);
  assert.equal(taskReviewPriority("needs_review", T0, Date.parse(T1)), alertPriority.overdueReview);
  assert.equal(taskReviewPriority("needs_review", T0, Date.parse(T0)), alertPriority.review);
  assert.equal(taskReviewPriority("needs_review", undefined, Date.parse(T0)), alertPriority.review);
  assert.equal(taskReviewPriority("waiting", T0, Date.parse(T1)), null);
  assert.equal(isUnread("0", "1", []), true);
  assert.ok(compareAlerts([alertPriority.review, T0, "b"], [alertPriority.lowQuota, T1, "a"]) < 0);
  assert.ok(compareAlerts([alertPriority.lowQuota, T1, "b"], [alertPriority.lowQuota, T0, "a"]) < 0);
  assert.ok(compareAlerts([alertPriority.unreadStatus, T0, "b"], [alertPriority.unreadStatus, T0, "a"]) > 0);
});
