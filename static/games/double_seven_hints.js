/* Double Seven Hint content. Loaded before double_seven.js.
 * Exposes window.getDoubleSevenHints(view, language) -> { summary, items, notes }.
 * The hint reads only the public view, so it never sees hidden tiles.
 */
(() => {
  "use strict";

  const NAMES = {
    rabbit: { zh: "兔子", en: "Rabbit" },
    butterfly: { zh: "蝴蝶", en: "Butterfly" },
    frog: { zh: "青蛙", en: "Frog" },
    swan: { zh: "天鹅", en: "Swan" },
    owl: { zh: "猫头鹰", en: "Owl" },
    squirrel: { zh: "松鼠", en: "Squirrel" },
    bird: { zh: "小鸟", en: "Bird" },
    hedgehog: { zh: "刺猬", en: "Hedgehog" },
    clover: { zh: "四叶草", en: "Clover" }
  };

  window.getDoubleSevenHints = (view, language) => {
    const en = language === "en";
    const say = (zh, enText) => (en ? enText : zh);
    const label = (species) => (NAMES[species] ? (en ? NAMES[species].en : NAMES[species].zh) : species);
    const model = { summary: "", items: [], notes: [] };
    const add = (title, reasons) => model.items.push({ priority: model.items.length + 1, title, reasons });
    const nameOf = (playerId) => {
      const row = (view?.players || []).find((player) => player.player_id === playerId);
      return row ? row.name : say("对手", "an opponent");
    };
    const families = (row) => (row?.groups || []).map((group) =>
      label(group.species) + " ×" + group.size + (group.seven ? " (7)" : "")).join("、");
    const familiesEn = (row) => (row?.groups || []).map((group) =>
      label(group.species) + " ×" + group.size + (group.seven ? " (7)" : "")).join(", ");

    if (!view) {
      model.summary = say("还没开局，现在没有可做的事。", "The game has not started, so there is nothing to do yet.");
      add(say("在 Room Control 按 Start 开局", "Press Start in Room Control to begin"),
        [say("2 到 4 人，每人会拿到 3 块板块。", "Two to four players, and everyone starts with 3 tiles.")]);
      return model;
    }

    const actions = view.legal_actions || [];
    if (view.game_over) {
      model.summary = say("这一局结束了，先看计分面板。", "The game is over. Read the scoring panel first.");
      if (actions.includes("confirm_end")) {
        add(say("看完计分后按 Confirm", "Read the scores, then press Confirm"),
          [say("所有真人都确认后才会出现 Play Again。", "Play Again appears once every human player has confirmed.")]);
      } else if (actions.includes("play_again")) {
        add(say("按 Play Again 再来一局", "Press Play Again for another game"),
          [say("玩家不变，重新洗牌开局。", "Same players, freshly shuffled tiles.")]);
      }
      return model;
    }

    const me = (view.players || []).find((player) => player.player_id === view.you);
    if (!me) {
      model.summary = say("你在观战。", "You are spectating.");
      return model;
    }

    const rack = view.your_rack || [];
    const held = {};
    rack.forEach((tile) => { held[tile.species] = (held[tile.species] || 0) + 1; });
    const clovers = held.clover || 0;
    const ownGroups = me.groups || [];
    const rivals = (view.players || []).filter((player) => player.player_id !== view.you);
    const allGroups = (view.players || []).flatMap((player) =>
      (player.groups || []).map((group) => ({ ...group, owner: player.player_id, ownerName: player.name })));

    if (view.end_trigger) {
      model.notes.push(view.final_turns.length
        ? say("最后一轮：还剩 " + view.final_turns.length + " 位玩家各有一个回合。",
          "Final round: " + view.final_turns.length + " player(s) still get one turn each.")
        : say("最后一轮已经结束。", "The final round is over."));
    }

    if (view.current_turn !== view.you) {
      model.summary = say("现在轮到 " + nameOf(view.current_turn) + "。", "It is " + nameOf(view.current_turn) + "'s turn.");
      const danger = allGroups
        .filter((group) => group.owner !== view.you && !group.seven && group.size >= 5)
        .sort((a, b) => b.size - a.size)[0];
      if (danger) {
        add(say("盯住 " + danger.ownerName + " 的" + label(danger.species) + "家族（" + danger.size + " 块）",
          "Watch " + danger.ownerName + "'s " + label(danger.species) + " family (" + danger.size + " tiles)"),
          [say("它离 7 块只差 " + (7 - danger.size) + " 块。到 7 块会拿 7 标记。",
            "It is " + (7 - danger.size) + " tile(s) away from 7, and 7 tiles earns a 7 token.")]);
      }
      add(say("先想好下回合拿什么", "Plan your next draw"),
        [say("你牌架上有 " + rack.length + " 块、" + view.rack_species + " 种动物。凑到 5 种动物就能在拿牌后喊彩虹。",
          "Your rack holds " + rack.length + " tiles and " + view.rack_species + " animal kind(s). Five kinds unlock a Rainbow right after you take tiles.")]);
      return model;
    }

    if (actions.includes("draw")) {
      const need = view.draw_need || 2;
      model.summary = say("先从桌中央拿 " + need + " 块板块。", "First take " + need + " tile(s) from the centre.");
      const wanted = (view.pool?.face_up || []).filter((tile) => {
        if (tile.species === "clover") return true;
        if (ownGroups.some((group) => group.species === tile.species)) return true;
        return (held[tile.species] || 0) >= 1;
      });
      if (wanted.length) {
        add(say("优先拿这些明牌：" + wanted.map((tile) => label(tile.species)).join("、"),
          "Take these face-up tiles first: " + wanted.map((tile) => label(tile.species)).join(", ")),
          [say("它们能直接加入你已有的家族，或者和你牌架上的同类凑成新家族。四叶草永远值得拿。",
            "They either grow a family you already own or pair up with tiles on your rack. A clover is always worth taking.")]);
      }
      add(say("剩下的名额拿暗牌", "Fill the rest with face-down tiles"),
        [say("暗牌不向别人暴露信息。除非明牌正好是你要的，否则盲拿更稳。",
          "Face-down tiles reveal nothing to rivals. Unless a face-up tile fits your plan, a blind pick is safer.")]);
      if (view.rack_species + need >= 5) {
        add(say("留意彩虹机会", "Watch for a Rainbow"),
          [say("拿完牌后如果牌架上有 5 种不同动物，可以亮牌再多拿 1 块。",
            "With 5 different animals on your rack after taking, you may show them and take 1 extra tile.")]);
      }
      return model;
    }

    if (actions.includes("discard")) {
      model.summary = say("牌架上有 6 块或更多，必须移除 1 块。", "Your rack has 6 or more tiles, so you must remove one.");
      add(say("移除最没用的那块", "Remove your least useful tile"),
        [say("优先移除既不在任何家族里、手里又只有 1 块的动物。它移出游戏，不会回到中央。",
          "Pick an animal that neither belongs to one of your families nor has a second copy on your rack. It leaves the game and does not return to the centre.")]);
      if ((held.clover || 0) >= 2) {
        model.notes.push(say("四叶草留在手里还能再用，先移别的。", "Clovers can still be played later, so remove something else first."));
      }
      return model;
    }

    // Action phase: rank the available plays by how much they gain.
    model.summary = say("轮到你行动。可以任意顺序做任意多次，做完再 Pass。",
      "Your actions. Play as many as you like in any order, then Pass.");

    const reach = ownGroups
      .filter((group) => !group.seven)
      .map((group) => {
        const supply = (held[group.species] || 0) + clovers;
        return { group, missing: 7 - group.size, supply };
      })
      .filter((row) => row.missing > 0 && row.supply >= row.missing)
      .sort((a, b) => a.missing - b.missing)[0];
    if (reach) {
      add(say("把" + label(reach.group.species) + "家族补到 7 块", "Push your " + label(reach.group.species) + " family to 7"),
        [say("现在 " + reach.group.size + " 块，手里还有 " + reach.supply + " 块能用的牌，差 " + reach.missing + " 块。",
          "It has " + reach.group.size + " tiles and you can supply " + reach.supply + " more, so " + reach.missing + " short."),
        me.sevens >= 1
          ? say("这会是你第二个 7 块家族，直接拿 77 标记并触发游戏结束。领先时很划算。",
            "This is your second 7-tile family, so it also takes the 77 token and ends the game. Worth it when you lead.")
          : say("到 7 块能拿 1 个 7 标记，等于白赚 1 分。", "Seven tiles earns a 7 token, a free extra point.")]);
    }

    const cloverTarget = allGroups.find((group) => group.clovers > 0 && (held[group.species] || 0) >= 1);
    if (cloverTarget) {
      add(say("从" + (cloverTarget.owner === view.you ? "你自己的" : cloverTarget.ownerName + " 的")
        + label(cloverTarget.species) + "家族抓四叶草",
        "Grab the clover from " + (cloverTarget.owner === view.you ? "your own " : cloverTarget.ownerName + "'s ")
        + label(cloverTarget.species) + " family"),
        [say("用你手里的" + label(cloverTarget.species) + "换回四叶草，家族大小不变，四叶草还能马上打出去再得 1 分。",
          "Swap your " + label(cloverTarget.species) + " for the clover. The family keeps its size and the clover can be played right away for another point.")]);
    }

    const starts = Object.keys(held)
      .filter((species) => species !== "clover" && held[species] >= 2 && !ownGroups.some((group) => group.species === species))
      .sort((a, b) => held[b] - held[a]);
    if (starts.length) {
      add(say("用" + label(starts[0]) + "开一个新家族", "Start a new " + label(starts[0]) + " family"),
        [say("你有 " + held[starts[0]] + " 块" + label(starts[0]) + "，而且面前还没有这个家族。每摆出 1 块就是 1 分。",
          "You hold " + held[starts[0]] + " " + label(starts[0]) + " tiles and own no such family yet. Every tile laid out is a point.")]);
    }

    const grow = ownGroups
      .filter((group) => (held[group.species] || 0) >= 1 || clovers >= 1)
      .sort((a, b) => (a.seven - b.seven) || (b.size - a.size))[0];
    if (grow) {
      add(say("扩张" + label(grow.species) + "家族", "Extend your " + label(grow.species) + " family"),
        [say("把手里的" + label(grow.species) + (clovers ? "或四叶草" : "") + "打上去，面前多 1 块就多 1 分。",
          "Add a matching tile" + (clovers ? " or a clover" : "") + " from your rack. One more tile in front of you is one more point.")]);
    }

    const swapChances = ownGroups.flatMap((own) =>
      rivals.flatMap((rival) => (rival.groups || [])
        .filter((other) => other.size === own.size && !other.seven && own.size < 7)
        .map((other) => ({ own, other, rival }))));
    if (swapChances.length) {
      const best = swapChances.sort((a, b) => b.other.size - a.other.size)[0];
      add(say("考虑用" + label(best.own.species) + " ×" + best.own.size + "换 " + best.rival.name + " 的"
        + label(best.other.species) + " ×" + best.other.size,
        "Consider swapping " + label(best.own.species) + " ×" + best.own.size + " for " + best.rival.name + "'s "
        + label(best.other.species) + " ×" + best.other.size),
        [say("两边张数相同，分数不变，但换过来的家族离 7 块更近时对你有利。",
          "Equal sizes mean no point change, but taking a family that is closer to 7 works in your favour.")]);
    }

    if (actions.includes("two_for_one") && rack.length >= 3) {
      add(say("牌架太满时用一次二换一", "Use Two for One when your rack is crowded"),
        [say("把 2 块没用的牌正面朝上放回中央，再换 1 块你需要的明牌。每回合只能用 1 次。",
          "Put 2 weak tiles face up in the centre and take 1 tile you need. Only once per turn.")]);
    }

    add(say("做完就按 Pass", "Press Pass when you are done"),
      [rack.length >= 6
        ? say("你现在有 " + rack.length + " 块，Pass 之后必须再移除 1 块。", "You hold " + rack.length + " tiles, so after Pass you must remove 1 tile.")
        : say("牌架不到 6 块，Pass 后直接轮到下一位。清空牌架还能让下回合拿 3 块。",
          "With fewer than 6 tiles on your rack, Pass ends your turn. Emptying the rack earns a 3-tile draw next turn.")]);

    const leader = rivals
      .map((rival) => rival.name + " " + rival.score + (en ? " pts" : " 分"))
      .join(en ? ", " : "、");
    if (leader) {
      model.notes.push(say("当前比分：你 " + me.score + " 分，" + leader + "。",
        "Current scores: you " + me.score + ", " + leader + "."));
    }
    const mine = en ? familiesEn(me) : families(me);
    if (mine) {
      model.notes.push(say("你的家族：" + mine + "。", "Your families: " + mine + "."));
    }
    return model;
  };
})();
