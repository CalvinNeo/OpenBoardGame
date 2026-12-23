/* Spots Hint content. Loaded before spots.js.
 * Exposes window.getSpotsHints(view, language) -> { summary, items, notes }.
 * Reads only the public view, so it never needs hidden state.
 */
(() => {
  "use strict";

  window.getSpotsHints = (view, language) => {
    const en = language === "en";
    const say = (zh, enText) => (en ? enText : zh);
    const model = { summary: "", items: [], notes: [] };
    const add = (title, reasons) => {
      model.items.push({ priority: model.items.length + 1, title, reasons });
    };

    if (!view || !view.players) {
      model.summary = say("还没开局，现在没有可做的事。", "The game has not started, so there is nothing to do yet.");
      add(say("在 Room Control 按 Start 开局", "Press Start in Room Control to begin"),
        [say("2 到 4 人。每人先拿 2 张狗狗卡、1 个零食，院子里埋 1 颗骰子。",
          "Two to four players. Everyone starts with 2 dog cards, 1 treat, and 1 die buried in the yard.")]);
      return model;
    }

    const nameOf = (playerId) => {
      const row = (view.players || []).find((player) => player.player_id === playerId);
      return row ? row.name : say("对手", "an opponent");
    };
    const me = view.players.find((player) => player.player_id === view.you);
    const legal = view.legal_actions || [];
    const goal = view.win_dogs || 6;
    const limit = view.bust_limit || 7;

    if (view.game_over) {
      model.summary = say("这一局结束了，先看计分面板。", "The game is over. Read the scoring panel first.");
      if (legal.includes("confirm_end")) {
        add(say("看完计分后按 Confirm", "Read the scores, then press Confirm"),
          [say("所有真人都确认后才会出现 Play Again。", "Play Again appears once every human player has confirmed.")]);
      } else if (legal.includes("play_again")) {
        add(say("按 Play Again 再来一局", "Press Play Again for another game"),
          [say("玩家不变，重新洗牌开局。", "Same players, freshly shuffled cards.")]);
      }
      return model;
    }

    if (!me) {
      model.summary = say("你在观战。", "You are spectating.");
      return model;
    }

    const needed = new Set();
    (me.dogs || []).forEach((dog) => {
      if (dog.scored) return;
      dog.spots.forEach((spot) => { if (!spot.filled) needed.add(spot.value); });
    });
    const margin = limit - (me.yard_total || 0);
    const risk = (count) => (me.yard_total || 0) + count * (1 - needed.size / 6) * 3.5;

    if (view.current_turn !== view.you) {
      model.summary = say("现在轮到 " + nameOf(view.current_turn) + "。", "It is " + nameOf(view.current_turn) + "'s turn.");
      const leader = [...view.players].sort((a, b) => b.scored - a.scored)[0];
      if (leader && leader.player_id !== view.you && leader.scored >= goal - 2) {
        add(say("盯住 " + leader.name + "，他已经计分 " + leader.scored + " 只", "Watch " + leader.name + ", who already has " + leader.scored + " scored dogs"),
          [say("有人计分满 " + goal + " 只就立刻获胜。", "The first player to score " + goal + " dogs wins immediately.")]);
      }
      add(say("先想好下回合选哪张技巧牌", "Plan which trick you want next"),
        [say("你还有 " + (me.unfilled || 0) + " 个空格，需要的点数是 " + (needed.size ? [...needed].sort().join("、") : "无") + "。",
          "You still have " + (me.unfilled || 0) + " empty spots and need " + (needed.size ? [...needed].sort().join(", ") : "nothing") + ".")]);
      return model;
    }

    const prompt = view.prompt || {};
    const trickById = {};
    (view.tricks || []).forEach((trick) => { trickById[trick.id] = trick; });
    const trickName = (id) => {
      const trick = trickById[id];
      if (!trick) return id;
      return en ? trick.name.en + " " + trick.name.zh : trick.name.zh + " " + trick.name.en;
    };

    if (legal.includes("choose_trick")) {
      model.summary = say("轮到你：选一张技巧牌，或者给已完成的狗狗计分。", "Your turn: pick one face-up trick, or score your completed dogs.");
      const completed = me.completed_unscored || 0;
      if (completed > 0) {
        if (me.scored + completed >= goal) {
          add(say("立刻给狗狗计分，直接获胜", "Score your dogs now to win"),
            [say("计分后你有 " + (me.scored + completed) + " 只，够 " + goal + " 只了。",
              "Scoring gives you " + (me.scored + completed) + " dogs, which reaches " + goal + ".")]);
        } else if (completed >= 2 || margin <= 2) {
          add(say("先给已完成的狗狗计分", "Score your completed dogs first"),
            [say("计分要花掉整个回合，但计分过的狗狗以后爆掉也不会丢。",
              "Scoring costs your whole turn, but scored dogs are safe from every later bust."),
             say("你现在有 " + completed + " 只完成、院子合计 " + (me.yard_total || 0) + "，再埋一颗就可能爆。",
              "You hold " + completed + " completed dog(s) and your yard totals " + (me.yard_total || 0) + ", so one more buried die may bust you.")]);
        }
      }
      const available = (view.tricks || []).filter((trick) => trick.face_up);
      const prefer = [];
      if ((me.treats || 0) === 0) {
        const treat = available.find((trick) => trick.color === "green");
        if (treat) prefer.push([treat.id, say("你现在没有零食，绿色技巧牌能补货。", "You have no treats, and a green trick refills them.")]);
      }
      if (margin <= 2) {
        if (trickById.roll_over && trickById.roll_over.face_up && (me.yard || []).length) {
          prefer.push(["roll_over", say("院子合计 " + me.yard_total + " 已经很危险，翻滚能重掷埋着的骰子。",
            "Your yard total is " + me.yard_total + ", and Roll Over rerolls those buried dice.")]);
        }
      } else {
        if (trickById.howl && trickById.howl.face_up && (me.dogs || []).length < 6) {
          prefer.push(["howl", say("嚎叫先多抽一张狗狗卡，再掷 1 颗骰子。", "Howl adds a dog card and then rolls 1 die.")]);
        }
        const roller = available.find((trick) => trick.color === "blue" || trick.color === "yellow" || trick.color === "purple");
        if (roller) prefer.push([roller.id, say("多掷骰子才能填上空位，你需要 " + (needed.size ? [...needed].sort().join("、") : "的格子已经填满") + "。",
          "Rolling more dice fills spots, and you still need " + (needed.size ? [...needed].sort().join(", ") : "nothing") + ".")]);
      }
      prefer.slice(0, 3).forEach(([id, reason]) => add(say("考虑 " + trickName(id), "Consider " + trickName(id)), [reason]));
      if (!prefer.length) {
        add(say("挑一张风险最低的技巧牌", "Pick the trick with the lowest risk"),
          [say("院子合计 " + (me.yard_total || 0) + "，超过 " + limit + " 就爆。", "Your yard totals " + (me.yard_total || 0) + ", and more than " + limit + " busts.")]);
      }
      return model;
    }

    if (prompt.kind === "assign") {
      model.summary = say("把每颗骰子放到狗狗卡上，或者埋进院子。", "Place each die on a matching dog spot, or bury it in your yard.");
      const dice = prompt.dice || [];
      const fits = dice.filter((die) => needed.has(die.value));
      const misses = dice.filter((die) => !needed.has(die.value));
      if (fits.length) {
        add(say("先放能用的骰子：" + fits.map((die) => die.value).join("、"), "Place the usable dice first: " + fits.map((die) => die.value).join(", ")),
          [say("优先放进只差一两格就完成的狗狗卡。", "Prefer dogs that are only one or two spots away from completion.")]);
      }
      if (misses.length) {
        const bust = misses.some((die) => (me.yard_total || 0) + die.value > limit);
        add(say("这些骰子没地方放：" + misses.map((die) => die.value).join("、"), "These dice have no spot: " + misses.map((die) => die.value).join(", ")),
          [bust
            ? say("埋下去会爆（院子合计会超过 " + limit + "），先处理它们。", "Burying one of them busts you (the yard would pass " + limit + "), so handle them first.")
            : say("只能埋进院子，院子会涨到大约 " + (me.yard_total || 0) + " 加上它们的点数。", "They must be buried, which raises your yard above " + (me.yard_total || 0) + ".")]);
      }
      if (prompt.reroll_allowed && (misses.length >= 2 || (misses.length && margin <= 2))) {
        add(say("可以花 1 个零食重掷整组骰子", "You may spend 1 treat to reroll the whole roll"),
          [say("你有 " + me.treats + " 个零食，重掷必须整组一起掷。", "You hold " + me.treats + " treat(s). A reroll always covers the whole roll.")]);
      }
      if (prompt.allow_discard) {
        add(say("小于院子合计的骰子可以直接弃掉", "Dice lower than your buried total can be discarded"),
          [say("这次掷骰前你院子合计 " + prompt.discard_below + "。", "Your yard totalled " + prompt.discard_below + " before this roll.")]);
      }
      return model;
    }

    if (prompt.kind === "roll_or_stop") {
      const count = Math.max(1, prompt.next_count || 1);
      const projected = risk(count);
      model.summary = say("再掷 " + count + " 颗，还是停手？", "Roll " + count + " more, or stop?");
      if (projected >= limit - 0.5) {
        add(say("建议停手", "Stopping looks safer"),
          [say("再掷 " + count + " 颗后，埋进院子的点数预计会让院子涨到 " + projected.toFixed(1) + " 左右，超过 " + limit + " 就爆。",
            "Rolling " + count + " more is expected to push your yard to about " + projected.toFixed(1) + ", and more than " + limit + " busts.")]);
      } else {
        add(say("可以再掷一轮", "Rolling again is reasonable"),
          [say("你还有 " + (me.unfilled || 0) + " 个空格，院子合计 " + (me.yard_total || 0) + "，还有缓冲。",
            "You still have " + (me.unfilled || 0) + " empty spots and your yard totals " + (me.yard_total || 0) + ", so there is a buffer.")]);
      }
      if (!prompt.stop_allowed) {
        model.notes.push(say("这张技巧牌现在不允许提前停，只能继续掷。", "This trick does not allow stopping early right now."));
      }
      return model;
    }

    if (prompt.kind === "keep_dice") {
      model.summary = prompt.sum_target
        ? say("选出点数合计正好 " + prompt.sum_target + " 的骰子。", "Select dice that total exactly " + prompt.sum_target + ".")
        : say("选出要保留的 " + prompt.keep + " 颗骰子。", "Select the " + prompt.keep + " dice you want to keep.");
      add(say("优先留能放进狗狗卡的点数", "Keep dice that fit your open spots"),
        [say("你需要的点数是 " + (needed.size ? [...needed].sort().join("、") : "无") + "。", "You need " + (needed.size ? [...needed].sort().join(", ") : "nothing") + ".")]);
      return model;
    }

    if (prompt.kind === "choose_number") {
      model.summary = say("选一个掷出的点数，保留所有这个点数的骰子。", "Pick one rolled number and keep every die showing it.");
      add(say("选你缺的那个点数", "Pick a number you still need"),
        [say("你需要的点数是 " + (needed.size ? [...needed].sort().join("、") : "无") + "。", "You need " + (needed.size ? [...needed].sort().join(", ") : "nothing") + ".")]);
      return model;
    }

    if (prompt.kind === "name_number") {
      model.summary = say("先说一个点数，再掷骰子。", "Name a number before rolling.");
      add(say("报你需要的最大点数", "Name the highest number you still need"),
        [say("大于这个点数的骰子会被直接弃掉。", "Dice greater than that number are discarded.")]);
      return model;
    }

    if (prompt.kind === "dig") {
      model.summary = say("你可以调整埋在院子里的骰子，还剩 " + prompt.remaining + " 次。", "You may adjust buried dice. " + prompt.remaining + " adjustment(s) left.");
      add(say("把自己的高点埋骰减 1", "Lower one of your own high buried dice"),
        [say("院子合计越低越安全。", "A lower yard total is safer.")]);
      add(say("或者把对手的骰子加 1 让他爆掉", "Or raise a rival's die to bust them"),
        [say("对手院子合计超过 " + limit + " 就会爆。", "A rival busts when their yard passes " + limit + ".")]);
      return model;
    }

    if (prompt.kind === "retrieve") {
      model.summary = say("把这颗骰子设成牌库顶那张卡上的一个点数。", "Set the die to a number shown on the top card of the dog deck.");
      add(say("选一个你现在缺的点数", "Pick a number you still need"),
        [say("可用的点数是 " + (prompt.options || []).join("、") + "。", "Available numbers: " + (prompt.options || []).join(", ") + ".")]);
      return model;
    }

    if (prompt.kind === "trot") {
      model.summary = say("可以把狗狗卡上的一颗骰子移到另一个空格。", "You may move one die on your dogs to another empty spot.");
      add(say("能补完一只狗狗就值得移", "Move a die if it completes a dog"),
        [say("移走的骰子会按新格子的点数变化。", "The moved die changes to the destination spot's number.")]);
      return model;
    }

    if (prompt.kind === "bolt_setup") {
      model.summary = say("决定这次要一颗一颗掷多少颗骰子。", "Choose how many dice to roll one at a time.");
      add(say("院子越接近 " + limit + " 就选越少", "Pick fewer dice the closer your yard is to " + limit),
        [say("爪印数不少于剩余骰子数时才能提前停。", "You can stop early only when your paw prints match the dice left to roll.")]);
      return model;
    }

    if (prompt.kind === "dogpile_pick") {
      model.summary = say("从你的院子或狗狗卡上取一颗骰子一起掷。", "Take one die from your yard or your dogs to roll with the others.");
      add(say("取一颗最不值钱的骰子", "Take the die you need least"),
        [say("这颗骰子会被重新掷一次。", "That die is rolled again.")]);
      return model;
    }

    model.summary = say("按提示完成当前动作。", "Follow the prompt to finish this step.");
    return model;
  };
})();
