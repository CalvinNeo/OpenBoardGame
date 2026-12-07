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
    function add(score, action, title, ...reasons) {
      model.items.push({score, action, title, reasons: reasons.filter(Boolean)});
    }
    function finish() {
      model.items.sort((first, second) => second.score - first.score);
      model.items = model.items.slice(0, 5).map((item, index) => ({...item, priority: index + 1}));
      return model;
    }
    if (!view) {
      model.summary = say("还没有收到本局状态。先在 Room 中开始游戏，收到状态后这里会给出局势建议。", "Start the game in Room first. Situation-based advice appears once a game state is available.");
      return model;
    }
    if (view.game_over) {
      model.status = "over";
      model.summary = say("本局已结束，没有可执行的游戏行动。", "The game is over, so no game actions remain.");
      model.notes.push(say("查看 Final scores 中的车票得失分、最长线路和欧洲车站奖励，再决定下一局如何规划。", "Review ticket gains and penalties, the longest path and any Europe station bonus in Final scores before planning your next game."));
      return model;
    }
    const player = view.players.find(seat => seat.player_id === view.you);
    if (!player || !player.hand || !player.tickets) {
      model.status = "spectator";
      model.summary = say("你正在旁观，没有可执行的玩家行动。", "You are spectating and have no player actions.");
      model.notes.push(say("提示不会读取或猜测其他玩家的私有手牌与目的地车票。", "Hints do not read or guess another player's private hand or destination tickets."));
      return model;
    }
    const legal = view.legal_actions || [];
    if (!legal.length) {
      const current = view.players.find(seat => seat.player_id === view.current_turn);
      model.summary = view.phase === "setup"
        ? say("你已确认起始车票，正在等待其他玩家。", "Your starting tickets are confirmed. Wait for the other players.")
        : say(`正在等待 ${current?.name || "当前玩家"} 行动，现在不能抽牌、铺路或建站。`, `Wait for ${current?.name || "the active player"}. You cannot draw, claim a route or build a station right now.`);
      model.notes.push(say("观察公开线路是否被占用，轮到你时重新打开 Hint，按最新局势规划。", "Watch for changes to the public route network and check Hint again on your turn."));
      return model;
    }
    model.status = "playing";
    model.notes.push(say("建议只基于你的手牌、车票和公开局势，按启发式排序，不保证最优，也不会替你执行。", "Advice uses only your hand, tickets and public information. It is a heuristic ranking, not a guaranteed optimum, and never plays for you."));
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
      model.summary = say(`当前必须选票，至少保留 ${minimum} 张。先完成这一步，才能进行其他行动。`, `Choose at least ${minimum} destination tickets before any other action.`);
      if (best) {
        const names = best.tickets.map(ticketId => `${nameOf(view.destinations[ticketId])} (${view.destinations[ticketId].points})`).join(" · ");
        add(100, {type: "keep_tickets", tickets: best.tickets}, say(`优先保留：${names}`, `Prefer keeping: ${names}`),
          best.blocked ? say("部分车票已没有只靠自己铺路的可行路径。必须留够最低张数，欧洲可再考虑用车站解围。", "Some tickets have no available build-only path. Keep the required minimum and consider a station in Europe.")
            : say(`按当前可用线路和重叠路线估算，新增约需 ${best.extraCost} 辆车厢，组合总需求 ${best.totalCost} 辆，你剩 ${player.trains} 辆。`, `Allowing for shared paths, these tickets add about ${best.extraCost} trains to the plan, ${best.totalCost} in total. You have ${player.trains} trains left.`),
          say("这个组合综合票分、共用线路和剩余车厢，避免只因长途票分高就保留过多。路线估算未计未来抢线、抽牌和隧道追加费。", "This balances ticket points, overlapping routes and remaining trains rather than keeping too many high-value tickets. The estimate excludes future blocking, card draws and tunnel surcharges."),
          finalTurn ? say("已进入最后一轮，优先已连通的车票。未完成的票会扣掉票面分。", "In the final round, prefer tickets already connected. Failed tickets subtract their full value.") : "");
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
      model.summary = say(`${nameOf(route)} 的隧道翻牌已确定，需要追加 ${tunnel.extra} 张。现在只能追加支付或放弃。`, `The reveal for ${nameOf(route)} requires ${tunnel.extra} extra cards. Only paying the surcharge or abandoning is available now.`);
      if (legal.includes("resolve_tunnel") && extra) {
        const score = view.route_points[route.length] + gain.points + (targets.has(tunnel.route) ? 8 : 0) - tunnel.extra * 1.5 - (extra.locomotive || 0) * 2;
        add(score, {type: "resolve_tunnel", cards: extra}, say(`追加支付 ${cardsText(extra)}`, `Pay the surcharge: ${cardsText(extra)}`),
          say(`已为基础支付预留手牌，这个追加方案确实付得起。成功后线路得 ${view.route_points[route.length]} 分${gain.points ? `，车票净改善 ${gain.points} 分` : ""}。`, `This payment is affordable after reserving the base cards. Claiming scores ${view.route_points[route.length]} route points${gain.points ? ` and improves ticket scoring by ${gain.points}` : ""}.`),
          targets.has(tunnel.route) ? say("这段线路推进未完成车票，追加费换来的是计划中的连接。", "The route advances an unfinished ticket, so the surcharge secures a planned connection.") : say("它不在当前车票的估算路径上，应比较线路分与追加费用，不必因为已尝试就继续投入。", "It is outside the current estimated ticket paths. Compare the route points with the surcharge instead of paying just because you already attempted it."));
      }
      if (legal.includes("abandon_tunnel")) add(0, {type: "abandon_tunnel"}, say("放弃本次隧道尝试", "Abandon this tunnel attempt"),
        !extra || !legal.includes("resolve_tunnel") ? say("预留基础支付后，剩余手牌付不起追加费，放弃是唯一合法选择。", "After reserving the base payment, the remaining hand cannot cover the surcharge. Abandoning is the only legal choice.")
          : say("保住基础牌和追加牌，留给更重要的连接。但本回合仍被消耗，线路不会被你占有。", "Keep both the base and extra cards for a more important connection, but spend this turn without claiming the route."));
      return finish();
    }

    const urgent = finalTurn || view.players.some(seat => seat.trains <= 5);
    if (urgent) model.notes.unshift(finalTurn
      ? say("已进入最后一轮，每人只剩名单中的最后一次行动，优先能立即兑现的分数。", "The final round is underway. Each listed player has one last action, so prioritize points you can realize now.")
      : say("已有玩家剩余车厢不多，可能很快触发最后一轮。避免再增加难以完成的车票。", "A player is low on trains and may trigger the final round soon. Avoid taking on tickets you cannot finish."));
    const impossible = open.filter(ticketId => plans.get(ticketId).cost > player.trains);
    if (impossible.length) model.notes.push(say(`${impossible.length} 张未完成车票的自行铺路估算超过剩余车厢或已被阻断${view.map_id === "europe" ? "，可留意车站借线" : "，不要继续盲目追票"}。`, `${impossible.length} unfinished ticket(s) have a blocked path or need more trains than remain${view.map_id === "europe" ? ". Consider station borrowing" : ". Do not chase them blindly"}.`));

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
        const reasons = [say(`支付 ${cardsText(cards)}，使用 ${route.length} 辆车厢，${route.tunnel ? "成功后" : "立即"}获得 ${view.route_points[route.length]} 线路分。`, `Pay ${cardsText(cards)} and place ${route.length} trains for ${view.route_points[route.length]} route points${route.tunnel ? " if the tunnel succeeds" : " immediately"}.`)];
        if (gain.tickets.length) reasons.push(say(`完成 ${gain.tickets.map(ticketId => nameOf(view.destinations[ticketId])).join("、")}，从扣分变加分，车票净改善 ${gain.points} 分。`, `Completes ${gain.tickets.map(ticketId => nameOf(view.destinations[ticketId])).join(", ")}. Switching from penalties to rewards improves ticket scoring by ${gain.points}.`));
        else if (ticketIds.length) reasons.push(say(`推进 ${ticketIds.map(ticketId => nameOf(view.destinations[ticketId])).join("、")} 的可用路径${contested ? "，相邻已有对手线路，值得优先抢占" : "，比无关线路更有助于兑现车票"}。`, `Advances an available path for ${ticketIds.map(ticketId => nameOf(view.destinations[ticketId])).join(", ")}${contested ? ". Opponent routes already touch it, so securing it is more urgent" : ", making it more useful than an unrelated route"}.`));
        else reasons.push(say("主要是兑现线路分，未直接推进当前估算的车票路径，平时优先级低于补齐关键连接。", "This mainly banks route points rather than advancing an estimated ticket path, so key connections usually come first."));
        if (route.ferries) reasons.push(say(`轮渡必须包含至少 ${route.ferries} 张万能牌 (🚂)，所列支付已满足。`, `The ferry requires at least ${route.ferries} locomotive(s) (🚂), included in this payment.`));
        if (route.tunnel) reasons.push(say(`隧道可能再要最多 3 张同色牌或万能牌，你在基础支付后还能补 ${reserve} 张。付不起或不愿追加可放弃，但会消耗回合。`, `The tunnel can require up to 3 extra matching cards or locomotives. You have ${reserve} available after the base payment. Abandoning keeps your cards but spends the turn.`));
        if (player.trains - route.length <= 2 && !finalTurn) reasons.push(say("这一步会触发最后一轮，先确认你希望现在结束铺路。", "This triggers the final round. Make sure you want to start ending the game now."));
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
        draws.push({score, action: {type: "draw_card", source: "face_up", index}, title: say(`拿明牌 ${cardName(color)}`, `Take face-up ${cardName(color)}`), reasons: [
          unlocked.length ? say(`它让 ${unlocked.map(routeId => nameOf(view.routes[routeId])).join("、")} 的基础支付凑齐，下次有铺路机会时即可尝试。`, `It completes the base payment for ${unlocked.map(routeId => nameOf(view.routes[routeId])).join(", ")}, ready for your next opportunity to claim.`)
            : needed.get(color) ? say("这个颜色补当前车票路径的缺口，比盲抽更确定。", "This color fills a gap in the current ticket plan more reliably than a blind draw.")
              : say("当前关键路径没有明确需要的明牌，这张主要增加后续选路的灵活性。", "No key path specifically needs this visible card. It mainly keeps future route options open."),
          color === "locomotive" ? say("拿明牌万能牌 (🚂) 会用完本次抽牌行动，它的灵活性要和两张普通牌比较。", "A face-up locomotive (🚂) consumes the whole draw action. Weigh its flexibility against taking two ordinary cards.")
            : second ? say("这是本次抽牌的最后一张，不能改为拿明牌万能牌 (🚂)。", "This is your last draw. A face-up locomotive (🚂) is not legal now.")
              : say("拿走后明牌会补充，再按新明牌选择第二张，不能预先保证能拿到同色第二张。", "The market refills afterward. Choose the second card from the new display rather than assuming a matching second card is guaranteed."),
        ]});
      });
      if (view.deck_count || view.discard_count) draws.push({score: 22 - (finalTurn ? 40 : 0), action: {type: "draw_card", source: "deck"}, title: say("从牌堆盲抽一张", "Draw one blind card"), reasons: [
        second ? say("这是本次抽牌的最后一张。盲抽仍可能拿到万能牌 (🚂)，不会违反第二张不能拿明牌万能牌的限制。", "This is your last draw. A blind locomotive (🚂) is still legal even though a face-up locomotive is not.")
          : say("明牌没有明确补上缺口的颜色时，盲抽保留第二次抽牌机会，抽到万能牌也不会提前结束。", "When visible cards do not clearly fill a gap, a blind draw keeps the second draw available. A blind locomotive does not end the action early."),
        say("牌堆顺序未知，不能保证抽中需要的颜色。", "The deck order is unknown, so drawing a useful color is not guaranteed."),
      ]});
      draws.sort((first, secondChoice) => secondChoice.score - first.score);
      if (view.stage === "drawing") {
        model.summary = say(`本回合已开始抽牌，还需拿 ${view.draws_left} 张，现在不能改为铺路、抽票或建站。`, `You have started drawing and have ${view.draws_left} card(s) left. You cannot switch to claiming, tickets or stations now.`);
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
      if (best && cards) add(best.gain > 0 ? 20 + best.gain * 2 + (finalTurn ? 30 : 0) : -30, {type: "build_station", city: best.city, cards}, say(`在 ${best.city} 建造车站 (🚉)`, `Build a station (🚉) in ${best.city}`),
        best.gain > 0 ? say(`统一借线方案可完成 ${best.tickets.map(ticketId => nameOf(view.destinations[ticketId])).join("、")}，扣除失去的 4 分未用车站奖励，净改善 ${best.gain} 分。`, `A consistent borrowed-route assignment completes ${best.tickets.map(ticketId => nameOf(view.destinations[ticketId])).join(", ")}. After losing the 4-point unused-station bonus, ticket and station scoring improves by ${best.gain}.`)
          : say("目前没有任何合法建站位置能立刻改善车票净得分，通常应保留车站的 4 分奖励，等真正被封路时再用。", "No legal station location currently improves net ticket scoring immediately. Usually keep its 4-point bonus until borrowing is genuinely useful."),
        say(`花 ${cost} 张同色牌：${cardsText(cards)}。同一座站对所有车票只能借同一条相邻对手线路，借线不计最长线路。`, `Pay ${cost} matching card(s): ${cardsText(cards)}. Each station must borrow the same adjacent opponent route for every ticket, never for the longest path.`));
    }
    if (legal.includes("draw_tickets")) add(!open.length && !urgent && player.trains >= 20 ? 31 : urgent ? -40 : 0, {type: "draw_tickets"}, say(`抽取最多 ${Math.min(3, view.ticket_deck_count)} 张目的地车票`, `Draw up to ${Math.min(3, view.ticket_deck_count)} destination tickets`),
      !open.length ? say(`现有车票都已完成，剩余 ${player.trains} 辆车厢，可以寻找与已建网络重合的新票。`, `Your current tickets are complete and ${player.trains} trains remain. New tickets may overlap your existing network.`)
        : say(`你还有 ${open.length} 张车票未完成。优先兑现已有目标，只有新票能共用路线时才值得增加负担。`, `You still have ${open.length} unfinished ticket(s). Secure those first and take more only when they can share your network.`),
      say("抽到后至少留 1 张，具体票面未知，未完成会扣分。", "You must keep at least one. The drawn tickets are unknown, and uncompleted tickets lose points."),
      urgent ? say("接近终局，新增车票是高风险备选，不要把可能连通当成一定完成。", "Near the end, new tickets are a high-risk fallback. A possible connection is not a guaranteed completion.") : "");
    if (legal.includes("pass")) add(0, {type: "pass"}, say("跳过本回合", "Pass this turn"), say("当前没有可抽的牌、可付费的线路、车票或可建车站，跳过才是合法推进方式。", "No draw, affordable route, ticket draw or station is available. Passing is the legal way to advance."));
    model.summary = say(`轮到你行动。按车票兑现、关键线路、手牌缺口和剩余回合，优先考虑以下 ${model.items.length} 种选择。`, `It is your turn. These ${model.items.length} options are ranked by ticket completion, key routes, card gaps and time remaining.`);
    return finish();
  };
})();
