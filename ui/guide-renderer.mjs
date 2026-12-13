import * as G from './guide-content.mjs';
import { esc, renderCard } from './card-renderer.mjs';

const cards = (s, selected = []) =>
  `<div class="guide-cards">${s
    .split(' ')
    .map((c, i) => renderCard({ rank: c[0], suit: c[1] }, { best: selected.includes(i) }))
    .join('')}</div>`;
const sec = (title, body) => `<section class="guide-section"><h2>${esc(title)}</h2>${body}</section>`;
const entries = (a) =>
  `<dl class="guide-defs">${a.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
const tab = (headers, rows) =>
  `<div class="guide-scroll"><table class="guide-table"><thead><tr>${headers.map((x) => `<th scope="col">${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const fig = (title, body) => `<div class="guide-example"><h3>${esc(title)}</h3>${body}</div>`;
const line = (label, cs, sel) =>
  `<div class="guide-cardline"><small>${esc(label)}</small>${cards(cs, sel)}</div>`;
function omaha(n) {
  return (
    fig(
      '必ず手札2枚 + ボード3枚',
      line('HOLE', n === 4 ? 'A♠ K♥ Q♣ J♦' : 'A♠ K♥ Q♣ J♦ 8♦', [0, 1]) +
        line('BOARD', 'Q♥ J♣ T♠ 7♠ 2♦', [0, 1, 2]) +
        line('BEST HAND', 'A♠ K♥ Q♥ J♣ T♠', [0, 1, 2, 3, 4]) +
        '<p>エースハイ・ストレート。金枠の2枚と3枚を使います。</p>',
    ) +
    fig(
      '手札1枚ではフラッシュにならない',
      line('HOLE', n === 4 ? 'A♥ K♠ Q♣ J♦' : 'A♥ K♠ Q♣ J♦ 8♠') +
        line('BOARD', '2♥ 5♥ 8♥ J♥ 3♣') +
        '<p>ハートが手札に1枚しかないため、ボードに4枚あってもフラッシュは成立しません。</p>',
    )
  );
}
function discard(n) {
  return fig(
    'フロップのベット終了後に捨てる',
    line('配られた手札', n === 1 ? 'A♠ K♥ 7♣' : 'A♠ K♥ 7♣ 4♦', [0, 1]) +
      line('残す2枚', 'A♠ K♥', [0, 1]) +
      line('捨てるカード', n === 1 ? '7♣' : '7♣ 4♦') +
      '<p>これは操作例です。実際に残すカードは自分で選びます。</p>',
  );
}
function example(id, v) {
  if (v.discard) return discard(v.discard.count);
  if (id === 'NLH')
    return fig(
      '手札を使わなくてもよい',
      line('HOLE', '2♥ 7♣') +
        line('BOARD / BEST HAND', 'A♠ K♠ Q♠ J♠ T♠', [0, 1, 2, 3, 4]) +
        '<p>ボードだけでロイヤルフラッシュが成立。残った全員が同じ役ならポットを分けます。</p>',
    );
  let out = omaha(v.holeCards);
  if (id === 'BIG_O')
    out += fig(
      'LOW / 8 or Better',
      line('HOLE', 'A♠ 2♦ K♣ Q♥ J♠', [0, 1]) +
        line('BOARD', '3♣ 4♥ 5♠ T♣ K♦', [0, 1, 2]) +
        line('LOW', 'A♠ 2♦ 3♣ 4♥ 5♠', [0, 1, 2, 3, 4]) +
        '<p>5-4-3-2-Aは最強のLOW。同じ5枚でHIGHのストレートも成立します。LOWは高いカードから比較し、より小さい方が強いです。</p>',
    );
  if (id === 'COURCHEVEL')
    out += fig(
      '先に見える1枚',
      line('PRE-FLOP', 'Q♥') +
        line('FLOP', 'Q♥ J♣ T♠', [1, 2]) +
        '<p>最初のQ♥はフロップでもそのまま使います。</p>',
    );
  if (v.boardCount === 2)
    out += fig(
      '共通ポット600の分割',
      line('BOARD A', 'A♠ K♣ Q♦ J♥ T♠') +
        line('BOARD B', '2♣ 4♦ 6♥ 8♠ T♣') +
        '<p>各ボードに300ずつ。A・Bで別々に役を作り、勝者に配当します。サイドポットも個別に分割。フォールドで1人だけ残れば分割せず獲得します。</p>',
    );
  return out;
}
function basic() {
  return (
    sec('POKER BASICS', entries(G.basic)) +
    sec(
      'HAND RANKINGS / HIGH',
      `<p>上から強い順。ロイヤルフラッシュは最強のストレートフラッシュです。</p><div class="guide-ranks">${G.rankings.map(([name, cs], i) => `<div><span>${i + 1}. ${esc(name)}</span>${cards(cs)}</div>`).join('')}</div><p>AはストレートでA-2-3-4-5の最小側にも使えます。同じ役はランクやキッカーで比較します。</p>`,
    ) +
    sec(
      'POT LIMIT / SIDE POT',
      fig(
        'Pot Limitの上限',
        '<p>ポットが300、CALLに100必要、今のストリート投入が0の場合、コール後のポットは400。追加レイズは最大400、TOは最大500（スタックによる制限あり）。</p>',
      ) +
        fig(
          'サイドポットの例',
          tab(
            ['プレイヤー', '投入額'],
            [
              ['A', '100'],
              ['B', '300'],
              ['C', '300'],
            ],
          ) +
            '<p>MAIN POT 300（A・B・C）、SIDE POT 400（B・Cのみ）。Aが最強でもサイドポットは獲得できません。</p>',
        ),
    )
  );
}
function variants(id) {
  const v = G.getVariant(id),
    [desc, special] = G.variants[id];
  const comparison = sec(
    '9 GAMES / COMPARISON',
    tab(
      ['種目', '手札', 'BET', '特徴'],
      G.VARIANT_IDS.map((x) => {
        const a = G.getVariant(x);
        return [
          a.name,
          a.discard ? `${a.holeCards} → ${a.finalHoleCards}` : a.holeCards,
          G.betting(a),
          G.variants[x][0],
        ];
      }),
    ),
  );
  return (
    sec(
      v.name,
      `<p>${esc(desc)}</p><div class="guide-kpis"><div><small>HOLE CARDS</small><strong>${v.holeCards}${v.discard ? ' → ' + v.finalHoleCards : ''}</strong></div><div><small>BETTING</small><strong>${esc(G.betting(v))}</strong></div><div><small>BOARDS</small><strong>${v.boardCount}</strong></div></div><h3>IMPORTANT RULE</h3><p>${esc(special)}</p><h3>GAME FLOW</h3><ol class="guide-flow">${G.flow(
        id,
      )
        .map((x) => `<li>${esc(x)}</li>`)
        .join('')}</ol>` + example(id, v),
    ) + comparison
  );
}
function modes() {
  const d = G.SESSION_DEFAULTS;
  return (
    sec(
      'SESSION HISTORY & PERSONAL BEST',
      `<p>PLAYER RECORDSのCAREER SUMMARYで全種目・全ゲーム尺の通算戦績を表示。SESSION HISTORYでは直近100戦のリザルトと保存済みスタック推移を再閲覧できます。古い戦績は通算集計・種目別直近20戦・自己ベスト・実績を維持して圧縮します。PLAYは最後に開始した設定を復元します。最低スタック・最低BBは各ハンド開始時（強制ベット前）の正の残高。自己ベストは同種目・同モード・同ゲーム尺で比較し、同値は更新扱いにしません。旧版で未記録の値は推測しません。</p>`,
    ) +
    sec(
      'FREE PLAY',
      `<p>初期スタックの3倍を目指します。ブラインド ${d.smallBlind}/${d.bigBlind} 固定。CPUはゲーム継続時にスタックを失うと補充、プレイヤーは補充なし。</p>` +
        tab(
          ['LENGTH', 'START', 'HANDS', 'TARGET', 'BOMB ANTE'],
          G.FREE_PLAY_LENGTHS.map((l) => {
            const f = G.freePlayRules(l);
            return [l, f.initialStack, f.maxHands, f.target, f.bombAnteChips].map((x) =>
              typeof x === 'number' ? x.toLocaleString('en-US') : x,
            );
          }),
        ) +
        tab(
          ['結果', '条件'],
          [
            ['MISSION CLEAR', '初期スタックの3倍以上に到達'],
            ['GAME COMPLETE', 'スタックを残して規定ハンドを完走（目標未達）'],
            ['GAME OVER', 'スタック0'],
          ],
        ) +
        '<p class="muted">完走も一つの達成です。最終ハンドで目標到達または破産した場合は、完走よりもその結果を優先します。旧LEGACYセーブは従来の90ハンド仕様を維持。</p>',
    ) +
    sec(
      'TOURNAMENT',
      `<p>${d.tablePlayers}人、初期スタック${(d.startingStackBB * d.bigBlind).toLocaleString('en-US')}。初期ブラインド${d.smallBlind}/${d.bigBlind}。${d.tournament.handsPerLevel}ハンドごとに上昇。チップ補充なし。最後の1人が優勝。ボムポットでは全員が${G.BOMB_ANTE_BB}BBのアンティを支払います。</p><p>プレイヤーが脱落した時点で順位確定。未確定の他席順位は残存状況として表示します。</p>`,
    ) +
    sec(
      'RECORDS / PLAYER RADAR',
      `<p>TOURNAMENTのみ、種目別の順位得点の通算平均でレーダーを更新します。</p>` +
        tab(
          ['順位', '得点'],
          [1, 2, 3, 4, 5, 6].map((r) => [r, (6 - r) * 20]),
        ) +
        '<p>基準値50。未プレイは未評価、1〜4大会は暫定（*）。途中の大会は集計されません。種目別画面で通算平均順位・直近20戦・優勝率・TOP3率を確認できます。FREE PLAYは種目・ゲーム尺別に集計します。CLEAR RATE＝クリア数÷終了ゲーム数、COMPLETE RATE＝完走数÷終了ゲーム数、SURVIVAL RATE＝（クリア数＋完走数）÷終了ゲーム数。最速クリアと完走時最高スタックを記録します。途中のゲームは集計せず、レーダーにも影響しません。</p>',
    )
  );
}
function render(category, id) {
  if (category === 'variants') return variants(id);
  if (category === 'operations') return sec('HOW TO PLAY', entries(G.operations));
  if (category === 'modes')
    return (
      modes() +
      sec(
        'ACHIEVEMENTS',
        '<p>終了済みセッションの結果から実績を自動解除します。HOMEまたはRESULTのACHIEVEMENTSから確認できます。逆転系は強制ベット前のハンド開始時の残高で判定し、ゲーム内報酬や能力補正はありません。</p>',
      )
    );
  return basic();
}
export { render };
