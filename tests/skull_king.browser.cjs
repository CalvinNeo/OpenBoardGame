// ROOM_TEST_URL, PLAYWRIGHT_MODULE and PYTHON can point to local installations.
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {execFileSync} = require('node:child_process');
const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8135';
const output = 'build/skull-king-ui';
fs.mkdirSync(output, {recursive: true});
const views = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', `
import copy,json
from tests.test_skull_king import make_state,card,bid_all,action
from game.skull_king import SkullKingGame as G,_start_round,_begin_trick
s=make_state(8)
s['round_number']=10
_start_round(s)
s['player_meta']['p1']['name']='VeryLongUnbrokenCaptainNameToCheckEveryContainer'
s['player_meta']['p2']['name']='名字很长的船长验证手机布局不会重叠'
v={'bidding':G.get_public_view(s,'p0')}
bid_all(s)
_begin_trick(s,'p0')
s['players']['p0']['hand']=[card(x) for x in ['green_2','yellow_14','purple_3','black_14','escape_1','mermaid_1','tigress_1','skull_king_1']]
v['playing']=G.get_public_view(s,'p0')
s['current_turn']='p1'
v['waiting']=G.get_public_view(s,'p0')
v['spectator']=G.get_public_view(s,'visitor')
s['current_turn']='p0'
s['trick']=[{'player_id':'p7','card':card('green_10')}]
v['follow']=G.get_public_view(s,'p0')
s=make_state(4,'quick')
bid_all(s)
while s['phase']=='playing':
 p=s['current_turn'];a=G.bot_move(s,p);a.pop('delay_ms');G.apply_action(s,p,a)
v['trick_review']=G.get_public_view(s,'p0')
while s['phase']!='round_review':
 p=next(p for p in s['turn_order'] if G.get_legal_actions(s,p));a=G.bot_move(s,p);a.pop('delay_ms');G.apply_action(s,p,a)
v['round_review']=G.get_public_view(s,'p0')
G.apply_action(s,'p0',action(s,'next_round'))
v['ready']=G.get_public_view(s,'p0')
while not s['game_over']:
 if s['phase']=='final_review' and 'final_review' not in v:
  v['final_review']=G.get_public_view(s,'p0')
 p=next(p for p in s['turn_order'] if G.get_legal_actions(s,p));a=G.bot_move(s,p);a.pop('delay_ms');G.apply_action(s,p,a)
v['finished']=G.get_public_view(s,'p0')
s=make_state(2,'quick');bid_all(s)
v['ghost']=G.get_public_view(s,'p0')
s=make_state(7);s['round_number']=10;_start_round(s);bid_all(s);_begin_trick(s,'p0')
v['max_hand']=G.get_public_view(s,'p0')
s=make_state(2)
v['one_card']=G.get_public_view(s,'p0')
print(json.dumps(v))
`], {encoding:'utf8'}));

async function render(page, key) {
  await page.evaluate(view => {
    window.skullKingFixtureRevision = (window.skullKingFixtureRevision || 0) + 1;
    lastGameStatePayload = {room_id: roomId, game_type:'skull_king', view:{...view, revision: skullKingFixtureRevision}};
    renderSkullKingGameState(lastGameStatePayload);
  }, views[key]);
}
async function bounds(page, label) {
  const result = await page.evaluate(() => {
    const bad = [...document.querySelectorAll('#skullKingPanel *, .game-panel[data-game-theme="skull_king"] > .panel-header *, dialog.obg-hint-dialog[open], dialog.obg-hint-dialog[open] > .obg-help-content *, .obg-help-dialog[open] > .obg-help-head *, .obg-help-dialog[open] > .obg-help-content *, #mobileExplainSlot *')].filter(el => {
      const r=el.getBoundingClientRect(), s=getComputedStyle(el);
      return r.width > 0 && r.height > 0 && (r.left < -1 || r.right > innerWidth+1 ||
        (el.clientWidth && el.scrollWidth > el.clientWidth+1 && !['hidden','auto'].includes(s.overflowX)));
    }).map(el=>`${el.id||el.className}: ${el.textContent.slice(0,50)} ${el.clientWidth}/${el.scrollWidth}`);
    return {width:innerWidth,scroll:document.documentElement.scrollWidth,bad};
  });
  assert(result.scroll<=result.width, `${label} page overflow ${JSON.stringify(result)}`);
  assert.deepEqual(result.bad, [], `${label} container overflow`);
}
async function pointClick(page, locator, touch=false) {
  await locator.scrollIntoViewIfNeeded(); const r=await locator.boundingBox();
  if(touch) await page.touchscreen.tap(r.x+r.width/2,r.y+r.height/2);
  else await page.mouse.click(r.x+r.width/2,r.y+r.height/2);
}
async function playVisibleCard(page) {
  await page.locator('#skullKingHand button:enabled').first().click();
  if (await page.locator('#skullKingPirate').isVisible()) await page.locator('#skullKingPirate').click();
  else await page.locator('#skullKingPlay').click();
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const contexts=[], errors=[];
  async function newPage() {
    const context=await browser.newContext({viewport:{width:1440,height:1050},hasTouch:true});contexts.push(context);
    const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
    await page.route('https://fonts.googleapis.com/**',r=>r.abort());
    await page.goto(base);await page.waitForFunction(()=>typeof socket!=='undefined'&&socket.connected&&cachedGameList);
    return page;
  }
  try {
    const host=await newPage(), guest=await newPage();
    assert.equal(await host.locator('#skullKingPanel').evaluate(e=>e.children.length),0);
    assert.equal(await host.locator('script[src*="games/skull_king.js"]').count(),0);
    assert.equal(await host.locator('script[src*="games/skull_king_hints.js"]').count(),0);
    await host.evaluate(()=>socket.emit('room:create',{name:'Skull King QA',game_type:'skull_king'}));
    await host.waitForFunction(()=>currentGameType==='skull_king'&&isGameAssetsLoaded('skull_king'));
    const hintDialog=host.locator('dialog.obg-hint-dialog');
    assert.equal(await host.locator('script[src*="games/skull_king_hints.js"]').count(),1);
    await host.evaluate(()=>setRoomControlsCollapsed(true));
    await host.locator('#skullKingHintBtn').click();
    assert.match(await hintDialog.textContent(),/尚未开局|not started/);
    await host.keyboard.press('Escape');
    assert.equal(await hintDialog.evaluate(element=>element.open),false);
    assert.equal(await host.locator('#skullKingHintBtn').evaluate(element=>element===document.activeElement),true);
    await host.evaluate(()=>setRoomControlsCollapsed(false));
    assert.equal(await host.locator('#skullKingConfigBox').isVisible(),true);
    await host.locator('#skullKingSchedule').selectOption('quick');
    const rid=await host.evaluate(()=>roomId);
    await guest.evaluate(rid=>socket.emit('room:join',{room_id:rid,name:'Second Captain'}),rid);
    await guest.waitForFunction(()=>currentGameType==='skull_king'&&isGameAssetsLoaded('skull_king'));
    await host.evaluate(()=>socket.emit('room:add_bot',{room_id:roomId}));
    await host.waitForFunction(()=>currentRoomState.players.length===3);
    assert.equal(await host.locator('#skullKingSchedule').inputValue(),'quick');
    for(const p of [host,guest]) await p.evaluate(()=>socket.emit('room:ready',{room_id:roomId,ready:true}));
    await host.waitForFunction(()=>!document.getElementById('startBtn').disabled);await host.locator('#startBtn').click();
    for(const p of [host,guest]) await p.waitForFunction(()=>lastGameStatePayload?.view.phase==='bidding');
    assert.equal(await host.evaluate(()=>lastGameStatePayload.view.cards_dealt),5);
    assert.equal(await host.locator('#skullKingConfigBox').isVisible(),false);
    await host.locator('#skullKingHintBtn').click();
    assert.equal(await hintDialog.locator('[data-hint-type="bid"]').count()>0,true);
    assert.equal(await host.evaluate(()=>lastGameStatePayload.view.players.find(player=>player.player_id===playerId).bid_locked),false);
    await host.keyboard.press('Escape');
    await host.locator('[data-bid="1"]').click();await host.locator('#skullKingConfirmBid').click();
    const hostPid=await host.evaluate(()=>playerId);
    await guest.waitForFunction(pid=>lastGameStatePayload.view.players.find(p=>p.player_id===pid).bid_locked,hostPid);
    assert.equal(await guest.evaluate(pid=>lastGameStatePayload.view.players.find(p=>p.player_id===pid).bid,hostPid),null);
    await host.locator('#skullKingHintBtn').click();
    assert.match(await hintDialog.textContent(),/已锁定|is locked/);
    assert.equal(await hintDialog.locator('[data-hint-type="bid"]').count(),0);
    await host.keyboard.press('Escape');
    await guest.locator('[data-bid="0"]').click();await guest.locator('#skullKingConfirmBid').click();
    await host.waitForFunction(()=>lastGameStatePayload.view.phase==='playing');
    // Play a complete round through two real browser sessions plus the server bot.
    for(let step=0;step<40;step++) {
      await host.waitForFunction(()=>lastGameStatePayload.view.phase!=='playing'||lastGameStatePayload.view.players.some(p=>p.player_id===lastGameStatePayload.view.current_turn&&!p.is_bot));
      const snapshot=await host.evaluate(()=>({phase:lastGameStatePayload.view.phase,turn:lastGameStatePayload.view.current_turn,revision:lastGameStatePayload.view.revision}));
      if(snapshot.phase==='round_review') break;
      if(snapshot.phase==='trick_review') {
        for(const p of [host,guest]) {
          await p.waitForFunction(()=>lastGameStatePayload.view.legal_actions.includes('next_trick'));
          await p.locator('#skullKingNext').click();
        }
        await host.waitForFunction(()=>lastGameStatePayload.view.phase!=='trick_review');
      } else {
        const p=snapshot.turn===hostPid?host:guest;
        await p.waitForFunction(()=>lastGameStatePayload.view.legal_actions.includes('play'));
        await playVisibleCard(p);
      }
      await host.waitForFunction(rev=>lastGameStatePayload.view.revision>rev,snapshot.revision);
    }
    assert.equal(await host.evaluate(()=>lastGameStatePayload.view.phase),'round_review');
    assert.equal(await host.locator('#skullKingRoundSummary').isVisible(),true);
    await host.locator('#skullKingNext').click();
    await host.waitForFunction(()=>lastGameStatePayload.view.ready.includes(playerId));
    assert.equal(await host.locator('#skullKingNext').isDisabled(),true);
    assert.equal(await guest.evaluate(()=>lastGameStatePayload.view.round_number),1);
    await guest.locator('#skullKingNext').click();
    await host.waitForFunction(()=>lastGameStatePayload.view.round_number===2&&lastGameStatePayload.view.phase==='bidding');
    const credentials=await host.evaluate(()=>({room:roomId,pid:playerId}));
    await host.reload();await host.waitForFunction(()=>isGameAssetsLoaded('skull_king')&&lastGameStatePayload?.view.round_number===2);
    assert.deepEqual(await host.evaluate(()=>({room:roomId,pid:playerId})),credentials);
    assert.equal(await host.locator('#skullKingHand button').count(),5);
    await guest.close();
    await host.waitForFunction(()=>currentRoomState.players.some(p=>p.name==='Second Captain'&&!p.connected));
    await host.waitForFunction(()=>lastGameStatePayload.view.players.filter(p=>p.is_bot).every(p=>p.bid_locked));
    await host.evaluate(()=>{window.skullKingTestActions=[];sendAction=a=>skullKingTestActions.push(a);setRoomControlsCollapsed(true);});
    await render(host,'playing');await bounds(host,'desktop');
    assert.match(await host.locator('.game-panel-title h2').textContent(), /Skull King/);
    assert.equal(await host.locator('#skullKingTrickCards .is-current').count(), 1);
    assert.equal(await host.locator('#skullKingTrickCards .skull-king-trick-target').count(), views.playing.players.length);
    await host.locator('#skullKingHintBtn').click();
    await hintDialog.locator('[data-obg-help-lang="en"]').click();
    assert.match(await hintDialog.textContent(),/Your turn.*Aim to duck/s);
    assert.equal(await hintDialog.locator('[data-obg-help-lang="en"]').getAttribute('aria-pressed'),'true');
    assert.deepEqual(await hintDialog.locator('.skull-king-hint-priority').allTextContents(),['1','2','3']);
    for(const [key,type] of [['bidding','bid'],['playing','play'],['waiting','observe'],['spectator','observe'],['trick_review','next_trick'],['round_review','next_round'],['ready','observe'],['final_review','confirm_results'],['finished','observe']]) {
      await render(host,key);
      assert.equal(await hintDialog.evaluate(element=>element.open),true);
      const types=await hintDialog.locator('[data-hint-type]').evaluateAll(elements=>elements.map(element=>element.dataset.hintType));
      assert(types.length>0&&types.every(value=>value===type), `${key} Hint only presents relevant actions`);
      await bounds(host,`${key} live Hint`);
    }
    await render(host,'playing');
    await host.evaluate(()=>socket.disconnect());
    await host.waitForFunction(()=>!socket.connected);
    assert.match(await hintDialog.locator('.skull-king-hint-notice').textContent(),/Disconnected/);
    await host.evaluate(()=>socket.connect());
    await host.waitForFunction(()=>socket.connected&&roomSessionReady);
    await host.waitForFunction(()=>lastGameStatePayload.view.game_token!== '');
    await render(host,'playing');
    if(!await hintDialog.evaluate(element=>element.open)) await host.locator('#skullKingHintBtn').click();
    await hintDialog.locator('[data-obg-help-lang="zh"]').click();
    assert.match(await hintDialog.textContent(),/轮到你|当前目标是避让/);
    await hintDialog.locator('.obg-help-close').click();
    // The dialog close event, which resets aria-expanded, is dispatched asynchronously.
    await host.waitForFunction(()=>document.getElementById('skullKingHintBtn').getAttribute('aria-expanded')==='false');
    assert.equal(await host.evaluate(()=>skullKingTestActions.length),0);
    await host.locator('#skullKingExplainBtn').click();
    await host.locator('#skullKingHintBtn').click();
    assert.equal(await host.locator('#skullKingExplainBtn').getAttribute('aria-pressed'),'false');
    assert.equal(await hintDialog.evaluate(element=>element.open),true);
    await host.keyboard.press('Escape');
    await host.locator('#skullKingPanel').screenshot({path:`${output}/desktop.png`});
    await host.locator('#skullKingHelpBtn').click();
    const help=host.locator('[data-obg-help-game="skull_king"]');
    await bounds(host,'desktop help');
    await help.locator('[data-obg-help-tab="quickstart"]').click();
    assert.match(await help.locator('.obg-help-content').textContent(),/一轮只有四步/);
    assert.equal(await help.locator('.sk-help-figure img').count(),3);
    assert.equal(await help.locator('.sk-help-legend').count(),3);
    await help.waitForFunction(()=>[...document.querySelectorAll('[data-obg-help-game="skull_king"] .sk-help-figure img')].every(image=>image.complete&&image.naturalWidth>0));
    await bounds(host,'desktop help quickstart');
    await help.locator('[data-obg-help-tab="cards"]').click();
    assert.match(await help.locator('.obg-help-content').textContent(),/美人鱼/);
    await help.locator('[data-obg-help-lang="en"]').click();
    assert.match(await help.locator('.obg-help-content').textContent(),/Mermaid/);
    await help.locator('[data-obg-help-lang="zh"]').click();
    await host.keyboard.press('Escape');assert.equal(await help.evaluate(element=>element.open),false);
    await host.locator('#skullKingExplainBtn').click();await host.locator('[data-card-id="skull_king_1"]').click();
    const explanation=host.locator('.obg-explain-dialog');
    assert.match(await explanation.textContent(),/美人鱼/);
    assert.equal(await host.evaluate(()=>skullKingTestActions.length),0);await host.keyboard.press('Escape');
    await render(host,'follow');
    assert.equal(await host.locator('[data-card-id="black_14"]').isDisabled(),true);
    await host.locator('#skullKingExplainBtn').click();await pointClick(host,host.locator('[data-card-id="black_14"]'));
    assert.match(await explanation.textContent(),/王牌/);await host.keyboard.press('Escape');
    await host.locator('#skullKingExplainBtn').click();
    await host.evaluate(()=>{window.skullKingProbeCount=0;const b=document.createElement('button');b.id='skullKingProbe';b.textContent='Probe';b.onclick=()=>skullKingProbeCount++;document.getElementById('skullKingPanel').append(b);});
    await host.locator('#skullKingProbe').click();assert.equal(await host.evaluate(()=>skullKingProbeCount),0);
    await host.keyboard.press('Escape');await host.locator('#skullKingProbe').evaluate(e=>e.remove());
    await render(host,'playing');
    await host.locator('[data-card-id="green_2"]').click();assert.equal(await host.locator('#skullKingSelection').isVisible(),true);
    assert.equal(await host.locator('#skullKingTooltip').isVisible(),false);
    assert.equal(await host.locator('#skullKingHand').evaluate(element=>element.inert),true);
    assert.equal(await host.locator('#skullKingPlay').evaluate(element=>element===document.activeElement),true);
    await host.locator('#skullKingHintBtn').click();
    await host.keyboard.press('Escape');
    assert.equal(await host.locator('#skullKingSelection').isVisible(),true);
    assert.equal(await host.locator('[data-card-id="green_2"]').getAttribute('aria-pressed'),'true');
    await host.locator('#skullKingPhase').click();assert.equal(await host.locator('#skullKingSelection').isVisible(),false);
    await host.locator('[data-card-id="green_2"]').click();await host.keyboard.press('Escape');assert.equal(await host.locator('#skullKingSelection').isVisible(),false);
    await host.locator('[data-card-id="tigress_1"]').click();assert.equal(await host.locator('#skullKingPlay').isVisible(),false);
    await host.locator('#skullKingEscape').click();assert.equal(await host.evaluate(()=>skullKingTestActions.at(-1).mode),'escape');
    await host.locator('#skullKingHintBtn').click();
    assert.match(await hintDialog.locator('.skull-king-hint-notice').textContent(),/正在确认|being confirmed/);
    await host.keyboard.press('Escape');
    await render(host,'playing');await host.keyboard.press('Escape');await host.locator('[data-card-id="tigress_1"]').click();await host.locator('#skullKingPirate').click();
    assert.equal(await host.evaluate(()=>skullKingTestActions.at(-1).mode),'pirate');
    for(const key of ['trick_review','round_review','final_review']) {
      await render(host,key);
      if(key==='trick_review') await host.locator('#skullKingPanel').screenshot({path:`${output}/trick-review.png`});
      await host.locator('#skullKingNext').click();
      assert.equal(await host.evaluate(()=>skullKingTestActions.at(-1).type),key==='final_review'?'confirm_results':key==='trick_review'?'next_trick':'next_round');
    }
    await render(host,'ready');assert.equal(await host.locator('#skullKingNext').isDisabled(),true);
    for(const width of [320,390,1024,1440]) {
      await host.setViewportSize({width,height:950});
      await host.waitForFunction(()=>document.getElementById('skullKingExplainBtn').parentElement.id==='mobileExplainSlot');
      for(const key of Object.keys(views)) {
        await render(host,key);await bounds(host,`${width} ${key}`);
        if(key==='one_card') assert((await host.locator('#skullKingHand button').first().boundingBox()).width<120);
      }
      await render(host,'playing');
      await host.evaluate(()=>window.scrollTo(0,0));
      const headerActions=await host.evaluate(()=>['gameReconnectBtn','skullKingHintBtn','skullKingHelpBtn'].map(id=>{
        const rectangle=document.getElementById(id).getBoundingClientRect();
        return {center:rectangle.y+rectangle.height/2,left:rectangle.x,right:rectangle.x+rectangle.width};
      }));
      assert(headerActions.every(action=>Math.abs(action.center-headerActions[0].center)<2), `${width} Hint, Help and Reconnect stay on one line`);
      assert(headerActions[1].right<=headerActions[2].left, `${width} Hint stays to the left of Help`);
      assert.match(await host.locator('#skullKingHintBtn').textContent(),/💡/);
      await host.screenshot({path:`${output}/viewport-${width}.png`});
      await host.locator('#skullKingPanel').screenshot({path:`${output}/playing-${width}.png`});
      await host.locator('[data-card-id="tigress_1"]').click();
      await bounds(host,`${width} selected`);
      const selection=await host.locator('#skullKingSelection').boundingBox();
      const hand=await host.locator('.skull-king-hand-stage').boundingBox();
      assert(selection.y>=hand.y-1&&selection.y+selection.height<=hand.y+hand.height+1);
      const selectedCard=await host.locator('[data-card-id="tigress_1"]').boundingBox();
      assert(Math.abs(selection.y-selectedCard.y)<2, `${width} confirmation stays with the selected row`);
      await host.locator('#skullKingPanel').screenshot({path:`${output}/selection-${width}.png`});
      await host.locator('#skullKingCancel').click();
      assert.equal(await host.locator('#skullKingHand').evaluate(element=>element.inert),false);
      assert.equal(await host.locator('[data-card-id="tigress_1"]').evaluate(element=>element===document.activeElement),true);
      await host.locator('#skullKingCrew > summary').click();
      assert.equal(await host.locator('#skullKingPlayers').isVisible(),false);
      assert.equal(await host.locator('#skullKingTrickCards .skull-king-trick-target').count(), views.playing.players.length);
      await render(host,'waiting');
      assert.equal(await host.locator('#skullKingCrew').evaluate(element=>element.open),false);
      await host.locator('#skullKingCrew > summary').click();
      assert.equal(await host.locator('#skullKingPlayers').isVisible(),true);
      await render(host,'max_hand');
      const lastCard=host.locator('#skullKingHand button:enabled').last();
      await lastCard.click();
      const lastCardBounds=await lastCard.boundingBox();
      const lastSelection=await host.locator('#skullKingSelection').boundingBox();
      assert(Math.abs(lastSelection.y-lastCardBounds.y)<2, `${width} last-row confirmation stays in place`);
      await bounds(host,`${width} last-row confirmation`);
      await host.keyboard.press('Escape');
      await render(host,'bidding');
      assert.equal(await host.locator('#skullKingTable').isVisible(),false);
      await host.locator('#skullKingPanel').screenshot({path:`${output}/bidding-${width}.png`});
      await render(host,'round_review');
      assert.equal(await host.locator('#skullKingHandBox').isVisible(),false);
      const resultBounds=await host.locator('#skullKingRoundSummary').boundingBox();
      const reviewBounds=await host.locator('#skullKingReview').boundingBox();
      assert(resultBounds.y>=reviewBounds.y+reviewBounds.height, `${width} scores follow the review controls`);
      await host.locator('#skullKingPanel').screenshot({path:`${output}/round-${width}.png`});
      await render(host,'finished');
      assert.match(await host.locator('#skullKingSummaryTitle').textContent(),/Final standings/);
      for(const row of views.finished.round_summary.players) {
        const card=host.locator('#skullKingScoreRows .skull-king-score-row').filter({hasText:views.finished.players.find(player=>player.player_id===row.player_id).name});
        assert.match(await card.textContent(),new RegExp(`= ${row.total_score}`));
      }
      await host.locator('#skullKingPanel').screenshot({path:`${output}/finished-${width}.png`});
      await host.locator('#skullKingHelpBtn').click();
      await bounds(host,`${width} help`);
      if(width===390) await help.screenshot({path:`${output}/help.png`});
      await help.locator('[data-obg-help-tab="quickstart"]').click();
      await help.waitForFunction(()=>[...document.querySelectorAll('[data-obg-help-game="skull_king"] .sk-help-figure img')].every(image=>image.complete&&image.naturalWidth>0));
      await bounds(host,`${width} help quickstart`);
      if(width===390) await help.screenshot({path:`${output}/help-quickstart.png`});
      await help.locator('[data-obg-help-tab="scoring"]').click();
      assert.equal(await help.locator('.sk-help-table').count(),2);
      assert.deepEqual(await help.locator('.sk-help-table').evaluateAll(tables=>tables.map(table=>table.querySelectorAll('thead th').length)),[2,2]);
      assert.deepEqual(await help.locator('.sk-help-table th, .sk-help-table td').evaluateAll(cells=>cells.filter(cell=>cell.scrollWidth>cell.clientWidth+1).map(cell=>cell.textContent.slice(0,20))),[],`${width} Help table cells fit`);
      await bounds(host,`${width} help scoring`);
      await host.keyboard.press('Escape');
      await render(host,'playing');
      if(width<=390) await host.locator('#skullKingHintBtn').tap();
      else await host.locator('#skullKingHintBtn').click();
      await bounds(host,`${width} Hint`);
      await hintDialog.screenshot({path:`${output}/hint-${width}.png`});
      await hintDialog.locator('[data-obg-help-lang="en"]').click();
      await bounds(host,`${width} English Hint`);
      // Chrome 159 lets focus stop once on <body> after the last element of a modal
      // dialog before it wraps, so allow that single stop but nothing behind the dialog.
      const focusStop=()=>host.evaluate(()=>{
        const active=document.activeElement;
        return {inside:Boolean(active?.closest?.('dialog.obg-hint-dialog')),body:active===document.body||active===document.documentElement};
      });
      for(const keys of [['Tab','Tab','Tab','Tab'],['Shift+Tab','Shift+Tab','Shift+Tab','Shift+Tab']]) {
        let insideStops=0, bodyStops=0;
        for(const key of keys) {
          await host.keyboard.press(key);
          const stop=await focusStop();
          assert(stop.inside||stop.body, `${width} ${key} must not focus the page behind the Hint`);
          if(stop.inside) insideStops++; else bodyStops++;
        }
        assert(bodyStops<=1&&insideStops>=3, `${width} ${keys[0]} keeps focus inside the Hint (inside ${insideStops}, body ${bodyStops})`);
      }
      const scrollPosition=await host.locator('dialog.obg-hint-dialog .obg-help-body').evaluate(element=>{
        element.scrollTop=element.scrollHeight;
        return element.scrollTop;
      });
      await render(host,'playing');
      assert.equal(await host.locator('dialog.obg-hint-dialog .obg-help-body').evaluate(element=>element.scrollTop),scrollPosition);
      await hintDialog.locator('[data-obg-help-lang="zh"]').click();
      await host.keyboard.press('Escape');
      assert.equal(await host.locator('#skullKingHintBtn').evaluate(element=>element===document.activeElement),true);
      await render(host,'bidding');
      await host.locator('[data-bid="0"]').click();
      await host.locator('#skullKingHintBtn').click();
      await bounds(host,`${width} bidding Hint`);
      await host.keyboard.press('Escape');
      assert.equal(await host.locator('[data-bid="0"]').getAttribute('aria-pressed'),'true');
    }
    await render(host,'max_hand');
    await host.locator('#skullKingHand button:enabled').last().click();
    for(const width of [320,390,1024,1440]) {
      await host.setViewportSize({width,height:950});
      await host.waitForFunction(()=>{
        const selected=document.querySelector('#skullKingHand .is-selected');
        return Math.abs(document.getElementById('skullKingSelection').offsetTop-selected.offsetTop)<2;
      });
      await bounds(host,`${width} resize with selected card`);
    }
    await host.keyboard.press('Escape');
    await host.setViewportSize({width:390,height:950});await render(host,'playing');
    await host.locator('[data-card-id="green_2"]').scrollIntoViewIfNeeded();
    const swipeCard=await host.locator('[data-card-id="green_2"]').boundingBox();
    const touchSession=await host.context().newCDPSession(host);
    const actionsBeforeSwipe=await host.evaluate(()=>skullKingTestActions.length);
    await touchSession.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:swipeCard.x+swipeCard.width/2,y:swipeCard.y+swipeCard.height/2}]});
    await touchSession.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:swipeCard.x+swipeCard.width/2,y:swipeCard.y+swipeCard.height/2-70}]});
    await touchSession.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    assert.equal(await host.locator('#skullKingSelection').isVisible(),false);
    assert.equal(await host.locator('#skullKingTooltip').isVisible(),false);
    assert.equal(await host.evaluate(()=>skullKingTestActions.length),actionsBeforeSwipe);
    await touchSession.detach();
    await host.locator('#skullKingRound').tap();assert.equal(await host.locator('#skullKingTooltip').isVisible(),true);
    await host.locator('#skullKingTrick').tap();assert.match(await host.locator('#skullKingTooltip').textContent(),/Trick/);
    await host.waitForTimeout(3200);assert.equal(await host.locator('#skullKingTooltip').isVisible(),false);
    await render(host,'waiting');await host.locator('#skullKingExplainBtn').tap();await pointClick(host,host.locator('#skullKingHand button').first(),true);
    assert.equal(await explanation.evaluate(element=>element.open),true);await host.keyboard.press('Escape');
    await render(host,'spectator');assert.equal(await host.locator('#skullKingHand button').count(),0);
    assert.equal(await host.locator('#skullKingHandBox').isVisible(),false);
    await render(host,'finished');assert.equal(await host.locator('#skullKingNext').isVisible(),false);
    await host.locator('#skullKingPanel').screenshot({path:`${output}/finished.png`});
    await host.locator('#skullKingHintBtn').click();
    await host.mouse.click(2,2);
    assert.equal(await hintDialog.evaluate(element=>element.open),false);
    await host.locator('#skullKingHintBtn').click();
    await host.evaluate(()=>showSkullKingHeaderActions(false));
    assert.equal(await hintDialog.evaluate(element=>element.open),false);
    assert.deepEqual(errors,[]);console.log('Skull King: live multiplayer, bots, reconnect, ranked Hint, controls, Help/Explain, touch tips and responsive bounds passed.');
  } finally {for(const c of contexts)await c.close();await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
