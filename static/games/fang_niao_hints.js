(function (root) {
  "use strict";

  // Hint ranking for Square Bird (方鸟). It reads only what the viewer can see:
  // the four fence rows, the viewer's own hand and collection, and the public
  // collections and hand counts of the other players.
  const NAMES = {
    flamingo: ["火烈鸟", "Flamingo"],
    owl: ["猫头鹰", "Owl"],
    toucan: ["大嘴鸟", "Toucan"],
    duck: ["鸭子", "Duck"],
    pelican: ["鹈鹕", "Pelican"],
    parrot: ["鹦鹉", "Parrot"],
    sparrow: ["麻雀", "Sparrow"],
    magpie: ["喜鹊", "Magpie"],
  };
  const EMOJI = {
    flamingo: "🦩",
    owl: "🦉",
    toucan: "🦚",
    duck: "🦆",
    pelican: "🦢",
    parrot: "🦜",
    sparrow: "🐦",
    magpie: "🪶",
  };
  const FALLBACK = {
    flamingo: { count: 7, small: 2, big: 3 },
    owl: { count: 10, small: 3, big: 4 },
    toucan: { count: 10, small: 3, big: 4 },
    duck: { count: 10, small: 3, big: 4 },
    pelican: { count: 10, small: 3, big: 4 },
    parrot: { count: 13, small: 4, big: 6 },
    sparrow: { count: 16, small: 4, big: 6 },
    magpie: { count: 20, small: 5, big: 7 },
  };

  function cfgMap(view) {
    const map = {};
    Object.keys(FALLBACK).forEach((id) => { map[id] = FALLBACK[id]; });
    (Array.isArray(view && view.bird_config) ? view.bird_config : []).forEach((item) => {
      if (item && item.id) {
        map[item.id] = {
          count: Number(item.count),
          small: Number(item.small),
          big: Number(item.big),
        };
      }
    });
    return map;
  }

  function countBy(list) {
    const counts = {};
    (Array.isArray(list) ? list : []).forEach((item) => { counts[item] = (counts[item] || 0) + 1; });
    return counts;
  }

  function progress(collection) {
    const entries = Object.keys(collection || {}).map((key) => Number(collection[key] || 0)).filter((n) => n > 0);
    return {
      species: entries.length,
      big: entries.filter((n) => n >= 3).length,
    };
  }

  // Mirrors the capture rule in game/fang_niao.py: scan inward from the chosen
  // end to the first matching bird and take everything in between.
  function capture(row, bird, side) {
    const list = Array.isArray(row) ? row : [];
    let matchIndex = -1;
    if (side === "left") {
      matchIndex = list.findIndex((type) => type === bird);
      if (matchIndex > 0) return { matchIndex: matchIndex, captured: list.slice(0, matchIndex) };
    } else {
      for (let i = list.length - 1; i >= 0; i -= 1) {
        if (list[i] === bird) { matchIndex = i; break; }
      }
      if (matchIndex >= 0 && matchIndex < list.length - 1) {
        return { matchIndex: matchIndex, captured: list.slice(matchIndex + 1) };
      }
    }
    return { matchIndex: matchIndex, captured: [] };
  }

  function level(count, cfg) {
    if (!cfg) return 0;
    if (count >= cfg.big) return 2;
    if (count >= cfg.small) return 1;
    return 0;
  }

  function build(view, lang) {
    const zh = lang !== "en";
    const tr = (cn, en) => (zh ? cn : en);
    const cfg = cfgMap(view);
    const name = (id) => (NAMES[id] ? tr(NAMES[id][0], NAMES[id][1]) : id);
    const label = (id) => `${EMOJI[id] || "🐦"} ${name(id)}`;
    const sideName = (side) => (side === "left" ? tr("左端", "left") : tr("右端", "right"));
    const rowName = (index) => tr(`第 ${index + 1} 行`, `Row ${index + 1}`);
    const count = (n, singular, plural) => `${n} ${n === 1 ? singular : plural}`;
    const join = (parts) => parts.filter(Boolean).join(zh ? "" : " ");
    const summarise = (types) => {
      const counts = countBy(types);
      return Object.keys(counts).map((type) => `${label(type)} ×${counts[type]}`).join(zh ? "、" : ", ");
    };
    const item = (title, reason, action, priority) => ({
      title: title,
      reason: reason,
      action: action || null,
      priority: priority || 0,
    });
    const caveat = tr(
      "提示只根据公开信息和你的手牌，不会替你行动。",
      "Hints use public information and your own hand. They never act for you."
    );
    const result = (summary, items) => ({ summary: summary, items: items, caveat: caveat });

    if (!view || !Array.isArray(view.players) || !view.players.length) {
      return result(tr("游戏还没开始。", "The game has not started."), [
        item(
          tr("在 Room Control 里准备", "Ready up in Room Control"),
          tr("全员准备后点 Start 就会发牌。", "Cards are dealt once everyone is ready and Start is pressed.")
        ),
      ]);
    }

    const me = view.players.find((player) => player.player_id === view.you);
    if (!me) {
      return result(tr("你在观战。", "You are spectating."), [
        item(
          tr("看四行两端的同种鸟", "Watch the row ends"),
          tr("观战时没有你能执行的行动。每行两端的同种鸟决定了下一位玩家能夹走多少牌。",
            "There is no action for you while spectating. The matching birds at each row end decide how much the next player can capture.")
        ),
      ]);
    }

    const collection = view.collection || me.collection || {};
    const mine = progress(collection);
    const situation = tr(
      `你的收藏现在是 ${mine.species}/7 种，其中 ${mine.big}/2 种达到 3 张。`,
      `Your collection is at ${mine.species}/7 types and ${mine.big}/2 types with 3 or more.`
    );

    if (view.game_over) {
      const winner = view.players.find((player) => player.player_id === view.winner);
      const won = progress(winner ? winner.collection : {});
      const how = won.species >= 7
        ? tr("收藏了 7 种不同的鸟", "seven different birds")
        : won.big >= 2
          ? tr("两种鸟各不少于 3 张", "two types with at least 3 each")
          : tr("达成了胜利条件", "the win condition");
      const who = winner ? winner.name : tr("有玩家", "Someone");
      return result(tr(`${who} 赢了，靠的是${how}。`, `${who} won with ${how}.`), [
        item(
          tr("核对收藏区", "Read the collections"),
          tr("收藏区列出了每位玩家的鸟种和数量，这就是这一局的完整结果。",
            "The collections list every player's birds and counts, which is the full result of this game.")
        ),
      ]);
    }

    const handCounts = countBy(view.hand);
    const rows = Array.isArray(view.rows) ? view.rows : [];
    const legal = Array.isArray(view.legal_actions) ? view.legal_actions : [];
    const deckLeft = Number.isInteger(view.deck_count) ? view.deck_count : 0;

    if (view.current_turn !== view.you) {
      const actor = view.players.find((player) => player.player_id === view.current_turn);
      const who = actor ? actor.name : tr("其他玩家", "another player");
      let nearest = null;
      Object.keys(handCounts).forEach((type) => {
        const need = (cfg[type] ? cfg[type].small : 99) - handCounts[type];
        if (need > 0 && (!nearest || need < nearest.need)) nearest = { type: type, need: need };
      });
      const items = [
        item(
          tr("盯住四行的两端", "Watch both ends of every row"),
          tr("对手放下的鸟会改变每一行能夹到的牌，留意哪一行新出现了成对的同种鸟。",
            "Every lay changes what can be captured, so note which rows gained a new matching pair.")
        ),
      ];
      if (nearest) {
        items.push(item(
          tr(`先想好 ${label(nearest.type)}：还差 ${nearest.need} 张到小群`,
            `Plan around ${label(nearest.type)}: ${count(nearest.need, "card", "cards")} short of a small flock`),
          tr("到小群后可以收藏 1 张，离 7 种或两种 3 张更近一步。",
            "A small flock banks 1 card and moves you toward 7 types or two flocks of 3.")
        ));
      }
      return result(tr(`${who} 正在行动。${situation}`, `${who} is acting. ${situation}`), items);
    }

    if (legal.includes("play_birds") && view.phase === "lay") {
      const options = [];
      Object.keys(handCounts).forEach((bird) => {
        rows.forEach((row, rowIndex) => {
          ["left", "right"].forEach((side) => {
            const info = capture(row, bird, side);
            const after = Object.assign({}, handCounts);
            delete after[bird];
            info.captured.forEach((type) => { after[type] = (after[type] || 0) + 1; });
            const completed = [];
            Object.keys(after).forEach((type) => {
              const before = level(handCounts[type] || 0, cfg[type]);
              const now = level(after[type] || 0, cfg[type]);
              if (now > before) completed.push({ type: type, level: now });
            });
            const fresh = Object.keys(after).filter((type) => after[type] > 0 && !(handCounts[type] || 0)).length;
            const afterTotal = Object.values(after).reduce((sum, n) => sum + n, 0);
            const capturedCount = info.captured.length;
            const score = capturedCount
              ? capturedCount * 3 + completed.length * 8 + fresh * 2 + (afterTotal === 0 ? 4 : 0)
              : 0;
            options.push({
              bird: bird,
              rowIndex: rowIndex,
              side: side,
              captured: info.captured,
              adjacent: info.matchIndex >= 0,
              completed: completed,
              fresh: fresh,
              afterTotal: afterTotal,
              score: score,
            });
          });
        });
      });
      options.sort((a, b) => b.score - a.score || b.captured.length - a.captured.length);
      const items = options.filter((option) => option.score > 0).slice(0, 3).map((option, index) => {
        const n = option.captured.length;
        const title = tr(
          `${label(option.bird)} ×${handCounts[option.bird]} → ${rowName(option.rowIndex)}${sideName(option.side)}，夹走 ${n} 张`,
          `${label(option.bird)} ×${handCounts[option.bird]} → ${rowName(option.rowIndex)} ${sideName(option.side)}, captures ${count(n, "card", "cards")}`
        );
        const parts = [tr(`夹到 ${summarise(option.captured)}。`, `You capture ${summarise(option.captured)}.`)];
        option.completed.forEach((entry) => {
          parts.push(entry.level === 2
            ? tr(`${label(entry.type)} 直接凑够大群，放完鸟就能收藏 2 张。`,
              `${label(entry.type)} completes a big flock, so you can bank 2 right after this lay.`)
            : tr(`${label(entry.type)} 凑够小群，放完鸟可以收藏 1 张。`,
              `${label(entry.type)} completes a small flock, so you can bank 1 right after this lay.`));
        });
        if (!option.completed.length && option.captured.some((type) => !(collection[type] > 0))) {
          parts.push(tr("夹到的鸟里有你收藏区还没有的种类，离 7 种更近。",
            "Some captured birds are new to your collection, which moves you toward 7 types."));
        }
        if (option.afterTotal === 0) {
          parts.push(tr("打完这一手你的手牌会清空，回合结束时全员弃手重抽 8 张。",
            "This empties your hand, so everyone discards and redraws 8 cards when the turn ends."));
        }
        return item(title, join(parts), { type: "play", bird: option.bird, row: option.rowIndex, side: option.side }, 3 - index);
      });

      if (items.length < 2 && options.length) {
        const dig = options.slice().sort((a, b) =>
          (Number(b.adjacent) - Number(a.adjacent)) || (handCounts[b.bird] - handCounts[a.bird]))[0];
        if (dig) {
          items.push(item(
            tr(`${label(dig.bird)} ×${handCounts[dig.bird]} → ${rowName(dig.rowIndex)}${sideName(dig.side)}，抽 2 张`,
              `${label(dig.bird)} ×${handCounts[dig.bird]} → ${rowName(dig.rowIndex)} ${sideName(dig.side)}, draw 2`),
            join([
              tr(`这一端夹不到牌，放下后从牌库抽 2 张补手牌，牌库还剩 ${deckLeft} 张。`,
                `Nothing can be captured from this end, so you draw 2 cards from the deck. The deck has ${deckLeft} left.`),
              tr("放下的鸟会留在这一行，下家可能借它夹牌。",
                "The birds you lay stay in that row, and the next player may use them as a capture point."),
            ]),
            { type: "play", bird: dig.bird, row: dig.rowIndex, side: dig.side },
            1
          ));
        }
      }
      return result(tr(`轮到你放鸟。${situation}`, `Your turn to lay. ${situation}`), items);
    }

    if (view.phase === "bank") {
      const bankable = (Array.isArray(view.bankable) ? view.bankable : Object.keys(handCounts))
        .filter((type) => cfg[type] && (handCounts[type] || 0) >= cfg[type].small);
      const bankOptions = bankable.map((type) => {
        const countNow = handCounts[type] || 0;
        const keep = countNow >= cfg[type].big ? 2 : 1;
        const have = Number(collection[type] || 0);
        const speciesGain = have > 0 ? 0 : 1;
        const bigGain = have < 3 && have + keep >= 3 ? 1 : 0;
        const speciesAfter = mine.species + speciesGain;
        const bigAfter = mine.big + bigGain;
        const wins = speciesAfter >= 7 || bigAfter >= 2;
        const score = (wins ? 100 : 0) + bigGain * 12 + speciesGain * 7 + keep * 2;
        return {
          type: type,
          countNow: countNow,
          keep: keep,
          speciesAfter: speciesAfter,
          bigAfter: bigAfter,
          bigGain: bigGain,
          speciesGain: speciesGain,
          wins: wins,
          score: score,
        };
      }).sort((a, b) => b.score - a.score);

      const items = bankOptions.slice(0, 3).map((option, index) => {
        const title = tr(`收藏 ${label(option.type)} ×${option.countNow}，留 ${option.keep} 张`,
          `Bank ${label(option.type)} ×${option.countNow}, keep ${option.keep}`);
        const parts = [];
        if (option.wins) {
          parts.push(option.speciesAfter >= 7
            ? tr(`收藏后你会有 ${option.speciesAfter} 种不同的鸟，直接达成胜利。`,
              `This gives you ${option.speciesAfter} different birds, which wins the game.`)
            : tr("收藏后你会有两种鸟各不少于 3 张，直接达成胜利。",
              "This gives you two types with at least 3 each, which wins the game."));
        } else {
          parts.push(tr(`收藏后种类 ${option.speciesAfter}/7，3 张以上的鸟种 ${option.bigAfter}/2。`,
            `After banking you are at ${option.speciesAfter}/7 types and ${option.bigAfter}/2 types with 3 or more.`));
          if (option.bigGain) {
            parts.push(tr(`${label(option.type)} 会成为你第一个 3 张以上的鸟种。`,
              `${label(option.type)} becomes your first type with 3 or more.`));
          } else if (option.speciesGain) {
            parts.push(tr("这是收藏区里的新种类。", "This is a new type for your collection."));
          }
        }
        const spare = option.countNow - option.keep;
        if (spare > 0) {
          parts.push(tr(`多出的 ${spare} 张会进弃牌堆。`,
            `The other ${count(spare, "card goes", "cards go")} to the discard pile.`));
        }
        return item(title, join(parts), { type: "bank", bird: option.type }, 3 - index);
      });

      const handTotal = Object.values(handCounts).reduce((sum, n) => sum + n, 0);
      items.push(item(
        tr("不收藏，直接结束回合", "Skip banking and end the turn"),
        handTotal === 0
          ? tr("你现在手牌是空的，结束回合会触发全员弃手并重抽 8 张。",
            "Your hand is empty, so ending the turn makes everyone discard and redraw 8 cards.")
          : tr("剩下的手牌会留到下一回合继续用来夹牌。",
            "The rest of your hand stays with you for the next round of captures."),
        null,
        1
      ));
      return result(tr(`放鸟完成，现在可以收藏。${situation}`, `Lay done, time to bank. ${situation}`), items);
    }

    return result(tr(`暂时没有你能执行的行动。${situation}`, `No action for you right now. ${situation}`), [
      item(tr("等对手行动完", "Wait for the other players"),
        tr("轮到你时再选一种手牌放到某一行的一端。",
          "When it is your turn, lay one bird type at a row end.")),
    ]);
  }

  root.getFangNiaoHints = build;
})(typeof window !== "undefined" ? window : globalThis);
