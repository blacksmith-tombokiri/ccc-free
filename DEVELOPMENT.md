# CCC の開発と検証

## 実行

公開用ファイルはビルド不要です。リポジトリのルートで次のコマンドを実行し、ブラウザで http://localhost:3000/ を開きます。GitHub Pages では、フォルダの階層とファイル名の大文字・小文字を維持してください。

```sh
python3 -m http.server 3000 --bind 127.0.0.1
```

ES Modules と音声ファイルの読み込みには HTTP または HTTPS を使います。音声の復号と PWA には HTTPS または localhost が必要です。従来と同じオリジンで運用すれば、保存先のキーは引き続き `ccc.playerData.v1` です。別のオリジンに移す場合は EXPORT DATA / IMPORT DATA を使います。

### ファイルを直接開くローカル版

必要な場合だけ、Node.js 22.16 以降と esbuild を使って作成できます。

```sh
npm install --no-save --package-lock=false esbuild@0.28.2
node tools/portable.mjs
```

`build/portable/` をフォルダごとコピーし、中の `index.html` を開きます。ブラウザのローカルファイル制限に対応するため、ローカル版だけは音源と Worker を JS に、フォントを CSS に格納します。BGM の暗号化とゲーム内の音源同意は維持されます。生成物は Git 管理や Pages 配信の対象外です。

## 修正箇所の早見表

| 作業 | 主に確認するファイル |
| --- | --- |
| 画面構造・起動 | `index.html`、`ui/live-app.mjs` |
| ルール・役判定・ポット精算 | `engine/game-variant-config.mjs`、`poker-core.mjs`、`hand-runner.mjs`、`pot-normalization.mjs` |
| セッション管理・乱数・保存検証 | `engine/session-manager.mjs`、`session-rng.mjs`、`session-save.mjs` |
| CPU の性格・思考・相手レンジ | `cpu/cpu-profile-manager.mjs`、`cpu-brain.mjs`、`opponent-range.mjs` |
| 種目別の戦略 | `cpu/*-policy.mjs`、`cpu/double-board-policy-v0.10.mjs` |
| キャラクター紹介・表示名 | `cpu/cpu-character-catalog.mjs`。表示用の評価値は思考には使いません |
| 卓・操作・演出・勝率 | `ui/table-renderer.mjs`、`play-controller.mjs`、`presentation-controller.mjs`、`equity-worker.mjs` |
| セーブ・実績 | `ui/save-repository.mjs`、`ui/player-records.mjs` |
| 音源・画像・書体・表示 | `assets/`、`ui/sound-engine.mjs`、`css/`。CSS の読み込み順は index.html を参照 |

`game.mjs` がエンジンの `createSessionManager` に本番の CPUProfileManager と表示名を渡します。ブラウザとベンチマークがこの同じ SessionManager を使います。エンジンに CPU の具体的な実装を import する必要はありません。CPU は手番のプレイヤーが観測できる情報から判断します。UI はゲームの公開状態とイベントから表示を組み立てます。勝率を計算する Worker は公開情報専用の乱数を使用します。

## 回帰テスト

Node.js 22.16 以降を使用します。追加パッケージは不要です。

```sh
node --test tests/*.test.mjs
node benchmark/verify.mjs
```

最初のコマンドは全9種目の短い比較、旧版セーブの復元と次ハンド、乱数、依存関係、PWA キャッシュ対象を検査します。2番目は全1,125ハンドを再計算し、1項目でも異なると失敗します。完了まで数分かかることがあります。

## CPU のシミュレーション

```sh
# 1種目あたりのハンド数、開始シード、種目、モードの順
node benchmark/run.mjs 10000 20261213 NLH FREE_PLAY > nlh.jsonl
node benchmark/run.mjs 1000 20261213 ALL TOURNAMENT > tournament.jsonl
```

種目は NLH、CRAZY_PINEAPPLE、IRISH、PLO4、PLO5、BIG_O、COURCHEVEL、PLO4_DBBP、PLO5_DBBP、または ALL です。ALL で 1,000 を指定すると合計9,000ハンドになります。各行に種目、モード、開始シード、ハンド数、セッション数、CPU 判断回数、ショーダウン数、CPU の行動集計、SHA-256 を出力します。CPU 判断回数には捨て札も含まれます。

プレイヤー席はチェックまたはコールを選び、捨て札は先頭から必要枚数を選びます。残りの5席は本番 CPU です。FREE PLAY は NORMAL、表示は NAME MODE です。セッション終了後はシードを1増やし、32ビットで折り返します。各種目は同じ開始シードから始まります。固定したプレイヤー戦略に対する再現性の検査です。人間に対する勝率や性格間の強さの評価には別のプレイヤー戦略も必要です。

### 比較の基準

基準は GitHub main の `786f7c04e0efff0a8971e0350b97fcc93948557f` です。元の index.html 内のモジュールローダーから SessionManager を取得し、同じ simulate 関数で生成した結果を `benchmark/baseline-786f7c0.jsonl` に収録しています。各ハンドの開始・手番で返されたイベント列と終了時の exportState() を JSON で連結し、毎回異なるセッション ID とその参照のみを置き換えてハッシュ化します。チップ、配当、統計、デッキと CPU の乱数状態も比較に含まれます。テスト用セーブは旧版で生成した架空のプレイデータです。

| モード | 各種目 | 全9種目 | CPU 判断回数 |
| --- | ---: | ---: | ---: |
| FREE PLAY | 120 | 1,080 | 13,112 |
| TOURNAMENT | 5 | 45 | 574 |

開始シードはいずれも 20261213。基準値を変更するときは、戦略の意図した変更と無関係な差分が出ていないか確認してください。

## 配信時の確認

`sw.js` の ASSETS に新しいファイルを追加し、配信内容が変わるたびに RELEASE を更新します。旧版でゲームを開いたまま強制更新しない設計です。全ウィンドウを閉じてから再起動し、オフラインの起動、効果音、勝率表示、保存と再開を確認してください。端末別の確認項目は PWA-TEST.md にあります。
