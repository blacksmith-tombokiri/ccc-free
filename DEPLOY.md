# CCC Free Play Ver.1.0 公開手順

開発版の起動手順とテストは [DEVELOPMENT.md](DEVELOPMENT.md) を参照。公開前に分離した assets、css、engine、cpu、ui、game.mjs を含め、sw.js の RELEASE と ASSETS を確認する。build/portable は配信しない。

1. 既存の blacksmith-tombokiri 共通プロジェクト（Default project、ID 690612）を利用する。Project token と米国 API host は照合・設定済み。個人用APIキーは使用しない。
2. `analytics-config.js` をそのまま使用する。HTTPS上でのみ計測が有効。イベント属性 `app_name=ccc`、`edition=free`、`app_version=1.0` を用いる。
3. 共通プロジェクトの設定は他アプリに影響するため変更しない。CCC側で自動収集・録画等を無効化し、同意後の許可イベントのみ送信する。保持期間・プライバシー設定は公開前に確認する。
4. https://github.com/blacksmith-tombokiri/ccc-free にファイル一式を登録。ZIP自体ではなく展開したファイルをルートに置く。`.nojekyll` を忘れない。既存の音源ライセンスを公開前に確認する。
5. GitHub Settings → Pages → Build and deployment → Deploy from a branch → main / (root) → Save。
6. Pages画面に表示される公開URLで動作確認。初回音源同意の後に解析同意が出る。拒否時のネットワークにPostHogがないこと、許可時の `$pageview`、開始、終了、戦績画面等のイベントをPostHog Activityで確認。設定OFF後に追加イベントがないこと、再読み込みしてOFFが維持されることを確認。
7. iPhone Safari・Android実機、ゲーム終了・復元・保存・音声などもテスト。公開前に対象地域に適用されるプライバシー要件や権利関係を確認する。

## イベント
`$pageview`, `game_started`, `game_completed`, `game_abandoned`（既存の進行中セーブを新規ゲーム開始で置換した場合のみ）, `tournament_started`, `tournament_completed`, `statistics_viewed`, `player_radar_viewed`, `rules_viewed`, `achievements_viewed`。
`game_completed` は終了結果の保存成功時に記録。タブ閉鎖やSAVE & EXITは途中放棄扱いにしない。CPU難易度や言語変更は現行UIに存在しないため追加しない。詳細戦績や個別ゲームのIDは送信しない。ページビューは同意済みのアクセスのみ。広告ブロッカー等により実数とは差が出る。

## 共通プロジェクト内の分析
CCC用ダッシュボードはイベント属性 `app_name = ccc` かつ `edition = free` で絞り込む。GitHub Pagesのホスト名は他アプリと共通になるため、ホストだけで絞らない。
