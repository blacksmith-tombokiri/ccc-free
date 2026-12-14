# CHANGELOG

## HAND LOG Ver.1.0

- 直近30ハンドの公開イベント、開始スタックをHAND HISTORYのハンドIDに紐付け。REPLAY / ANALYSIS向けの共通取得APIを追加。
- セーブと一体で保存し、768KiB上限・容量不足時はログから削減。旧バックアップ読込可。非公開CPUカード・乱数・内部思考は記録しない。PWA 1.0-pwa.12。

## CAREER STATISTICS Ver.1.0

- 正常に保存されたハンドの累計を9種目×2モードで保持。途中終了・再開・100セッション圧縮に対応。既存16統計を流用。
- PLAYER RECORDSに基本統計を表示。旧圧縮データは復元可能な基本統計のみ取り込み、詳細集計の対象範囲を表示。
- 旧バックアップ読込対応。careerStatsを含む新バックアップは旧版非対応。PWA 1.0-pwa.11。エンジン・CPU・乱数は未変更。

## HAND HISTORY Ver.1.0

- PLAYER RECORDSから全種目の最新30ハンドを再閲覧。HAND DETAILSを再利用し、MASKの匿名性を維持。
- 既存バックアップを読み込み可能。新形式は旧版との下位互換なし。履歴は512KiB以内・保存容量優先で古いものから削減。PWA 1.0-pwa.10。

## APP UPDATE

- SETTINGS / DATA に現在・最新ビルド、CHECK FOR UPDATE、UPDATE NOWを追加。HOMEからのみ適用、別のCCC画面がある場合は拒否。セーブ・CPU・解析は未変更。PWA 1.0-pwa.9。
- 今後は sw.js RELEASE と index.html の ccc-build-version（初期表示を含む）を同時に更新する。

## QUICK GUIDE Ver.1.0

- 全9種目35ページの初回ミニガイド、手動再閲覧、自動表示設定・リセットを追加。
- ゲーム開始前のUIのみ。ゲームエンジン・CPU・保存形式は変更なし。PWA 1.0-pwa.8。

## Ver.1.0 + Showdown UI Ver.1.1（モジュール統合・未公開）

- 公開席の縦方向配置、HAND DETAILS の全公開ハンド・ボード・勝因・区分別配当を移植。
- Big O / DBBP のテーブル上の混合強調を停止し、HAND DETAILS に個別表示。
- ゲームエンジン・CPU・保存形式は変更なし。PWA キャッシュを 1.0-pwa.7 に更新。

## Ver.1.0 モジュール分離（未公開）

- 音源、画像、フォント、CSS、JavaScript を外部化。PWA キャッシュを 1.0-pwa.6 に更新。
- ゲーム進行、CPU 戦略、画面を分離し、本番と共通のセッションを使う Node.js ベンチマークと旧版セーブの回帰テストを追加。
- ゲーム仕様、CPU 戦略、乱数、保存形式は従来のまま。起動と検証は DEVELOPMENT.md を参照。

## Ver.1.0 (DBBP CPU personality tuning)

- 4 Card / 5 Card Double Board Bomb PotのCPU判断を検証済みの調整版に更新。両面確定ナッツのバリュー、片面確定時の無益な攻撃抑制、両面の勝ち目がある局面での性格差を改善。
- DBBPの攻撃性補正倍率はパッシブ型のみ1.40、その他は1.75。2シード計21,600配牌で比較検証済み。
- 他7種目、保存形式、UIは変更なし。PWAキャッシュ更新（1.0-pwa.5）。

## Ver.1.0 (UI typography correction)

- SETTINGS文字階層Ver.1.1を適用。SOUND専用ラベルは内蔵Jost・白、PC 16px／モバイル13px。
- 公開版表記と解析用app_versionを1.0に統一。任意同意型PostHog計測を維持。ゲームエンジン・保存形式・音源は変更なし。

## Ver.1.0 (publication preparation)

- 任意同意型PostHog計測、SETTINGS → CREDITSの切替・著作権表記、外部送信説明を追加。
- PostHog共通プロジェクトの公開用設定を追加。`app_name=ccc` と `edition=free` を付与し、同意後の許可イベントに限定。
- ゲームエンジン、音源、保存形式は変更なし。

## Ver.1.0 (release candidate)

Ver.1.9.1のゲームエンジンを基盤として、以下のUI・音響・操作機能を追加・改善。

- 会員制ラウンジをテーマとした背景、ロゴ、カード、チップ、9人のCPUキャラクター、内蔵フォント。
- HOMEの8ボタン、PLAYERSの3×3一覧、実績メダル、リザルトの視覚設計。
- BGM4曲・SE14種類・ジングル5種類、音量設定・ミュート・再生モード、初回音源利用条件確認。CHECK音は2打へ調整。
- スマートフォン横画面対応、コンパクト対面席、GAME MENU、BET/RAISE金額調整パネル、画面回転時の停止。
- PC/MOBILE共通ダブルボード識別プレート、ALL-IN・SHOWDOWNレイアウト改善。
- ライニング数字、Jostの選択欄、6人卓のHJ/CO説明。
- HAND DETAILSポップアップ（配当・役・使用カード、MOBILEではボード切替）。
- 公開候補：ページタイトル、説明文、favicon、利用条件・クレジット導線、配布文書を整備。ゲームエンジンと音源はSTEP 8Gから変更なし。
