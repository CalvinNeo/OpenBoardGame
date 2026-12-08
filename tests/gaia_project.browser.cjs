// Run against uvicorn; override ROOM_TEST_URL, PLAYWRIGHT_MODULE, PYTHON as needed.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8767';
const output = 'build/gaia-project-ui';
fs.mkdirSync(output, { recursive: true });
const views = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', `
import json
from game.gaia_project import GaiaProjectGame as G, _actor
players=[dict(player_id=c, name=n, seat=i) for i,(c,n) in enumerate([('a','Ada Lovelace'),('b','Bot Taklons'),('c','Carmen'),('d','Dmitri')])]
s=G.init_game({'seed': 7}, players)
v={'choose_faction':G.get_public_view(s,'a'),'choose_faction_waiting':G.get_public_view(s,'b')}
s['player_meta']['b']['is_bot']=True
for pid,f in zip(s['seat_order'],['terrans','taklons','xenos','ivits']):
    assert G.apply_action(s,pid,{'type':'choose_faction','faction':f})[1] is None
v.update(faction=G.get_public_view(s,'a'),placement=G.get_public_view(s,_actor(s)),placement_waiting=G.get_public_view(s,'b'))
steps=0
while not s['game_over'] and steps<600:
    pid=_actor(s)
    if s['pending'] and s['pending'][0]['kind']=='leech' and 'leech' not in v:
        v['leech']=G.get_public_view(s,pid)
        v['leech_waiting']=G.get_public_view(s,next(other for other in s['seat_order'] if other != pid))
    if s['round']==6 and s['phase']=='action' and 'last_pass' not in v and any(option['action']['type']=='pass' for option in G.get_public_view(s,pid)['options']):
        v['last_pass']=G.get_public_view(s,pid)
    if s['phase']=='booster' and 'booster' not in v:
        v['booster']=G.get_public_view(s,pid)
        v['booster_waiting']=G.get_public_view(s,'a')
    if s['phase']=='income' and 'income' not in v:
        v['income']=G.get_public_view(s,pid)
        v['income_waiting']=G.get_public_view(s,next(other for other in s['seat_order'] if other != pid))
        v['income_spectator']=G.get_public_view(s,'spectator')
    if s['phase']=='round_end':
        if 'round_end' not in v:
            v['round_end']=G.get_public_view(s,'a')
            v['round_end_spectator']=G.get_public_view(s,'spectator')
            import copy
            ready=copy.deepcopy(s)
            assert G.apply_action(ready,'a',{'type':'next_round'})[1] is None
            v['round_end_ready']=G.get_public_view(ready,'a')
        for p in s['seat_order']:
            if p not in s['ready']:
                G.apply_action(s,p,{'type':'next_round'})
        steps+=1
        continue
    if s['phase']=='action' and s['main_done'] and 'end_turn' not in v:
        v['end_turn']=G.get_public_view(s,pid)
    a=G.bot_move(s,pid)
    if a is None: break
    err=G.apply_action(s,pid,a)[1]
    assert err is None,(a,err)
    steps+=1
    if s['round']==2 and s['phase']=='action' and 'action' not in v and s['current_turn']=='a' and not s['pending']:
        v['action']=G.get_public_view(s,'a')
        v['waiting']=G.get_public_view(s,'c')
    if s['round']==4 and s['phase']=='action' and 'late' not in v and s['current_turn']=='a' and not s['pending']:
        v['late']=G.get_public_view(s,'a')
v['over']=G.get_public_view(s,'a')
public=G.init_game({'seed': 7}, players[:2])
for pid,faction in [('a','terrans'),('b','xenos')]:
    assert G.apply_action(public,pid,{'type':'choose_faction','faction':faction})[1] is None
while public['phase'] != 'action':
    pid=_actor(public)
    assert G.apply_action(public,pid,G.bot_move(public,pid))[1] is None
public['players']['a'].update(ore=10,credits=20,knowledge=5,qic=10,power=[2,4,10])
public['players']['a']['federations']=[dict(token='ore',green=True,source='board'),dict(token='points',green=False,source='board')]
v['public']=G.get_public_view(public,'a')
v['public_spectator']=G.get_public_view(public,'spectator')
import copy
special=copy.deepcopy(public)
special['players']['a']['techs']=['power_action']
v['special']=G.get_public_view(special,'a')
empty=copy.deepcopy(public)
empty['players']['a'].update(credits=0,ore=0,knowledge=0,qic=0,power=[0,0,0])
v['zero_resources']=G.get_public_view(empty,'a')
technology=copy.deepcopy(public)
technology['players']['a']['techs']=list(technology['tech_market'])[:2]
technology['players']['a']['research']={track:4 for track in technology['players']['a']['research']}
technology['pending']=[dict(kind='tech',player_id='a')]
v['technology_choice']=G.get_public_view(technology,'a')
gaia=copy.deepcopy(public)
gaia['players']['a']['research']['gaia']=1
gaia['players']['a']['gaiaformers']=1
v['gaia_payment']=G.get_public_view(gaia,'a')
public['used_power']=['terraform_1']
public['players']['a'].update(power=[0,0,0],qic=0)
v['public_disabled']=G.get_public_view(public,'a')
from tests.test_gaia_project import position
for faction in ('hadsch_hallas','nevlas','bal_taks','taklons'):
    faction_state=position((faction,'xenos'))
    faction_state['board']['0:0']['buildings']['a']='institute'
    faction_state['players']['a']['gaiaformers']=1
    v['free_'+faction]=G.get_public_view(faction_state,'a')
print(json.dumps(v))
`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));

async function bounds(page, label) {
  const result = await page.evaluate(() => {
    const bad = [...document.querySelectorAll('#gaiaProjectPanel *')].filter(el => {
      if (el.closest('svg')) return false;
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (!r.width || !r.height) return false;
      if (el.closest('.gaia-round-tile') && el.closest('.gaia-rounds').scrollWidth > el.closest('.gaia-rounds').clientWidth) return false;
      if (r.left < -1 || r.right > innerWidth + 1) return true;
      return el.clientWidth && el.scrollWidth > el.clientWidth + 1 && !['hidden', 'auto', 'scroll'].includes(style.overflowX);
    }).map(el => `${el.tagName}.${el.className}: ${el.textContent.slice(0, 50)} right=${Math.round(el.getBoundingClientRect().right)} client=${el.clientWidth} scroll=${el.scrollWidth}`);
    return { width: innerWidth, scroll: document.documentElement.scrollWidth, bad };
  });
  assert(result.scroll <= result.width, `${label}: page overflow ${JSON.stringify(result)}`);
  assert.deepEqual(result.bad, [], `${label}: container overflow`);
}
async function render(page, key, tab) {
  await page.evaluate(([view, tab]) => {
    currentGameType = 'gaia_project';
    setGamePanelVisibility('gaia_project');
    renderGaiaProjectGameState({room_id: roomId, state_version: Math.random(), view});
    if (tab) {
      const target = document.querySelector(`[data-gaia-tab="${tab}"]`);
      if (!target.classList.contains('active')) target.click();
    }
  }, [views[key], tab || '']);
}
async function checkOverlay(page, selector, label) {
  const overlay = page.locator(selector);
  assert.equal(await overlay.count(),1,`${label}: one overlay`);
  assert.equal(await overlay.evaluate(element => {
    const container = element.parentElement;
    const anchor = container.firstElementChild;
    const target = anchor.getBoundingClientRect();
    const cover = element.getBoundingClientRect();
    return container.classList.contains('gaia-inline-choice') && anchor.inert && getComputedStyle(element).backgroundColor.endsWith('0.9)') && cover.left <= target.left+1 && cover.right >= target.right-1 && cover.top <= target.top+1 && cover.bottom >= target.bottom-1;
  }),true,`${label}: translucent overlay covers the inert selected item`);
}
async function checkFreeActionColumns(page, width) {
  const layout = await page.locator('.gaia-free-actions .gaia-options').evaluate(element => {
    const style = getComputedStyle(element);
    const gap = parseFloat(style.columnGap);
    const expected = innerWidth <= 760 ? 2 : Math.max(1,Math.min(element.children.length,Math.floor((element.clientWidth+gap)/(180+gap))));
    const cards = [...element.children].slice(0,3).map(card => {
      const rect = card.getBoundingClientRect();
      return {left:rect.left,top:rect.top,right:rect.right,bottom:rect.bottom,width:rect.width};
    });
    return {columns:style.gridTemplateColumns.split(' ').length,expected,cards};
  });
  assert.equal(layout.columns,layout.expected,`${width}: free action column count`);
  if (width <= 760) {
    assert(Math.abs(layout.cards[0].top-layout.cards[1].top)<1,`${width}: two free actions share a row`);
    assert(Math.abs(layout.cards[0].width-layout.cards[1].width)<1,`${width}: equal-width free action columns`);
    assert(layout.cards[0].right<layout.cards[1].left,`${width}: free action columns do not overlap`);
    assert(Math.abs(layout.cards[0].left-layout.cards[2].left)<1 && layout.cards[2].top>=layout.cards[0].bottom,`${width}: third free action starts the next row`);
  }
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true });
  const errors = [];
  try {
    const context = await browser.newContext({viewport: {width: 1440, height: 1000}});
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.goto(base);
    await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
    await page.evaluate(() => socket.emit('room:create', {name: 'Gaia QA', game_type: 'gaia_project'}));
    await page.waitForFunction(() => currentGameType === 'gaia_project' && isGameAssetsLoaded('gaia_project'));
    await page.evaluate(() => { window.gaiaTestActions = []; sendAction = action => gaiaTestActions.push(action); });

    for (const width of [1440, 1024, 390, 320]) {
      await page.setViewportSize({width, height: width > 600 ? 1000 : 844});
      await page.evaluate(() => { if (typeof setRoomControlsCollapsed === 'function') setRoomControlsCollapsed(true); });
      await page.waitForFunction(() => !document.body.classList.contains('room-controls-drawer-open'));
      await render(page,'round_end','galaxy');
      assert.equal(await page.locator('.gaia-dashboard + .gaia-round-review').count(),1);
      assert.equal(await page.locator('.gaia-round-review-players>div').count(),views.round_end.players.length);
      await bounds(page,`${width} round review`);
      await page.locator('#gaiaProjectPanel').screenshot({path:`${output}/${width}-round-review.png`});
      await page.locator('.gaia-round-review [data-gaia-option]').click();
      assert.deepEqual(await page.evaluate(() => gaiaTestActions.pop()),{type:'next_round'});
      assert.equal(await page.locator('.gaia-confirm,.gaia-modal').count(),0);
      await render(page,'round_end_ready','actions');
      assert.equal(await page.locator('.gaia-round-review [data-gaia-option],.gaia-actions-page [data-gaia-option]').count(),0);
      assert.match(await page.locator('.gaia-round-review').textContent(),/已确认/);
      assert.doesNotMatch(await page.locator('.gaia-actions-page').textContent(),/轮回顾|Next Round|ready/);
      await render(page,'round_end_spectator','galaxy');
      assert.equal(await page.locator('.gaia-round-review [data-gaia-option]').count(),0);
      assert.match(await page.locator('.gaia-round-review').textContent(),/Spectating/);
      await render(page,'income','galaxy');
      assert.equal(await page.locator('.gaia-dashboard + .gaia-income-prompt').count(),1);
      assert.equal(await page.locator('.gaia-income-prompt [data-gaia-option]').count(),views.income.options.filter(option=>option.action.type==='income').length);
      await bounds(page,`${width} income prompt`);
      await page.locator('#gaiaProjectPanel').screenshot({path:`${output}/${width}-income-phase.png`});
      const incomeIndex=views.income.options.findIndex(option=>option.action.type==='income');
      await page.locator(`.gaia-income-prompt [data-gaia-option="${incomeIndex}"]`).click();
      assert.deepEqual(await page.evaluate(() => gaiaTestActions.pop()),views.income.options[incomeIndex].action);
      assert.equal(await page.locator('.gaia-confirm,.gaia-modal').count(),0);
      await render(page,'income_waiting','actions');
      assert.equal(await page.locator('.gaia-income-prompt [data-gaia-option],.gaia-actions-page [data-gaia-option]').count(),0);
      assert.match(await page.locator('.gaia-income-prompt').textContent(),/等待/);
      await render(page,'income_spectator','galaxy');
      assert.equal(await page.locator('.gaia-income-prompt [data-gaia-option]').count(),0);
      await render(page,'action','galaxy');
      assert.equal(await page.locator('.gaia-round-review,.gaia-income-prompt').count(),0);
      await render(page,'choose_faction','galaxy');
      assert.equal(await page.locator('.gaia-faction-dialog').count(),1);
      assert.equal(await page.locator('.gaia-tabs [data-gaia-tab="actions"]').count(),1);
      const factionIndex = Number(await page.locator('[data-gaia-faction-option]').first().getAttribute('data-gaia-faction-option'));
      await page.locator('[data-gaia-faction-option]').first().click();
      assert.equal(await page.evaluate(() => gaiaTestActions.length),0);
      assert.equal(await page.locator('.gaia-faction-preview .gaia-current-resource').count(),4);
      await checkOverlay(page,'.gaia-faction-preview','faction');
      await page.locator('[data-gaia-cancel-faction]').click();
      assert.equal(await page.locator('.gaia-inline-overlay').count(),0);
      await page.locator('[data-gaia-faction-option]').first().click();
      await page.locator('.gaia-faction-dialog .gaia-dialog').screenshot({path:`${output}/${width}-faction-dialog.png`});
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.gaia-faction-dialog').count(),0);
      await page.locator('[data-gaia-command="choose-faction"]').click();
      await page.locator('[data-gaia-confirm-faction]').click();
      assert.deepEqual(await page.evaluate(() => gaiaTestActions.pop()),views.choose_faction.options[factionIndex].action);
      await render(page,'choose_faction_waiting','galaxy');
      assert.equal(await page.locator('.gaia-faction-dialog,[data-gaia-command="choose-faction"]').count(),0);
      await render(page,'placement','galaxy');
      assert.equal(await page.locator('.gaia-tabs [data-gaia-tab="actions"]').count(),1);
      assert.equal(await page.locator('.gaia-status').evaluate(element => element.textContent.includes('Your turn')),false);
      assert.equal(await page.locator('.gaia-log-button').textContent(),'Log');
      if (width <= 760) {
        const phase = await page.locator('.gaia-phase').boundingBox();
        const controls = await page.locator('.gaia-status-controls').boundingBox();
        assert(controls.x >= phase.x+phase.width && Math.abs(controls.y+controls.height/2-phase.y-phase.height/2)<1);
        assert.equal(await page.locator('.gaia-status-controls button:disabled').count(),2);
      }
      await page.locator('.gaia-tabs [data-gaia-tab="actions"]').click();
      assert.equal(await page.locator('.gaia-public-action').count(),10);
      assert.equal(await page.locator('.gaia-free-action:disabled').count(),9);
      await render(page,'placement','actions');
      assert.equal(await page.locator('.gaia-tabs [data-gaia-tab="actions"].active').count(),1);
      await page.locator('.gaia-tabs [data-gaia-tab="galaxy"]').click();
      assert.match(await page.locator('.gaia-placement-guide').textContent(),/高亮母星/);
      await bounds(page,`${width} setup galaxy`);
      await page.locator('#gaiaProjectPanel').screenshot({path:`${output}/${width}-setup-galaxy.png`});
      await render(page,'placement_waiting','galaxy');
      assert.match(await page.locator('.gaia-placement-guide').textContent(),/等待.*放置起始建筑/);
      assert.equal(await page.locator('.gaia-hex.available').count(),0);
      await render(page,'special','actions');
      const specialIndex = views.special.options.findIndex(option => option.category === 'special');
      assert.equal(await page.locator('.gaia-public-board + .gaia-auxiliary-actions .gaia-special-actions').count(),1);
      await page.locator(`.gaia-special-actions [data-gaia-option="${specialIndex}"]`).click();
      await checkOverlay(page,'.gaia-special-actions .gaia-inline-overlay','special action');
      await page.locator('[data-gaia-command="confirm"]').click();
      assert.deepEqual(await page.evaluate(() => gaiaTestActions.pop()),views.special.options[specialIndex].action);
      await render(page,'zero_resources','actions');
      assert.deepEqual(await page.locator('.gaia-dashboard-resources b').allTextContents(),['0','0','0','0']);
      assert.equal(await page.locator('.gaia-public-board + .gaia-auxiliary-actions .gaia-free-actions').count(),1);
      assert.equal(await page.locator('.gaia-free-action:disabled').count(),9);
      assert.equal(await page.locator('.gaia-free-action[data-gaia-option]').count(),0);
      await page.locator('#gaiaProjectExplainBtn').click();
      const disabledFree = page.locator('[data-gaia-free-action="power_ore"]');
      await disabledFree.scrollIntoViewIfNeeded();
      const disabledFreeBounds = await disabledFree.boundingBox();
      await page.mouse.click(disabledFreeBounds.x+disabledFreeBounds.width/2,disabledFreeBounds.y+disabledFreeBounds.height/2);
      assert.match(await page.locator('.gaia-dialog-body').textContent(),/资源不足/);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(600);
      assert.equal(await page.evaluate(() => gaiaTestActions.length),0);
      for (const faction of ['hadsch_hallas','nevlas','bal_taks','taklons']) {
        await render(page,'free_'+faction,'actions');
        assert.deepEqual(await page.locator('[data-gaia-free-action]').evaluateAll(elements=>elements.map(element=>element.dataset.gaiaFreeAction)),views['free_'+faction].free_actions.map(status=>status.id));
        await checkFreeActionColumns(page,width);
        await bounds(page,`${width} ${faction} free catalog`);
      }
      await render(page,'zero_resources','actions');
      await checkFreeActionColumns(page,width);
      await bounds(page,`${width} zero resources`);
      await page.locator('#gaiaProjectPanel').screenshot({path:`${output}/${width}-zero-resources.png`});
      await render(page,'public','actions');
      await checkFreeActionColumns(page,width);
      await page.locator('.gaia-free-actions').screenshot({path:`${output}/${width}-free-actions-grid.png`});
      const conversionIndex = views.public.options.findIndex(option => option.action.type === 'convert' && option.max_count > 1);
      const conversion = page.locator(`.gaia-free-actions [data-gaia-option="${conversionIndex}"]`);
      await conversion.click();
      await checkOverlay(page,'.gaia-free-actions .gaia-inline-overlay','free conversion');
      await checkFreeActionColumns(page,width);
      await page.locator('#gaiaActionCount').fill('0');
      await page.locator('[data-gaia-command="confirm"]').click();
      assert.equal(await page.evaluate(() => gaiaTestActions.length),0);
      await page.locator('#gaiaActionCount').fill('2');
      await page.locator('[data-gaia-command="cancel"]').click();
      assert.equal(await page.locator('.gaia-inline-overlay').count(),0);
      await conversion.click();
      await page.locator('#gaiaActionCount').fill('2');
      await bounds(page,`${width} conversion overlay`);
      await page.locator('.gaia-free-actions .gaia-inline-choice').screenshot({path:`${output}/${width}-free-confirm.png`});
      await page.locator('.gaia-free-actions').screenshot({path:`${output}/${width}-free-actions-grid-confirm.png`});
      await page.locator('[data-gaia-command="confirm"]').click();
      assert.deepEqual(await page.evaluate(() => gaiaTestActions.pop()),{...views.public.options[conversionIndex].action,count:2});
      await render(page,'gaia_payment','galaxy');
      const gaiaIndex = views.gaia_payment.options.findIndex(option => option.action.type === 'gaiaform');
      assert(gaiaIndex >= 0);
      const gaiaOption = views.gaia_payment.options[gaiaIndex];
      await page.locator(`[data-gaia-hex="${gaiaOption.action.hex}"]`).evaluate(element => element.dispatchEvent(new MouseEvent('click',{bubbles:true})));
      await page.locator(`.gaia-modal [data-gaia-option="${gaiaIndex}"]`).click();
      await checkOverlay(page,'.gaia-modal .gaia-inline-overlay','Gaia payment');
      const tokenPayment = await page.locator('.gaia-modal [data-gaia-payment]').evaluateAll(elements => elements.map(element => Number(element.value)));
      await page.locator('.gaia-modal [data-gaia-payment="0"]').fill('-1');
      await page.locator('.gaia-modal [data-gaia-command="confirm"]').click();
      assert.equal(await page.evaluate(() => gaiaTestActions.length),0);
      await page.locator('.gaia-modal [data-gaia-payment="0"]').fill(String(tokenPayment[0]));
      await page.locator('.gaia-dialog').screenshot({path:`${output}/${width}-gaia-payment.png`});
      await page.locator('.gaia-modal [data-gaia-command="confirm"]').click();
      assert.deepEqual(await page.evaluate(() => gaiaTestActions.pop()),{...gaiaOption.action,power_tokens:tokenPayment,brain:false});
      await render(page,'technology_choice','research');
      assert.equal(await page.locator('.gaia-research .gaia-tech.standard').count(),6);
      assert.equal(await page.locator('.gaia-research .gaia-tech.advanced').count(),6);
      const basicChoice = views.technology_choice.options.findIndex(option => option.action.type === 'choose_tech' && !option.action.cover);
      await page.locator(`.gaia-tech[data-gaia-option="${basicChoice}"]`).click();
      await checkOverlay(page,'.gaia-inline-overlay','standard technology');
      await page.locator('.gaia-inline-choice').screenshot({path:`${output}/${width}-technology-confirm.png`});
      assert.equal(await page.locator('.gaia-tabs [data-gaia-tab="research"].active').count(),1);
      await page.locator('[data-gaia-command="confirm"]').click();
      assert.deepEqual(await page.evaluate(() => gaiaTestActions.pop()),views.technology_choice.options[basicChoice].action);
      const advanced = page.locator('[data-gaia-tech-tile]').first();
      const advancedTile = await advanced.getAttribute('data-gaia-tech-tile');
      await advanced.locator('strong').click();
      const cover = page.locator('.gaia-modal [data-gaia-option]').last();
      const coverIndex = Number(await cover.getAttribute('data-gaia-option'));
      assert.equal(views.technology_choice.options[coverIndex].action.tile,advancedTile);
      await cover.click();
      await checkOverlay(page,'.gaia-modal .gaia-inline-overlay','advanced cover choice');
      await page.locator('[data-gaia-command="confirm"]').click();
      assert.deepEqual(await page.evaluate(() => gaiaTestActions.pop()),views.technology_choice.options[coverIndex].action);
      await render(page, 'leech', 'galaxy');
      assert.equal(await page.locator('.gaia-dashboard + .gaia-leech-prompt').count(), 1);
      assert.equal(await page.locator('.gaia-leech-prompt [data-gaia-option]').count(), views.leech.options.filter(option => option.action.type === 'leech').length);
      assert.equal(await page.locator('.gaia-dashboard-turn-actions button:disabled').count(), 2);
      await bounds(page, `${width} passive charge`);
      await page.locator('#gaiaProjectPanel').screenshot({path:`${output}/${width}-leech.png`});
      const declineIndex = views.leech.options.findIndex(option => option.action.type === 'leech' && !option.action.accept);
      await page.locator(`.gaia-leech-prompt [data-gaia-option="${declineIndex}"]`).click();
      assert.deepEqual(await page.evaluate(() => gaiaTestActions.pop()), views.leech.options[declineIndex].action);
      await render(page, 'leech_waiting', 'galaxy');
      assert.equal(await page.locator('.gaia-leech-prompt').count(), 0);
      await render(page, 'end_turn', 'galaxy');
      assert.equal(await page.locator('.gaia-leech-prompt').count(), 0);
      assert.equal(await page.locator('[data-gaia-command="end-turn"]:enabled').count(), 1);
      assert.equal(await page.locator('.gaia-pass-button:disabled').count(), 1);
      await page.locator('[data-gaia-command="end-turn"]').click();
      assert.deepEqual(await page.evaluate(() => gaiaTestActions.pop()), {type:'end_turn'});
      await render(page, 'last_pass', 'galaxy');
      await page.locator('.gaia-pass-button').click();
      assert.equal(await page.evaluate(() => gaiaTestActions.length), 0);
      assert.equal(await page.locator('[data-gaia-command="confirm-pass"]').count(), 1);
      await bounds(page, `${width} final pass`);
      await page.locator('.gaia-pass-layer .gaia-booster-dialog').screenshot({path:`${output}/${width}-final-pass.png`});
      await page.locator('[data-gaia-command="cancel-pass"]').click();
      assert.equal(await page.locator('.gaia-pass-layer').count(), 0);
      assert.equal(await page.locator('.gaia-pass-button').evaluate(element => document.activeElement === element), true);
      await page.locator('.gaia-pass-button').click();
      await page.locator('.gaia-pass-layer .gaia-booster-scrim').click({position:{x:2,y:2}});
      assert.equal(await page.locator('.gaia-pass-layer').count(), 0);
      assert.equal(await page.evaluate(() => gaiaTestActions.length), 0);
      await page.locator('.gaia-pass-button').click();
      await page.locator('[data-gaia-command="confirm-pass"]').click();
      assert.deepEqual(await page.evaluate(() => gaiaTestActions.pop()), {type:'pass'});
      if (width === 1440) {
        await render(page, 'booster', '');
        await bounds(page, `${width} booster floating`);
        await page.locator('#gaiaProjectPanel').screenshot({path: `${output}/${width}-booster-floating.png`});
        assert.equal(await page.locator('.gaia-booster-layer-floating').count(), 1);
        assert.equal(await page.locator('.gaia-booster-card').count(), views.booster.options.filter(o => o.action.type === 'choose_booster').length);
        assert.equal(await page.locator('.gaia-controls').count(), 0);
        await page.locator('[data-gaia-command="booster-help"]').click();
        assert.equal(await page.locator('.gaia-modal').count(), 1);
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('.gaia-modal').count(), 0);
        assert.equal(await page.locator('.gaia-booster-layer-floating').count(), 1);
        await page.locator('[data-gaia-command="booster-explain"]').click();
        assert.equal(await page.locator('#gaiaProjectPanel.gaia-explaining').count(), 1);
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#gaiaProjectPanel.gaia-explaining').count(), 0);
        const firstBooster = page.locator('.gaia-booster-card').first();
        const firstBoosterId = await firstBooster.getAttribute('data-gaia-booster');
        await firstBooster.click();
        await checkOverlay(page,'.gaia-booster-grid .gaia-inline-overlay','booster');
        assert.equal(await page.locator('.gaia-booster-card.selected').getAttribute('data-gaia-booster'), firstBoosterId);
        assert.equal(await page.locator('[data-gaia-command="confirm-booster"]').count(), 1);
        await page.locator('[data-gaia-command="toggle-booster-dock"]').click();
        await bounds(page, `${width} booster docked`);
        await page.locator('#gaiaProjectPanel').screenshot({path: `${output}/${width}-booster-docked.png`});
        assert.equal(await page.locator('.gaia-booster-layer-docked').count(), 1);
        assert.equal(await page.locator('.gaia-booster-grid').count(), 0);
        await page.locator('[data-gaia-tab="research"]').click();
        assert.equal(await page.locator('.gaia-tabs [data-gaia-tab="research"].active').count(), 1);
        await page.locator('[data-gaia-command="toggle-booster-dock"]').click();
        assert.equal(await page.locator('.gaia-booster-layer-floating').count(), 1);
        assert.equal(await page.locator('.gaia-booster-card.selected').getAttribute('data-gaia-booster'), firstBoosterId);
        await page.locator('[data-gaia-command="confirm-booster"]').click();
        assert.deepEqual(await page.evaluate(() => gaiaTestActions.pop()), {type: 'choose_booster', booster: firstBoosterId});
        await render(page, 'booster_waiting', '');
        assert.equal(await page.locator('.gaia-booster-layer').count(), 0);
        await page.keyboard.press('Escape');
      } else {
        await render(page, 'booster', '');
        await bounds(page, `${width} booster floating`);
        await page.locator('#gaiaProjectPanel').screenshot({path: `${output}/${width}-booster.png`});
        if (width === 390) {
          await page.locator('.gaia-booster-card').first().evaluate(card => {
            const init = {bubbles: true, isPrimary: true, button: 0, pointerId: 91, pointerType: 'touch', clientX: 20, clientY: 20};
            card.dispatchEvent(new PointerEvent('pointerdown', init));
            card.dispatchEvent(new PointerEvent('pointermove', {...init, clientX: 20, clientY: 60}));
            card.dispatchEvent(new PointerEvent('pointerup', {...init, clientX: 20, clientY: 60}));
            card.dispatchEvent(new MouseEvent('click', {bubbles: true, detail: 1}));
          });
          assert.equal(await page.locator('.gaia-booster-card.selected').count(), 0);
        }
        await page.keyboard.press('Escape');
        await bounds(page, `${width} booster docked by escape`);
        assert.equal(await page.locator('.gaia-booster-layer-docked').count(), 1);
      }
      if (width === 1440) {
        // Routine state transitions and initial placement execute immediately.
        await page.evaluate(() => { gaiaTestActions.length = 0; });
        await render(page, 'placement', 'galaxy');
        const placementHex = page.locator('.gaia-hex.available').first();
        assert.equal(await placementHex.count(), 1);
        await placementHex.click();
        assert.equal(await page.locator('.gaia-map-action-dialog').count(), 1);
        await page.locator('.gaia-map-action-dialog [data-gaia-option]').first().click();
        assert.equal(await page.locator('.gaia-map-action-dialog .gaia-inline-overlay').count(),1);
        assert.equal(await page.evaluate(() => gaiaTestActions.length),0);
        await page.locator('.gaia-map-action-dialog [data-gaia-command="confirm"]').click();
        assert.equal(await page.locator('.gaia-modal').count(), 0);
        assert.equal(await page.locator('.gaia-confirm').count(), 0);
        assert.equal((await page.evaluate(() => gaiaTestActions.pop())).type, 'place_initial');

        await page.evaluate(() => { gaiaTestActions.length = 0; });
        await render(page, 'end_turn', 'actions');
        assert.equal(await page.locator('.gaia-actions-page [data-gaia-option]').filter({hasText:'End Turn'}).count(), 0);
        await page.locator('[data-gaia-command="end-turn"]').click();
        assert.equal(await page.locator('.gaia-confirm').count(), 0);
        assert.deepEqual(await page.evaluate(() => gaiaTestActions.pop()), {type: 'end_turn'});

        await page.evaluate(() => { gaiaTestActions.length = 0; });
        await render(page, 'round_end', 'actions');
        await page.locator('.gaia-round-review [data-gaia-option]').filter({hasText: 'Next Round'}).click();
        assert.equal(await page.locator('.gaia-confirm').count(), 0);
        assert.deepEqual(await page.evaluate(() => gaiaTestActions.pop()), {type: 'next_round'});

        await page.evaluate(() => { gaiaTestActions.length = 0; });
        await render(page, 'leech', 'actions');
        const leechOption = page.locator('.gaia-leech-prompt [data-gaia-option]').first();
        assert.equal(await leechOption.count(), 1);
        const leechAction = views.leech.options[0].action;
        await leechOption.click();
        assert.equal(await page.locator('.gaia-confirm').count(), 0);
        assert.deepEqual(await page.evaluate(() => gaiaTestActions.pop()), leechAction);
      }
      for (const [key, tab] of [['action', 'galaxy'], ['action', 'actions'], ['action', 'research'], ['action', 'players'], ['late', 'galaxy'], ['over', 'players']]) {
        await render(page, key, tab);
        await bounds(page, `${width} ${key} ${tab}`);
        const owner = views[key].players.find(player => player.player_id === views[key].you);
        assert.deepEqual(await page.locator('.gaia-dashboard-resources b').allTextContents(),['credits','ore','knowledge','qic'].map(key => String(owner[key])));
        if (key === 'action' && tab === 'galaxy') {
          assert.equal(await page.locator('.gaia-public-board').count(), 0);
          assert.equal(await page.locator('.gaia-dashboard').count(), 1);
          assert.equal(await page.locator('.gaia-dashboard-power-block').count(), 1);
          assert.equal(await page.locator('.gaia-dashboard .gaia-income-panel').count(), 0);
          assert.equal(await page.locator('.gaia-dashboard .gaia-status-goals').count(), 0);
          assert.equal(await page.locator('.gaia-round-tile').count(), 8);
          const objectiveRows = await page.locator('.gaia-round-tile').evaluateAll(elements => new Set(elements.map(element => Math.round(element.getBoundingClientRect().top))).size);
          assert.equal(objectiveRows, 1);
          assert.equal(await page.locator('.gaia-goals').count(), 0);
          assert.equal(await page.locator('.gaia-map-action-hud').count(), 0);
          assert.equal(await page.locator('.gaia-map-actions').count(), 0);
          assert.equal(await page.locator('.gaia-tab-content > .gaia-controls').count(), 0);
          assert.equal(await page.locator(`${width <= 760 ? '.gaia-status-controls' : '.gaia-dashboard'} .gaia-pass-button`).count(), 1);
          const turnButtons = await page.locator('.gaia-dashboard-turn-actions button').evaluateAll(elements => elements.map(element => ({left:element.getBoundingClientRect().left,right:element.getBoundingClientRect().right,top:element.getBoundingClientRect().top})));
          assert.equal(turnButtons[0].top, turnButtons[1].top);
          assert(turnButtons[1].left > turnButtons[0].right);
          assert.equal(await page.locator('[data-gaia-command="end-turn"]:disabled').count(), 1);
          assert.equal(await page.locator('.gaia-action-group').count(), 0);
          const dashboardHeight = await page.locator('.gaia-dashboard').evaluate(el => el.getBoundingClientRect().height);
          assert(dashboardHeight < (width <= 390 ? 145 : 130), `${width}: dashboard is too tall (${dashboardHeight})`);
          const map = await page.locator('#gaiaGalaxy').boundingBox();
          const controls = await page.locator('.gaia-map-tools button').evaluateAll(elements => elements.map(element => ({x:element.getBoundingClientRect().x,y:element.getBoundingClientRect().y,width:element.getBoundingClientRect().width,height:element.getBoundingClientRect().height})));
          assert.equal(controls.length,4);
          controls.forEach(control => assert(control.height <= 30 && control.y >= map.y && control.y+control.height <= map.y+map.height,JSON.stringify({width,control,map})));
          assert(controls[0].width >= 42 && controls[1].width >= 42);
          const overlaps = await page.locator('.gaia-map-tools').evaluate(tools => {
            return [...tools.querySelectorAll('button')].some(control => {
              const bounds = control.getBoundingClientRect();
              return [...document.querySelectorAll('.gaia-hex>polygon')].some(hex => { const box = hex.getBoundingClientRect(); return box.left<bounds.right && box.right>bounds.left && box.top<bounds.bottom && box.bottom>bounds.top; });
            });
          });
          assert.equal(overlaps,false);
          assert.equal(await page.locator('[data-gaia-command="toggle-legend"]').count(),0);
          const galaxyTab = page.locator('.gaia-tabs [data-gaia-tab="galaxy"]');
          const legendVisible = await page.locator('#gaiaMapLegend').isVisible();
          await galaxyTab.click();
          assert.equal(await page.locator('#gaiaMapLegend').isVisible(),!legendVisible);
          assert.equal(await galaxyTab.getAttribute('aria-expanded'),String(!legendVisible));
          await page.locator('.gaia-tabs [data-gaia-tab="actions"]').click();
          assert.equal(await page.locator('.gaia-actions-heading,[data-gaia-tab="galaxy"]:not(.gaia-tabs button)').count(),0);
          await galaxyTab.click();
          assert.equal(await page.locator('#gaiaMapLegend').isVisible(),!legendVisible);
          await galaxyTab.click();
          assert.equal(await page.locator('#gaiaMapLegend').isVisible(),legendVisible);
          if (width <= 760) {
            const statusButtons = await page.locator('.gaia-status-controls button').evaluateAll(elements => elements.map(element => ({top:element.getBoundingClientRect().top,left:element.getBoundingClientRect().left,right:element.getBoundingClientRect().right})));
            assert.equal(statusButtons.length,3);
            assert(statusButtons.every(control => control.top === statusButtons[0].top));
            assert(statusButtons[1].left > statusButtons[0].right && statusButtons[2].left > statusButtons[1].right);
            const statusBounds = await page.locator('.gaia-status-controls').boundingBox();
            assert(Math.abs(statusButtons[2].right-statusBounds.x-statusBounds.width)<2);
            const boosterBounds = await page.locator('.gaia-dashboard .gaia-status-booster').boundingBox();
            const detailsBounds = await page.locator('.gaia-dashboard-actions').boundingBox();
            assert(detailsBounds.x >= boosterBounds.x+boosterBounds.width);
            assert(detailsBounds.y < boosterBounds.y+boosterBounds.height && boosterBounds.y < detailsBounds.y+detailsBounds.height);
          }
          const tabHeight = await page.locator('.gaia-tabs').evaluate(element => element.getBoundingClientRect().height);
          assert(tabHeight <= 36, `${width}: tabs too tall (${tabHeight})`);
          const transforms = await page.locator('[data-gaia-hex]').evaluateAll(elements => elements.slice(0,2).map(element => element.getAttribute('transform')));
          const hexes = Object.values(views.action.board).slice(0,2);
          for (let index = 0; index < hexes.length; index++) {
            const hex = hexes[index];
            const horizontal = hex.q * 36;
            const vertical = (hex.r + hex.q / 2) * 41.57;
            assert.equal(transforms[index], `translate(${width <= 760 ? -vertical : horizontal},${width <= 760 ? horizontal : vertical})`);
          }
          if (width <= 390) assert((await page.locator('#gaiaGalaxy').boundingBox()).height >= 380);
          assert.equal(await page.locator('#gaiaGalaxy').evaluate(svg=>svg.lastElementChild.matches('.gaia-terraform-layer')),true);
          assert.equal(await page.locator('.gaia-hex .gaia-terraform-badge').count(),0);
          assert((await page.locator('.gaia-terraform-layer .gaia-terraform-badge').count())>0);
          assert.equal(await page.locator('.gaia-terraform-layer').evaluate(layer=>getComputedStyle(layer).pointerEvents),'none');
          assert.equal(await page.locator('#gaiaProjectPanel .gaia-log').count(), 0);
          await page.locator('.gaia-status [data-gaia-command="game-log"]').click();
          assert.equal(await page.locator('.gaia-dialog .gaia-log li').count(), views.action.log.length);
          assert.match(await page.locator('.gaia-log li').first().textContent(), new RegExp(views.action.log.at(-1).message.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
          await page.locator('.gaia-dialog').screenshot({path:`${output}/${width}-log.png`});
          await page.keyboard.press('Escape');
          assert.equal(await page.locator('[data-gaia-command="game-log"]').evaluate(element => document.activeElement === element), true);
          await page.locator('[data-gaia-command="income"]').click();
          assert.equal(await page.locator('.gaia-dialog .gaia-income-total').count(), 1);
          assert((await page.locator('.gaia-dialog .gaia-income-source').count()) > 0);
          assert.match(await page.locator('.gaia-dialog-body').textContent(), /下次收入阶段/);
          await page.locator('.gaia-dialog').screenshot({path: `${output}/${width}-income.png`});
          await page.keyboard.press('Escape');
          assert.equal(await page.locator('[data-gaia-command="income"]').evaluate(element => document.activeElement === element), true);
          if (width === 1440) {
            const passCount = views.action.options.filter(o => o.action.type === 'pass').length;
            await page.locator('[data-gaia-tab="actions"]').click();
            assert.equal(await page.locator('.gaia-tabs [data-gaia-tab="actions"].active').count(), 1);
            assert.equal(await page.locator('.gaia-actions-page').count(), 1);
            await page.locator('.gaia-pass-button').click();
            assert.equal(await page.evaluate(() => gaiaTestActions.length), 0);
            assert.equal(await page.locator('.gaia-pass-layer.gaia-booster-layer-floating').count(), 1);
            assert.equal(await page.locator('.gaia-pass-layer .gaia-booster-card').count(), passCount);
            await page.locator('#gaiaProjectPanel').screenshot({path: `${output}/${width}-pass-floating.png`});
            await page.keyboard.press('Escape');
            assert.equal(await page.locator('.gaia-pass-layer').count(), 0);
            await page.locator('.gaia-pass-button').click();
            assert.equal(await page.locator('.gaia-pass-layer.gaia-booster-layer-floating').count(), 1);
            const passBooster = page.locator('.gaia-pass-layer .gaia-booster-card').first();
            const passBoosterId = await passBooster.getAttribute('data-gaia-booster');
            await passBooster.click();
            await checkOverlay(page,'.gaia-pass-layer .gaia-inline-overlay','Pass booster');
            assert.equal(await page.locator('.gaia-pass-layer .gaia-booster-card.selected').getAttribute('data-gaia-booster'), passBoosterId);
            await page.locator('.gaia-pass-layer [data-gaia-command="toggle-booster-dock"]').click();
            await bounds(page, `${width} pass docked`);
            assert.equal(await page.locator('.gaia-pass-layer.gaia-booster-layer-docked').count(), 1);
            assert.equal(await page.locator('.gaia-pass-layer .gaia-booster-grid').count(), 0);
            await page.locator('#gaiaProjectPanel').screenshot({path: `${output}/${width}-pass-docked.png`});
            await page.locator('[data-gaia-tab="research"]').click();
            assert.equal(await page.locator('.gaia-tabs [data-gaia-tab="research"].active').count(), 1);
            await page.locator('.gaia-pass-layer [data-gaia-command="toggle-booster-dock"]').click();
            assert.equal(await page.locator('.gaia-pass-layer.gaia-booster-layer-floating').count(), 1);
            assert.equal(await page.locator('.gaia-pass-layer .gaia-booster-card.selected').getAttribute('data-gaia-booster'), passBoosterId);
            await page.locator('.gaia-pass-layer [data-gaia-command="confirm-pass"]').click();
            const passAction = await page.evaluate(() => gaiaTestActions.pop());
            const expectedPass = views.action.options.find(o => (o.action.booster || '__pass__') === passBoosterId).action;
            assert.deepEqual(passAction, expectedPass);
            assert.equal(await page.locator('.gaia-pass-layer').count(), 0);
          }
        }
        if (key === 'action' && tab === 'actions') {
          assert.equal(await page.locator('.gaia-actions-page .gaia-public-action').count(), 10);
          assert.equal(await page.locator('.gaia-free-actions').count(), 1);
          assert.equal(await page.locator('.gaia-public-board + .gaia-auxiliary-actions').count(),1);
          assert.equal(await page.locator('details.gaia-action-group').count(), 0);
          assert.equal(await page.locator('.gaia-free-actions [data-gaia-option]:visible').count(), views.action.options.filter(option => option.category === 'free').length);
          assert.equal(await page.locator('.gaia-free-action').count(),views.action.free_actions.length);
          const researchOptionCount = views.action.options.filter(o => ['research', 'choose_track'].includes(o.action.type)).length;
          assert.equal(await page.locator('.gaia-actions-page .gaia-action-group summary').filter({hasText: 'Research'}).count(), 0);
          assert.equal(await page.locator('.gaia-actions-tab-link').count(), 0);
          if (researchOptionCount) {
            await page.locator('[data-gaia-tab="research"]').click();
            assert.equal(await page.locator('.gaia-tabs [data-gaia-tab="research"].active').count(), 1);
            assert.equal(await page.locator('.gaia-research').count(), 1);
            const researchIndex = views.action.options.findIndex(option => option.action.type === 'research');
            if (researchIndex >= 0) {
              await page.locator(`.gaia-level[data-gaia-option="${researchIndex}"]`).click();
              await checkOverlay(page,'.gaia-track .gaia-inline-overlay','research');
              assert.equal(await page.locator('.gaia-tabs [data-gaia-tab="research"].active').count(),1);
              await page.locator('[data-gaia-command="confirm"]').click();
              assert.deepEqual(await page.evaluate(() => gaiaTestActions.pop()),views.action.options[researchIndex].action);
            }
            await page.locator('[data-gaia-tab="actions"]').click();
          }
        }
        if (key === 'action' && tab === 'research') {
          assert.equal(await page.locator('.gaia-research').count(), 1);
          assert((await page.locator('.gaia-track').count()) > 0);
          assert.equal(await page.locator('.gaia-actions-page').count(), 0);
          if (width === 1440) {
            const levels = page.locator('.gaia-level');
            assert.equal(await levels.count(), 36);
            const levelExplains = await levels.evaluateAll(elements => elements.map(el => el.getAttribute('data-gaia-explain')));
            assert(levelExplains.every(text => text && /轨道第 \d 级：/.test(text)));
            assert.equal(new Set(levelExplains).size, levelExplains.length);
            await page.locator('#gaiaProjectExplainBtn').click();
            await levels.nth(0).click({force: true});
            assert.match(await page.locator('.gaia-dialog-body').textContent(), /轨道第 5 级/);
            await page.keyboard.press('Escape');
            await page.waitForTimeout(600);
            await page.locator('#gaiaProjectExplainBtn').click();
            await levels.nth(1).click({force: true});
            assert.match(await page.locator('.gaia-dialog-body').textContent(), /轨道第 4 级/);
            assert.doesNotMatch(await page.locator('.gaia-dialog-body').textContent(), /；/);
            await page.keyboard.press('Escape');
            await page.waitForTimeout(600);
          }
        }
        if (key === 'action' && tab === 'research' && width === 1440) {
          const basic = page.locator('.gaia-tech:not(.advanced)');
          assert((await basic.count()) >= 2);
          const basicExplains = await basic.evaluateAll(elements => elements.map(el => el.getAttribute('data-gaia-explain')));
          assert(basicExplains.every(text => text && text.startsWith('基础科技「')));
          assert.equal(new Set(basicExplains).size, basicExplains.length);
          const firstExplain = basicExplains[0];
          assert.doesNotMatch(firstExplain, /；/);
          await page.locator('#gaiaProjectExplainBtn').click();
          await basic.nth(0).click({force: true});
          assert.match(await page.locator('.gaia-dialog-body').textContent(), /基础科技/);
          await page.keyboard.press('Escape');
          await page.waitForTimeout(600);
          await page.locator('#gaiaProjectExplainBtn').click();
          await basic.nth(1).click({force: true});
          assert.match(await page.locator('.gaia-dialog-body').textContent(), /基础科技/);
          assert.notEqual(await page.locator('.gaia-dialog-body').textContent(), firstExplain);
          await page.keyboard.press('Escape');
          await page.waitForTimeout(600);
          const advanced = page.locator('.gaia-tech.advanced').first();
          assert.equal(await advanced.count(), 1);
          assert.doesNotMatch(await advanced.getAttribute('data-gaia-explain'), /；/);
        }
        if (tab === 'players') {
          const players = views[key].players.length;
          assert.equal(await page.locator('.gaia-player-board').count(), players);
          assert.equal(await page.locator('.gaia-building-group-iii').count(), players);
          assert.equal(await page.locator('.gaia-dashboard .gaia-income-total').count(), 0);
          assert.equal(await page.locator('.gaia-player-card-self .gaia-income-panel').count(), 0);
          assert.equal(await page.locator('.gaia-dashboard .gaia-status-booster').count(), 1);
          assert.equal(await page.locator('.gaia-dashboard .gaia-status-federations').count(), 0);
          assert.equal(await page.locator('.gaia-dashboard .gaia-status-tech').count(), 0);
          assert.equal(await page.locator('.gaia-player-card-self .gaia-status-item').count(), 0);
          assert.equal(await page.locator('.gaia-building-ability').count(), players * 3);
        }
        await page.locator(`.gaia-tabs [data-gaia-tab="${tab}"]`).click();
        await page.locator('#gaiaProjectPanel').screenshot({path: `${output}/${width}-${key}-${tab}.png`});
      }
      await render(page, 'action', 'galaxy');
      const legal = await page.locator('.gaia-hex.available').first();
      if (await legal.count()) {
        await legal.evaluate(el => el.dispatchEvent(new MouseEvent('click', {bubbles: true})));
        assert.equal(await page.locator('.gaia-map-action-dialog').count(), 1);
        const option = page.locator('.gaia-map-action-dialog [data-gaia-option]').first();
        if (await option.count()) {
          await option.click();
          await checkOverlay(page,'.gaia-map-action-dialog .gaia-inline-overlay','map action');
          const mapChoiceIndex = Number(await page.locator('.gaia-map-action-dialog .gaia-inline-choice [data-gaia-option]').getAttribute('data-gaia-option'));
          assert.equal(await page.evaluate(() => gaiaTestActions.length),0);
          await page.locator('.gaia-map-action-dialog [data-gaia-command="cancel"]').click();
          assert.equal(await page.locator('.gaia-inline-overlay').count(),0);
          await page.locator(`.gaia-map-action-dialog [data-gaia-option="${mapChoiceIndex}"]`).click();
          await bounds(page, `${width} confirm`);
          assert.equal(await page.locator('.gaia-tabs [data-gaia-tab="galaxy"].active').count(), 1);
          assert.equal(await page.locator('.gaia-map-action-dialog .gaia-inline-overlay').count(),1);
          await page.locator('.gaia-map-action-dialog .gaia-dialog').screenshot({path: `${output}/${width}-confirm.png`});
          await page.locator('.gaia-map-action-dialog [data-gaia-command="confirm"]').click();
          assert.deepEqual(await page.evaluate(() => gaiaTestActions.pop()),views.action.options[mapChoiceIndex].action);
        }
      }
      await page.keyboard.press('Escape');
      // Federation builder: shows token radios.
      await render(page, 'late', 'actions');
      const fed = page.locator('.gaia-federation-button');
      if (await fed.count()) {
        await fed.click();
        await checkOverlay(page,'.gaia-federation-confirm','Galaxy federation');
        await page.locator('.gaia-tabs [data-gaia-tab="actions"]').click();
        await checkOverlay(page,'.gaia-federation-confirm','federation');
        await bounds(page,`${width} federation overlay`);
        await page.locator('.gaia-inline-choice').screenshot({path:`${output}/${width}-federation-confirm.png`});
        await page.locator('.gaia-tabs [data-gaia-tab="galaxy"]').click();
        await bounds(page, `${width} federation`);
        assert.equal(await page.locator('.gaia-tabs [data-gaia-tab="galaxy"].active').count(), 1);
        await page.locator('#gaiaProjectPanel').screenshot({path: `${output}/${width}-federation.png`});
        const ownBuilding = Object.values(views.late.board).find(hex => hex.buildings[views.late.you]);
        await page.locator(`[data-gaia-hex="${ownBuilding.id}"]`).evaluate(element => element.dispatchEvent(new MouseEvent('click',{bubbles:true})));
        const federationToken = await page.locator('input[name="gaiaFederationToken"]:checked').inputValue();
        const federationPayment = await page.locator('[data-gaia-payment]').evaluateAll(elements => elements.map(element => Number(element.value)));
        await page.locator('[data-gaia-command="form-federation"]').click();
        const federationAction = await page.evaluate(() => gaiaTestActions.pop());
        assert.deepEqual(federationAction.hexes,[ownBuilding.id]);
        assert.equal(federationAction.token,federationToken);
        assert.deepEqual(federationAction.power_tokens,federationPayment);
        await page.keyboard.press('Escape');
      }
      await page.locator('#gaiaProjectHelpBtn').click();
      await page.locator('.gaia-dialog').screenshot({path: `${output}/${width}-help.png`});
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.gaia-modal').count(), 0);
    }
    // Free-action conversions render as token → token rows.
    await render(page, 'action', 'actions');
    await page.locator('.gaia-actions-page').screenshot({path: `${output}/1440-free-actions.png`});
    assert((await page.locator('.gaia-action-group .gaia-option .gaia-tk').count()) > 0);
    // Hover hint shows the token name with the physical description.
    await page.setViewportSize({width: 1440, height: 1000});
    await render(page, 'action', 'galaxy');
    await page.locator('.gaia-dashboard-resources [data-gaia-hint-key="credits"]').first().hover();
    await page.waitForSelector('#gaiaInlineHint');
    assert.match(await page.locator('#gaiaInlineHint').textContent(), /信用点 · 黄色圆片/);
    await page.locator('#gaiaProjectHintBtn').click();
    await page.waitForSelector('dialog.obg-hint-dialog[open]');
    assert.equal(await page.locator('.gaia-modal').count(), 0);
    assert.match(await page.locator('dialog.obg-hint-dialog .obg-help-body').textContent(), /主行动|Free Actions|Pass/);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => gaiaTestActions.length), 0);
    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({width, height:width > 600 ? 1000 : 844});
      await render(page, 'public', 'galaxy');
      const detailButtons = await page.locator('.gaia-dashboard-actions button').evaluateAll(elements => elements.map(element => ({command:element.dataset.gaiaCommand, top:element.getBoundingClientRect().top})));
      assert.deepEqual(detailButtons.map(element => element.command), ['income', 'federations']);
      assert.equal(detailButtons[0].top, detailButtons[1].top);
      await page.locator('[data-gaia-command="federations"]').click();
      assert.equal(await page.locator('.gaia-dialog .gaia-federation-item').count(), 2);
      assert.match(await page.locator('.gaia-dialog-body').textContent(), /绿面/);
      assert.match(await page.locator('.gaia-dialog-body').textContent(), /灰面/);
      await page.locator('.gaia-dialog').screenshot({path:`${output}/${width}-federations.png`});
      await page.locator('[data-gaia-close]').click();
      assert.equal(await page.locator('[data-gaia-command="federations"]').evaluate(element => document.activeElement === element), true);
      await page.locator('[data-gaia-tab="research"]').click();
      assert.equal(await page.locator('.gaia-tab-content').evaluate(element => element.firstElementChild.matches('.gaia-status-item.gaia-status-tech')), true);
      await page.locator('[data-gaia-tab="galaxy"]').click();
      assert.equal(await page.locator('.gaia-public-board').count(), 0);
      await page.locator('[data-gaia-tab="actions"]').click();
      assert.equal(await page.locator('.gaia-actions-page .gaia-public-board').count(), 1);
      assert.equal(await page.locator('.gaia-public-action').count(), 10);
      assert.equal(await page.locator('.gaia-public-action:disabled').count(), 0);
      await bounds(page, `${width} public board`);
      await page.locator('#gaiaProjectPanel').screenshot({path:`${output}/${width}-public-board.png`});
      await page.locator('[data-gaia-public-action="knowledge_3"]').click();
      await checkOverlay(page,'.gaia-public-board .gaia-inline-overlay','public action');
      assert.equal(await page.locator('.gaia-public-board .gaia-confirm').count(), 1);
      assert.equal(await page.locator('.gaia-confirm').count(), 1);
      assert.equal(await page.locator('.gaia-tabs [data-gaia-tab="actions"].active').count(), 1);
      assert.equal(await page.evaluate(() => gaiaTestActions.length), 0);
      await bounds(page, `${width} public confirmation`);
      await page.locator('.gaia-public-board .gaia-inline-choice').screenshot({path:`${output}/${width}-public-confirm.png`});
      await page.locator('.gaia-public-board [data-gaia-command="confirm"]').click();
      assert.deepEqual(await page.evaluate(() => gaiaTestActions.pop()), {type:'power_action', action:'knowledge_3'});
      await render(page, 'public', 'actions');
      await page.locator('[data-gaia-public-action="rescore"]').click();
      assert.equal(await page.locator('.gaia-public-board [data-gaia-option]').count(), 2);
      await page.locator('.gaia-public-board [data-gaia-option]').last().click();
      assert.equal(await page.locator('.gaia-confirm').count(), 1);
      await page.locator('.gaia-public-board [data-gaia-command="confirm"]').click();
      assert.deepEqual(await page.evaluate(() => gaiaTestActions.pop()), {type:'power_action', action:'rescore', token_index:1});
      await render(page, 'public', 'actions');
      await page.locator('[data-gaia-public-action="terraform_2"]').click();
      assert.equal(await page.locator('.gaia-tabs [data-gaia-tab="galaxy"].active').count(), 1);
      assert.equal(await page.locator('.gaia-public-board').count(), 0);
      assert.match(await page.locator('.gaia-map-mode').textContent(), /选择星球.*改造两步/);
      await page.locator('.gaia-map-mode [data-gaia-tab="actions"]').click();
      assert.equal(await page.locator('.gaia-public-action.selected').getAttribute('data-gaia-public-action'), 'terraform_2');
      await page.locator('.gaia-tabs [data-gaia-tab="galaxy"]').click();
      const target = views.public.options.find(option => option.action.source === 'terraform_2').action.hex;
      await page.locator(`[data-gaia-hex="${target}"]`).evaluate(element => element.dispatchEvent(new MouseEvent('click', {bubbles:true})));
      const sources = await page.locator('.gaia-map-action-dialog [data-gaia-option]').evaluateAll(elements => elements.map(element => Number(element.dataset.gaiaOption)));
      assert(sources.length > 0 && sources.every(index => views.public.options[index].action.source === 'terraform_2'));
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await page.locator('.gaia-tabs [data-gaia-tab="actions"]').click();
      assert.equal(await page.locator('.gaia-public-action.selected').count(), 0);
      await render(page, 'public_spectator', 'actions');
      assert.equal(await page.locator('.gaia-public-action:disabled').count(), 10);
      await render(page, 'waiting', 'actions');
      assert.equal(await page.locator('.gaia-public-action:disabled').count(), 10);
      await render(page, 'public_disabled', 'actions');
      assert.equal(await page.locator('.gaia-public-action:disabled').count(), 10);
      await page.locator('#gaiaProjectExplainBtn').click();
      const disabled = page.locator('[data-gaia-public-action="terraform_1"]');
      await disabled.scrollIntoViewIfNeeded();
      const rect = await disabled.boundingBox();
      await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
      assert.match(await page.locator('.gaia-dialog-body').textContent(), /本轮已被使用/);
      assert.equal(await page.locator('#gaiaProjectPanel.gaia-explaining').count(), 0);
      await page.locator('[data-gaia-language="en"]').click();
      assert.match(await page.locator('.gaia-dialog-body').textContent(), /Spend 3 power|Used this round/);
      await page.keyboard.press('Escape');
      await page.locator('#gaiaProjectHelpBtn').click();
      for (const language of ['zh', 'en']) {
        await page.locator(`[data-gaia-language="${language}"]`).click();
        for (const section of ['start', 'round', 'build', 'public', 'advanced', 'technology', 'factions', 'boosters']) {
          await page.locator(`[data-gaia-help-section="${section}"]`).click();
          const text = await page.locator('.gaia-dialog article').textContent();
          assert(text.length > 100);
          assert.doesNotMatch(text, /undefined|；|;/);
          if (language === 'en') assert.doesNotMatch(text, /[\u4e00-\u9fff]/);
          const overflow = await page.locator('.gaia-dialog').evaluate(element => element.scrollWidth > element.clientWidth || [...element.querySelectorAll('button,p')].some(child => child.scrollWidth > child.clientWidth + 1));
          assert.equal(overflow, false, `${width} ${language} ${section} dialog overflow`);
          const header = await page.locator('.gaia-dialog header').evaluate(element => {
            const buttons = [...element.querySelectorAll('button')].map(button => button.getBoundingClientRect());
            return {height:element.getBoundingClientRect().height, buttonRows:new Set(buttons.map(button => button.top)).size};
          });
          assert(header.height <= 44, `${width}: dialog header too tall`);
          assert.equal(header.buttonRows, 1);
          assert.equal(await page.locator('.gaia-dialog-body [data-gaia-language],.gaia-dialog-body [data-gaia-help-section]').count(), 0);
          if (section === 'factions') {
            const factions = await page.locator('[data-gaia-faction]').evaluateAll(elements => elements.map(element => ({
              id:element.dataset.gaiaFaction,
              groups:[...element.querySelectorAll('[data-gaia-terraforming]')].map(group => [...group.querySelectorAll('[data-gaia-planet]')].map(planet => planet.dataset.gaiaPlanet)),
            })));
            assert.equal(factions.length, 14);
            for (const faction of factions) {
              const wheel = views.public.definitions.wheel;
              const home = views.public.definitions.factions[faction.id].home;
              const expected = [0,1,2,3].map(steps => wheel.filter(planet => {
                const delta = Math.abs(wheel.indexOf(planet) - wheel.indexOf(home));
                return Math.min(delta, wheel.length - delta) === steps;
              }));
              assert.deepEqual(faction.groups, expected);
            }
            await page.locator('[data-gaia-faction="xenos"] summary').click();
            await page.locator('.gaia-dialog').screenshot({path:`${output}/${width}-factions-${language}.png`});
          }
        }
      }
      await page.locator('[data-gaia-help-section="public"]').click();
      const navigationTop = await page.locator('.gaia-help-tabs').evaluate(element => element.getBoundingClientRect().top);
      await page.locator('.gaia-dialog-body').evaluate(element => {element.scrollTop = element.scrollHeight;});
      assert.equal(await page.locator('.gaia-help-tabs').evaluate(element => element.getBoundingClientRect().top), navigationTop);
      assert.equal(await page.locator('[data-gaia-language="en"]').isVisible(), true);
      await page.locator('.gaia-dialog-body').evaluate(element => {element.scrollTop = 0;});
      await page.locator('.gaia-dialog').screenshot({path:`${output}/${width}-public-help-en.png`});
      await page.locator('[data-gaia-language="zh"]').click();
      await page.keyboard.press('Escape');
    }
    await render(page, 'action', 'galaxy');
    const orientationHex = Object.values(views.action.board).find(hex => hex.q !== 0 || hex.r !== 0);
    for (const width of [390, 1440]) {
      await page.setViewportSize({width,height:width > 600 ? 1000 : 844});
      const horizontal = orientationHex.q * 36;
      const vertical = (orientationHex.r + orientationHex.q / 2) * 41.57;
      const transform = `translate(${width <= 760 ? -vertical : horizontal},${width <= 760 ? horizontal : vertical})`;
      await page.waitForFunction(({id,transform}) => document.querySelector(`[data-gaia-hex="${id}"]`)?.getAttribute('transform') === transform, {id:orientationHex.id,transform});
      await bounds(page, `${width} orientation change without state update`);
    }
    const touchContext = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const touchPage = await touchContext.newPage();
    touchPage.on('pageerror', error => errors.push(error.message));
    await touchPage.route('https://fonts.googleapis.com/**', route => route.abort());
    await touchPage.goto(base);
    await touchPage.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
    await touchPage.evaluate(() => socket.emit('room:create', {name:'Gaia touch QA',game_type:'gaia_project'}));
    await touchPage.waitForFunction(() => currentGameType === 'gaia_project' && isGameAssetsLoaded('gaia_project'));
    await touchPage.evaluate(() => {
      window.gaiaTestActions = [];
      sendAction = action => gaiaTestActions.push(action);
      setRoomControlsCollapsed(true);
    });
    await render(touchPage, 'public', 'galaxy');
    await touchPage.locator('[data-gaia-command="income"]').tap();
    await touchPage.keyboard.press('Tab');
    assert.equal(await touchPage.locator('[data-gaia-close]').evaluate(element => document.activeElement === element), true);
    await touchPage.keyboard.press('Escape');
    await touchPage.locator('[data-gaia-command="federations"]').tap();
    assert.equal(await touchPage.locator('.gaia-dialog .gaia-federation-item').count(), 2);
    await touchPage.locator('.gaia-modal').tap({position:{x:2,y:2}});
    assert.equal(await touchPage.locator('.gaia-modal').count(), 0);
    const creditsHint = touchPage.locator('.gaia-dashboard-resources [data-gaia-hint-key="credits"]');
    await creditsHint.tap();
    assert.equal(await touchPage.locator('.gaia-hint-banner').count(), 1);
    await touchPage.waitForTimeout(1500);
    await touchPage.locator('.gaia-dashboard-resources [data-gaia-hint-key="ore"]').tap();
    await touchPage.waitForTimeout(1700);
    assert.match(await touchPage.locator('.gaia-hint-banner').textContent(), /矿石/);
    await touchPage.waitForTimeout(1500);
    assert.equal(await touchPage.locator('.gaia-hint-banner').count(), 0);
    await touchPage.setViewportSize({width:390,height:640});
    const galaxy = touchPage.locator('#gaiaGalaxy');
    await galaxy.scrollIntoViewIfNeeded();
    const initialBox = await galaxy.getAttribute('viewBox');
    const session = await touchContext.newCDPSession(touchPage);
    await galaxy.evaluate(element => window.scrollTo(0,scrollY+element.getBoundingClientRect().top-350));
    const mapBounds = await galaxy.boundingBox();
    const start = {x:Math.round(mapBounds.x + mapBounds.width / 2),y:Math.round(mapBounds.y + Math.min(150,mapBounds.height/2))};
    const initialScroll = await touchPage.evaluate(() => scrollY);
    assert((await touchPage.evaluate(() => document.documentElement.scrollHeight)) > 640);
    await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[start]});
    for (const offset of [20,40,60,80]) {
      await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:start.x,y:start.y-offset}]});
      await touchPage.waitForTimeout(30);
    }
    await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await touchPage.waitForTimeout(300);
    assert.equal(await galaxy.getAttribute('viewBox'), initialBox);
    assert((await touchPage.evaluate(() => scrollY)) > initialScroll,JSON.stringify({initialScroll,mapBounds,start,after:await touchPage.evaluate(() => scrollY)}));
    assert.equal(await touchPage.locator('.gaia-panning,.gaia-map-action-dialog').count(), 0);
    await touchPage.locator('[data-gaia-command="zoom-in"]').tap();
    assert.equal(await touchPage.locator('.gaia-map-scroll').count(),0);
    await galaxy.scrollIntoViewIfNeeded();
    const zoomedBox = await galaxy.getAttribute('viewBox');
    const zoomedBounds = await galaxy.boundingBox();
    const zoomedStart = {x:Math.round(zoomedBounds.x+zoomedBounds.width/2),y:Math.round(zoomedBounds.y+zoomedBounds.height/2)};
    const zoomedScroll = await touchPage.evaluate(() => scrollY);
    await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[zoomedStart]});
    await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:zoomedStart.x+50,y:zoomedStart.y-60}]});
    await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:389,y:zoomedStart.y-80}]});
    await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    assert.notEqual(await galaxy.getAttribute('viewBox'),zoomedBox);
    assert.equal(await touchPage.evaluate(() => scrollY),zoomedScroll);
    assert.equal(await touchPage.locator('.gaia-panning,.gaia-map-action-dialog').count(),0);
    await touchPage.waitForTimeout(250);
    await touchPage.locator('[data-gaia-command="fit"]').tap();
    assert.equal(await galaxy.getAttribute('viewBox'), initialBox);
    assert.equal(await touchPage.locator('.gaia-map-scroll').count(),1);
    const touchHex = touchPage.locator('.gaia-hex.available').first();
    const touchHexId = await touchHex.getAttribute('data-gaia-hex');
    await touchHex.tap();
    assert.equal(await touchPage.locator('.gaia-map-action-dialog').count(), 1);
    const touchOptions = await touchPage.locator('.gaia-map-action-dialog [data-gaia-option]').evaluateAll(elements => elements.map(element => Number(element.dataset.gaiaOption)));
    assert.deepEqual(touchOptions, views.public.options.flatMap((option,index) => option.category === 'map' && option.action.hex === touchHexId ? [index] : []));
    assert(touchOptions.length > 0);
    await touchPage.keyboard.press('Escape');
    await touchPage.setViewportSize({width:390,height:844});
    await touchPage.locator('.gaia-tabs [data-gaia-tab="actions"]').tap();
    await touchPage.locator('.gaia-free-action:enabled').first().evaluate(card => {
      const touch = {bubbles:true,isPrimary:true,button:0,pointerId:97,pointerType:'touch',clientX:40,clientY:40};
      card.dispatchEvent(new PointerEvent('pointerdown',touch));
      card.dispatchEvent(new PointerEvent('pointermove',{...touch,clientY:95}));
      card.dispatchEvent(new PointerEvent('pointerup',{...touch,clientY:95}));
      card.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));
    });
    assert.equal(await touchPage.locator('.gaia-inline-overlay').count(),0);
    await touchPage.locator('.gaia-public-board').scrollIntoViewIfNeeded();
    const beforePageSwipe = await touchPage.evaluate(() => scrollY);
    await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:195,y:700}]});
    for (const position of [650,580,510,430]) {
      await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:195,y:position}]});
      await touchPage.waitForTimeout(30);
    }
    await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await touchPage.waitForTimeout(300);
    assert((await touchPage.evaluate(() => scrollY)) > beforePageSwipe);
    assert.equal(await touchPage.evaluate(() => gaiaTestActions.length), 0);
    await touchContext.close();
    assert.equal(await page.evaluate(() => gaiaTestActions.length), 0);
    assert.deepEqual(errors, []);
    console.log('gaia_project browser checks passed');
  } finally {
    await browser.close();
  }
})();
