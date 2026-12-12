import {
  DECISION_INBOX_DISCONNECTED_LABEL,
  evaluateDecisionInbox,
  type DecisionInboxInput,
  type DecisionInboxState,
} from '../ui/decisionInbox';

export type { DecisionInboxInput };

interface DecisionInboxProps {
  readonly input?: DecisionInboxInput;
}

const CHECK_BOARD = '元のタスクボードで自分宛ての判断依頼を確認してください。';
const CHECK_UNCONFIRMED = '元のタスクボードで判断者と判断状態を確認してください。';

const UNAVAILABLE_TEXT = {
  disconnected:
    `${DECISION_INBOX_DISCONNECTED_LABEL}。読み取り専用のローカルプレビューです。` +
    '下のデモデータとは別に表示しています。',
  unfetched: '未取得のため、件数は判定不可です。',
  failed: '取得に失敗したため、件数は判定不可です。最終正常観測時刻は不明です。',
  partial: '一部のみ取得できたため、全体の件数は判定不可です。',
  unknown: '現在の件数は判定不可です。',
} as const;

function renderStatus(state: DecisionInboxState) {
  if (state.kind === 'stale') {
    return (
      <p>
        情報が古いため、現在の件数は判定不可です。観測時刻（UTC）：
        <time dateTime={state.observedAt}>{state.observedAt}</time>
      </p>
    );
  }
  if (state.kind === 'unconfirmed') {
    const parts = [
      state.unconfirmedDecider > 0 ? `判断者未確認 ${state.unconfirmedDecider} 件` : '',
      state.unconfirmedStatus > 0 ? `判断状態未確認 ${state.unconfirmedStatus} 件` : '',
    ].filter(Boolean);
    return (
      <>
        <p>未確認項目があるため、総数は判定不可です。</p>
        {state.confirmedMine > 0 && <p>確認済みの本人分：{state.confirmedMine} 件</p>}
        <p>{parts.join('・')}</p>
      </>
    );
  }
  if (state.kind === 'exact') {
    return <p>本人の判断待ち {state.count} 件</p>;
  }
  return <p>{UNAVAILABLE_TEXT[state.kind]}</p>;
}

export function DecisionInbox({ input }: DecisionInboxProps) {
  const state = evaluateDecisionInbox(input);
  const guidance =
    state.kind === 'unconfirmed'
      ? CHECK_UNCONFIRMED
      : state.kind === 'exact' && state.count === 0
        ? null
        : CHECK_BOARD;

  return (
    <section aria-labelledby="decision-inbox-heading">
      <h2 id="decision-inbox-heading">私の判断待ち</h2>
      <div role="status">
        {renderStatus(state)}
        {guidance && <p>{guidance}</p>}
      </div>
    </section>
  );
}
