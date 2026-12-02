# CCC Free Play Ver.1.0

**Community Card Poker Collection**  
NINE GAMES · NINE RIVALS

9種類のポーカーと9人の個性豊かなCPUライバル。会員制ポーカークラブをイメージした、無料のブラウザゲームです。実際のお金を賭けず、ルールや戦略の違いを楽しめます。

## PLAY

GitHub Pagesで公開されたサイトを開いてプレイしてください（公開URLはリポジトリのPages欄から確認できます）。ローカルで試す場合は、配布ファイルをすべて同じフォルダに置いて `index.html` を開いてください。ブラウザによってはローカルファイルでの保存や音声再生が制限されます。HTTPSでの利用を推奨します。

## 9 GAMES

| 種目 | 種目 |
| --- | --- |
| NL Hold’em | Crazy Pineapple |
| Irish Poker | PLO4 |
| PLO5 | Big O |
| Courchevel | PLO4 Double Board Bomb Pot |
| PLO5 Double Board Bomb Pot | |

## 特徴

- 6人卓（自分＋CPU5人）。9人のCPUから対戦相手が選ばれます。
- FREE PLAY（SHORT 30 / NORMAL 48 / LONG 72 HANDS）、TOURNAMENT。
- NAME MODE / MASK MODE、17種類の実績、戦績・レーダーチャート、HAND DETAILS、ALL-IN EQUITY。
- PCとスマートフォンで共通のゲームシステム。スマートフォンはHOMEから横画面でプレイします。
- BGM4曲、SE14種類、ジングル5種類。初回の利用条件確認後に音声を有効化できます。

## 動作環境・注意事項

- 最新版Chrome・Edgeを推奨候補とします。スマートフォンは横向き。Safari/iOS・Android実機の互換性は公開環境で別途確認が必要です。
- JavaScript、ブラウザのサイトデータ保存、Web Audio、音声利用時のWeb Crypto（HTTPS推奨）が必要です。音が出ない場合は無音設定で遊べます。
- 保存はブラウザ内。複数タブでの同時プレイは非対応です。ローカル版から公開版へのデータ移行はEXPORT DATA → IMPORT DATAを利用してください。
- 課金、換金、実際の賭け金、オンライン対人対戦、アカウント登録はありません。

## アクセス解析（PostHog）

同意後のみアクセス解析を行います。SETTINGS → CREDITS → ANALYTICSで変更できます。未設定時は通信しません。`analytics-config.js` に既存の blacksmith-tombokiri 共通プロジェクトの公開用トークンと米国ホストを設定済みです。イベントは `app_name=ccc`、`edition=free` で識別します（個人用APIキーは絶対に記載しないでください）。詳細は [DEPLOY.md](DEPLOY.md) を参照してください。

## 利用条件・クレジット

- [利用条件・プライバシー](terms.html)
- [第三者素材ライセンス](THIRD-PARTY-LICENSES.md)
- [変更履歴](CHANGELOG.md)

ゲーム内蔵のOpenTracks音源を抽出し、ゲーム外で利用・再配布することは禁止します。CC0、CC BY 4.0、OFL素材の許諾された権利は維持されます。リポジトリが公開されていても、ゲーム固有のコード・画像・その他素材をオープンソースライセンスで許諾するものではありません。第三者素材には個別のライセンスが適用されます。

## 不具合報告

リポジトリのIssuesに、端末・OS・ブラウザ・種目・再現手順を記載してください。セーブJSONや個人情報、抽出音源は投稿しないでください。

© 2026 blacksmith-tombokiri. All Rights Reserved.
