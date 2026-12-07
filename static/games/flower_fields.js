(function () {
  "use strict";
  const GAME_ID = "flower_fields";
  const PALETTE = { red: "#d77d78", yellow: "#e8c66c", blue: "#7da7b8", white: "#f0efd5" };
  const INK = { red: "#a3484e", yellow: "#b5862f", blue: "#40738f", white: "#7b946a" };
  const PLAYER_COLORS = ["#487c63", "#be6f71", "#6986b3", "#bd9342"];
  const COLOR_NAMES = { red: "Red", yellow: "Yellow", blue: "Blue", white: "White" };
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "花田筑梦 · Flower Fields", en: "Flower Fields" },
    basic: {
      win: { zh: "三季结束后，每色只计最有价值的一片花区，加上完整行列奖励，总分最高者获胜。", en: "After three seasons, score the best area of each color plus complete rows and columns, and win with the highest total." },
      turn: { zh: "每回合选择拿一块花田并立即放置、买一块小花田、从中央取两只蜜蜂(🐝)，或给花区放一只蜜蜂。", en: "Each turn, take and plant a flower tile, buy a small tile, collect two bees (🐝) from the field, or pollinate a flower area." },
      key: { zh: "连成大花区并用蜜蜂授粉，同时平衡跳板成本、蜂巢收入与花园中的空隙。", en: "Connect flower zones and pollinate them while balancing tile-skipping costs, hive income and gaps in your garden." }
    },
    sections: [
      { id: "actions", label: { zh: "四种行动", en: "Actions" }, html: {
        zh: "<p>太阳(☀️)之后按顺时针排列。第一个圆环板块免费，每跳过一块要从储备放一只蜜蜂(🐝)在上面。拿走目标板块时同时获得上面的所有蜂，太阳移到目标的位置。界面把圆环按该顺序展开，下一块始终排第一。</p><p>中央小花田固定花两蜂，蜂留在空出的位置。取蜂行动必须取两蜂，可以从中央蜂池和已空的小花田位任意组合，不能取圆环板块上的蜂。点击同一来源可连续选择，选择两只后点 Take 2。</p><p>普通授粉占用一整个回合。刚放置有蜂位的板块后，可额外给该块的一个空蜂位授粉一次，仍须支付通常成本，也可以点 Skip。</p>",
        en: "<p>Tiles are ordered clockwise after the sun (☀️). The first is free. Leave one bee (🐝) on every tile you skip, then collect your chosen tile and all bees on it. The sun moves to that position. The interface unfolds this circle in order, so the next tile is always first.</p><p>A small tile costs two bees, left on its empty field space. A collect-bees action takes exactly two from any combination of the center and empty small-tile spaces, never from circle tiles. Tap one source twice if needed, then choose Take 2.</p><p>Ordinary pollination takes a full turn. Immediately after planting a tile with an empty bee space, you may pollinate one space on that tile as a bonus, still paying its normal cost, or choose Skip.</p>"
      } },
      { id: "garden", label: { zh: "种植与授粉", en: "Planting" }, html: {
        zh: "<p>第一块必须接触花园底边。以后必须与已放板块边接，底图花朵不算已放板块，角接不算。板块不能叠放或越界，但可以遮住任何底图。颜色不必相同。点花园预览位置，用方向按钮或方向键移动，用旋转按钮或 R 旋转，然后原地 Place。旋转围绕几何中心，吸附格点。</p><p>只有无论怎样旋转和移动都放不下时，才能 Discard。服务端会检查所有位置。板块选取后不能撤回到市场。</p><p>点空蜂位(○)选择授粉。总成本是放入的蜂本体一只，加上该同色连通花区已经有的蜂数。新增蜂留在花区，额外蜂回公库。合并花区会影响之后成本。已放蜂不能移动，白花不需要蜂。</p>",
        en: "<p>Your first tile must touch the bottom edge. Later tiles must share an edge with a previously placed tile, not just a printed flower or a corner. Stay inside the garden without overlapping placed tiles. Any printed spaces may be covered, and adjacent colors need not match. Tap a garden position, move with arrows or arrow keys, rotate with the buttons or R, then Place. Rotation uses the geometric center with grid snapping.</p><p>Discard is available only if no orientation or position fits. The server checks them all. A tile already taken from the field cannot be returned.</p><p>Tap an empty bee space (○) to pollinate. Pay one bee to put there plus one extra bee for each bee already in the connected area of that color. The extra bees return to the supply. Joining areas affects future costs. Placed bees cannot move, and white flowers do not need bees.</p>"
      } },
      { id: "seasons", label: { zh: "季节", en: "Seasons" }, html: {
        zh: "<p>每人开局五蜂。双人、三人、四人每季分别有 8、12、16 块圆环板块，另有四块小花田和中央两蜂。圆环最后一块种下或弃掉，并处理可选蜂位后，季节才结束。最后取圆环板块者的下一位是下季先手。</p><p>第一、二季结束，获得可见蜂巢(⬡)数减可见蛛网(🕸️)数的蜂，最低为零。覆盖蜂巢会减少收入，覆盖蛛网会增加收入。第三季不发收入。未用的小花田和中央蜂清走，新季重新抽板。</p><p>每季结算停下让所有玩家查看并点 Next Round。终局也要每人 Confirm result，才可在 Room Control 使用 Play Again。View board 或 Escape 暂收结算窗，Review results 可重新打开。</p>",
        en: "<p>Start with five bees each. With two, three or four players, each season has 8, 12 or 16 circle tiles, four small tiles and two center bees. The season ends only after the last circle tile is planted or discarded and its optional bee placement is resolved. The player after the last circle-tile taker starts the next season.</p><p>After seasons one and two, gain bees equal to visible hives (⬡) minus visible spider webs (🕸️), with a minimum of zero. Covering a hive lowers income, while covering a web increases it. There is no income after season three. Clear unused small tiles and field bees before drawing the next season.</p><p>Everyone reviews each season and chooses Next Round. Everyone also chooses Confirm result before Room Control allows Play Again. View board or Escape docks the review, and Review results opens it again.</p>"
      } },
      { id: "score", label: { zh: "计分", en: "Scoring" }, html: {
        zh: "<p>每块板块由若干分区组成，细浅边线表示不同分区，粗边表示板块边界。同一个分区可能跨两格，也可能只有半格，不能按格子数计分。相同颜色边接的分区连成花区。未被覆盖的底图分区也参与计分，覆盖后只计算仍可见部分。</p><p>红花(🌺)、黄花(🌼)、蓝花(✿)各自只计得分最高的一片花区，得分等于分区数乘蜂数，没有蜂就是零分。白花(❀)只计最大花区，每分区一分。连通区跨板块时，相邻的不同分区仍分别计数。</p><p>花朵填满的每一行或列各得五分，底图花格也算填入。总分相同时，储备蜂多者胜，仍相同则共享胜利。花园下方实时显示四色与行列得分，悬停或点击可看公式。</p>",
        en: "<p>A tile contains several zones. Fine pale lines separate zones, while thicker lines outline tiles. One zone may cover two squares or only half a square, so do not count grid squares. Touching zones of the same color form an area. Uncovered printed zones also count, using only their visible parts.</p><p>For red flowers (🌺), yellow flowers (🌼) and blue flowers (✿), score only the most valuable area of each color as zones times bees. No bees means zero points. For white flowers (❀), score only the largest area at one point per zone. Distinct zones still count separately when joined across tiles.</p><p>Each full flower-covered row or column scores five points, including printed flowers. Ties go to the player with more reserve bees, then share the win. The live score strip shows each color and line bonus, with formulas on hover or tap.</p>"
      } },
      { id: "solo", label: { zh: "单人", en: "Solo" }, html: {
        zh: "<p>单人每季放九块圆环板块，每次你的回合前，自动对手先掷三枚零或一的币。总和零时按中央顺时针箭头拿下一块小花田，并留下两蜂，没有小花田时改为总和一。总和一、二、三时，分别跳过零、一、两块圆环板块再移除下一块，公库在跳过板块上各放一蜂。圆环板块较少时继续绕圈移动。</p><p>自动对手取走最后圆环板块时，立即结束本季，不多给玩家一回合。最终 0–50 分为 City Dweller，51–70 为 Flower Lover，71–80 为 Home Gardener，81–90 为 Plantsman，91–100 为 Master Gardener，101 分起为 Horticulturist。</p>",
        en: "<p>Solo seasons start with nine circle tiles. Before each of your turns, the automa flips three 0/1 coins. A sum of zero removes the next small tile clockwise from the field arrow and leaves two bees, falling back to result one when none remain. Sums one, two and three skip zero, one and two circle tiles, then remove the next. The supply leaves a bee on each skipped tile. With few tiles left, continue around the circle.</p><p>If the automa removes the last circle tile, the season ends immediately without an extra player turn. Final ranks are City Dweller at 0–50, Flower Lover at 51–70, Home Gardener at 71–80, Plantsman at 81–90, Master Gardener at 91–100 and Horticulturist at 101 or more.</p>"
      } },
      { id: "edition", label: { zh: "组件说明", en: "Edition" }, html: {
        zh: "<p>本地版按官方基础规则实现，支持一至四人和专用策略机器人。规则书不提供完整板块和底图数据，因此采用明确标注的 Original garden set：52 块花田、12 块小花田和一套原创花园底图，并非实体组件的精确复刻。支持半格分区、跨格分区以及遮盖底图。不含 Flower Mix 宣传扩展。界面全部自行绘制，未使用商业美术素材。</p>",
        en: "<p>This local edition follows the official base gameplay for one to four players and includes purpose-built strategy bots. The rulebook does not provide a complete tile and garden inventory, so this edition uses the explicitly labeled Original garden set: 52 flower tiles, 12 small tiles and an original printed garden layout, not an exact reproduction of the physical components. Half-square zones, multi-square zones and covering printed areas are supported. The Flower Mix promo is not included. All interface artwork is original.</p>"
      } }
    ]
  };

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
      root: () => panel, button: byId("ExplainBtn"), bypass: ["#flowerFieldsHelpBtn", "#flowerFieldsExplainBtn", "#flowerFieldsHintBtn", "#flowerFieldsHintDialog", "[data-flower-fields-dock]", "[data-flower-fields-review-open]"] });
    const me = () => view?.players.find((player) => player.player_id === view.you);
    const name = (playerId) => view?.players.find((player) => player.player_id === playerId)?.name || "Automa";
    const can = (kind) => !busy && Boolean(view?.legal_actions?.includes(kind));
    const tip = (text) => `data-flower-fields-tip="${escape(text)}" tabindex="0"`;
    const actionButton = (text, kind, fields = {}, enabled = can(kind), extra = "") => `<button type="button" ${extra} data-flower-fields-action="${escape(JSON.stringify({ type: kind, ...fields }))}" data-flower-fields-explain="${kind}" ${enabled ? "" : "disabled"}>${escape(text)}</button>`;
    const cancelButton = () => '<button type="button" data-flower-fields-cancel data-flower-fields-explain="cancel">Cancel</button>';
    function closeHint() {
      if (byId("HintDialog").open) byId("HintDialog").close();
      byId("HintBtn").setAttribute("aria-expanded", "false");
    }
    function renderHint() {
      const language = window.obgHelpLang?.() === "zh" ? "zh" : "en";
      const connected = !roomId || (socket.connected && (typeof roomSessionReady === "undefined" || roomSessionReady));
      const key = `${roomId}:${view?.version}:${busy}:${connected}:${language}`;
      if (!hintCache || hintCache.key !== key) hintCache = { key, report: window.flowerFieldsHints.build(view, language, { connected, busy }) };
      const report = hintCache.report;
      const scroll = byId("HintBody").scrollTop;
      byId("HintBody").innerHTML = `<p class="flower-fields-hint-context">${escape(report.context)}</p>${report.available.length ? `<p class="flower-fields-hint-available"><b>${language === "zh" ? "当前可做：" : "Available: "}</b>${report.available.map(escape).join(" · ")}</p>` : ""}<ol class="flower-fields-hint-list">${report.recommendations.map((entry, index) => `<li data-flower-fields-hint-kind="${escape(entry.kind)}"><div class="flower-fields-hint-rank">Priority ${index + 1}</div><h4>${escape(entry.title)}</h4><p>${escape(entry.why)}</p><p class="flower-fields-hint-next">${escape(entry.next)}</p></li>`).join("")}</ol><p class="flower-fields-hint-note">${escape(report.note)}</p>`;
      byId("HintDialog").querySelectorAll("[data-flower-fields-hint-lang]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.flowerFieldsHintLang === language)));
      byId("HintBody").scrollTop = scroll;
    }
    function openHint() {
      explain.exit();
      help.close();
      hideTip();
      if (byId("Review").open) byId("Review").close();
      renderHint();
      if (!byId("HintDialog").open) byId("HintDialog").showModal();
      byId("HintBtn").setAttribute("aria-expanded", "true");
    }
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
      if (reviewKey !== key) { reviewKey = key; closeHint(); if (!dialog.open) dialog.showModal(); }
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
      if (byId("HintDialog").open) renderHint();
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
        closeHint();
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
      if (event.key === "Escape" && byId("HintDialog").open) return;
      if (event.key === "Escape") { hideTip(); if (view && (preview || selection || sources.length)) { resetSelection(); render(); } return; }
      if (!view || panel.classList.contains("hidden") || document.querySelector("dialog[open]") || document.body.classList.contains("obg-explaining") || event.target.matches("input, textarea, select")) return;
      const changes = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], r: [0, 0, 1], R: [0, 0, -1] };
      if (changes[event.key] && can("place")) { event.preventDefault(); changePreview(...changes[event.key]); }
    });
    byId("Review").addEventListener("cancel", (event) => { event.preventDefault(); byId("Review").close(); });
    byId("HintBtn").addEventListener("click", openHint);
    byId("HintDialog").addEventListener("cancel", (event) => { event.preventDefault(); closeHint(); });
    byId("HintDialog").addEventListener("close", () => byId("HintBtn").setAttribute("aria-expanded", String(byId("HintDialog").open)));
    byId("HintDialog").addEventListener("click", (event) => {
      if (event.target === byId("HintDialog") || event.target.closest("[data-flower-fields-hint-close]")) closeHint();
      const language = event.target.closest("[data-flower-fields-hint-lang]");
      if (language) { window.obgHelpSetLang(language.dataset.flowerFieldsHintLang); renderHint(); }
    });
    document.addEventListener("obg:help-lang", () => { if (byId("HintDialog").open) renderHint(); });
    socket.on("disconnect", () => { if (byId("HintDialog").open) renderHint(); });
    byId("HelpBtn").addEventListener("click", () => { closeHint(); help.open(); });
    byId("ExplainBtn").addEventListener("click", () => { closeHint(); explain.toggle(); });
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
      if (!visible) { closeHint(); help.close(); explain.exit(); hideTip(); if (byId("Review").open) byId("Review").close(); }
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
