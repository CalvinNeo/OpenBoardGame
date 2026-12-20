/* Survive Hint content. Loaded before survive.js.
 * Exposes window.getSurviveHints(view, language) -> { summary, items, notes }.
 * The hint reads only the public view plus your own explorer values, so it
 * never sees hidden tile backs, rival hands or rival explorer values.
 */
(() => {
  "use strict";

  const EVEN_DELTAS = [[0, -1], [0, 1], [-1, -1], [-1, 0], [1, -1], [1, 0]];
  const ODD_DELTAS = [[0, -1], [0, 1], [-1, 0], [-1, 1], [1, 0], [1, 1]];
  const LEVEL = { beach: 0, forest: 1, mountain: 2 };

  const TERRAIN_NAME = {
    beach: { zh: "海滩(🏖️)", en: "beach (🏖️)" },
    forest: { zh: "森林(🌲)", en: "forest (🌲)" },
    mountain: { zh: "山地(⛰️)", en: "mountain (⛰️)" }
  };
  const CREATURE_NAME = {
    serpent: { zh: "海怪(🐉)", en: "sea serpent (🐉)" },
    shark: { zh: "鲨鱼(🦈)", en: "shark (🦈)" },
    whale: { zh: "鲸鱼(🐋)", en: "whale (🐋)" }
  };
  const EFFECT_NAME = {
    dolphin: { zh: "海豚(🐬)", en: "Dolphin (🐬)" },
    wind: { zh: "顺风(🌬️)", en: "Favorable wind (🌬️)" },
    move_serpent: { zh: "移动海怪", en: "Move sea serpent" },
    move_shark: { zh: "移动鲨鱼", en: "Move shark" },
    move_whale: { zh: "移动鲸鱼", en: "Move whale" },
    shark_defense: { zh: "防鲨鱼(🛡️)", en: "Shark defense (🛡️)" },
    whale_defense: { zh: "防鲸鱼(🛡️)", en: "Whale defense (🛡️)" }
  };

  function push(map, key, value) {
    if (key == null) return;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(value);
  }

  function buildModel(view) {
    const board = view.board || {};
    const cells = board.cells || [];
    const byId = new Map();
    const index = new Map();
    cells.forEach((cell) => {
      byId.set(cell.id, cell);
      index.set(cell.row + ":" + cell.col, cell.id);
    });
    const neighbors = new Map();
    cells.forEach((cell) => {
      const deltas = cell.row % 2 === 0 ? EVEN_DELTAS : ODD_DELTAS;
      const list = [];
      deltas.forEach(([dr, dc]) => {
        const id = index.get((cell.row + dr) + ":" + (cell.col + dc));
        if (id != null) list.push(id);
      });
      neighbors.set(cell.id, list);
    });
    const terrain = (id) => byId.get(id)?.terrain || "sea";
    const isSea = (id) => terrain(id) === "sea";
    const isLand = (id) => terrain(id) === "beach" || terrain(id) === "forest" || terrain(id) === "mountain";
    const near = (id, test) => (neighbors.get(id) || []).some(test);

    // Steps from each sea space to the nearest safe-island landing space.
    const seaDist = new Map();
    const queue = [];
    (board.landing_cells || []).forEach((id) => {
      if (isSea(id) && !seaDist.has(id)) {
        seaDist.set(id, 0);
        queue.push(id);
      }
    });
    while (queue.length) {
      const cur = queue.shift();
      (neighbors.get(cur) || []).forEach((n) => {
        if (isSea(n) && !seaDist.has(n)) {
          seaDist.set(n, seaDist.get(cur) + 1);
          queue.push(n);
        }
      });
    }
    // Steps an explorer on land needs to walk into the sea (1 = tile touches the sea).
    const landDist = new Map();
    const landQueue = [];
    cells.forEach((cell) => {
      if (isLand(cell.id) && near(cell.id, isSea)) {
        landDist.set(cell.id, 1);
        landQueue.push(cell.id);
      }
    });
    while (landQueue.length) {
      const cur = landQueue.shift();
      (neighbors.get(cur) || []).forEach((n) => {
        if (isLand(n) && !landDist.has(n)) {
          landDist.set(n, landDist.get(cur) + 1);
          landQueue.push(n);
        }
      });
    }

    const monstersByCell = new Map();
    (board.monsters || []).forEach((monster) => push(monstersByCell, monster.cell, monster));
    const boatsByCell = new Map();
    const boatsById = new Map();
    (board.boats || []).forEach((boat) => {
      boatsByCell.set(boat.cell, boat);
      boatsById.set(boat.id, boat);
    });
    const explorersById = new Map();
    const swimmersByCell = new Map();
    const landByCell = new Map();
    (board.explorers || []).forEach((explorer) => {
      explorersById.set(explorer.id, explorer);
      if (explorer.location === "sea") push(swimmersByCell, explorer.cell, explorer);
      else if (explorer.location === "land") push(landByCell, explorer.cell, explorer);
    });
    const hasMonster = (id, type) => (monstersByCell.get(id) || []).some((monster) => monster.type === type);
    const hasEater = (id) => hasMonster(id, "serpent") || hasMonster(id, "shark");
    const hasSinker = (id) => hasMonster(id, "serpent") || hasMonster(id, "whale");
    const aboard = (boat) => (boat?.explorers || []).map((eid) => explorersById.get(eid)).filter(Boolean);
    return {
      byId, neighbors, terrain, isSea, isLand, near, seaDist, landDist,
      monstersByCell, boatsByCell, boatsById, explorersById, swimmersByCell, landByCell,
      hasMonster, hasEater, hasSinker, aboard
    };
  }

  window.getSurviveHints = (view, language) => {
    const en = language === "en";
    const say = (zh, enText) => (en ? enText : zh);
    const out = { summary: "", items: [], notes: [] };
    const add = (title, reasons) => {
      out.items.push({ priority: out.items.length + 1, title, reasons: reasons.filter(Boolean) });
    };
    const steps = (count) => (en ? count + " step" + (count === 1 ? "" : "s") : count + " 步");
    const people = (count) => (en ? count + " explorer" + (count === 1 ? "" : "s") : count + " 名探险家");
    const nameOf = (playerId) => (view?.players || []).find((row) => row.player_id === playerId)?.name || say("对手", "an opponent");
    const terrainName = (id, model) => {
      const key = model.terrain(id);
      return TERRAIN_NAME[key] ? (en ? TERRAIN_NAME[key].en : TERRAIN_NAME[key].zh) : say("岛", "island");
    };
    const creatureName = (type) => (CREATURE_NAME[type] ? (en ? CREATURE_NAME[type].en : CREATURE_NAME[type].zh) : type);
    const effectName = (effect) => (EFFECT_NAME[effect] ? (en ? EFFECT_NAME[effect].en : EFFECT_NAME[effect].zh) : effect);

    if (!view) {
      out.summary = say("还没开局，现在没有可做的事。", "The game has not started, so there is nothing to do yet.");
      add(say("在 Room Control 里按 Start 开局", "Press Start in Room Control to begin"),
        [say("开局后先轮流摆探险家，再摆船。", "The game opens with everyone placing explorers, then boats.")]);
      return out;
    }

    const actions = view.legal_actions || [];
    if (view.game_over || view.phase === "game_over") {
      out.summary = say("这一局结束了。", "This game is over.");
      const summary = view.summary;
      const mine = summary?.rows?.find((row) => row.player_id === view.you);
      const top = summary?.rows?.[0];
      if (mine && top) {
        out.summary = mine.is_winner
          ? say(`你赢了，救回 ${mine.saved_count} 名探险家，共 ${mine.total} 分。`, `You won with ${mine.total} points from ${mine.saved_count} saved explorers.`)
          : say(`${top.name} 以 ${top.total} 分获胜，你拿到 ${mine.total} 分。`, `${top.name} won with ${top.total} points. You scored ${mine.total}.`);
      }
      if (actions.includes("confirm_end")) {
        add(say("看完结算后按 Confirm", "Read the results, then press Confirm"),
          [say("所有真人都确认后才会出现 Play Again。", "Play Again appears once every human player has confirmed.")]);
      } else if (actions.includes("play_again")) {
        add(say("按 Play Again 再来一局", "Press Play Again for another game"),
          [say("玩家和设置保持不变。", "The players and settings stay the same.")]);
      } else {
        add(say("等其他人确认结算", "Wait for the others to confirm"),
          [say("确认人数够了就能再来一局。", "A new game can start once everyone has confirmed.")]);
      }
      return out;
    }

    const me = (view.players || []).find((row) => row.player_id === view.you) || null;
    const model = buildModel(view);
    const options = view.options || {};
    const pending = view.pending;
    const actor = pending?.type === "defense" ? pending.defender
      : pending?.type === "board_select" ? pending.player
      : view.current_turn;
    const myTurn = actor === view.you;
    const valueOf = (explorer) => (explorer.value != null ? explorer.value : 2);
    const own = (explorer) => explorer.owner === view.you;
    const myExplorers = (view.board.explorers || []).filter(own);
    const mySwimmers = myExplorers.filter((explorer) => explorer.location === "sea");
    const myLand = myExplorers.filter((explorer) => explorer.location === "land");

    out.notes.push(say("提示只看公开信息和你的分值，不会偷看对手的手牌或地块背面。",
      "Hints use only public information and your own explorer values. They never peek at rival hands or tile backs."));

    if (!me) {
      out.summary = say("你在旁观这局游戏。", "You are watching this game.");
      add(say("看地图上的船和落水者", "Watch the boats and swimmers on the map"),
        [say(`岛上还剩 ${view.tiles_left} 块地块，火山(🌋)随时可能翻出来。`, `${view.tiles_left} island tiles are still standing, and the volcano (🌋) can appear at any time.`)]);
      return out;
    }

    /* ---------------- setup: explorers ---------------- */
    if (view.phase === "setup_explorers") {
      if (!myTurn) {
        out.summary = say(`现在由 ${nameOf(actor)} 摆探险家。`, `${nameOf(actor)} is placing an explorer.`);
        add(say("想想你的船等会儿放哪里", "Plan where your boats will go"),
          [say("船要放在挨着地块的海格，最好离安全岛(🏝️)的登陆点近。", "Boats go on sea spaces next to tiles, ideally close to a safe-island (🏝️) landing space.")]);
        return out;
      }
      const cells = options.place_explorer || [];
      const ranked = cells.map((id) => ({
        id,
        level: LEVEL[model.terrain(id)] ?? 0,
        steps: model.landDist.get(id) ?? 9,
        lagoon: model.near(id, (n) => model.isSea(n) && model.byId.get(n)?.lagoon)
      })).sort((a, b) => ((b.level * 2 - b.steps - (b.lagoon ? 1.5 : 0)) - (a.level * 2 - a.steps - (a.lagoon ? 1.5 : 0))));
      const coastalLater = ranked.filter((cell) => cell.level >= 1 && cell.steps === 1);
      const byLagoon = ranked.filter((cell) => cell.lagoon);
      const nextValue = me.next_value;
      out.summary = say(
        nextValue != null ? `轮到你了，现在摆的是 ${nextValue} 分的探险家。` : "轮到你了，摆一名探险家。",
        nextValue != null ? `Your turn. You are placing your value-${nextValue} explorer.` : "Your turn. Place one explorer."
      );
      add(
        nextValue != null
          ? say(`把 ${nextValue} 分的探险家放在靠海的森林或山地地块`, `Put the value-${nextValue} explorer on a forest or mountain tile that touches the sea`)
          : say("把探险家放在靠海的森林或山地地块", "Put the explorer on a forest or mountain tile that touches the sea"),
        [
          say("海滩(🏖️)最先被移除，森林(🌲)和山地(⛰️)沉得晚得多。", "Beaches (🏖️) sink first. Forests (🌲) and mountains (⛰️) stay much longer."),
          say("靠海的地块一步就能上船(⛵)或下水，不用在岛上多绕路。", "A tile by the sea is one step from a boat (⛵) or the water, so the explorer wastes no steps walking."),
          coastalLater.length
            ? say(`现在有 ${coastalLater.length} 个这样的格子亮着，优先选它们。`, `${coastalLater.length} highlighted spaces fit that right now. Pick one of them.`)
            : say("亮着的格子里没有靠海的森林或山地，就选离海最近的那块。", "No highlighted forest or mountain touches the sea, so take the tile closest to it.")
        ]
      );
      if (byLagoon.length) {
        add(say("避开紧挨潟湖的地块", "Avoid tiles that touch a lagoon"),
          [say("潟湖里的海怪(🐉)等周围地块一沉就会游出来，旁边的人最先落水。",
            "The sea serpent (🐉) in a lagoon swims out as soon as the tiles around it sink, and whoever stands there falls in first.")]);
      }
      return out;
    }

    /* ---------------- setup: boats ---------------- */
    if (view.phase === "setup_boats") {
      if (!myTurn) {
        out.summary = say(`现在由 ${nameOf(actor)} 摆船。`, `${nameOf(actor)} is placing a boat.`);
        add(say("看看对手把船放在哪", "Note where the rivals put their boats"),
          [say("船的位置决定他们离安全岛(🏝️)有多远。", "A boat's position shows how far they are from a safe island (🏝️).")]);
        return out;
      }
      const cells = options.place_boat || [];
      const ranked = cells.map((id) => ({
        id,
        dist: model.seaDist.get(id) ?? 9,
        serpent: model.hasMonster(id, "serpent") || model.near(id, (n) => model.hasMonster(n, "serpent")),
        ownNear: (model.neighbors.get(id) || []).reduce(
          (sum, n) => sum + (model.landByCell.get(n) || []).filter(own).length, 0)
      })).sort((a, b) => ((b.ownNear * 2 - b.dist - (b.serpent ? 4 : 0)) - (a.ownNear * 2 - a.dist - (a.serpent ? 4 : 0))));
      const best = ranked[0];
      out.summary = say("轮到你了，摆一艘船。", "Your turn. Place a boat.");
      add(say("把船放在挨着你探险家、又离登陆点(⚓)近的海格", "Place the boat next to your explorers and close to a landing space (⚓)"),
        [
          best ? say(`最合适的亮起海格离登陆点还有 ${steps(best.dist)}。`, `The best highlighted space is ${steps(best.dist)} from a landing space.`) : "",
          best && best.ownNear
            ? say("它紧挨着你的探险家，下回合一步就能上船(⛵)。", "It sits beside your explorers, so boarding (⛵) takes one step next turn.")
            : say("挨着你的探险家比挨着别人的更省步数。", "A space beside your own explorers costs fewer steps than one beside someone else's."),
          say("离登陆点越近，探险家越早到安全岛(🏝️)得分。", "The closer the boat is to a landing space, the sooner your explorers score on a safe island (🏝️).")
        ]
      );
      add(say("两艘船分开放，避开海怪(🐉)", "Keep your two boats apart and away from sea serpents (🐉)"),
        [
          say("一艘船被撞沉，另一艘还能接人。", "If one boat is sunk, the other can still pick people up."),
          say("海怪一进有人的船，船和船上的人全没。", "A sea serpent that enters a loaded boat destroys the boat and everyone aboard.")
        ]
      );
      return out;
    }

    /* ---------------- pending: defense ---------------- */
    if (pending?.type === "defense") {
      if (!myTurn) {
        out.summary = say(`等 ${nameOf(actor)} 决定要不要打出防御板块(🛡️)。`, `Waiting for ${nameOf(actor)} to decide on a defense tile (🛡️).`);
        add(say("这一步不用你操作", "Nothing for you to do right now"),
          [say("对方决定后回合会继续。", "The turn continues once they decide.")]);
        return out;
      }
      const defense = options.defense || {};
      const cell = defense.cell;
      const kind = defense.kind;
      let ownCount = 0;
      if (kind === "shark") {
        ownCount = (model.swimmersByCell.get(cell) || []).filter(own).length;
      } else {
        ownCount = model.aboard(model.boatsByCell.get(cell)).filter(own).length;
      }
      out.summary = say(`${nameOf(defense.mover)} 把${creatureName(kind)}移到了你的人旁边。`,
        `${nameOf(defense.mover)} moved a ${creatureName(kind)} onto your space.`);
      add(say(`打出防御板块(🛡️)，移除这只${creatureName(kind)}`, `Play your defense tile (🛡️) and remove this ${creatureName(kind)}`),
        [
          say(`这一格有你的 ${people(ownCount)}，被袭击就全没了。`, `You have ${people(ownCount)} there, and the attack would take them all.`),
          say("防御板块留着不会加分，救一次人最划算。", "A defense tile never scores points, so saving explorers is its best use.")
        ]
      );
      return out;
    }

    /* ---------------- pending: board_select ---------------- */
    if (pending?.type === "board_select") {
      if (!myTurn) {
        out.summary = say(`等 ${nameOf(actor)} 选谁上船。`, `Waiting for ${nameOf(actor)} to choose who boards the boat.`);
        add(say("这一步不用你操作", "Nothing for you to do right now"), [say("选完后回合会继续。", "The turn continues after the choice.")]);
        return out;
      }
      const candidates = (options.board_select?.candidates || []).map((eid) => model.explorersById.get(eid)).filter(Boolean);
      const mine = candidates.filter(own).sort((a, b) => valueOf(b) - valueOf(a));
      out.summary = say("新船出现了，选落水者上船。", "A new boat appeared. Choose who boards it.");
      add(say(`先让自己的落水者上船（最多 3 人），你有 ${mine.length} 名可选`,
        `Board your own swimmers first (up to 3). You have ${mine.length} to choose from`),
        [
          say("船上自己人最多，船就归你控制。", "Whoever has the most explorers aboard controls the boat."),
          mine.length > 3 ? say("位置只有 3 个，分值高的先上。", "There are only 3 seats, so board your highest values first.") : "",
          mine.length === 0
            ? say("这里没有你的落水者。可以让对手上船，也可以留空。", "None of these swimmers is yours. You may take rivals aboard or leave the boat empty.")
            : say("落水者每回合只能游 1 格，上船后一步能走 1 格还安全。", "A swimmer moves only 1 space per turn. A boat moves 1 space per step and keeps them safe.")
        ]
      );
      return out;
    }

    /* ---------------- playing, not your turn ---------------- */
    if (!myTurn) {
      out.summary = say(`现在轮到 ${nameOf(actor)}。先看这几件事：`, `It is ${nameOf(actor)}'s turn. A few things to watch:`);
      const risky = myLand.filter((explorer) => model.terrain(explorer.cell) === "beach" && model.near(explorer.cell, model.isSea));
      if (risky.length) {
        add(say(`你有 ${people(risky.length)} 站在随时会被移除的海滩(🏖️)上`, `${people(risky.length)} of yours stand on beach tiles (🏖️) that can sink any moment`),
          [say("对手可以移除那块地让你的人落水。轮到你时先把他们挪走。", "A rival can remove that tile and drop them into the sea. Move them as soon as your turn comes.")]);
      }
      const defenses = (view.your_hand || []).filter((tile) => tile.effect === "shark_defense" || tile.effect === "whale_defense");
      if (defenses.length) {
        add(say(`手里有 ${defenses.length} 张防御板块(🛡️)，先留着`, `You hold ${defenses.length} defense tile${defenses.length === 1 ? "" : "s"} (🛡️). Keep them`),
          [say("对手把鲨鱼(🦈)或鲸鱼(🐋)移到你的人旁边时，系统会问你要不要打。",
            "When a rival moves a shark (🦈) or whale (🐋) onto your space, the game asks whether to play one.")]);
      }
      if (view.tiles_left <= 12) {
        add(say(`岛上只剩 ${view.tiles_left} 块地，火山(🌋)随时会翻出来`, `Only ${view.tiles_left} island tiles remain, so the volcano (🌋) can appear at any time`),
          [say("先把分值高的探险家送上岸，别等岛沉了才动。", "Get your high-value explorers ashore now instead of waiting for the island to sink.")]);
      }
      if (!out.items.length) {
        add(say("盯着对手的船和落水者", "Watch the rival boats and swimmers"),
          [say("轮到你时可以移除他们脚下的地块，或者用怪物板块对付他们。",
            "On your turn you can remove the tile under them or use a creature tile against them.")]);
      }
      return out;
    }

    /* ---------------- playing: start tile ---------------- */
    if (view.turn_step === "start_tile") {
      const playable = options.tiles || {};
      const tiles = (view.your_hand || []).filter((tile) => playable[tile.id]);
      const suggestions = [];
      tiles.forEach((tile) => {
        const spec = playable[tile.id] || {};
        if (spec.monsters) {
          const type = tile.effect.replace("move_", "");
          let best = null;
          Object.values(spec.monsters).forEach((cells) => {
            (cells || []).forEach((cell) => {
              const swimmers = (model.swimmersByCell.get(cell) || []).filter((explorer) => !own(explorer)).length;
              const riders = model.aboard(model.boatsByCell.get(cell)).filter((explorer) => !own(explorer)).length;
              const score = (type === "whale" ? 0 : swimmers * 3) + (type === "shark" ? 0 : riders * 3);
              if (!best || score > best.score) best = { score, swimmers, riders };
            });
          });
          if (best && best.score > 0) suggestions.push({ tile, type, best });
        } else if (spec.explorers) {
          const count = Object.keys(spec.explorers).length;
          if (count) suggestions.push({ tile, count });
        } else if (spec.boats) {
          const count = Object.keys(spec.boats).length;
          if (count) suggestions.push({ tile, count });
        }
      });
      out.summary = tiles.length
        ? say("回合开始，可以先打出一张板块。", "Start of your turn. You may play one tile first.")
        : say("这一回合没有能打的板块，直接进入移动。", "No tile can be played this turn, so you are moving already.");
      suggestions.slice(0, 2).forEach((suggestion) => {
        const tile = suggestion.tile;
        if (suggestion.best) {
          const { type, best } = suggestion;
          const victim = type === "shark" ? best.swimmers : type === "whale" ? best.riders : best.swimmers + best.riders;
          add(say(`打出「${effectName(tile.effect)}」：场上有 ${people(victim)} 可以被${creatureName(type)}吃掉或撞沉`,
            `Play ${effectName(tile.effect)}: ${people(victim)} of your rivals can be hit by a ${creatureName(type)}`),
          [
            type === "shark"
              ? say("把鲨鱼(🦈)移到对手落水者那一格，一次吃掉全部。", "Move the shark (🦈) onto the space with rival swimmers and it eats them all.")
              : type === "whale"
                ? say("把鲸鱼(🐋)移到对手有人的船上，船沉人落水。", "Move the whale (🐋) onto a rival's loaded boat and it capsizes.")
                : say("把海怪(🐉)移到对手的船或落水者那一格，全部清掉。", "Move the sea serpent (🐉) onto a rival boat or swimmers and it clears the space."),
            say("这类板块只在你的回合有效，别留到过期。", "This tile only works on your own turn, so use it while it helps.")
          ]);
        } else if (tile.effect === "dolphin") {
          add(say(`打出「${effectName(tile.effect)}」：${people(suggestion.count)} 能游 1 到 3 格`, `Play ${effectName(tile.effect)}: ${people(suggestion.count)} can swim 1 to 3 spaces`),
            [say("让落水者直接游到安全岛(🏝️)旁边，或者游到有船的海格。", "Send a swimmer next to a safe island (🏝️) or into a space with a boat.")]);
        } else if (tile.effect === "wind") {
          add(say(`打出「${effectName(tile.effect)}」：你能开动的船有 ${suggestion.count} 艘`, `Play ${effectName(tile.effect)}: you can move ${suggestion.count} boat${suggestion.count === 1 ? "" : "s"}`),
            [say("把载人的船直接吹到登陆点(⚓)，省下好几步。", "Blow a loaded boat straight to a landing space (⚓) and save several steps.")]);
        }
      });
      if (suggestions.length) {
        add(say("如果不想打，就按 Skip tile", "If you would rather not play one, press Skip tile"),
          [say("不打也不会吃亏，板块会留在手里。", "Skipping costs nothing. The tile stays in your hand.")]);
      } else if (tiles.length) {
        add(say("手里的板块现在打不出好效果，按 Skip tile", "None of your tiles does anything useful right now. Press Skip tile"),
          [say("板块会留在手里，等有目标时再打。", "They stay in your hand until there is a target worth hitting.")]);
      }
      return out;
    }

    /* ---------------- playing: movement ---------------- */
    if (view.turn_step === "move") {
      const moves = options.moves || {};
      const boatMoves = options.boat_moves || {};
      const saves = [];
      const boards = [];
      const swims = [];
      const walks = [];
      const sails = [];
      Object.entries(moves).forEach(([eid, targets]) => {
        const explorer = model.explorersById.get(eid);
        if (!explorer || !own(explorer)) return;
        (targets || []).forEach((target) => {
          if (target.kind === "save") saves.push({ explorer, target });
          else if (target.kind === "board" || target.kind === "transfer") boards.push({ explorer, target });
          else if (target.kind === "swim") {
            swims.push({ explorer, target, lethal: model.hasEater(target.to), boat: model.boatsByCell.get(target.to) });
          } else if (target.kind === "walk") {
            walks.push({
              explorer,
              target,
              from: model.landDist.get(explorer.cell) ?? 9,
              to: model.landDist.get(target.to) ?? 9
            });
          }
        });
      });
      Object.entries(boatMoves).forEach(([bid, targets]) => {
        const boat = model.boatsById.get(bid);
        if (!boat) return;
        const loaded = boat.explorers.length > 0;
        const mine = model.aboard(boat).filter(own).length;
        const here = model.seaDist.get(boat.cell) ?? 9;
        (targets || []).forEach((target) => {
          const there = model.seaDist.get(target.to) ?? 9;
          if (loaded && model.hasSinker(target.to)) return;
          sails.push({ boat, loaded, mine, here, there, target });
        });
      });
      const threatened = mySwimmers.filter((explorer) => model.near(explorer.cell, model.hasEater));
      const threatenedBoats = (view.board.boats || []).filter((boat) =>
        boat.explorers.length && model.near(boat.cell, model.hasSinker) && (boat.controllers || []).includes(view.you));
      const hasAnyMove = saves.length || boards.length || swims.length || walks.length || sails.length;
      out.summary = hasAnyMove
        ? say(`你有 ${view.moves_left} 步可以花。按这个顺序走：`, `You have ${view.moves_left} step${view.moves_left === 1 ? "" : "s"} to spend. This is the order to use:`)
        : say("现在没有可走的单位。", "You have no unit that can move right now.");

      if (saves.length) {
        const total = saves.reduce((sum, entry) => sum + valueOf(entry.explorer), 0);
        add(say(`先上岸：${people(saves.length)} 一步就能到安全岛(🏝️)`, `Go ashore first: ${people(saves.length)} can reach a safe island (🏝️) in one step`),
          [
            say(`这一下至少拿到 ${total} 分。`, `That banks at least ${total} points.`),
            say("上岸后不再怕鲨鱼、海怪、漩涡和火山。", "Once ashore they are safe from sharks, serpents, whirlpools and the volcano.")
          ]);
      }
      if (threatened.length || threatenedBoats.length) {
        add(say("把人和船从怪物旁边挪开", "Move your swimmers and boats away from creatures"),
          [
            threatened.length ? say(`有 ${people(threatened.length)} 就在鲨鱼(🦈)或海怪(🐉)旁边，下一次掷骰就可能被吃。`,
              `${people(threatened.length)} sit next to a shark (🦈) or sea serpent (🐉) and could be eaten on the next roll.`) : "",
            threatenedBoats.length ? say(`有 ${threatenedBoats.length} 艘载人的船在海怪(🐉)或鲸鱼(🐋)旁边。`,
              `${threatenedBoats.length} loaded boat${threatenedBoats.length === 1 ? " is" : "s are"} next to a sea serpent (🐉) or whale (🐋).`) : "",
            say("先躲危险，再考虑别的移动。", "Deal with danger before anything else.")
          ]);
      }
      if (boards.length) {
        const top = boards.slice().sort((a, b) => valueOf(b.explorer) - valueOf(a.explorer))[0];
        add(say(`让分值高的探险家上船(⛵)：现在有 ${people(boards.length)} 能上`, `Board your high-value explorers (⛵): ${people(boards.length)} can board now`),
          [
            say(`分值最高的那名是 ${top.explorer.value != null ? top.explorer.value + " 分" : "你的人"}，先让他上。`,
              top.explorer.value != null ? `Your highest one is worth ${top.explorer.value}. Board that explorer first.` : "Board your best explorer first."),
            say("落水者每回合只能游 1 格，船上的探险家不受鲨鱼(🦈)威胁。", "A swimmer moves only 1 space per turn, and explorers on a boat are safe from sharks (🦈).")
          ]);
      }
      const improving = sails.filter((entry) => entry.there < entry.here);
      if (improving.length) {
        const best = improving.slice().sort((a, b) => (a.there - b.there) || (b.mine - a.mine))[0];
        add(say("把船开向登陆点(⚓)", "Sail your boat toward a landing space (⚓)"),
          [
            best.mine
              ? say(`最值得开的那艘船上有你的 ${people(best.mine)}，离登陆点还有 ${steps(best.here)}。`,
                `Your best boat carries ${people(best.mine)} and is ${steps(best.here)} from a landing space.`)
              : say(`这艘空船离登陆点还有 ${steps(best.here)}，先开到岸边再接人。`,
                `This empty boat is ${steps(best.here)} from a landing space. Park it by the shore and pick explorers up.`),
            say("载人的船别驶进有海怪(🐉)或鲸鱼(🐋)的海格。", "Never sail a loaded boat into a space with a sea serpent (🐉) or whale (🐋).")
          ]);
      }
      if (!out.items.length && walks.length) {
        add(say("把岛上的探险家往海边带", "Walk your explorers toward the sea"),
          [say("地块随时会被移除，越靠近海越早上船。", "Tiles can sink at any time. The closer they are to the sea, the sooner they board.")]);
      }
      if (!hasAnyMove || !out.items.length) {
        add(say("没有更划算的走法就按 End movement", "If nothing is worth the steps, press End movement"),
          [say("省下的步数不会带到下回合。", "Unused steps do not carry over to your next turn.")]);
      }
      out.items = out.items.slice(0, 4).map((item, position) => ({ ...item, priority: position + 1 }));
      return out;
    }

    /* ---------------- playing: remove a tile ---------------- */
    if (view.turn_step === "remove_tile") {
      const removable = options.removable || [];
      const scored = removable.map((id) => {
        const land = model.landByCell.get(id) || [];
        const ownCount = land.filter(own).length;
        return { id, own: ownCount, rival: land.length - ownCount, terrain: model.terrain(id), score: (land.length - ownCount) * 3 - ownCount * 6 };
      }).sort((a, b) => b.score - a.score);
      const best = scored[0];
      out.summary = say("该移除一块地了。", "Time to remove one island tile.");
      if (best && best.rival > 0 && best.own === 0) {
        add(say(`移除站有 ${people(best.rival)} 的那块${terrainName(best.id, model)}`, `Remove the ${terrainName(best.id, model)} tile holding ${people(best.rival)}`),
          [
            say("他们会立刻落水，而且落水者游不快。", "They fall into the sea at once, and swimmers move slowly."),
            say("这一块上没有你自己的人。", "None of your own explorers is on that tile.")
          ]);
      } else if (best && best.own > 0) {
        add(say("亮起的地块上有你自己的人，先挑自己人最少的", "Your own explorers stand on the highlighted tiles. Pick the one with the fewest of yours"),
          [
            say(`选的那块上有 ${people(best.own)} 是你的，移除后他们会落水。`, `${people(best.own)} of yours would end up in the water.`),
            say("以后先把他们挪到别的地块或船上，再移除脚下这块。", "Next time, move them to another tile or onto a boat before removing the ground under them.")
          ]);
      } else {
        add(say("选一块没有探险家的地块移除", "Remove a tile that holds no explorer"),
          [say("这样不会有人落水，也不会误伤自己。", "Nobody falls in, and you do not hurt your own explorers.")]);
      }
      add(say("只能移除挨着海的地块，顺序是海滩、森林、山地", "Only tiles next to the sea can go, in the order beach, forest, mountain"),
        [say("背面可能是鲨鱼、鲸鱼、漩涡或火山(🌋)，也可能是进你手牌的红板块。",
          "The hidden back may be a shark, whale, whirlpool or the volcano (🌋), or a red tile for your hand.")]);
      return out;
    }

    /* ---------------- playing: creature move ---------------- */
    if (view.turn_step === "monster") {
      const moves = options.monster_moves || {};
      let best = null;
      Object.entries(moves).forEach(([mid, targets]) => {
        const monster = (view.board.monsters || []).find((entry) => entry.id === mid);
        if (!monster) return;
        (targets || []).forEach((to) => {
          const swimmers = model.swimmersByCell.get(to) || [];
          const riders = model.aboard(model.boatsByCell.get(to));
          const rivalSwimmers = swimmers.filter((explorer) => !own(explorer)).length;
          const ownSwimmers = swimmers.length - rivalSwimmers;
          const rivalRiders = riders.filter((explorer) => !own(explorer)).length;
          const ownRiders = riders.length - rivalRiders;
          let score = 0;
          if (monster.type === "shark") score = rivalSwimmers * 3 - ownSwimmers * 6;
          else if (monster.type === "serpent") score = rivalSwimmers * 3 - ownSwimmers * 6 + rivalRiders * 3 - ownRiders * 6 + (riders.length ? 2 : 0);
          else score = rivalRiders * 3 - ownRiders * 6 + (riders.length ? 2 : 0);
          if (!best || score > best.score) best = { monster, to, score, rivalSwimmers, rivalRiders, ownSwimmers, ownRiders };
        });
      });
      const rolled = view.die_result;
      out.summary = say(`掷出了${creatureName(rolled)}，移动一只。`, `You rolled ${creatureName(rolled)}. Move one of them.`);
      if (best && best.score > 0) {
        const type = best.monster.type;
        const victim = type === "shark" ? best.rivalSwimmers : type === "whale" ? best.rivalRiders : best.rivalSwimmers + best.rivalRiders;
        add(say(`把${creatureName(type)}移到对手所在的海格：能打到 ${people(victim)}`, `Move the ${creatureName(type)} onto a rival space: it can hit ${people(victim)}`),
          [
            type === "shark"
              ? say("鲨鱼(🦈)一进有落水者的海格就停下并吃掉他们。", "A shark (🦈) stops as soon as it enters a space with swimmers and eats them.")
              : type === "whale"
                ? say("鲸鱼(🐋)一进有载人的船就停下并撞沉它。", "A whale (🐋) stops as soon as it enters a space with a loaded boat and capsizes it.")
                : say("海怪(🐉)会毁掉有人的船，并吃掉同一格的落水者。", "A sea serpent (🐉) destroys a loaded boat and eats the swimmers in that space."),
            say("那一格里没有你的人，放心打。", "None of your explorers is in that space, so the attack is safe.")
          ]);
      } else {
        add(say("够不到对手：把怪物挪到离对手最近的海格", "No rival is in reach. Move the creature closer to them"),
          [
            say("怪物下回合还可能被掷出来，离得近就有机会。", "The die may call this creature again next turn, and then it will be in range."),
            say("别把它停在你的落水者或船旁边。", "Do not park it next to your own swimmers or boats.")
          ]);
      }
      add(say("别误伤自己人", "Do not hit your own units"),
        [say("怪物不认人，打到自己人就白丢分了。", "Creatures attack whoever is there, including your own explorers.")]);
      return out;
    }

    out.summary = say("等下一步。", "Waiting for the next step.");
    add(say("按界面上的提示操作", "Follow the prompt on screen"), [say("地图上亮起的格子就是能去的地方。", "Highlighted spaces on the map are where you can go.")]);
    return out;
  };
})();
