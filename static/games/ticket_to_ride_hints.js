(() => {
  "use strict";

  const COLORS = ["red", "orange", "yellow", "green", "blue", "purple", "white", "black"];
  const CARD_NAMES = {
    red: ["红色", "Red", "🟥"], orange: ["橙色", "Orange", "🟧"],
    yellow: ["黄色", "Yellow", "🟨"], green: ["绿色", "Green", "🟩"],
    blue: ["蓝色", "Blue", "🟦"], purple: ["紫色", "Purple", "🟪"],
    white: ["白色", "White", "⬜"], black: ["黑色", "Black", "⬛"],
    locomotive: ["万能牌", "Locomotive", "🚂"],
  };
  const nameOf = route => `${route.a} → ${route.b}`;
  const pairOf = route => [route.a, route.b].sort().join("|");

  function paymentFor(hand, route) {
    const choices = [];
    const colors = route.color === "gray" ? COLORS : [route.color];
    for (const color of colors) {
      if (color === "locomotive") continue;
      const wilds = Math.max(route.ferries || 0, route.length - (hand[color] || 0));
      if (wilds <= route.length && wilds <= (hand.locomotive || 0)) {
        const cards = {};
        if (route.length > wilds) cards[color] = route.length - wilds;
        if (wilds) cards.locomotive = wilds;
        choices.push(cards);
      }
    }
    if ((hand.locomotive || 0) >= route.length) choices.push({locomotive: route.length});
    return choices.sort((first, second) => (first.locomotive || 0) - (second.locomotive || 0))[0] || null;
  }

  function makeNetwork(view, player) {
    const owned = new Set(player.routes || []);
    const borrowed = new Set(Object.values(view.station_links || {}));
    const occupied = new Map();
    for (const [routeId, owner] of Object.entries(view.claimed)) {
      const pair = pairOf(view.routes[routeId]);
      if (!occupied.has(pair)) occupied.set(pair, []);
      occupied.get(pair).push(owner);
    }
    const graph = new Map(Object.keys(view.cities).map(city => [city, []]));
    for (const [routeId, route] of Object.entries(view.routes)) {
      const free = owned.has(routeId) || borrowed.has(routeId);
      if (!free && view.claimed[routeId]) continue;
      const owners = occupied.get(pairOf(route)) || [];
      if (!free && owners.length && (view.players.length <= 3 || owners.includes(view.you))) continue;
      const edge = {routeId, cost: free ? 0 : route.length};
      graph.get(route.a).push({...edge, city: route.b});
      graph.get(route.b).push({...edge, city: route.a});
    }
    return graph;
  }

  function shortestPath(graph, ticket) {
    const distances = new Map([[ticket.a, 0]]);
    const paths = new Map([[ticket.a, []]]);
    const visited = new Set();
    while (true) {
      let nearest = null;
      for (const [city, distance] of distances) {
        if (!visited.has(city) && (nearest === null || distance < distances.get(nearest))) nearest = city;
      }
      if (nearest === null) return {cost: Infinity, routes: []};
      if (nearest === ticket.b) return {cost: distances.get(nearest), routes: paths.get(nearest)};
      visited.add(nearest);
      for (const edge of graph.get(nearest) || []) {
        const cost = distances.get(nearest) + edge.cost;
        if (cost < (distances.get(edge.city) ?? Infinity)) {
          distances.set(edge.city, cost);
          paths.set(edge.city, [...paths.get(nearest), ...(edge.cost ? [edge.routeId] : [])]);
        }
      }
    }
  }

  function completedTickets(view, player, extraRoutes = [], stations = player.stations || []) {
    const options = stations.map(city => [null, ...Object.entries(view.claimed)
      .filter(([routeId, owner]) => owner !== view.you && [view.routes[routeId].a, view.routes[routeId].b].includes(city))
      .map(([routeId]) => routeId)]);
    let best = {points: -1, tickets: []};
    function evaluate(borrowed) {
      const parent = new Map(Object.keys(view.cities).map(city => [city, city]));
      function root(city) {
        while (parent.get(city) !== city) city = parent.get(city);
        return city;
      }
      for (const routeId of [...(player.routes || []), ...extraRoutes, ...borrowed]) {
        const route = view.routes[routeId];
        parent.set(root(route.a), root(route.b));
      }
      const tickets = (player.tickets || []).filter(ticketId => {
        const ticket = view.destinations[ticketId];
        return root(ticket.a) === root(ticket.b);
      });
      const points = tickets.reduce((total, ticketId) => total + view.destinations[ticketId].points, 0);
      if (points > best.points || (points === best.points && tickets.length > best.tickets.length)) best = {points, tickets};
    }
    function visit(index, borrowed) {
      if (index === options.length) { evaluate(borrowed); return; }
      for (const routeId of options[index]) visit(index + 1, routeId ? [...borrowed, routeId] : borrowed);
    }
    visit(0, []);
    return best;
  }

  window.getTicketToRideHints = (view, language = "zh") => {
    const say = (zh, en) => language === "en" ? en : zh;
    const model = {status: "waiting", summary: "", items: [], notes: []};
    const cardName = color => {
      const names = CARD_NAMES[color];
      return `${names[language === "en" ? 1 : 0]} (${names[2]})`;
    };
    const cardsText = cards => Object.entries(cards).filter(([, count]) => count)
      .map(([color, count]) => `${cardName(color)} ×${count}`).join(" + ");
    const ticketText = ids => ids.map(ticketId => nameOf(view.destinations[ticketId])).join(language === "en" ? ", " : "、");
    function add(score, action, title, ...reasons) {
      model.items.push({score, action, title, reasons: reasons.filter(Boolean)});
    }
    function finish() {
      model.items.sort((first, second) => second.score - first.score);
      model.items = model.items.slice(0, 5).map((item, index) => ({...item, priority: index + 1}));
      return model;
    }
    if (!view) {
      model.summary = say("先开始游戏，这里才会给建议。", "Start the game to get advice.");
      return model;
    }
    if (view.game_over) {
      model.status = "over";
      model.summary = say("本局已结束。", "The game is over.");
      model.notes.push(say("在 Final scores 里查看车票得分。", "Check Final scores for your ticket results."));
      return model;
    }
    const player = view.players.find(seat => seat.player_id === view.you);
    if (!player || !player.hand || !player.tickets) {
      model.status = "spectator";
      model.summary = say("你正在旁观。", "You are spectating.");
      model.notes.push(say("建议不会读取其他玩家的手牌和车票。", "Advice never reads another player's hand or tickets."));
      return model;
    }
    const legal = view.legal_actions || [];
    if (!legal.length) {
      const current = view.players.find(seat => seat.player_id === view.current_turn);
      model.summary = view.phase === "setup"
        ? say("起始车票已确认，等其他玩家。", "Your starting tickets are confirmed. Wait for the others.")
        : say(`等 ${current?.name || "当前玩家"} 行动，你现在不能抽牌、铺路或建站。`, `Wait for ${current?.name || "the active player"}. You cannot draw, claim or build now.`);
      model.notes.push(say("轮到你时再看 Hint。", "Open Hint again on your turn."));
      return model;
    }
    model.status = "playing";
    model.notes.push(say("只根据你的手牌、车票和公开局面给建议，不会替你行动。", "Advice uses your hand, tickets and the public board only, and never plays for you."));
    const graph = makeNetwork(view, player);
    const baseline = completedTickets(view, player);
    const completed = new Set(baseline.tickets);
    const plans = new Map([...new Set([...player.tickets, ...(player.pending_tickets || [])])]
      .map(ticketId => [ticketId, shortestPath(graph, view.destinations[ticketId])]));
    const open = player.tickets.filter(ticketId => !completed.has(ticketId));
    const targets = new Map();
    for (const ticketId of open) {
      const plan = plans.get(ticketId);
      if (plan.cost > player.trains) continue;
      for (const routeId of plan.routes) {
        if (!targets.has(routeId)) targets.set(routeId, []);
        targets.get(routeId).push(ticketId);
      }
    }
    const finalTurn = Boolean(view.last_round);
    const routeGain = routeId => {
      const result = completedTickets(view, player, [routeId]);
      return {points: 2 * (result.points - baseline.points), tickets: result.tickets.filter(ticketId => !completed.has(ticketId))};
    };

    if (legal.includes("keep_tickets")) {
      const offered = player.pending_tickets || [];
      const minimum = view.phase === "setup" ? 2 : 1;
      const existing = new Set(open.flatMap(ticketId => plans.get(ticketId).routes));
      const choices = [];
      for (let mask = 1; mask < 2 ** offered.length; mask++) {
        const tickets = offered.filter((ticketId, index) => mask & (1 << index));
        if (tickets.length < minimum) continue;
        const routes = new Set(tickets.flatMap(ticketId => plans.get(ticketId).routes));
        const extraCost = [...routes].filter(routeId => !existing.has(routeId))
          .reduce((total, routeId) => total + view.routes[routeId].length, 0);
        const totalCost = [...new Set([...existing, ...routes])]
          .reduce((total, routeId) => total + view.routes[routeId].length, 0);
        const blocked = tickets.filter(ticketId => !Number.isFinite(plans.get(ticketId).cost)).length;
        const points = tickets.reduce((total, ticketId) => total + view.destinations[ticketId].points, 0);
        const overBudget = Math.max(0, totalCost - Math.max(0, player.trains - (view.phase === "setup" ? 8 : 3)));
        const unfinished = tickets.filter(ticketId => plans.get(ticketId).cost > 0).length;
        const score = points - extraCost * 1.35 - overBudget * 4 - blocked * 1000 - (finalTurn ? unfinished * 100 : 0);
        choices.push({score, tickets, routes, extraCost, blocked, totalCost});
      }
      choices.sort((first, second) => second.score - first.score || first.tickets.length - second.tickets.length);
      const best = choices[0];
      model.summary = say(`现在必须选票，至少保留 ${minimum} 张。`, `Keep at least ${minimum} ticket${minimum === 1 ? "" : "s"} now.`);
      if (best) {
        const names = best.tickets.map(ticketId => `${nameOf(view.destinations[ticketId])} (${view.destinations[ticketId].points})`).join(" · ");
        add(100, {type: "keep_tickets", tickets: best.tickets}, say(`保留：${names}`, `Keep: ${names}`),
          finalTurn ? say("最后一轮，只留已经连通的车票。", "Final round: keep only tickets already connected.")
            : best.blocked ? say("部分车票已没有你能铺出来的路线。", "Some tickets have no path you can still build.")
            : say(`共用路线后大约多要 ${best.extraCost} 辆车厢，你还有 ${player.trains} 辆。`, `Sharing routes, this needs about ${best.extraCost} more trains. You have ${player.trains}.`));
      }
      return finish();
    }

    if (view.stage === "tunnel") {
      const tunnel = view.pending_tunnel;
      const route = view.routes[tunnel.route];
      const remaining = {...player.hand};
      for (const [color, count] of Object.entries(tunnel.cards)) remaining[color] = (remaining[color] || 0) - count;
      const extra = paymentFor(remaining, {length: tunnel.extra, color: tunnel.color});
      const gain = routeGain(tunnel.route);
      model.summary = say(`${nameOf(route)} 的隧道要再付 ${tunnel.extra} 张：要么追加，要么放弃。`, `${nameOf(route)} tunnel: pay ${tunnel.extra} more, or abandon.`);
      if (legal.includes("resolve_tunnel") && extra) {
        const score = view.route_points[route.length] + gain.points + (targets.has(tunnel.route) ? 8 : 0) - tunnel.extra * 1.5 - (extra.locomotive || 0) * 2;
        add(score, {type: "resolve_tunnel", cards: extra}, say(`追加支付 ${cardsText(extra)}`, `Pay the surcharge: ${cardsText(extra)}`),
          say(`扣掉基础支付后仍付得起，线路得 ${view.route_points[route.length]} 分${gain.points ? `，车票净改善 ${gain.points} 分` : ""}。`, `Affordable after the base cards: ${view.route_points[route.length]} route points${gain.points ? ` and ticket scoring improves by ${gain.points}` : ""}.`));
      }
      if (legal.includes("abandon_tunnel")) add(0, {type: "abandon_tunnel"}, say("放弃这次隧道", "Abandon this tunnel"),
        !extra || !legal.includes("resolve_tunnel") ? say("付不起追加费，放弃是唯一合法选择。", "You cannot cover the surcharge, so abandoning is the only legal choice.")
          : say("保住手牌，但这一回合和这条线路都没了。", "You keep your cards, but lose the turn and the route."));
      return finish();
    }

    const urgent = finalTurn || view.players.some(seat => seat.trains <= 5);
    if (urgent) model.notes.unshift(finalTurn
      ? say("最后一轮：每人只剩一次行动，先拿能到手的分。", "Final round: one action left each, so bank points you can take now.")
      : say("有人车厢将尽，别再接完成不了的车票。", "Someone is nearly out of trains. Do not take tickets you cannot finish."));
    const impossible = open.filter(ticketId => plans.get(ticketId).cost > player.trains);
    if (impossible.length) model.notes.push(say(`${impossible.length} 张车票用剩余车厢已铺不完${view.map_id === "europe" ? "，可考虑车站借线" : ""}。`, `${impossible.length} ticket${impossible.length === 1 ? "" : "s"} cannot be finished with your trains${view.map_id === "europe" ? " — a station may help" : ""}.`));

    if (legal.includes("claim_route") && view.stage !== "drawing") {
      const candidates = [];
      for (const routeId of view.claimable || []) {
        const route = view.routes[routeId];
        const cards = paymentFor(player.hand, route);
        if (!cards || route.length > player.trains) continue;
        const gain = routeGain(routeId);
        const ticketIds = targets.get(routeId) || [];
        const plannedPoints = ticketIds.reduce((total, ticketId) => total + view.destinations[ticketId].points, 0);
        const contested = Object.entries(view.claimed).some(([otherId, owner]) => owner !== view.you
          && [view.routes[otherId].a, view.routes[otherId].b].some(city => city === route.a || city === route.b));
        const color = Object.keys(cards).find(card => card !== "locomotive") || "locomotive";
        const reserve = (player.hand.locomotive || 0) - (cards.locomotive || 0)
          + (color === "locomotive" ? 0 : (player.hand[color] || 0) - (cards[color] || 0));
        const score = 14 + view.route_points[route.length] * 1.4 + plannedPoints * 1.1 + gain.points * 2
          + (contested && ticketIds.length ? 6 : 0) - (cards.locomotive || 0)
          - (route.tunnel ? Math.max(0, 3 - reserve) * 4 : 0) + (finalTurn ? 30 : 0);
        const routePay = say(`付 ${cardsText(cards)}，得 ${view.route_points[route.length]} 线路分`, `Pay ${cardsText(cards)} for ${view.route_points[route.length]} route points`);
        const routeWhy = gain.tickets.length
          ? say(`完成 ${ticketText(gain.tickets)}，车票净改善 ${gain.points} 分`, `it completes ${ticketText(gain.tickets)} and improves ticket scoring by ${gain.points}`)
          : ticketIds.length
            ? say(`推进 ${ticketText(ticketIds)}${contested ? "，对手已经贴边" : ""}`, `it advances ${ticketText(ticketIds)}${contested ? " and rivals already border it" : ""}`)
            : say("它不推进任何车票", "no ticket needs it");
        const routeCaveat = route.ferries ? say(`轮渡必须含至少 ${route.ferries} 张万能牌 🚂`, `the ferry requires at least ${route.ferries} locomotive${route.ferries === 1 ? "" : "s"} 🚂`)
          : route.tunnel ? say(`隧道最多再要 3 张，你还能补 ${reserve} 张`, `a tunnel may ask for up to 3 more and you have ${reserve}`)
          : player.trains - route.length <= 2 && !finalTurn ? say("这一步会触发最后一轮", "this triggers the final round") : "";
        const reasons = [language === "en"
          ? `${routePay}, and ${routeWhy}${routeCaveat ? ` — but ${routeCaveat}` : ""}.`
          : `${routePay}，${routeWhy}${routeCaveat ? `；但${routeCaveat}` : ""}。`];
        candidates.push({score, action: {type: "claim_route", route: routeId, cards}, title: say(`认领 ${nameOf(route)}`, `Claim ${nameOf(route)}`), reasons});
      }
      candidates.sort((first, second) => second.score - first.score);
      model.items.push(...candidates.slice(0, 1));
    }

    if (legal.includes("draw_card")) {
      const second = view.stage === "drawing" && view.draws_left === 1;
      const needed = new Map(COLORS.map(color => [color, 0]));
      needed.set("locomotive", 0);
      for (const [routeId, ticketIds] of targets) {
        const route = view.routes[routeId];
        const color = route.color === "gray" ? COLORS.reduce((best, next) => (player.hand[next] || 0) > (player.hand[best] || 0) ? next : best) : route.color;
        const weight = ticketIds.reduce((total, ticketId) => total + view.destinations[ticketId].points, 0);
        if ((player.hand[color] || 0) < route.length - (route.ferries || 0)) needed.set(color, needed.get(color) + weight);
        if ((player.hand.locomotive || 0) < (route.ferries || 0)) needed.set("locomotive", needed.get("locomotive") + weight * 2);
      }
      const draws = [];
      view.face_up.forEach((color, index) => {
        if (second && color === "locomotive") return;
        const hand = {...player.hand, [color]: (player.hand[color] || 0) + 1};
        const unlocked = [...targets.keys()].filter(routeId => !paymentFor(player.hand, view.routes[routeId]) && paymentFor(hand, view.routes[routeId]));
        const wildCost = color === "locomotive" ? 5 : 0;
        const needScore = needed.get(color) ? Math.min(8, 3 + needed.get(color) * 0.35) : 0;
        const score = 20 + needScore + Math.min(5, unlocked.length * 3) - wildCost - (finalTurn ? 40 : 0);
        const drawWhy = unlocked.length ? say(`它让 ${unlocked.map(routeId => nameOf(view.routes[routeId])).join("、")} 的支付凑齐`, `It completes the payment for ${unlocked.map(routeId => nameOf(view.routes[routeId])).join(", ")}`)
          : needed.get(color) ? say("这个颜色正好补车票路线的缺口", "This color fills a gap in your ticket routes")
          : say("没有车票特别需要它，但多一张更灵活", "No ticket needs it yet, but it keeps your options open");
        const drawCaveat = color === "locomotive" ? say("拿明牌万能牌 (🚂) 会用掉整次抽牌", "a face-up locomotive (🚂) uses the whole draw")
          : second ? say("这是最后一张，不能再拿明牌万能牌 (🚂)", "this is your last draw, and a face-up locomotive (🚂) is not allowed") : "";
        draws.push({score, action: {type: "draw_card", source: "face_up", index}, title: say(`拿明牌 ${cardName(color)}`, `Take face-up ${cardName(color)}`), reasons: [language === "en"
          ? `${drawWhy}${drawCaveat ? ` — but ${drawCaveat}` : ""}.`
          : `${drawWhy}${drawCaveat ? `；但${drawCaveat}` : ""}。`]});
      });
      if (view.deck_count || view.discard_count) draws.push({score: 22 - (finalTurn ? 40 : 0), action: {type: "draw_card", source: "deck"}, title: say("从牌堆盲抽一张", "Draw one blind card"), reasons: [second
        ? say("这是最后一张，盲抽仍可能拿到万能牌 (🚂)。", "This is your last draw, and a blind locomotive (🚂) is still allowed.")
        : say("明牌没有补上缺口，盲抽保留第二次抽牌。", "No face-up card fills a gap, so a blind draw keeps your second draw.")]});
      draws.sort((first, secondChoice) => secondChoice.score - first.score);
      if (view.stage === "drawing") {
        model.summary = say(`还要抽 ${view.draws_left} 张，这回合不能再铺路、抽票或建站。`, `Draw ${view.draws_left} more card${view.draws_left === 1 ? "" : "s"}; no claiming, tickets or stations this turn.`);
        model.items = draws.slice(0, 2);
        return finish();
      }
      model.items.push(...draws.slice(0, 1));
    }

    if (legal.includes("build_station") && view.map_id === "europe") {
      const cost = (player.stations || []).length + 1;
      const cards = paymentFor(player.hand, {length: cost, color: "gray"});
      let best = null;
      for (const city of view.station_cities || []) {
        const result = completedTickets(view, player, [], [...(player.stations || []), city]);
        const gain = 2 * (result.points - baseline.points) - 4;
        if (!best || gain > best.gain) best = {city, gain, tickets: result.tickets.filter(ticketId => !completed.has(ticketId))};
      }
      if (best && cards) add(best.gain > 0 ? 20 + best.gain * 2 + (finalTurn ? 30 : 0) : -30, {type: "build_station", city: best.city, cards}, say(`在 ${best.city} 建车站 (🚉)`, `Build a station (🚉) in ${best.city}`),
        best.gain > 0
          ? say(`花 ${cardsText(cards)}，借线完成 ${best.tickets.map(ticketId => nameOf(view.destinations[ticketId])).join("、")}，扣掉 4 分车站奖励后净增 ${best.gain} 分。`, `Pay ${cardsText(cards)} to complete ${best.tickets.map(ticketId => nameOf(view.destinations[ticketId])).join(", ")}; net +${best.gain} after losing the 4-point bonus.`)
          : say("现在建站不加分，先留着那 4 分奖励。", "No station helps right now, so keep the 4-point bonus."));
    }
    if (legal.includes("draw_tickets")) add(!open.length && !urgent && player.trains >= 20 ? 31 : urgent ? -40 : 0, {type: "draw_tickets"}, say(`抽最多 ${Math.min(3, view.ticket_deck_count)} 张车票`, `Draw up to ${Math.min(3, view.ticket_deck_count)} tickets`),
      urgent ? say("接近终局，新车票是高风险备选。", "Near the end, new tickets are a high-risk fallback.")
        : !open.length ? say(`车票都已完成，还有 ${player.trains} 辆车厢可用。`, `All tickets are done and ${player.trains} trains remain.`)
        : say(`你还有 ${open.length} 张车票没完成，先兑现它们。`, `You still have ${open.length} unfinished ticket${open.length === 1 ? "" : "s"}; finish those first.`));
    if (legal.includes("pass")) add(0, {type: "pass"}, say("跳过本回合", "Pass this turn"), say("没有别的合法行动。", "Nothing else is legal."));
    model.summary = say(`轮到你行动，共 ${model.items.length} 个选择，最好的一项在最前面。`, `It is your turn. ${model.items.length} option${model.items.length === 1 ? "" : "s"}, best first.`);
    return finish();
  };
})();
