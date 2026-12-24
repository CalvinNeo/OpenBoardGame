/* Wingspan (展翅翱翔) — browser UI.
 * Renders the wildlife preserve, hand, birdfeeder, goals and players, plus the
 * decision dialogs. Help, Hint and Explain use the shared widgets.
 */
(function () {
  'use strict';

  const GAME_ID = 'wingspan';
  const EXPLAIN_ATTR = 'data-wingspan-explain';
  const TIP_ATTR = 'data-wingspan-tip';
  const HABITATS = ['forest', 'grassland', 'wetland'];
  const FOODS = ['invertebrate', 'seed', 'fish', 'fruit', 'rodent'];
  const ALL_FOODS = FOODS.concat(['nectar']);
  const EGG_COST = [0, 1, 1, 2, 2];
  const PHOTO_BASE = '/static/assets/wingspan/birds/';
  const SET_BADGE = { base: 'Base', europe: 'Europe', oceania: 'Oceania' };

  const FOOD_ICON = { invertebrate: '🐛', seed: '🌾', fish: '🐟', fruit: '🍒', rodent: '🐭', nectar: '🌸', wild: '⭐' };
  const FOOD_NAME = {
    invertebrate: 'Invertebrate', seed: 'Seed', fish: 'Fish', fruit: 'Fruit', rodent: 'Rodent',
    nectar: 'Nectar', wild: 'Any food'
  };
  const HAB_ICON = { forest: '🌲', grassland: '🌿', wetland: '💧' };
  const HAB_NAME = { forest: 'Forest', grassland: 'Grassland', wetland: 'Wetland' };
  const NEST_ICON = { bowl: '🥣', cavity: '🕳️', ground: '🪨', platform: '🏗️', wild: '⭐', none: '—' };
  const NEST_NAME = { bowl: 'Bowl nest', cavity: 'Cavity nest', ground: 'Ground nest', platform: 'Platform nest', wild: 'Star nest', none: 'No nest' };
  const POWER_NAME = { brown: 'When activated', white: 'When played', pink: 'Once between turns', teal: 'Round end', yellow: 'Game end' };
  const ROW_ACTION = { forest: 'gain_food', grassland: 'lay_eggs', wetland: 'draw_cards' };
  const ROW_LABEL = { forest: 'Gain food', grassland: 'Lay eggs', wetland: 'Draw cards' };

  const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
  const icon = (food) => FOOD_ICON[food] || '';
  const foodLabel = (food) => (FOOD_NAME[food] || food) + '(' + icon(food) + ')';

  let view = null;
  let catalog = null;
  let catalogPromise = null;
  let selectedHandCard = null;
  let promptState = null;
  let dockedPromptId = null;
  let setupState = null;
  let helpWidget = null;
  let hintWidget = null;
  let explainWidget = null;
  let lastPhase = null;
  let lastPromptId = null;
  let lastRoundShown = 0;
  let finalShown = false;

  const explanations = {};
  const helpLang = () => (typeof window.obgHelpLang === 'function' ? window.obgHelpLang() : 'zh');
  const t2 = (zh, en) => (helpLang() === 'en' ? en : zh);

  // ---------------------------------------------------------------------
  // catalog
  // ---------------------------------------------------------------------
  function loadCatalog() {
    if (catalog) return Promise.resolve(catalog);
    if (!catalogPromise) {
      catalogPromise = fetch('/api/wingspan/catalog', { headers: { Accept: 'application/json' } })
        .then((response) => {
          if (!response.ok) throw new Error('Could not load the bird catalog (' + response.status + ').');
          return response.json();
        })
        .then((data) => {
          catalog = {
            birds: Object.fromEntries(data.birds.map((entry) => [entry.id, entry])),
            bonus: Object.fromEntries(data.bonus.map((entry) => [entry.id, entry])),
            goals: data.goals || {},
            tiles: data.tiles || [],
            mats: data.mats || {},
            eggCost: data.egg_cost || EGG_COST,
            credits: data.credits || {}
          };
          registerCatalogExplanations();
          return catalog;
        })
        .catch((error) => {
          catalogPromise = null;
          throw error;
        });
    }
    return catalogPromise;
  }

  const bird = (id) => (catalog && catalog.birds[id]) || null;
  const bonusCard = (id) => (catalog && catalog.bonus[id]) || null;
  const goalSide = (id) => (catalog && catalog.goals[id]) || null;
  const photoUrl = (id) => PHOTO_BASE + id + '.jpg';

  // ---------------------------------------------------------------------
  // small view helpers
  // ---------------------------------------------------------------------
  const me = () => (view ? view.players.find((entry) => entry.player_id === view.you) : null);
  const playerById = (pid) => (view ? view.players.find((entry) => entry.player_id === pid) : null);
  const nameOf = (pid) => (playerById(pid)?.name || pid);
  const myTurn = () => !!view && view.phase === 'playing' && view.active === view.you && !view.prompts.length;
  const myPrompt = () => (view && view.prompts ? view.prompts[0] || null : null);

  function rowSlots(player, hab) {
    const out = [];
    const cells = player.board[hab] || [];
    const seen = new Set();
    cells.forEach((uid, col) => {
      if (!uid || seen.has(uid)) return;
      const slot = player.slots[uid];
      if (!slot || slot.col !== col) return;
      seen.add(uid);
      out.push(slot);
    });
    return out;
  }
  const birdCount = (player, hab) => rowSlots(player, hab).length;
  function firstEmptyCol(player, hab) {
    const cells = player.board[hab] || [];
    for (let col = 0; col < cells.length; col += 1) if (!cells[col]) return col;
    return -1;
  }
  const emptyCols = (player, hab) => {
    const out = [];
    (player.board[hab] || []).forEach((uid, col) => { if (!uid) out.push(col); });
    return out;
  };
  const totalEggs = (player) => Object.values(player.slots).reduce((sum, slot) => sum + slot.eggs, 0);
  const totalBirds = (player) => HABITATS.reduce((sum, hab) => sum + birdCount(player, hab), 0);
  const totalFood = (player) => ALL_FOODS.reduce((sum, food) => sum + (player.food[food] || 0), 0);
  const cachedTotal = (slot) => Object.values(slot.cached || {}).reduce((sum, n) => sum + n, 0);

  function matInfo(hab, birdsInRow) {
    const mat = catalog.mats[view.mat] || catalog.mats.base;
    const row = mat[hab];
    const index = Math.min(Math.max(birdsInRow, 0), 5);
    return { amount: row.amount[index], bonus: row.bonus[index], kind: row.kind, reset: row.reset[index] };
  }

  function foodCostHtml(b) {
    const parts = [];
    Object.entries(b.food.fixed || {}).forEach(([food, count]) => {
      parts.push(icon(food) + (count > 1 ? '×' + count : ''));
    });
    let html = parts.join('+');
    if (b.food.choice && b.food.choice.length) {
      html += (html ? '+' : '') + b.food.choice.map(icon).join('/');
    }
    return html || '⊘';
  }

  function foodCostText(b) {
    const parts = [];
    Object.entries(b.food.fixed || {}).forEach(([food, count]) => {
      parts.push(count + ' ' + foodLabel(food));
    });
    let text = parts.join(' + ');
    if (b.food.choice && b.food.choice.length) {
      text += (text ? ' + ' : '') + 'one of ' + b.food.choice.map(foodLabel).join(' / ');
    }
    return text || 'no food';
  }

  const nestText = (b) => NEST_NAME[b.nest] + '(' + NEST_ICON[b.nest] + ')';
  const habText = (b) => b.habitats.map((hab) => HAB_NAME[hab] + '(' + HAB_ICON[hab] + ')').join(', ');
  const wingspanText = (b) => (b.wingspan == null ? 'flightless (*)' : b.wingspan + ' cm');

  function powerText(b) {
    if (!b.power_text) return t2('没有能力。', 'No power.');
    return helpLang() === 'en' ? b.power_text : (b.power_zh || b.power_text);
  }

  // ---------------------------------------------------------------------
  // lobby configuration (Room Control)
  // ---------------------------------------------------------------------
  window.getWingspanConfig = function () {
    const europe = document.getElementById('wingspanSetEurope');
    const oceania = document.getElementById('wingspanSetOceania');
    const goalBoard = document.getElementById('wingspanGoalBoard');
    const mat = document.getElementById('wingspanMat');
    return {
      sets: { base: true, europe: !europe || europe.checked, oceania: !oceania || oceania.checked },
      goal_board: goalBoard ? goalBoard.value : 'green',
      mat: mat ? mat.value : 'auto'
    };
  };

  let wingspanConfigRoomId = null;
  window.updateWingspanConfigRow = function () {
    const box = document.getElementById('wingspanConfigBox');
    if (!box) return;
    const room = typeof currentRoomState === 'undefined' ? null : currentRoomState;
    const show = !!room && room.game_type === GAME_ID && room.status === 'lobby';
    box.classList.toggle('hidden', !show);
    box.setAttribute('aria-hidden', String(!show));
    if (!show) {
      wingspanConfigRoomId = null;
      return;
    }
    if (wingspanConfigRoomId === room.room_id) return;
    wingspanConfigRoomId = room.room_id;
    const config = room.game_config || {};
    const europe = document.getElementById('wingspanSetEurope');
    const oceania = document.getElementById('wingspanSetOceania');
    const goalBoard = document.getElementById('wingspanGoalBoard');
    const mat = document.getElementById('wingspanMat');
    if (europe) europe.checked = config.sets ? config.sets.europe !== false : true;
    if (oceania) oceania.checked = config.sets ? config.sets.oceania !== false : true;
    if (goalBoard) goalBoard.value = config.goal_board === 'blue' ? 'blue' : 'green';
    if (mat) mat.value = ['auto', 'base', 'oceania'].includes(config.mat) ? config.mat : 'auto';
  };

  // ---------------------------------------------------------------------
  // Help
  // ---------------------------------------------------------------------
  const WINGSPAN_HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: '展翅翱翔 · Wingspan', en: 'Wingspan · 展翅翱翔' },
    basic: {
      win: {
        zh: '四轮结束后总分最高的人获胜。分数来自鸟牌上的分值、奖励卡、每轮目标、鸟蛋(🥚)、鸟身上缓存的食物、塞在鸟下面的牌，大洋洲扩展还包括每个栖息地里已花费的花蜜(🌸)。',
        en: 'After four rounds the highest total wins. You score the points printed on birds, bonus cards, end-of-round goals, eggs(🥚), food cached on birds and cards tucked under birds, plus spent nectar(🌸) per habitat with Oceania.'
      },
      turn: {
        zh: '轮到你时选一个行动：打出一只鸟，或者激活森林(🌲)获取食物、草原(🌿)下蛋、湿地(💧)抽牌。激活一行时，从右到左依次触发这一行的棕色能力。',
        en: 'On your turn take one action: play a bird, or activate Forest(🌲) to gain food, Grassland(🌿) to lay eggs, or Wetland(💧) to draw cards. Activating a row triggers its brown powers from right to left.'
      },
      key: {
        zh: '同一行里的鸟越多，这一行的行动越强。鸟蛋(🥚)既是把鸟放到后面几列的费用，也是终局的分数，所以要先铺便宜的小鸟，再让引擎转起来。',
        en: 'More birds in a row make its action stronger. Eggs(🥚) pay for later columns and also score at the end, so lay cheap birds first and let the engine run.'
      }
    },
    sections: [
      {
        id: 'flow',
        label: { zh: '一局怎么进行', en: 'How a game runs' },
        html: {
          zh: '<h3>开局</h3><p>每人发 5 张鸟牌和 2 张奖励卡，再拿 5 个食物标记(🐛 🌾 🐟 🍒 🐭 各 1 个)，大洋洲扩展另加 1 个花蜜(🌸)。你最多保留 5 张鸟牌，每保留 1 张就要弃掉 1 个食物，再从 2 张奖励卡里留 1 张。托盘里始终明置 3 张鸟牌，喂食器里放 5 颗骰子。</p><h3>四个轮次</h3><p>一轮里大家轮流行动，直到所有人都用完行动方块。四轮分别有 8、7、6、5 个方块，每轮结束都要拿 1 个方块去标记本轮目标，所以行动会越来越少。每轮结束按目标计分、换掉托盘里的 3 张牌，起始玩家标记顺时针传给下一个人。</p><h3>回合与等待</h3><p>这是一个轮流行动的游戏，别人行动时你能看到发生了什么。粉色能力会在别人的回合里触发，轮到你决定时会在屏幕上弹出选择框，你可以把它暂时收起去看自己的面板。</p>',
          en: '<h3>Setup</h3><p>Everyone is dealt 5 bird cards and 2 bonus cards and takes 5 food tokens, one each of Invertebrate(🐛), Seed(🌾), Fish(🐟), Fruit(🍒) and Rodent(🐭), plus 1 Nectar(🌸) with Oceania. Keep up to 5 bird cards, discarding 1 food token for each bird you keep, and keep 1 of the 2 bonus cards. The tray shows 3 face-up birds and the birdfeeder holds 5 dice.</p><h3>Four rounds</h3><p>Players take turns until everyone has used their action cubes: 8, 7, 6 and 5 across the four rounds, because one cube each round marks your goal score. Each round ends with goal scoring, a fresh tray and the first-player token passing clockwise.</p><h3>Turns and waiting</h3><p>Players act one at a time and you can see what happens. Pink powers trigger on other players\' turns. When a decision is yours, a dialog opens, and you can dock it to inspect your preserve.</p>'
        }
      },
      {
        id: 'actions',
        label: { zh: '四个行动', en: 'The four actions' },
        html: {
          zh: '<h3>1. 打出一只鸟</h3><p>从手牌选一张鸟，支付它的食物费用和所在列的鸟蛋费用，再放进对应栖息地最左边的空位。列的蛋费从左到右是 0、1、1、2、2，费用要从自己面板上的鸟蛋里弃掉。野食(⭐)可以用任何一种食物支付。打出鸟时还可以用任意 2 个食物代替 1 个需要的食物。打出时只触发这只鸟的白色「打出时」能力。</p><h3>2. 获取食物（森林🌲）</h3><p>从喂食器里拿食物。方块放在这一行最左边的空位上，拿到多少取决于那个位置：0 只鸟 1 个，之后依次是 1、2、2、3 个，一行放满 5 只鸟时仍有第 6 个行动位。喂食器空了立刻重掷 5 颗。如果里面的骰子全部同一面，你可以在拿食物前重掷。</p><h3>3. 下蛋（草原🌿）</h3><p>按位置拿 2、2、3、3、4、4 个鸟蛋(🥚)，放到任何有空位的鸟上。放不下的蛋作废。</p><h3>4. 抽鸟牌（湿地💧）</h3><p>按位置抽 1、1、2、2、3、3 张，可以从牌库顶或托盘里自由搭配。</p><h3>行动位的附加选项</h3><p>基础玩家板上第 2、4、6 个行动位各有一个可选的兑换：森林里弃 1 张手牌多拿 1 个食物，草原里付 1 个食物多下 1 个蛋，湿地里弃 1 个蛋多抽 1 张牌。大洋洲玩家板换成新的数值和兑换，并且森林、湿地的第 2、4 位可以付 1 个食物重置喂食器或托盘。</p>',
          en: '<h3>1. Play a bird</h3><p>Choose a bird from your hand, pay its food cost and the egg cost of its column, and place it in the leftmost empty slot of a matching habitat. Column egg costs are 0, 1, 1, 2, 2 and are paid from eggs on your birds. Any food(⭐) may be paid with any food, and when playing a bird any 2 food tokens may stand in for 1 required token. Only the bird\'s white "when played" power triggers.</p><h3>2. Gain food (Forest🌲)</h3><p>Take food from the birdfeeder. The cube goes on the leftmost empty slot and that slot sets the amount: 1, 1, 2, 2, 3, and a sixth action space when the row is full. An empty feeder is refilled at once, and if every die shows the same face you may reroll before taking food.</p><h3>3. Lay eggs (Grassland🌿)</h3><p>Lay 2, 2, 3, 3, 4 or 4 eggs(🥚) by slot, on any birds with room. Excess eggs are lost.</p><h3>4. Draw bird cards (Wetland💧)</h3><p>Draw 1, 1, 2, 2, 3 or 3 cards by slot, mixing the deck and the face-up tray as you like.</p><h3>Slot conversions</h3><p>On the base mat, spaces 2, 4 and 6 offer an optional conversion: discard a card for +1 food in Forest, pay 1 food for +1 egg in Grassland, discard 1 egg for +1 card in Wetland. The Oceania mat changes the amounts and lets spaces 2 and 4 reset the birdfeeder or tray for 1 food.</p>'
        }
      },
      {
        id: 'powers',
        label: { zh: '鸟的能力', en: 'Bird powers' },
        html: {
          zh: '<h3>五种颜色</h3><ul><li><b>棕色</b>：这一行被激活时触发，从右到左依次结算。</li><li><b>白色</b>：鸟被打出时触发一次，没有能力的鸟也按白色看待。</li><li><b>粉色</b>：在别人的回合里触发，每两个自己的回合之间只能用一次，轮到你行动时重置。</li><li><b>青色</b>（欧洲扩展）：每轮结束时触发，之后每一轮都会再触发。</li><li><b>黄色</b>（大洋洲扩展）：四轮全部结束后触发一次，然后才做终局计分。</li></ul><p>所有能力都是可选的：收益可以放弃，但只要用了能力就必须付清它的费用。</p><h3>常见关键词</h3><ul><li><b>缓存</b>：把食物标记放到鸟牌上，游戏结束每个算 1 分，平时不能花（少数鸟例外）。</li><li><b>塞牌</b>：把牌面朝下放到鸟下面，每张终局算 1 分。</li><li><b>掠食者(🦅)</b>：掷出所有不在喂食器里的骰子，或查看牌库顶的牌，满足条件才算成功。</li><li><b>鸟群</b>：把牌塞到这只鸟下面。</li></ul><p>会飞不起来的鸟翼展记作 *，在所有比翼展的能力、奖励卡和目标里都能当作任意翼展。</p>',
          en: '<h3>Five colours</h3><ul><li><b>Brown</b>: triggers when its row is activated, resolved right to left.</li><li><b>White</b>: triggers once when the bird is played. Birds with no power count as white.</li><li><b>Pink</b>: triggers on another player\'s turn, once between two of your own turns, and resets when your turn starts.</li><li><b>Teal</b> (Europe): triggers at the end of every round after it is played.</li><li><b>Yellow</b> (Oceania): triggers once after round 4, before final scoring.</li></ul><p>Every power is optional: you may decline a benefit, but using a power means paying its cost in full.</p><h3>Keywords</h3><ul><li><b>Cache</b>: put a food token on the bird. It scores 1 point at the end and cannot be spent (a few birds say otherwise).</li><li><b>Tuck</b>: put a card face-down under the bird. Each scores 1 point.</li><li><b>Predator(🦅)</b>: roll the dice outside the birdfeeder, or look at the top card of the deck. It succeeds only on a match.</li><li><b>Flocking</b>: tuck cards behind the bird.</li></ul><p>Flightless birds print * as their wingspan and count as any wingspan for powers, bonus cards and goals.</p>'
        }
      },
      {
        id: 'nectar',
        label: { zh: '花蜜与大洋洲', en: 'Nectar and Oceania' },
        html: {
          zh: '<h3>花蜜(🌸)什么时候是万能的</h3><p>花蜜是大洋洲扩展新增的第六种食物。支付鸟牌的食物费用、使用带野食(⭐)的鸟能力、或者支付玩家板上的行动兑换时，花蜜可以当作任何食物。但鸟能力如果点名要某一种食物，例如弃 1 个种子(🌾)，就不能用花蜜代替。</p><h3>回合结束</h3><p>每轮结束时，个人供应堆里没用掉的花蜜全部弃掉。已经花在某个栖息地上的花蜜、以及缓存到鸟牌上的花蜜不会弃掉。</p><h3>终局奖励</h3><p>花在哪里就要放到哪一行的「已花费花蜜」区。终局时每个栖息地单独排名：花蜜最多的人得 5 分，第二多得 2 分，至少要有 1 个花蜜才能得分。平手时把名次的分相加再平分，向下取整。</p><h3>新的骰子与玩家板</h3><p>启用大洋洲扩展后，喂食器换成带花蜜面的新骰子，玩家板也换成大洋洲版。规则书没有公开每颗骰子的六个面，本实现按「3 颗普通骰子 + 2 颗花蜜骰子」处理。</p>',
          en: '<h3>When nectar(🌸) is wild</h3><p>Nectar is the sixth food type from Oceania. It is wild when you pay a bird\'s food cost, use a bird power showing any food(⭐), or pay for a player-mat conversion. When a power names a specific food, such as discarding 1 seed(🌾), nectar cannot stand in.</p><h3>End of round</h3><p>Any nectar left in your personal supply is discarded at the end of each round. Nectar already spent in a habitat or cached on a bird stays.</p><h3>End of game</h3><p>Spend nectar in the row where it was used. Each habitat scores separately: most nectar 5 points, second most 2 points, and you need at least 1 nectar to score. Ties add the tied places together and divide, rounded down.</p><h3>New dice and mat</h3><p>With Oceania the birdfeeder uses nectar dice and the Oceania player mat. The rulebook does not publish the six faces of each die, so this implementation uses three regular dice plus two nectar dice.</p>'
        }
      },
      {
        id: 'scoring',
        label: { zh: '目标与计分', en: 'Goals and scoring' },
        html: {
          zh: '<h3>轮末目标</h3><p>开局随机翻出 4 块目标板，分别对应四轮。绿色面按名次给分，四轮的第 1、2、3 名依次是 4/1/0、5/2/1、6/3/2、7/4/3 分，第 4、5 名 0 分。至少要有 1 个被计数的项目才能得分。平手时并排名次，下一名不再单独给奖：把被占用的名次分相加后平分，向下取整。蓝色面不排名，每人每个被计数的项目得 1 分，最多 5 分。</p><h3>终局计分</h3><table><thead><tr><th>项目</th><th>算法</th></tr></thead><tbody><tr><th>鸟牌</th><td>每张已打出的鸟牌上的分值</td></tr><tr><th>奖励卡</th><td>每张奖励卡按它印的条件和档位给分</td></tr><tr><th>轮末目标</th><td>四轮目标各结算一次，分数累计</td></tr><tr><th>鸟蛋(🥚)</th><td>每个 1 分</td></tr><tr><th>缓存的食物</th><td>每个 1 分</td></tr><tr><th>塞牌(🃏)</th><td>每张 1 分</td></tr><tr><th>花蜜(🌸)</th><td>大洋洲扩展：每个栖息地 5 / 2 分</td></tr></tbody></table><p>总分相同比谁手里剩下的食物多，仍然相同就共享胜利。星形巢(⭐)在任何与巢有关的目标和奖励卡里都算任意一种巢。</p>',
          en: '<h3>End-of-round goals</h3><p>Four goal tiles are revealed at setup, one per round. The green board ranks players: 1st, 2nd and 3rd score 4/1/0, 5/2/1, 6/3/2 and 7/4/3 in rounds 1 to 4, and 4th or 5th score 0. You need at least 1 counted item to score. Tied players share the places they occupy: add those places together and divide, rounded down, and the next place is not awarded. The blue board scores 1 point per counted item, up to 5, with no ranking.</p><h3>Final scoring</h3><table><thead><tr><th>Part</th><th>How it scores</th></tr></thead><tbody><tr><th>Birds</th><td>the points printed on every played bird</td></tr><tr><th>Bonus cards</th><td>each bonus card scores by its printed condition and tiers</td></tr><tr><th>Round goals</th><td>points from all four rounds</td></tr><tr><th>Eggs(🥚)</th><td>1 point each</td></tr><tr><th>Cached food</th><td>1 point each</td></tr><tr><th>Tucked cards(🃏)</th><td>1 point each</td></tr><tr><th>Nectar(🌸)</th><td>Oceania: 5 / 2 per habitat</td></tr></tbody></table><p>Ties go to the player with the most unused food. If still tied, the victory is shared. Star nests(⭐) count as any nest type for every goal and bonus card.</p>'
        }
      },
      {
        id: 'screen',
        label: { zh: '界面怎么用', en: 'Using the screen' },
        html: {
          zh: '<h3>整体布局</h3><p>下面是手机版的界面，编号对应说明。</p><ol class="ws-help-legend"><li><b>状态栏</b>：当前轮次、轮到谁、你还有几个行动方块，以及本轮目标。</li><li><b>你的保护区</b>：三行栖息地，每行最左边是可以点的行动位，上面写着这次行动能拿多少。行里最多放 5 只鸟，空位上标着把鸟放进这一列要付几个蛋。</li><li><b>手牌</b>：点一张牌会出现「Play into」和可选栖息地，手牌下方同时显示这只鸟的名字与能力，再确认支付。</li></ol><figure class="ws-help-figure"><img src="/static/assets/wingspan/help_board.png?v=2" alt="展翅翱翔手机版界面" loading="lazy"></figure><ol class="ws-help-legend" start="4"><li><b>食物与方块</b>：你的食物标记、已花费的花蜜、剩余行动方块和奖励卡。</li><li><b>喂食器与托盘</b>：5 颗骰子和 3 张明置鸟牌，抽牌时可以从这里选。</li><li><b>轮末目标</b>：四轮的目标和每轮结束时的得分。</li><li><b>玩家</b>：点名字可以看别人的保护区。</li></ol><p>需要你做决定时会弹出选择框。点「Dock」可以把它收成一条横幅，先去看面板，点横幅就能重新打开。点任意鸟牌可以看到大图、完整能力、趣闻和照片署名。</p>',
          en: '<h3>The layout</h3><p>The phone layout is shown below and the numbers match the list.</p><ol class="ws-help-legend"><li><b>Status bar</b>: the round, whose turn it is, your remaining action cubes and this round\'s goal.</li><li><b>Your preserve</b>: three habitat rows. The left end of each row is its action space and shows what the action gives now. A row holds up to 5 birds, and each empty slot shows the egg cost of playing a bird there.</li><li><b>Your hand</b>: tap a card to get Play into with its habitats, and the bird name and power appear underneath before you confirm the payment.</li></ol><figure class="ws-help-figure"><img src="/static/assets/wingspan/help_board.png?v=2" alt="Wingspan on a phone" loading="lazy"></figure><ol class="ws-help-legend" start="4"><li><b>Food and cubes</b>: your food tokens, spent nectar, remaining action cubes and bonus cards.</li><li><b>Birdfeeder and tray</b>: 5 dice and 3 face-up birds you can draw.</li><li><b>Goals</b>: the four end-of-round goals and what each round paid.</li><li><b>Players</b>: tap a name to inspect another preserve.</li></ol><p>Decisions open in a dialog. Press Dock to collapse it into a banner while you inspect the board, then tap the banner to reopen it. Tap any bird card for the large photo, full power text, fun fact and photo credit.</p>'
        }
      }
    ]
  };

  // ---------------------------------------------------------------------
  // Explain
  // ---------------------------------------------------------------------
  function registerCatalogExplanations() {
    Object.values(catalog.birds).forEach((b) => {
      explanations['card:' + b.id] = {
        zh: birdExplainText(b, 'zh'),
        en: birdExplainText(b, 'en')
      };
    });
    Object.values(catalog.bonus).forEach((card) => {
      explanations['bonus:' + card.id] = {
        zh: bonusExplainText(card, 'zh'),
        en: bonusExplainText(card, 'en')
      };
    });
    Object.values(catalog.goals).forEach((goal) => {
      explanations['goal:' + goal.id] = {
        zh: goalExplainText(goal, 'zh'),
        en: goalExplainText(goal, 'en')
      };
    });
  }

  function birdExplainText(b, lang) {
    const name = lang === 'en' ? b.name : b.name + '（' + b.name_zh + '）';
    const header = name + ' · ' + b.points + (lang === 'en' ? ' pts' : ' 分') + ' · ' + habText(b);
    const cost = (lang === 'en' ? 'Food cost: ' : '食费：') + foodCostText(b);
    const stats = (lang === 'en' ? 'Nest: ' : '巢：') + nestText(b) + ' · ' + (lang === 'en' ? 'Eggs: ' : '蛋位：') + b.eggs
      + ' · ' + (lang === 'en' ? 'Wingspan: ' : '翼展：') + wingspanText(b);
    const power = (b.power_color ? POWER_NAME[b.power_color] + ': ' : '') + (lang === 'en' ? b.power_text : (b.power_zh || b.power_text));
    return header + '. ' + cost + '. ' + stats + '. ' + power;
  }

  function bonusExplainText(card, lang) {
    const name = lang === 'en' ? card.name : card.name + '（' + card.name_zh + '）';
    const condition = lang === 'en' ? card.condition : (card.condition_zh || card.condition);
    const vp = lang === 'en' ? card.vp : (card.vp_zh || card.vp);
    const note = lang === 'en' ? card.explanatory : card.explanatory_zh;
    return (lang === 'en' ? 'Bonus card. ' : '奖励卡。') + name + ': ' + condition + '. ' + (lang === 'en' ? 'Scores ' : '计分：') + vp
      + (note ? '. ' + note : '') + (lang === 'en' ? '. Bonus cards are private and score at the end of the game.' : '。奖励卡是暗牌，只在终局计分。');
  }

  function goalExplainText(goal, lang) {
    const name = lang === 'en' ? goal.name : goal.name_zh;
    const board = view && view.goal_board === 'blue';
    const scoring = lang === 'en'
      ? (board ? 'Blue board: 1 point per counted item, maximum 5.' : 'Green board: ranked 1st, 2nd and 3rd; you need at least 1 item to score.')
      : (board ? '蓝色面：每个被计数的项目 1 分，最多 5 分。' : '绿色面：按名次给分，至少要有 1 个被计数的项目才能得分。');
    return (lang === 'en' ? 'End-of-round goal: ' : '轮末目标：') + name + '. ' + scoring;
  }

  Object.assign(explanations, {
    status: {
      zh: '状态栏。显示当前轮次、轮到谁、你剩余的行动方块，以及这一轮的目标。每轮的行动方块数是 8、7、6、5。',
      en: 'The status bar. It shows the round, whose turn it is, your remaining action cubes and this round\'s goal. Rounds give you 8, 7, 6 and 5 cubes.'
    },
    dock: {
      zh: '被收起的决定。点这条横幅可以重新打开选择框，不会丢掉当前进度。',
      en: 'A docked decision. Tap the banner to reopen the dialog without losing your place.'
    },
    board: {
      zh: '你的保护区。三行栖息地分别是森林(🌲)获取食物、草原(🌿)下蛋、湿地(💧)抽牌。每行最左边是行动位，行里的鸟越多行动越强；鸟牌从左到右的蛋费是 0、1、1、2、2。',
      en: 'Your preserve. The three rows are Forest(🌲) for food, Grassland(🌿) for eggs and Wetland(💧) for cards. The left end of each row is its action space, and more birds make the action stronger. Playing a bird costs 0, 1, 1, 2 or 2 eggs by column.'
    },
    row_forest: {
      zh: '森林(🌲)行动：获取食物。把行动方块放在这一行最左边的空位，从喂食器拿对应数量的食物，然后从右到左触发这一行的棕色能力。',
      en: 'Forest(🌲) action: gain food. Place the cube on the leftmost empty slot, take that many food tokens from the birdfeeder, then trigger the row\'s brown powers right to left.'
    },
    row_grassland: {
      zh: '草原(🌿)行动：下蛋。把行动方块放在这一行最左边的空位，把对应数量的鸟蛋(🥚)放到任何有空位的鸟上，然后从右到左触发这一行的棕色能力。',
      en: 'Grassland(🌿) action: lay eggs. Place the cube on the leftmost empty slot, put that many eggs(🥚) on any birds with room, then trigger the row\'s brown powers right to left.'
    },
    row_wetland: {
      zh: '湿地(💧)行动：抽鸟牌。把行动方块放在这一行最左边的空位，从牌库顶或托盘里抽对应数量的牌，然后从右到左触发这一行的棕色能力。',
      en: 'Wetland(💧) action: draw bird cards. Place the cube on the leftmost empty slot, draw that many cards from the deck or tray, then trigger the row\'s brown powers right to left.'
    },
    hand: {
      zh: '你的手牌。轮到你时可以点一张牌把它打进保护区：先选栖息地，再支付食物和鸟蛋费用。手牌数量没有上限。',
      en: 'Your hand. On your turn tap a card to play it: choose a habitat, then pay its food and egg cost. There is no hand limit.'
    },
    supply: {
      zh: '你的食物标记和行动方块。食物用来支付鸟牌的费用；剩余的行动方块就是这一轮你还能行动几次。奖励卡是暗牌，只在终局计分。',
      en: 'Your food tokens and action cubes. Food pays for birds, and each remaining cube is one more action this round. Bonus cards are private and score at the end.'
    },
    feeder: {
      zh: '喂食器和托盘。喂食器里的 5 颗骰子决定你能拿什么食物，骰子被拿走后要等喂食器重掷。托盘里明置 3 张鸟牌，抽牌行动可以直接从这里拿。',
      en: 'The birdfeeder and tray. The 5 dice show which food you can take; taken dice stay out until the feeder is refilled. The tray holds 3 face-up birds you can draw directly.'
    },
    goals: {
      zh: '轮末目标。四轮各有一块目标板，每轮结束时按名次或按数量结算一次，分数累计到终局。',
      en: 'End-of-round goals. One goal per round, scored when the round ends and added to your final total.'
    },
    players: {
      zh: '所有玩家的概况。点名字可以打开别人的保护区，查看他们打出的鸟和食物。',
      en: 'Every player at a glance. Tap a name to open that preserve and inspect their birds and food.'
    },
    log: {
      zh: '历史记录。列出最近发生的事件，方便回看别人的行动。',
      en: 'History. A short list of recent events so you can catch up on what others did.'
    },
    prompt: {
      zh: '当前需要你做的决定。所有能力都是可选的，你可以放弃收益；如果选择使用，就必须付清费用。',
      en: 'The decision waiting for you. Every power is optional: you may decline a benefit, but using a power means paying its cost.'
    }
  });

  function setupWidgets() {
    if (helpWidget || typeof window.obgCreateHelp !== 'function') return;
    helpWidget = window.obgCreateHelp(WINGSPAN_HELP);
    hintWidget = window.obgCreateHint({
      gameId: GAME_ID,
      button: document.getElementById('wingspanHintBtn'),
      title: { zh: '提示', en: 'Hint' },
      render: (lang) => renderHint(lang)
    });
    explainWidget = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: EXPLAIN_ATTR,
      explanations,
      button: document.getElementById('wingspanExplainBtn'),
      bypass: ['#wingspanHelpBtn', '#wingspanExplainBtn', '#wingspanHintBtn', '.obg-hint-dialog', '.obg-help-dialog']
    });
    if (typeof window.obgRegisterGameHelp === 'function') {
      window.obgRegisterGameHelp(WINGSPAN_HELP);
    }
  }

  // ---------------------------------------------------------------------
  // Hint
  // ---------------------------------------------------------------------
  function bestPlay() {
    const player = me();
    if (!player) return null;
    let best = null;
    player.hand.forEach((id) => {
      const b = bird(id);
      if (!b) return;
      b.habitats.forEach((hab) => {
        const col = firstEmptyCol(player, hab);
        if (col < 0) return;
        const eggCost = EGG_COST[col];
        if (totalEggs(player) < eggCost) return;
        if (!canAffordFood(b, player)) return;
        const value = b.points + (b.power_color === 'brown' ? 2.5 : b.power_color ? 1.5 : 0) - 0.4 * eggCost;
        if (!best || value > best.value) best = { value, bird: b, hab, eggCost };
      });
    });
    return best;
  }

  function canAffordFood(b, player) {
    const items = paymentItems(b);
    const tokens = [];
    ALL_FOODS.forEach((food) => { for (let i = 0; i < (player.food[food] || 0); i += 1) tokens.push(food); });
    return canPay(items, tokens, b.food.choice || [], true);
  }

  function renderHint(lang) {
    if (!view) return '<p>—</p>';
    const player = me();
    const lines = [];
    const push = (zh, en) => lines.push(lang === 'en' ? en : zh);
    const name = (b) => (lang === 'en' ? b.name : b.name + '（' + b.name_zh + '）');
    if (view.phase === 'setup') {
      push('先看 5 张起始鸟牌：留下 2 到 3 张食费便宜、栖息地集中而且有棕色能力的鸟，每留 1 张就要弃 1 个食物。',
        'Start with the 5 dealt birds: keep 2 or 3 that are cheap, share a habitat and bring a brown power. Each bird you keep costs 1 food token.');
      push('奖励卡要挑能和这几张鸟配合的，泛用型的（生态学家、鸟类学家、远见领袖）通常更稳。',
        'Pick the bonus card that fits the birds you keep; broad cards such as Ecologist, Oologist and Visionary Leader are safer.');
    } else if (view.phase === 'round_end') {
      push('本轮目标已经结算。看完结果后点「Next Round」，所有人确认后才会开始下一轮。',
        'This round\'s goal is scored. Read the result, then press Next Round; the next round starts when everyone has confirmed.');
    } else if (view.phase === 'game_end') {
      push('对局结束。终局面板列出了每项得分来源，确认后可以再来一局。',
        'The game is over. The final panel lists every scoring category; confirm it when you are done.');
    } else {
      const play = bestPlay();
      if (play) {
        push('① 打出 ' + name(play.bird) + ' 到' + HAB_NAME[play.hab] + '（' + HAB_ICON[play.hab] + '），蛋费 ' + play.eggCost
          + '。先出鸟能尽早让引擎转起来，也能腾出列位。',
          '1. Play ' + name(play.bird) + ' into ' + HAB_NAME[play.hab] + ' (' + HAB_ICON[play.hab] + '), egg cost ' + play.eggCost
          + '. Early birds start your engine and open better action slots.');
      } else {
        push('① 现在没有打得起的鸟。先比较三行的行动位：森林拿食物、草原下蛋、湿地抽牌，哪一行的鸟最多、收益最高就先点哪一行。',
          '1. No bird is affordable right now. Compare the three action spaces and take the row that pays best: food in Forest, eggs in Grassland, cards in Wetland.');
      }
      const forestBirds = birdCount(player, 'forest');
      const grassBirds = birdCount(player, 'grassland');
      const wetBirds = birdCount(player, 'wetland');
      push('② 森林现在有 ' + forestBirds + ' 只鸟、草原 ' + grassBirds + ' 只、湿地 ' + wetBirds
        + ' 只。同一行的鸟越多，这一行的行动越强，所以把新鸟放进你打算常激活的那一行。',
        '2. Forest has ' + forestBirds + ' birds, Grassland ' + grassBirds + ', Wetland ' + wetBirds
        + '. More birds make the row\'s action stronger, so put new birds in the row you plan to activate most.');
      const goal = goalSide(view.goals[Math.min(view.round, 4) - 1]);
      if (goal) {
        const mine = view.goal_counts[view.you] || 0;
        push('③ 本轮目标是「' + goal.name_zh + '」，你现在是 ' + mine + '。如果离前一名只差一两个，就把行动花在这上面；差得多就按自己的引擎节奏走。',
          '3. This round\'s goal is ' + goal.name + ' and you have ' + mine
          + '. If one or two items would move you up a place, spend actions there; otherwise keep your engine running.');
      }
      push('④ 食物(🐛 🌾 🐟 🍒 🐭)要多留手牌里鸟需要的种类；鸟蛋(🥚)既是后几列的费用也是分数，后两轮多下蛋通常更划算。',
        '4. Keep the food types your hand needs, and remember that eggs(🥚) both pay for later columns and score, so laying eggs pays off late.');
    }
    return '<ol class="ws-hint-list">' + lines.map((line) => '<li>' + esc(line) + '</li>').join('') + '</ol>';
  }

  // ---------------------------------------------------------------------
  // payment helpers (mirror the server-side rules)
  // ---------------------------------------------------------------------
  function paymentItems(b) {
    const items = [];
    Object.entries(b.food.fixed || {}).forEach(([food, count]) => {
      for (let i = 0; i < count; i += 1) items.push(food);
    });
    if (b.food.choice && b.food.choice.length) items.push('choice');
    return items;
  }

  function tokenOk(item, food, choice) {
    if (item === 'wild') return FOODS.includes(food) || food === 'nectar';
    if (item === 'choice') return choice.includes(food) || food === 'nectar';
    if (item === 'nectar') return food === 'nectar';
    return food === item || food === 'nectar';
  }

  function canPay(required, tokens, choice, allowTwoForOne) {
    if (!required.length) return !tokens.length;
    const item = required[0];
    const rest = required.slice(1);
    const unique = Array.from(new Set(tokens));
    for (let i = 0; i < unique.length; i += 1) {
      const food = unique[i];
      if (!tokenOk(item, food, choice)) continue;
      const left = tokens.slice();
      left.splice(left.indexOf(food), 1);
      if (canPay(rest, left, choice, allowTwoForOne)) return true;
    }
    if (allowTwoForOne) {
      const plain = unique.filter((food) => food !== 'nectar').sort();
      for (let i = 0; i < plain.length; i += 1) {
        for (let j = i; j < plain.length; j += 1) {
          if (i === j && tokens.filter((food) => food === plain[i]).length < 2) continue;
          const left = tokens.slice();
          left.splice(left.indexOf(plain[i]), 1);
          left.splice(left.indexOf(plain[j]), 1);
          if (canPay(rest, left, choice, allowTwoForOne)) return true;
        }
      }
    }
    return false;
  }

  function autoPayment(b, have, nectarOk) {
    const required = paymentItems(b);
    const left = Object.assign({}, have);
    const spent = {};
    const add = (food) => {
      left[food] -= 1;
      spent[food] = (spent[food] || 0) + 1;
    };
    const unpaid = [];
    required.forEach((item) => {
      let options;
      if (item === 'wild') options = FOODS.slice().sort((a, c) => (left[c] || 0) - (left[a] || 0));
      else if (item === 'choice') options = b.food.choice.slice();
      else options = [item];
      const order = options.concat(nectarOk ? ['nectar'] : []);
      const pick = order.find((food) => (left[food] || 0) > 0);
      if (pick) add(pick);
      else unpaid.push(item);
    });
    for (let k = 0; k < unpaid.length * 2; k += 1) {
      let best = null;
      ALL_FOODS.forEach((food) => {
        if (food !== 'nectar' && (left[food] || 0) > 0 && (!best || left[food] > left[best])) best = food;
      });
      if (!best) return null;
      add(best);
    }
    return spent;
  }

  const spentTokens = (spent) => Object.entries(spent || {}).flatMap(([food, count]) => Array.from({ length: count }, () => food));

  function paymentValid(b, spent, nectarOk, skipItems, skipFood) {
    const required = paymentItems(b);
    if (skipFood && skipItems) {
      for (let i = 0; i < skipItems; i += 1) {
        const index = required.indexOf(skipFood);
        if (index >= 0) required.splice(index, 1);
      }
    }
    return canPay(required, spentTokens(spent), b.food.choice || [], true);
  }

  // ---------------------------------------------------------------------
  // rendering
  // ---------------------------------------------------------------------
  function birdTip(b) {
    const power = b.power_text ? ' — ' + (b.power_color ? POWER_NAME[b.power_color] + ': ' : '') + b.power_text : '';
    return b.name + ' · ' + b.name_zh + ' · ' + b.points + ' pts · food ' + foodCostText(b) + power;
  }

  function cardHtml(b, opts) {
    const options = opts || {};
    if (!b) return '';
    const color = b.power_color || 'none';
    const classes = ['ws-bird', 'ws-bird--' + color];
    if (options.selected) classes.push('is-selected');
    if (options.double) classes.push('ws-bird--double');
    const counts = [];
    if (options.slot) {
      if (options.slot.eggs) counts.push('🥚' + options.slot.eggs);
      Object.entries(options.slot.cached || {}).forEach(([food, count]) => {
        if (count) counts.push(icon(food) + (count > 1 ? '×' + count : ''));
      });
      if (options.slot.tucked) counts.push('🃏' + options.slot.tucked);
    }
    const meta = NEST_ICON[b.nest] + ' · ' + (b.wingspan == null ? '*' : b.wingspan + 'cm') + ' · ' + b.habitats.map((hab) => HAB_ICON[hab]).join('');
    const flags = (b.predator ? '🦅' : '') + (b.flocking ? '🐦' : '');
    return '<button type="button" class="' + classes.join(' ') + '" ' + (options.attrs || '') + ' ' + TIP_ATTR + '="' + esc(birdTip(b)) + '">'
      + '<img class="ws-bird-photo" src="' + esc(photoUrl(b.id)) + '" alt="" loading="lazy">'
      + '<span class="ws-bird-top"><span class="ws-cost">' + foodCostHtml(b) + '</span><span class="ws-points">' + b.points + '</span></span>'
      + '<span class="ws-bird-body">'
      + '<span class="ws-bird-name">' + esc(b.name) + '</span>'
      + '<span class="ws-bird-zh">' + esc(b.name_zh) + '</span>'
      + '<span class="ws-bird-meta">' + meta + '</span>'
      + (counts.length ? '<span class="ws-bird-counts">' + counts.join(' ') + '</span>' : '')
      + '</span>'
      + (flags ? '<span class="ws-bird-flags">' + flags + '</span>' : '')
      + '<span class="ws-power-bar"></span>'
      + '</button>';
  }

  function rowBenefit(hab, info) {
    const base = hab === 'forest' ? 'Take ' + info.amount + ' food'
      : hab === 'grassland' ? 'Lay ' + info.amount + ' eggs' : 'Draw ' + info.amount + ' cards';
    const extras = [];
    if (info.reset) extras.push(hab === 'forest' ? 'reset feeder for 1 food' : 'reset tray for 1 food');
    if (info.bonus) {
      if (info.kind === 'card_food') extras.push('discard a card for +1');
      else if (info.kind === 'food_egg') extras.push('pay 1 food for +1 egg');
      else if (info.kind === 'card_or_food_egg') extras.push('discard a card or food for +1 egg');
      else if (info.kind === 'egg_card') extras.push('discard 1 egg for +1 card');
      else if (info.kind === 'egg_or_nectar_card') extras.push('discard 1 egg or nectar for +1 card');
    }
    return esc(base) + (extras.length ? '<br><span class="ws-note">optional: ' + esc(extras.join('; ')) + '</span>' : '');
  }

  function emptySlotHtml(hab, col, isNext) {
    const cost = EGG_COST[col];
    const tip = 'Column ' + (col + 1) + ': playing a bird here costs ' + cost + (cost === 1 ? ' egg.' : ' eggs.');
    return '<div class="ws-slot"><div class="ws-slot-empty' + (isNext ? ' ws-slot-empty--next' : '') + '" ' + TIP_ATTR + '="' + esc(tip) + '">'
      + '<span class="ws-slot-empty-num">' + HAB_ICON[hab] + ' col ' + (col + 1) + '</span>'
      + '<span>' + (cost ? '🥚×' + cost : 'free') + '</span>'
      + '</div></div>';
  }

  function renderBoardFor(player, canAct) {
    return HABITATS.map((hab) => {
      const slots = rowSlots(player, hab);
      const info = matInfo(hab, slots.length);
      const cellsRaw = player.board[hab] || [];
      const nextCol = firstEmptyCol(player, hab);
      const cells = [];
      let col = 0;
      while (col < cellsRaw.length) {
        const uid = cellsRaw[col];
        if (!uid) {
          cells.push(emptySlotHtml(hab, col, col === nextCol));
          col += 1;
          continue;
        }
        const slot = player.slots[uid];
        if (!slot) {
          col += 1;
          continue;
        }
        const span = slot.span || 1;
        cells.push('<div class="ws-slot' + (span > 1 ? ' ws-slot--span2' : '') + '" data-wingspan-explain="slot:' + esc(uid) + '">'
          + cardHtml(bird(slot.bird), { slot, double: slot.double, attrs: 'data-ws-action="slot" data-uid="' + esc(uid) + '"' })
          + '</div>');
        col += span;
      }
      return '<div class="ws-row ws-row--' + hab + '">'
        + '<button type="button" class="ws-row-head' + (canAct ? ' ws-row-head--ready' : '') + '" data-ws-action="row" data-hab="' + hab + '"'
        + (canAct ? '' : ' disabled') + ' data-wingspan-explain="row_' + hab + '">'
        + '<span class="ws-row-title">' + HAB_ICON[hab] + ' ' + HAB_NAME[hab] + ' · ' + ROW_LABEL[hab] + '</span>'
        + '<span class="ws-row-benefit">' + rowBenefit(hab, info) + '</span>'
        + '</button>'
        + '<div class="ws-row-slots">' + cells.join('') + '</div>'
        + '</div>';
    }).join('');
  }

  function renderBoard() {
    const player = me();
    return player ? renderBoardFor(player, myTurn()) : '';
  }

  function handMaskHtml(b, player) {
    const habs = b.habitats.filter((hab) => firstEmptyCol(player, hab) >= 0);
    const buttons = habs.map((hab) => {
      const col = firstEmptyCol(player, hab);
      const cost = EGG_COST[col];
      return '<button type="button" data-ws-action="play-hab" data-card="' + esc(b.id) + '" data-hab="' + hab + '">'
        + HAB_ICON[hab] + ' ' + HAB_NAME[hab] + (cost ? ' 🥚' + cost : '') + '</button>';
    }).join('');
    return '<div class="ws-card-mask" role="group" aria-label="Play ' + esc(b.name) + '">'
      + '<div class="ws-card-mask-title">Play into</div>'
      + '<div class="ws-mask-habs">' + (buttons || '<span class="ws-mask-note">No room in its habitats.</span>') + '</div>'
      + '<div class="ws-mask-note">' + esc(foodCostText(b)) + '</div>'
      + '<div class="ws-mask-actions"><button type="button" data-ws-action="hand-cancel">Cancel</button></div>'
      + '</div>';
  }

  function handInfoHtml(b) {
    const lang = helpLang();
    const power = b.power_color ? (lang === 'en' ? b.power_text : (b.power_zh || b.power_text)) : 'No power.';
    const stats = [
      '<b>' + b.points + '</b> pts',
      b.habitats.map((hab) => HAB_ICON[hab] + ' ' + HAB_NAME[hab]).join(' / '),
      'food ' + foodCostHtml(b),
      nestText(b),
      'eggs ' + b.eggs,
      'wingspan ' + wingspanText(b),
      'beak ' + esc(b.facing)
    ].join(' · ');
    return '<div class="ws-hand-info" data-wingspan-explain="card:' + esc(b.id) + '">'
      + '<div class="ws-hand-info-head"><span><b>' + esc(b.name) + '</b> · ' + esc(b.name_zh) + '</span>'
      + '<button type="button" class="ws-btn" data-ws-action="card-detail" data-card="' + esc(b.id) + '">Details</button></div>'
      + '<div class="ws-hand-info-stats">' + stats + '</div>'
      + '<div class="ws-hand-info-power ws-detail-power--' + (b.power_color || 'none') + '">'
      + (b.power_color ? '<b>' + esc(POWER_NAME[b.power_color]) + ':</b> ' : '') + esc(power) + '</div>'
      + '</div>';
  }

  function renderHand() {
    const player = me();
    if (!player) return '';
    if (!player.hand.length) return '<div class="ws-hand-row"><div class="ws-hand-empty">Your hand is empty.</div></div>';
    const info = selectedHandCard && player.hand.includes(selectedHandCard) ? bird(selectedHandCard) : null;
    return '<div class="ws-hand-row">' + player.hand.map((id) => {
      const b = bird(id);
      if (!b) return '';
      const selected = selectedHandCard === id;
      const mask = selected && myTurn() ? handMaskHtml(b, player) : '';
      return '<div class="ws-hand-card" data-wingspan-explain="card:' + esc(id) + '">'
        + cardHtml(b, { attrs: 'data-ws-action="hand" data-card="' + esc(id) + '"' })
        + mask + '</div>';
    }).join('') + '</div>' + (info ? handInfoHtml(info) : '');
  }

  function renderSupply() {
    const player = me();
    if (!player) return '';
    const foods = ALL_FOODS.filter((food) => food !== 'nectar' || view.sets.includes('oceania')).map((food) => {
      const count = player.food[food] || 0;
      return '<span class="ws-token' + (count ? '' : ' ws-token--zero') + '" ' + TIP_ATTR + '="' + esc(FOOD_NAME[food]) + '">' + icon(food) + ' ' + count + '</span>';
    }).join('');
    const nectar = HABITATS.map((hab) => HAB_ICON[hab] + ' ' + (player.spent_nectar[hab] || 0)).join(' · ');
    const bonus = player.bonus.map((id) => {
      const card = bonusCard(id);
      return '<button type="button" class="ws-bonus-chip" data-ws-action="bonus" data-bonus="' + esc(id) + '" data-wingspan-explain="bonus:' + esc(id) + '">'
        + esc(card ? card.name + ' · ' + card.name_zh : id) + '</button>';
    }).join('');
    return '<div class="ws-card">'
      + '<div class="ws-section-title"><span>Your food & cubes</span><span>■ ' + player.cubes + ' left</span></div>'
      + '<div class="ws-supply-grid">' + foods + '</div>'
      + (view.sets.includes('oceania') ? '<div class="ws-subline">Spent nectar: ' + nectar + '</div>' : '')
      + '<div class="ws-bonus-list">' + (bonus || '<span class="ws-note">No bonus card.</span>') + '</div>'
      + '</div>';
  }

  function renderFeeder() {
    const dice = view.feeder.map((face) => '<span class="ws-die" ' + TIP_ATTR + '="Birdfeeder die: ' + esc(face) + '">'
      + face.split('/').map(icon).join('/') + '</span>').join('');
    const tray = view.tray.map((id, index) => (id
      ? '<div class="ws-slot" data-wingspan-explain="card:' + esc(id) + '">'
        + cardHtml(bird(id), { attrs: 'data-ws-action="tray" data-card="' + esc(id) + '" data-index="' + index + '"' }) + '</div>'
      : '<div class="ws-slot"><div class="ws-slot-empty">Empty</div></div>')).join('');
    return '<div class="ws-card">'
      + '<div class="ws-section-title"><span>Birdfeeder</span><span class="ws-deck-line">Deck ' + view.deck_count + ' · Discard ' + view.discard_count + '</span></div>'
      + '<div class="ws-dice">' + (dice || '<span class="ws-note">Refilling…</span>') + '</div>'
      + '<div class="ws-section-title" style="margin-top:6px"><span>Bird tray</span></div>'
      + '<div class="ws-tray">' + tray + '</div>'
      + '</div>';
  }

  function renderGoals() {
    const rows = view.goals.map((id, index) => {
      const goal = goalSide(id);
      const result = view.goal_results[index];
      const current = index + 1 === view.round && !result;
      const mine = result ? (result.counts[view.you] ?? 0) : (current ? (view.goal_counts[view.you] || 0) : null);
      const pts = result ? result.points[view.you] : null;
      return '<div class="ws-goal' + (current ? ' ws-goal--current' : '') + (result ? ' ws-goal--done' : '') + '" data-wingspan-explain="goal:' + esc(id) + '">'
        + '<span>R' + (index + 1) + ' · ' + esc(goal ? goal.name : id) + '<br><span class="ws-note">' + esc(goal ? goal.name_zh : '') + '</span></span>'
        + '<span class="ws-goal-count">' + (pts != null ? pts + ' pts' : mine != null ? 'you: ' + mine : '') + '</span>'
        + '</div>';
    }).join('');
    return '<div class="ws-card"><div class="ws-section-title"><span>End-of-round goals</span><span class="ws-note">'
      + (view.goal_board === 'blue' ? 'Blue board' : 'Green board') + '</span></div><div class="ws-goal-list">' + rows + '</div></div>';
  }

  function renderPlayers() {
    return '<div class="ws-card"><div class="ws-section-title"><span>Players</span></div><div class="ws-player-list">'
      + view.players.map((p) => {
        const active = p.player_id === view.active;
        const goalPts = (p.goal_points || []).reduce((sum, n) => sum + n, 0);
        return '<button type="button" class="ws-player' + (active ? ' ws-player--active' : '') + '" data-ws-action="player" data-pid="' + esc(p.player_id) + '">'
          + '<span class="ws-player-name">' + esc(p.name) + (p.is_bot ? ' 🤖' : '') + (p.player_id === view.you ? ' (you)' : '') + '</span>'
          + '<span class="ws-player-stats"><span>🦅 ' + totalBirds(p) + '</span><span>■ ' + p.cubes + '</span><span>🎯 ' + goalPts + '</span><span>🃏 ' + p.hand_count + '</span></span>'
          + '</button>';
      }).join('') + '</div></div>';
  }

  function renderStatus() {
    const player = me();
    const activeName = view.active ? nameOf(view.active) : '';
    let main = '';
    let sub = '';
    if (view.phase === 'setup') {
      main = player.setup_done ? 'Waiting for other players to choose their starting cards.'
        : 'Choose your starting birds, food and bonus card.';
    } else if (view.phase === 'playing') {
      if (myPrompt()) main = 'Your decision is waiting.';
      else if (view.active === view.you) main = 'Your turn — pick an action on your preserve or play a bird from your hand.';
      else main = 'Waiting for ' + activeName + '.';
      if (view.pending_players.length && !myPrompt()) sub = 'Deciding: ' + view.pending_players.map(nameOf).join(', ');
    } else if (view.phase === 'round_end_powers') {
      main = 'Round-end powers are resolving.';
    } else if (view.phase === 'game_end_powers') {
      main = 'Game-end powers are resolving.';
    } else if (view.phase === 'round_end') {
      main = 'Round ' + view.round + ' goal scored — press Next Round when you are ready.';
    } else if (view.phase === 'game_end') {
      main = 'Game over — review the final scores and confirm.';
    }
    const goal = goalSide(view.goals[Math.min(view.round, 4) - 1]);
    const badges = [
      '<span class="ws-badge">Round ' + view.round + '/4</span>',
      '<span class="ws-badge ws-badge--turn">' + (view.active ? esc(activeName) + (view.active === view.you ? ' · you' : '') : '—') + '</span>',
      '<span class="ws-badge">■ ' + player.cubes + '</span>',
      goal ? '<span class="ws-badge" data-wingspan-explain="goal:' + esc(goal.id) + '">🎯 ' + esc(goal.name) + '</span>' : ''
    ].join('');
    return '<span class="ws-status-main">' + esc(main)
      + (sub ? ' <span class="ws-status-sub">' + esc(sub) + '</span>' : '') + '</span>'
      + '<span class="ws-status-badges">' + badges + '</span>';
  }

  function renderDock() {
    const dock = document.getElementById('wingspanDock');
    const prompt = myPrompt();
    if (!prompt || dockedPromptId !== prompt.id) {
      dock.classList.add('hidden');
      dock.innerHTML = '';
      return;
    }
    dock.classList.remove('hidden');
    dock.innerHTML = '<span>Decision waiting: ' + esc(promptTitle(prompt)) + '</span>'
      + '<button type="button" class="ws-btn" data-ws-action="undock">Open</button>';
  }

  function render() {
    if (!view || !catalog) return;
    const lobby = document.getElementById('wingspanLobby');
    const table = document.getElementById('wingspanTable');
    if (!lobby || !table) return;
    const inGame = view.phase !== 'lobby';
    lobby.classList.toggle('hidden', inGame);
    table.classList.toggle('hidden', !inGame);
    if (!inGame) return;
    const hand = document.getElementById('wingspanHand');
    const handRow = document.querySelector('#wingspanHand .ws-hand-row');
    const handScroll = handRow ? handRow.scrollLeft : 0;
    const status = document.getElementById('wingspanStatus');
    status.innerHTML = renderStatus();
    status.classList.toggle('ws-status--yours', view.active === view.you || !!myPrompt());
    document.getElementById('wingspanBoard').innerHTML = renderBoard();
    hand.innerHTML = '<div class="ws-section-title"><span>Your hand (' + me().hand.length + ')</span>'
      + '<span class="ws-note">tap a card to play it</span></div>' + renderHand();
    document.getElementById('wingspanSupply').innerHTML = renderSupply();
    document.getElementById('wingspanFeeder').innerHTML = renderFeeder();
    document.getElementById('wingspanGoals').innerHTML = renderGoals();
    document.getElementById('wingspanPlayers').innerHTML = renderPlayers();
    document.getElementById('wingspanLog').innerHTML = (view.log || []).map((line) => '<li>' + esc(line) + '</li>').join('');
    renderDock();
    const newHandRow = document.querySelector('#wingspanHand .ws-hand-row');
    if (newHandRow) newHandRow.scrollLeft = handScroll;
    if (hintWidget) hintWidget.refresh();
  }

  // ---------------------------------------------------------------------
  // dialog helpers
  // ---------------------------------------------------------------------
  const PROMPT_TITLE = {
    _mat_bonus: 'Optional conversion', _mat_reset: 'Reset before you take', _reroll: 'Reroll the birdfeeder?',
    _use_power: 'Use this bird power?', _use_power_for: 'Use this bird power?', _pink_use: 'Once between turns',
    _gain_supply_one: 'Choose a food type', _gain_feeder_one: 'Take food from the birdfeeder',
    discard_food: 'Discard food', cache_food: 'Cache food', trade_food: 'Trade food',
    _trade_gain: 'Choose a food type', give_food: 'Give food to another player',
    remove_die: 'Remove dice from the birdfeeder', _lay_eggs_one: 'Lay eggs', _discard_eggs_one: 'Discard eggs',
    _draw_one: 'Draw cards', _pick_drawn: 'Choose cards', _kept_tuck_choice: 'Keep in hand or tuck?',
    _give_rest: 'Give cards to', _draft_pick: 'Draft a card', _tuck_hand: 'Tuck cards from your hand',
    _tuck_tray: 'Tuck a card from the tray', _tuck_choose_birds: 'Choose birds', discard_cards: 'Discard cards',
    _take_tray_cards: 'Take a card from the tray', _look_keep: 'Choose a card to keep', _tray_reset_choice: 'Bird tray',
    _draw_tray_now: 'Take a card from the tray', _bonus_discard_first: 'Discard a bonus card',
    _bonus_keep: 'Keep bonus cards', _bonus_discard: 'Discard bonus cards', _play_bird: 'Play a bird',
    move_bird: 'Move this bird', replace_bird: 'Replace a bird', copy_power: 'Copy a brown power',
    choose_player: 'Choose a player', choose_habitat: 'Choose a habitat', choose_option: 'Choose an effect',
    _each_start: 'Choose who starts'
  };
  const OPTION_LABEL = {
    use: 'Use power', skip: 'Skip', reroll: 'Reroll all 5 dice', keep: 'Keep the dice',
    reset: 'Reset', leave: 'Leave the tray as it is', refill: 'Refill empty slots',
    cache: 'Cache it on the bird', hand: 'Add to my hand', tuck: 'Tuck it behind the bird',
    card: 'Discard 1 card', food: 'Pay 1 food', egg: 'Discard 1 egg', nectar: 'Discard 1 nectar'
  };
  const promptTitle = (prompt) => PROMPT_TITLE[prompt.op] || 'Decision';
  const optionLabel = (value) => OPTION_LABEL[value] || String(value);

  function sendAction(action) {
    if (typeof socket === 'undefined' || !view) return;
    action.step = view.step;
    socket.emit('game:action', { action });
  }

  function dialogHead(title, extra) {
    return '<div class="ws-dialog-head"><strong>' + esc(title) + '</strong>'
      + '<div class="ws-dialog-head-actions">' + (extra || '') + '</div></div>';
  }

  function counterRow(key, label, value, min, max, action) {
    return '<div class="ws-counter"><span>' + label + '</span><span class="ws-counter-ctrl">'
      + '<button type="button" data-ws-action="' + action + '" data-key="' + esc(key) + '" data-delta="-1"' + (value <= min ? ' disabled' : '') + '>−</button>'
      + '<output>' + value + '</output>'
      + '<button type="button" data-ws-action="' + action + '" data-key="' + esc(key) + '" data-delta="1"' + (value >= max ? ' disabled' : '') + '>+</button>'
      + '</span></div>';
  }

  // ---------------------------------------------------------------------
  // prompts
  // ---------------------------------------------------------------------
  let playState = null;

  function newPromptState(prompt) {
    return { id: prompt.id, style: prompt.style, values: [], counts: {}, items: {}, bird: null };
  }

  function sourceLine(prompt) {
    const source = prompt.source ? bird(prompt.source.bird) : null;
    if (!source) return '';
    return '<div class="ws-note">' + esc(source.name) + ' · ' + esc(source.name_zh) + ' — '
      + esc(source.power_text || 'no power') + '</div>';
  }

  function promptBody(prompt, st) {
    const style = prompt.style;
    const options = prompt.options || [];
    const head = sourceLine(prompt);
    if (style === 'options') {
      return head + '<div class="ws-options">' + options.map((o) =>
        '<button type="button" class="ws-option" data-ws-action="prompt-option" data-value="' + esc(o.value) + '">'
        + esc(optionLabel(o.value)) + '</button>').join('') + '</div>';
    }
    if (style === 'food_types') {
      return head + '<div class="ws-options">' + options.map((o) =>
        '<button type="button" class="ws-option" data-ws-action="prompt-option" data-value="' + esc(o.value) + '">'
        + icon(o.value) + ' ' + esc(FOOD_NAME[o.value] || o.value) + '</button>').join('') + '</div>';
    }
    if (style === 'dice') {
      return head + '<div class="ws-options">' + options.map((o) =>
        '<button type="button" class="ws-option' + (st.values.includes(o.value) ? ' is-selected' : '')
        + '" data-ws-action="prompt-toggle" data-value="' + esc(o.value) + '">'
        + String(o.face).split('/').map(icon).join('/') + ' ' + esc(FOOD_NAME[o.food] || o.food) + '</button>').join('')
        + '</div><div class="ws-note">Pick up to ' + prompt.max + '.</div>';
    }
    if (style === 'draw_cards') {
      return head + '<div class="ws-option-grid">' + options.map((o) => {
        const on = st.values.includes(o.value);
        if (o.value === 'deck') {
          return '<button type="button" class="ws-option' + (on ? ' is-selected' : '') + '" data-ws-action="prompt-toggle" data-value="deck">'
            + '🃏 Deck (face down)</button>';
        }
        const b = bird(o.card);
        return cardHtml(b, { selected: on, attrs: 'data-ws-action="prompt-toggle" data-value="' + esc(o.value) + '"' });
      }).join('') + '</div><div class="ws-note">Pick up to ' + prompt.max + '.</div>';
    }
    if (style === 'cards') {
      return head + '<div class="ws-option-grid">' + options.map((o) => {
        const b = bird(o.value);
        const on = st.values.includes(o.value);
        return cardHtml(b, { selected: on, attrs: 'data-ws-action="prompt-toggle" data-value="' + esc(o.value) + '"' });
      }).join('') + '</div>';
    }
    if (style === 'bonus') {
      return head + '<div class="ws-options">' + options.map((o) => {
        const card = bonusCard(o.value);
        const on = st.values.includes(o.value);
        return '<button type="button" class="ws-option' + (on ? ' is-selected' : '') + '" data-ws-action="prompt-toggle" data-value="' + esc(o.value) + '">'
          + esc(card ? card.name + ' · ' + card.name_zh : o.value) + '<br><span class="ws-note">'
          + esc(card ? (card.condition_zh || card.condition) : '') + '</span></button>';
      }).join('') + '</div>';
    }
    if (style === 'birds') {
      return head + '<div class="ws-option-grid">' + options.map((o) => {
        const b = bird(o.bird);
        const on = st.values.includes(o.value);
        return cardHtml(b, { selected: on, slot: { eggs: o.eggs || 0, cached: {}, tucked: 0 },
          attrs: 'data-ws-action="prompt-toggle" data-value="' + esc(o.value) + '"' });
      }).join('') + '</div>';
    }
    if (style === 'players') {
      return head + '<div class="ws-options">' + options.map((o) =>
        '<button type="button" class="ws-option" data-ws-action="prompt-option" data-value="' + esc(o.value) + '">'
        + esc(nameOf(o.value)) + '</button>').join('') + '</div>';
    }
    if (style === 'habitats') {
      return head + '<div class="ws-options">' + options.map((o) =>
        '<button type="button" class="ws-option" data-ws-action="prompt-option" data-value="' + esc(o.value) + '">'
        + HAB_ICON[o.value] + ' ' + HAB_NAME[o.value] + '</button>').join('') + '</div>';
    }
    if (style === 'food_counts') {
      const available = prompt.data.available || {};
      return head + Object.entries(available).map(([food, max]) =>
        counterRow('food:' + food, icon(food) + ' ' + esc(FOOD_NAME[food] || food) + ' (have ' + max + ')',
          st.counts[food] || 0, 0, max, 'prompt-count')).join('');
    }
    if (style === 'egg_lay' || style === 'egg_discard') {
      const rows = options.map((o) => {
        const b = bird(o.bird);
        const max = style === 'egg_lay' ? (o.room || 0) : (o.eggs || 0);
        return counterRow('uid:' + o.value, esc(b ? b.name : o.value) + ' ' + HAB_ICON[o.hab] + ' (max ' + max + ')',
          st.items[o.value] || 0, 0, max, 'prompt-count');
      }).join('');
      const total = Object.values(st.items).reduce((sum, n) => sum + n, 0);
      return head + rows + '<div class="ws-note">Total ' + total + ' of ' + prompt.max + ' allowed.</div>';
    }
    if (style === 'play') {
      return playChooserHtml(prompt, st);
    }
    return head + '<div class="ws-note">Unsupported decision (' + esc(style) + ').</div>';
  }

  function playChooserHtml(prompt, st) {
    const data = prompt.data || {};
    const player = me();
    const cards = prompt.options.map((o) => {
      const b = bird(o.value);
      const on = st.bird === o.value;
      return cardHtml(b, { selected: on, attrs: 'data-ws-action="play-choose-bird" data-value="' + esc(o.value) + '"' });
    }).join('');
    let habs = '';
    if (st.bird) {
      const b = bird(st.bird);
      const allowed = data.habitat && data.habitat !== 'this' && b.habitats.includes(data.habitat) ? [data.habitat] : b.habitats;
      habs = '<div class="ws-section-title"><span>Choose a habitat</span></div><div class="ws-options">'
        + allowed.filter((hab) => firstEmptyCol(player, hab) >= 0).map((hab) => {
          const col = firstEmptyCol(player, hab);
          const cost = data.ignore_egg_cost ? 0 : Math.max(0, EGG_COST[col] - (data.egg_discount || 0));
          return '<button type="button" class="ws-option" data-ws-action="play-choose-hab" data-value="' + hab + '">'
            + HAB_ICON[hab] + ' ' + HAB_NAME[hab] + ' · 🥚' + cost + '</button>';
        }).join('') + '</div>';
    }
    const hint = st.bird ? '' : '<div class="ws-note">Pick a bird to play.</div>';
    return sourceLine(prompt) + habs + hint + '<div class="ws-option-grid">' + cards + '</div>';
  }

  function promptFoot(prompt, st) {
    const style = prompt.style;
    if (style === 'options' || style === 'food_types' || style === 'players' || style === 'habitats' || style === 'play') return '';
    let count = st.values.length;
    if (style === 'food_counts') count = Object.values(st.counts).reduce((sum, n) => sum + n, 0);
    if (style === 'egg_lay' || style === 'egg_discard') count = Object.values(st.items).reduce((sum, n) => sum + n, 0);
    const ok = count >= prompt.min && count <= prompt.max;
    return '<div class="ws-dialog-foot"><button type="button" class="ws-btn ws-btn--primary" data-ws-action="prompt-confirm"'
      + (ok ? '' : ' disabled') + '>Confirm</button></div>';
  }

  function renderPrompt() {
    const dialog = document.getElementById('wingspanPrompt');
    if (!dialog || !view) return;
    const prompt = myPrompt();
    if (!prompt) {
      if (dialog.open && !playState) dialog.close();
      if (!playState) promptState = null;
      return;
    }
    if (dockedPromptId === prompt.id && !playState) {
      if (dialog.open) dialog.close();
      return;
    }
    if (!promptState || promptState.id !== prompt.id) promptState = newPromptState(prompt);
    if (playState) {
      renderPlayEditor();
      return;
    }
    dialog.innerHTML = dialogHead(promptTitle(prompt), '<button type="button" class="ws-btn" data-ws-action="dock">Dock</button>')
      + '<div class="ws-dialog-body">' + promptBody(prompt, promptState) + '</div>'
      + promptFoot(prompt, promptState);
    if (!dialog.open) dialog.showModal();
  }

  function promptAnswer(prompt, st) {
    const style = prompt.style;
    if (style === 'food_counts') return { counts: st.counts };
    if (style === 'egg_lay' || style === 'egg_discard') {
      return { items: Object.entries(st.items).filter(([, n]) => n > 0).map(([uid, n]) => ({ uid, n })) };
    }
    return { values: st.values };
  }

  // ---------------------------------------------------------------------
  // play editor
  // ---------------------------------------------------------------------
  function openPlayEditor(birdId, hab, promptId, data) {
    const b = bird(birdId);
    const player = me();
    const col = firstEmptyCol(player, hab);
    const options = data || {};
    const eggCost = options.ignore_egg_cost ? 0 : Math.max(0, EGG_COST[Math.max(col, 0)] - (options.egg_discount || 0));
    const spent = autoPayment(b, player.food, view.sets.includes('oceania')) || {};
    const eggs = {};
    let left = eggCost;
    Object.values(player.slots).sort((a, c) => c.eggs - a.eggs).forEach((slot) => {
      if (left <= 0 || slot.eggs <= 0) return;
      const take = Math.min(left, slot.eggs);
      eggs[slot.uid] = take;
      left -= take;
    });
    playState = { bird: birdId, hab, promptId: promptId || null, spent, eggs, eggCost, data: options, alt: null };
    renderPlayEditor();
  }

  function renderPlayEditor() {
    const dialog = document.getElementById('wingspanPrompt');
    const st = playState;
    if (!dialog || !st) return;
    const player = me();
    const b = bird(st.bird);
    const nectarOk = view.sets.includes('oceania');
    const spec = (b.flags && b.flags.play_alt) || null;
    const alt = st.alt;
    const onTop = !!(alt && alt.kind === 'on_top');
    const cardAlt = alt && alt.kind === 'cards_for_food' ? alt.cards : [];
    const skipFood = spec && spec.kind === 'cards_for_food' ? spec.food : null;
    let altHtml = '';
    if (spec && spec.kind === 'on_top') {
      const targets = Object.values(player.slots);
      if (targets.length) {
        altHtml = '<div class="ws-section-title"><span>Alternative</span></div>'
          + '<div class="ws-options"><button type="button" class="ws-option' + (onTop ? ' is-selected' : '')
          + '" data-ws-action="pay-alt" data-kind="on_top">Cover another bird instead (no cost)</button></div>';
        if (onTop) {
          altHtml += '<div class="ws-options">' + targets.map((slot) => {
            const sb = bird(slot.bird);
            return '<button type="button" class="ws-option' + (alt.uid === slot.uid ? ' is-selected' : '')
              + '" data-ws-action="pay-alt-target" data-uid="' + esc(slot.uid) + '">'
              + esc(sb ? sb.name : slot.bird) + ' ' + HAB_ICON[slot.hab] + '</button>';
          }).join('') + '</div>';
        }
      }
    } else if (spec && spec.kind === 'cards_for_food') {
      const maxCards = paymentItems(b).filter((item) => item === spec.food).length;
      const handCards = player.hand.filter((id) => id !== st.bird);
      if (handCards.length && maxCards) {
        altHtml = '<div class="ws-section-title"><span>Alternative</span></div>'
          + '<div class="ws-options"><button type="button" class="ws-option' + (cardAlt.length ? ' is-selected' : '')
          + '" data-ws-action="pay-alt" data-kind="cards_for_food">Pay with cards from your hand</button></div>'
          + '<div class="ws-options">' + handCards.map((id) => {
            const hb = bird(id);
            return '<button type="button" class="ws-option' + (cardAlt.includes(id) ? ' is-selected' : '')
              + '" data-ws-action="pay-alt-card" data-card="' + esc(id) + '">' + esc(hb ? hb.name : id) + '</button>';
          }).join('') + '</div>'
          + '<div class="ws-note">Each card replaces one ' + esc(FOOD_NAME[spec.food] || spec.food)
          + ' and is tucked behind the bird. Up to ' + maxCards + '.</div>';
      }
    }
    const foods = ALL_FOODS.filter((food) => food !== 'nectar' || nectarOk).map((food) =>
      counterRow('food:' + food, icon(food) + ' ' + esc(FOOD_NAME[food]) + ' (have ' + (player.food[food] || 0) + ')',
        st.spent[food] || 0, 0, player.food[food] || 0, 'pay-count')).join('');
    const eggRows = Object.values(player.slots).filter((slot) => slot.eggs > 0).map((slot) => {
      const sb = bird(slot.bird);
      return counterRow('egg:' + slot.uid, esc(sb ? sb.name : slot.bird) + ' ' + HAB_ICON[slot.hab] + ' (eggs ' + slot.eggs + ')',
        st.eggs[slot.uid] || 0, 0, slot.eggs, 'pay-count');
    }).join('');
    const eggsPaid = Object.values(st.eggs).reduce((sum, n) => sum + n, 0);
    const foodOk = onTop ? true : paymentValid(b, st.spent, nectarOk, cardAlt.length, skipFood);
    const eggsOk = onTop ? true : eggsPaid === st.eggCost;
    const altOk = !onTop || !!alt.uid;
    const ok = foodOk && eggsOk && altOk;
    const target = onTop ? player.slots[alt.uid] : null;
    const targetBird = target ? bird(target.bird) : null;
    const costLine = onTop
      ? (targetBird ? 'Covering ' + esc(targetBird.name) + ' ' + HAB_ICON[target.hab] + ' — no cost' : 'Choose a bird to cover — no cost')
      : HAB_ICON[st.hab] + ' ' + HAB_NAME[st.hab] + ' · food ' + foodCostHtml(b) + ' · eggs 🥚' + st.eggCost;
    dialog.innerHTML = dialogHead('Play ' + b.name,
      '<button type="button" class="ws-btn" data-ws-action="pay-cancel">Cancel</button>')
      + '<div class="ws-dialog-body">'
      + '<div class="ws-pay-cost">' + costLine + '</div>'
      + altHtml
      + (onTop ? ''
        : '<div class="ws-note">Food cost: ' + esc(foodCostText(b)) + '. When playing a bird, any 2 food tokens may stand in for 1 required token.</div>'
          + '<div class="ws-section-title"><span>Food to spend</span><span class="' + (foodOk ? 'ws-pay-ok' : 'ws-pay-bad') + '">'
          + (foodOk ? 'cost covered' : 'not enough') + '</span></div>'
          + '<div class="ws-pay-row">' + foods + '</div>'
          + '<div class="ws-section-title"><span>Eggs to spend</span><span class="' + (eggsOk ? 'ws-pay-ok' : 'ws-pay-bad') + '">'
          + eggsPaid + ' / ' + st.eggCost + '</span></div>'
          + '<div class="ws-pay-row">' + (eggRows || '<span class="ws-note">You have no eggs on your birds.</span>') + '</div>')
      + '</div>'
      + '<div class="ws-dialog-foot"><button type="button" class="ws-btn" data-ws-action="pay-cancel">Cancel</button>'
      + '<button type="button" class="ws-btn ws-btn--primary" data-ws-action="pay-confirm"' + (ok ? '' : ' disabled') + '>Play</button></div>';
    if (!dialog.open) dialog.showModal();
  }

  function confirmPlay() {
    const st = playState;
    if (!st) return;
    const pay = {
      food: Object.fromEntries(Object.entries(st.spent).filter(([, n]) => n > 0)),
      eggs: Object.entries(st.eggs).filter(([, n]) => n > 0).map(([uid, n]) => ({ uid, n }))
    };
    playState = null;
    selectedHandCard = null;
    const dialog = document.getElementById('wingspanPrompt');
    if (dialog && dialog.open) dialog.close();
    const payload = { bird: st.bird, habitat: st.hab, pay };
    if (st.alt) payload.alt = st.alt;
    if (st.promptId) sendAction({ type: 'resolve', prompt: st.promptId, answer: payload });
    else sendAction({ type: 'action', action: 'play_bird', ...payload });
  }

  // ---------------------------------------------------------------------
  // card / bonus / player dialogs
  // ---------------------------------------------------------------------
  function openCardDialog(cardId) {
    const b = bird(cardId);
    const dialog = document.getElementById('wingspanCardDialog');
    if (!b || !dialog) return;
    const lang = helpLang();
    const primary = lang === 'en' ? b.power_text : (b.power_zh || b.power_text);
    const secondary = lang === 'en' ? b.power_zh : b.power_text;
    const factPrimary = lang === 'en' ? b.fact : (b.fact_zh || b.fact);
    const factSecondary = lang === 'en' ? b.fact_zh : b.fact;
    const credit = (catalog.credits || {})[cardId];
    const creditHtml = credit
      ? '<div class="ws-detail-credit">Photo: ' + esc(credit.observer || 'iNaturalist contributor')
        + ' · ' + esc(credit.license_code || '')
        + (credit.observation_url ? ' · <a href="' + esc(credit.observation_url) + '" target="_blank" rel="noopener noreferrer">iNaturalist observation</a>' : '')
        + '</div>'
      : '';
    const flags = (b.predator ? ' · predator(🦅)' : '') + (b.flocking ? ' · flocking' : '');
    dialog.innerHTML = dialogHead(b.name, '<button type="button" class="ws-btn" data-ws-action="close-dialog" data-dialog="wingspanCardDialog">Close</button>')
      + '<div class="ws-dialog-body">'
      + '<img class="ws-detail-photo" src="' + esc(photoUrl(b.id)) + '" alt="' + esc(b.name) + '">'
      + '<h4 class="ws-detail-name">' + esc(b.name) + ' · ' + esc(b.name_zh) + '</h4>'
      + '<div class="ws-detail-sci">' + esc(b.sci) + ' · ' + esc(SET_BADGE[b.set] || b.set) + '</div>'
      + '<div class="ws-detail-stats">'
      + '<span><b>' + b.points + '</b> pts</span><span>' + b.habitats.map((hab) => HAB_ICON[hab] + ' ' + HAB_NAME[hab]).join(' / ') + '</span>'
      + '<span>food ' + foodCostHtml(b) + '</span><span>' + nestText(b) + '</span>'
      + '<span>eggs ' + b.eggs + '</span><span>wingspan ' + wingspanText(b) + '</span>'
      + '<span>beak ' + esc(b.facing) + '</span>'
      + '</div>'
      + '<div class="ws-detail-power ws-detail-power--' + (b.power_color || 'none') + '">'
      + (b.power_color ? '<b>' + esc(POWER_NAME[b.power_color]) + ':</b> ' : '')
      + esc(primary || 'No power.') + '</div>'
      + (secondary && secondary !== primary ? '<div class="ws-note">' + esc(secondary) + '</div>' : '')
      + (factPrimary ? '<p class="ws-note">' + esc(factPrimary) + '</p>' : '')
      + (factSecondary && factSecondary !== factPrimary ? '<p class="ws-note">' + esc(factSecondary) + '</p>' : '')
      + '<div class="ws-note">Food cost: ' + esc(foodCostText(b)) + flags + '</div>'
      + creditHtml
      + '</div>';
    if (!dialog.open) dialog.showModal();
  }

  function openBonusDialog(bonusId) {
    const card = bonusCard(bonusId);
    const dialog = document.getElementById('wingspanCardDialog');
    if (!card || !dialog) return;
    const lang = helpLang();
    dialog.innerHTML = dialogHead(card.name, '<button type="button" class="ws-btn" data-ws-action="close-dialog" data-dialog="wingspanCardDialog">Close</button>')
      + '<div class="ws-dialog-body">'
      + '<h4 class="ws-detail-name">' + esc(card.name) + ' · ' + esc(card.name_zh) + '</h4>'
      + '<div class="ws-detail-sci">' + esc(SET_BADGE[card.set] || card.set) + ' bonus card</div>'
      + '<div><b>Condition:</b> ' + esc(lang === 'en' ? card.condition : (card.condition_zh || card.condition)) + '</div>'
      + '<div><b>Scores:</b> ' + esc(lang === 'en' ? card.vp : (card.vp_zh || card.vp)) + '</div>'
      + (card.explanatory ? '<div class="ws-note">' + esc(lang === 'en' ? card.explanatory : (card.explanatory_zh || card.explanatory)) + '</div>' : '')
      + '<div class="ws-note">' + esc(lang === 'en' ? card.condition : (card.condition_zh || card.condition)) + '</div>'
      + '</div>';
    if (!dialog.open) dialog.showModal();
  }

  function openPlayerDialog(pid) {
    const p = playerById(pid);
    const dialog = document.getElementById('wingspanPlayerDialog');
    if (!p || !dialog) return;
    const foods = ALL_FOODS.map((food) => icon(food) + ' ' + (p.food[food] || 0)).join(' · ');
    const bonus = (p.bonus || []).map((id) => {
      const card = bonusCard(id);
      return card ? card.name : id;
    }).join(', ');
    dialog.innerHTML = dialogHead(p.name + "'s preserve",
      '<button type="button" class="ws-btn" data-ws-action="close-dialog" data-dialog="wingspanPlayerDialog">Close</button>')
      + '<div class="ws-dialog-body">'
      + '<div class="ws-note">Cubes left: ' + p.cubes + ' · hand: ' + p.hand_count + ' · eggs: ' + totalEggs(p) + '</div>'
      + '<div class="ws-note">Food: ' + foods + '</div>'
      + (bonus ? '<div class="ws-note">Bonus cards: ' + esc(bonus) + '</div>' : '')
      + '<div class="ws-board">' + renderBoardFor(p, false) + '</div>'
      + '</div>';
    if (!dialog.open) dialog.showModal();
  }

  // ---------------------------------------------------------------------
  // setup / round / final dialogs
  // ---------------------------------------------------------------------
  function renderSetupDialog() {
    const dialog = document.getElementById('wingspanSetupDialog');
    const player = me();
    if (!dialog || !view || !player || view.phase !== 'setup' || player.setup_done) {
      if (dialog && dialog.open) dialog.close();
      return;
    }
    if (!setupState) setupState = { birds: [], food: [], bonus: player.setup_bonus[0] || null };
    const birds = player.setup_birds.map((id) => cardHtml(bird(id), {
      selected: setupState.birds.includes(id),
      attrs: 'data-ws-action="setup-bird" data-card="' + esc(id) + '"'
    })).join('');
    const foods = FOODS.map((food) => {
      const on = setupState.food.includes(food);
      return '<button type="button" class="ws-option' + (on ? ' is-selected' : '') + '" data-ws-action="setup-food" data-food="' + food + '">'
        + icon(food) + ' ' + esc(FOOD_NAME[food]) + '</button>';
    }).join('');
    const bonus = player.setup_bonus.map((id) => {
      const card = bonusCard(id);
      const on = setupState.bonus === id;
      const lang = helpLang();
      return '<button type="button" class="ws-option' + (on ? ' is-selected' : '') + '" data-ws-action="setup-bonus" data-bonus="' + esc(id) + '">'
        + esc(card ? card.name + ' · ' + card.name_zh : id) + '<br><span class="ws-note">'
        + esc(card ? (lang === 'en' ? card.condition + ' — ' + card.vp : (card.condition_zh || card.condition) + ' — ' + (card.vp_zh || card.vp)) : '') + '</span></button>';
    }).join('');
    const kept = setupState.birds.length;
    const ok = kept <= 5 && setupState.food.length === kept && !!setupState.bonus;
    dialog.innerHTML = dialogHead('Choose your starting cards')
      + '<div class="ws-dialog-body">'
      + '<div class="ws-note">Keep up to 5 birds. Discard 1 food token for each bird you keep: '
      + kept + ' kept, ' + setupState.food.length + ' discarded.</div>'
      + '<div class="ws-setup-grid">' + birds + '</div>'
      + '<div class="ws-section-title"><span>Food to discard</span></div>'
      + '<div class="ws-setup-food">' + foods + '</div>'
      + '<div class="ws-section-title"><span>Bonus card to keep</span></div>'
      + '<div class="ws-options">' + bonus + '</div>'
      + '</div>'
      + '<div class="ws-dialog-foot"><button type="button" class="ws-btn ws-btn--primary" data-ws-action="setup-confirm"'
      + (ok ? '' : ' disabled') + '>Confirm</button></div>';
    if (!dialog.open) dialog.showModal();
  }

  function finalTableHtml() {
    const rows = view.players.map((p) => {
      const f = (view.final || {})[p.player_id];
      if (!f) return '';
      const winner = (view.winners || []).includes(p.player_id);
      const bonusDetail = (f.bonus_rows || []).map((row) => {
        const card = bonusCard(row.id);
        return (card ? card.name : row.id) + ' ' + row.points;
      }).join(', ');
      return '<tr class="' + (winner ? 'ws-winner' : '') + '"><td>' + esc(p.name) + (winner ? ' 🏆' : '') + '</td>'
        + '<td>' + f.birds + '</td><td title="' + esc(bonusDetail) + '">' + f.bonus + '</td><td>' + f.goals + '</td>'
        + '<td>' + f.eggs + '</td><td>' + f.cached + '</td><td>' + f.tucked + '</td><td>' + f.nectar + '</td>'
        + '<td><b>' + f.total + '</b></td></tr>';
    }).join('');
    return '<table class="ws-final-table"><thead><tr><th>Player</th><th>Birds</th><th>Bonus</th><th>Goals</th>'
      + '<th>Eggs</th><th>Cached</th><th>Tucked</th><th>Nectar</th><th>Total</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }

  function renderRoundDialog() {
    const dialog = document.getElementById('wingspanRoundDialog');
    if (!dialog || !view || (view.phase !== 'round_end' && view.phase !== 'game_end')) {
      if (dialog && dialog.open) dialog.close();
      return;
    }
    if (view.phase === 'round_end') {
      const summary = view.round_summary || {};
      const goal = goalSide(summary.goal);
      const rows = view.players.map((p) => {
        const count = summary.counts ? (summary.counts[p.player_id] ?? 0) : 0;
        const pts = summary.points ? (summary.points[p.player_id] ?? 0) : 0;
        return '<tr><td>' + esc(p.name) + '</td><td>' + count + '</td><td>' + pts + '</td><td>'
          + (p.ready ? 'ready' : 'waiting') + '</td></tr>';
      }).join('');
      const totals = view.players.map((p) => '<tr><td>' + esc(p.name) + '</td><td>'
        + (p.goal_points || []).reduce((sum, n) => sum + n, 0) + '</td></tr>').join('');
      const ready = view.ready.includes(view.you);
      dialog.innerHTML = dialogHead('Round ' + view.round + ' results',
        '<button type="button" class="ws-btn" data-ws-action="close-dialog" data-dialog="wingspanRoundDialog">Close</button>')
        + '<div class="ws-dialog-body">'
        + '<div><b>Goal:</b> ' + esc(goal ? goal.name : (summary.goal || 'No goal')) + (goal ? ' · ' + esc(goal.name_zh) : '') + '</div>'
        + '<table class="ws-final-table"><thead><tr><th>Player</th><th>Count</th><th>Points</th><th>Status</th></tr></thead><tbody>'
        + rows + '</tbody></table>'
        + '<div class="ws-section-title"><span>Goal points so far</span></div>'
        + '<table class="ws-final-table"><tbody>' + totals + '</tbody></table>'
        + '</div>'
        + '<div class="ws-dialog-foot"><button type="button" class="ws-btn ws-btn--primary" data-ws-action="next-round"'
        + (ready ? ' disabled' : '') + '>' + (ready ? 'Waiting for others…' : 'Next Round') + '</button></div>';
      if (!dialog.open && lastRoundShown !== view.round) {
        dialog.showModal();
        lastRoundShown = view.round;
      }
      return;
    }
    const confirmed = view.ready.includes(view.you);
    const breakdown = view.players.map((p) => {
      const f = (view.final || {})[p.player_id];
      if (!f) return '';
      const bonusDetail = (f.bonus_rows || []).map((row) => {
        const card = bonusCard(row.id);
        return (card ? card.name : row.id) + ' ' + row.points;
      }).join(', ');
      const nectarDetail = HABITATS.map((hab) => HAB_ICON[hab] + (f.nectar_rows[hab] || 0)).join(' ');
      const goalDetail = (f.goal_points || []).join(' / ');
      return '<div><b>' + esc(p.name) + '</b>: bonus cards [' + esc(bonusDetail) + '], goals [' + esc(goalDetail)
        + '], nectar [' + nectarDetail + '], food left ' + f.food_left + '</div>';
    }).join('');
    dialog.innerHTML = dialogHead('Final scoring',
      '<button type="button" class="ws-btn" data-ws-action="close-dialog" data-dialog="wingspanRoundDialog">Close</button>')
      + '<div class="ws-dialog-body">' + finalTableHtml()
      + '<div class="ws-note">' + breakdown + '</div>'
      + (view.game_over ? '<div class="ws-note">Use Play Again in Room Control to start another game.</div>' : '')
      + '</div>'
      + '<div class="ws-dialog-foot"><button type="button" class="ws-btn ws-btn--primary" data-ws-action="confirm-end"'
      + (confirmed ? ' disabled' : '') + '>' + (confirmed ? 'Waiting for others…' : 'Confirm final scores') + '</button></div>';
    if (!dialog.open && !finalShown) {
      dialog.showModal();
      finalShown = true;
    }
  }

  // ---------------------------------------------------------------------
  // event delegation
  // ---------------------------------------------------------------------
  function handleClick(event) {
    const el = event.target.closest('[data-ws-action]');
    if (!el || !view) return;
    const action = el.dataset.wsAction;
    const prompt = myPrompt();
    if (action === 'row') {
      sendAction({ type: 'action', action: ROW_ACTION[el.dataset.hab] });
    } else if (action === 'hand') {
      if (!myTurn()) {
        openCardDialog(el.dataset.card);
        return;
      }
      selectedHandCard = selectedHandCard === el.dataset.card ? null : el.dataset.card;
      render();
    } else if (action === 'hand-cancel') {
      selectedHandCard = null;
      render();
    } else if (action === 'play-hab') {
      openPlayEditor(el.dataset.card, el.dataset.hab, null, {});
    } else if (action === 'slot') {
      const player = me();
      const slot = player && player.slots[el.dataset.uid];
      if (slot) openCardDialog(slot.bird);
    } else if (action === 'tray' || action === 'card-detail') {
      openCardDialog(el.dataset.card);
    } else if (action === 'bonus') {
      openBonusDialog(el.dataset.bonus);
    } else if (action === 'player') {
      openPlayerDialog(el.dataset.pid);
    } else if (action === 'close-dialog') {
      const dialog = document.getElementById(el.dataset.dialog);
      if (dialog && dialog.open) dialog.close();
    } else if (action === 'dock') {
      if (prompt) dockedPromptId = prompt.id;
      renderPrompt();
      renderDock();
    } else if (action === 'undock') {
      dockedPromptId = null;
      renderPrompt();
      renderDock();
    } else if (action === 'prompt-option') {
      if (!prompt) return;
      sendAction({ type: 'resolve', prompt: prompt.id, answer: { values: [el.dataset.value] } });
    } else if (action === 'prompt-toggle') {
      if (!promptState) return;
      const value = el.dataset.value;
      const index = promptState.values.indexOf(value);
      if (index >= 0) promptState.values.splice(index, 1);
      else if (promptState.values.length < prompt.max) promptState.values.push(value);
      renderPrompt();
    } else if (action === 'prompt-count') {
      if (!promptState) return;
      const [kind, key] = el.dataset.key.split(':');
      const delta = Number(el.dataset.delta);
      const bucket = kind === 'food' ? promptState.counts : promptState.items;
      const next = Math.max(0, (bucket[key] || 0) + delta);
      bucket[key] = next;
      renderPrompt();
    } else if (action === 'prompt-confirm') {
      if (!prompt || !promptState) return;
      sendAction({ type: 'resolve', prompt: prompt.id, answer: promptAnswer(prompt, promptState) });
    } else if (action === 'play-choose-bird') {
      if (!promptState) return;
      promptState.bird = el.dataset.value;
      renderPrompt();
    } else if (action === 'play-choose-hab') {
      if (!prompt || !promptState || !promptState.bird) return;
      openPlayEditor(promptState.bird, el.dataset.value, prompt.id, prompt.data || {});
    } else if (action === 'pay-count') {
      if (!playState) return;
      const [kind, key] = el.dataset.key.split(':');
      const delta = Number(el.dataset.delta);
      const bucket = kind === 'food' ? playState.spent : playState.eggs;
      bucket[key] = Math.max(0, (bucket[key] || 0) + delta);
      renderPlayEditor();
    } else if (action === 'pay-alt') {
      if (!playState) return;
      const kind = el.dataset.kind;
      playState.alt = playState.alt && playState.alt.kind === kind ? null : { kind, cards: [] };
      renderPlayEditor();
    } else if (action === 'pay-alt-target') {
      if (!playState) return;
      playState.alt = { kind: 'on_top', uid: el.dataset.uid };
      renderPlayEditor();
    } else if (action === 'pay-alt-card') {
      if (!playState) return;
      const id = el.dataset.card;
      const b = bird(playState.bird);
      const spec = b && b.flags && b.flags.play_alt;
      const max = spec ? paymentItems(b).filter((item) => item === spec.food).length : 0;
      const current = playState.alt && playState.alt.kind === 'cards_for_food' ? playState.alt.cards.slice() : [];
      const index = current.indexOf(id);
      if (index >= 0) current.splice(index, 1);
      else if (current.length < max) current.push(id);
      playState.alt = current.length ? { kind: 'cards_for_food', cards: current } : null;
      renderPlayEditor();
    } else if (action === 'pay-cancel') {
      const st = playState;
      playState = null;
      const dialog = document.getElementById('wingspanPrompt');
      if (dialog && dialog.open) dialog.close();
      if (!st || !st.promptId) {
        selectedHandCard = null;
        render();
      } else {
        renderPrompt();
      }
    } else if (action === 'pay-confirm') {
      confirmPlay();
    } else if (action === 'setup-bird') {
      if (!setupState) return;
      const id = el.dataset.card;
      const index = setupState.birds.indexOf(id);
      if (index >= 0) setupState.birds.splice(index, 1);
      else if (setupState.birds.length < 5) setupState.birds.push(id);
      renderSetupDialog();
    } else if (action === 'setup-food') {
      if (!setupState) return;
      const food = el.dataset.food;
      const index = setupState.food.indexOf(food);
      if (index >= 0) setupState.food.splice(index, 1);
      else if (setupState.food.length < setupState.birds.length) setupState.food.push(food);
      renderSetupDialog();
    } else if (action === 'setup-bonus') {
      if (!setupState) return;
      setupState.bonus = el.dataset.bonus;
      renderSetupDialog();
    } else if (action === 'setup-confirm') {
      if (!setupState) return;
      sendAction({ type: 'setup', birds: setupState.birds.slice(), food: setupState.food.slice(), bonus: setupState.bonus });
      setupState = null;
    } else if (action === 'next-round') {
      sendAction({ type: 'next_round' });
    } else if (action === 'confirm-end') {
      sendAction({ type: 'confirm_end' });
    }
  }

  // ---------------------------------------------------------------------
  // tooltip (hover on desktop, tap on touch)
  // ---------------------------------------------------------------------
  let tipTimer = null;
  function showTip(text, x, y) {
    const tip = document.getElementById('wingspanTooltip');
    if (!tip || !text) return;
    tip.textContent = text;
    tip.classList.remove('hidden');
    const box = tip.getBoundingClientRect();
    const left = Math.min(Math.max(8, x + 12), window.innerWidth - box.width - 8);
    const top = Math.min(Math.max(8, y + 14), window.innerHeight - box.height - 8);
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
    window.clearTimeout(tipTimer);
    tipTimer = window.setTimeout(hideTip, 3000);
  }
  function hideTip() {
    const tip = document.getElementById('wingspanTooltip');
    if (tip) tip.classList.add('hidden');
  }

  // ---------------------------------------------------------------------
  // init
  // ---------------------------------------------------------------------
  function renderAllDialogs() {
    renderPrompt();
    renderSetupDialog();
    renderRoundDialog();
  }

  function resetForNewGame() {
    selectedHandCard = null;
    promptState = null;
    playState = null;
    dockedPromptId = null;
    setupState = null;
    lastRoundShown = 0;
    finalShown = false;
    ['wingspanPrompt', 'wingspanCardDialog', 'wingspanPlayerDialog', 'wingspanSetupDialog', 'wingspanRoundDialog']
      .forEach((id) => {
        const dialog = document.getElementById(id);
        if (dialog && dialog.open) dialog.close();
      });
  }

  window.renderWingspanGameState = function (payload) {
    if (!payload || (payload.game_type && payload.game_type !== GAME_ID)) return;
    const data = payload.view || payload;
    if (!data || !Array.isArray(data.players)) return;
    view = data;
    if (lastPhase !== null && lastPhase !== 'setup' && data.phase === 'setup') resetForNewGame();
    if (lastPhase === 'game_end' && data.phase === 'setup') resetForNewGame();
    lastPhase = data.phase;
    const myPromptNow = myPrompt();
    if (!myPromptNow || myPromptNow.id !== lastPromptId) dockedPromptId = null;
    lastPromptId = myPromptNow ? myPromptNow.id : null;
    if (!catalog) {
      renderLobbyLoading();
      loadCatalog().then(() => {
        render();
        renderAllDialogs();
      }).catch((error) => {
        const lobby = document.getElementById('wingspanLobby');
        if (lobby) lobby.innerHTML = '<p class="ws-muted">' + esc(error.message || 'Could not load the bird catalog.') + '</p>';
      });
      return;
    }
    render();
    renderAllDialogs();
  };

  function renderLobbyLoading() {
    const lobby = document.getElementById('wingspanLobby');
    const table = document.getElementById('wingspanTable');
    if (lobby) lobby.classList.remove('hidden');
    if (table) table.classList.add('hidden');
  }

  window.showWingspanHeaderActions = function (show) {
    const box = document.getElementById('wingspanHeaderActions');
    if (box) box.style.display = show ? 'flex' : 'none';
    if (!show) {
      if (helpWidget) helpWidget.close();
      if (hintWidget) hintWidget.close();
      if (explainWidget) explainWidget.exit();
    }
  };

  function init() {
    setupWidgets();
    const panel = document.getElementById('wingspanPanel');
    if (!panel) return;
    panel.addEventListener('click', handleClick);
    panel.addEventListener('mouseover', (event) => {
      const el = event.target.closest('[' + TIP_ATTR + ']');
      if (el && event.pointerType !== 'touch') showTip(el.getAttribute(TIP_ATTR), event.clientX, event.clientY);
    });
    panel.addEventListener('mouseout', hideTip);
    panel.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse') return;
      const el = event.target.closest('[' + TIP_ATTR + ']');
      if (el) showTip(el.getAttribute(TIP_ATTR), event.clientX, event.clientY);
    });
    const hintBtn = document.getElementById('wingspanHintBtn');
    const helpBtn = document.getElementById('wingspanHelpBtn');
    const explainBtn = document.getElementById('wingspanExplainBtn');
    if (hintBtn) hintBtn.addEventListener('click', () => hintWidget && hintWidget.open());
    if (helpBtn) helpBtn.addEventListener('click', () => helpWidget && helpWidget.open());
    if (explainBtn) explainBtn.addEventListener('click', () => explainWidget && explainWidget.toggle());
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        selectedHandCard = null;
        playState = null;
        render();
        renderPrompt();
      }
    });
    document.addEventListener('obg:help-lang', () => {
      render();
      renderAllDialogs();
    });
    if (typeof currentRoomState !== 'undefined' && currentRoomState) window.updateWingspanConfigRow();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
