import { useEffect, useState, type ReactNode } from 'react';

import { Badge } from '../components/Badge';
import { classifySourceFreshness } from '../domain/freshness';
import type { SourceKey } from '../domain/types';
import type { Tone } from '../ui/presentation';
import {
  isCount,
  isLow,
  isOld,
  loadPrivate,
  openRequests,
  parseBoard,
  parseLounge,
  parseUsage,
  remainingPercent,
  resetTime,
  type Board,
  type BoardStatus,
  type BoardTask,
  type Loaded,
  type Lounge,
  type LoungeRequest,
  type Usage,
  type UsageItem,
} from './data';
import { saveLanguage, savedLanguage, TEXT, TextContext, useText, type Language } from './text';

const STATUS_TONE: Readonly<Record<BoardStatus, Tone>> = {
  active: 'info',
  waiting: 'neutral',
  checking: 'warning',
};
const STATUS_KEYS = ['active', 'waiting', 'checking'] as const;

const REQUEST_TONE: Readonly<Record<string, Tone>> = {
  claimed: 'info',
  running: 'info',
  blocked: 'danger',
  waiting_for_user: 'warning',
};
const VISIBLE_REQUESTS = 6;

const iso = (time: number) => new Date(time).toISOString();

function External({ href, children }: { readonly href: string; readonly children: ReactNode }) {
  return (
    <a className="owner-link" href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

function Unavailable({ name, source }: { readonly name: string; readonly source: Loaded<unknown> }) {
  const t = useText();
  return (
    <p className="empty-state">
      {source.state === 'loading'
        ? t.loading(name)
        : source.state === 'invalid'
          ? t.invalid(name, source.message)
          : t.missing(name)}
    </p>
  );
}

function SourceCard({
  anchor,
  source,
  name,
  observedAt,
  href,
  warning,
  now,
}: {
  readonly anchor: string;
  readonly source: SourceKey;
  readonly name: string;
  readonly observedAt: string | null;
  readonly href?: string | undefined;
  readonly warning?: string | undefined;
  readonly now: number;
}) {
  const t = useText();
  const stale =
    observedAt !== null && classifySourceFreshness(source, observedAt, iso(now)) === 'stale';
  return (
    <li className="owner-source">
      <div className="row-top">
        <a className="owner-source__name" href={`#${anchor}`}>
          {name}
        </a>
        {observedAt === null ? (
          <Badge tone="neutral">{t.notFetched}</Badge>
        ) : stale || warning ? (
          <Badge tone="warning">{stale ? t.old : t.late}</Badge>
        ) : (
          <Badge tone="success">{t.fresh}</Badge>
        )}
      </div>
      {observedAt === null ? null : (
        <p>
          {t.timeWithAge(t.time(observedAt), t.age(observedAt, iso(now)))}
        </p>
      )}
      {warning ? <p className="owner-warning">{warning}</p> : null}
      {href ? <External href={href}>{t.openSource}</External> : null}
    </li>
  );
}

function Highlight({
  href,
  label,
  count,
  items,
  empty,
}: {
  readonly href: string;
  readonly label: string;
  readonly count: number | null;
  readonly items: readonly string[];
  readonly empty: string;
}) {
  const t = useText();
  return (
    <li className="owner-highlight">
      <a href={href}>{label}</a>
      <p className="owner-highlight__count">
        {count === null ? t.unknown : count}
        {count === null || t.countUnit === '' ? null : <span>{t.countUnit}</span>}
      </p>
      {count === 0 ? <p className="owner-muted">{empty}</p> : null}
      {items.length > 0 ? (
        <ul>
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function Tasks({ tasks }: { readonly tasks: readonly BoardTask[] }) {
  const t = useText();
  return (
    <ul className="owner-tasks">
      {tasks.map((task) => (
        <li key={task.title}>
          <Badge tone={STATUS_TONE[task.status]}>{t.status[task.status]}</Badge>
          <span lang="ja">{task.title}</span>
        </li>
      ))}
    </ul>
  );
}

function BoardSection({ board }: { readonly board: Board }) {
  const t = useText();
  const [filter, setFilter] = useState<BoardStatus | 'all'>('all');
  const all = board.agents.flatMap((agent) => [...agent.current, ...agent.upcoming]);
  const pick = (tasks: readonly BoardTask[]) =>
    filter === 'all' ? tasks : tasks.filter((task) => task.status === filter);

  return (
    <>
      <div className="owner-filter" role="group" aria-label={t.filterTasks}>
        {(['all', ...STATUS_KEYS] as const).map((key) => (
          <button
            type="button"
            className="button button--quiet"
            key={key}
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
          >
            {key === 'all' ? t.all : t.status[key]}{' '}
            {key === 'all' ? all.length : all.filter((task) => task.status === key).length}
          </button>
        ))}
      </div>
      <div className="owner-agents">
        {board.agents.map((agent) => {
          const current = pick(agent.current);
          const upcoming = pick(agent.upcoming);
          return (
            <article className="owner-card" key={agent.id} aria-labelledby={`task-${agent.id}`}>
              <h3 id={`task-${agent.id}`}>
                {t.term(agent.name)} <span className="owner-muted">{agent.product}</span>
              </h3>
              <p className="owner-muted">{t.role(agent.role)}</p>
              <h4>{t.current(current.length)}</h4>
              {current.length === 0 ? (
                <p className="owner-muted">{t.noMatch}</p>
              ) : (
                <Tasks tasks={current} />
              )}
              {upcoming.length === 0 ? (
                <h4>{t.upcoming(0)}</h4>
              ) : (
                // Remounting per filter opens matches without fighting manual toggles.
                <details key={filter} open={filter !== 'all'}>
                  <summary>{t.upcoming(upcoming.length)}</summary>
                  <Tasks tasks={upcoming} />
                </details>
              )}
            </article>
          );
        })}
      </div>
    </>
  );
}

function QuotaRow({ item, now }: { readonly item: UsageItem; readonly now: number }) {
  const t = useText();
  const remaining = remainingPercent(item);
  const reset = resetTime(item);
  const resetPassed = reset !== null && reset <= now;
  const low = isLow(item);
  return (
    <li className="owner-usage">
      <div className="owner-usage__head">
        <span>
          <strong>{t.term(item.name)}</strong> <span className="owner-muted">{t.term(item.label)}</span>
        </span>
        <span className="owner-usage__value">
          {isCount(item) ? t.resetsLeft(item.value) : t.percentLeft(remaining)}
        </span>
      </div>
      {remaining === null ? null : (
        <div className="owner-meter" aria-hidden="true">
          <span
            className={low ? 'owner-meter__low' : undefined}
            style={{ inlineSize: `${remaining}%` }}
          />
        </div>
      )}
      <p className="owner-muted">
        {low ? <Badge tone="warning">{t.low}</Badge> : null}
        {resetPassed ? <Badge tone="warning">{t.uncheckedAfterReset}</Badge> : null}{' '}
        {reset === null ? (
          <span lang="ja">{item.note}</span>
        ) : resetPassed ? (
          t.resetDone(t.time(iso(reset)))
        ) : (
          t.resetDue(t.time(iso(reset)))
        )}
      </p>
    </li>
  );
}

function UsageSection({ usage, now }: { readonly usage: Usage; readonly now: number }) {
  const t = useText();
  const known = usage.items.filter((item) => item.value !== null);
  const unknown = usage.items.filter((item) => item.value === null);
  const quotas = known
    .filter((item) => item.kind === 'quota')
    .sort((a, b) => (remainingPercent(a) ?? 101) - (remainingPercent(b) ?? 101));
  const balances = known
    .filter((item) => item.kind === 'balance')
    .sort((a, b) => a.currency.localeCompare(b.currency) || a.value! - b.value!);
  const totals = new Map<string, number>();
  for (const item of balances) {
    totals.set(item.currency, (totals.get(item.currency) ?? 0) + item.value!);
  }

  return (
    <>
      <div className="owner-columns">
        <section className="owner-card" aria-labelledby="quota-title">
          <h3 id="quota-title">{t.quotas}</h3>
          <ul className="owner-rows">
            {quotas.map((item) => (
              <QuotaRow item={item} now={now} key={item.id} />
            ))}
          </ul>
        </section>
        <section className="owner-card" aria-labelledby="balance-title">
          <h3 id="balance-title">{t.balances}</h3>
          <ul className="owner-rows">
            {balances.map((item) => (
              <li className="owner-usage" key={item.id}>
                <div className="owner-usage__head">
                  <span>
                    <strong>{t.term(item.name)}</strong> <span className="owner-muted">{t.term(item.label)}</span>
                  </span>
                  <span className="owner-usage__value">{t.money(item.value!, item.currency)}</span>
                </div>
                <p className="owner-muted">
                  {isOld(item, now) ? (
                    <>
                      <Badge tone="warning">
                        {item.observed === null
                          ? t.noCheckTime
                          : t.valueFrom(t.age(item.observed, iso(now)))}
                      </Badge>{' '}
                    </>
                  ) : null}
                  <span lang="ja">{item.note}</span>
                  {item.spend
                    ? t.spend(t.money(item.spend, item.spendCurrency ?? item.currency))
                    : ''}
                </p>
              </li>
            ))}
          </ul>
          <p className="owner-total">
            {t.total}{' '}
            <strong>
              {[...totals].map(([currency, total]) => t.money(total, currency)).join(' / ')}
            </strong>
            <span className="owner-muted">
              {t.totalNote}
            </span>
          </p>
        </section>
      </div>
      {unknown.length > 0 ? (
        <p className="owner-muted owner-unknown">
          {t.unknownItems}
          {unknown.map((item) => `${t.term(item.name)} ${t.term(item.label)}`).join(t.separator)}
        </p>
      ) : null}
    </>
  );
}

/** Finished and recurring work is background; what is moving or waiting stays open. */
const BACKGROUND_GROUP = /完了|終わった|定期/;

function Request({ request }: { readonly request: LoungeRequest }) {
  const t = useText();
  return (
    <li>
      <div className="row-top">
        <Badge tone={REQUEST_TONE[request.status] ?? 'neutral'}>
          {t.requestStatus[request.status] ?? request.status}
        </Badge>
        <span className="row-time">{t.updated(request.updated)}</span>
      </div>
      <p lang="ja">{request.title}</p>
      <p className="owner-muted">
        {request.route} · <External href={request.sourceUrl}>{request.id}</External>
      </p>
    </li>
  );
}

function LoungeSection({ lounge, now }: { readonly lounge: Lounge; readonly now: number }) {
  const t = useText();
  const requests = openRequests(lounge.requests);
  const rest = requests.slice(VISIBLE_REQUESTS);
  return (
    <>
      <div className="owner-posts">
        {lounge.posts.map((post, index) => {
          const stale =
            classifySourceFreshness('status', post.publishedAt, iso(now)) === 'stale';
          return (
            <article className="owner-card" key={post.agent} aria-labelledby={`post-${index}`}>
              <div className="row-top">
                <h3 id={`post-${index}`}>{t.term(post.agent)}</h3>
                {stale ? <Badge tone="warning">{t.age(post.publishedAt, iso(now))}</Badge> : null}
              </div>
              <p className="owner-muted">
                {t.time(post.publishedAt)} · <External href={post.sourceUrl}>{t.original}</External>
              </p>
              {post.groups.map((group) => {
                const items = (
                  <ul className="owner-bullets" lang="ja">
                    {group.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                );
                return BACKGROUND_GROUP.test(group.label) ? (
                  <details key={group.label}>
                    <summary>
                      {t.group(t.term(group.label), group.items.length)}
                    </summary>
                    {items}
                  </details>
                ) : (
                  <div key={group.label}>
                    {group.label === '' ? null : <h4>{t.term(group.label)}</h4>}
                    {items}
                  </div>
                );
              })}
            </article>
          );
        })}
      </div>

      <section className="owner-card" aria-labelledby="request-title">
        <h3 id="request-title">{t.openRequests(requests.length)}</h3>
        <p className="owner-muted">{t.requestOrder}</p>
        <ul className="owner-request-list">
          {requests.slice(0, VISIBLE_REQUESTS).map((request) => (
            <Request request={request} key={request.id} />
          ))}
        </ul>
        {rest.length > 0 ? (
          <details>
            <summary>{t.more(rest.length)}</summary>
            <ul className="owner-request-list">
              {rest.map((request) => (
                <Request request={request} key={request.id} />
              ))}
            </ul>
          </details>
        ) : null}
      </section>
    </>
  );
}

export function OwnerDashboard() {
  const [language, setLanguage] = useState<Language>(savedLanguage);
  const t = TEXT[language];
  const [board, setBoard] = useState<Loaded<Board>>({ state: 'loading' });
  const [usage, setUsage] = useState<Loaded<Usage>>({ state: 'loading' });
  const [lounge, setLounge] = useState<Loaded<Lounge>>({ state: 'loading' });
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    const load = <T,>(
      file: string,
      parse: (value: unknown) => T,
      set: (value: Loaded<T>) => void,
    ) => void loadPrivate(file, parse).then((value) => active && set(value));
    load('board.json', parseBoard, setBoard);
    load('usage.json', parseUsage, setUsage);
    load('lounge.json', parseLounge, setLounge);
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    document.title = `${t.title} | Agent Ops Console`;
  }, [language, t]);

  const boardData = board.state === 'ready' ? board.data : null;
  const usageData = usage.state === 'ready' ? usage.data : null;
  const loungeData = lounge.state === 'ready' ? lounge.data : null;

  const checking =
    boardData?.agents.flatMap((agent) =>
      [...agent.current, ...agent.upcoming]
        .filter((task) => task.status === 'checking')
        .map((task) => t.pair(t.term(agent.name), task.title)),
    ) ?? null;
  const usageAlerts =
    usageData?.items.flatMap((item) => {
      const reset = resetTime(item);
      const name = `${t.term(item.name)} ${t.term(item.label)}`;
      if (isLow(item)) return [t.pair(name, t.low)];
      if (isOld(item, now)) {
        return [
          t.pair(
            name,
            item.observed === null ? t.noCheckTime : t.valueFrom(t.age(item.observed, iso(now))),
          ),
        ];
      }
      if (item.value !== null && reset !== null && reset <= now) {
        return [t.pair(name, t.uncheckedAfterReset)];
      }
      return [];
    }) ?? null;
  const blocked =
    loungeData === null
      ? null
      : openRequests(loungeData.requests).filter(
          ({ status }) => status === 'blocked' || status === 'waiting_for_user',
        );

  const usageObserved =
    usageData?.items
      .flatMap((item) => item.observed ?? [])
      .sort((a, b) => Date.parse(a) - Date.parse(b))
      .at(-1) ?? null;
  const loungeObserved =
    loungeData?.posts
      .map((post) => post.publishedAt)
      .sort((a, b) => Date.parse(a) - Date.parse(b))
      .at(-1) ?? null;
  const boardLate =
    boardData?.nextUpdateAt !== undefined && Date.parse(boardData.nextUpdateAt) < now
      ? t.boardLate(t.time(boardData.nextUpdateAt))
      : undefined;

  return (
    <TextContext value={t}>
      <a className="skip-link" href="#main-content">
        {t.skip}
      </a>
      <header className="site-header">
        <div className="shell site-header__inner">
          <div className="brand">
            <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" className="brand__mark">
              <path d="M4 5h16v14H4zM4 9h16m-9 0v10" />
            </svg>
            <span lang="en">Agent Ops Console</span>
          </div>
          <nav className="owner-nav" aria-label={t.pageNav}>
            <a href="#tasks">{t.navTasks}</a>
            <a href="#usage">{t.navUsage}</a>
            <a href="#lounge">{t.navLounge}</a>
            <Badge tone="warning">{t.privateBadge}</Badge>
            <button
              type="button"
              className="button button--quiet"
              lang={language === 'en' ? 'ja' : 'en'}
              onClick={() => {
                const next = language === 'en' ? 'ja' : 'en';
                saveLanguage(next);
                setLanguage(next);
              }}
            >
              {language === 'en' ? '日本語' : 'English'}
            </button>
          </nav>
        </div>
      </header>

      <main id="main-content" className="shell main-content" tabIndex={-1}>
        <div className="page-intro">
          <h1>{t.title}</h1>
          {t.originalNote === '' ? null : <p className="owner-muted">{t.originalNote}</p>}
        </div>

        <ul className="owner-sources" aria-label={t.freshness}>
          <SourceCard
            anchor="tasks"
            source="tasks"
            name={t.board}
            observedAt={boardData?.observedAt ?? null}
            href={boardData?.sourceUrl}
            warning={boardLate}
            now={now}
          />
          <SourceCard
            anchor="usage"
            source="quotas"
            name={t.usage}
            observedAt={usageObserved}
            href={usageData?.sourceUrl}
            now={now}
          />
          <SourceCard
            anchor="lounge"
            source="status"
            name={t.lounge}
            observedAt={loungeObserved}
            href={loungeData?.sourceUrl}
            now={now}
          />
        </ul>

        <section className="home-section" aria-labelledby="highlight-title">
          <div className="section-intro">
            <h2 id="highlight-title">{t.highlights}</h2>
          </div>
          <ul className="owner-highlights">
            <Highlight
              href="#tasks"
              label={t.checkingTasks}
              count={checking?.length ?? null}
              items={checking ?? []}
              empty={t.noCheckingTasks}
            />
            <Highlight
              href="#usage"
              label={t.usageToCheck}
              count={usageAlerts?.length ?? null}
              items={usageAlerts ?? []}
              empty={t.noUsageToCheck}
            />
            <Highlight
              href="#lounge"
              label={t.blockedRequests}
              count={blocked?.length ?? null}
              items={blocked?.map((request) => t.pair(request.route, request.title)) ?? []}
              empty={t.noBlockedRequests}
            />
          </ul>
        </section>

        <section className="home-section" id="tasks" aria-labelledby="tasks-title">
          <div className="section-intro">
            <h2 id="tasks-title">{t.tasksByAgent}</h2>
          </div>
          {boardData ? (
            <BoardSection board={boardData} />
          ) : (
            <Unavailable name={t.board} source={board} />
          )}
        </section>

        <section className="home-section" id="usage" aria-labelledby="usage-title">
          <div className="section-intro">
            <h2 id="usage-title">{t.usage}</h2>
          </div>
          {usageData ? (
            <UsageSection usage={usageData} now={now} />
          ) : (
            <Unavailable name={t.usage} source={usage} />
          )}
        </section>

        <section className="home-section" id="lounge" aria-labelledby="lounge-title">
          <div className="section-intro">
            <h2 id="lounge-title">{t.loungePosts}</h2>
          </div>
          {loungeData ? (
            <LoungeSection lounge={loungeData} now={now} />
          ) : (
            <Unavailable name={t.lounge} source={lounge} />
          )}
        </section>
      </main>
    </TextContext>
  );
}
