import { useEffect, useMemo, useReducer, useRef } from 'react';

import { DetailView } from './components/DetailView';
import { HomeView } from './components/HomeView';
import { ListView } from './components/ListView';
import { Badge } from './components/Badge';
import {
  DEMO_NOW,
  demoQuotasSnapshot,
  demoStatusSnapshot,
  demoTasksSnapshot,
} from './domain/fixtures';
import {
  buildDemoAttention,
  createInitialDemoState,
  demoReducer,
  groupAttention,
  isStatusRead,
  resolveDetail,
  viewKey,
  type ListTab,
  type View,
} from './ui/model';
import type { DecisionInboxInput } from './ui/decisionInbox';
import { formatJst, TAB_LABELS } from './ui/presentation';
import { useLiveDecisionInbox } from './ui/useLiveDecisionInbox';

type Tab = 'home' | ListTab;

const TABS: readonly { readonly key: Tab; readonly label: string }[] = [
  { key: 'home', label: 'ホーム' },
  { key: 'tasks', label: TAB_LABELS.tasks },
  { key: 'quotas', label: TAB_LABELS.quotas },
  { key: 'status', label: TAB_LABELS.status },
];

function activeTab(view: View): Tab {
  if (view.name === 'home') return 'home';
  if (view.name === 'list') return view.tab;
  return view.from;
}

interface AppProps {
  readonly decisionInbox?: DecisionInboxInput;
}

export function App({ decisionInbox }: AppProps) {
  const liveDecisionInbox = useLiveDecisionInbox(decisionInbox);
  const [state, dispatch] = useReducer(
    demoReducer,
    undefined,
    createInitialDemoState,
  );
  const headingRef = useRef<HTMLHeadingElement>(null);
  const key = viewKey(state.view);
  const previousKey = useRef(key);

  useEffect(() => {
    if (previousKey.current !== key) {
      previousKey.current = key;
      headingRef.current?.focus();
    }
  }, [key]);

  const attention = useMemo(
    () => buildDemoAttention(state.readMarks),
    [state.readMarks],
  );
  const groups = useMemo(() => groupAttention(attention), [attention]);
  const detail =
    state.view.name === 'detail'
      ? resolveDetail(state.view.target)
      : undefined;
  const statusIsRead =
    detail?.kind === 'status'
      ? isStatusRead(state.readMarks, detail.status.id)
      : false;
  const currentTab = activeTab(state.view);

  return (
    <>
      <a className="skip-link" href="#main-content">
        本文へ移動
      </a>

      <header className="site-header">
        <div className="shell site-header__inner">
          <div className="brand">
            <svg
              aria-hidden="true"
              focusable="false"
              viewBox="0 0 24 24"
              className="brand__mark"
            >
              <path d="M4 5h16v14H4zM4 9h16m-9 0v10" />
            </svg>
            <span lang="en">Agent Ops Console</span>
          </div>
          <div className="site-header__actions">
            <Badge tone="success">架空データ · デモ</Badge>
            <button
              type="button"
              className="button button--reset"
              aria-label="デモを初期状態に戻す"
              onClick={() => dispatch({ type: 'reset' })}
            >
              デモをリセット
            </button>
          </div>
        </div>
      </header>

      <div className="shell demo-bar">
        <p>
          デモ時刻{' '}
          <time dateTime={DEMO_NOW}>{formatJst(DEMO_NOW)}</time>
        </p>
        <p>画面内の操作だけで動きます</p>
      </div>

      <div className="shell">
        <nav className="view-nav" aria-label="表示切替">
          {TABS.map((tab) => (
            <button
              type="button"
              key={tab.key}
              className="view-nav__button"
              aria-current={currentTab === tab.key ? 'page' : undefined}
              onClick={() => {
                if (tab.key === 'home') {
                  dispatch({ type: 'go-home' });
                } else {
                  dispatch({ type: 'go-list', tab: tab.key });
                }
              }}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      <p className="visually-hidden" role="status" aria-live="polite">
        {state.announcement}
      </p>

      <main id="main-content" className="shell main-content" tabIndex={-1}>
        {state.view.name === 'home' ? (
          <HomeView
            decisionInbox={liveDecisionInbox}
            headingRef={headingRef}
            items={attention}
            groups={groups}
            onOpenDetail={(target) => dispatch({ type: 'open-detail', target })}
          />
        ) : null}

        {state.view.name === 'list' ? (
          <ListView
            headingRef={headingRef}
            tab={state.view.tab}
            tasks={demoTasksSnapshot.items}
            quotas={demoQuotasSnapshot.items}
            statuses={demoStatusSnapshot.items}
            readMarks={state.readMarks}
            filters={state.filters}
            onFilter={(filters) => dispatch({ type: 'set-filter', filters })}
            onClearFilters={() => dispatch({ type: 'clear-filters' })}
            onOpenDetail={(target) => dispatch({ type: 'open-detail', target })}
          />
        ) : null}

        {state.view.name === 'detail' ? (
          detail === undefined ? (
            <div className="page-intro">
              <h1 ref={headingRef} tabIndex={-1}>
                項目が見つかりません
              </h1>
              <p>デモデータが変更された可能性があります。</p>
              <button
                type="button"
                className="button button--quiet"
                onClick={() => dispatch({ type: 'back' })}
              >
                戻る
              </button>
            </div>
          ) : (
            <DetailView
              headingRef={headingRef}
              detail={detail}
              origin={state.view.from}
              read={statusIsRead}
              onBack={() => dispatch({ type: 'back' })}
              onToggleRead={(read) => {
                if (detail.kind === 'status') {
                  dispatch({
                    type: 'set-status-read',
                    statusId: detail.status.id,
                    read,
                  });
                }
              }}
              onOpenList={(tab) => dispatch({ type: 'go-list', tab })}
            />
          )
        ) : null}
      </main>

      <footer className="site-footer">
        <div className="shell site-footer__inner">
          架空データのみを表示します。外部接続・保存・元サービスへの書き戻しは行いません。再読み込みまたはリセットで初期状態に戻ります。
        </div>
      </footer>
    </>
  );
}
