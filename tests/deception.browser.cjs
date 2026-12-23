// ROOM_TEST_URL and PLAYWRIGHT_MODULE may point to an existing local setup.
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8774';
const output = 'tmp/deception-qa';
fs.mkdirSync(output, {recursive:true});
(async () => {
  const browser = await chromium.launch({channel:'chrome',headless:true});
  const pages = [], errors = [];
  async function newPage(mobile=false) {
    const context = await browser.newContext({viewport:{width:mobile?390:1440,height:960},isMobile:mobile,hasTouch:mobile});
    const p = await context.newPage(); pages.push(p);
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('https://fonts.googleapis.com/**',r=>r.abort());
    await p.goto(base); await p.waitForFunction(()=>typeof socket!=='undefined'&&socket.connected&&cachedGameList);
    return p;
  }
  const view = p=>p.evaluate(()=>lastGameStatePayload.view);
  async function phase(p,value) {await p.waitForFunction(v=>lastGameStatePayload?.view.phase===v,value);}
  async function revision(p,previous) {await p.waitForFunction(v=>lastGameStatePayload.view.revision>v,previous);}
  async function layout(p,label) {
    // Let a pending viewport resize land first, so transient floating tips are dismissed.
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const result=await p.evaluate(()=>{
      const bad=[...document.querySelectorAll('#deceptionPanel *')].filter(n=>{
        const r=n.getBoundingClientRect(); if(!r.width||!r.height||n.classList.contains('deception-sr-only')||n.closest('details:not([open])')&&!n.matches('summary'))return false;
        // Children inside vertically scrolled lists may be offscreen vertically, never horizontally.
        return r.right>innerWidth+1||r.left< -1||(n.clientWidth>0&&n.scrollWidth>n.clientWidth+2);
      }).map(n=>{const r=n.getBoundingClientRect();return{id:n.id||n.className,left:Math.round(r.left),right:Math.round(r.right),top:Math.round(r.top),cw:n.clientWidth,sw:n.scrollWidth,text:(n.textContent||'').slice(0,40)};});
      return {page:document.documentElement.scrollWidth>innerWidth+1,bad};
    });
    await p.evaluate(()=>window.scrollTo(0,0));
    await p.screenshot({path:`${output}/${label}.png`,fullPage:true});
    assert.deepEqual(result,{page:false,bad:[]},label+': '+JSON.stringify(result));
  }
  async function create(participants,advanced=false) {
    const host=participants[0];
    await host.evaluate(()=>socket.emit('room:create',{name:'Detective A',game_type:'deception'}));
    await host.waitForFunction(()=>roomSessionReady&&isGameAssetsLoaded('deception'));
    const room=await host.evaluate(()=>roomId);
    for(let i=1;i<participants.length;i++){
      await participants[i].evaluate(({room_id,i})=>socket.emit('room:join',{room_id,name:`Detective ${i}`}),{room_id:room,i});
      await participants[i].waitForFunction(()=>roomSessionReady&&isGameAssetsLoaded('deception'));
    }
    if(advanced){await host.locator('#deceptionWitness').check();assert(await host.locator('#deceptionAccomplice').isChecked());}
    for(const p of participants)await p.evaluate(()=>socket.emit('room:ready',{room_id:roomId,ready:true}));
    // Room Controls is a docked popover now and starts collapsed; open it to reach Start.
    await host.evaluate(()=>setRoomControlsCollapsed(false));
    await host.waitForFunction(()=>!document.getElementById('startBtn').disabled);
    await host.locator('#startBtn').click();
    await host.evaluate(()=>setRoomControlsCollapsed(true));
    for(const p of participants)await phase(p,'crime');
    const roles={},ids={};
    for(const p of participants){const v=await view(p); roles[v.private.role] ||= p;ids[v.you]=p;}
    return {roles,ids,room};
  }
  async function chooseCrime(murderer){
    const v=await view(murderer),own=v.players.find(p=>p.player_id===v.you);
    await murderer.locator(`[data-card="${own.means[0].id}"]`).click();
    assert(await murderer.locator('.deception-pair-confirm button').first().isDisabled());
    await murderer.locator(`[data-card="${own.clues[0].id}"]`).click();
    await murderer.locator('.deception-pair-confirm button').filter({hasText:'Confirm'}).click();
    await phase(murderer,'scene_setup');
    return {player_id:v.you,means_id:own.means[0].id,clue_id:own.clues[0].id};
  }
  // On phones only the active suspect's cards are expanded, so open the right tab first.
  async function showSuspect(p,pid){
    const tabs=p.locator('#deceptionTabs');
    if(await tabs.isVisible()) await tabs.locator(`[data-deception-explain="tab:${pid}"]`).click();
  }
  async function markers(forensic){
    await forensic.locator('#deceptionLocationChoices button').first().click();
    await forensic.locator('#deceptionDraft button').filter({hasText:'Confirm'}).click();
    await phase(forensic,'evidence');
    for(let i=0;i<6;i++){
      await forensic.locator('.deception-scene-toggle').nth(i).click();
      await forensic.locator('.deception-options button').first().click();
      const old=(await view(forensic)).revision;
      await forensic.locator('#deceptionDraft button').filter({hasText:'Confirm'}).click();
      await revision(forensic,old);
    }
    await phase(forensic,'discussion');
  }
  try {
    for(let i=0;i<4;i++)await newPage(i===1);
    assert.equal(await pages[0].locator('#deceptionPanel').evaluate(n=>n.children.length),0);
    let game=await create(pages), {roles,ids}=game;
    const initialRole=(await view(pages[1])).private.role;
    await pages[1].reload(); await phase(pages[1],'crime');
    await pages[1].waitForFunction(()=>isGameAssetsLoaded('deception'));
    assert.equal((await view(pages[1])).private.role,initialRole);
    const p=pages[0];
    await p.locator('#deceptionHelpBtn').click();assert(await p.locator('.obg-help-dialog').first().evaluate(n=>n.open));
    await p.keyboard.press('Escape');assert.equal(await p.locator('.obg-help-dialog').first().evaluate(n=>n.open),false);
    await p.locator('#deceptionExplainBtn').click();
    const disabled=await p.locator('#deceptionSend').boundingBox();await p.mouse.click(disabled.x+disabled.width/2,disabled.y+disabled.height/2);
    assert(await p.locator('.obg-explain-dialog').first().evaluate(n=>n.open),'disabled button can be explained');
    await p.keyboard.press('Escape');
    await p.evaluate(()=>{window.deceptionQAClicks=0;const b=document.createElement('button');b.id='deceptionQAUnknown';b.textContent='QA';b.onclick=()=>window.deceptionQAClicks++;document.getElementById('deceptionPanel').append(b);});
    await p.locator('#deceptionExplainBtn').click();await p.locator('#deceptionQAUnknown').click();
    assert.equal(await p.evaluate(()=>window.deceptionQAClicks),0);
    await p.locator("#deceptionQAUnknown").focus(); await p.keyboard.press("Enter");
    assert.equal(await p.evaluate(()=>window.deceptionQAClicks),0,"Explain also blocks keyboard activation");
    await p.keyboard.press('Escape');await p.locator('#deceptionQAUnknown').evaluate(n=>n.remove());
    const mv = await view(roles.murderer), mh = mv.players.find(q=>q.player_id===mv.you);
    await roles.murderer.locator(`[data-card="${mh.means[0].id}"]`).click();
    await roles.murderer.keyboard.press('Escape');
    assert.equal(await roles.murderer.locator('.deception-pair-confirm').count(),0,'Esc cancels draft');
    await roles.murderer.locator(`[data-card="${mh.means[0].id}"]`).click();
    await roles.murderer.locator('#deceptionStatus').click();
    assert.equal(await roles.murderer.locator('.deception-pair-confirm').count(),0,'blank area cancels draft');
    const solution=await chooseCrime(roles.murderer);await markers(roles.forensic);
    for(const width of [1440,390,320]){await p.setViewportSize({width,height:960});await layout(p,`evidence-${width}`);}
    await p.setViewportSize({width:1440,height:960});
    const chatPlayer=roles.investigator;
    await chatPlayer.locator('#deceptionDiscussion').evaluate(n=>n.open=true);
    await chatPlayer.locator('#deceptionChatInput').fill('<b>My clue</b>');await chatPlayer.locator('#deceptionSend').click();
    await roles.forensic.waitForFunction(()=>document.getElementById('deceptionMessages').textContent.includes('<b>My clue</b>'));
    assert.equal(await roles.forensic.locator('#deceptionMessages b').count(),0,'chat is text, not HTML');
    assert(await roles.forensic.locator('#deceptionSend').isDisabled());
    // Quick tags fill the discussion box; colours follow the owning seat.
    await chatPlayer.setViewportSize({width:1440,height:960});
    await chatPlayer.waitForFunction(()=>document.getElementById('deceptionTags').parentElement.id==='deceptionDiscussion');
    const trayState=await chatPlayer.evaluate(()=>{const t=document.getElementById('deceptionTags');return{hidden:t.classList.contains('hidden'),parent:t.parentElement.id,position:getComputedStyle(t).position,handle:getComputedStyle(document.getElementById('deceptionTagsToggle')).display,cats:t.querySelectorAll('.deception-tag-cat').length};});
    assert.deepEqual(trayState,{hidden:false,parent:'deceptionDiscussion',position:'static',handle:'none',cats:4});
    await chatPlayer.locator('#deceptionChatInput').fill('');
    await chatPlayer.locator('[data-tag-cat="players"]').click();
    const playerTag=await chatPlayer.evaluate(()=>document.querySelector('#deceptionTagsList .deception-tag').dataset.insert);
    await chatPlayer.locator('#deceptionTagsList .deception-tag').first().click();
    assert.equal(await chatPlayer.locator('#deceptionChatInput').inputValue(),playerTag,'player tag fills the input');
    await chatPlayer.locator('[data-tag-cat="means"]').click();
    const meansTag=await chatPlayer.evaluate(()=>document.querySelector('#deceptionTagsList .deception-tag').dataset.insert);
    await chatPlayer.locator('#deceptionTagsList .deception-tag').first().click();
    assert.equal(await chatPlayer.locator('#deceptionChatInput').inputValue(),`${playerTag} ${meansTag}`,'tags append in order');
    const tints=await chatPlayer.evaluate(()=>[...document.querySelectorAll('#deceptionTagsList .deception-tag')].map(n=>n.style.background));
    assert.ok(new Set(tints).size>=2,'means tags carry per-seat colours');
    await chatPlayer.locator('[data-tag-cat="scene"]').click();
    assert.equal(await chatPlayer.locator('#deceptionTagsList .deception-tag').count(),6,'one tag per placed marker');
    const sceneTag=await chatPlayer.evaluate(()=>document.querySelector('#deceptionTagsList .deception-tag').dataset.insert);
    const tagDraft=`${playerTag} ${meansTag} ${sceneTag}`;
    await chatPlayer.locator('#deceptionTagsList .deception-tag').first().click();
    assert.equal(await chatPlayer.locator('#deceptionChatInput').inputValue(),tagDraft);
    await chatPlayer.locator('#deceptionSend').click();
    await chatPlayer.waitForFunction(t=>document.getElementById('deceptionMessages').textContent.includes(t),tagDraft);
    await chatPlayer.locator('#deceptionExplainBtn').click();
    const tagBox=await chatPlayer.locator('#deceptionTagsList .deception-tag').first().boundingBox();
    await chatPlayer.mouse.click(tagBox.x+tagBox.width/2,tagBox.y+tagBox.height/2);
    assert(await chatPlayer.locator('.obg-explain-dialog').first().evaluate(n=>n.open),'tags can be explained');
    assert(/快捷词条|Quick tags/.test(await chatPlayer.locator('.obg-explain-text').first().textContent()));
    await chatPlayer.keyboard.press('Escape');
    assert.equal(await chatPlayer.locator('#deceptionChatInput').inputValue(),'','Explain blocks tag insertion');
    assert.equal(await roles.forensic.locator('#deceptionTags').evaluate(n=>n.classList.contains('hidden')),true,'forensic cannot talk, so no tags');
    // Phones dock the tray at the bottom as a drawer.
    await chatPlayer.setViewportSize({width:390,height:960});
    await chatPlayer.waitForFunction(()=>document.getElementById('deceptionTags').parentElement.id==='deceptionPanel');
    const dockClosed=await chatPlayer.evaluate(()=>{const t=document.getElementById('deceptionTags'),r=t.getBoundingClientRect();return{parent:t.parentElement.id,position:getComputedStyle(t).position,bottom:r.bottom,innerHeight,open:t.classList.contains('is-open'),body:getComputedStyle(document.getElementById('deceptionTagsBody')).display,height:r.height};});
    assert.deepEqual({parent:dockClosed.parent,position:dockClosed.position,open:dockClosed.open,body:dockClosed.body},{parent:'deceptionPanel',position:'fixed',open:false,body:'none'});
    assert.ok(Math.abs(dockClosed.bottom-dockClosed.innerHeight)<=1,'dock sits on the bottom edge');
    assert.ok(dockClosed.height<=60,'collapsed dock is a slim bar');
    await chatPlayer.locator('#deceptionTagsToggle').click();
    const dockOpen=await chatPlayer.evaluate(()=>{const t=document.getElementById('deceptionTags'),r=t.getBoundingClientRect(),p=document.getElementById('deceptionPanel');return{open:t.classList.contains('is-open'),body:getComputedStyle(document.getElementById('deceptionTagsBody')).display,height:r.height,dock:p.style.getPropertyValue('--dc-dock'),pad:getComputedStyle(p).paddingBottom};});
    assert.deepEqual({open:dockOpen.open,body:dockOpen.body},{open:true,body:'grid'});
    assert.ok(dockOpen.height>100,'open drawer shows the tags');
    assert.equal(dockOpen.pad,dockOpen.dock,'panel reserves the dock height');
    const reveal=await chatPlayer.evaluate(()=>{const f=document.getElementById('deceptionChatForm').getBoundingClientRect(),t=document.getElementById('deceptionTags').getBoundingClientRect();return{formBottom:f.bottom,formTop:f.top,trayTop:t.top};});
    assert.ok(reveal.formTop<reveal.trayTop&&reveal.formBottom<=reveal.trayTop+1,'message box stays above the open drawer');
    await chatPlayer.locator('#deceptionChatInput').fill('');
    await chatPlayer.locator('#deceptionTagsList .deception-tag').first().click();
    assert.equal(await chatPlayer.locator('#deceptionChatInput').inputValue(),sceneTag,'mobile dock tag fills the input');
    // Long names and a full 12-seat table must not overflow, drawer open or closed.
    const crowdedLive=await view(chatPlayer);
    while(crowdedLive.players.length<12){const clone=structuredClone(crowdedLive.players.find(q=>q.means.length));clone.player_id='qt'+crowdedLive.players.length;clone.name='VeryLongUnbrokenDetectiveName'.repeat(3)+'特长名字';crowdedLive.players.push(clone);}
    await chatPlayer.evaluate(v=>renderDeceptionGameState({room_id:roomId,view:v}),crowdedLive);
    await chatPlayer.locator('[data-tag-cat="means"]').click();
    for(const width of [390,320]){
      await chatPlayer.setViewportSize({width,height:960});
      await chatPlayer.waitForFunction(()=>document.getElementById('deceptionTags').parentElement.id==='deceptionPanel');
      if(!(await chatPlayer.locator('#deceptionTags').evaluate(n=>n.classList.contains('is-open')))) await chatPlayer.locator('#deceptionTagsToggle').click();
      assert.equal(await chatPlayer.locator('#deceptionTags').evaluate(n=>n.classList.contains('is-open')),true);
      await layout(chatPlayer,`tags-dock-open-${width}`);
      await chatPlayer.locator('#deceptionTagsToggle').click();
      assert.equal(await chatPlayer.locator('#deceptionTags').evaluate(n=>n.classList.contains('is-open')),false);
      await layout(chatPlayer,`tags-dock-closed-${width}`);
    }
    await chatPlayer.setViewportSize({width:1440,height:960});
    await chatPlayer.waitForFunction(()=>document.getElementById('deceptionTags').parentElement.id==='deceptionDiscussion');
    await layout(chatPlayer,'tags-crowded-1440');
    await chatPlayer.setViewportSize({width:1024,height:960});
    await layout(chatPlayer,'tags-crowded-1024');
    await chatPlayer.evaluate(()=>renderDeceptionGameState(lastGameStatePayload));
    await chatPlayer.setViewportSize({width:1024,height:960});
    await chatPlayer.waitForFunction(()=>document.getElementById('deceptionTags').parentElement.id==='deceptionDiscussion');
    await layout(chatPlayer,'tags-1024');
    await chatPlayer.setViewportSize({width:1440,height:960});
    const wrong=(await view(chatPlayer)).players.find(q=>q.player_id===solution.player_id).clues[1].id;
    await showSuspect(chatPlayer,solution.player_id);
    await chatPlayer.locator(`[data-card="${solution.means_id}"]`).click();await chatPlayer.locator(`[data-card="${wrong}"]`).click();
    await chatPlayer.locator('.deception-pair-confirm button').filter({hasText:'Confirm'}).click();
    await chatPlayer.waitForFunction(()=>!lastGameStatePayload.view.legal_actions.includes('accuse'));
    assert.equal((await view(chatPlayer)).accusations[0].correct,false);
    assert((await chatPlayer.locator('#deceptionVerdict').textContent()).includes('不正确'));
    assert(await chatPlayer.locator('#deceptionVerdict').isVisible());
    for(let round=1;round<=3;round++){
      await roles.forensic.locator('#deceptionPresent').click();await phase(roles.forensic,'presentation');
      for(const pid of (await view(roles.forensic)).presentation_order){
        const speaker=ids[pid];await speaker.waitForFunction(pid=>lastGameStatePayload.view.current_turn===pid,pid);
        await speaker.locator('#deceptionFinish').click();
      }
      if(round===3)break;
      for(const q of pages)await phase(q,'round_review');
      await layout(p,`review-round-${round}`);
      for(const q of pages.slice(0,-1))await q.locator('#deceptionNext').click();
      await p.waitForFunction(()=>lastGameStatePayload.view.next_round_ready.length===3);
      assert.equal((await view(p)).round,round);
      await pages[pages.length-1].locator('#deceptionNext').click();
      await roles.forensic.waitForFunction(r=>lastGameStatePayload.view.round===r,round+1);
      await roles.forensic.locator('.deception-replace-targets button').first().click();
      await roles.forensic.locator('#deceptionReplacement .deception-options button').first().click();
      await roles.forensic.locator('#deceptionDraft button').filter({hasText:'Confirm'}).click();
      await phase(roles.forensic,'discussion');
      assert.equal((await view(roles.forensic)).discarded_scenes.length,round);
    }
    for(const q of pages)await phase(q,'game_over');
    assert.equal((await view(p)).end_reason,'three_rounds');await layout(p,'game-over-desktop');
    assert.equal(await p.locator('#deceptionTags').evaluate(n=>n.classList.contains('hidden')),true,'no tags after the case closes');
    await p.setViewportSize({width:320,height:960});await layout(p,'game-over-320');
    for(const q of pages){await q.evaluate(()=>setRoomControlsCollapsed(false));await q.locator('#leaveBtn').click();await q.locator('#leaveConfirmBtn').click();await q.waitForFunction(()=>!currentRoomState);}
    await newPage();await newPage();
    game=await create(pages,true);roles=game.roles;ids=game.ids;
    const answer=await chooseCrime(roles.murderer), accuser=roles.investigator;
    await phase(accuser,'scene_setup');
    await showSuspect(accuser,answer.player_id);
    await accuser.locator(`[data-card="${answer.means_id}"]`).click();await accuser.locator(`[data-card="${answer.clue_id}"]`).click();
    await accuser.locator('.deception-pair-confirm button').filter({hasText:'Confirm'}).click();
    await phase(roles.murderer,'reversal');
    const witnessId=(await view(roles.witness)).you;
    await roles.murderer.locator(`[data-player="${witnessId}"] .deception-witness-button`).click();
    await roles.murderer.locator('.deception-pair-confirm button').filter({hasText:'Confirm'}).click();
    await phase(roles.murderer,'game_over');assert.equal((await view(roles.murderer)).end_reason,'witness_found');
    await roles.murderer.setViewportSize({width:1440,height:960});await layout(roles.murderer,'witness-reversal');
    // Touch tips replace previous content and expire; long names and max 12-player views fit.
    const mobile=pages[1]; await mobile.setViewportSize({width:390,height:960});
    // The mobile Room Controls drawer makes the page inert while it is open.
    await mobile.evaluate(()=>setRoomControlsCollapsed(true));
    await mobile.locator('#deceptionRound').tap();assert(await mobile.locator('#deceptionTooltip').isVisible());
    await mobile.locator('#deceptionBadgeCount').tap();assert((await mobile.locator('#deceptionTooltip').textContent()).includes('警徽'));
    await mobile.waitForFunction(()=>document.getElementById('deceptionTooltip').classList.contains('hidden'),null,{timeout:4500});
    const crowded=await view(mobile);
    while(crowded.players.length<12){const clone=structuredClone(crowded.players.find(q=>q.means.length));clone.player_id='qa'+crowded.players.length;clone.name='VeryLongUnbrokenDetectiveName'.repeat(3)+'特长名字';crowded.players.push(clone);}
    await mobile.evaluate(v=>renderDeceptionGameState({room_id:roomId,view:v}),crowded);
    for(const width of [390,320,1440]){await mobile.setViewportSize({width,height:960});await layout(mobile,`twelve-long-names-${width}`);}
    assert.deepEqual(errors,[]);
    console.log('PASS: real 4-player three-round game, 6-player witness reversal, privacy/reload, confirmations, Help/Explain, disabled controls, touch tips, safe chat, and 1440/390/320px layouts.');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
