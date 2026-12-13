import { VARIANT_IDS, getVariant } from '../engine/game-variant-config.mjs';

const page = (title, text, visual) => ({ title, text, visual });
const hole = n => page(`${n} HOLE CARDS`, `各プレイヤーに手札が${n}枚配られます。`, { type:'hole', n });
const best = page('BEST 5', '手札0〜2枚とボードから、最強の5枚を作ります。ボードだけでも役を作れます。', { type:'best' });
const exact = page('2 + 3 RULE', '必ず手札2枚＋同じボードの3枚。手札1枚だけでフラッシュは作れません。', { type:'exact' });
const pot = page('POT LIMIT', 'ポットに基づく上限までベット・レイズできます。例：ポット300、CALL100、現在の投入0なら最大TO500。CCCが合法なMIN/MAXを表示します。', { type:'pot' });
const discard = n => page(`DISCARD ${n} AFTER FLOP`, `フロップのベット終了後に${n}枚捨て、手札2枚を残します。オールイン中も必要です。`, { type:'discard', n });
const bomb = page('BOMB POT', '全員がアンティを払い、最初からポットができます。プリフロップのベットはなく、フロップからPot Limitでベットします。', { type:'bomb' });
const double = page('DOUBLE BOARD', '2つのボードが同時に進行。各ボードで独立して勝者を決め、カードを混ぜることはできません。', { type:'double' });
const split = page('SPLIT / SCOOP', '各ポットをA・Bに分割（奇数チップはA優先）。両方を取ればSCOOP。全員が降りて1人になれば分割しません。', { type:'split', labels:['BOARD A','BOARD B'] });
const pages = {
  NLH:[hole(2),page('5 COMMUNITY CARDS','フロップ3枚、ターン1枚、リバー1枚。各ラウンドでベットし、最後に役を比較します。',{type:'flow'}),best],
  CRAZY_PINEAPPLE:[hole(3),discard(1),best],
  IRISH:[hole(4),discard(2),page('PL → NL','プリフロップとフロップはPot Limit、ターンとリバーはNo Limit（スタックまで）。',{type:'limits'}),best],
  PLO4:[hole(4),exact,pot], PLO5:[hole(5),exact,pot],
  BIG_O:[hole(5),exact,page('HIGH / LOW','条件を満たすLOWがあればHIGHとLOWに分割。各役は手札2枚＋ボード3枚で別々に作れます。',{type:'split',labels:['HIGH','LOW']}),page('8 OR BETTER','Aを1として8以下の異なる5ランクが必要。ストレート・フラッシュはLOWの強さに影響しません。高いカードから比較し、小さい方が強いLOWです。',{type:'low'}),page('SCOOP','HIGHとLOWの両方を取ればSCOOP。LOWがなければHIGHが全額を獲得します。奇数チップはHIGH優先。',{type:'scoop'})],
  COURCHEVEL:[hole(5),page('FIRST BOARD CARD','プリフロップのベット前にボードの最初の1枚を公開します。',{type:'early'}),page('FLOP / TURN / RIVER','フロップで残り2枚を公開し、ターンとリバーで各1枚追加。最初の1枚はそのまま残ります。',{type:'flow',early:true}),exact],
  PLO4_DBBP:[bomb,hole(4),double,exact,split], PLO5_DBBP:[bomb,hole(5),double,exact,split],
};
export const QUICK_GUIDE_IDS = VARIANT_IDS;
export function getQuickGuide(id) {
  if (!VARIANT_IDS.includes(id)) throw new RangeError('Unknown variant');
  return { name:getVariant(id).name, pages:pages[id] };
}
