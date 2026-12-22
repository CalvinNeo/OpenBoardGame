// Browser acceptance for Gloomhaven: a real multiplayer round plus every
// rendered phase at 1440/1024/390/320, with overflow, Help/Hint/Explain,
// in-place map confirmation, touch tips and narration history.
// ROOM_TEST_URL, PLAYWRIGHT_MODULE and PYTHON may point to local installations.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const base=process.env.ROOM_TEST_URL||'http://127.0.0.1:8141';
const output=process.env.GLOOMHAVEN_UI_OUT||'tmp/gloomhaven-ui';fs.mkdirSync(output,{recursive:true});
const widths=[1440,1024,390,320];
const views=JSON.parse(execFileSync(process.env.PYTHON||'python3',['-c',`
import copy,json
from tests.test_gloomhaven import make_state,force_turn,act,bot_step
from game.gloomhaven import GloomhavenGame as G,_hurt,_reveal,_condition,_end_round
v={}
s=make_state(1,start=False);v['setup']=G.get_public_view(s,'p0')
s=make_state(1);s['player_meta']['p0']['name']='VeryLongUnbrokenMercenaryNameToCheckEveryContainer'
v['planning']=G.get_public_view(s,'p0');v['spectator']=G.get_public_view(s,'visitor')
h=force_turn(s,cards=['brute_1','brute_2']);h['pos']=[1,1]
v['acting']=G.get_public_view(s,'p0')
a=copy.deepcopy(s);act(a,'p0','half',hero_id='h1',card='brute_1',half='top',basic=False);v['attacking']=G.get_public_view(a,'p0')
act(s,'p0','half',hero_id='h1',card='brute_2',half='bottom',basic=False)
v['moving']=G.get_public_view(s,'p0')
a=copy.deepcopy(s);_reveal(a);v['revealed']=G.get_public_view(a,'p0')
a=copy.deepcopy(s);_hurt(a,a['heroes']['h1'],4,'强盗守卫');v['damage']=G.get_public_view(a,'p0')
s=make_state(1);h=force_turn(s);h['plan']={'rest':True};h['discard']=h['hand'][:4];del h['hand'][:4]
v['long_rest']=G.get_public_view(s,'p0')
s=make_state(2)
while s['phase']!='round_review':bot_step(s)
v['review']=G.get_public_view(s,'p0')
act(s,'p0','short_rest',hero_id='h1');v['short_rest']=G.get_public_view(s,'p0')
while s['phase']!='scenario_review':bot_step(s)
v['victory']=G.get_public_view(s,'p0')
s=make_state(4)
for h in s['heroes'].values():
 for condition in ('poison','wound','disarm','immobilize','stun','muddle','strengthen'):_condition(h,condition)
v['conditions']=G.get_public_view(s,'p0')
s=make_state(1,scenario=3)
while not s['game_over']:bot_step(s)
v['finished']=G.get_public_view(s,'p0')
s=make_state(2,scenario=3)
for m in s['monsters'].values():m['dead']=True
_end_round(s);v['final_review']=G.get_public_view(s,'p0')
# Agent mode: narration scroll, history and the city-lord advice strip.
s=make_state(1);s['mode']='agent'
s['narration']=[{'id':1,'round':1,'kind':'intro','text':'酒馆的门在你们身后合上，火把的光在潮湿的石墙上摇晃。','source':'agent'},
                {'id':2,'round':1,'kind':'reveal','text':'门后传来甲胄碰撞的声音，第二个房间的敌人围了上来。','source':'builtin'}]
a=G.get_public_view(s,'p0');hint=a['hint']
a['guide']={'key':hint['key'],'headline':{'zh':'城主建议：先选一张带移动的牌，再配一张攻击牌。','en':'City lord: take one movement card and one attack card.'},
            'steps':[{'zh':'最近的敌人在两格之外，先靠近再出手。','en':'The nearest enemy is two spaces away, so close in first.'}],
            'reason':{'zh':'拉开距离能避免被两个敌人同时攻击。','en':'Keeping distance avoids two enemies attacking at once.'},
            'label':hint.get('label'),'action':hint.get('action')}
v['agent']=a
print(json.dumps(v,ensure_ascii=False))
`],{encoding:'utf8',env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}}));
async function bounds(page,label){
 const result=await page.evaluate(()=>{
  const bad=[...document.querySelectorAll('#gloomhavenPanel *,#gloomhavenDialog *,.obg-help-dialog[open] *,#gloomhavenHeaderActions *,#mobileExplainSlot button,#gloomhavenConfigBox *')].filter(el=>{
   if(!el.checkVisibility())return false;
   // The shared shell reparents Room Control into open dialogs; only this game's own room card counts.
   if(el.closest('#roomControlsPanel')&&!el.closest('#gloomhavenConfigBox')&&!el.matches('#mobileExplainSlot button'))return false;
   const r=el.getBoundingClientRect(),s=getComputedStyle(el);
   return r.width>0&&r.height>0&&(r.left < -1||r.right>innerWidth+1||(el instanceof HTMLElement&&el.clientWidth&&el.scrollWidth>el.clientWidth+1&&!['hidden','auto','scroll'].includes(s.overflowX)));
  }).map(el=>`${el.id||el.className.baseVal||el.className}: ${el.textContent.slice(0,55)} ${el.clientWidth}/${el.scrollWidth} at ${el.getBoundingClientRect().left}`);
  return {width:innerWidth,scroll:document.documentElement.scrollWidth,bad};
 });
 assert(result.scroll<=result.width,`${label}: page overflow ${JSON.stringify(result)}`);
 assert.deepEqual(result.bad,[],`${label}: container overflow`);
}
async function render(page,key){
 await page.evaluate(v=>{window.gloomhavenFixtureRevision=(window.gloomhavenFixtureRevision||10000)+1;lastGameStatePayload={room_id:roomId,game_type:'gloomhaven',view:{...v,revision:gloomhavenFixtureRevision}};renderGloomhavenGameState(lastGameStatePayload);},views[key]);
}
async function pointClick(page,locator,touch=false){await locator.scrollIntoViewIfNeeded();const r=await locator.boundingBox();if(touch)await page.touchscreen.tap(r.x+r.width/2,r.y+r.height/2);else await page.mouse.click(r.x+r.width/2,r.y+r.height/2);}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 const errors=[],contexts=[];
 async function newPage(width=1440){const ctx=await browser.newContext({viewport:{width,height:1000},hasTouch:true});contexts.push(ctx);const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));await page.route('https://fonts.googleapis.com/**',r=>r.abort());await page.goto(base);await page.waitForFunction(()=>typeof socket!=='undefined'&&socket.connected&&cachedGameList);return page;}
 try{
  const host=await newPage(),guest=await newPage();
  assert.equal(await host.locator('#gloomhavenPanel').evaluate(e=>e.children.length),0);
  assert.equal(await host.locator('script[src*="games/gloomhaven.js"]').count(),0);
  await host.evaluate(()=>socket.emit('room:create',{name:'Gloomhaven QA',game_type:'gloomhaven',config:{seed:141,difficulty:0}}));
  await host.waitForFunction(()=>currentGameType==='gloomhaven'&&isGameAssetsLoaded('gloomhaven'));
  // The mode lives in the room's configuration card while the room is a lobby.
  await host.waitForFunction(()=>!document.getElementById('gloomhavenConfigBox').classList.contains('hidden'));
  assert.equal(await host.locator('#gloomhavenModeSelect').inputValue(),'classic');
  // Picking Agent mode turns the room's Agent on; picking Classic turns it off again.
  await host.evaluate(()=>{const s=document.getElementById('gloomhavenModeSelect');s.value='agent';s.dispatchEvent(new Event('change',{bubbles:true}));});
  await host.waitForFunction(()=>currentRoomState?.agent?.enabled===true);
  assert.equal(await host.locator('#gloomhavenModeSelect').inputValue(),'agent');
  assert.match(await host.locator('#gloomhavenModeHint').innerText(),/Agent mode/);
  assert.deepEqual(await host.evaluate(()=>window.getGloomhavenConfig()),{mode:'agent'});
  await host.evaluate(()=>{const s=document.getElementById('gloomhavenModeSelect');s.value='classic';s.dispatchEvent(new Event('change',{bubbles:true}));});
  await host.waitForFunction(()=>currentRoomState?.agent?.enabled===false);
  assert.equal(await host.locator('#gloomhavenModeSelect').inputValue(),'classic');
  assert.deepEqual(await host.evaluate(()=>window.getGloomhavenConfig()),{mode:'classic'});
  // The shared shell may dock the Explain button into its own slot, so the
  // header order is checked for Hint and Help only (and per width below).
  assert.deepEqual(await host.locator('#gloomhavenHeaderActions button').evaluateAll(b=>b.map(x=>x.id).filter(id=>id!=='gloomhavenExplainBtn')),['gloomhavenHintBtn','gloomhavenHelpBtn']);
  assert.equal(await host.locator('#gloomhavenExplainBtn').count(),1);
  const rid=await host.evaluate(()=>roomId);
  await guest.evaluate(rid=>socket.emit('room:join',{room_id:rid,name:'Second mercenary'}),rid);
  await guest.waitForFunction(()=>currentGameType==='gloomhaven'&&isGameAssetsLoaded('gloomhaven'));
  await host.evaluate(()=>socket.emit('room:add_bot',{room_id:roomId}));
  await host.waitForFunction(()=>currentRoomState.players.length===3);
  for(const p of [host,guest])await p.evaluate(()=>socket.emit('room:ready',{room_id:roomId,ready:true}));
  // Room Control is docked and collapsed by default, so the shared starter is invoked directly.
  await host.waitForFunction(()=>!document.getElementById('startBtn').disabled);
  await host.evaluate(()=>emitRoomStart());
  await host.waitForFunction(()=>lastGameStatePayload?.view.phase==='setup');
  await host.waitForFunction(()=>document.getElementById('gloomhavenConfigBox').classList.contains('hidden'));
  await host.locator('#gloomhavenReady').click();await host.waitForFunction(()=>lastGameStatePayload.view.ready.includes(playerId));
  await guest.locator('#gloomhavenReady').click();await host.waitForFunction(()=>lastGameStatePayload?.view.phase==='planning');
  for(const p of [host,guest]){
   await p.locator('#gloomhavenHand .gh-card').nth(0).click();await p.locator('#gloomhavenHand .gh-card').nth(1).click();
   await p.locator('#gloomhavenActions button').filter({hasText:'Commit'}).click();
   await p.waitForFunction(()=>lastGameStatePayload.view.phase!=='planning'||lastGameStatePayload.view.heroes.some(h=>h.owner===playerId&&h.planned));
  }
  await host.waitForFunction(()=>lastGameStatePayload.view.phase==='acting');
  // Resolve a real round, including the server bot, monster attacks and damage choices.
  for(let i=0;i<45;i++){
   await host.waitForFunction(()=>lastGameStatePayload.view.phase!=='acting'||(lastGameStatePayload.view.current_turn&&lastGameStatePayload.view.players.some(p=>p.player_id===lastGameStatePayload.view.current_turn&&!p.is_bot)));
   const snap=await host.evaluate(()=>({phase:lastGameStatePayload.view.phase,owner:lastGameStatePayload.view.current_turn,rev:lastGameStatePayload.view.revision}));
   if(snap.phase!=='acting')break;
   const p=await host.evaluate(()=>playerId)===snap.owner?host:guest;
   await p.waitForFunction(()=>lastGameStatePayload.view.options.some(o=>o.type==='damage'||o.type==='end_turn'));
   const damage=await p.evaluate(()=>!!lastGameStatePayload.view.damage);
   await p.locator('#gloomhavenActions button').filter({hasText:damage?'Take ':'End Turn'}).first().click();
   await host.waitForFunction(rev=>lastGameStatePayload.view.revision>rev,snap.rev);
  }
  await host.waitForFunction(()=>lastGameStatePayload.view.phase==='round_review');
  assert(await host.locator('.gh-report-group.is-yours').count()>0);
  await host.locator('#gloomhavenNext').click();await host.waitForFunction(()=>lastGameStatePayload.view.ready.includes(playerId));
  assert.equal(await host.locator('#gloomhavenNext').isDisabled(),true);
  assert.equal(await guest.evaluate(()=>lastGameStatePayload.view.round),1);
  await guest.locator('#gloomhavenNext').click();await host.waitForFunction(()=>lastGameStatePayload.view.round===2);
  const credentials=await host.evaluate(()=>({room:roomId,pid:playerId}));
  await host.reload();await host.waitForFunction(()=>isGameAssetsLoaded('gloomhaven')&&lastGameStatePayload?.view.round===2);
  assert.deepEqual(await host.evaluate(()=>({room:roomId,pid:playerId})),credentials);
  await guest.close();
  // The real room is waiting for the human plans. sendAction is captured for UI fixtures.
  await host.evaluate(()=>{socket.off("game:state");socket.off("room:state");window.gloomhavenTestActions=[];sendAction=a=>gloomhavenTestActions.push(a);setRoomControlsCollapsed(true);});
  const lastAction=()=>host.evaluate(()=>gloomhavenTestActions.at(-1));
  await render(host,'planning');
  await host.locator('#gloomhavenHand .gh-card').nth(0).click();await host.locator('.gh-top').click({position:{x:2,y:2}});assert.equal(await host.locator('.gh-card.is-selected').count(),0);
  await host.locator('#gloomhavenHand .gh-card').nth(0).click();await host.keyboard.press('Escape');assert.equal(await host.locator('.gh-card.is-selected').count(),0);
  await host.locator('#gloomhavenHand .gh-card').nth(0).click();await host.locator('#gloomhavenHand .gh-card').nth(1).click();await host.locator('#gloomhavenActions button').filter({hasText:'Commit'}).click();
  assert.equal((await lastAction()).type,'plan');
  // Moving and targeting are confirmed in place on the map, not in an action panel.
  await render(host,'moving');
  await host.locator('.gh-hex.is-reachable').first().click();
  const confirm=host.locator('#gloomhavenMap .gh-confirm');
  assert.equal(await confirm.isVisible(),true);
  const inside=await host.evaluate(()=>{const host=document.getElementById('gloomhavenMap').getBoundingClientRect(),box=document.querySelector('#gloomhavenMap .gh-confirm').getBoundingClientRect();return box.left>=host.left-1&&box.right<=host.right+1&&box.top>=host.top-1&&box.bottom<=host.bottom+1;});
  assert.equal(inside,true,'confirmation popover must stay inside the map');
  await confirm.locator('button').filter({hasText:'Move'}).click();assert.equal((await lastAction()).type,'move');
  assert.equal(await confirm.count(),0);
  await render(host,'acting');await host.locator('#gloomhavenHand [data-card-id="brute_1"] .gh-half-buttons button').first().click();
  assert.equal((await lastAction()).type,'half');
  await render(host,'attacking');
  assert.equal(await host.locator('#gloomhavenActions button').filter({hasText:'强盗守卫'}).count(),0,'targets must not be listed in an action panel');
  const at=await host.evaluate(()=>{const v=lastGameStatePayload.view;const o=v.options.find(x=>x.type==='target');const u=[...v.heroes,...v.monsters].find(x=>x.id===o.target);return {q:u.pos[0],r:u.pos[1]};});
  await host.locator(`.gh-hex[data-q="${at.q}"][data-r="${at.r}"]`).click();
  await host.locator('#gloomhavenMap .gh-confirm button').filter({hasText:/^(Attack|Heal)$/}).click();
  assert.equal((await lastAction()).type,'target');
  await render(host,'damage');await host.locator('#gloomhavenHand .gh-card').first().click();await host.locator('#gloomhavenActions button').filter({hasText:'Lose & Prevent'}).click();
  assert.equal((await lastAction()).cards.length,1);
  await render(host,'short_rest');assert.equal(await host.locator('#gloomhavenNext').isDisabled(),true);await host.locator('#gloomhavenRestOptions button').filter({hasText:'Accept'}).click();
  assert.equal((await lastAction()).type,'rest_accept');
  await render(host,'long_rest');await host.locator('#gloomhavenHand button').filter({hasText:'Lose & Rest'}).first().click();
  assert.equal((await lastAction()).type,'rest_lose');
  // A finished expedition waits on the review panel until every player confirms it.
  await render(host,'final_review');
  assert.match(await host.locator('#gloomhavenNext').innerText(),/Confirm results/);
  assert.match(await host.locator('#gloomhavenReadyCount').innerText(),/0 \/ 2 confirmed/);
  assert.equal(await host.locator('.gh-final-row').count(),1);
  assert.equal(await host.locator('.gh-score').count(),2);
  await host.locator('#gloomhavenNext').click();assert.equal((await lastAction()).type,'confirm_end');
  await host.locator('#gloomhavenExplainBtn').click();await pointClick(host,host.locator('#gloomhavenNext'));
  const reviewExplain=host.locator('dialog.obg-explain-dialog[open]');assert.equal(await reviewExplain.isVisible(),true);assert.match(await reviewExplain.innerText(),/回顾区/);await host.keyboard.press('Escape');
  // Hint: shared dialog, bilingual, with a Do-it button that performs a legal action.
  await render(host,'planning');
  await host.locator('#gloomhavenHintBtn').click();
  const hint=host.locator('dialog.obg-hint-dialog[open]');
  assert.equal(await hint.isVisible(),true);
  assert.equal(await hint.locator('[data-gh-hint-apply]').count(),1);
  await bounds(host,'hint desktop');await host.keyboard.press('Escape');
  assert.equal(await hint.count(),0);
  const before=await host.evaluate(()=>gloomhavenTestActions.length);
  await host.locator('#gloomhavenHintBtn').click();await hint.locator('[data-gh-hint-apply]').click();
  assert.equal(await host.evaluate(()=>gloomhavenTestActions.length),before+1);
  // Help and Explain use the shared dialogs.
  await render(host,'planning');
  await host.locator('#gloomhavenHelpBtn').click();assert.equal(await host.locator('dialog.obg-help-dialog[open]').isVisible(),true);await bounds(host,'help desktop');await host.keyboard.press('Escape');
  assert.equal(await host.locator('dialog.obg-help-dialog[open]').count(),0);
  await host.locator('#gloomhavenExplainBtn').click();await pointClick(host,host.locator('#gloomhavenActions button').filter({hasText:'Long Rest'}));
  assert.equal(await host.locator('dialog.obg-explain-dialog[open]').isVisible(),true);assert.equal(await host.locator('#gloomhavenExplainBtn').getAttribute('aria-pressed'),'false');await host.keyboard.press('Escape');
  // Explain swallows the click on controls it explains instead of running them.
  const count=await host.evaluate(()=>gloomhavenTestActions.length);
  await host.locator('#gloomhavenExplainBtn').click();await host.evaluate(()=>document.getElementById('gloomhavenHeroTabs').querySelector('button').removeAttribute('data-gh-explain'));
  await pointClick(host,host.locator('#gloomhavenHeroTabs button').first());assert.equal(await host.evaluate(()=>gloomhavenTestActions.length),count);await host.keyboard.press('Escape');
  // Agent mode shows the narration scroll, its history dialog and the advice strip.
  await render(host,'agent');
  assert.equal(await host.locator('#gloomhavenNarration').isVisible(),true);
  assert.equal(await host.locator('#gloomhavenModeBadge').isVisible(),true);
  assert.equal(await host.locator('#gloomhavenGuide').isVisible(),true);
  assert.match(await host.locator('#gloomhavenNarrationText').innerText(),/门后传来/);
  await host.locator('#gloomhavenNarrationMore').click();assert.equal(await host.locator('#gloomhavenDialog').evaluate(e=>e.open),true);
  assert.equal(await host.locator('.gh-narration-item').count(),2);await host.keyboard.press('Escape');
  assert.equal(await host.locator('#gloomhavenDialog').evaluate(e=>e.open),false);
  // Every rendered phase at every acceptance width.
  let mapHeights={};
  for(const width of widths){
   await host.setViewportSize({width,height:1000});
   for(const key of Object.keys(views)){
    await render(host,key);
    if(width<720&&key!=='setup')await host.locator('#gloomhavenRooms button').filter({hasText:'Room 1'}).click();
    await bounds(host,`${width}/${key}`);
    await host.mouse.move(0,0);await host.evaluate(()=>document.activeElement?.blur());
    if(['setup','planning','acting','agent','damage','review','final_review','finished'].includes(key)){
     if(['agent','review','final_review'].includes(key))await host.waitForTimeout(650);
     await host.locator('#gloomhavenPanel').screenshot({path:`${output}/${width}-${key}.png`});
    }
    if(key==='planning'){
     mapHeights[width]=await host.locator('#gloomhavenMap svg').evaluate(e=>Math.round(e.getBoundingClientRect().height));
     await host.evaluate(()=>scrollTo(0,0));
     const line=await host.evaluate(()=>{const ids=['gloomhavenHintBtn','gloomhavenHelpBtn','gameReconnectBtn'];const rects=ids.map(id=>document.getElementById(id).getBoundingClientRect());const mid=rects.map(r=>r.top+r.height/2);return {ok:rects.every(r=>r.width>0&&r.height>0)&&mid.every(m=>Math.abs(m-mid[0])<8)&&rects[0].left<rects[1].left,mid:mid.map(m=>Math.round(m)),left:rects.map(r=>Math.round(r.left))};});
     assert.equal(line.ok,true,`Hint/Help/Reconnect must share one line at ${width}: ${JSON.stringify(line)}`);
    }
   }
  }
  await render(host,'finished');assert(!/m[12]_\d/.test(await host.locator('#gloomhavenLastAttack').innerText()),'defeated monster lost its name');
  assert.equal(await host.locator('#gloomhavenNext').isHidden(),true,'confirmed game must not offer the review button');
  await render(host,'planning');await host.locator('#gloomhavenHelpBtn').click();await bounds(host,'320/help');
  await host.locator('dialog.obg-help-dialog[open]').screenshot({path:`${output}/320-help.png`});await host.keyboard.press('Escape');
  await host.locator('#gloomhavenHintBtn').click();await bounds(host,'320/hint');await host.keyboard.press('Escape');
  await render(host,'agent');await host.locator('#gloomhavenNarrationMore').click();await bounds(host,'320/narration history');await host.keyboard.press('Escape');
  // Touch tips appear for three seconds; interactive elements never show them on click.
  await render(host,'planning');
  await pointClick(host,host.locator('#gloomhavenHeroes .gh-stats [data-gh-tip]').first(),true);
  assert.equal(await host.locator('#gloomhavenTooltip').isVisible(),true);await host.waitForTimeout(3200);assert.equal(await host.locator('#gloomhavenTooltip').isVisible(),false);
  // Selecting a card must not jump the page or the hand.
  await render(host,'planning');await host.locator('#gloomhavenHand').scrollIntoViewIfNeeded();
  const y=await host.evaluate(()=>Math.round(scrollY));
  await host.locator('#gloomhavenHand .gh-card').nth(1).click();assert(Math.abs(await host.evaluate(()=>Math.round(scrollY))-y)<5,'card selection resets scroll');
  assert.equal(await host.locator('#roomControlsPanel').evaluate(e=>e.classList.contains('gh-your-turn')),true);
  assert.deepEqual(errors,[]);
  console.log(`Gloomhaven browser checks passed: real multiplayer + bot round, barrier, reconnect; ${Object.keys(views).length*widths.length} layouts at ${widths.join('/')}; Hint/Help/Explain, in-place map confirm, touch tips, narration history. Map heights: ${JSON.stringify(mapHeights)}. Screenshots: ${output}`);
 }finally{for(const c of contexts)await c.close();await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
