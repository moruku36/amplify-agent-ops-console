[English](README.md) | 日本語

# Agent Ops Console

4つのAIエージェントの運用で、いま何を確認すべきかを把握するためのコンソールです。

画面は **A01 のローカル画面のまま**です。タスクボード、日次残高記録、GitHub のラウンジはすべて未接続です。件数や残高を表示する代わりに、確認できない項目と、元のサービスでの確認方法を案内します。A02 の共通スキーマと判定ルールは画面から独立しており、実データもサンプルデータもありません。アプリへの取込、認証、外部通信、クラウド設定はありません。

## ローカルで動かす

Node.js 26.13.0 / npm 11.20.0 で検証しました。直接依存は完全一致で固定し、推移依存は同梱のロックファイルで固定しています。

```sh
npm ci --ignore-scripts
npm run dev
```

ターミナルに出るローカル URL をブラウザーで開きます。確認方法は Tab キーで移動し、Enter または Space キーで開閉できます。

```sh
npm test
npm run typecheck
npm run build
npm run preview
```

`build` は型チェックを行ってから `dist/` に静的ファイルを生成します。`preview` はその成果物のローカル確認用です。開発・プレビューともループバックだけで待ち受けます。クリーンインストール、型チェック、ビルドが成功しました。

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

## 関連資料

- [全体設計・データフロー・画面・セキュリティ](docs/architecture.ja.md)
- [実装バックログ・提出チェックリスト](docs/implementation.ja.md)
- [大会公式規約](https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas?tab=rules)
