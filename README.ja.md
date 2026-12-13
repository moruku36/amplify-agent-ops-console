[English](README.md) | 日本語

# Agent Ops Console

4つのAIエージェントの運用で、いま何を確認すべきかを把握するためのコンソールです。

**A03 はローカル検証専用のコンソール**です。タスクボード、日次残高記録、GitHub のラウンジはすべて未接続です。画面には合成した架空データだけを表示し、ホームの要確認キュー、担当・状態・既読の絞り込み、各項目の詳細、デモ内の既読切替とリセットを提供します。360 px 幅でも利用でき、キーボード操作と読み上げ用のラベルに対応しています。

**A02 のドメイン層**には版付きの取込スキーマ、3種類の架空データ、要確認項目の並び順、残高低下と鮮度の判定、取込の重複・旧版・不正データの扱いがあります。これらを画面で利用し、決定的なテストで固定しています。実データ取込、外部通信、認証、永続保存、クラウド設定はありません。画面の既読状態はメモリ上だけにあり、再読み込みで初期状態に戻ります。

**A04 は A03 と分離した日英対応の公開プレビュー**です。タスクボード、日次残高記録、GitHub のラウンジをすべて「未接続」と表示します。不明をゼロとして扱わず、架空の警告や「問題なし」の表示もしません。架空の記録や個人の記録は含まず、API 通信も行いません。

今後公開する場合の配信先は Firebase Hosting の無料 Spark プランのみです。架空データを含む A03 は公開対象外です。A03 と A04 は未デプロイで、公開 URL はありません。Blaze への変更、Cloud Logging 連携、CloudWatch Logs の課金は対象外です。

大会は AWS Amplify 無料枠で構築して Amplify にデプロイしたアプリを求めています。Firebase だけの公開ではこの要件を満たさないため、現方針では応募を保留します。

## ローカルで動かす

Node.js 26.13.0 / npm 11.20.0 で検証しました。直接依存は完全一致で固定し、推移依存は同梱のロックファイルで固定しています。

依存関係が未導入の場合は `npm ci --ignore-scripts` で導入します。

```sh
npm run typecheck
npm test
npm run build
npm run preview
```

`npm run build` は `dist/` を A04 の公開プレビューで置き換えます。`npm run preview` が表示するループバック URL で日本語版を開き、English リンクから `/en/` の英語版に移動できます。JavaScript は不要です。ビルド元は `public-static/` で、Vite の `public/` ファイルをコピーせず、`.env` ファイルやプロセスの環境変数を埋め込みません。Hosting 用にはビルド成功後に `npm run package:public` を実行します。公開候補は検証済みの `dist-public/` のみです。[A04 の公開・切り戻し判定](docs/implementation.ja.md#a04-の公開切り戻し判定)

架空データを使う A03 のローカル検証には `npm run dev:demo`（または `npm run dev`）を使います。`npm run build:demo` の出力先は `dist-demo/` で、`dist/` は上書きしません。`dist-demo/` は公開しません。`npm test` は既存の A02・A03 テストに加え、A04 の日英画面と本番成果物を検証します。A03 のファイルなしでビルドでき、`public/`、環境変数、前回の出力が成果物に混入しないことも確認します。

## 本人用の画面（実データ・本人のみ）

`npm run dev:owner` で `/owner.html` を開きます。タスクボード、トークン・残高、ラウンジを1画面に並べます。表示は英語が基本で、右上のボタンで日本語に切り替えられます。タスク名や投稿の本文は翻訳せず原文のまま表示します。A03 のデモとは別の画面で、`npm run build` と `npm run build:demo` の出力には含まれません。

データは Git 管理外の `private-data/` から読みます。このリポジトリは公開されているため、実データをコミットしないでください。ファイルがないデータ源は0件ではなく「不明」と表示します。

| ファイル | 更新方法 |
| --- | --- |
| `lounge.json` | `npm run sync:lounge`。隣の `agent-lounge` クローンの `origin/main` から作ります。別の場所なら `npm run sync:lounge -- <パス>` |
| `usage.json` | `npm run sync:usage`。残高サイトの朝レポートを取得します。取得元は環境変数 `USAGE_URL`、なければ保存済みファイルの `sourceUrl` です |
| `board.json` | `npm run sync:board`。共有リンクを画面なしの Google Chrome で開いて読み取ります。取得元は `BOARD_URL`、なければ保存済みファイルの `sourceUrl` です |

同じ画面を AWS Amplify Gen 3 の `preview` 環境にも置いています。IAM Identity Center のログインが必要で、本人だけのグループに限定しています。表示するのはデプロイした時点のデータです。

毎朝 6:15（JST）ごろ、非公開の `agent-lounge` リポジトリの GitHub Actions が3つのデータを取得し直してデプロイします。開始は GitHub の混雑で遅れることがあります。取得できなかったデータ源は前回の内容と時刻のまま残り、その回の実行は失敗として記録されます。AWS の権限は `infra/owner-refresh-role.yaml` で定義し、`preview` へのデプロイに限定しています。アクセスキーは保存しません。

手動で更新する場合の手順です。

1. 上の3ファイルを更新し、`npm run build:owner` を実行します。実データ入りの `dist-owner/` ができます（Git 管理外）。
2. `dist-owner/` の中身を、`index.html` が最上位に来るように zip にします。
3. Amplify の「デプロイを作成」で zip を選び、「ビルド済みのアセット」と `preview` を指定します。

`production` には仮ページだけを置き、同じアクセス制御をかけています。**アクセス制御を無効にすると、その環境の内容がすぐに誰でも見られる状態になります。**

## A02 のドメイン層と A03 の画面

- `src/domain/schema.ts` — `schemaVersion=1`、取込元、版、観測時刻、項目を持つJSONを厳密に検証します。1取込元100件・UTF-8で64 KiBまで、列挙値、HTTPSの参照先、ID重複、UTCのISO-8601を確認します。
- `src/domain/import.ts` — 同版・同内容は変更なし、同版・別内容は拒否、より新しくない観測は無視し、最後の正常データを保持します。
- `src/domain/alerts.ts` — 期限超過の要確認、その他の要確認、低残高、不明な残高、未読共有の順に決定的に並べます。上限が分かる場合は20%以下（20%ちょうどを含む）を低残高とし、残高0は上限がなくても低下として扱います。`null` は不明であり0とは区別します。
- `src/domain/freshness.ts` — ラウンジ8時間、タスクと残高36時間という提案値で鮮度を判定します。しきい値ちょうどは新鮮です。
- `src/domain/fixtures.ts` — タスク、残高、状態共有の3種類の架空データと固定したデモ時刻・既読です。外部から取り込んだ実データは含みません。
- `src/shared/schema.ts` / `src/shared/rules.ts` — 正規化取込契約（`task_board` / `daily_quota` / `lounge`）、取込元ごとのHTTPS参照先許可リスト、版判定、鮮度・残高・優先度ルールです。画面が使う `src/domain/` とは分離された取込境界としてテストしています。
- `src/ui/model.ts` — ホーム／一覧／詳細の遷移、各一覧の絞り込み、デモ内の既読／リセットを扱います。
- `src/components/` — ホームの優先カードと確認キュー、担当・状態別の一覧、出典・鮮度・残高・消費ペースを示す詳細画面です。
- `src/styles.css` — 360 px を含むモバイル優先のレイアウトと明瞭なキーボードフォーカスを定義します。

既存の A02・A03 テスト82件では、不明とゼロ、20%ちょうど、古い入力、重複版、不正スキーマ、許可リスト外URL、64 KiB境界、並び順の安定性、鮮度の境界、絞り込み、キーボード操作、3つのカードからの詳細、既読／リセットを確認します。

## AWS Amplify スキルの利用記録

AWS Agent Toolkit の `aws-amplify` スキル **v3** を、上流コミット `ed2bc69c8e50b6383723eda2d9195a983e1d32e3` から **2026-12-10** にプロジェクトローカルの `.agents/skills/aws-amplify/` に導入済みです。[上流の固定リビジョン](https://github.com/aws/agent-toolkit-for-aws/tree/ed2bc69c8e50b6383723eda2d9195a983e1d32e3)

実装では `SKILL.md` のローカルビルド推奨と、`references/getting-started.md` の Vite 向け手順を参照しました。Vite の静的成果物は `dist/` で、将来 Amplify Gen 3 Hosting に載せる場合も専用アダプターは不要です。A01 ではローカルビルドまでを扱い、`amplify.jsonc` の作成、AWS CLI の実行、クラウドへの接続・公開は行いません。

同じ版を再導入する場合は、未導入の作業コピーのプロジェクトルートで次を実行します。`.agents/` は Git 管理外です。

```sh
(
  set -eu
  test ! -e .agents/skills/aws-amplify
  toolkit_dir=$(mktemp -d)
  trap 'rm -rf -- "$toolkit_dir"' EXIT
  git clone https://github.com/aws/agent-toolkit-for-aws.git "$toolkit_dir/upstream"
  git -C "$toolkit_dir/upstream" checkout --detach ed2bc69c8e50b6383723eda2d9195a983e1d32e3
  skill_file=$(find "$toolkit_dir/upstream" -type f -path '*/aws-amplify/SKILL.md' -print)
  test -f "$skill_file"
  mkdir -p .agents/skills/aws-amplify
  cp -R "${skill_file%/SKILL.md}/." .agents/skills/aws-amplify/
)
```

## 開発協力

プロジェクトのオーナーは [moruku36](https://github.com/moruku36) です。AI コーディングツールの Codex は、データソースの未接続状態を示す [A01 のローカルコンソール](https://github.com/moruku36/amplify-agent-ops-console/pull/3)の実装を支援しました。[A02](https://github.com/moruku36/amplify-agent-ops-console/pull/4) では、共通スキーマ、アラートと取込の判定ルール、およびそのテストの作成を支援しました。

## 関連資料

- [全体設計・データフロー・画面・セキュリティ](docs/architecture.ja.md)
- [実装バックログ・提出チェックリスト](docs/implementation.ja.md)
- [大会公式規約](https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas?tab=rules)
