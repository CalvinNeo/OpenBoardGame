/* Hint copy for Slay the Spire (尖塔奇兵).
 * Short, plain advice: what to do now and why. Bilingual, driven by the shared
 * Hint dialog (designs/task226.md).
 */
(function () {
  "use strict";

  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ESC[ch]);

  function build(view, lang) {
    const en = lang === "en";
    if (!view || !view.phase) {
      return { summary: en ? "Nothing to decide yet." : "现在还没有需要决定的事。", items: [] };
    }
    const me = (view.players || []).find((player) => player.player_id === view.you) || null;
    const items = [];
    let summary = "";
    const add = (title, body) => items.push({ title, body });
    const name = (entry) => (entry && entry.name ? (en ? entry.name.en : entry.name.zh) : "");

    switch (view.phase) {
      case "setup": {
        const taken = new Set((view.players || []).map((player) => player.character).filter(Boolean));
        if (me && me.character) {
          summary = en ? "You picked a character. Waiting for the others." : "你已经选好角色，等其他人选完。";
          break;
        }
        summary = en ? "Pick a character to start the climb." : "先选一个角色，开始爬塔。";
        const choice = ["ironclad", "silent"].find((id) => !taken.has(id)) || "ironclad";
        if (choice === "ironclad") {
          add(en ? "Ironclad" : "铁甲战士", en
            ? "More HP and Strength growth. Forgiving when you misjudge a fight."
            : "血厚，还能叠力量。看错伤害时更耐打。");
        } else {
          add(en ? "Silent" : "静默猎手", en
            ? "Poison and Shivs wear enemies down. Weaker early, stronger later."
            : "靠中毒和小刀慢慢磨死敌人。前期弱一点，后期强。");
        }
        break;
      }
      case "blessing": {
        const options = (me && me.blessing_options) || [];
        if (me && me.blessings && me.blessings.length) {
          summary = en ? "Blessing chosen. Waiting for the others." : "你已经选好祝福，等其他人。";
          break;
        }
        summary = en ? "Choose one Neow's Blessing." : "从三个涅奥祝福里选一个。";
        if (options.length) {
          const score = { relic: 5, max_hp: 4, upgrade: 4, uncommon: 3, remove: 3, gold: 2, cursed_relic: 2, potion: 1 };
          const best = options.slice().sort((a, b) => (score[b.id] || 0) - (score[a.id] || 0))[0];
          add(name(best), en
            ? "It lasts the whole run, so take the steadiest payoff."
            : "它会陪你整局，优先拿收益最稳的。");
        }
        break;
      }
      case "combat": {
        const combat = view.combat;
        const row = me ? me.row : 0;
        const living = combat ? combat.enemies.filter((enemy) => !enemy.dead) : [];
        const mine = living.filter((enemy) => enemy.row === row || enemy.boss);
        const incoming = me ? me.incoming || 0 : 0;
        const need = Math.max(0, incoming - (me ? me.block : 0));
        const hp = me ? me.hp : 0;
        if (me && me.ended) {
          summary = en ? "You ended your turn." : "你已经结束回合。";
          add(en ? "Wait for the team" : "等队友出完牌", en
            ? "Enemies act once everyone has ended."
            : "所有人都结束后，敌人才会行动。");
          break;
        }
        summary = en
          ? `Round ${combat ? combat.round : 1}. Incoming damage on you: ${incoming}.`
          : `第 ${combat ? combat.round : 1} 回合。这回合会打到你身上的伤害：${incoming}。`;
        if (hp > 0 && need >= hp) {
          add(en ? "Block first" : "先挡伤害", en
            ? `You would lose ${need} with only ${hp} HP. Play Block cards before attacking.`
            : `不挡会掉 ${need} 血，你只剩 ${hp} 血。先出防御牌。`);
        } else if (need > 0) {
          add(en ? `Cover ${need} damage` : `再挡 ${need} 点`, en
            ? "Reach that much Block and you lose no HP this round."
            : "挡到这个数，这回合就不会掉血。");
        }
        const weak = mine.filter((enemy) => !enemy.boss).sort((a, b) => a.hp - b.hp)[0];
        if (weak && weak.hp + weak.block <= 3 && me && me.energy > 0) {
          add(en ? `Finish ${name(weak)}` : `先收掉${name(weak)}`, en
            ? `It has ${weak.hp} HP left. Killing it removes one attack.`
            : `它只剩 ${weak.hp} 血，打掉就少挨一下。`);
        }
        if (need === 0 && me && me.energy > 0) {
          add(en ? "Spend Energy on damage" : "把能量用来输出", en
            ? "You are already covered, so hit the weakest enemy in your row."
            : "这回合已经挡够了，集火本排血最少的敌人。");
        }
        if (me && me.energy <= 0) {
          add(en ? "End your turn" : "可以结束回合", en ? "No Energy left to spend." : "没有能量可花了。");
        }
        if (me && hp * 2 <= me.max_hp && me.potions.some((potion) => potion.id === "blood_potion")) {
          add(en ? "Drink the Blood Potion" : "喝掉血瓶", en
            ? "Low HP makes the next fight risky."
            : "血量太低，下一场战斗很容易倒。");
        }
        break;
      }
      case "round_end": {
        const recap = view.round_summary;
        summary = en ? "Round recap. Confirm it to start the next round." : "回合回顾。确认后进入下一回合。";
        const mineEntry = recap && (recap.players || []).find((entry) => entry.player_id === view.you);
        if (mineEntry && mineEntry.hp_after < mineEntry.hp_before) {
          add(en ? "You lost HP" : "你这回合掉血了", en
            ? `You went from ${mineEntry.hp_before} to ${mineEntry.hp_after} HP. Keep more Energy for Block next round.`
            : `生命从 ${mineEntry.hp_before} 掉到 ${mineEntry.hp_after}，下回合多留点能量防御。`);
        } else {
          add(en ? "Read the next intents" : "看下一回合的意图", en
            ? "Enemy cards already show what they will do next round."
            : "敌人卡上已经写着下一回合要做的事。");
        }
        break;
      }
      case "map": {
        const map = view.map;
        const votes = (map && map.votes) || {};
        if (votes[view.you]) {
          summary = en ? "You voted. Waiting for the others." : "你已经投票，等其他人。";
          add(en ? "Most votes wins" : "票多者胜", en
            ? "On a tie, the earliest player in seat order decides."
            : "平票时由座位最靠前的人决定。");
          break;
        }
        summary = en ? "Vote for the next room." : "给下一个房间投票。";
        if (map) {
          const nodes = map.floors.flat();
          const current = nodes.find((node) => node.id === map.current);
          const next = ((current && current.next) || []).map((id) => nodes.find((node) => node.id === id)).filter(Boolean);
          const ratio = me ? me.hp / Math.max(1, me.max_hp) : 1;
          const gold = me ? me.gold : 0;
          const score = (node) => {
            if (node.type === "campfire") return ratio < 0.6 ? 5 : 2;
            if (node.type === "merchant") return gold >= 6 ? 4 : 2;
            if (node.type === "treasure") return 4;
            if (node.type === "elite") return ratio >= 0.7 ? 3 : 0;
            return 3;
          };
          const best = next.slice().sort((a, b) => score(b) - score(a))[0];
          if (best) {
            const roomType = view.catalog && view.catalog.room_types ? view.catalog.room_types[best.type] : null;
            const label = roomType ? name(roomType) : best.type;
            const why = best.type === "campfire"
              ? (en ? "Low HP: heal before the Boss." : "血量不高，先回血再打 Boss。")
              : best.type === "merchant"
                ? (en ? "You have enough gold to shop." : "金币够用，可以去消费。")
                : best.type === "treasure"
                  ? (en ? "A free relic with no fight." : "白拿遗物，没有战斗。")
                  : best.type === "elite"
                    ? (en ? "You are healthy enough for the relic payout." : "状态不错，可以搏一件遗物。")
                    : (en ? "A normal fight grows your deck steadily." : "普通战斗稳步拿牌。");
            add(en ? `Go to ${label}` : `去${label}`, why);
          }
        }
        break;
      }
      case "reward": {
        const room = view.room || {};
        const pending = (room.pending && room.pending[view.you]) || [];
        if (room.done && room.done[view.you]) {
          summary = en ? "Your rewards are settled." : "你的奖励已经处理完。";
          add(en ? "Wait for the team" : "等队友", en
            ? "The map opens once everyone is done."
            : "所有人处理完才会回到地图。");
          break;
        }
        summary = en ? "Pick your rewards." : "挑你的战利品。";
        pending.forEach((entry) => {
          if (entry.kind === "card") {
            add(en ? "Take one card" : "拿一张牌", en
              ? "Prefer rarer cards. Skip if your deck is already thick."
              : "优先拿稀有度高的，牌组太厚就跳过。");
          } else if (entry.kind === "potion") {
            const full = me && me.potions.length >= view.potion_limit;
            add(en ? "Potion" : "药水", full
              ? (en ? "Your slots are full. Drink one first or skip." : "药水栏满了，先喝一瓶或跳过。")
              : (en ? "A spare potion is handy for the Boss." : "多一瓶药水，打 Boss 时很有用。"));
          } else {
            add(en ? "Take the relic" : "拿遗物", en
              ? "Relics last the whole run."
              : "遗物整局都生效，尽量拿。");
          }
        });
        break;
      }
      case "merchant": {
        const room = view.room || {};
        const gold = me ? me.gold : 0;
        if (room.done && room.done[view.you]) {
          summary = en ? "You left the shop." : "你已经离开商人。";
          break;
        }
        summary = en ? `Merchant. You have ${gold} gold.` : `商人。你有 ${gold} 金币。`;
        if ((room.relics || []).some((relic) => !relic.sold && relic.cost <= gold)) {
          add(en ? "Buy a relic first" : "先买遗物", en
            ? "Relics are worth more than one extra card."
            : "遗物比多一张牌更值。");
        }
        if (((room.cards && room.cards[view.you]) || []).some((card) => !card.sold && card.cost <= gold)) {
          add(en ? "Then a card" : "再买一张牌", en
            ? "Cheaper than a relic and it still improves your deck."
            : "比遗物便宜，也能补强牌组。");
        }
        if (room.removed && !room.removed[view.you] && gold >= room.remove_cost && me && me.deck_count > 12) {
          add(en ? "Remove a starter card" : "移除一张基础牌", en
            ? "A thinner deck draws your best cards more often."
            : "牌组越薄，好牌来得越勤。");
        }
        if (!items.length) {
          add(en ? "Leave the shop" : "离开商人", en
            ? "Nothing here is worth your gold right now."
            : "这里没有值得花钱的东西。");
        }
        break;
      }
      case "campfire": {
        const low = me && me.hp * 100 < me.max_hp * 60;
        summary = en ? "Campfire: Rest or Smith." : "篝火：休息还是锻造。";
        if (low) {
          add(en ? "Rest" : "休息", en
            ? "You are below 60% HP. Heal before the next fight."
            : "血量不到六成，先回血更稳。");
        } else {
          add(en ? "Smith" : "锻造", en
            ? "You are healthy. Upgrade a card you play often."
            : "血量健康，升级一张常用牌更划算。");
        }
        break;
      }
      case "event": {
        const room = view.room || {};
        summary = room.event ? name(room.event) : (en ? "Event" : "事件");
        add(en ? "Read the cost first" : "看清代价再选", en
          ? "Avoid options that cost HP when you are low, and check your gold before paying."
          : "血量低时别选掉血的选项，要花钱的先看金币够不够。");
        break;
      }
      case "act_transition": {
        summary = en ? `Act ${view.act} cleared.` : `第 ${view.act} 幕打通了。`;
        if (view.transition_votes && view.transition_votes[view.you]) {
          summary = en ? "You voted. Waiting for the others." : "你已经投票，等其他人。";
          break;
        }
        add(en ? "Next Act or stop here" : "继续下一幕，或到此收手", en
          ? "Everyone heals to full before the next Act."
          : "进入下一幕时全员回满生命。");
        break;
      }
      case "final": {
        summary = view.won
          ? (en ? "The party wins!" : "队伍通关了！")
          : (en ? "The party has fallen." : "队伍失败了。");
        add(en ? "Confirm the result" : "确认结算", en
          ? "Play Again unlocks once everyone confirms."
          : "全员确认后才能再来一局。");
        break;
      }
      case "game_over": {
        summary = view.won
          ? (en ? "Run complete." : "本局结束。")
          : (en ? "Run over." : "本局结束。");
        add(en ? "Play again" : "再来一局", en
          ? "Start a fresh climb with the same seats."
          : "用同样的座位重新爬一次塔。");
        break;
      }
      default:
        summary = en ? "No decision needed right now." : "现在不需要你做决定。";
    }
    return { summary, items: items.slice(0, 4) };
  }

  function render(view, lang) {
    const advice = build(view, lang);
    const head = `<p class="spire-hint-summary">${esc(advice.summary)}</p>`;
    if (!advice.items.length) return head;
    return head + `<ul class="spire-hint-list">${advice.items
      .map((item) => `<li><strong>${esc(item.title)}</strong><p>${esc(item.body)}</p></li>`)
      .join("")}</ul>`;
  }

  window.spireHintTools = { build, render };
})();
