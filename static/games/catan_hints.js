(function () {
  "use strict";

  const RES = ["brick", "lumber", "wool", "grain", "ore"];
  const PIPS = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };
  const COSTS = {
    road: { brick: 1, lumber: 1 },
    settlement: { brick: 1, lumber: 1, wool: 1, grain: 1 },
    city: { grain: 2, ore: 3 },
    dev_card: { wool: 1, grain: 1, ore: 1 },
  };
  const RES_NAME = {
    zh: { brick: "砖块", lumber: "木材", wool: "羊毛", grain: "小麦", ore: "矿石" },
    en: { brick: "brick", lumber: "lumber", wool: "wool", grain: "grain", ore: "ore" },
  };

  function hexMap(view) {
    const map = {};
    (view.board?.hexes || []).forEach((hex) => { map[hex.id] = hex; });
    return map;
  }

  function pipSum(view, vertex, hexes) {
    const map = hexes || hexMap(view);
    return (vertex.hexes || []).reduce((sum, id) => sum + (map[id]?.number ? PIPS[map[id].number] || 0 : 0), 0);
  }

  function vertexScore(view, vertex, hexes) {
    const map = hexes || hexMap(view);
    let score = pipSum(view, vertex, map);
    const produced = new Set((vertex.hexes || []).map((id) => map[id]?.resource).filter(Boolean));
    score += 0.6 * produced.size;
    const port = vertex.port ? view.board.ports.find((item) => item.id === vertex.port) : null;
    if (port) score += port.kind === "3:1" ? 1.2 : produced.has(port.resource) ? 2 : 0.8;
    return score;
  }

  function bundleText(bundle, lang) {
    const names = RES_NAME[lang] || RES_NAME.zh;
    const parts = RES.filter((res) => bundle[res]).map((res) => bundle[res] + " " + names[res]);
    return parts.join(lang === "en" ? " + " : " + ") || "0";
  }

  function missing(hand, cost) {
    const gap = {};
    RES.forEach((res) => {
      const need = (cost[res] || 0) - (hand[res] || 0);
      if (need > 0) gap[res] = need;
    });
    return gap;
  }

  function handTotal(hand) {
    return RES.reduce((sum, res) => sum + (hand[res] || 0), 0);
  }

  function bestVertex(view, ids, hexes) {
    const byId = {};
    view.board.vertices.forEach((vertex) => { byId[vertex.id] = vertex; });
    let best = null;
    (ids || []).forEach((id) => {
      const vertex = byId[id];
      if (!vertex) return;
      const score = vertexScore(view, vertex, hexes);
      if (!best || score > best.score) best = { vertex, score, pips: pipSum(view, vertex, hexes) };
    });
    return best;
  }

  function robberHex(view, hexes) {
    const byId = {};
    view.board.vertices.forEach((vertex) => { byId[vertex.id] = vertex; });
    const leaderVp = Math.max(...view.players.map((player) => player.public_vp));
    let best = null;
    (view.targets?.robber_hexes || []).forEach((id) => {
      const hex = hexes[id];
      if (!hex) return;
      const weight = hex.number ? PIPS[hex.number] || 0 : 0.2;
      let score = 0;
      const hit = [];
      hex.vertices.forEach((vertexId) => {
        const building = byId[vertexId]?.building;
        if (!building) return;
        const size = building.kind === "city" ? 2 : 1;
        const owner = view.players.find((player) => player.player_id === building.owner);
        if (building.owner === view.you) score -= weight * size * 1.6;
        else {
          score += weight * size + (owner && owner.public_vp === leaderVp ? 1.5 * size : 0);
          hit.push(owner ? owner.name : "");
        }
      });
      if (!best || score > best.score) best = { hex, score, hit };
    });
    return best;
  }

  function build(view, ctx, lang) {
    const L = lang === "en" ? "en" : "zh";
    const t = (zh, en) => (L === "en" ? en : zh);
    const names = RES_NAME[L];
    if (!view) {
      return { summary: t("等待游戏开始。", "Waiting for the game to start."), items: [], caveat: "" };
    }
    const hexes = hexMap(view);
    const me = view.players.find((player) => player.player_id === view.you);
    const active = view.players.find((player) => player.player_id === view.active_player_id);
    const nameOf = (id) => view.players.find((player) => player.player_id === id)?.name || "Player";
    const legal = view.legal_actions || [];
    const myTurn = view.active_player_id === view.you;
    const hand = view.your_hand || {};
    const total = handTotal(hand);
    const items = [];
    let summary = "";
    let caveat = "";

    const sevenWarning = total > (view.hand_limit || 7)
      ? t("你手里有 " + total + " 张牌，掷出 7 时要弃掉 " + Math.floor(total / 2) + " 张。",
          "You hold " + total + " cards, so a rolled 7 costs you " + Math.floor(total / 2) + " of them.")
      : "";

    if (view.game_over || view.phase === "final_review") {
      const winner = view.winner_ids?.[0];
      summary = t(nameOf(winner) + " 以 " + (view.final_scores?.[winner]?.total ?? "") + " 分获胜。",
        nameOf(winner) + " wins with " + (view.final_scores?.[winner]?.total ?? "") + " points.");
      if (legal.includes("confirm_end")) {
        items.push({
          title: t("确认终局结算", "Confirm the final result"),
          reason: t("核对每个人的得分来源后再确认，所有人确认后才会开放 Play Again。",
            "Check where every point came from first. Play Again opens once everyone has confirmed."),
        });
      } else if (legal.includes("play_again")) {
        items.push({
          title: "Play Again",
          reason: t("所有人已确认，可以用原班人马重新开一局。", "Everyone has confirmed, so you can start a fresh game with the same players."),
        });
      }
      return { summary, items, caveat: "" };
    }

    if (view.phase === "round_review") {
      const done = view.review_ready.length;
      summary = t("第 " + view.round_no + " 轮结束，已确认 " + done + " / " + view.players.length + "。",
        "Round " + view.round_no + " is complete. Confirmed " + done + " / " + view.players.length + ".");
      if (legal.includes("confirm_review")) {
        items.push({
          title: "Next Round",
          reason: t("看一眼本轮的产出、建造和强盗移动，再进入下一轮。",
            "Read what was produced, built and robbed this round, then start the next one."),
        });
      } else {
        items.push({
          title: t("等待其他人确认", "Waiting for the others"),
          reason: t("轮到你之前先看看对手的分数和道路长度。",
            "Use the pause to check rivals' points and road lengths before your next turn."),
        });
      }
      return { summary, items, caveat: sevenWarning };
    }

    if (!myTurn) {
      summary = t("现在是 " + (active?.name || "") + " 的回合。", "It is " + (active?.name || "") + "'s turn.");
      const offer = view.trade?.offer;
      if (offer && legal.includes("respond_trade")) {
        const gap = missing(hand, COSTS.settlement);
        const useful = Object.keys(offer.give).some((res) => gap[res]);
        items.push({
          title: t("回应交易提议", "Answer the trade offer"),
          reason: useful
            ? t("对方给的 " + bundleText(offer.give, L) + " 正好是你缺的，接受能让下一步更快。",
                "Their " + bundleText(offer.give, L) + " is what you are missing, so accepting speeds up your next build.")
            : t("对方要 " + bundleText(offer.want, L) + "，换回 " + bundleText(offer.give, L) + "，对你帮助不大，可以拒绝。",
                "They ask for " + bundleText(offer.want, L) + " for " + bundleText(offer.give, L) + ", which does little for you, so decline."),
        });
      } else {
        items.push({
          title: t("观察局面", "Watch the board"),
          reason: t("留意谁的分数领先、强盗挡了谁的地，以及下家缺什么资源。",
            "Notice who leads on points, whose hexes the robber blocks and what the next player lacks."),
        });
      }
      return { summary, items, caveat: sevenWarning };
    }

    if (view.phase === "setup_settlement" || view.phase === "setup_road") {
      const step = view.setup ? view.setup.index + 1 : 1;
      summary = t("开局摆子，第 " + step + " / " + (view.setup?.total || 8) + " 步。",
        "Setup placement, step " + step + " of " + (view.setup?.total || 8) + ".");
      if (view.phase === "setup_settlement") {
        const best = bestVertex(view, view.targets?.setup_settlement, hexes);
        if (best) {
          const resources = [...new Set((best.vertex.hexes || []).map((id) => hexes[id]?.resource).filter(Boolean))];
          items.push({
            title: t("在产出最高的交点放村庄", "Place the settlement on the richest corner"),
            reason: t("这个交点共有 " + best.pips + " 点骰子概率，覆盖 " + resources.map((res) => names[res]).join("、") + "，资源种类越全越不容易卡手。",
              "That corner totals " + best.pips + " pips across " + resources.map((res) => names[res]).join(", ") + ", and more kinds of resource means fewer dead hands."),
          });
          items.push({
            title: t("同时看第二座村庄", "Plan the second settlement too"),
            reason: t("第二座村庄会直接带来周围三种资源，尽量补上第一座缺的种类。",
              "Your second settlement pays its three surrounding resources at once, so use it to cover what the first one lacks."),
          });
        }
      } else {
        items.push({
          title: t("把路修向下一个好交点", "Point the road at your next corner"),
          reason: t("道路决定你下一座村庄能去哪里，优先朝数字多、还没人占的交点延伸。",
            "Roads decide where your next settlement can go, so aim at open corners with high numbers."),
        });
      }
      caveat = t("6 和 8 出现得最频繁，2 和 12 最少。", "6 and 8 come up most often, 2 and 12 least often.");
      return { summary, items, caveat };
    }

    if (view.phase === "roll") {
      summary = t("轮到你，先掷骰子。", "Your turn. Start by rolling the dice.");
      const robber = hexes[view.board.robber];
      const blocked = (robber?.vertices || []).some((id) => view.board.vertices.find((v) => v.id === id)?.building?.owner === view.you);
      const knight = (view.your_dev_cards || []).some((card) => card.kind === "knight" && card.playable);
      if (knight && blocked) {
        items.push({
          title: t("先打骑士卡", "Play a Knight first"),
          reason: t("强盗正压在你的一块地上，先把它赶走再掷骰子，产出不会被挡掉。",
            "The robber sits on one of your hexes. Move it before rolling so that hex can produce."),
        });
      }
      items.push({
        title: t("掷骰子", "Roll the dice"),
        reason: t("掷出 7 之前没人能阻止你，所以手里牌多时先把多余资源换成建筑。",
          "Nothing changes hands until you roll, so spend surplus cards on buildings while you can."),
      });
      return { summary, items, caveat: sevenWarning };
    }

    if (view.phase === "discard") {
      const need = view.pending_discards?.[view.you] || 0;
      summary = t("掷出了 7，你要弃掉 " + need + " 张牌。", "A 7 was rolled. Discard " + need + " cards.");
      items.push({
        title: t("保留下一步要用的资源", "Keep what your next build needs"),
        reason: t("先看离城市或村庄还差什么，把用不上的牌弃掉。",
          "Check what your next city or settlement still needs and throw away the rest."),
      });
      return { summary, items, caveat: "" };
    }

    if (view.phase === "robber_move") {
      summary = t("移动强盗。", "Move the robber.");
      const best = robberHex(view, hexes);
      if (best) {
        items.push({
          title: t("压住领先者的好地块", "Block the leader's best hex"),
          reason: t("这块地" + (best.hit.length ? "会挡住 " + best.hit.join("、") + " 的产出" : "周围没有你的建筑") + "，而且骰子点数高，挡一次就少拿很多牌。",
            "That hex " + (best.hit.length ? "stops " + best.hit.join(", ") + " from producing" : "touches none of your buildings") + " and rolls often, so it costs them the most."),
        });
      }
      items.push({
        title: t("别压自己的地", "Keep it off your own hexes"),
        reason: t("强盗停在哪，哪一轮就不产出，压到自己就白费了这一手。",
          "A blocked hex produces nothing while the robber sits there, so blocking yourself wastes the move."),
      });
      return { summary, items, caveat: "" };
    }

    if (view.phase === "robber_steal") {
      summary = t("选一个人偷 1 张资源。", "Choose who to rob for 1 resource.");
      const targets = (view.targets?.steal_targets || []).slice().sort((a, b) => (view.players.find((p) => p.player_id === b)?.public_vp || 0) - (view.players.find((p) => p.player_id === a)?.public_vp || 0));
      if (targets.length) {
        items.push({
          title: t("偷分数最高的人", "Rob the player with the most points"),
          reason: t(nameOf(targets[0]) + " 目前分数最高，偷他既能补自己的手牌，也能拖慢他的节奏。",
            nameOf(targets[0]) + " leads on points, so stealing slows them down and fills your hand at the same time."),
        });
      }
      return { summary, items, caveat: "" };
    }

    if (view.phase === "road_building") {
      summary = t("道路建设：免费修 " + (view.pending_dev?.left || 1) + " 段路。", "Road Building: place " + (view.pending_dev?.left || 1) + " free roads.");
      items.push({
        title: t("朝新交点延伸", "Extend toward a new corner"),
        reason: t("免费的路优先用来打开下一座村庄的位置，其次才是冲最长道路。",
          "Spend free roads on reaching a new settlement spot first, and on Longest Road second."),
      });
      return { summary, items, caveat: "" };
    }

    if (view.phase === "year_of_plenty" || view.phase === "monopoly") {
      const gap = missing(hand, me && me.cities_left > 0 && me.settlements > 0 ? COSTS.city : COSTS.settlement);
      summary = view.phase === "year_of_plenty"
        ? t("丰收之年：从银行拿 2 张资源。", "Year of Plenty: take 2 resources from the bank.")
        : t("垄断：指定一种资源，其他人都要交出来。", "Monopoly: name a resource and everyone hands theirs over.");
      items.push({
        title: t("补齐最缺的那一种", "Fill your biggest gap"),
        reason: Object.keys(gap).length
          ? t("你现在还缺 " + bundleText(gap, L) + "，拿它就能立刻凑出一座建筑。",
              "You still need " + bundleText(gap, L) + ", and that finishes a building right away.")
          : t("手里资源均衡时，拿你最常产出的那种。", "With a balanced hand, take the resource your hexes make most."),
      });
      return { summary, items, caveat: "" };
    }

    summary = t("你的回合：建造、交易，然后结束回合。", "Your turn: build, trade, then end the turn.");
    const afford = view.afford || {};
    const targets = view.targets || {};
    if (afford.city && targets.city?.length) {
      const best = bestVertex(view, targets.city, hexes);
      items.push({
        title: t("升级城市", "Upgrade a city"),
        reason: t("城市每个相邻地块产出 2 张而且值 2 分，优先升骰子点数最高的那座村庄" + (best ? "（" + best.pips + " 点）" : "") + "。",
          "A city produces 2 from each adjacent hex and is worth 2 points. Upgrade the settlement with the most pips" + (best ? " (" + best.pips + ")" : "") + "."),
      });
    }
    if (afford.settlement && targets.settlement?.length) {
      const best = bestVertex(view, targets.settlement, hexes);
      items.push({
        title: t("建村庄", "Build a settlement"),
        reason: t("新村庄立刻多一条产出来源并且值 1 分" + (best ? "，这个交点有 " + best.pips + " 点概率" : "") + "。",
          "A new settlement adds a second income stream and 1 point" + (best ? ", and this corner has " + best.pips + " pips" : "") + "."),
      });
    }
    if (afford.road && targets.road?.length) {
      items.push({
        title: t("修路", "Build a road"),
        reason: t("道路用来够到下一个空交点，或者保住最长道路的 2 分。",
          "Roads reach your next open corner and defend the 2 points from Longest Road."),
      });
    }
    if (afford.dev_card && view.dev_deck_count > 0) {
      items.push({
        title: t("买发展卡", "Buy a development card"),
        reason: t("发展卡里有骑士、免费道路和直接的胜利点，牌堆还剩 " + view.dev_deck_count + " 张。",
          "Development cards bring knights, free roads and hidden victory points. " + view.dev_deck_count + " cards remain."),
      });
    }
    const goal = me && me.cities_left > 0 && me.settlements > 0 ? "city" : "settlement";
    const gap = missing(hand, COSTS[goal]);
    if (!items.length && Object.keys(gap).length && legal.includes("bank_trade")) {
      const needed = Object.keys(gap)[0];
      const rates = view.your_rates || {};
      const give = RES.slice().sort((a, b) => (hand[b] || 0) - (hand[a] || 0))[0];
      items.push({
        title: t("向银行换牌", "Trade with the bank"),
        reason: t("离" + (goal === "city" ? "城市" : "村庄") + "还缺 " + bundleText(gap, L) + "，可以用 " + (rates[give] || 4) + " 张" + names[give] + "换 1 张" + names[needed] + "。",
          "You still need " + bundleText(gap, L) + " for a " + goal + ", so swap " + (rates[give] || 4) + " " + names[give] + " for 1 " + names[needed] + "."),
      });
    }
    const knight = (view.your_dev_cards || []).find((card) => card.kind === "knight" && card.playable);
    if (knight) {
      const robber = hexes[view.board.robber];
      const blocked = (robber?.vertices || []).some((id) => view.board.vertices.find((v) => v.id === id)?.building?.owner === view.you);
      if (blocked || (me?.knights_played || 0) >= 2) {
        items.push({
          title: t("打骑士卡", "Play a Knight"),
          reason: blocked
            ? t("强盗压着你的地，打出骑士把它赶走。", "The robber sits on your hex, so a knight clears it.")
            : t("你已打出 " + me.knights_played + " 名骑士，再打就能拿下最大骑士团的 2 分。",
                "You have " + me.knights_played + " knights out. One more can take the 2 points from Largest Army."),
        });
      }
    }
    items.push({
      title: t("结束回合", "End the turn"),
      reason: t("没牌可花时别囤太多，7 一出就得弃掉一半。",
        "When you have nothing left to build, do not hoard: a 7 makes you discard half."),
    });
    if (sevenWarning) caveat = sevenWarning;
    else if (me) caveat = t("你现在 " + me.public_vp + " 分，离胜利还差 " + Math.max(0, view.winning_vp - me.public_vp) + " 分。",
      "You have " + me.public_vp + " points, " + Math.max(0, view.winning_vp - me.public_vp) + " short of winning.");
    return { summary, items, caveat };
  }

  window.catanHintTools = { build, vertexScore, pipSum, bundleText, missing, handTotal };
})();
