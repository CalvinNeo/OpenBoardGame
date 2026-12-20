/* Skyscraper (GoTown) Hint content. Loaded before skyscraper.js.
 * Exposes window.getSkyscraperHints(view, language) -> { summary, items, notes }.
 * The hint only reads the public view, so it never sees hidden cards.
 */
(() => {
  "use strict";

  const KIND_NAME = {
    wild: { zh: "百搭牌", en: "wild" },
    watchdog: { zh: "看门狗", en: "watchdog" },
    bone: { zh: "骨头", en: "bone" },
    jackhammer: { zh: "凿岩锤", en: "jackhammer" },
    wrecking_ball: { zh: "拆除球", en: "wrecking ball" },
    milkshake: { zh: "奶昔", en: "milkshake" },
    donut: { zh: "甜甜圈小车", en: "donut truck" },
    thief: { zh: "小偷", en: "thief" },
    master_thief: { zh: "神偷", en: "master thief" }
  };

  function cardLabel(card, en) {
    if (card.kind === "floor") return String(card.value);
    const entry = KIND_NAME[card.kind];
    return entry ? (en ? entry.en : entry.zh) : card.kind;
  }

  function pairLabel(view, pair, en) {
    const byId = new Map((view.your_hand || []).map((card) => [card.id, card]));
    return pair.map((id) => {
      const card = byId.get(id);
      if (!card) return "?";
      if (card.kind === "wild") {
        const other = byId.get(pair[0] === id ? pair[1] : pair[0]);
        const value = other && other.kind === "floor" ? 9 - other.value : null;
        return en ? (value == null ? "wild" : "wild(=" + value + ")")
          : (value == null ? "百搭牌" : "百搭牌(=" + value + ")");
      }
      return cardLabel(card, en);
    }).join(en ? " + " : " + ");
  }

  window.getSkyscraperHints = (view, language) => {
    const en = language === "en";
    const say = (zh, enText) => (en ? enText : zh);
    const model = { summary: "", items: [], notes: [] };
    const add = (title, reasons) => model.items.push({ priority: model.items.length + 1, title, reasons });
    const nameOf = (playerId) => {
      const row = (view?.players || []).find((player) => player.player_id === playerId);
      return row ? row.name : say("对手", "an opponent");
    };

    if (!view) {
      model.summary = say("还没开局，现在没有可做的事。", "The game has not started, so there is nothing to do yet.");
      add(say("在 Room Control 选好目标层数后按 Start", "Pick the target floors in Room Control, then press Start"),
        [say("标准局先建到 5 层获胜，短局是 4 层。", "The standard game ends at 5 floors, the short game at 4.")]);
      return model;
    }

    const actions = view.legal_actions || [];
    if (view.game_over || view.phase === "game_over") {
      model.summary = say("这一局结束了。", "This game is over.");
      if (actions.includes("confirm_end")) {
        add(say("看完终局面板后按 Confirm", "Read the final panel, then press Confirm"),
          [say("所有真人确认后才会出现 Play Again。", "Play Again appears once every human player has confirmed.")]);
      } else if (actions.includes("play_again")) {
        add(say("按 Play Again 再来一局", "Press Play Again for another game"),
          [say("玩家和目标层数保持不变。", "The players and target floors stay the same.")]);
      }
      return model;
    }

    const me = view.players.find((player) => player.player_id === view.you);
    if (!me) {
      model.summary = say("你在观战。", "You are spectating.");
      return model;
    }
    if (view.current_turn !== view.you) {
      model.summary = say("现在轮到 " + nameOf(view.current_turn) + "。", "It is " + nameOf(view.current_turn) + "'s turn.");
      add(say("先看谁的塔最高", "Check whose tower is tallest"),
        [say("领先的人最可能被凿岩锤、拆除球或奶昔针对。", "The leader is the most likely target for jackhammers, wrecking balls and milkshakes.")]);
      return model;
    }

    const options = view.options || {};
    const target = view.config.target_floors;
    const rivals = view.players.filter((player) => player.player_id !== view.you);
    const leader = rivals.slice().sort((first, second) => second.floor_count - first.floor_count)[0] || null;
    const danger = rivals.filter((player) => player.floor_count >= target - 1);
    const hand = view.your_hand || [];
    const wildIds = new Set(hand.filter((card) => card.wild).map((card) => card.id));
    model.summary = say(
      "轮到你了。你有 " + me.floor_count + " / " + target + " 层，手里 " + hand.length + " 张牌。",
      "Your turn. You have " + me.floor_count + " / " + target + " floors and " + hand.length + " cards in hand."
    );

    const buildPairs = options.build_pairs || [];
    if (buildPairs.length) {
      const pair = buildPairs.find((entry) => !entry.some((id) => wildIds.has(id))) || buildPairs[0];
      const usesWild = pair.some((id) => wildIds.has(id));
      const wins = me.floor_count + 1 >= target;
      const reasons = [];
      if (wins) {
        reasons.push(say("这一层建完就直接获胜，不用再等。", "This floor wins the game on the spot."));
      } else {
        reasons.push(say("建层是离胜利最近的一步，现在是 " + (me.floor_count + 1) + " / " + target + " 层。",
          "Building is the fastest way to win. It takes you to " + (me.floor_count + 1) + " / " + target + " floors."));
      }
      if (usesWild) {
        reasons.push(say("百搭牌会自动当成互补的点数；两张百搭牌不能组层。", "The wild stands for the matching number. Two wilds cannot pair."));
      }
      add(say("打出 " + pairLabel(view, pair, en) + " 建一层", "Play " + pairLabel(view, pair, en) + " to build a floor"), reasons);
    }

    const steals = options.steal_builds || [];
    if (!buildPairs.length && steals.length) {
      const steal = steals.slice().sort((first, second) => {
        const firstFloors = (view.players.find((row) => row.player_id === first.target_player) || {}).floor_count || 0;
        const secondFloors = (view.players.find((row) => row.player_id === second.target_player) || {}).floor_count || 0;
        return secondFloors - firstFloors;
      })[0];
      const own = hand.find((card) => card.id === steal.card_id);
      const victim = view.players.find((row) => row.player_id === steal.target_player);
      const stolen = victim && victim.floors.length ? victim.floors[victim.floors.length - 1].cards.find((card) => card.id === steal.target_card_id) : null;
      add(
        say("用 " + (own ? own.value : "?") + " 偷 " + nameOf(steal.target_player) + " 顶楼的 " + (stolen ? cardLabel(stolen, en) : "?") + " 来建层",
          "Steal " + nameOf(steal.target_player) + "'s " + (stolen ? cardLabel(stolen, en) : "?") + " with your " + (own ? own.value : "?") + " and build"),
        [
          say("你手里没有相加为 9 的对子，但偷来的牌同样能建层。", "You hold no pair that adds up to 9, and a stolen card builds a floor just the same."),
          say("对手会少一层，这一来一回差两层。", "The opponent loses a floor, so the gap moves by two.")
        ]
      );
    }

    if (danger.length) {
      const threat = danger[0];
      const demolition = (options.demolish || []).find((item) => item.target_player === threat.player_id);
      const bone = (options.bones || []).find((item) => item.target_player === threat.player_id && item.floor_index === threat.floor_count - 1);
      const shake = (options.milkshake || []).find((item) => item.target_player === threat.player_id);
      const donut = (options.donut || [])[0];
      const reason = say(nameOf(threat.player_id) + " 只差一层就赢了，必须先拖住他。",
        nameOf(threat.player_id) + " is one floor from winning, so slow them down first.");
      if (demolition) {
        add(say("拆掉 " + nameOf(threat.player_id) + " 的顶楼", "Demolish " + nameOf(threat.player_id) + "'s top floor"),
          [reason, say("顶楼的两张牌都会进弃牌堆。", "Both cards of that floor go to the discard pile.")]);
      } else if (bone && (hand.some((card) => card.kind === "jackhammer" || card.kind === "wrecking_ball"))) {
        add(say("先用骨头引走 " + nameOf(threat.player_id) + " 顶楼的看门狗", "Use the bone on " + nameOf(threat.player_id) + "'s top-floor watchdog first"),
          [reason, say("看门狗走了之后，凿岩锤或偷牌才能生效。", "Once the watchdog is gone, a jackhammer or a steal can land.")]);
      } else if (shake) {
        add(say("给 " + nameOf(threat.player_id) + " 一杯奶昔", "Send a milkshake to " + nameOf(threat.player_id)),
          [reason, say("他下一回合不抽牌也不补牌。", "They draw nothing and refill nothing on their next turn.")]);
      } else if (donut) {
        add(say("打出甜甜圈小车", "Play the donut truck"),
          [reason, say("所有对手跳过下一回合，你还能多行动一个回合。", "Every opponent skips a turn and you get one extra turn.")]);
      } else if ((options.thief || []).length) {
        add(say("偷 " + nameOf(threat.player_id) + " 的手牌", "Steal from " + nameOf(threat.player_id) + "'s hand"),
          [reason, say("把他可能用来建层的牌拿走。", "Take a card they might have used to build.")]);
      }
    }

    const dog = (options.watchdog || []).find((item) => item.floor_index === me.floor_count - 1);
    if (dog) {
      add(say("把看门狗放在自己的顶楼", "Put a watchdog on your top floor"),
        [say("顶楼最容易被偷或被拆，看门狗能挡住凿岩锤和偷牌。", "The top floor is exposed to steals and jackhammers, and the watchdog blocks both.")]);
    }

    const tool = (options.demolish || [])[0];
    if (tool && !danger.length && leader && leader.floor_count > 0) {
      add(say("拆掉 " + nameOf(leader.player_id) + " 的顶楼", "Demolish " + nameOf(leader.player_id) + "'s top floor"),
        [say(nameOf(leader.player_id) + " 现在的塔最高，拆一层能直接拉平。", nameOf(leader.player_id) + " has the tallest tower, and knocking a floor off closes the gap.")]);
    }

    if (!buildPairs.length && !steals.length) {
      add(say("结束回合，去抽新牌", "End your turn and draw"),
        [say("手里暂时凑不出 9，也偷不到能用的牌。新牌越多，凑对的机会越大。", "You cannot make 9 or steal a usable card yet. More cards mean more chances to find a pair.")]);
    } else {
      add(say("出完牌后记得结束回合", "Remember to end your turn after playing"),
        [say("一个回合可以连续出多张牌，结束回合后才会轮到下一位。", "You can play several cards in one turn. The next player only acts after you end the turn.")]);
    }

    if (hand.length < 3) {
      model.notes.push(say("回合结束时手牌少于 3 张会自动补到 3 张。", "A hand smaller than 3 cards is refilled to 3 at the end of your turn."));
    }
    if (me.milkshakes || me.skip_turns) {
      model.notes.push(say("你面前有待跳过的标记：下一回合会被跳过，不抽牌也不补牌。", "You have a pending skip: your next turn is skipped with no draw and no refill."));
    }
    if (view.deck_count === 0) {
      model.notes.push(say("牌堆已经空了，下次抽牌时会把弃牌堆洗回去。", "The deck is empty. The discard pile is shuffled back in on the next draw."));
    }
    model.notes.push(say("每层必须是两张相加等于 9 的牌，偷牌和拆除都只能作用在对手的顶楼。",
      "A floor is always two cards that add up to 9. Steals and demolition only hit an opponent's top floor."));
    return model;
  };
})();
