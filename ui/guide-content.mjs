import { VARIANT_IDS, getVariant, getHandPlan } from '../engine/game-variant-config.mjs';
import { FREE_PLAY_LENGTHS, freePlayRules, SESSION_DEFAULTS, BOMB_ANTE_BB } from '../engine/game-balance.mjs';

const variants = {
  NLH: [
    '基本となるコミュニティカードポーカー。',
    '手札2枚とボード5枚から最強の5枚。手札を0・1・2枚使えます。',
  ],
  CRAZY_PINEAPPLE: [
    '3枚から2枚を選んで戦うホールデム。',
    'フロップのベット終了後に1枚捨てます。オールイン中も必須。残した2枚でホールデム方式の役を作ります。',
  ],
  IRISH: [
    '4枚から2枚を選んで戦うポーカー。',
    'プリフロップとフロップはPL、ターンとリバーはNL。フロップのベット終了後に2枚捨てます。オールイン中も必須。残した2枚はホールデム方式です。',
  ],
  PLO4: [
    '4枚の手札を使うポットリミットオマハ。',
    '必ず手札2枚＋ボード3枚。手札1枚だけでフラッシュを作ることはできません。',
  ],
  PLO5: ['5枚の手札を使うポットリミットオマハ。', '手札の選択肢が増えても、必ず手札2枚＋ボード3枚です。'],
  BIG_O: [
    '5枚オマハのハイロー・スプリット。',
    'HIGH・LOWそれぞれ手札2枚＋ボード3枚（別の組み合わせでも可）。LOWはAを1とし8以下の異なる5ランクが必要。ストレート・フラッシュはLOWに影響しません。LOWがなければHIGHが全額、両方を取るとSCOOP。奇数チップはHIGH側優先。',
  ],
  COURCHEVEL: [
    '5枚オマハ。最初のボード1枚が先に見える。',
    'プリフロップのベット前にボード1枚を公開し、フロップで残り2枚を公開。手札2枚＋ボード3枚で役を作ります。',
  ],
  PLO4_DBBP: [
    '4枚オマハのダブルボード・ボムポット。',
    '全員がアンティを払い、プリフロップのベットなし。2つのボードは同時進行し、共通ポットを各ボードに分割。各ボードで手札2枚＋そのボード3枚を使います。奇数チップはA側優先。',
  ],
  PLO5_DBBP: [
    '5枚オマハのダブルボード・ボムポット。',
    '全員がアンティを払い、プリフロップのベットなし。各ポットをA・Bに分割して独立判定。奇数チップはA側優先。両方のボードを混ぜて役を作れません。',
  ],
};
const rankings = [
  ['Royal Flush', 'A♠ K♠ Q♠ J♠ T♠'],
  ['Straight Flush', '9♥ 8♥ 7♥ 6♥ 5♥'],
  ['Four of a Kind', 'A♠ A♥ A♦ A♣ K♠'],
  ['Full House', 'K♠ K♥ K♦ 8♣ 8♥'],
  ['Flush', 'A♦ J♦ 8♦ 5♦ 2♦'],
  ['Straight', '9♠ 8♥ 7♣ 6♦ 5♠'],
  ['Three of a Kind', 'Q♠ Q♥ Q♦ 8♣ 3♠'],
  ['Two Pair', 'J♠ J♥ 7♦ 7♣ A♠'],
  ['One Pair', 'T♠ T♥ A♦ 8♣ 4♠'],
  ['High Card', 'A♠ J♥ 8♦ 5♣ 3♠'],
];
const basic = [
  [
    '目的',
    'フォールドで最後の1人になるか、ショーダウンで強い役を作りポットを獲得します。Big OではLOWも対象です。',
  ],
  [
    '進行',
    '手札配布 → プリフロップ → フロップ（通常3枚） → ターン（1枚） → リバー（1枚） → ショーダウン。各ストリートにベットラウンドがあります。種目によって例外があります。',
  ],
  [
    'FOLD / CHECK / CALL',
    'FOLD＝降りる。CHECK＝追加支払いなしで順番を渡す（未払いがない場合）。CALL＝相手のベットに合わせる。',
  ],
  ['BET / RAISE', 'BET＝そのストリートの最初のベット。RAISE＝既存のベット額を引き上げる。'],
  [
    'BTN / SB / BB / UTG / HJ / CO',
    'BTN（Button）＝ディーラーボタン。SB（Small Blind）・BB（Big Blind）＝強制ベット。UTG（Under the Gun）＝通常のプリフロップでBBの次に行動する席。HJ（Hijack）＝6人卓ではUTGの次、BTNの2席手前。CO（Cutoff）＝BTNの1席手前。6人卓の通常のプリフロップ行動順はUTG → HJ → CO → BTN → SB → BB（以降は残ったプレイヤーで続行）。ヘッズアップではBTNがSB。ボムポットはアンティ方式で、プリフロップのベットラウンドはありません。',
  ],
  [
    'NL / PL',
    'No Limitはスタックまで、Pot Limitはポットに基づく上限まで（スタックが上限を下回ればその額まで）。',
  ],
  [
    'ALL-IN / SIDE POT',
    'オールインは残りスタックを全投入。投入額が違う場合、メインポットとサイドポットに分け、各ポットの獲得資格を判定します。',
  ],
  [
    'SHOWDOWN / CHOP',
    'ショーダウンで役を比較。同じ強さなら該当ポットを分けます。端数チップはルールに沿って配分。フォールドした手札は公開されません。',
  ],
];
const operations = [
  [
    'ベット額の選択・確定',
    'プリセットや＋／−、数値入力で金額を選び、BET / RAISE TOで確定します。選択だけではベットされません。MIN/MAXは合法範囲。ALL-INは全スタック投入が可能な場合に表示されます。',
  ],
  [
    'TO / PAY',
    'TOは現在のストリートに投入する累計額、PAYは今から追加で払う額。既に50投入しTO 150を選んだ場合、PAYは100です。',
  ],
  ['DISCARD', '捨てるカードを必要枚数選択し、DISCARDを押して確定。選択解除も可能。'],
  ['NEXT HAND / RESULT', 'ハンド終了後にNEXT HAND。ゲーム終了後にRESULTを開きます。'],
  [
    'PAUSE / RESUME',
    '進行を一時停止しRESUMEで再開。対戦中のGUIDE・CPU PROFILE・SETTINGSから戻ると、閲覧前に進行中なら自動再開します。手動停止中や他の停止条件がある場合はRESUMEで再開します。',
  ],
  [
    'SAVE & EXIT / CONTINUE',
    'ハンド終了時に保存してHOMEへ。ハンド途中なら終了を予約し、最後までプレイします。HOMEのCONTINUEから再開できます。',
  ],
  [
    'NORMAL / FAST / FAST AFTER FOLD',
    '進行速度を変更。FAST AFTER FOLDがONなら自分が降りた後は高速で進行します。',
  ],
  [
    'ALL-IN ANIMATION / EQUITY',
    '今後の意思決定がなくなったら生存者の手札を公開。ANIMATIONまたはALL-IN ANIMATIONをOFFにすると待機演出を省略。EQUITYは公開情報による期待ポット獲得率（≈は近似）。実際の山札・非公開カードは参照しません。',
  ],
  ['VISUAL EFFECTS / BATTERY SAVER', '視覚効果の切替と省電力設定。CPUの思考精度は変更しません。'],
  [
    'MASK / NAME MODE',
    'MASKはCPU名・固有色・スタイルをゲーム終了まで隠し、NAMEは対戦中も公開します。NAMEではCPU名を押すとプロフィールを確認できます。終了後はRESULTで全CPUの正体とプロフィールを確認できます。HOMEのPLAYERSは全9人の一覧です。',
  ],
  [
    'EXPORT / IMPORT DATA',
    '設定からバックアップを出力・読み込み。インポートは既存データを置き換えます。非公開情報を含むため共有に注意。旧版のバックアップを読み込めます。新形式のバックアップは旧版では読めません。',
  ],
];
function betting(v) {
  const a = [...new Set(Object.values(v.betting).filter(Boolean))];
  return a.join(' → ');
}
function flow(id) {
  return getHandPlan(id)
    .filter((s) => s.type !== 'burn')
    .map((s) =>
      s.type === 'forced_bets'
        ? s.kind === 'bomb_ante'
          ? 'ANTE'
          : 'BLINDS'
        : s.type === 'deal_hole'
          ? 'HOLE CARDS × ' + s.count
          : s.type === 'deal_board'
            ? `${s.street.toUpperCase()} · ${s.countPerBoard}枚${getVariant(id).boardCount === 2 ? ' / 各ボード' : ''}`
            : s.type === 'betting'
              ? `${s.street.toUpperCase()} · ${s.limit} BETTING`
              : s.type === 'discard'
                ? `DISCARD ${s.count}`
                : 'SHOWDOWN',
    );
}
export {
  VARIANT_IDS,
  getVariant,
  variants,
  rankings,
  basic,
  operations,
  betting,
  flow,
  FREE_PLAY_LENGTHS,
  freePlayRules,
  SESSION_DEFAULTS,
  BOMB_ANTE_BB,
};
