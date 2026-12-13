import test from 'node:test';
import assert from 'node:assert/strict';
import { SessionManager } from '../game.mjs';
import { VARIANT_IDS } from '../engine/game-variant-config.mjs';
import { playerAction } from '../benchmark/simulate.js';
import { renderHandDetails } from '../ui/result-renderer.mjs';
import { renderTable } from '../ui/table-renderer.mjs';
import { renderCard } from '../ui/card-renderer.mjs';
for (const variantId of VARIANT_IDS) {
  test('Showdown UI renders actual public session: '+variantId, () => {
    const session = new SessionManager({variantId, seed:20261213, mode:'FREE_PLAY', freePlayLength:'NORMAL',identityMode:'name'});
    let step=session.startNextHand();
    assert.equal(step.ok,true);
    assert.doesNotMatch(renderTable(step.view), /sd-layout|sd-revealed|data-sd-side/);
    assert.equal(renderHandDetails(step.view),'');
    while(step.view.phase==='HAND_ACTIVE') {
      const {hand,revisionToken}=step.view;
      step=hand.actor==='player'?session.submitPlayerAction({...revisionToken,action:playerAction(hand)}):session.stepCPU(revisionToken);
      assert.equal(step.ok,true);
    }
    const v=step.view, r=v.lastHandSummary.result;
    assert.equal(r.reason,'showdown');
    const html=renderHandDetails(v), table=renderTable(v);
    assert.match(table,/sd-layout/);
    assert.equal((table.match(/ sd-revealed/g)||[]).length,r.surviving.length);
    assert.equal((table.match(/data-seat=/g)||[]).length,v.seats.length);
    const groups=r.boardEvaluations?.length ?? (r.highEvaluations?2:1);
    assert.equal((html.match(/data-sd-player /g)||[]).length,r.surviving.length*groups);
    assert.equal((html.match(/data-sd-board /g)||[]).length,groups);
    assert.match(html,/PUBLIC HANDS/);
    if(groups===2)assert.equal((html.match(/data-hd-tab=/g)||[]).length,2);
    const folded=v.seats.find(p=>!r.surviving.includes(p.id));
    if(folded){const fake=structuredClone(v);fake.lastHandSummary.showdownHands[folded.id]=[{rank:'2',suit:'♣'}];assert.equal(renderHandDetails(fake),html);}
    const fold=structuredClone(v);fold.lastHandSummary.result.reason='fold';
    assert.doesNotMatch(renderHandDetails(fold),/PUBLIC HANDS|data-sd-holes/);
    assert.doesNotMatch(renderTable(fold),/sd-layout|sd-revealed|data-sd-side/);
  });
}
