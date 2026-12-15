(function () {
  "use strict";
  const GAME_ID = "flower_fields";
  const PALETTE = { red: "#d77d78", yellow: "#e8c66c", blue: "#7da7b8", white: "#f0efd5" };
  const INK = { red: "#a3484e", yellow: "#b5862f", blue: "#40738f", white: "#7b946a" };
  const PLAYER_COLORS = ["#487c63", "#be6f71", "#6986b3", "#bd9342"];
  const COLOR_NAMES = { red: "Red", yellow: "Yellow", blue: "Blue", white: "White" };
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
  const collectExample = (summary, caption) => `<details class="flower-fields-help-visual"><summary>${summary}</summary><figure><img src="/static/assets/flower_fields/help-collect.webp?v=1" width="736" height="410" alt="${caption}" loading="lazy"><figcaption>${caption}</figcaption></figure></details>`;
  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "花田筑梦", en: "Flower Fields" },
    basic: {
      win: { zh: "三季结束后，把四种花色各自得分最高的花区与完整行列奖励相加，总分最高者获胜。", en: "After three seasons, win with the highest total from your best area of each color and complete rows and columns." },
      turn: { zh: "轮到你时，选择拿圆环花田、买小花田、取两只蜜蜂(🐝)或授粉，拿到的板块必须马上种下。", en: "On your turn, take a circle tile, buy a small tile, collect two bees (🐝) or pollinate, and plant any tile you take immediately." },
      key: { zh: "把同色分区连大，再用蜜蜂让红、黄、蓝花区得分，同时留蜂选板、尽量填满行列。", en: "Join same-color zones and add bees to score red, yellow and blue areas while saving bees for tile choices and filling rows and columns." }
    },
    sections: [
      { id: "actions", label: { zh: "一回合", en: "A turn" }, html: {
        zh: "<p>每人从五只蜜蜂(🐝)开始，轮流从下面四项中选一项。蜜蜂既用于选板，也用于授粉，花掉后就不能同时拿去做另一件事。</p><ol><li><strong>拿圆环花田。</strong>市场按太阳(☀️)后的顺时针顺序展开，第一块免费，每跳过一块，要先从储备放一蜂在上面。拿到目标时，收走它上面的蜂，太阳移到该位置，然后立即种植。</li><li><strong>买小花田。</strong>支付两蜂，把蜂留在小花田空出的位置，然后立即种植。</li><li><strong>取两蜂。</strong>从 FIELD BEES 中央蜂池和已空的小花田位取满两蜂，可以混合来源，也可以从同一处取两只，但不能拿圆环板块上的蜂。选好两只后点 Take 2。</li><li><strong>授粉。</strong>花储备蜂，把一只蜂放到自己花园的空蜂位(○)，本回合不再拿板块，费用见“蜜蜂”。</li></ol><p class=\"flower-fields-help-example\">例如选第三块圆环花田时，先在前两块上各留一蜂，不能用目标板块上还没拿到的蜂来支付。</p>",
        en: "<p>Start with five bees (🐝) each. On your turn, choose one action below. Bees pay for both tile choices and pollination, so spending them on one leaves fewer for the other.</p><ol><li><strong>Take a circle tile.</strong> The market is shown clockwise after the sun (☀️). The first tile is free. First leave one reserve bee on each tile you skip, then take your target and any bees on it. Move the sun there and plant the tile immediately.</li><li><strong>Buy a small tile.</strong> Pay two bees onto its empty market space and plant the tile immediately.</li><li><strong>Collect two bees.</strong> Take exactly two from FIELD BEES or empty small-tile spaces, mixing sources if needed. You may take both from one source, but never from circle tiles. Select two, then choose Take 2.</li><li><strong>Pollinate.</strong> Spend reserve bees to put one bee on an empty bee space (○) in your garden instead of taking a tile. See Bees for the cost.</li></ol><p class=\"flower-fields-help-example\">To take the third circle tile, first leave a bee on each of the first two. Bees on your target cannot pay this upfront cost.</p>"
      } },
      { id: "garden", label: { zh: "种植", en: "Planting" }, html: {
        zh: "<p>板块一旦拿到，就必须先处理完，不能退回市场，也不能先取蜂或另拿一块。</p><ul><li>第一块必须接触花园底边。</li><li>以后必须与已放板块共边，角接不算，底图花朵也不算已放板块。</li><li>不能越界或盖住已放板块，但可以覆盖底图花朵、蜂巢(⬡)和蛛网(🕸️)，相邻颜色不必相同。</li></ul><p>点击花园产生预览，用方向键或箭头按钮移动、旋转按钮或 R 转向，确认位置后点 Place。旋转围绕板块中心进行。只有所有位置和朝向都放不下时，才会出现 Discard。</p><p>如果新板块带空蜂位(○)，种下后可以马上进行一次可选授粉，具体费用和限制见“蜜蜂”。</p>",
        en: "<p>Finish planting any tile you take before doing anything else. You cannot return it to the market, collect bees first or take another tile.</p><ul><li>Your first tile must touch the bottom edge.</li><li>Later tiles must share an edge with a placed tile. A corner or a printed flower does not count as a placed-tile connection.</li><li>Stay inside the garden and never cover placed tiles. You may cover printed flowers, hives (⬡) and webs (🕸️). Adjacent colors need not match.</li></ul><p>Tap the garden to preview a position, move with the arrow buttons or keys, rotate with the buttons or R, then choose Place. Tiles rotate around their center. Discard appears only when no position or orientation fits.</p><p>If the new tile has an empty bee space (○), you may pollinate once immediately after planting. See Bees for its cost and restrictions.</p>"
      } },
      { id: "bees", label: { zh: "蜜蜂", en: "Bees" }, html: {
        zh: "<h3>给花区放蜂</h3><p>同色分区共边连在一起，就属于同一片花区。点击其中的空蜂位(○)，再点 Pollinate，放入的蜜蜂(🐝)会留在这里，之后不能移动。</p><p><strong>费用 = 新放的一蜂 + 这个同色花区已有的蜂数。</strong>新蜂留在花区，其余蜂交回公库，即使旧蜂分属不同板块，也要一起计算。</p><table class=\"flower-fields-help-table\"><caption>同一片花区的放蜂费用</caption><thead><tr><th scope=\"col\">已有蜂数</th><th scope=\"col\">付出储备蜂</th></tr></thead><tbody><tr><th scope=\"row\">0</th><td>1 蜂</td></tr><tr><th scope=\"row\">1</th><td>2 蜂</td></tr><tr><th scope=\"row\">2</th><td>3 蜂</td></tr></tbody></table><h3>普通授粉和可选授粉</h3><ul><li>普通授粉是一整个回合，可以选自己花园的任意合法空蜂位。</li><li>刚种下板块后，可额外授粉一次，不占新回合，但只能放在刚种下的板块上，仍要付完整费用。</li><li>不想付或付不起时，点 Skip 结束这次可选授粉，板块照常保留。</li><li>白花不需要蜂，也没有蜂位。</li></ul><h3>季末补蜂</h3><p>第一、二季结束时，获得“可见蜂巢(⬡)数减可见蛛网(🕸️)数”的蜂，最低为零。板块上的蜂巢也算，所以覆盖蛛网、保留蜂巢通常能多收蜂，第三季则不再发收入。</p>",
        en: "<h3>Adding a bee</h3><p>Same-color zones that share edges form one area. Select an empty bee space (○) there and choose Pollinate. The bee (🐝) stays in that space and cannot move later.</p><p><strong>Cost = one new bee + the number of bees already in that same-color area.</strong> The new bee stays in the garden and the rest return to the supply. Count every bee in the connected area, even across several tiles.</p><table class=\"flower-fields-help-table\"><caption>Cost within one connected area</caption><thead><tr><th scope=\"col\">Bees already there</th><th scope=\"col\">Reserve bees paid</th></tr></thead><tbody><tr><th scope=\"row\">0</th><td>1 bee</td></tr><tr><th scope=\"row\">1</th><td>2 bees</td></tr><tr><th scope=\"row\">2</th><td>3 bees</td></tr></tbody></table><h3>Ordinary and bonus pollination</h3><ul><li>Ordinary pollination takes your whole turn and may use any legal empty bee space in your garden.</li><li>After planting, you may pollinate once as a bonus without taking another turn. Only the new tile is eligible, and you still pay the full cost.</li><li>Choose Skip if you cannot or do not want to pay. The planted tile stays.</li><li>White flowers need no bees and have no bee spaces.</li></ul><h3>Season income</h3><p>After seasons one and two, gain bees equal to visible hives (⬡) minus visible webs (🕸️), with a minimum of zero. Hives on tiles count too. Covering webs and keeping hives visible can increase income, but there is no income after season three.</p>"
      } },
      { id: "seasons", label: { zh: "季节", en: "Seasons" }, html: {
        zh: "<p>一局共三季。单人、双人、三人、四人每季分别有 9、8、12、16 块圆环花田，另有四块小花田和中央两蜂。</p><ol><li>有人拿走最后一块圆环花田后，先完成种植或弃置，以及这块板块的可选授粉，本季才结束。</li><li>第一、二季按“蜜蜂”一章结算收入，大家查看结果并各点一次 Next Round，所有人确认后才继续。</li><li>清走旧市场，重新抽圆环和小花田、放中央两蜂，最后拿圆环花田者的下一位先行动。</li><li>第三季不再补蜂，按最终得分比较胜负，每人点 Confirm result 后才可 Play Again。</li></ol><p>结算时可点 View board 或按 Escape 暂时看花园，再用 Review results 返回，收起窗口不等于确认。</p>",
        en: "<p>Play three seasons. Solo, two-, three- and four-player seasons start with 9, 8, 12 and 16 circle tiles respectively, plus four small tiles and two center bees.</p><ol><li>After someone takes the last circle tile, finish planting or discarding it and resolve any bonus pollination before the season ends.</li><li>After seasons one and two, receive the income described in Bees. Everyone reviews the result and chooses Next Round once. Continue only when all players have confirmed.</li><li>Clear the old market, draw fresh circle and small tiles and add two center bees. The player after the last circle-tile taker goes first.</li><li>After season three there is no income. Compare final scores, and let everyone choose Confirm result before Play Again.</li></ol><p>View board or Escape temporarily hides the review so you can inspect gardens. Review results brings it back. Hiding the review does not confirm it.</p>"
      } },
      { id: "score", label: { zh: "计分", en: "Scoring" }, html: {
        zh: "<h3>先数分区，再看连通花区</h3><p>细浅线隔开的是分区，粗边围住的是整块板块。同色分区共边相连，组成一片花区。一个分区可以跨几格，也可以只有半格，都只数一次，不能拿格子数代替分区数。未被盖住的底图花朵也参与，只看仍可见的连接。</p><table class=\"flower-fields-help-table\"><caption>最终总分的组成</caption><thead><tr><th scope=\"col\">计分项目</th><th scope=\"col\">怎样计算</th></tr></thead><tbody><tr><th scope=\"row\">红、黄、蓝花区</th><td>每色只选得分最高的一片，按分区数 × 蜂数计算，没有蜂就是零分。</td></tr><tr><th scope=\"row\">白花区</th><td>只计最大的一片，每个分区一分。</td></tr><tr><th scope=\"row\">完整行列</th><td>被花朵填满的一整行或一整列各五分，底图花格也算。</td></tr></tbody></table><p class=\"flower-fields-help-example\">例如两片红花区分别是 5 分区 × 1 蜂 = 5 分，以及 3 分区 × 2 蜂 = 6 分，红色只计 6 分，不是 11 分。</p><p>四种颜色与行列奖励相加得到总分。平分时比较剩余储备蜂，仍相同则共享胜利。</p>",
        en: "<h3>Count zones, not squares</h3><p>Fine pale lines separate zones, and thick edges outline tiles. Same-color zones that share edges form an area. A zone can span several squares or just half a square and still counts once. Printed flowers count wherever they remain visible, using only their remaining connections.</p><table class=\"flower-fields-help-table\"><caption>What makes up your final score</caption><thead><tr><th scope=\"col\">Scoring item</th><th scope=\"col\">How it scores</th></tr></thead><tbody><tr><th scope=\"row\">Red, yellow and blue areas</th><td>Count only the most valuable area of each color: zones × bees. An area with no bees scores zero.</td></tr><tr><th scope=\"row\">White area</th><td>Count only the largest area, at one point per zone.</td></tr><tr><th scope=\"row\">Full rows and columns</th><td>Each completely flower-covered row or column scores five points. Printed flowers count too.</td></tr></tbody></table><p class=\"flower-fields-help-example\">If one red area has 5 zones × 1 bee = 5 points and another has 3 zones × 2 bees = 6 points, red scores 6, not 11.</p><p>Add the four color scores and line bonuses. Break ties with remaining reserve bees, and share victory if still tied.</p>"
      } },
      { id: "solo", label: { zh: "单人", en: "Solo" }, html: {
        zh: "<p>单人每季有九块圆环花田，每次你行动前，自动对手先掷三枚结果为零或一的币，按总和处理市场。</p><table class=\"flower-fields-help-table\"><caption>自动对手的行动</caption><thead><tr><th scope=\"col\">币的总和</th><th scope=\"col\">处理方式</th></tr></thead><tbody><tr><th scope=\"row\">0</th><td>从中央箭头起顺时针拿下一块小花田，留下两蜂，没有小花田时按结果 1 处理。</td></tr><tr><th scope=\"row\">1 / 2 / 3</th><td>分别跳过 0 / 1 / 2 块圆环花田，再移除下一块，公库在每块被跳过的板块上放一蜂。</td></tr></tbody></table><p>圆环只剩少量板块时仍继续绕圈数。如果自动对手拿走最后一块，本季立即结束，你不会多获得一回合。</p><h3>终局等级</h3><ul><li>0–50：City Dweller</li><li>51–70：Flower Lover</li><li>71–80：Home Gardener</li><li>81–90：Plantsman</li><li>91–100：Master Gardener</li><li>101 起：Horticulturist</li></ul>",
        en: "<p>Solo seasons have nine circle tiles. Before each of your turns, the automa flips three 0/1 coins and changes the market according to their sum.</p><table class=\"flower-fields-help-table\"><caption>Automa actions</caption><thead><tr><th scope=\"col\">Coin sum</th><th scope=\"col\">What happens</th></tr></thead><tbody><tr><th scope=\"row\">0</th><td>Remove the next small tile clockwise from the center arrow and leave two bees. If no small tile remains, use result 1.</td></tr><tr><th scope=\"row\">1 / 2 / 3</th><td>Skip 0 / 1 / 2 circle tiles respectively, then remove the next tile. The supply leaves one bee on every skipped tile.</td></tr></tbody></table><p>Keep counting around the circle when few tiles remain. If the automa takes the last circle tile, the season ends immediately without an extra player turn.</p><h3>Final ranks</h3><ul><li>0–50: City Dweller</li><li>51–70: Flower Lover</li><li>71–80: Home Gardener</li><li>81–90: Plantsman</li><li>91–100: Master Gardener</li><li>101+: Horticulturist</li></ul>"
      } },
      { id: "edition", label: { zh: "组件说明", en: "Edition" }, html: {
        zh: "<p>本版支持一至四人，使用基础规则与 Original garden set 原创组件集，包括 52 块花田、12 块小花田和原创花园底图。</p><p>这些板块与底图不是实体组件的精确复刻，不含 Flower Mix 宣传扩展。</p>",
        en: "<p>This edition supports one to four players using the base rules and the Original garden set: 52 flower tiles, 12 small tiles and an original garden layout.</p><p>These components are not an exact reproduction of the physical game. The Flower Mix promo is not included.</p>"
      } }
    ]
  };
  HELP.sections.find((section) => section.id === "actions").html.zh += collectExample("取蜂示例", "图中从 SMALL FLOWERS 下已空的小花田位和 FIELD BEES 中央蜂池各选了一蜂，再点 Take 2，一共取得两蜂。");
  HELP.sections.find((section) => section.id === "actions").html.en += collectExample("Collecting example", "Select one bee from the empty space under SMALL FLOWERS and one from FIELD BEES, then choose Take 2 to collect both.");

  function init() {
    const byId = (suffix) => document.getElementById(`flowerFields${suffix}`);
    const panel = byId("Panel");
    if (!panel || panel.dataset.flowerFieldsInitialized) return;
    panel.dataset.flowerFieldsInitialized = "true";
    let view = null;
    let roomId = null;
    let boardPlayer = null;
    let selection = null;
    let preview = null;
    let sources = [];
    let busy = false;
    let requestTimer = null;
    let tipTimer = null;
    let press = null;
    let dragged = false;
    let reviewKey = null;
    let hintCache = null;
    const explanations = {
      season: "There are three seasons. After the last circle tile is fully resolved, everyone reviews the season. Hives minus webs give bee income after seasons one and two only.",
      sun: "The field circle is unfolded clockwise after the sun (☀️). The first tile costs zero bees (🐝). Each skipped tile costs one bee, left on it for a later taker. Taking a tile also collects every bee on it.",
      garden: "Your first planted tile touches the bottom edge. Later tiles share an edge with a previously planted tile, not just a printed flower. You may cover printed flowers, hives or webs, but never another planted tile. Fine pale outlines separate scoring zones, not just grid squares.",
      take_bees: "Collect exactly two bees (🐝) from the central pool or empty small-tile spaces, splitting them across sources if needed. Bees on circle tiles can only be collected by taking that tile.",
      place: "Plant this preview inside the garden without overlap. The server checks the bottom-edge or previously-planted-tile adjacency rule. Red previews are invalid and cannot be committed.",
      rotate: "Rotate the pending tile around its geometric center, then snap it to the grid. The arrow buttons shift one square. R rotates and arrow keys move when no dialog is open.",
      discard: "Discard the pending tile only if no position in any of the four orientations fits. The server verifies every placement.",
      pollinate: "Put one reserve bee on an empty bee space and return extra bees equal to the bees already in that connected same-color area. After planting, the bonus is limited to the new tile.",
      skip: "Decline the optional bee placement on the newly planted tile and finish this turn. No bees are spent.",
      next_round: "Acknowledge this season once. The next season starts only after every player confirms. This button has no extra confirmation.",
      confirm_end: "Acknowledge the detailed final scores. Every player must confirm before Room Control enables Play Again.",
      player: "Select a player's public garden. Names and colored seat markers identify real players. The tab shows reserve bees and live score.",
      cancel: "Cancel only this local selection or preview. A flower tile already taken from the field still has to be planted or discarded legally."
    };
    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({ gameId: GAME_ID, attribute: "data-flower-fields-explain", explanations: explanations,
      root: () => panel, button: byId("ExplainBtn"), bypass: ["#flowerFieldsHelpBtn", "#flowerFieldsExplainBtn", "#flowerFieldsHintBtn", ".obg-hint-dialog", "[data-flower-fields-dock]", "[data-flower-fields-review-open]"] });
    const me = () => view?.players.find((player) => player.player_id === view.you);
    const name = (playerId) => view?.players.find((player) => player.player_id === playerId)?.name || "Automa";
    const can = (kind) => !busy && Boolean(view?.legal_actions?.includes(kind));
    const tip = (text) => `data-flower-fields-tip="${escape(text)}" tabindex="0"`;
    const actionButton = (text, kind, fields = {}, enabled = can(kind), extra = "") => `<button type="button" ${extra} data-flower-fields-action="${escape(JSON.stringify({ type: kind, ...fields }))}" data-flower-fields-explain="${kind}" ${enabled ? "" : "disabled"}>${escape(text)}</button>`;
    const cancelButton = () => '<button type="button" data-flower-fields-cancel data-flower-fields-explain="cancel">Cancel</button>';
    const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: GAME_ID,
      button: byId("HintBtn"),
      onOpen: () => { explain.exit(); help.close(); hideTip(); if (byId("Review").open) byId("Review").close(); },
      render: (lang) => {
        const language = lang === "zh" ? "zh" : "en";
        const connected = !roomId || (socket.connected && (typeof roomSessionReady === "undefined" || roomSessionReady));
        const key = `${roomId}:${view?.version}:${busy}:${connected}:${language}`;
        if (!hintCache || hintCache.key !== key) hintCache = { key, report: window.flowerFieldsHints.build(view, language, { connected, busy }) };
        const report = hintCache.report;
        return `<p class="flower-fields-hint-context">${escape(report.context)}</p>${report.available.length ? `<p class="flower-fields-hint-available"><b>${language === "zh" ? "当前可做：" : "Available: "}</b>${report.available.map(escape).join(" · ")}</p>` : ""}<ol class="flower-fields-hint-list">${report.recommendations.map((entry, index) => `<li data-flower-fields-hint-kind="${escape(entry.kind)}"><div class="flower-fields-hint-heading"><span class="flower-fields-hint-rank" aria-hidden="true">${index + 1}</span><h4>${escape(entry.title)}</h4></div><p>${escape(entry.why)}</p><details class="flower-fields-hint-steps"><summary>${language === "zh" ? "操作步骤" : "Steps"}</summary><p>${escape(entry.next)}</p></details></li>`).join("")}</ol>${report.note ? `<p class="flower-fields-hint-note">${escape(report.note)}</p>` : ""}`;
      },
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };
    function send(action) {
      if (!can(action.type) || (typeof roomSessionReady !== "undefined" && !roomSessionReady)) return;
      busy = true;
      socket.emit("game:action", { action: { ...action, revision: view.revision } });
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { busy = false; render(); }, 8000);
      render();
    }
    function geometry(tile, rotation = 0) {
      let pixels = tile.pixels.map((pixel) => [...pixel]);
      let width = tile.width * 2;
      let height = tile.height * 2;
      for (let index = 0; index < rotation; index += 1) {
        pixels = pixels.map(([column, row, zone]) => [height - 1 - row, column, zone]);
        [width, height] = [height, width];
      }
      return { pixels, width, height };
    }
    function flower(column, row, color, scale = 1) {
      const paint = INK[color];
      return `<g transform="translate(${column} ${row}) scale(${scale})" opacity=".65"><circle cx="-.13" cy="0" r=".12" fill="${paint}"/><circle cx=".13" cy="0" r=".12" fill="${paint}"/><circle cx="0" cy="-.13" r=".12" fill="${paint}"/><circle cx="0" cy=".13" r=".12" fill="${paint}"/><circle r=".075" fill="#faf3d1"/></g>`;
    }
    function zonePaint(pixels, zones, offsetX = 0, offsetY = 0) {
      const lookup = new Map(pixels.map(([column, row, zone]) => [`${column},${row}`, zone]));
      let markup = pixels.map(([column, row, zone]) => `<rect x="${column + offsetX}" y="${row + offsetY}" width="1.01" height="1.01" fill="${PALETTE[zones[zone].color]}"/>`).join("");
      markup += pixels.filter(([column, row]) => (column + row) % 2 === 0).map(([column, row, zone]) => flower(column + offsetX + .52, row + offsetY + .5, zones[zone].color, .82)).join("");
      pixels.forEach(([column, row, zone]) => {
        [[0, -1, 0, 0, 1, 0], [1, 0, 1, 0, 1, 1], [0, 1, 0, 1, 1, 1], [-1, 0, 0, 0, 0, 1]].forEach(([deltaX, deltaY, startX, startY, endX, endY]) => {
          if (lookup.get(`${column + deltaX},${row + deltaY}`) !== zone) markup += `<path d="M${column + offsetX + startX},${row + offsetY + startY}L${column + offsetX + endX},${row + offsetY + endY}" stroke="#fff9df" stroke-width=".055" fill="none"/>`;
        });
      });
      return markup;
    }
    function tileSvg(tile, rotation = 0) {
      const shape = geometry(tile, rotation);
      const zones = Object.fromEntries(tile.zones.map((zone) => [zone.index, zone]));
      let markup = zonePaint(shape.pixels, zones);
      tile.zones.forEach((zone) => {
        if (!zone.bee_space && !zone.hive) return;
        const pixels = shape.pixels.filter((pixel) => pixel[2] === zone.index);
        const anchor = pixels[Math.floor(pixels.length / 2)];
        markup += `<text x="${anchor[0] + .5}" y="${anchor[1] + .55}" text-anchor="middle" dominant-baseline="middle" font-size=".7" fill="#37523c" stroke="#faf5d7" stroke-width=".06" paint-order="stroke">${zone.hive ? "⬡" : "○"}</text>`;
      });
      return `<svg viewBox="-.15 -.15 ${shape.width + .3} ${shape.height + .3}" aria-hidden="true">${markup}</svg>`;
    }
    function tileDescription(entry, cost, small = false) {
      const tile = entry.tile_data;
      const colors = tile.zones.map((zone) => COLOR_NAMES[zone.color]).join(", ");
      return `${tile.id.toUpperCase()}: ${tile.zones.length} distinct zones (${colors}), ${tile.cells.length} garden squares. ${tile.zones.filter((zone) => zone.bee_space).length} bee spaces (○), ${tile.zones.filter((zone) => zone.hive).length} hives (⬡). ${small ? "Leave 2 bees in its small-tile space." : `Pay ${cost} bees to skip earlier tiles and collect ${entry.bees} bees from this tile.`}`;
    }
    function selectedPlayer() {
      return view.players.find((player) => player.player_id === boardPlayer) || me() || view.players[0];
    }
    function isValidPreview() {
      return Boolean(preview && view.placements.some((placement) => placement.x === preview.x && placement.y === preview.y && placement.rotation === preview.rotation));
    }
    function boardSvg(player) {
      const garden = player.garden;
      const zones = Object.fromEntries(garden.zones.map((zone) => [zone.id, zone]));
      let markup = '<rect x="-.22" y="-.22" width="18.44" height="18.44" rx=".3" fill="#58704e"/>';
      for (let row = 0; row < view.size; row += 1) {
        for (let column = 0; column < view.size; column += 1) markup += `<rect x="${column * 2 + .025}" y="${row * 2 + .025}" width="1.95" height="1.95" fill="${(column + row) % 2 ? "#b6c49a" : "#bfcca5"}"/>`;
      }
      markup += zonePaint(garden.pixels, zones);
      garden.symbols.forEach((symbol) => {
        markup += `<text x="${symbol.x * 2 + 1}" y="${symbol.y * 2 + 1.1}" text-anchor="middle" dominant-baseline="middle" font-size="1.05" fill="#667c50" opacity=".75" ${tip(symbol.kind === "hive" ? "Hive (⬡): +1 seasonal bee income while visible. Covering it removes that income." : "Spider web (🕸️): −1 seasonal bee income while visible. Cover it to remove the penalty.")}>${symbol.kind === "hive" ? "⬡" : "🕸"}</text>`;
      });
      player.placed.forEach((placed) => {
        const cells = garden.occupied.filter(([column, row]) => {
          const zone = garden.pixels.find(([pixelX, pixelY]) => Math.floor(pixelX / 2) === column && Math.floor(pixelY / 2) === row);
          return zone && zones[zone[2]]?.tile === placed.tile;
        });
        const occupied = new Set(cells.map((cell) => cell.join(",")));
        cells.forEach(([column, row]) => {
          [[0, -1, 0, 0, 2, 0], [1, 0, 2, 0, 2, 2], [0, 1, 0, 2, 2, 2], [-1, 0, 0, 0, 0, 2]].forEach(([deltaX, deltaY, startX, startY, endX, endY]) => {
            if (!occupied.has(`${column + deltaX},${row + deltaY}`)) markup += `<path d="M${column * 2 + startX},${row * 2 + startY}L${column * 2 + endX},${row * 2 + endY}" stroke="#4f6448" stroke-width=".09" fill="none"/>`;
          });
        });
      });
      garden.zones.forEach((zone) => {
        if (!zone.hive && !zone.bee_space) return;
        const [column, row] = zone.anchor;
        if (zone.hive) markup += `<text x="${column}" y="${row + .1}" text-anchor="middle" dominant-baseline="middle" font-size=".85" fill="#36563a" stroke="#f4f0d4" stroke-width=".06" paint-order="stroke" ${tip("Hive (⬡): this planted zone adds one bee to income after seasons one and two.")}>⬡</text>`;
        if (zone.bee_space) markup += zone.bee
          ? `<text x="${column}" y="${row + .1}" text-anchor="middle" dominant-baseline="middle" font-size=".95" ${tip(`${COLOR_NAMES[zone.color]} bee (🐝): multiplies the scoring zones in its connected area and cannot be moved.`)}>🐝</text>`
          : `<circle cx="${column}" cy="${row}" r=".34" fill="#fff7d288" stroke="#fff9df" stroke-width=".08" ${tip("Empty bee space (○): pollinate this zone on your turn or immediately after planting this tile.")}/>`;
      });
      if (view.stage === "place" && player.player_id === view.you && view.active_player === view.you) {
        const anchors = new Set(view.placements.map((placement) => `${placement.x},${placement.y}`));
        anchors.forEach((anchor) => {
          const [column, row] = anchor.split(",").map(Number);
          markup += `<circle cx="${column * 2 + 1}" cy="${row * 2 + 1}" r=".11" fill="#386a4d"/>`;
        });
        if (preview) {
          const shape = geometry(view.pending, preview.rotation);
          const tileZones = Object.fromEntries(view.pending.zones.map((zone) => [zone.index, zone]));
          markup += `<g opacity=".8" pointer-events="none">${zonePaint(shape.pixels, tileZones, preview.x * 2, preview.y * 2)}</g>`;
          const color = isValidPreview() ? "#226348" : "#b7433f";
          const cells = new Set(shape.pixels.map(([column, row]) => `${Math.floor(column / 2)},${Math.floor(row / 2)}`));
          cells.forEach((cell) => {
            const [column, row] = cell.split(",").map(Number);
            markup += `<rect x="${(column + preview.x) * 2 + .08}" y="${(row + preview.y) * 2 + .08}" width="1.84" height="1.84" fill="${isValidPreview() ? "#77b38c30" : "#df6d5b60"}" stroke="${color}" stroke-width=".09" stroke-dasharray=".17 .1" pointer-events="none"/>`;
          });
        }
        for (let row = 0; row < view.size; row += 1) {
          for (let column = 0; column < view.size; column += 1) markup += `<rect class="flower-fields-cell-hit" data-flower-fields-cell="${column},${row}" x="${column * 2}" y="${row * 2}" width="2" height="2" fill="transparent"/>`;
        }
      }
      if (player.player_id === view.you) view.bee_options.forEach((option) => {
        const zone = zones[option.zone];
        if (!zone) return;
        const key = `bee-${option.zone}`;
        explanations[key] = `${COLOR_NAMES[option.color]} area: ${option.count} zones. Pollinating costs ${option.cost} bees, including the bee placed. ${option.affordable ? "Choose this empty bee space." : "You do not have enough reserve bees."}`;
        const [column, row] = zone.anchor;
        markup += `<circle data-flower-fields-zone="${escape(option.zone)}" data-flower-fields-explain="${key}" cx="${column}" cy="${row}" r=".65" fill="${selection?.zone === option.zone ? "#fff3a5a0" : "transparent"}" stroke="${option.affordable ? "#2e704c" : "#9f6f57"}" stroke-width=".1" stroke-dasharray=".14 .09" role="button" tabindex="0" aria-label="Pollinate ${option.color}, cost ${option.cost} bees" aria-disabled="${!option.affordable || !can("pollinate")}"/>`;
      });
      return `<svg viewBox="-.3 -.3 18.6 18.6" role="img" aria-label="${escape(player.name)}'s garden, ${player.score.total} points">${markup}</svg>`;
    }
    function renderGarden() {
      const player = selectedPlayer();
      byId("GardenTitle").textContent = player.player_id === view.you ? "YOUR GARDEN" : `${player.name}'s garden`;
      byId("GardenStats").innerHTML = `<span ${tip(`Reserve bees (🐝): ${player.reserve}. Visible hives (⬡): ${player.score.hives}. Webs (🕸️): ${player.score.webs}. Season income: ${player.score.income}.`)}>🐝 ${player.reserve} · ⬡ ${player.score.hives} − 🕸 ${player.score.webs}</span>`;
      byId("Board").innerHTML = boardSvg(player);
      byId("Scores").innerHTML = Object.entries(player.score.best).map(([color, area]) => {
        const text = `${COLOR_NAMES[color]}: ${area.count} zones${color === "white" ? "" : ` × ${area.bees} bees`} = ${area.points} points. Only the best area of this color counts.`;
        explanations[`score-${color}`] = text;
        return `<div class="flower-fields-score-item" style="--flower-fields-score-color:${INK[color]}" ${tip(text)} data-flower-fields-explain="score-${color}"><b>${area.points}</b><span>${COLOR_NAMES[color]}</span></div>`;
      }).join("") + `<div class="flower-fields-score-item" style="--flower-fields-score-color:#718b52" ${tip(`${player.score.rows.length} full rows + ${player.score.columns.length} full columns × 5 = ${player.score.line_points} points.`)}><b>${player.score.line_points}</b><span>Lines</span></div>`;
      let controls = "";
      if (view.pending && player.player_id === view.you && view.active_player === view.you) {
        controls = `<div class="flower-fields-pending-caption">${tileSvg(view.pending, preview?.rotation || 0)}<span>Plant ${view.pending.id.toUpperCase()}${player.placed.length ? "" : " · Touch the bottom edge"}</span></div>`;
        if (can("discard")) controls += `<div class="flower-fields-inline"><span>No position fits.</span>${actionButton("Discard", "discard")}</div>`;
        else controls += `<div class="flower-fields-controls">${[["←", -1, 0], ["↑", 0, -1], ["↓", 0, 1], ["→", 1, 0]].map(([label, column, row]) => `<button type="button" data-flower-fields-move="${column},${row}" data-flower-fields-explain="rotate" ${busy ? "disabled" : ""} aria-label="Move ${label}">${label}</button>`).join("")}<button type="button" data-flower-fields-rotate="-1" data-flower-fields-explain="rotate" ${busy ? "disabled" : ""} aria-label="Rotate left">↶</button><button type="button" data-flower-fields-rotate="1" data-flower-fields-explain="rotate" ${busy ? "disabled" : ""} aria-label="Rotate right">↷</button>${actionButton("Place", "place", preview || {}, can("place") && isValidPreview(), 'class="flower-fields-primary"')}${cancelButton()}</div><p class="flower-fields-placement-message ${preview && !isValidPreview() ? "flower-fields-invalid" : ""}">${!preview ? "Tap a garden square to preview." : isValidPreview() ? "Ready to plant." : "Cannot plant here. Move or rotate the tile."}</p>`;
      } else if (selection?.zone && player.player_id === view.you) {
        const option = view.bee_options.find((entry) => entry.zone === selection.zone);
        if (option) controls = `<div class="flower-fields-inline"><span>${COLOR_NAMES[option.color]} · ${option.count} zones · Pay ${option.cost} 🐝</span>${actionButton("Pollinate", "pollinate", { zone: option.zone }, can("pollinate") && option.affordable, 'class="flower-fields-primary"')}${cancelButton()}</div>`;
      }
      if (view.stage === "bonus_bee" && player.player_id === view.you && view.active_player === view.you) controls += `<div class="flower-fields-inline"><span>Optional bee on the new tile</span>${actionButton("Skip", "skip")}</div>`;
      byId("Planting").innerHTML = controls;
    }
    function tileCard(entry, index, small = false) {
      const cost = small ? 2 : index;
      const key = `${small ? "small" : "tile"}-${entry.tile}`;
      explanations[key] = tileDescription(entry, cost, small);
      const selected = selection?.type === (small ? "take_small" : "take_tile") && (small ? selection.slot === index : selection.tile === entry.tile);
      const kind = small ? "take_small" : "take_tile";
      const enabled = can(kind) && me()?.reserve >= cost;
      return `<button type="button" class="flower-fields-tile ${selected ? "flower-fields-selected" : ""}" data-flower-fields-pick="${small ? `small:${index}` : entry.tile}" data-flower-fields-explain="${key}" aria-pressed="${selected}" aria-label="${escape(`${entry.tile.toUpperCase()}, cost ${cost} bees${small ? "" : `, collect ${entry.bees}`}`)}" ${enabled ? "" : "disabled"}><span class="flower-fields-tile-top"><b>${small ? "SMALL" : index === 0 ? "NEXT" : `+${index}`}</b><span>${entry.tile.toUpperCase()}</span></span>${tileSvg(entry.tile_data)}<span class="flower-fields-tile-bottom"><span class="flower-fields-cost">${cost ? `${cost} 🐝` : "Free"}</span><span>${!small && entry.bees ? `+${entry.bees} 🐝` : `${entry.tile_data.zones.length} zones`}</span></span></button>`;
    }
    function sourceButton(index, count, center = false) {
      const selected = sources.filter((source) => source === index).length;
      const enabled = can("take_bees") && count > 0;
      return `<button type="button" class="flower-fields-bee-source ${selected ? "flower-fields-selected" : ""}" data-flower-fields-source="${index}" data-flower-fields-explain="take_bees" ${enabled ? "" : "disabled"} aria-label="${center ? "Central" : "Small tile"} bee pool, ${count} bees${selected ? `, ${selected} selected` : ""}">${center ? "FIELD BEES · " : ""}🐝 ${count}${selected ? ` · ${selected} selected` : ""}</button>`;
    }
    function renderMarket() {
      byId("RingCount").textContent = `${view.ring.length} remaining`;
      byId("Market").innerHTML = view.ring.map((entry, index) => tileCard(entry, index)).join("") || '<span class="flower-fields-automa">The field is empty.</span>';
      byId("Small").innerHTML = view.small.map((entry, index) => entry.tile ? tileCard(entry, index, true) : sourceButton(index + 1, entry.bees)).join("");
      let confirm = "";
      if (selection?.type === "take_tile" || selection?.type === "take_small") {
        const entry = selection.type === "take_tile" ? view.ring.find((entry) => entry.tile === selection.tile) : view.small[selection.slot];
        if (entry?.tile) {
          const cost = selection.type === "take_small" ? 2 : view.ring.indexOf(entry);
          confirm = `<div class="flower-fields-inline"><span>${entry.tile.toUpperCase()} · Pay ${cost} 🐝</span>${actionButton("Take", selection.type, selection.type === "take_tile" ? { tile: selection.tile } : { slot: selection.slot }, can(selection.type) && me()?.reserve >= cost, 'class="flower-fields-primary"')}${cancelButton()}</div>`;
        }
      }
      byId("MarketConfirm").innerHTML = confirm;
      byId("BeePool").innerHTML = sourceButton(0, view.center, true) + (sources.length ? `<div class="flower-fields-inline"><span>${sources.length} of 2 bees selected</span>${actionButton("Take 2", "take_bees", { sources }, sources.length === 2 && can("take_bees"), 'class="flower-fields-primary"')}${cancelButton()}</div>` : "");
      byId("Automa").textContent = view.players.length === 1 && view.last_solo ? view.last_solo.text : "";
    }
    function renderPlayers() {
      byId("Players").style.setProperty("--flower-fields-players", view.players.length);
      byId("Players").innerHTML = view.players.map((player, index) => `<button type="button" role="tab" class="flower-fields-player-tab ${view.active_player === player.player_id ? "flower-fields-is-turn" : ""}" aria-selected="${selectedPlayer().player_id === player.player_id}" data-flower-fields-player="${escape(player.player_id)}" data-flower-fields-explain="player" title="${escape(player.name)}"><span class="flower-fields-player-dot" style="--flower-fields-player:${PLAYER_COLORS[index]}"></span><span class="flower-fields-player-name">${escape(player.name)}</span><small>🐝 ${player.reserve} · ${player.score.total} pt</small></button>`).join("");
    }
    function isReview() { return ["season_review", "final_review", "game_over"].includes(view?.stage); }
    function reviewHTML() {
      const final = view.season === 3;
      const last = view.history[view.history.length - 1];
      let markup = final && view.solo_level ? `<p>${escape(view.solo_level)}</p>` : "";
      markup += view.players.map((player) => {
        const score = player.score;
        const income = last?.income[player.player_id];
        return `<section class="flower-fields-review-card ${player.player_id === view.you ? "flower-fields-self" : ""}"><h4>${view.winners.includes(player.player_id) ? "🏆 " : ""}${escape(player.name)}${player.ready ? " · Confirmed" : ""}</h4><div class="flower-fields-review-colors">${Object.entries(score.best).map(([color, area]) => `<div class="flower-fields-review-color" style="--flower-fields-score-color:${INK[color]}">${COLOR_NAMES[color]}<strong>${area.points}</strong>${area.count}${color === "white" ? " zones" : ` × ${area.bees} 🐝`}</div>`).join("")}</div><div class="flower-fields-review-total"><span>${score.rows.length} rows + ${score.columns.length} columns × 5 = ${score.line_points}<br>Reserve: ${player.reserve} 🐝${!final && income ? `<br>Income: ${income.hives} hives − ${income.webs} webs = +${income.received} 🐝` : ""}</span><b>${score.total} points</b></div></section>`;
      }).join("");
      if (!final && last) markup += `<details><summary>Season plantings</summary><div class="flower-fields-review-moves">${last.moves.map((entry) => `<p>${escape(name(entry.player_id))}: ${entry.discarded ? "discarded" : "planted"} ${entry.tile.toUpperCase()}</p>`).join("")}</div></details>`;
      return markup;
    }
    function renderReview() {
      const dialog = byId("Review");
      if (!isReview()) { if (dialog.open) dialog.close(); byId("ReviewDock").innerHTML = ""; reviewKey = null; return; }
      const final = view.season === 3;
      byId("ReviewTitle").textContent = final ? "Your garden, in full bloom" : `Season ${view.season} · Garden income`;
      byId("ReviewBody").innerHTML = reviewHTML();
      byId("ReviewActions").innerHTML = `<span>${view.ready.length} / ${view.players.length} confirmed${view.game_over ? " · Play Again in Room Control" : ""}</span>${actionButton(final ? "Confirm result" : "Next Round", final ? "confirm_end" : "next_round", {}, can(final ? "confirm_end" : "next_round"), 'class="flower-fields-primary"')}`;
      byId("ReviewDock").innerHTML = `<div class="flower-fields-review-dock"><span>${view.game_over ? "Final results confirmed" : `${final ? "Final" : "Season"} review · ${view.ready.length}/${view.players.length} confirmed`}</span><button type="button" data-flower-fields-review-open>Review results</button></div>`;
      const key = `${roomId}:${view.season}`;
      if (reviewKey !== key) { reviewKey = key; hintWidget.close(); if (!dialog.open) dialog.showModal(); }
    }
    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      byId("Season").textContent = `SEASON ${view.season} OF 3`;
      const status = busy ? "Sending…" : can("place") ? "Plant your flower tile" : can("pollinate") && view.stage === "bonus_bee" ? "Optional pollination" : can("take_tile") ? "Your turn · Let it bloom" : view.active_player ? `${name(view.active_player)} is gardening` : isReview() ? "Review the garden" : "Waiting";
      byId("Status").textContent = status;
      byId("Season").setAttribute("data-flower-fields-tip", `Season ${view.season} of three. ${view.edition}.`);
      renderPlayers();
      renderGarden();
      renderMarket();
      renderReview();
      byId("Journal").innerHTML = view.journal.slice(-60).map((entry) => `<p><b>${escape(name(entry.player_id))}</b> · ${escape(entry.text)}</p>`).join("") || "No flowers planted yet.";
      explain.refresh();
      hintWidget.refresh();
    }
    function hideTip() { clearTimeout(tipTimer); byId("Tooltip").classList.add("hidden"); }
    function showTip(node) {
      const tooltip = byId("Tooltip");
      tooltip.textContent = node.dataset.flowerFieldsTip;
      tooltip.classList.remove("hidden");
      const bounds = node.getBoundingClientRect();
      tooltip.style.left = `${Math.max(12, Math.min(window.innerWidth - tooltip.offsetWidth - 12, bounds.left))}px`;
      tooltip.style.top = `${Math.max(12, Math.min(window.innerHeight - tooltip.offsetHeight - 12, bounds.bottom + 6))}px`;
      clearTimeout(tipTimer);
      tipTimer = setTimeout(hideTip, 3000);
    }
    function changePreview(deltaX, deltaY, spin = 0) {
      if (!can("place") || selectedPlayer().player_id !== view.you) return;
      if (!preview) preview = { ...(view.placements[0] || { x: 0, y: view.size - 1, rotation: 0 }) };
      const oldShape = geometry(view.pending, preview.rotation);
      const centerX = preview.x + oldShape.pixels.reduce((sum, pixel) => sum + (pixel[0] + .5) / 2, 0) / oldShape.pixels.length;
      const centerY = preview.y + oldShape.pixels.reduce((sum, pixel) => sum + (pixel[1] + .5) / 2, 0) / oldShape.pixels.length;
      preview.rotation = (preview.rotation + spin + 4) % 4;
      const shape = geometry(view.pending, preview.rotation);
      const offsetX = shape.pixels.reduce((sum, pixel) => sum + (pixel[0] + .5) / 2, 0) / shape.pixels.length;
      const offsetY = shape.pixels.reduce((sum, pixel) => sum + (pixel[1] + .5) / 2, 0) / shape.pixels.length;
      preview.x = Math.max(0, Math.min(view.size - shape.width / 2, Math.round(centerX - offsetX) + deltaX));
      preview.y = Math.max(0, Math.min(view.size - shape.height / 2, Math.round(centerY - offsetY) + deltaY));
      renderGarden();
      explain.refresh();
    }
    function resetSelection() { selection = null; sources = []; preview = null; hideTip(); }
    function renderState(data) {
      if (data?.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState?.room_id && currentRoomState.room_id !== data.room_id) return;
      if (view && roomId === data.room_id && data.view.version < view.version) return;
      const changed = !view || roomId !== data.room_id || view.revision !== data.view.revision;
      if (roomId !== data.room_id) { boardPlayer = null; reviewKey = null; }
      roomId = data.room_id;
      view = data.view;
      if (changed) {
        resetSelection();
        if (view.active_player === view.you && ["place", "bonus_bee"].includes(view.stage)) boardPlayer = view.you;
      }
      if (!view.players.some((player) => player.player_id === boardPlayer)) boardPlayer = me()?.player_id || view.players[0].player_id;
      busy = false;
      clearTimeout(requestTimer);
      render();
    }
    function syncRoom(room) {
      if (room?.game_type !== GAME_ID || room.status === "lobby" || roomId !== room.room_id) {
        view = null;
        resetSelection();
        boardPlayer = null;
        reviewKey = null;
        busy = false;
        clearTimeout(requestTimer);
        if (byId("Review").open) byId("Review").close();
        help.close();
        hintWidget.close();
        hintCache = null;
        explain.exit();
        byId("Lobby").classList.remove("hidden");
        byId("Table").classList.add("hidden");
      }
      roomId = room?.game_type === GAME_ID ? room.room_id : null;
    }
    panel.addEventListener("pointerdown", (event) => { press = { x: event.clientX, y: event.clientY }; dragged = false; });
    window.addEventListener("pointermove", (event) => { if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 9) dragged = true; });
    window.addEventListener("pointerup", () => { press = null; });
    window.addEventListener("pointercancel", () => { dragged = true; press = null; });
    panel.addEventListener("click", (event) => {
      if (dragged) { dragged = false; return; }
      const target = event.target;
      if (target.closest("[data-flower-fields-dock]")) { byId("Review").close(); return; }
      if (target.closest("[data-flower-fields-review-open]")) { if (!byId("Review").open) byId("Review").showModal(); return; }
      if (target.closest("[data-flower-fields-cancel]")) { resetSelection(); render(); return; }
      const action = target.closest("[data-flower-fields-action]");
      if (action && !action.disabled) { send(JSON.parse(action.dataset.flowerFieldsAction)); return; }
      const player = target.closest("[data-flower-fields-player]");
      if (player) { boardPlayer = player.dataset.flowerFieldsPlayer; resetSelection(); render(); return; }
      const pick = target.closest("[data-flower-fields-pick]");
      if (pick && !pick.disabled) {
        const value = pick.dataset.flowerFieldsPick;
        sources = [];
        selection = value.startsWith("small:") ? { type: "take_small", slot: Number(value.split(":")[1]) } : { type: "take_tile", tile: value };
        render(); return;
      }
      const cell = target.closest("[data-flower-fields-cell]");
      if (cell && can("place")) {
        const [column, row] = cell.dataset.flowerFieldsCell.split(",").map(Number);
        const rotation = preview?.rotation || 0;
        const fitting = view.placements.find((placement) => placement.x === column && placement.y === row && placement.rotation === rotation)
          || view.placements.find((placement) => placement.x === column && placement.y === row);
        preview = fitting ? { ...fitting } : { x: column, y: row, rotation };
        const shape = geometry(view.pending, preview.rotation);
        preview.x = Math.min(preview.x, view.size - shape.width / 2);
        preview.y = Math.min(preview.y, view.size - shape.height / 2);
        renderGarden(); explain.refresh(); return;
      }
      const move = target.closest("[data-flower-fields-move]");
      if (move) { changePreview(...move.dataset.flowerFieldsMove.split(",").map(Number)); return; }
      const rotate = target.closest("[data-flower-fields-rotate]");
      if (rotate) { changePreview(0, 0, Number(rotate.dataset.flowerFieldsRotate)); return; }
      const zone = target.closest("[data-flower-fields-zone]");
      if (zone && zone.getAttribute("aria-disabled") !== "true" && can("pollinate")) { selection = { zone: zone.dataset.flowerFieldsZone }; sources = []; render(); return; }
      const source = target.closest("[data-flower-fields-source]");
      if (source && !source.disabled && can("take_bees")) {
        const index = Number(source.dataset.flowerFieldsSource);
        const available = index ? view.small[index - 1].bees : view.center;
        const selected = sources.filter((value) => value === index).length;
        if (sources.length === 2 || selected >= available) sources = [];
        sources.push(index); selection = null; render(); return;
      }
      const tooltip = target.closest("[data-flower-fields-tip]");
      if (tooltip && !tooltip.closest("button")) { showTip(tooltip); return; }
      if (!target.closest("button, summary, details, .flower-fields-planting, dialog")) { resetSelection(); render(); }
    });
    panel.addEventListener("pointerover", (event) => { const node = event.target.closest("[data-flower-fields-tip]"); if (event.pointerType === "mouse" && node && !node.closest("button")) showTip(node); });
    panel.addEventListener("pointerout", (event) => { if (event.target.closest("[data-flower-fields-tip]")) hideTip(); });
    panel.addEventListener("focusin", (event) => { if (event.target.matches("[data-flower-fields-tip]")) showTip(event.target); });
    panel.addEventListener("keydown", (event) => {
      if (event.target.matches("[data-flower-fields-zone]") && ["Enter", " "].includes(event.key)) { event.preventDefault(); event.target.dispatchEvent(new MouseEvent("click", { bubbles: true })); }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && hintWidget.isOpen()) return;
      if (event.key === "Escape") { hideTip(); if (view && (preview || selection || sources.length)) { resetSelection(); render(); } return; }
      if (!view || panel.classList.contains("hidden") || document.querySelector("dialog[open]") || document.body.classList.contains("obg-explaining") || event.target.matches("input, textarea, select")) return;
      const changes = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], r: [0, 0, 1], R: [0, 0, -1] };
      if (changes[event.key] && can("place")) { event.preventDefault(); changePreview(...changes[event.key]); }
    });
    byId("Review").addEventListener("cancel", (event) => { event.preventDefault(); byId("Review").close(); });
    byId("HintBtn").addEventListener("click", () => hintWidget.open());
    socket.on("disconnect", () => hintWidget.refresh());
    byId("HelpBtn").addEventListener("click", () => { hintWidget.close(); help.open(); });
    byId("ExplainBtn").addEventListener("click", () => { hintWidget.close(); explain.toggle(); });
    window.addEventListener("resize", hideTip);
    window.addEventListener("scroll", hideTip, true);
    window.showFlowerFieldsHeaderActions = (visible) => {
      byId("HeaderActions").style.display = visible ? "flex" : "none";
      byId("HintBtn").hidden = !visible;
      byId("HelpBtn").hidden = !visible;
      byId("ExplainBtn").hidden = !visible;
      byId("HelpBtn").classList.toggle("hidden", !visible);
      byId("HintBtn").classList.toggle("hidden", !visible);
      byId("ExplainBtn").classList.toggle("hidden", !visible);
      if (!visible) { hintWidget.close(); help.close(); explain.exit(); hideTip(); if (byId("Review").open) byId("Review").close(); }
    };
    window.renderFlowerFieldsGameState = renderState;
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => { if (busy) { busy = false; clearTimeout(requestTimer); render(); } });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined" && currentRoomState?.status !== "lobby" && lastGameStatePayload?.room_id === currentRoomState?.room_id) renderState(lastGameStatePayload);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
