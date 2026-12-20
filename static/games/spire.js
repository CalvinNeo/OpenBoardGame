(function () {
  "use strict";

  const GAME_ID = "spire";
  const ACT = "data-spire-act";
  const TIP = "data-spire-tip";
  const MARKERS = ["●", "◆", "▲", "■"];
  const MARKER_COLORS = ["#4fa3ff", "#ff8a4f", "#5fd08a", "#c58bff"];
  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ESC[ch]);

  const SPIRE_HELP_CONFIG = {
    gameId: GAME_ID,
    title: { zh: "尖塔奇兵", en: "Slay the Spire: The Board Game" },
    basic: {
      win: {
        zh: "全队合作爬完尖塔，打赢最后一幕的首领(👑)就算胜利。任意一名队员倒下，全队立刻失败。",
        en: "Climb the Spire together and beat the Boss(👑) of the last Act to win. If any one player falls, the whole party loses at once."
      },
      turn: {
        zh: "每回合抽 5 张牌、获得 3 点能量(⚡)，用牌攻击或防御。所有人都结束回合后敌人才行动，然后大家看一遍回顾，再进入下一回合。",
        en: "Each round you draw 5 cards and get 3 Energy(⚡) for attacks and Block. Enemies act only after every player has ended the turn, then everyone reads a recap before the next round."
      },
      key: {
        zh: "格挡(🛡)只管这一回合，而敌人的意图提前公开。先看敌人要打谁、掉多少血，再决定把能量花在格挡还是输出上。",
        en: "Block(🛡) lasts one round and enemy intents are public. Read who will be hit and for how much before you split Energy between Block and damage."
      }
    },
    sections: [
      {
        id: "flow",
        label: { zh: "一局怎么进行", en: "How a run works" },
        html: {
          zh: "<h3>选角色与祝福</h3><p>开局每人从铁甲战士和静默猎手里选一个，再从三个涅奥祝福里选一个，然后进入第一幕。</p><h3>地图</h3><p>每一幕是一张 6 层的地图，起点在最下面，首领在最上面。每次从当前房间连线到的下一层房间里选一个，全队投票，票多的路线胜出，平票时座位最靠前的人说了算。</p><h3>三幕</h3><p>打赢首领后全队回满生命，再进入下一幕。打完全部三幕的首领就通关。开局配置里可以改成只打一幕。</p>",
          en: "<h3>Character and blessing</h3><p>At the start everyone picks Ironclad or Silent, then picks one of three Neow's Blessings, and Act 1 begins.</p><h3>The map</h3><p>Each Act is a six-floor map with the start at the bottom and the Boss at the top. Every time you pick one of the rooms linked to your current room on the next floor. The whole party votes, the route with the most votes wins, and a tie is broken by the earliest seat.</p><h3>Three Acts</h3><p>After a Boss, everyone heals to full and moves to the next Act. Beat the Boss of the third Act to win. Room Control can shorten a game to one Act.</p>"
        }
      },
      {
        id: "combat",
        label: { zh: "战斗", en: "Combat" },
        html: {
          zh: "<h3>出牌</h3><p>每回合有 3 点能量(⚡)，每张牌左上角是费用。点一张需要目标的牌，再点一个敌人就打出。需要选行的牌会打那一行的全部敌人。不需要目标的牌点一下直接打出。</p><h3>行与目标</h3><p>每位玩家占一行，怪物只攻击同一行的玩家，但你可以攻击任意一行的敌人。首领(👑)算在所有行里，并且总是最后行动。</p><h3>敌人回合</h3><p>所有人都结束回合后，按共享骰子(🎲)决定每个敌人的行动。敌人的格挡会在它行动前清空。回合结束时会显示回顾，所有人确认后才开始下一回合。</p>",
          en: "<h3>Playing cards</h3><p>You get 3 Energy(⚡) per round and each card shows its cost at the top left. Tap a card that needs a target, then tap an enemy. A row card hits every enemy in that row. Cards with no target play as soon as you tap them.</p><h3>Rows and targets</h3><p>Every player has a row. Monsters only attack the player in their row, but you may attack enemies in any row. The Boss(👑) counts in every row and always acts last.</p><h3>Enemy turn</h3><p>Once every player has ended the turn, the shared die(🎲) decides what each enemy does. Enemy Block is cleared before an enemy acts. A recap appears after the round, and the next round starts only when everyone confirms.</p>"
        }
      },
      {
        id: "cards",
        label: { zh: "卡牌与状态", en: "Cards and statuses" },
        html: {
          zh: "<h3>格挡与生命</h3><p>格挡(🛡)先抵消伤害，上限 20，只保留一回合。生命归零的队员倒下，全队失败。</p><h3>常见状态</h3><ul><li>力量(💪)：每次攻击多加这么多点，上限 8。</li><li>虚弱(😵)：攻击少 1 点，上限 3 层。</li><li>易伤(💔)：受到的攻击伤害翻倍，上限 3 层。</li><li>中毒(☠)：回合结束时直接扣生命，无视格挡，上限 30 层。</li><li>小刀(🗡)：0 费、1 点伤害的攻击，最多存 5 把。</li></ul><h3>牌的类型</h3><p>攻击牌造成伤害，技能牌提供格挡或抽牌，能力牌整场战斗持续生效。名字后面带加号的是升级过的牌。</p>",
          en: "<h3>Block and HP</h3><p>Block(🛡) soaks damage first, is capped at 20 and lasts one round. A player at 0 HP has fallen and the party loses.</p><h3>Common statuses</h3><ul><li>Strength(💪): adds this much to every attack, max 8.</li><li>Weak(😵): attacks deal 1 less, max 3.</li><li>Vulnerable(💔): attack damage taken is doubled, max 3.</li><li>Poison(☠): lose this much HP at the end of the round, ignoring Block, max 30.</li><li>Shiv(🗡): a free 1-damage attack, you can hold 5.</li></ul><h3>Card types</h3><p>Attacks deal damage, Skills give Block or cards, and Powers last for the whole fight. A card with a plus after its name has been upgraded.</p>"
        }
      },
      {
        id: "rooms",
        label: { zh: "奖励与房间", en: "Rewards and rooms" },
        html: {
          zh: "<h3>战斗奖励</h3><p>打赢后每人拿金币(💰)，再从三张牌里选一张加入牌组，也可以跳过。精英额外给一件遗物，首领给稀有牌和首领遗物。</p><h3>商人</h3><p>用金币买牌、药水或遗物，也可以付费移除一张牌。</p><h3>篝火</h3><p>二选一：休息回复 3 点生命，或锻造升级一张牌。</p><h3>事件与宝藏</h3><p>事件给出几个选项，各有代价，看清说明再选。宝藏房间直接送一件遗物。</p>",
          en: "<h3>Combat rewards</h3><p>After a win everyone gains gold(💰) and may add one of three cards to their deck, or skip. Elites also give a relic, and Bosses give rare cards and Boss relics.</p><h3>Merchant</h3><p>Spend gold on cards, potions or relics, or pay to remove a card from your deck.</p><h3>Campfire</h3><p>Pick one: Rest to heal 3 HP, or Smith to upgrade a card.</p><h3>Events and treasure</h3><p>Events offer several options with costs, so read them before choosing. A treasure room simply hands out a relic.</p>"
        }
      },
      {
        id: "coop",
        label: { zh: "合作与胜负", en: "Co-op and winning" },
        html: {
          zh: "<h3>共享回合</h3><p>所有玩家同时出牌，彼此看得到意图和血量。你不能替队友出牌，但可以打任何一行的敌人来帮队友减压。</p><h3>遗物与药水</h3><p>遗物(🔮)整局生效。药水(🧪)在战斗中可以随时用，部分药水在战斗外也能用。药水栏默认最多 3 瓶。</p><h3>结束</h3><p>通关或全灭后进入结算，每位玩家确认后才能再来一局。</p>",
          en: "<h3>A shared turn</h3><p>All players play cards at the same time and can see every intent and HP total. You cannot play cards from a teammate's hand, but you can attack enemies in any row to take pressure off them.</p><h3>Relics and potions</h3><p>Relics(🔮) last the whole run. Potions(🧪) can be used any time in combat, and some also work outside combat. You can hold three potions by default.</p><h3>The end</h3><p>After a win or a wipe the results appear, and Play Again unlocks once every player confirms.</p>"
        }
      }
    ]
  };

  const SPIRE_EXPLAIN = {
    status: {
      zh: "状态栏：现在是第几幕、什么阶段、战斗第几回合，以及本回合的共享骰子(🎲)。右边的按钮可以打开地图、牌组和日志。",
      en: "The status bar: which Act and phase you are in, the combat round, and this round's shared die(🎲). The buttons on the right open the map, your deck and the log."
    },
    recent: {
      zh: "最近三条记录。完整记录在 Log 里。",
      en: "The three most recent log lines. Open Log for the full list."
    },
    map_btn: {
      zh: "随时查看这一层的地图。只能看，路线只能在地图阶段投票。",
      en: "Open the map for this Act at any time. It is read-only here; routes are voted on during the map phase."
    },
    deck_btn: {
      zh: "查看你当前的完整牌组。",
      en: "Look at every card in your deck right now."
    },
    log_btn: {
      zh: "查看最近 40 条记录。",
      en: "Read the last 40 log entries."
    },
    character: {
      zh: "选角色。每人选一个，选好后再从三个涅奥祝福里挑一个。",
      en: "Character selection. Everyone picks one, then chooses one of three Neow's Blessings."
    },
    character_card: {
      zh: "角色卡：图标、名字、初始生命和初始遗物。铁甲战士血厚、会叠力量，静默猎手靠中毒和小刀。",
      en: "A character card: icon, name, starting HP and starting relic. Ironclad is tough and stacks Strength, Silent wins with Poison and Shivs."
    },
    blessing: {
      zh: "涅奥的祝福：开局三选一，效果持续整局。",
      en: "Neow's Blessing: pick one of three at the start. It lasts the whole run."
    },
    blessing_card: {
      zh: "祝福卡：上面是名字，下面是效果。点一下再确认。",
      en: "A blessing card: the name on top and the effect below. Tap it, then confirm."
    },
    enemies: {
      zh: "敌人区。每张敌人卡都写着本回合的意图和会被打到的玩家。带首领(👑)标记的是首领。",
      en: "The enemy area. Each enemy card shows what it intends to do this round and who it will hit. The Boss(👑) tag marks the Boss."
    },
    enemy: {
      zh: "敌人卡：名字、所在行的玩家、生命条、状态和本回合意图。轮到你选目标时，亮起来的敌人可以点。",
      en: "An enemy card: name, the player in its row, HP bar, statuses and this round's intent. While you are choosing a target, highlighted enemies can be tapped."
    },
    intent: {
      zh: "意图：敌人本回合要做什么，以及会打到谁。",
      en: "Intent: what this enemy does this round and who it hits."
    },
    die: {
      zh: "共享骰子(🎲)：所有敌人本回合按这个点数决定行动。",
      en: "The shared die(🎲): every enemy uses this roll to pick its action this round."
    },
    party: {
      zh: "队伍区：每位玩家的生命、格挡、能量、状态和遗物。标 You 的是你自己。",
      en: "The party: each player's HP, Block, Energy, statuses and relics. You marks your own row."
    },
    player: {
      zh: "玩家卡：生命条、格挡(🛡)、能量(⚡)、金币(💰)、状态、遗物，以及本回合会受到的伤害(⚠)。",
      en: "A player card: HP bar, Block(🛡), Energy(⚡), gold(💰), statuses, relics, and the damage(⚠) aimed at them this round."
    },
    relics: {
      zh: "遗物：整局都生效。鼠标悬停或点一下可以看说明。",
      en: "Relics: they last the whole run. Hover or tap one to read what it does."
    },
    hand: {
      zh: "你的手牌。左上角是费用，右上角是类型，下面是效果。需要目标的牌先点牌再点敌人。",
      en: "Your hand. The cost is at the top left, the type at the top right and the effect below. Tap a card that needs a target, then tap an enemy."
    },
    card: {
      zh: "卡牌。左上角是费用，右上角是类型，名字后面带加号表示已升级。",
      en: "A card. Its cost is at the top left, its type at the top right, and a plus after the name means it is upgraded."
    },
    energy: {
      zh: "能量(⚡)：出牌要花的点数，每回合恢复 3 点。",
      en: "Energy(⚡): what cards cost. You get 3 back every round."
    },
    potion: {
      zh: "药水(🧪)：战斗中可以随时用，部分药水在战斗外也能用。点一下再确认。",
      en: "A potion(🧪): use it any time in combat, and some also work outside combat. Tap it, then confirm."
    },
    potions: {
      zh: "你的药水(🧪)：战斗外能用的药水会亮起来。点一下再确认。",
      en: "Your potions(🧪): the ones that work outside combat are enabled here. Tap one, then confirm."
    },
    shiv: {
      zh: "小刀(🗡)：0 费、1 点伤害的攻击。用掉一把，再点一个敌人。",
      en: "Shiv(🗡): a free attack that deals 1 damage. Spend one, then tap an enemy."
    },
    end_turn: {
      zh: "结束回合。所有人都结束后，敌人行动，然后显示回合回顾。",
      en: "End your turn. Once everyone has ended, enemies act and the round recap appears."
    },
    recap: {
      zh: "回合回顾：每位玩家这回合打了什么、造成了多少伤害、生命变化，以及每个敌人的行动。所有人确认后才开始下一回合。",
      en: "The round recap: what each player played, the damage they dealt, how HP changed, and what every enemy did. The next round starts once everyone confirms."
    },
    next_round: {
      zh: "确认看过回顾，开始下一回合。需要所有人都点过才会继续。",
      en: "Confirm that you have read the recap and start the next round. Everyone must press it before play continues."
    },
    map: {
      zh: "地图：每层三个房间，最上面是首领。亮起来的房间是下一层能去的，全队投票，票多的路线胜出。",
      en: "The map: three rooms per floor with the Boss at the top. Lit rooms are reachable on the next floor. The whole party votes and the route with the most votes wins."
    },
    node: {
      zh: "房间。图标表示类型：战斗(⚔)、精英(💀)、事件(❓)、商人(💰)、篝火(🔥)、宝藏(💎)、首领(👑)。",
      en: "A room. The icon shows its type: encounter(⚔), elite(💀), event(❓), merchant(💰), campfire(🔥), treasure(💎), Boss(👑)."
    },
    reward: {
      zh: "战利品：打赢后拿金币(💰)，再从给出的牌、药水或遗物里挑。点一项再确认，也可以跳过。",
      en: "Rewards: after a win you gain gold(💰) and may take one of the offered cards, potions or relics. Tap an item, then confirm, or skip the group."
    },
    merchant: {
      zh: "商人：用金币(💰)买牌、药水或遗物，也可以付费移除一张牌。价格标在卡片右上角。",
      en: "The Merchant: spend gold(💰) on cards, potions or relics, or pay to remove a card. Prices are shown at the top right of each card."
    },
    item: {
      zh: "物品卡：图标、名字、价格和效果。",
      en: "An item card: icon, name, price and effect."
    },
    campfire: {
      zh: "篝火：休息回血，或锻造升级一张牌，二选一。",
      en: "The campfire: Rest to heal, or Smith to upgrade one card. Pick one."
    },
    event: {
      zh: "事件：每个选项都有代价，看清说明再选。",
      en: "An event: every option has a cost. Read the text before choosing."
    },
    transition: {
      zh: "幕间：继续下一幕（全员回满生命），或到此结束并记为胜利。",
      en: "Between Acts: continue to the next Act with everyone healed to full, or stop here and count the run as a win."
    },
    final: {
      zh: "结算：每位玩家的生命、造成的伤害、牌组张数和遗物数，以及本次攀登的战斗、击杀和层数。所有人确认后才能再来一局。",
      en: "Results: each player's HP, damage dealt, deck size and relic count, plus the run's combats, kills and floors. Play Again unlocks once everyone confirms."
    }
  };

  const TIPS = {
    die: { zh: "共享骰子(🎲)：本回合敌人的行动由它决定。", en: "Shared die(🎲): it decides what the enemies do this round." },
    block: { zh: "格挡(🛡)：先抵消伤害，只保留一回合，上限 20。", en: "Block(🛡): absorbs damage first, lasts one round, max 20." },
    energy: { zh: "能量(⚡)：出牌要花的点数，每回合恢复 3 点。", en: "Energy(⚡): what cards cost. You get 3 each round." },
    gold: { zh: "金币(💰)：在商人那里买东西。", en: "Gold(💰): spend it at the Merchant." },
    strength: { zh: "力量(💪)：每次攻击多加这么多伤害，上限 8。", en: "Strength(💪): adds this much to every attack, max 8." },
    weak: { zh: "虚弱(😵)：攻击少 1 点伤害，上限 3 层。", en: "Weak(😵): attacks deal 1 less, max 3." },
    vulnerable: { zh: "易伤(💔)：受到的攻击伤害翻倍，上限 3 层。", en: "Vulnerable(💔): attack damage taken is doubled, max 3." },
    poison: { zh: "中毒(☠)：回合结束时直接扣生命，无视格挡，上限 30 层。", en: "Poison(☠): lose this much HP at end of round, ignoring Block, max 30." },
    shiv: { zh: "小刀(🗡)：0 费、1 点伤害的攻击。", en: "Shivs(🗡): free attacks that deal 1 damage." },
    incoming: { zh: "本回合会打到你身上的伤害。", en: "Damage aimed at this player this round." },
    ended: { zh: "这位玩家已经结束回合。", en: "This player has ended the turn." },
    intent: { zh: "意图：敌人本回合要做什么、会打到谁。", en: "Intent: what this enemy does this round and who it hits." }
  };

  let view = null;
  let activeRoom = null;
  let busy = false;
  let busyTimer = null;
  let toastTimer = null;
  let tipTimer = null;
  let planSig = "";
  const ui = { mask: null, target: null, xPick: null, modal: null };

  const byId = (suffix) => document.getElementById("spire" + suffix);
  const lang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
  const t = (zh, en) => (lang() === "en" ? en : zh);

  function pick(value) {
    if (value == null) return "";
    if (typeof value === "string") return value;
    return lang() === "en" ? (value.en || value.zh || "") : (value.zh || value.en || "");
  }

  const tip = (key) => (TIPS[key] ? t(TIPS[key].zh, TIPS[key].en) : "");
  const me = () => ((view && view.players) || []).find((p) => p.player_id === view.you) || null;
  const legal = (name) => Boolean(view && view.legal_actions && view.legal_actions.indexOf(name) >= 0);
  const room = () => (view && view.room) || {};
  const isDone = () => { const r = room(); return Boolean(r.done && r.done[view.you]); };

  function playerName(id) {
    const player = ((view && view.players) || []).find((p) => p.player_id === id);
    return player ? player.name : id;
  }

  function who(id) {
    const order = (view && view.order) || [];
    const index = Math.max(0, order.indexOf(id));
    const color = MARKER_COLORS[index % MARKER_COLORS.length];
    const shape = MARKERS[index % MARKERS.length];
    const name = playerName(id);
    return '<span class="spire-who" data-spire-tip="' + esc(t("玩家：", "Player: ") + name) + '">' +
      '<span class="spire-marker" style="--sp-marker:' + color + '" aria-hidden="true">' + shape + "</span>" +
      '<span class="spire-pname">' + esc(name) + "</span></span>";
  }

  function chip(icon, value, key) {
    return '<span class="spire-chip spire-chip-' + key + '" data-spire-tip="' + esc(tip(key)) + '">' + icon + " " + esc(value) + "</span>";
  }

  function statusChips(entity) {
    let html = "";
    if (entity.block) html += chip("🛡️", entity.block, "block");
    if (entity.strength) html += chip("💪", entity.strength, "strength");
    if (entity.weak) html += chip("😵", entity.weak, "weak");
    if (entity.vulnerable) html += chip("💔", entity.vulnerable, "vulnerable");
    if (entity.poison) html += chip("☠️", entity.poison, "poison");
    return html;
  }

  function hpBar(hp, maxHp) {
    const pct = maxHp > 0 ? Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100))) : 0;
    return '<span class="spire-hpbar"><span class="spire-hpbar-fill" style="width:' + pct + '%"></span>' +
      '<span class="spire-hpbar-text">❤ ' + esc(hp) + " / " + esc(maxHp) + "</span></span>";
  }

  function typeLabel(type) {
    if (type === "attack") return "⚔️ " + t("攻击", "Attack");
    if (type === "skill") return "🌀 " + t("技能", "Skill");
    if (type === "power") return "🔮 " + t("能力", "Power");
    if (type === "curse") return t("诅咒", "Curse");
    return t("状态", "Status");
  }

  function rarityMark(rarity) {
    if (rarity === "rare") return " ★";
    if (rarity === "uncommon") return " ◆";
    return "";
  }

  function maskHtml(okLabel, extra) {
    return '<div class="spire-mask">' +
      '<button type="button" class="spire-mask-ok" data-spire-act="mask-ok">' + esc(okLabel) + "</button>" +
      '<button type="button" class="spire-mask-cancel" data-spire-act="mask-cancel">' + esc(t("取消", "Cancel")) + "</button>" +
      (extra ? '<span class="spire-mask-note">' + esc(extra) + "</span>" : "") +
      "</div>";
  }

  function pickWrap(inner, mask, extraClass) {
    return '<div class="spire-pick' + (extraClass || "") + (mask ? " is-masked" : "") + '">' + inner + (mask ? maskHtml(mask.ok, mask.extra) : "") + "</div>";
  }

  function cardHtml(card, opts) {
    opts = opts || {};
    const type = card.type || "skill";
    const rarity = card.rarity || "common";
    const cls = ["spire-card", "spire-card-" + type, "spire-rarity-" + rarity];
    if (card.upgraded) cls.push("is-upgraded");
    if (opts.selected) cls.push("is-selected");
    const tag = opts.action ? "button" : "div";
    const attrs = opts.action
      ? ' type="button" data-spire-act="' + opts.action + '"' + (opts.extra || "") + (opts.disabled ? " disabled" : "")
      : "";
    const cost = card.x_cost ? "X" : (card.cost < 0 ? "—" : String(card.cost));
    const title = pick(card.name) + (card.upgraded ? "+" : "");
    let html = "<" + tag + ' class="' + cls.join(" ") + '"' + attrs + ' data-spire-explain="card">';
    html += '<span class="spire-card-top"><span class="spire-card-cost">' + esc(cost) + '</span>' +
      '<span class="spire-card-type">' + esc(typeLabel(type) + rarityMark(rarity)) + "</span></span>";
    html += '<strong class="spire-card-name">' + esc(title) + "</strong>";
    html += '<span class="spire-card-text">' + esc(pick(card.text)) + "</span>";
    if (opts.footer) html += '<span class="spire-card-foot">' + esc(opts.footer) + "</span>";
    html += "</" + tag + ">";
    return html;
  }

  function itemHtml(item, opts) {
    opts = opts || {};
    const tag = opts.action ? "button" : "div";
    const attrs = opts.action
      ? ' type="button" data-spire-act="' + opts.action + '"' + (opts.extra || "") + (opts.disabled ? " disabled" : "")
      : "";
    let html = "<" + tag + ' class="spire-item"' + attrs + ' data-spire-explain="item">';
    html += '<span class="spire-item-top"><span class="spire-item-icon">' + esc(item.icon || "🔮") + "</span>" +
      (opts.price != null ? '<span class="spire-item-price">💰 ' + esc(opts.price) + "</span>" : "") + "</span>";
    html += '<strong class="spire-item-name">' + esc(pick(item.name)) + "</strong>";
    html += '<span class="spire-item-text">' + esc(pick(item.text)) + "</span>";
    if (opts.footer) html += '<span class="spire-card-foot">' + esc(opts.footer) + "</span>";
    html += "</" + tag + ">";
    return html;
  }

  function waitLine(done, doneMap) {
    const waiting = ((view && view.order) || []).filter((pid) => !(doneMap && doneMap[pid]));
    if (!waiting.length) return t("全员处理完毕。", "Everyone is done.");
    const names = waiting.map(playerName).join(", ");
    if (done) return t("你已处理完，等待：", "You are done. Waiting for: ") + names;
    return t("还没处理的玩家：", "Still deciding: ") + names;
  }

  function toast(message) {
    const node = byId("Toast");
    if (!node) return;
    node.textContent = message;
    node.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { node.hidden = true; }, 3200);
  }

  function planSignature(v) {
    const mine = (v.players || []).find((p) => p.player_id === v.you) || null;
    return JSON.stringify({
      phase: v.phase,
      legal: v.legal_actions || [],
      hand: mine ? mine.hand.map((c) => c.uid) : [],
      energy: mine ? mine.energy : 0,
      ended: mine ? mine.ended : false,
      potions: mine ? mine.potions.map((p) => p.uid) : [],
      shivs: mine ? mine.shivs : 0,
      gold: mine ? mine.gold : 0,
      character: mine ? mine.character : null,
      blessings: mine ? mine.blessings : [],
      done: v.room ? v.room.done : null,
      votes: v.map ? v.map.votes : null,
      transition: v.transition_votes,
      ack: v.round_ack
    });
  }

  // ---- rendering -----------------------------------------------------------
  function statusLine() {
    if (!view) return "Waiting to start";
    const head = t("第 " + view.act + "/" + view.acts + " 幕", "Act " + view.act + "/" + view.acts);
    const combat = view.combat;
    switch (view.phase) {
      case "setup": return head + " · " + t("选角色", "Choose a character");
      case "blessing": return head + " · " + t("选祝福", "Choose a blessing");
      case "combat": return head + " · " + pick(combat && combat.name) + " · " + t("第 " + (combat ? combat.round : 1) + " 回合", "Round " + (combat ? combat.round : 1)) + " · 🎲 " + (combat ? combat.die : "-");
      case "round_end": return head + " · " + t("回合回顾", "Round recap");
      case "map": return head + " · " + t("选路", "Choose the next room");
      case "reward": return head + " · " + t("战利品", "Rewards");
      case "merchant": return head + " · " + t("商人", "Merchant");
      case "campfire": return head + " · " + t("篝火", "Campfire");
      case "event": return head + " · " + t("事件", "Event");
      case "act_transition": return head + " · " + t("幕间", "Between acts");
      case "final": return head + " · " + t("结算", "Results");
      case "game_over": return head + " · " + t("本局结束", "Run complete");
      default: return head;
    }
  }

  function renderStatus() {
    const node = byId("StatusText");
    if (node) node.textContent = statusLine();
    const has = Boolean(view);
    ["MapBtn", "DeckBtn", "LogBtn"].forEach((id) => {
      const button = byId(id);
      if (button) button.disabled = !has;
    });
  }

  function renderRecent() {
    const node = byId("Recent");
    if (!node) return;
    const entries = ((view && view.log) || []).slice(-3).reverse();
    node.innerHTML = entries.map((entry) => '<div class="spire-recent-line">' + esc(pick(entry)) + "</div>").join("");
  }

  function renderSetup() {
    const chars = (view.catalog && view.catalog.characters) || {};
    const mine = me();
    const chosen = Boolean(mine && mine.character);
    const off = chosen || busy ? " disabled" : "";
    let html = '<section class="spire-section" data-spire-explain="character"><h3 class="spire-caption">' + esc(t("选择你的角色", "Choose your character")) + '</h3><div class="spire-choices">';
    Object.keys(chars).forEach((id) => {
      const data = chars[id];
      const picked = (view.players || []).filter((p) => p.character === id).map((p) => p.player_id);
      const masked = ui.mask && ui.mask.kind === "character" && ui.mask.id === id;
      const relic = data.relic;
      let inner = '<button type="button" class="spire-item" data-spire-act="character" data-spire-id="' + esc(id) + '"' + off + ' data-spire-explain="character_card">';
      inner += '<span class="spire-item-top"><span class="spire-item-icon">' + esc(data.icon || "🧙") + '</span><span class="spire-item-price">❤ ' + esc(data.max_hp) + "</span></span>";
      inner += '<strong class="spire-item-name">' + esc(pick(data.name)) + '</strong><span class="spire-item-text">' + esc(pick(data.blurb)) + "</span>";
      if (relic) inner += '<span class="spire-item-text">' + esc(relic.icon || "🔮") + " " + esc(pick(relic.name)) + " — " + esc(pick(relic.text)) + "</span>";
      inner += "</button>";
      const taken = picked.length ? '<div class="spire-node-voters">' + picked.map((pid) => who(pid)).join(" ") + "</div>" : "";
      html += '<div class="spire-stack">' + pickWrap(inner, masked ? { ok: t("选这个角色", "Choose") } : null) + taken + "</div>";
    });
    html += "</div>";
    html += '<p class="spire-note">' + esc(chosen ? t("你已选好，等待队友。", "Chosen. Waiting for the others.") : t("点一个角色，再确认。", "Tap a character, then confirm.")) + "</p></section>";
    return html;
  }

  function renderBlessing() {
    const mine = me();
    const options = (mine && mine.blessing_options) || [];
    const chosen = Boolean(mine && mine.blessings && mine.blessings.length);
    const off = chosen || busy ? " disabled" : "";
    let html = '<section class="spire-section" data-spire-explain="blessing"><h3 class="spire-caption">' + esc(t("涅奥的祝福：三选一", "Neow's Blessing: pick one")) + '</h3><div class="spire-choices">';
    options.forEach((option, index) => {
      const masked = ui.mask && ui.mask.kind === "blessing" && ui.mask.index === index;
      const inner = '<button type="button" class="spire-item" data-spire-act="blessing" data-spire-index="' + index + '"' + off + ' data-spire-explain="blessing_card">' +
        '<span class="spire-item-top"><span class="spire-item-icon">✨</span></span>' +
        '<strong class="spire-item-name">' + esc(pick(option.name)) + '</strong>' +
        '<span class="spire-item-text">' + esc(pick(option.text)) + "</span></button>";
      html += pickWrap(inner, masked ? { ok: t("选择", "Choose") } : null);
    });
    html += "</div>";
    html += '<p class="spire-note">' + esc(chosen ? t("你已选好，等待队友。", "Chosen. Waiting for the others.") : t("点一个祝福，再确认。", "Tap a blessing, then confirm.")) + "</p></section>";
    return html;
  }

  function isTargetable(enemy) {
    const sel = ui.target;
    if (!sel || enemy.dead) return false;
    if (sel.mode === "enemy") return true;
    if (sel.mode === "row") return !enemy.boss;
    return false;
  }

  function enemyHtml(enemy) {
    const targetable = isTargetable(enemy);
    const rowPlayer = enemy.boss ? null : (view.players || []).find((p) => p.row === enemy.row);
    const cls = "spire-enemy" + (enemy.boss ? " is-boss" : "") + (targetable ? " is-targetable" : "");
    const tipText = enemy.text ? pick(enemy.text) : "";
    let html = '<button type="button" class="' + cls + '" data-spire-enemy="' + esc(enemy.uid) + '" data-spire-explain="enemy"' +
      (tipText ? ' data-spire-tip="' + esc(tipText) + '"' : "") + (targetable ? "" : ' aria-disabled="true"') + ">";
    html += '<span class="spire-enemy-head"><strong>' + esc(pick(enemy.name)) + "</strong>";
    if (enemy.boss) html += '<span class="spire-tag spire-tag-boss">👑 ' + esc(t("首领", "Boss")) + "</span>";
    else if (rowPlayer) html += '<span class="spire-tag">' + who(rowPlayer.player_id) + "</span>";
    html += "</span>";
    html += hpBar(enemy.hp, enemy.max_hp);
    html += '<span class="spire-chips">' + statusChips(enemy) + "</span>";
    const targets = (enemy.targets || []).map((pid) => who(pid)).join(" ");
    html += '<span class="spire-intent" data-spire-explain="intent" data-spire-tip="' + esc(tip("intent")) + '">' +
      '<span class="spire-intent-text">' + esc(pick(enemy.intent_text)) + "</span>" +
      (targets ? '<span class="spire-intent-targets">→ ' + targets + "</span>" : "") + "</span>";
    html += "</button>";
    return html;
  }

  function renderEnemies(combat) {
    const living = ((combat && combat.enemies) || []).filter((e) => !e.dead);
    const bosses = living.filter((e) => e.boss);
    const lanes = {};
    living.filter((e) => !e.boss).forEach((enemy) => {
      const key = String(enemy.row);
      if (!lanes[key]) lanes[key] = [];
      lanes[key].push(enemy);
    });
    let html = '<h3 class="spire-caption">' + esc(pick(combat && combat.name)) +
      " · " + esc(t("第 " + (combat ? combat.round : 1) + " 回合", "Round " + (combat ? combat.round : 1))) +
      ' <span data-spire-explain="die" data-spire-tip="' + esc(tip("die")) + '">🎲 ' + esc(combat ? combat.die : "-") + "</span></h3>";
    html += '<div class="spire-enemies">';
    bosses.forEach((enemy) => { html += enemyHtml(enemy); });
    Object.keys(lanes).sort((a, b) => Number(a) - Number(b)).forEach((key) => {
      lanes[key].forEach((enemy) => { html += enemyHtml(enemy); });
    });
    html += "</div>";
    if (!living.length) html += '<p class="spire-muted">' + esc(t("没有敌人了。", "No enemies left.")) + "</p>";
    return html;
  }

  function playerChips(player) {
    let html = "";
    if (view.phase === "combat" || view.phase === "round_end") html += chip("⚡", player.energy, "energy");
    html += chip("💰", player.gold, "gold");
    html += statusChips(player);
    if (player.shivs) html += chip("🗡️", player.shivs, "shiv");
    if (player.incoming) html += chip("⚠️", player.incoming, "incoming");
    return html;
  }

  function playerHtml(player) {
    const data = ((view.catalog && view.catalog.characters) || {})[player.character] || {};
    const isMe = player.player_id === view.you;
    let html = '<article class="spire-player' + (isMe ? " is-me" : "") + '" data-spire-explain="player">';
    html += '<div class="spire-player-head">' + who(player.player_id);
    if (isMe) html += ' <span class="spire-tag">' + esc(t("你", "You")) + "</span>";
    if (data.name) html += ' <span class="spire-char">' + esc(data.icon || "") + " " + esc(pick(data.name)) + "</span>";
    if (player.ended) html += ' <span class="spire-ended" data-spire-tip="' + esc(tip("ended")) + '">✅ ' + esc(t("已结束", "Ended")) + "</span>";
    html += "</div>";
    html += hpBar(player.hp, player.max_hp);
    html += '<div class="spire-chips">' + playerChips(player) + "</div>";
    if ((player.relics || []).length) {
      html += '<div class="spire-relics" data-spire-explain="relics">';
      player.relics.forEach((relic) => {
        html += '<span class="spire-relic" data-spire-tip="' + esc(pick(relic.name) + " — " + pick(relic.text)) + '">' +
          esc(relic.icon || "🔮") + ' <span class="spire-relic-name">' + esc(pick(relic.name)) + "</span></span>";
      });
      html += "</div>";
    }
    html += "</article>";
    return html;
  }

  function partyInnerHtml() {
    let html = '<h3 class="spire-caption">' + esc(t("队伍", "Party")) + '</h3><div class="spire-party">';
    (view.players || []).forEach((player) => { html += playerHtml(player); });
    html += "</div>";
    return html;
  }

  function potionsHtml() {
    const mine = me();
    if (!mine) return "";
    const inCombat = view.phase === "combat";
    let html = "";
    (mine.potions || []).forEach((potion) => {
      const usable = legal("use_potion") && !potion.passive && (inCombat || potion.outside_combat);
      const masked = ui.mask && ui.mask.kind === "potion" && ui.mask.uid === potion.uid;
      const inner = '<button type="button" class="spire-potion" data-spire-act="potion" data-spire-uid="' + esc(potion.uid) + '"' +
        (usable && !busy ? "" : " disabled") + ' data-spire-explain="potion">' +
        '<span class="spire-potion-icon">' + esc(potion.icon || "🧪") + "</span>" +
        '<span class="spire-potion-name">' + esc(pick(potion.name)) + "</span>" +
        '<span class="spire-potion-text">' + esc(pick(potion.text)) + "</span></button>";
      html += pickWrap(inner, masked ? { ok: t("使用", "Use") } : null, " spire-pick-inline");
    });
    return html;
  }

  function sideHtml() {
    const mine = me();
    let html = '<div class="spire-side">';
    html += '<section class="spire-section" data-spire-explain="party">' + partyInnerHtml() + "</section>";
    if (mine && (mine.potions || []).length) {
      html += '<section class="spire-section" data-spire-explain="potions"><h3 class="spire-caption">' + esc(t("你的药水", "Your potions")) + '</h3><div class="spire-actions">' + potionsHtml() + "</div></section>";
    }
    html += "</div>";
    return html;
  }

  function canPlay(card) {
    const mine = me();
    if (!mine || !legal("play_card")) return false;
    if (card.unplayable) return false;
    if (card.x_cost) return mine.energy >= 0;
    return mine.energy >= Number(card.cost || 0);
  }

  function renderHand() {
    const mine = me();
    if (!mine) return "";
    let html = '<div class="spire-hand-head"><h3 class="spire-caption">' + esc(t("你的手牌", "Your hand")) + " · " + mine.hand.length +
      ' · <span data-spire-explain="energy" data-spire-tip="' + esc(tip("energy")) + '">⚡ ' + esc(mine.energy) + "</span></h3>";
    html += '<span class="spire-muted">' + esc(t("抽牌堆 ", "Draw ") + mine.draw_count + " · " + t("弃牌堆 ", "Discard ") + mine.discard_count + " · " + t("消耗 ", "Exhaust ") + mine.exhaust_count) + "</span></div>";
    if (ui.target) {
      html += '<div class="spire-targetbar" role="status"><span>' + esc(ui.target.label) + '</span><button type="button" class="spire-link" data-spire-act="cancel-target">' + esc(t("取消", "Cancel")) + "</button></div>";
    }
    if (ui.xPick != null) {
      const card = mine.hand.find((c) => c.uid === ui.xPick);
      if (card) {
        html += '<div class="spire-xpick"><span>' + esc(t("「" + pick(card.name) + "」要花几点能量？", "How much Energy for " + pick(card.name) + "?")) + "</span>";
        for (let x = 0; x <= mine.energy; x += 1) {
          html += '<button type="button" class="spire-xbtn" data-spire-act="x" data-spire-x="' + x + '">' + x + "</button>";
        }
        html += '<button type="button" class="spire-link" data-spire-act="cancel-target">' + esc(t("取消", "Cancel")) + "</button></div>";
      }
    }
    html += '<div class="spire-hand">';
    mine.hand.forEach((card) => {
      const playable = canPlay(card);
      const selected = (ui.target && ui.target.kind === "card" && ui.target.id === card.uid) || ui.xPick === card.uid;
      html += cardHtml(card, { action: "card", extra: ' data-spire-uid="' + card.uid + '"', disabled: !playable || busy, selected: selected });
    });
    html += "</div>";
    if (!mine.hand.length) html += '<p class="spire-muted">' + esc(t("手牌打空了。", "Your hand is empty.")) + "</p>";
    html += '<div class="spire-actions">' + potionsHtml();
    if (mine.shivs > 0) {
      html += '<button type="button" class="spire-btn" data-spire-act="shiv" data-spire-explain="shiv"' + (legal("use_shiv") && !busy ? "" : " disabled") + ">🗡️ " + esc(t("小刀", "Shiv")) + " ×" + mine.shivs + "</button>";
    }
    html += '<button type="button" class="spire-btn spire-btn-primary spire-endturn" data-spire-act="end-turn" data-spire-explain="end_turn"' +
      (legal("end_turn") && !busy ? "" : " disabled") + ">" + esc(mine.ended ? t("已结束回合", "Turn ended") : t("结束回合", "End Turn")) + "</button>";
    html += "</div>";
    return html;
  }

  function renderRecap() {
    const summary = view.round_summary;
    if (!summary) return '<p class="spire-muted">' + esc(t("正在结算……", "Resolving...")) + "</p>";
    let html = '<h3 class="spire-caption">' + esc(t("第 " + summary.round + " 回合回顾", "Round " + summary.round + " recap")) + " · 🎲 " + esc(summary.die) + "</h3>";
    html += '<div class="spire-recap-players">';
    (summary.players || []).forEach((entry) => {
      const isMe = entry.player_id === view.you;
      const delta = entry.hp_after - entry.hp_before;
      const plays = entry.plays || [];
      html += '<div class="spire-recap-player' + (isMe ? " is-me" : "") + '">';
      html += '<div class="spire-recap-who">' + who(entry.player_id) + "</div>";
      html += '<div class="spire-recap-plays">' + (plays.length
        ? plays.map((play) => '<span class="spire-play-chip">' + esc(pick(play) + (play.upgraded ? "+" : "") + (play.potion ? " 🧪" : "")) + "</span>").join("")
        : '<span class="spire-muted">' + esc(t("没有出牌", "No plays")) + "</span>") + "</div>";
      html += '<div class="spire-recap-nums"><span>⚔️ ' + esc(t("伤害 ", "Damage ") + entry.damage) + "</span>" +
        '<span class="' + (delta < 0 ? "is-hurt" : delta > 0 ? "is-heal" : "") + '">❤ ' + esc(entry.hp_before) + " → " + esc(entry.hp_after) + "</span></div>";
      html += "</div>";
    });
    html += "</div>";
    if ((summary.enemies || []).length) {
      html += '<ul class="spire-recap-enemies">';
      summary.enemies.forEach((action) => {
        const targets = (action.targets || []).map((pid) => who(pid)).join(" ");
        html += "<li><strong>" + esc(pick(action.name)) + "</strong> " + esc(pick(action.text)) + (targets ? " → " + targets : "") + "</li>";
      });
      html += "</ul>";
    }
    const ack = view.round_ack || {};
    const acked = Boolean(ack[view.you]);
    const waiting = (view.order || []).filter((pid) => !ack[pid]);
    html += '<div class="spire-recap-foot">';
    html += '<button type="button" class="spire-btn spire-btn-primary" data-spire-act="ack-round" data-spire-explain="next_round"' + (acked || busy ? " disabled" : "") + ">" + esc(acked ? t("已确认", "Confirmed") : t("下一回合", "Next Round")) + "</button>";
    html += '<span class="spire-muted">' + esc(t("等待确认：", "Waiting for: ") + waiting.map(playerName).join(", ")) + "</span>";
    html += "</div>";
    return html;
  }

  function renderCombat() {
    const recap = view.phase === "round_end";
    let html = '<div class="spire-combat' + (recap ? " is-recap" : "") + '">';
    if (recap) html += '<section class="spire-section spire-recap" data-spire-explain="recap">' + renderRecap() + "</section>";
    html += '<section class="spire-section spire-enemies-wrap" data-spire-explain="enemies">' + renderEnemies(view.combat) + "</section>";
    html += '<section class="spire-section spire-party-wrap" data-spire-explain="party">' + partyInnerHtml() + "</section>";
    if (!recap) html += '<section class="spire-section spire-hand-wrap" data-spire-explain="hand">' + renderHand() + "</section>";
    html += "</div>";
    return html;
  }

  function nodeById(map, id) {
    for (const row of (map.floors || [])) {
      for (const node of row) {
        if (node.id === id) return node;
      }
    }
    return null;
  }

  function mapBoardHtml(map, interactive) {
    const types = (view.catalog && view.catalog.room_types) || {};
    const currentNode = nodeById(map, map.current);
    const reachable = new Set(interactive ? ((currentNode && currentNode.next) || []) : []);
    const visited = new Set(map.visited || []);
    const votes = map.votes || {};
    const votersByNode = {};
    Object.keys(votes).forEach((pid) => {
      const nodeId = votes[pid];
      if (!votersByNode[nodeId]) votersByNode[nodeId] = [];
      votersByNode[nodeId].push(pid);
    });
    const maskedId = ui.mask && ui.mask.kind === "node" ? ui.mask.id : null;
    let html = '<div class="spire-map"' + (interactive ? ' id="spireMapBoard"' : "") + '><svg class="spire-map-lines" aria-hidden="true"></svg>';
    (map.floors || []).slice().reverse().forEach((row) => {
      html += '<div class="spire-map-floor">';
      row.forEach((node) => {
        const type = types[node.type] || { icon: "❓", zh: node.type, en: node.type };
        const isCurrent = node.id === map.current;
        const isReachable = reachable.has(node.id);
        const cls = ["spire-node", "spire-node-" + node.type];
        if (isCurrent) cls.push("is-current");
        if (visited.has(node.id)) cls.push("is-visited");
        if (isReachable) cls.push("is-reachable");
        const voters = votersByNode[node.id] || [];
        if (voters.length) cls.push("is-voted");
        html += '<div class="spire-node-wrap' + (row.length === 1 ? " spire-node-solo" : "") + '" data-spire-node="' + esc(node.id) + '">';
        html += '<button type="button" class="' + cls.join(" ") + '" data-spire-act="node" data-spire-id="' + esc(node.id) + '" data-spire-explain="node"' +
          (isReachable && !busy ? "" : " disabled") + ">";
        html += '<span class="spire-node-icon">' + esc(type.icon || "❓") + "</span>";
        html += '<span class="spire-node-label">' + esc(pick(type)) + "</span></button>";
        if (voters.length) html += '<div class="spire-node-voters">' + voters.map((pid) => who(pid)).join(" ") + "</div>";
        if (maskedId === node.id) html += maskHtml(t("投票", "Vote"));
        html += "</div>";
      });
      html += "</div>";
    });
    html += "</div>";
    return html;
  }

  function drawMapLines(container) {
    if (!container || !view || !view.map) return;
    const svg = container.querySelector(".spire-map-lines");
    if (!svg) return;
    const base = container.getBoundingClientRect();
    if (!base.width || !base.height) return;
    svg.setAttribute("viewBox", "0 0 " + base.width + " " + base.height);
    const boxes = {};
    container.querySelectorAll("[data-spire-node]").forEach((el) => {
      boxes[el.getAttribute("data-spire-node")] = el.getBoundingClientRect();
    });
    const visited = new Set(view.map.visited || []);
    const parts = [];
    (view.map.floors || []).forEach((row) => row.forEach((node) => {
      const from = boxes[node.id];
      if (!from) return;
      (node.next || []).forEach((nextId) => {
        const to = boxes[nextId];
        if (!to) return;
        const active = node.id === view.map.current || (visited.has(node.id) && visited.has(nextId));
        parts.push('<line x1="' + (from.left - base.left + from.width / 2) + '" y1="' + (from.top - base.top + from.height / 2) +
          '" x2="' + (to.left - base.left + to.width / 2) + '" y2="' + (to.top - base.top + to.height / 2) + '"' +
          (active ? ' class="is-active"' : "") + " />");
      });
    }));
    svg.innerHTML = parts.join("");
  }

  function renderMapPhase() {
    const map = view.map;
    if (!map) return "";
    const voted = Boolean(map.votes && map.votes[view.you]);
    let html = '<section class="spire-section" data-spire-explain="map"><h3 class="spire-caption">' + esc(t("选择下一个房间", "Choose the next room")) + "</h3>";
    html += mapBoardHtml(map, !voted);
    html += '<p class="spire-note">' + esc(voted
      ? t("你已投票，等待队友。票多的路线胜出。", "You voted. Waiting for the others. The route with the most votes wins.")
      : t("亮起来的房间是下一层能去的。点一个再确认，全队票多者胜出。", "Lit rooms are reachable on the next floor. Tap one, then confirm. The route with the most votes wins.")) + "</p></section>";
    return html + sideHtml();
  }

  function rewardTitle(kind) {
    if (kind === "card") return t("选一张牌加入牌组", "Pick one card for your deck");
    if (kind === "potion") return t("药水", "Potion");
    if (kind === "relic") return t("遗物", "Relic");
    return t("奖励", "Reward");
  }

  function renderReward() {
    const r = room();
    const mine = me();
    const pending = (r.pending && r.pending[view.you]) || [];
    const done = isDone();
    const gold = (r.gold && r.gold[view.you]) || 0;
    const potionFull = Boolean(mine && mine.potions.length >= view.potion_limit);
    let html = '<section class="spire-section" data-spire-explain="reward"><h3 class="spire-caption">' + esc(t("战利品", "Rewards")) + (gold ? " · 💰 +" + gold : "") + "</h3>";
    pending.forEach((entry) => {
      html += '<div class="spire-reward-group"><h4 class="spire-subcaption">' + esc(rewardTitle(entry.kind)) + '</h4><div class="spire-choices">';
      (entry.options || []).forEach((option, index) => {
        const masked = ui.mask && ui.mask.kind === "reward" && ui.mask.rewardKind === entry.kind && ui.mask.index === index;
        let disabled = done || busy;
        let inner;
        if (entry.kind === "card") {
          inner = cardHtml(option, { action: "reward-option", extra: ' data-spire-kind="card" data-spire-index="' + index + '"', disabled: disabled });
        } else {
          if (entry.kind === "potion" && potionFull) disabled = true;
          inner = itemHtml(option, {
            action: "reward-option",
            extra: ' data-spire-kind="' + esc(entry.kind) + '" data-spire-index="' + index + '"',
            disabled: disabled,
            footer: entry.kind === "potion" && potionFull ? t("药水栏已满", "Slots full") : ""
          });
        }
        html += pickWrap(inner, masked ? { ok: t("拿取", "Take") } : null);
      });
      html += "</div>";
      if (!done) html += '<button type="button" class="spire-link" data-spire-act="reward-skip" data-spire-kind="' + esc(entry.kind) + '">' + esc(t("跳过这一组", "Skip this group")) + "</button>";
      html += "</div>";
    });
    const bossRelics = r.boss_relics || [];
    if (bossRelics.length) {
      html += '<div class="spire-reward-group"><h4 class="spire-subcaption">' + esc(t("首领遗物（每人限拿一件）", "Boss relics (one each)")) + '</h4><div class="spire-choices">';
      bossRelics.forEach((relic, index) => {
        const masked = ui.mask && ui.mask.kind === "reward" && ui.mask.rewardKind === "boss_relic" && ui.mask.index === index;
        const inner = itemHtml(relic, { action: "reward-option", extra: ' data-spire-kind="boss_relic" data-spire-index="' + index + '"', disabled: busy });
        html += pickWrap(inner, masked ? { ok: t("拿取", "Take") } : null);
      });
      html += "</div></div>";
    }
    if (!pending.length && !bossRelics.length) html += '<p class="spire-note">' + esc(t("没有更多奖励了。", "No more rewards.")) + "</p>";
    html += '<p class="spire-note">' + esc(waitLine(done, r.done)) + "</p></section>";
    return html + sideHtml();
  }

  function renderMerchant() {
    const r = room();
    const mine = me();
    const done = isDone();
    const canBuy = !done && legal("buy_item") && !busy;
    const gold = mine ? mine.gold : 0;
    let html = '<section class="spire-section" data-spire-explain="merchant"><h3 class="spire-caption">' + esc(t("商人", "Merchant")) + " · 💰 " + esc(gold) + "</h3>";
    const row = (title, items, kind) => {
      if (!items || !items.length) return "";
      let out = '<div class="spire-reward-group"><h4 class="spire-subcaption">' + esc(title) + '</h4><div class="spire-choices">';
      items.forEach((item, slot) => {
        const masked = ui.mask && ui.mask.kind === "shop" && ui.mask.shopKind === kind && ui.mask.slot === slot;
        const enabled = canBuy && !item.sold && gold >= item.cost;
        const extra = ' data-spire-kind="' + kind + '" data-spire-slot="' + slot + '"';
        const inner = kind === "card"
          ? cardHtml(item, { action: "shop", extra: extra, disabled: !enabled, footer: item.sold ? t("已售出", "Sold") : "💰 " + item.cost })
          : itemHtml(item, { action: "shop", extra: extra, disabled: !enabled, price: item.cost, footer: item.sold ? t("已售出", "Sold") : "" });
        out += pickWrap(inner, masked ? { ok: t("购买", "Buy"), extra: "💰 " + item.cost } : null);
      });
      return out + "</div></div>";
    };
    html += row(t("遗物", "Relics"), r.relics, "relic");
    html += row(t("药水", "Potions"), r.potions, "potion");
    html += row(t("卡牌", "Cards"), (r.cards && r.cards[view.you]) || [], "card");
    const removeCost = r.remove_cost || 0;
    const canRemove = canBuy && !(r.removed && r.removed[view.you]) && gold >= removeCost;
    html += '<div class="spire-actions">';
    html += '<button type="button" class="spire-btn" data-spire-act="shop-remove"' + (canRemove ? "" : " disabled") + ">🗑️ " + esc(t("移除一张牌", "Remove a card")) + " · 💰 " + esc(removeCost) + "</button>";
    html += '<button type="button" class="spire-btn spire-btn-primary spire-endturn" data-spire-act="leave-room"' + (done || busy ? " disabled" : "") + ">" + esc(done ? t("已离开", "Left") : t("离开商人", "Leave Shop")) + "</button>";
    html += "</div>";
    html += '<p class="spire-note">' + esc(waitLine(done, r.done)) + "</p></section>";
    return html + sideHtml();
  }

  function renderCampfire() {
    const r = room();
    const done = isDone();
    const heal = view.ascension >= 2 ? 2 : 3;
    const off = done || busy ? " disabled" : "";
    const restMask = ui.mask && ui.mask.kind === "camp-rest";
    let html = '<section class="spire-section" data-spire-explain="campfire"><h3 class="spire-caption">' + esc(t("篝火", "Campfire")) + '</h3><div class="spire-choices">';
    const rest = '<button type="button" class="spire-item" data-spire-act="camp-rest"' + off + '><span class="spire-item-top"><span class="spire-item-icon">🔥</span></span>' +
      '<strong class="spire-item-name">' + esc(t("休息", "Rest")) + '</strong><span class="spire-item-text">' + esc(t("回复 " + heal + " 点生命。", "Heal " + heal + " HP.")) + "</span></button>";
    const smith = '<button type="button" class="spire-item" data-spire-act="camp-smith"' + off + '><span class="spire-item-top"><span class="spire-item-icon">🔨</span></span>' +
      '<strong class="spire-item-name">' + esc(t("锻造", "Smith")) + '</strong><span class="spire-item-text">' + esc(t("升级牌组中的一张牌。", "Upgrade one card in your deck.")) + "</span></button>";
    html += pickWrap(rest, restMask ? { ok: t("休息", "Rest") } : null) + pickWrap(smith, null);
    html += "</div>";
    html += '<p class="spire-note">' + esc(waitLine(done, r.done)) + "</p></section>";
    return html + sideHtml();
  }

  function renderEvent() {
    const r = room();
    const event = r.event;
    const done = isDone();
    const mine = me();
    if (!event) return "";
    let html = '<section class="spire-section" data-spire-explain="event"><h3 class="spire-caption">❓ ' + esc(pick(event.name)) + "</h3>";
    html += '<p class="spire-event-text">' + esc(pick(event.text)) + '</p><div class="spire-choices">';
    (event.options || []).forEach((option, index) => {
      const need = option.requires_gold || 0;
      const disabled = done || busy || Boolean(mine && mine.gold < need);
      const masked = ui.mask && ui.mask.kind === "event" && ui.mask.index === index;
      const inner = '<button type="button" class="spire-item" data-spire-act="event-option" data-spire-index="' + index + '"' + (disabled ? " disabled" : "") + '>' +
        '<span class="spire-item-top"><span class="spire-item-icon">' + (index + 1) + "</span>" +
        (need ? '<span class="spire-item-price">💰 ' + esc(need) + "</span>" : "") + "</span>" +
        '<strong class="spire-item-name">' + esc(pick(option.label)) + "</strong></button>";
      html += pickWrap(inner, masked ? { ok: t("选择", "Choose") } : null);
    });
    html += "</div>";
    html += '<p class="spire-note">' + esc(waitLine(done, r.done)) + "</p></section>";
    return html + sideHtml();
  }

  function renderTransition() {
    const votes = view.transition_votes || {};
    const voted = Boolean(votes[view.you]);
    const off = voted || busy ? " disabled" : "";
    const nextMask = ui.mask && ui.mask.kind === "next-act";
    const endMask = ui.mask && ui.mask.kind === "end-run";
    let html = '<section class="spire-section" data-spire-explain="transition"><h3 class="spire-caption">' + esc(t("第 " + view.act + " 幕完成", "Act " + view.act + " complete")) + "</h3>";
    html += '<p class="spire-event-text">' + esc(t("进入下一幕时全员回满生命。也可以就此结束，本次攀登记为胜利。", "Everyone heals to full before the next Act. You can also stop here and count the run as a win.")) + '</p><div class="spire-choices">';
    const next = '<button type="button" class="spire-item" data-spire-act="next-act"' + off + '><span class="spire-item-top"><span class="spire-item-icon">⬆️</span></span>' +
      '<strong class="spire-item-name">' + esc(t("继续下一幕", "Next Act")) + '</strong><span class="spire-item-text">' + esc(t("全员回满生命后进入第 " + (view.act + 1) + " 幕。", "Heal to full and begin Act " + (view.act + 1) + ".")) + "</span></button>";
    const end = '<button type="button" class="spire-item" data-spire-act="end-run"' + off + '><span class="spire-item-top"><span class="spire-item-icon">🏁</span></span>' +
      '<strong class="spire-item-name">' + esc(t("到此结束", "End Run Here")) + '</strong><span class="spire-item-text">' + esc(t("结束攀登，按胜利结算。", "Stop the climb and score it as a win.")) + "</span></button>";
    html += pickWrap(next, nextMask ? { ok: t("继续", "Continue") } : null) + pickWrap(end, endMask ? { ok: t("结束", "End run") } : null);
    html += "</div>";
    const waiting = (view.order || []).filter((pid) => !votes[pid]);
    html += '<p class="spire-note">' + esc(voted ? t("你已投票，等待队友。", "You voted. Waiting for the others.") : t("还没投票的玩家：", "Still voting: ") + waiting.map(playerName).join(", ")) + "</p></section>";
    return html + sideHtml();
  }

  function endReasonText() {
    const reason = view.end_reason || "";
    if (reason === "victory") return t("打通了最后一幕的首领。", "The final Boss has fallen.");
    if (reason === "stopped") return t("队伍选择到此结束。", "The party chose to stop here.");
    if (reason === "death") return t("有队员倒下，全队失败。", "A player fell, so the party loses.");
    return reason;
  }

  function statNum(bucket, playerId) {
    return Number((bucket || {})[playerId] || 0);
  }

  function renderFinal() {
    const stats = view.stats || {};
    const won = Boolean(view.won);
    let html = '<section class="spire-section" data-spire-explain="final">';
    html += '<div class="spire-banner ' + (won ? "is-win" : "is-loss") + '"><h3>' + esc(won ? "🏆 " + t("队伍胜利！", "The party wins!") : "💀 " + t("队伍失败", "The party has fallen")) + "</h3><p>" + esc(endReasonText()) + "</p></div>";
    html += '<div class="spire-stats">';
    (view.players || []).forEach((player) => {
      const data = ((view.catalog && view.catalog.characters) || {})[player.character] || {};
      const pid = player.player_id;
      const taken = statNum(stats.damage_taken, pid);
      const healed = statNum(stats.healed, pid);
      html += '<article class="spire-player spire-final-player' + (pid === view.you ? " is-me" : "") + '">';
      html += '<div class="spire-player-head">' + who(pid) +
        (data.name ? ' <span class="spire-char">' + esc(data.icon || "") + " " + esc(pick(data.name)) + "</span>" : "") + "</div>";
      html += '<div class="spire-recap-nums">' +
        "<span>❤ " + esc(player.hp) + "/" + esc(player.max_hp) + "</span>" +
        "<span>⚔️ " + esc(t("伤害 ", "Damage ") + statNum(stats.damage, pid)) + "</span>" +
        "<span>💀 " + esc(t("击杀 ", "Kills ") + statNum(stats.kills_by, pid)) + "</span>" +
        "<span>🃏 " + esc(t("出牌 ", "Plays ") + statNum(stats.plays, pid)) + "</span>" +
        '<span class="' + (taken > 0 ? "is-hurt" : "") + '">🩸 ' + esc(t("承伤 ", "Taken ") + taken) + "</span>" +
        '<span class="' + (healed > 0 ? "is-heal" : "") + '">💚 ' + esc(t("回复 ", "Healed ") + healed) + "</span>" +
        "<span>🧪 " + esc(t("药水 ", "Potions ") + statNum(stats.potions, pid)) + "</span>" +
        "<span>📚 " + esc(t("牌组 ", "Deck ") + player.deck_count) + "</span>" +
        "<span>🔮 " + esc(t("遗物 ", "Relics ") + (player.relics || []).length) + "</span></div>";
      if ((player.relics || []).length) {
        html += '<div class="spire-relics">';
        player.relics.forEach((relic) => {
          html += '<span class="spire-relic" data-spire-tip="' + esc(pick(relic.name) + " — " + pick(relic.text)) + '">' +
            esc(relic.icon || "🔮") + ' <span class="spire-relic-name">' + esc(pick(relic.name)) + "</span></span>";
        });
        html += "</div>";
      }
      html += "</article>";
    });
    html += "</div>";
    const totalDamage = (view.players || []).reduce((sum, player) => sum + statNum(stats.damage, player.player_id), 0);
    html += '<div class="spire-recap-nums spire-final-totals">' +
      "<span>🗼 " + esc(t("到达第 ", "Reached Act ") + view.act + "/" + view.acts) + "</span>" +
      "<span>⬆️ " + esc(t("进阶 ", "Ascension ") + view.ascension) + "</span>" +
      "<span>🪜 " + esc(t("层数 ", "Floors ") + Number(stats.floors || 0)) + "</span>" +
      "<span>⚔️ " + esc(t("战斗 ", "Combats ") + Number(stats.combats || 0)) + "</span>" +
      "<span>💀 " + esc(t("击杀 ", "Kills ") + Number(stats.kills || 0)) + "</span>" +
      "<span>💎 " + esc(t("精英 ", "Elites ") + Number(stats.elites || 0)) + "</span>" +
      "<span>👑 " + esc(t("首领 ", "Bosses ") + Number(stats.bosses || 0)) + "</span>" +
      "<span>🔥 " + esc(t("全队伤害 ", "Team damage ") + totalDamage) + "</span></div>";
    html += '<div class="spire-actions">';
    if (view.phase === "final") {
      const ready = Boolean(view.ready && view.ready[view.you]);
      const waiting = (view.order || []).filter((pid) => !(view.ready && view.ready[pid]));
      html += '<button type="button" class="spire-btn spire-btn-primary" data-spire-act="confirm-end"' + (ready || busy ? " disabled" : "") + ">" + esc(ready ? t("已确认", "Confirmed") : t("确认结算", "Confirm")) + "</button>";
      html += '<span class="spire-muted">' + esc(t("等待确认：", "Waiting for: ") + waiting.map(playerName).join(", ")) + "</span>";
    } else {
      html += '<button type="button" class="spire-btn spire-btn-primary" data-spire-act="play-again"' + (busy ? " disabled" : "") + ">" + esc(t("再来一局", "Play Again")) + "</button>";
    }
    html += "</div></section>";
    return html;
  }

  function fitHeight() {
    const root = byId("Root");
    if (!root) return;
    root.style.removeProperty("--sp-fill");
    const top = root.getBoundingClientRect().top + (window.scrollY || 0);
    const fill = Math.floor(window.innerHeight - top - 16);
    if (fill > 280) root.style.setProperty("--sp-fill", fill + "px");
  }

  function render() {
    const main = byId("Main");
    if (!main) return;
    const lobby = byId("Lobby");
    const status = byId("Status");
    const recent = byId("Recent");
    const hasView = Boolean(view);
    if (lobby) lobby.hidden = hasView;
    if (status) status.hidden = !hasView;
    if (recent) recent.hidden = !hasView;
    renderStatus();
    if (!hasView) {
      main.className = "spire-main";
      main.innerHTML = "";
      fitHeight();
      return;
    }
    renderRecent();
    const phase = view.phase;
    let html = "";
    if (phase === "setup") html = renderSetup();
    else if (phase === "blessing") html = renderBlessing();
    else if (phase === "combat" || phase === "round_end") html = renderCombat();
    else if (phase === "map") html = renderMapPhase();
    else if (phase === "reward") html = renderReward();
    else if (phase === "merchant") html = renderMerchant();
    else if (phase === "campfire") html = renderCampfire();
    else if (phase === "event") html = renderEvent();
    else if (phase === "act_transition") html = renderTransition();
    else if (phase === "final" || phase === "game_over") html = renderFinal();
    else html = '<p class="spire-empty">' + esc(t("等待中……", "Waiting...")) + "</p>";
    main.className = "spire-main spire-phase-" + phase;
    main.innerHTML = html;
    fitHeight();
    if (phase === "map") {
      const board = byId("MapBoard");
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => drawMapLines(board));
      else drawMapLines(board);
    }
    const dialog = byId("Modal");
    if (dialog && dialog.open && ui.modal) renderModalBody();
  }


  // ---- actions --------------------------------------------------------------
  function send(action) {
    if (busy) return;
    if (typeof sendAction !== "function") {
      toast(t("还没连上房间。", "Not connected to a room yet."));
      return;
    }
    busy = true;
    ui.mask = null;
    ui.target = null;
    ui.xPick = null;
    try {
      sendAction(action);
    } catch (error) {
      busy = false;
    }
    clearTimeout(busyTimer);
    busyTimer = setTimeout(() => { busy = false; render(); }, 2500);
    render();
  }

  function startCard(card, x) {
    ui.xPick = null;
    const mode = card.target === "enemy" || card.target === "row" ? card.target : null;
    if (mode) {
      ui.target = {
        kind: "card",
        id: card.uid,
        mode: mode,
        x: x,
        label: t("给「" + pick(card.name) + "」选目标：点一个敌人。", "Pick a target for " + pick(card.name) + ": tap an enemy.")
      };
      render();
      return;
    }
    const action = { type: "play_card", card_uid: card.uid };
    if (card.x_cost && x != null) action.x = x;
    send(action);
  }

  function onCard(uid) {
    const mine = me();
    const card = mine ? mine.hand.find((c) => c.uid === uid) : null;
    if (!card || !canPlay(card)) return;
    if (card.x_cost) {
      ui.xPick = card.uid;
      ui.target = null;
      render();
      return;
    }
    startCard(card, null);
  }

  function onX(x) {
    const mine = me();
    const card = mine && ui.xPick != null ? mine.hand.find((c) => c.uid === ui.xPick) : null;
    if (!card) {
      ui.xPick = null;
      render();
      return;
    }
    startCard(card, x);
  }

  function onShiv() {
    if (!legal("use_shiv")) return;
    ui.target = { kind: "shiv", mode: "enemy", label: t("给小刀选目标：点一个敌人。", "Pick a target for the Shiv: tap an enemy.") };
    render();
  }

  function onPotion(uid) {
    const mine = me();
    const potion = mine ? mine.potions.find((p) => p.uid === uid) : null;
    if (!potion || !legal("use_potion") || potion.passive) return;
    if (view.phase === "combat" && potion.target === "enemy") {
      ui.target = {
        kind: "potion",
        id: potion.uid,
        mode: "enemy",
        label: t("给「" + pick(potion.name) + "」选目标：点一个敌人。", "Pick a target for " + pick(potion.name) + ": tap an enemy.")
      };
      render();
      return;
    }
    ui.mask = { kind: "potion", uid: potion.uid };
    render();
  }

  function onEnemy(uid) {
    const sel = ui.target;
    if (!sel || !view || !view.combat) return;
    const enemy = (view.combat.enemies || []).find((e) => String(e.uid) === String(uid) && !e.dead);
    if (!enemy || !isTargetable(enemy)) return;
    if (sel.kind === "card") {
      const mine = me();
      const card = mine ? mine.hand.find((c) => c.uid === sel.id) : null;
      if (!card) {
        ui.target = null;
        render();
        return;
      }
      const action = { type: "play_card", card_uid: card.uid };
      if (card.target === "row") action.row = enemy.row;
      else action.target = String(enemy.uid);
      if (card.x_cost && sel.x != null) action.x = sel.x;
      send(action);
    } else if (sel.kind === "shiv") {
      send({ type: "use_shiv", target: String(enemy.uid) });
    } else if (sel.kind === "potion") {
      send({ type: "use_potion", potion_uid: sel.id, target: String(enemy.uid) });
    }
  }

  function onPicker(uid) {
    if (ui.modal === "smith") ui.mask = { kind: "camp-smith", uid: uid };
    else if (ui.modal === "remove") ui.mask = { kind: "shop-remove", uid: uid };
    renderModalBody();
  }

  function confirmMask() {
    const mask = ui.mask;
    if (!mask) return;
    switch (mask.kind) {
      case "character": send({ type: "choose_character", character: mask.id }); break;
      case "blessing": send({ type: "choose_blessing", index: mask.index }); break;
      case "node": send({ type: "move", node: mask.id }); break;
      case "reward": send({ type: "claim_reward", kind: mask.rewardKind, index: mask.index }); break;
      case "shop": send({ type: "buy_item", kind: mask.shopKind, slot: mask.slot }); break;
      case "shop-remove": closeModal(); send({ type: "buy_item", kind: "remove", card_uid: mask.uid }); break;
      case "camp-rest": send({ type: "campfire", choice: "rest" }); break;
      case "camp-smith": closeModal(); send({ type: "campfire", choice: "smith", card_uid: mask.uid }); break;
      case "event": send({ type: "event_choice", index: mask.index }); break;
      case "next-act": send({ type: "next_act" }); break;
      case "end-run": send({ type: "end_run" }); break;
      case "potion": send({ type: "use_potion", potion_uid: mask.uid }); break;
      default:
        ui.mask = null;
        render();
        break;
    }
  }

  function handleAction(act, node) {
    if (node.disabled) return;
    const id = node.getAttribute("data-spire-id");
    const index = Number.parseInt(node.getAttribute("data-spire-index"), 10);
    switch (act) {
      case "mask-ok": confirmMask(); break;
      case "mask-cancel": ui.mask = null; render(); break;
      case "cancel-target": ui.target = null; ui.xPick = null; render(); break;
      case "character": ui.mask = { kind: "character", id: id }; render(); break;
      case "blessing": ui.mask = { kind: "blessing", index: index }; render(); break;
      case "card": onCard(Number(node.getAttribute("data-spire-uid"))); break;
      case "x": onX(Number(node.getAttribute("data-spire-x"))); break;
      case "shiv": onShiv(); break;
      case "potion": onPotion(Number(node.getAttribute("data-spire-uid"))); break;
      case "end-turn": send({ type: "end_turn" }); break;
      case "ack-round": send({ type: "ack_round" }); break;
      case "node": ui.mask = { kind: "node", id: id }; render(); break;
      case "reward-option": ui.mask = { kind: "reward", rewardKind: node.getAttribute("data-spire-kind"), index: index }; render(); break;
      case "reward-skip": send({ type: "skip_reward", kind: node.getAttribute("data-spire-kind") }); break;
      case "shop": ui.mask = { kind: "shop", shopKind: node.getAttribute("data-spire-kind"), slot: Number(node.getAttribute("data-spire-slot")) }; render(); break;
      case "shop-remove": openModal("remove"); break;
      case "leave-room": send({ type: "leave_room" }); break;
      case "camp-rest": ui.mask = { kind: "camp-rest" }; render(); break;
      case "camp-smith": openModal("smith"); break;
      case "event-option": ui.mask = { kind: "event", index: index }; render(); break;
      case "next-act": ui.mask = { kind: "next-act" }; render(); break;
      case "end-run": ui.mask = { kind: "end-run" }; render(); break;
      case "confirm-end": send({ type: "confirm_end" }); break;
      case "play-again": send({ type: "play_again" }); break;
      case "picker": onPicker(Number(node.getAttribute("data-spire-uid"))); break;
      default: break;
    }
  }

  // ---- modal ----------------------------------------------------------------
  function typeOrder(type) {
    const order = { attack: 0, skill: 1, power: 2, status: 3, curse: 4 };
    return order[type] == null ? 5 : order[type];
  }

  function deckBody(mode) {
    const mine = me();
    if (!mine) return "";
    let cards = (mine.deck || []).slice();
    if (mode === "smith") cards = cards.filter((card) => card.can_upgrade);
    cards.sort((a, b) => typeOrder(a.type) - typeOrder(b.type) || pick(a.name).localeCompare(pick(b.name)));
    let html = "";
    if (mode === "smith") html += '<p class="spire-note">' + esc(t("点一张牌查看升级后的效果，再确认。", "Tap a card to preview the upgrade, then confirm.")) + "</p>";
    else if (mode === "remove") html += '<p class="spire-note">' + esc(t("点一张要从牌组里移除的牌，再确认。", "Tap the card to remove from your deck, then confirm.")) + "</p>";
    html += '<div class="spire-deck-grid">';
    cards.forEach((card) => {
      const masked = Boolean(ui.mask && (ui.mask.kind === "camp-smith" || ui.mask.kind === "shop-remove") && ui.mask.uid === card.uid);
      const preview = mode === "smith" && card.upgrade_text ? t("升级后：", "After upgrade: ") + pick(card.upgrade_text) : "";
      const inner = cardHtml(card, mode === "deck"
        ? {}
        : { action: "picker", extra: ' data-spire-uid="' + card.uid + '"', disabled: busy, footer: preview });
      html += pickWrap(inner, masked ? { ok: mode === "smith" ? t("锻造", "Smith") : t("移除", "Remove"), extra: preview } : null);
    });
    html += "</div>";
    if (!cards.length) {
      html += '<p class="spire-muted">' + esc(mode === "smith" ? t("没有可以升级的牌。", "No card can be upgraded.") : t("牌组是空的。", "Your deck is empty.")) + "</p>";
    }
    return html;
  }

  function logBody() {
    const entries = (view && view.log) || [];
    if (!entries.length) return '<p class="spire-muted">' + esc(t("还没有记录。", "Nothing logged yet.")) + "</p>";
    return '<ol class="spire-log-list">' + entries.slice().reverse().map((entry) => "<li>" + esc(pick(entry)) + "</li>").join("") + "</ol>";
  }

  function renderModalBody() {
    const dialog = byId("Modal");
    const body = byId("ModalBody");
    const title = byId("ModalTitle");
    if (!dialog || !body || !ui.modal) return;
    const mode = ui.modal;
    if (mode === "deck") title.textContent = t("你的牌组", "Your deck");
    else if (mode === "smith") title.textContent = t("锻造：选一张牌升级", "Smith: pick a card to upgrade");
    else if (mode === "remove") title.textContent = t("移除：选一张牌", "Remove: pick a card");
    else if (mode === "map") title.textContent = t("地图", "Map");
    else title.textContent = t("日志", "Log");
    let html = "";
    if (mode === "deck" || mode === "smith" || mode === "remove") html = deckBody(mode);
    else if (mode === "map") html = view && view.map ? mapBoardHtml(view.map, false) : '<p class="spire-muted">' + esc(t("还没有地图。", "No map yet.")) + "</p>";
    else html = logBody();
    body.innerHTML = html;
    if (mode === "map") {
      const board = body.querySelector(".spire-map");
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => drawMapLines(board));
      else drawMapLines(board);
    }
  }

  function openModal(mode) {
    const dialog = byId("Modal");
    if (!dialog) return;
    ui.modal = mode;
    ui.mask = null;
    renderModalBody();
    if (!dialog.open && typeof dialog.showModal === "function") dialog.showModal();
  }

  function closeModal() {
    const dialog = byId("Modal");
    ui.modal = null;
    if (ui.mask && (ui.mask.kind === "camp-smith" || ui.mask.kind === "shop-remove")) ui.mask = null;
    if (dialog && dialog.open) dialog.close();
  }

  // ---- tooltip --------------------------------------------------------------
  function isInteractive(node) {
    if (!node || !node.closest) return false;
    return Boolean(node.closest("[" + ACT + "], [data-spire-enemy]:not([aria-disabled='true']), a, input, select, textarea"));
  }

  function showTipFor(node) {
    const text = node && node.getAttribute ? node.getAttribute(TIP) : "";
    const tipEl = byId("Tip");
    if (!text || !tipEl) return false;
    tipEl.textContent = text;
    tipEl.hidden = false;
    const box = node.getBoundingClientRect();
    const tipBox = tipEl.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    let left = box.left + box.width / 2 - tipBox.width / 2;
    left = Math.max(8, Math.min(vw - tipBox.width - 8, left));
    let top = box.top - tipBox.height - 8;
    if (top < 8) top = box.bottom + 8;
    tipEl.style.left = Math.round(left + window.scrollX) + "px";
    tipEl.style.top = Math.round(top + window.scrollY) + "px";
    return true;
  }

  function hideTip() {
    const tipEl = byId("Tip");
    if (tipEl) tipEl.hidden = true;
    clearTimeout(tipTimer);
  }

  function flashTip(node) {
    if (!showTipFor(node)) return;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(hideTip, 3000);
  }

  // ---- state ----------------------------------------------------------------
  function renderState(data) {
    if (!data || data.game_type !== GAME_ID || !data.view) return;
    if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id && currentRoomState.room_id !== data.room_id) return;
    const incoming = data.view;
    const roomChanged = activeRoom !== data.room_id;
    const viewerChanged = Boolean(view && view.you !== incoming.you);
    const sig = planSignature(incoming);
    const planChanged = sig !== planSig;
    planSig = sig;
    if (roomChanged || viewerChanged) {
      ui.mask = null;
      ui.target = null;
      ui.xPick = null;
      closeModal();
      hintWidget.close();
      help.close();
      explain.exit();
    } else if (planChanged) {
      ui.mask = null;
      ui.target = null;
      ui.xPick = null;
    }
    activeRoom = data.room_id;
    view = incoming;
    busy = false;
    clearTimeout(busyTimer);
    hideTip();
    render();
    hintWidget.refresh();
    if (typeof explain.refresh === "function") explain.refresh();
  }

  function reset() {
    view = null;
    planSig = "";
    busy = false;
    ui.mask = null;
    ui.target = null;
    ui.xPick = null;
    closeModal();
    hintWidget.close();
    help.close();
    explain.exit();
    hideTip();
    render();
  }

  function updateConfigUI() {
    const box = document.getElementById("spireConfigBox");
    if (!box) return;
    const visible = typeof currentGameType !== "undefined" && currentGameType === GAME_ID
      && typeof currentRoomState !== "undefined" && !!currentRoomState && currentRoomState.status === "lobby";
    box.classList.toggle("hidden", !visible);
    box.setAttribute("aria-hidden", String(!visible));
  }

  function syncConfig(state) {
    const config = state && state.game_config;
    if (!config) return;
    const ascension = byId("AscensionSelect");
    const acts = byId("ActsSelect");
    if (ascension && config.ascension != null) ascension.value = String(config.ascension);
    if (acts && config.acts != null) acts.value = String(config.acts);
  }

  function syncRoom(state) {
    if (!state || state.game_type !== GAME_ID || state.status === "lobby") reset();
    if (state && state.game_type === GAME_ID) syncConfig(state);
    updateConfigUI();
  }

  // ---- shared widgets -------------------------------------------------------
  const help = typeof window.obgCreateHelp === "function"
    ? window.obgCreateHelp(SPIRE_HELP_CONFIG)
    : { close() {}, isOpen: () => false };

  const hintWidget = typeof window.obgCreateHint === "function"
    ? window.obgCreateHint({
      gameId: GAME_ID,
      button: byId("HintBtn"),
      title: { zh: "提示", en: "Hint" },
      className: "spire-hint-dialog",
      onOpen: () => { explain.exit(); help.close(); hideTip(); },
      render: (hintLang) => (window.spireHintTools
        ? window.spireHintTools.render(view, hintLang)
        : (hintLang === "en" ? "No hint available yet." : "暂时没有提示。"))
    })
    : { close() {}, refresh() {}, isOpen: () => false };

  const explain = typeof window.obgCreateExplain === "function"
    ? window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-spire-explain",
      explanations: SPIRE_EXPLAIN,
      root: () => byId("Panel") || document,
      bypass: ["#spireHelpBtn", "#spireExplainBtn", "#spireHintBtn", ".obg-hint-dialog", ".obg-help-dialog", "#spireModal", "#spireTip"],
      button: byId("ExplainBtn")
    })
    : { enter() {}, exit() {}, toggle() {}, isOpen: () => false, refresh() {} };

  // ---- events ---------------------------------------------------------------
  function onClick(event) {
    const dialog = byId("Modal");
    if (dialog && event.target === dialog) {
      closeModal();
      return;
    }
    const node = event.target.closest ? event.target.closest("[" + ACT + "]") : null;
    if (node) {
      handleAction(node.getAttribute(ACT), node);
      return;
    }
    if (event.target.closest && event.target.closest(".spire-mask")) return;
    const tipNode = event.target.closest ? event.target.closest("[" + TIP + "]") : null;
    if (tipNode && !isInteractive(event.target) && !ui.target) {
      flashTip(tipNode);
      return;
    }
    const enemy = event.target.closest ? event.target.closest("[data-spire-enemy]") : null;
    if (enemy) {
      onEnemy(enemy.getAttribute("data-spire-enemy"));
      return;
    }
    if (ui.mask || ui.target || ui.xPick) {
      ui.mask = null;
      ui.target = null;
      ui.xPick = null;
      render();
    }
  }

  function onKeyDown(event) {
    if (event.key !== "Escape") return;
    if (hintWidget.isOpen() || help.isOpen()) return;
    const dialog = byId("Modal");
    if (dialog && dialog.open) return;
    hideTip();
    if (ui.mask || ui.target || ui.xPick) {
      ui.mask = null;
      ui.target = null;
      ui.xPick = null;
      render();
    }
  }

  function bind(id, handler) {
    const node = byId(id);
    if (node) node.addEventListener("click", handler);
  }

  function init() {
    const panel = byId("Panel");
    if (!panel) return;

    panel.addEventListener("click", onClick);
    panel.addEventListener("pointerover", (event) => {
      if (event.pointerType === "touch") return;
      const node = event.target.closest ? event.target.closest("[" + TIP + "]") : null;
      if (node && !isInteractive(event.target)) showTipFor(node);
    });
    panel.addEventListener("pointerout", (event) => {
      if (event.pointerType === "touch") return;
      const node = event.target.closest ? event.target.closest("[" + TIP + "]") : null;
      if (node) hideTip();
    });
    panel.addEventListener("focusin", (event) => {
      const node = event.target.closest ? event.target.closest("[" + TIP + "]") : null;
      if (node && !isInteractive(event.target)) showTipFor(node);
    });

    const dialog = byId("Modal");
    if (dialog) {
      dialog.addEventListener("close", () => { ui.modal = null; });
      dialog.addEventListener("click", (event) => { if (event.target === dialog) closeModal(); });
    }
    bind("ModalClose", closeModal);
    bind("MapBtn", () => openModal("map"));
    bind("DeckBtn", () => openModal("deck"));
    bind("LogBtn", () => openModal("log"));
    bind("HintBtn", () => { if (hintWidget.isOpen()) hintWidget.close(); else hintWidget.open(); });
    bind("HelpBtn", () => { explain.exit(); hintWidget.close(); help.open(); });
    bind("ExplainBtn", () => { help.close(); hintWidget.close(); explain.toggle(); });

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("obg:help-lang", () => { if (view) render(); });
    window.addEventListener("resize", () => {
      fitHeight();
      const board = byId("MapBoard");
      if (board) drawMapLines(board);
      hideTip();
    });
    window.addEventListener("scroll", hideTip, true);

    if (typeof socket !== "undefined" && socket && typeof socket.on === "function") {
      socket.on("room:state", syncRoom);
      socket.on("system:error", (payload) => {
        busy = false;
        clearTimeout(busyTimer);
        const message = payload && typeof payload === "object" ? payload.message : payload;
        if (message) toast(String(message));
        if (view) render();
      });
      socket.on("disconnect", () => { busy = false; clearTimeout(busyTimer); });
      socket.on("connect", () => { if (view) render(); });
    }

    window.renderSpireGameState = renderState;
    window.showSpireHeaderActions = (visible) => {
      const header = byId("HeaderActions");
      if (header) header.style.display = visible ? "flex" : "none";
      if (!visible) reset();
      updateConfigUI();
    };
    window.getSpireConfig = () => {
      const ascension = byId("AscensionSelect");
      const acts = byId("ActsSelect");
      const rawAscension = ascension ? Number.parseInt(ascension.value, 10) : 0;
      const rawActs = acts ? Number.parseInt(acts.value, 10) : 3;
      return {
        ascension: rawAscension === 1 || rawAscension === 2 ? rawAscension : 0,
        acts: rawActs === 1 ? 1 : 3
      };
    };
    window.updateSpireConfigUI = updateConfigUI;
    window.spireDebug = { getView: () => view, getUi: () => ui };

    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload && lastGameStatePayload.game_type === GAME_ID) {
      renderState(lastGameStatePayload);
    }
    updateConfigUI();
    render();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
