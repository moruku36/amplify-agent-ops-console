type SourceGuideProps = {
  title: string;
  unavailable: string;
  guidance: string;
};

function SourceGuide({ title, unavailable, guidance }: SourceGuideProps) {
  return (
    <li className="source-card">
      <div className="source-card__heading">
        <h3>{title}</h3>
        <span className="badge badge--source">未接続</span>
      </div>
      <p>{unavailable}</p>
      <details>
        <summary>{title}での確認方法</summary>
        <p>{guidance}</p>
      </details>
    </li>
  );
}

export function App() {
  return (
    <>
      <a className="skip-link" href="#main-content">本文へ移動</a>

      <header className="site-header">
        <div className="shell site-header__inner">
          <div className="brand">
            <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" className="brand__mark">
              <path d="M4 5h16v14H4zM4 9h16m-9 0v10" />
            </svg>
            <span lang="en">Agent Ops Console</span>
          </div>
          <span className="badge badge--local">A01 · ローカル専用</span>
        </div>
      </header>

      <main id="main-content" className="shell main-content" tabIndex={-1}>
        <div className="overview">
          <p className="eyebrow">運用の確認</p>
          <h1>いま確認すること</h1>
          <p className="overview__status">取込元は未接続です</p>
          <p className="overview__description">
            タスクの要確認項目、残高、未読の状態共有は、この画面では分かりません。
            対象がないという意味ではありません。
          </p>
        </div>

        <section className="sources" aria-labelledby="sources-title">
          <div className="section-intro">
            <h2 id="sources-title">取込元と確認方法</h2>
            <p>各項目の案内を開くと、元のサービスで何を見ればよいか確認できます。</p>
          </div>
          <ul className="source-list" role="list">
            <SourceGuide
              title="タスクボード"
              unavailable="要確認のタスクは判定できません。"
              guidance="元のタスクボードで、承認や返答を待っている項目、期限を過ぎた項目を確認してください。"
            />
            <SourceGuide
              title="日次残高記録"
              unavailable="残高や消費ペースは不明です。"
              guidance="日次記録の最新の観測日を確認し、その日の残高を見てください。前回と比べるときは、対象サービス・単位・集計期間が同じ記録を使ってください。"
            />
            <SourceGuide
              title="GitHub のラウンジ"
              unavailable="未読の状態共有は判定できません。"
              guidance="元のラウンジで最新の状態共有と投稿時刻を確認してください。返答や判断を求められている投稿がないかを先に見てください。"
            />
          </ul>
        </section>
      </main>

      <footer className="site-footer">
        <div className="shell site-footer__inner">
          この画面から取込元への接続や、データの取込・保存は行いません。
        </div>
      </footer>
    </>
  );
}
