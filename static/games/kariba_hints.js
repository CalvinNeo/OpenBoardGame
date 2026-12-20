/* Kariba Hint content. Loaded before kariba.js.
 * Exposes window.getKaribaHints(view, language) -> { summary, items, notes }.
 * The hint reads only the public view, so it never sees hidden cards.
 */
(() => {
  "use strict";

  const NAMES = {
    1: { zh: "老鼠", en: "Mouse" },
    2: { zh: "狐獴", en: "Meerkat" },
    3: { zh: "斑马", en: "Zebra" },
    4: { zh: "长颈鹿", en: "Giraffe" },
    5: { zh: "鸵鸟", en: "Ostrich" },
    6: { zh: "猎豹", en: "Cheetah" },
    7: { zh: "犀牛", en: "Rhino" },
    8: { zh: "大象", en: "Elephant" }
  };

  window.getKaribaHints = (view, language) => {
    const en = language === "en";
    const say = (zh, enText) => (en ? enText : zh);
    const label = (animal) => (NAMES[animal] ? (en ? NAMES[animal].en : NAMES[animal].zh) : String(animal));
    const model = { summary: "", items: [], notes: [] };
    const add = (title, reasons) => model.items.push({ priority: model.items.length + 1, title, reasons });
    const nameOf = (playerId) => {
      const row = (view?.players || []).find((player) => player.player_id === playerId);
      return row ? row.name : say("对手", "an opponent");
    };

    if (!view) {
      model.summary = say("还没开局，现在没有可做的事。", "The game has not started, so there is nothing to do yet.");
      add(say("在 Room Control 选好局数后按 Start", "Pick the number of rounds in Room Control, then press Start"),
        [say("标准局是 1 局，也可以选 3 局累计总分。", "The standard game is one round. Three rounds add their scores together.")]);
      return model;
    }

    const actions = view.legal_actions || [];
    if (view.phase === "round_over") {
      model.summary = say("这一局打完了，先看结算。", "This round is over. Read the results first.");
      if (actions.includes("next_round")) {
        add(say("看完结算后按 Next Round", "Read the results, then press Next Round"),
          [say("所有真人都点过之后才会开下一局，起始玩家会轮换。", "The next round starts once every human has pressed it, and the start player rotates.")]);
      } else {
        add(say("等其他人点 Next Round", "Wait for the others to press Next Round"),
          [say("结算面板会一直留在这里。", "The results panel stays on screen.")]);
      }
      return model;
    }
    if (view.phase === "game_over" || view.game_over) {
      model.summary = say("比赛结束了。", "The match is over.");
      if (actions.includes("confirm_end")) {
        add(say("看完终局面板后按 Confirm", "Read the final panel, then press Confirm"),
          [say("所有真人确认后才会出现 Play Again。", "Play Again appears once every human player has confirmed.")]);
      } else if (actions.includes("play_again")) {
        add(say("按 Play Again 再来一局", "Press Play Again for another match"),
          [say("玩家和局数设置保持不变。", "The players and round setting stay the same.")]);
      }
      return model;
    }

    const me = (view.players || []).find((player) => player.player_id === view.you);
    if (!me) {
      model.summary = say("你在观战。", "You are spectating.");
      return model;
    }
    const stacks = new Map((view.stacks || []).map((spot) => [spot.animal, spot]));
    const countAt = (animal) => stacks.get(animal)?.count || 0;
    const targetOf = (animal) => stacks.get(animal)?.target ?? null;

    if (view.current_turn !== view.you) {
      model.summary = say("现在轮到 " + nameOf(view.current_turn) + "。", "It is " + nameOf(view.current_turn) + "'s turn.");
      const fat = (view.stacks || []).filter((spot) => spot.count >= 3).sort((first, second) => second.count - first.count)[0];
      if (fat) {
        add(say("盯住 " + label(fat.animal) + "（" + fat.count + " 张）", "Watch the " + label(fat.animal) + " herd (" + fat.count + " cards)"),
          [say("它已经是 3 张以上，下一个补牌的人就可能触发它。", "It already has three or more, so the next player to add one can trigger it."),
           say("看它会赶走谁，再决定要不要先垫一张牌挡在中间。", "See which herd it would chase, then decide whether to drop a card in between as a blocker.")]);
      } else {
        add(say("看哪些位置已经有 2 张", "Look for spots that already hold 2 cards"),
          [say("谁手里有同种动物，再放 1 张就能赶走更弱的动物。", "Anyone holding that animal needs just one more card to chase a weaker herd.")]);
      }
      return model;
    }

    const options = view.options || {};
    if (view.turn_step === "draw") {
      const need = options.need || 0;
      model.summary = say("补牌阶段：还要摸 " + need + " 张。", "Draw step: take " + need + " more card" + (need === 1 ? "" : "s") + ".");
      const handAnimals = new Set((view.your_hand || []).map((card) => card.animal));
      const open = (view.open_cards || []).map((card, slot) => ({ card, slot })).filter((entry) => entry.card);
      let best = null;
      open.forEach((entry) => {
        const animal = entry.card.animal;
        let score = 0;
        if (handAnimals.has(animal)) score += 1;
        if (countAt(animal) + handAnimals.has(animal) + 1 >= 3 && targetOf(animal) != null) score += 3 + countAt(targetOf(animal));
        if (animal === 1 && countAt(8) > 0) score += 2;
        if (!best || score > best.score) best = { animal, slot: entry.slot, score };
      });
      if (best && best.score >= 2) {
        add(say("拿明牌里的 " + label(best.animal), "Take the open " + label(best.animal)),
          [say("这张能凑齐 3 张触发驱逐，或者和你手里的牌配成对。", "It completes a herd of three or pairs with a card you already hold."),
           say("明牌比盲抽更确定，缺什么就拿什么。", "An open card is certain, while the deck is blind.")]);
      }
      add(say("不够就从牌堆补满", "Fill the rest from the deck"),
        [say("手牌补到 5 张，回合才会结束。", "Your turn ends once your hand is back to 5 cards.")]);
      model.notes.push(say("拿走的明牌会在回合结束时补上新牌。", "Taken open cards are replaced at the end of your turn."));
      return model;
    }

    const plays = options.plays || [];
    model.summary = say(
      "轮到你了。你有 " + me.pile_count + " 张战利品，手里 " + (view.your_hand || []).length + " 张牌。",
      "Your turn. You hold " + me.pile_count + " collected card" + (me.pile_count === 1 ? "" : "s") + " and " + (view.your_hand || []).length + " cards in hand."
    );

    let capture = null;
    plays.forEach((entry) => {
      entry.previews.forEach((preview) => {
        if (!preview.triggers || preview.target == null || preview.gain <= 0) return;
        if (!capture || preview.gain > capture.gain || (preview.gain === capture.gain && preview.count < capture.count)) {
          capture = { animal: entry.animal, count: preview.count, target: preview.target, gain: preview.gain };
        }
      });
    });
    if (capture) {
      const reasons = [
        say("这一手直接把 " + capture.gain + " 张牌收进你的计分堆，分数马上到手。",
          "This play moves " + capture.gain + " card" + (capture.gain === 1 ? "" : "s") + " into your pile right now."),
        say("凑到 3 张就会赶走最近的更弱动物，也就是 " + label(capture.target) + "。",
          "Reaching three cards chases the nearest weaker animal, which is the " + label(capture.target) + ".")
      ];
      if (capture.count === 1) {
        reasons.push(say("只花 1 张牌就触发，剩下的同种牌可以留着下次再用。",
          "It takes only one card, so you keep the rest of that animal for later."));
      }
      add(say("打出 " + capture.count + " 张" + label(capture.animal) + "，赶走" + label(capture.target),
        "Play " + capture.count + " " + label(capture.animal) + " to chase the " + label(capture.target)), reasons);
    }

    const risky = (view.stacks || []).filter((spot) => {
      if (spot.count !== 2 || spot.target == null) return false;
      const mine = plays.find((entry) => entry.animal === spot.animal);
      return !mine && countAt(spot.target) >= 3;
    }).sort((first, second) => countAt(second.target) - countAt(first.target))[0];
    if (risky) {
      const blocker = plays.find((entry) => entry.animal < risky.animal && countAt(entry.animal) === 0
        && !plays.some((other) => other.animal > entry.animal && other.animal < risky.animal));
      if (blocker) {
        add(say("在 " + risky.animal + " 号位下面垫一张" + label(blocker.animal),
          "Drop one " + label(blocker.animal) + " below spot " + risky.animal),
          [say(label(risky.animal) + "已经有 2 张，别人再补 1 张就会收走 " + countAt(risky.target) + " 张" + label(risky.target) + "。",
            "The " + label(risky.animal) + " already has 2 cards. One more lets someone collect " + countAt(risky.target) + " " + label(risky.target) + " cards."),
           say("你先占住更近的弱位，别人触发时就只能拿到你这 1 张。",
            "Taking the nearer spot means a trigger only collects your single card.")]);
      } else {
        add(say("别给 " + label(risky.animal) + " 凑第 3 张", "Do not feed a third " + label(risky.animal)),
          [say("它已经有 2 张，下面的" + label(risky.target) + "有 " + countAt(risky.target) + " 张，谁补第 3 张谁得分。",
            "It already has 2 cards and the " + label(risky.target) + " below holds " + countAt(risky.target) + ". Whoever adds the third scores them.")]);
      }
    }

    const setup = plays.find((entry) => {
      if (capture && entry.animal === capture.animal) return false;
      return entry.held >= 2 && entry.stack + 1 === 2 && entry.target != null;
    });
    if (setup && !capture) {
      add(say("先铺 1 张" + label(setup.animal) + "，手里留 1 张等机会",
        "Lay one " + label(setup.animal) + " and keep the other in hand"),
        [say("你留着同种牌，下回合补 1 张就能凑到 3 张赶走" + label(setup.target) + "。",
          "Keeping the matching card lets you reach three next turn and chase the " + label(setup.target) + "."),
         say("只铺 1 张时别人也可能抢先，所以别铺在太大的牌堆下面。",
          "A rival holding the same animal could trigger first, so avoid spots above a large herd.")]);
    }

    const dump = plays.find((entry) => entry.animal !== 1 && entry.stack === 0 && entry.target == null)
      || plays.find((entry) => entry.animal !== 1 && entry.stack + 1 <= 2);
    if (dump) {
      add(say("没有好机会就打 1 张" + label(dump.animal) + "探路",
        "With no better play, drop one " + label(dump.animal)),
        [say("打在空位或还不满 3 张的位置，不会立刻送分给别人。",
          "Playing onto an empty or small spot does not hand an easy capture to the next player."),
         say("出牌才能补牌，手牌换新才有下一次机会。",
          "You must play to draw, and fresh cards bring the next opportunity.")]);
    }

    const mouse = plays.find((entry) => entry.animal === 1);
    if (mouse) {
      model.notes.push(countAt(8) > 0
        ? say("老鼠只能赶大象。现在湖边有 " + countAt(8) + " 张大象，凑到 3 张老鼠就收走它们。",
          "Mice only chase elephants. The lake holds " + countAt(8) + " elephant card" + (countAt(8) === 1 ? "" : "s") + ", so three mice collect them.")
        : say("老鼠只能赶大象。湖边还没有大象，先把老鼠留在手里。",
          "Mice only chase elephants. No elephants are at the lake yet, so keep your mice."));
    }
    model.notes.push(say("牌堆摸空后不再补牌，谁先打空手牌并结束回合，这一局就结束。",
      "Once the deck is empty nobody draws. The round ends when a player plays their last card and finishes the turn."));
    return model;
  };
})();
