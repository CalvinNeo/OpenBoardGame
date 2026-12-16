(function () {
  "use strict";
  const GAME_ID = "cat_palette";
  const PREFIX = "catPalette";
  const CLASS = "cp";
  const ATTR = "data-cp-explain";
  const SEAT_COLORS = ["#d9483b", "#2f6fd0", "#3a9a56", "#d99a1c"];
  const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

  function escape(value) {
    const text = value === null || value === undefined ? "" : String(value);
    let out = "";
    for (let index = 0; index < text.length; index += 1) {
      const character = text.charAt(index);
      out += ESCAPES[character] || character;
    }
    return out;
  }

  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "猫咪调色盘", en: "Cat Palette" },
    basic: {
      win: {
        zh: "终局时把颜料分、猫咪图案分和奖杯（🏆）分加在一起，再减去没盖住的控制格数字，总分最高的人获胜。",
        en: "At the end, add your paint points, cat picture points and trophy (🏆) points, then subtract the values of control cells you left uncovered. The highest total wins.",
      },
      turn: {
        zh: "轮到你时，从前排 3 块拼图里选 1 块摆进自己的 6×6 画板，放下后回合结束，后排的拼图自动补到前排。",
        en: "On your turn, pick 1 of the 3 front-row pieces and place it on your own 6×6 canvas. Your turn ends after the placement and the back row slides forward to refill the front row.",
      },
      key: {
        zh: "让两块不同颜色的拼图贴在一起，在交界处混出颜料，颜料既是分数，也是换猫咪照片（📷）的进度。",
        en: "Push two different colours together to mix paint on the seam. Paint is both your score and your progress toward cat photos (📷).",
      },
    },
    sections: [
      {
        id: "flow",
        label: { zh: "流程", en: "Flow" },
        html: {
          zh: "<p>每人有一块 6×6 的画板，公共区域是猫咪摆件上的两排拼图，前排 3 块本回合可以选，后排 3 块是下一批。所有玩家按座位轮流行动。</p><p>轮到你时先在前排点选一块拼图，再在画板上点一个格子把它移过去。用方向按钮微调位置，用旋转和翻转按钮调整朝向，确认后点 Place 放下。回合到这里结束，后排最左边的拼图滑到前排，牌堆再把后排补满。</p><p>拼图不能重叠，也不能超出画板。如果这次摆放需要颜料而公共颜料池里不够，这个位置就不能放。</p><p>前三个把画板填满的人拿到奖杯（🏆），分数依次是 5、3、2。有人再也放不下任何拼图时，游戏进入终局结算，所有人确认得分后才能再来一局。</p>",
          en: "<p>Everyone owns a 6×6 canvas. The shared area holds two rows of pieces on the cat figurine: 3 front pieces you can pick this turn and 3 back pieces that come next. Players act in seat order.</p><p>On your turn tap a front piece, then tap a canvas cell to move it there. Use the arrow buttons to nudge it, the rotate and flip buttons to change its orientation, and press Place when you are happy. That ends your turn: the leftmost back piece slides to the front row and the bag refills the back row.</p><p>Pieces may not overlap or hang off the canvas. If a placement needs paint and the shared stock has none left, that spot is illegal.</p><p>The first three players to fill their canvas take a trophy (🏆) worth 5, 3 and 2 points. When someone can no longer place anything, the game moves to final scoring, and everyone must confirm before a new game can start.</p>",
        },
      },
      {
        id: "mixing",
        label: { zh: "混色与颜料", en: "Mixing and paint" },
        html: {
          zh: "<p>两块不同颜色的拼图贴在一起时，如果它们共享至少 2 条边，交界处就要放 1 枚对应的颜料标记，颜料归放拼图的人。共享 1 条边不放颜料，同色拼图不混色。</p><table><thead><tr><th>两种颜色</th><th>混出的颜料</th><th>每枚分数</th></tr></thead><tbody><tr><td>红（🔴）加黄（🟡）</td><td>橙颜料（🟠）</td><td>2</td></tr><tr><td>蓝（🔵）加黄（🟡）</td><td>绿颜料（🟢）</td><td>2</td></tr><tr><td>蓝（🔵）加快（🔴）</td><td>紫颜料（🟣）</td><td>2</td></tr><tr><td>橙（🟠）加绿（🟢）</td><td>琥珀颜料（🟤）</td><td>3</td></tr><tr><td>橙（🟠）加紫（🟣）</td><td>玫红颜料（🌹）</td><td>3</td></tr><tr><td>绿（🟢）加紫（🟣）</td><td>青绿颜料（🧪）</td><td>3</td></tr></tbody></table><p>不是所有颜色两两都能混，原色和间色之间没有配方。颜料标记来自公共颜料池，放完就没有了，所以高分的琥珀、玫红和青绿更抢手。</p>",
          en: "<p>When two pieces of different colours touch along at least 2 shared edges, 1 matching paint marker is placed on the seam and belongs to the player who placed the piece. One shared edge mixes nothing, and two pieces of the same colour never mix.</p><table><thead><tr><th>Two colours</th><th>Paint mixed</th><th>Points each</th></tr></thead><tbody><tr><td>Red (🔴) and Yellow (🟡)</td><td>Orange paint (🟠)</td><td>2</td></tr><tr><td>Blue (🔵) and Yellow (🟡)</td><td>Green paint (🟢)</td><td>2</td></tr><tr><td>Blue (🔵) and Red (🔴)</td><td>Purple paint (🟣)</td><td>2</td></tr><tr><td>Orange (🟠) and Green (🟢)</td><td>Amber paint (🟤)</td><td>3</td></tr><tr><td>Orange (🟠) and Purple (🟣)</td><td>Rose paint (🌹)</td><td>3</td></tr><tr><td>Green (🟢) and Purple (🟣)</td><td>Teal paint (🧪)</td><td>3</td></tr></tbody></table><p>Not every pair of colours mixes: primary and secondary colours have no recipe between them. Paint markers come from a shared stock, and once a paint runs out it can no longer be mixed, so the 3-point amber, rose and teal are worth fighting for.</p>",
        },
      },
      {
        id: "canvas",
        label: { zh: "画板上的图案", en: "Canvas icons" },
        html: {
          zh: "<ul><li>雨虎图标（🐯）：画板上的 4 个格子各印着一种颜色。用同色拼图盖住它时立刻抽 1 张机会卡，颜色不对不算。</li><li>猫咪图案：画板上有 3 个 2×2 的虚线框，把框里的 4 格全部盖住就完成一幅，终局每幅得 1 分。</li><li>控制格：画板上有 4 个印着数字的格子，终局时每有一个没被盖住，就从总分里扣掉这个数字。</li></ul>",
          en: "<ul><li>Rain-tiger icons (🐯): 4 canvas cells each print one colour. Cover an icon with a piece of that colour and you draw a chance card at once. Any other colour scores nothing.</li><li>Cat pictures: 3 dashed 2×2 frames are printed on the canvas. Cover all 4 cells of a frame to finish the picture, and each finished picture scores 1 point at the end.</li><li>Control cells: 4 cells print a number. Every control cell still uncovered at the end subtracts its number from your total.</li></ul>",
        },
      },
      {
        id: "photos_cards",
        label: { zh: "照片与机会卡", en: "Photos and chance cards" },
        html: {
          zh: "<p>猫咪照片（📷）是一块 1 格的百搭补块，可以染成任意颜色，放在任意空格上。照片不占前排拼图的名额，同一回合里可以先放照片再放拼图。如果前排已经没有能放的拼图，放照片就代替本回合的放置。</p><p>基础模式下每得到 4 枚颜料换 1 张照片。进阶模式下要集齐 4 种不同的颜料才换 1 张照片，重复的颜色不累计，而且公共颜料池更少。</p><p>盖住雨虎图标抽到的机会卡留在手里，手牌上限 4 张，每回合最多打出 1 张。</p><ul><li>换一批（🔄）：把前排 3 块拼图全部换掉，由后排补上。</li><li>调色（🎨）：本回合放下的拼图可以改成任意颜色。</li><li>洗笔（🖌️）：从公共颜料池里直接拿 1 枚颜料。</li><li>嫉妒（😼）：从颜料最多的对手那里拿走 1 枚颜料。</li><li>灵感（💡）：再抽 2 张机会卡。</li><li>补色（📷）：直接得到 1 张猫咪照片。</li></ul>",
          en: "<p>A cat photo (📷) is a one-cell wild patch. It can take any colour and cover any empty cell. It does not use up your front-row pick, so you may place a photo first and a front piece afterwards in the same turn. If no front piece fits, placing a photo counts as your placement for the turn.</p><p>In basic mode every 4 paints earn 1 photo. In advanced mode you need 4 different paint colours for each photo, duplicates do not count, and the shared stock is smaller.</p><p>Chance cards drawn from rain-tiger icons stay in your hand. You may hold at most 4 and play at most 1 per turn.</p><ul><li>Fresh Batch (🔄): discard all 3 front pieces and refill the row from the back.</li><li>Repaint (🎨): the piece you place this turn may take any colour.</li><li>Brush Dip (🖌️): take 1 paint straight from the shared stock.</li><li>Jealousy (😼): take 1 paint from the rival who holds the most paint.</li><li>Inspiration (💡): draw 2 more chance cards.</li><li>Patch Up (📷): gain 1 cat photo.</li></ul>",
        },
      },
      {
        id: "scoring",
        label: { zh: "计分", en: "Scoring" },
        html: {
          zh: "<table><thead><tr><th>项目</th><th>得分</th></tr></thead><tbody><tr><td>每枚橙、绿、紫颜料</td><td>2 分</td></tr><tr><td>每枚琥珀、玫红、青绿颜料</td><td>3 分</td></tr><tr><td>集齐全部 6 种颜料</td><td>额外 4 分</td></tr><tr><td>每幅完成的猫咪图案</td><td>1 分</td></tr><tr><td>奖杯（🏆）</td><td>第 1 名 5 分，第 2 名 3 分，第 3 名 2 分</td></tr><tr><td>没盖住的控制格</td><td>按印刷数字扣分</td></tr></tbody></table><p>总分相同时比较颜料总数，再比较完成的猫咪图案数，仍然相同则并列获胜。</p>",
          en: "<table><thead><tr><th>Item</th><th>Points</th></tr></thead><tbody><tr><td>Each orange, green or purple paint</td><td>2</td></tr><tr><td>Each amber, rose or teal paint</td><td>3</td></tr><tr><td>All 6 paint colours collected</td><td>4 bonus</td></tr><tr><td>Each finished cat picture</td><td>1</td></tr><tr><td>Trophy (🏆)</td><td>5 for first, 3 for second, 2 for third</td></tr><tr><td>Uncovered control cells</td><td>Subtract the printed number</td></tr></tbody></table><p>Ties are broken by total paint markers, then by finished cat pictures. If players are still level they share the win.</p>",
        },
      },
      {
        id: "tips",
        label: { zh: "技巧", en: "Tips" },
        html: {
          zh: "<p>先看公共颜料池，高分的颜料快用完时，能混色的位置会越来越少。</p><p>规划拼图时给颜色交界留位置，只有共享 2 条边才混得出颜料，所以拐角贴法常常比并排贴法更值钱。</p><p>控制格和猫咪图案要尽早盖住，雨虎图标则留到手里有同色拼图时再盖。</p><p>照片最适合补单格的洞，前排放不下时它还能救你一命。</p>",
          en: "<p>Watch the shared stock first: when a valuable paint runs low, fewer seams can still mix it.</p><p>Plan for colour seams. Only 2 shared edges mix paint, so a corner-to-corner fit is often worth more than a flat side-by-side fit.</p><p>Cover control cells and cat picture frames early, and save rain-tiger icons for a turn when you hold a matching colour.</p><p>A photo is best spent on a single-cell hole, and it rescues you when no front piece fits.</p>",
        },
      },
    ],
  };

  const explanations = {
    board: {
      zh: "牌桌。左边是公共拼图和你的画板，右边是你的颜料、机会卡和所有玩家概况。",
      en: "The table. The left holds the shared pieces and your canvas, the right holds your paint, chance cards and every player.",
    },
    hint: {
      zh: "提示。告诉你现在能做什么、当前局势下先做什么，以及这样做的理由。",
      en: "Hint. Shows what you can do now, what to prioritise in this position and why.",
    },
    canvas: {
      zh: "你的 6×6 画板。已放的拼图按颜色和符号显示，空格里印着雨虎图标（🐯）、猫咪图案虚线框和控制格数字。轮到你时可以点格子移动当前拼图。",
      en: "Your 6×6 canvas. Placed pieces show their colour and symbol, and empty cells carry rain-tiger icons (🐯), dashed cat picture frames or control numbers. On your turn you can tap a cell to move the current piece.",
    },
    market: {
      zh: "公共拼图区。前排 3 块本回合可以选，后排 3 块是下一批，每放下一块就自动补位。",
      en: "Shared pieces. The 3 front pieces can be picked this turn, the 3 back pieces come next, and the rows refill after every placement.",
    },
    stock: {
      zh: "颜料区。每个格子上方是你已经混到的数量，中间是每枚的分数，下方是公共颜料池的剩余库存。",
      en: "Paint. Each tile shows how many you hold, the points each marker is worth and how many are left in the shared stock.",
    },
    hand: {
      zh: "你的机会卡和猫咪照片（📷）。每回合最多打 1 张卡，手牌上限 4 张。",
      en: "Your chance cards and cat photos (📷). You may play 1 card per turn and hold at most 4.",
    },
    photo: {
      zh: "猫咪照片（📷）。1 格百搭补块，颜色任选，可以填任何空格，不占用前排拼图的名额。",
      en: "Cat photo (📷). A one-cell wild patch in any colour that can fill any empty cell without using your front-row pick.",
    },
    players: {
      zh: "所有玩家。每行显示总分、颜料数、照片数、手牌数和画板进度，小图是这位玩家的画板缩略图。",
      en: "All players. Each row shows the total score, paint count, photos, cards and canvas progress, with a thumbnail of that canvas.",
    },
    log: {
      zh: "本局最近的操作记录，默认折叠。",
      en: "Recent moves of this game, collapsed by default.",
    },
    review: {
      zh: "终局计分面板，列出每位玩家的颜料分、全套奖励、猫咪图案、奖杯和控制格扣分。",
      en: "Final scoring panel listing each player's paint points, full-set bonus, cat pictures, trophy and control penalty.",
    },
    confirm_end: {
      zh: "确认最终得分。所有玩家都确认之后，才会出现 Play Again。",
      en: "Confirm the final scores. Play Again appears only after every player confirms.",
    },
    play_again: {
      zh: "用同样的模式和座位再开一局，拼图和机会卡会重新洗过。",
      en: "Start another game with the same mode and seats and a freshly shuffled set of pieces and cards.",
    },
    rotate: {
      zh: "顺时针旋转 90 度。旋转以拼图的几何中心为重心，拼图不会跳到左上角。",
      en: "Rotate 90 degrees clockwise around the piece's geometric centre, so the piece stays where it is.",
    },
    flip: {
      zh: "左右镜像翻转，同样以拼图的几何中心为重心。",
      en: "Mirror the piece left to right, again around its geometric centre.",
    },
    move: {
      zh: "把当前拼图向指定方向移动 1 格。也可以直接点画板上的格子。",
      en: "Move the current piece one cell in that direction, or tap a canvas cell directly.",
    },
    commit: {
      zh: "放下当前拼图或照片。放下后回合结束，后排补到前排。",
      en: "Place the current piece or photo. Your turn ends and the back row refills the front row.",
    },
    card_play: {
      zh: "打出选中的机会卡。每回合只能打 1 张，打出的卡进入弃牌堆。",
      en: "Play the selected chance card. Only 1 card per turn, and it goes to the discard pile.",
    },
    pass: {
      zh: "放不下任何拼图时结束本局，直接进入终局结算。",
      en: "Ends the game when no piece can be placed, moving straight to final scoring.",
    },
  };

  function init() {
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
    if (typeof socket === "undefined") return;
    const byId = (suffix) => document.getElementById(PREFIX + suffix);
    const panel = byId("Panel");
    if (!panel || panel.dataset.initialized) return;
    panel.dataset.initialized = "true";

    let view = null;
    let activeRoom = null;
    let busy = false;
    let requestTimer = null;
    let tooltipTimer = null;
    let press = null;
    let moved = false;
    let configSignature = null;
    let selection = null;
    let orientation = { rotation: 0, flip: false };
    let anchor = { row: 2, col: 2 };
    let lastWidth = 0;

    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-cp-explain",
      explanations: explanations,
      root: () => panel.closest(".game-panel") || panel,
      button: byId("ExplainBtn"),
      bypass: ["#" + PREFIX + "HelpBtn", "#" + PREFIX + "ExplainBtn"],
    });
    const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: GAME_ID,
      button: byId("HintBtn"),
      render: (language) => hintContent(language),
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    const statics = () => (view ? view.static : null);
    const me = () => (view ? view.players.find((member) => member.player_id === view.you) || null : null);
    const nameOf = (playerId) => (view ? (view.players.find((member) => member.player_id === playerId) || {}).name || "Player" : "Player");
    const sessionReady = () => !(typeof roomSessionReady !== "undefined" && !roomSessionReady);
    const can = (kind) => !busy && !!view && sessionReady() && view.legal_actions.includes(kind);
    const colorInfo = (id) => statics().colors.find((entry) => entry.id === id) || { id: id, hex: "#888888", symbol: "?", emoji: "⬜", name_en: id, name_zh: id };
    const paintInfo = (id) => statics().paints.find((entry) => entry.id === id) || { id: id, hex: "#888888", symbol: "?", emoji: "⬜", name_en: id, name_zh: id, points: 0 };
    const cardInfo = (id) => statics().cards.find((entry) => entry.id === id) || { id: id, name_en: id, name_zh: id, emoji: "🃏" };
    const colorName = (id, zh) => { const info = colorInfo(id); return zh ? info.name_zh : info.name_en; };
    const dot = (seat) => '<span class="' + CLASS + '-dot" style="--cp-dot:' + SEAT_COLORS[(seat || 0) % SEAT_COLORS.length] + '" aria-hidden="true"></span>';

    function hideTip() {
      clearTimeout(tooltipTimer);
      const tip = byId("Tooltip");
      if (tip) tip.classList.add("hidden");
    }
    function showTip(node) {
      const tip = byId("Tooltip");
      if (!tip || !node.dataset.cpTip) return;
      hideTip();
      tip.textContent = node.dataset.cpTip;
      tip.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      const box = tip.getBoundingClientRect();
      const below = rect.bottom + 6;
      const top = below + box.height + 12 > window.innerHeight ? Math.max(12, rect.top - box.height - 6) : below;
      tip.style.left = Math.max(12, Math.min(window.innerWidth - box.width - 12, rect.left)) + "px";
      tip.style.top = Math.min(Math.max(12, top), Math.max(12, window.innerHeight - box.height - 12)) + "px";
      tooltipTimer = setTimeout(hideTip, 3000);
    }

    function shapeCells(shape, rotation, flip) {
      const base = statics().shapes[shape] || [[0, 0]];
      let points = base.map((cell) => [cell[0], flip ? -cell[1] : cell[1]]);
      for (let turn = 0; turn < (rotation % 4); turn += 1) {
        points = points.map((point) => [point[1], -point[0]]);
      }
      let minRow = Infinity;
      let minCol = Infinity;
      points.forEach((point) => { minRow = Math.min(minRow, point[0]); minCol = Math.min(minCol, point[1]); });
      return points
        .map((point) => [point[0] - minRow, point[1] - minCol])
        .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    }
    function shapeBox(cells) {
      let height = 0;
      let width = 0;
      cells.forEach((cell) => { height = Math.max(height, cell[0] + 1); width = Math.max(width, cell[1] + 1); });
      return { height: height, width: width };
    }
    function orientationsOf(shape) {
      const seen = new Set();
      const out = [];
      [false, true].forEach((flip) => {
        for (let rotation = 0; rotation < 4; rotation += 1) {
          const cells = shapeCells(shape, rotation, flip);
          const key = cells.map((cell) => cell.join(",")).join(";");
          if (!seen.has(key)) { seen.add(key); out.push({ rotation: rotation, flip: flip, cells: cells }); }
        }
      });
      return out;
    }
    function mixPaint(colorA, colorB) {
      if (colorA === colorB) return null;
      const entry = statics().mixing.find((row) => (row.a === colorA && row.b === colorB) || (row.a === colorB && row.b === colorA));
      return entry ? entry.paint : null;
    }
    function touchingPieces(player, cells) {
      const own = new Set(cells.map((cell) => cell[0] + "," + cell[1]));
      const touches = {};
      cells.forEach((cell) => {
        NEIGHBOURS.forEach((delta) => {
          const row = cell[0] + delta[0];
          const col = cell[1] + delta[1];
          const key = row + "," + col;
          if (own.has(key)) return;
          const uid = player.canvas[key];
          if (uid === undefined) return;
          if (!touches[uid]) touches[uid] = [];
          touches[uid].push({ a: [cell[0], cell[1]], b: [row, col] });
        });
      });
      return touches;
    }
    function checkPlacement(player, color, cells) {
      const size = statics().canvas.size;
      for (let index = 0; index < cells.length; index += 1) {
        const row = cells[index][0];
        const col = cells[index][1];
        if (row < 0 || col < 0 || row >= size || col >= size) return { ok: false, reason: "outside", needs: {}, junctions: [] };
        if (player.canvas[row + "," + col] !== undefined) return { ok: false, reason: "overlap", needs: {}, junctions: [] };
      }
      const touches = touchingPieces(player, cells);
      const needs = {};
      const junctions = [];
      Object.keys(touches).sort().forEach((uid) => {
        const pairs = touches[uid];
        const paint = mixPaint(color, player.pieces[uid].color);
        if (!paint || pairs.length < 2) return;
        needs[paint] = (needs[paint] || 0) + 1;
        junctions.push({ uid: uid, paint: paint, a: pairs[0].a, b: pairs[0].b, edges: pairs.length });
      });
      const missing = Object.keys(needs).filter((paint) => (view.paint_supply[paint] || 0) < needs[paint]);
      if (missing.length) return { ok: false, reason: "stock", needs: needs, junctions: junctions, missing: missing };
      return { ok: true, needs: needs, junctions: junctions, touches: touches };
    }

    function currentPiece() {
      if (!view || !selection) return null;
      const player = me();
      if (!player) return null;
      if (selection.kind === "piece") {
        const piece = view.front[selection.slot];
        if (!piece) return null;
        const color = player.recolor || piece.color;
        return { kind: "piece", slot: selection.slot, shape: piece.shape, color: color, cells: shapeCells(piece.shape, orientation.rotation, orientation.flip) };
      }
      if (selection.kind === "photo") return { kind: "photo", color: selection.color, cells: [[0, 0]] };
      return null;
    }
    function ghost() {
      const piece = currentPiece();
      if (!piece) return null;
      const player = me();
      const cells = piece.cells.map((cell) => [anchor.row + cell[0], anchor.col + cell[1]]);
      let check = checkPlacement(player, piece.color, cells);
      if (piece.kind === "photo" && check.ok) {
        const entry = (player.photo_cells || []).find((cell) => cell.row === anchor.row && cell.col === anchor.col);
        if (!entry || !entry.colors.includes(piece.color)) {
          check = { ok: false, reason: "stock", needs: {}, junctions: [], missing: [] };
        }
      }
      return { piece: piece, cells: cells, check: check };
    }
    function clampAnchor() {
      const piece = currentPiece();
      if (!piece) return;
      const box = shapeBox(piece.cells);
      const size = statics().canvas.size;
      anchor.row = Math.max(0, Math.min(size - box.height, anchor.row));
      anchor.col = Math.max(0, Math.min(size - box.width, anchor.col));
    }
    function centreOn(row, col) {
      const piece = currentPiece();
      if (!piece) return;
      const box = shapeBox(piece.cells);
      anchor.row = row - Math.floor((box.height - 1) / 2);
      anchor.col = col - Math.floor((box.width - 1) / 2);
      clampAnchor();
    }
    function keepCentre(mutate) {
      const before = currentPiece();
      if (!before) return;
      const boxA = shapeBox(before.cells);
      const centreRow = anchor.row + (boxA.height - 1) / 2;
      const centreCol = anchor.col + (boxA.width - 1) / 2;
      mutate();
      const after = currentPiece();
      if (!after) return;
      const boxB = shapeBox(after.cells);
      anchor.row = Math.round(centreRow - (boxB.height - 1) / 2);
      anchor.col = Math.round(centreCol - (boxB.width - 1) / 2);
      clampAnchor();
    }

    function send(action) {
      if (!can(action.type) || !sessionReady()) return;
      busy = true;
      socket.emit("game:action", { action: Object.assign({}, action, { step: view.step }) });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { busy = false; render(); }, 8000);
    }

    function statusText() {
      if (busy) return "Sending…";
      if (view.stage === "game_over") return "Game over";
      if (view.stage === "final_review") return view.ready.includes(view.you) ? "Waiting for the table" : "Confirm the final scores";
      if (!me()) return "Watching the table";
      if (view.active_player !== view.you) return "Waiting for " + nameOf(view.active_player);
      if (selection && selection.kind === "card") return "Choose an option, then play the card";
      if (selection) return "Adjust the piece, then Place";
      return "Your turn · pick a front piece";
    }

    function cardEffect(id, zh) {
      const row = {
        refresh: ["换掉前排 3 块拼图", "Replace the 3 front pieces"],
        recolor: ["本回合的拼图可以改成任意颜色", "Repaint this turn's piece"],
        brush: ["从公共颜料池拿 1 枚颜料", "Take 1 paint from the shared stock"],
        jealousy: ["从颜料最多的对手那里拿走 1 枚", "Steal 1 paint from the leading rival"],
        inspire: ["再抽 2 张机会卡", "Draw 2 chance cards"],
        patch: ["直接得到 1 张猫咪照片", "Gain 1 cat photo"],
      }[id];
      return row ? row[zh ? 0 : 1] : id;
    }
    function cardExplanation(card, info, list) {
      return {
        zh: "机会卡 " + info.name_zh + "（" + info.emoji + "）。" + cardEffect(card.id, true) + "。" + (list.length ? "现在可以打出。" : "现在没有可用的选项。"),
        en: "Chance card " + info.name_en + " (" + info.emoji + "). " + cardEffect(card.id, false) + ". " + (list.length ? "It can be played now." : "It has no usable option right now."),
      };
    }
    function optionLabel(option) {
      const parts = [];
      if (option.target) parts.push(nameOf(option.target));
      if (option.arg) {
        const paint = statics().paints.find((entry) => entry.id === option.arg);
        const color = statics().colors.find((entry) => entry.id === option.arg);
        if (paint) parts.push(paint.emoji + " " + paint.name_en);
        else if (color) parts.push(color.emoji + " " + color.name_en);
      }
      return parts.join(" · ");
    }

    function pieceMini(shape, color, size) {
      const cells = shapeCells(shape, 0, false);
      const box = shapeBox(cells);
      const on = new Set(cells.map((cell) => cell[0] + "," + cell[1]));
      const info = colorInfo(color);
      let html = '<span class="' + CLASS + '-mini" style="--cp-mini-cols:' + box.width + ";--cp-mini-cell:" + size + "px;--cp-color:" + info.hex + '">';
      for (let row = 0; row < box.height; row += 1) {
        for (let col = 0; col < box.width; col += 1) {
          html += on.has(row + "," + col)
            ? '<i class="' + CLASS + '-mini-cell is-on">' + escape(info.symbol) + "</i>"
            : '<i class="' + CLASS + '-mini-cell"></i>';
        }
      }
      return html + "</span>";
    }

    function renderMarket() {
      const player = me();
      const active = can("place");
      const slotLegal = (player && player.slot_legal) || [];
      const front = view.front.map((piece, slot) => {
        const color = (player && player.recolor) || piece.color;
        const info = colorInfo(color);
        const key = "piece" + slot;
        const stuck = !!(player && player.slot_legal && slotLegal[slot] === false);
        explanations[key] = {
          zh: "前排第 " + (slot + 1) + " 块拼图，形状 " + piece.shape + "，颜色 " + info.name_zh + "（" + info.emoji + "）。" + (stuck ? "目前在你画板上找不到能放的位置。" : "点选后可以移动、旋转和翻转，然后放下。"),
          en: "Front piece " + (slot + 1) + ", shape " + piece.shape + ", colour " + info.name_en + " (" + info.emoji + "). " + (stuck ? "It has no legal spot on your canvas right now." : "Tap it, then move, rotate or flip it before placing."),
        };
        const chosen = !!selection && selection.kind === "piece" && selection.slot === slot;
        return '<button type="button" class="' + CLASS + "-piece" + (chosen ? " is-chosen" : "") + (stuck ? " is-stuck" : "") + '" data-cp-slot="' + slot + '" ' + ATTR + '="' + key + '" aria-pressed="' + chosen + '"' + (active ? "" : " disabled") + ">"
          + pieceMini(piece.shape, color, 13)
          + '<span class="' + CLASS + '-piece-name">' + escape(piece.shape) + " · " + escape(info.symbol) + " " + escape(info.name_en) + "</span></button>";
      }).join("");
      const back = view.back.map((piece) => {
        const info = colorInfo(piece.color);
        return '<div class="' + CLASS + '-piece">' + pieceMini(piece.shape, piece.color, 9)
          + '<span class="' + CLASS + '-piece-name">' + escape(piece.shape) + " · " + escape(info.symbol) + "</span></div>";
      }).join("");
      return '<div class="' + CLASS + '-caption"><h3>FRONT ROW</h3><span>pick 1 · ' + view.deck_count + " left in the bag</span></div>"
        + '<div class="' + CLASS + '-pieces">' + front + "</div>"
        + '<div class="' + CLASS + '-caption"><h3>NEXT</h3><span>slides forward after each turn</span></div>'
        + '<div class="' + CLASS + '-pieces is-back">' + back + "</div>";
    }

    function renderCanvas() {
      const player = me();
      const canvas = statics().canvas;
      const size = canvas.size;
      const iconAt = {};
      const controlAt = {};
      canvas.icons.forEach((icon) => { iconAt[icon.cell[0] + "," + icon.cell[1]] = icon.color; });
      canvas.control.forEach((entry) => { controlAt[entry.cell[0] + "," + entry.cell[1]] = entry.value; });
      const preview = ghost();
      const ghostCells = {};
      if (preview) preview.cells.forEach((cell) => { ghostCells[cell[0] + "," + cell[1]] = preview.check.ok; });
      const placing = !!preview && can(preview.piece.kind === "photo" ? "place_photo" : "place");
      let html = "";
      for (let row = 0; row < size; row += 1) {
        for (let col = 0; col < size; col += 1) {
          const key = row + "," + col;
          const uid = player ? player.canvas[key] : undefined;
          const classes = [CLASS + "-cell"];
          let inner = "";
          let style = "";
          let tip = "";
          if (uid !== undefined) {
            const piece = player.pieces[uid];
            const info = colorInfo(piece.color);
            classes.push("is-filled");
            style = "--cp-color:" + info.hex;
            inner = '<span class="' + CLASS + '-cell-symbol">' + escape(info.symbol) + "</span>"
              + (piece.shape === "P1" ? '<span class="' + CLASS + '-cell-photo" aria-hidden="true">📷</span>' : "");
            tip = info.name_en + " " + (piece.shape === "P1" ? "cat photo" : "piece " + piece.shape) + " at row " + (row + 1) + ", column " + (col + 1);
          } else if (iconAt[key] !== undefined) {
            const info = colorInfo(iconAt[key]);
            classes.push("is-icon");
            style = "--cp-color:" + info.hex;
            inner = '<span class="' + CLASS + '-cell-icon" aria-hidden="true">🐯</span><span class="' + CLASS + '-cell-mark">' + escape(info.symbol) + "</span>";
            tip = "Rain-tiger icon: cover it with a " + info.name_en + " piece to draw a chance card";
          } else if (controlAt[key] !== undefined) {
            classes.push("is-control");
            inner = '<span class="' + CLASS + '-cell-control">-' + controlAt[key] + "</span>";
            tip = "Control cell: lose " + controlAt[key] + " point" + (controlAt[key] === 1 ? "" : "s") + " at the end if it stays uncovered";
          }
          if (ghostCells[key] !== undefined) {
            classes.push(ghostCells[key] ? "is-ghost-ok" : "is-ghost-bad");
            style = "--cp-color:" + colorInfo(preview.piece.color).hex;
          }
          const label = ' aria-label="Row ' + (row + 1) + ", column " + (col + 1) + '"';
          const tipAttr = !placing && tip ? ' data-cp-tip="' + escape(tip) + '"' : "";
          html += '<button type="button" class="' + classes.join(" ") + '" data-cp-cell="' + key + '"' + label + tipAttr + (style ? ' style="' + style + '"' : "") + ">" + inner + "</button>";
        }
      }
      return '<div class="' + CLASS + '-canvas" id="' + PREFIX + 'Canvas" role="grid" aria-label="Your canvas">' + html + "</div>"
        + '<div class="' + CLASS + '-overlay" id="' + PREFIX + 'Overlay" aria-hidden="true"></div>'
        + '<div class="' + CLASS + '-controls hidden" id="' + PREFIX + 'Controls"></div>';
    }

    function renderControls() {
      const preview = ghost();
      if (!preview) return "";
      const piece = preview.piece;
      let note;
      if (!preview.check.ok) {
        note = preview.check.reason === "overlap" ? "Blocked: overlaps a piece already on the canvas"
          : preview.check.reason === "outside" ? "Blocked: part of the piece hangs off the canvas"
          : "Blocked: needs paint that the shared stock has run out of";
      } else if (preview.check.junctions.length) {
        note = "Mixes " + preview.check.junctions.map((junction) => paintInfo(junction.paint).emoji).join(" ") + " paint";
      } else {
        note = "No paint mixed with this placement";
      }
      const moves = [[-1, 0, "▲", "up"], [0, -1, "◀", "left"], [0, 1, "▶", "right"], [1, 0, "▼", "down"]]
        .map((entry) => '<button type="button" class="' + CLASS + '-ctl" data-cp-move="' + entry[0] + "," + entry[1] + '" ' + ATTR + '="move" aria-label="Move ' + entry[3] + '">' + entry[2] + "</button>")
        .join("");
      let extra = "";
      if (piece.kind === "piece") {
        extra = '<button type="button" class="' + CLASS + '-ctl" data-cp-rotate ' + ATTR + '="rotate" aria-label="Rotate">⟳</button>'
          + '<button type="button" class="' + CLASS + '-ctl" data-cp-flip ' + ATTR + '="flip" aria-label="Flip">⇋</button>';
      } else {
        extra = statics().colors.map((color) => '<button type="button" class="' + CLASS + "-color" + (color.id === piece.color ? " is-on" : "") + '" data-cp-color="' + color.id + '" style="--cp-color:' + color.hex + '" aria-label="' + escape(color.name_en) + '">' + escape(color.symbol) + "</button>").join("");
      }
      const kind = piece.kind === "photo" ? "place_photo" : "place";
      const enabled = preview.check.ok && can(kind);
      return '<div class="' + CLASS + '-ctl-row">' + moves + extra
        + '<button type="button" class="' + CLASS + '-ctl primary" data-cp-commit ' + ATTR + '="commit"' + (enabled ? "" : " disabled") + ">" + (piece.kind === "photo" ? "Place photo" : "Place") + "</button></div>"
        + '<p class="' + CLASS + '-ctl-note">' + escape(note) + "</p>";
    }

    function renderStock() {
      const player = me();
      const cost = statics().photo_cost;
      const paints = statics().paints.map((paint) => {
        const mine = player ? (player.paints[paint.id] || 0) : 0;
        const stock = view.paint_supply[paint.id] || 0;
        const key = "paint" + paint.id;
        explanations[key] = {
          zh: paint.name_zh + "（" + paint.emoji + "），每枚 " + paint.points + " 分。你有 " + mine + " 枚，公共颜料池还剩 " + stock + " 枚。",
          en: paint.name_en + " (" + paint.emoji + "), " + paint.points + " points each. You hold " + mine + ", the shared stock has " + stock + " left.",
        };
        return '<div class="' + CLASS + "-paint" + (mine ? " has" : "") + (stock ? "" : " is-empty") + '" ' + ATTR + '="' + key + '" data-cp-tip="' + escape(paint.name_en + ": you hold " + mine + ", " + stock + " left in the shared stock") + '">'
          + '<span class="' + CLASS + '-paint-dot" style="--cp-color:' + paint.hex + '">' + escape(paint.symbol) + "</span>"
          + '<span class="' + CLASS + '-paint-mine">' + mine + "</span>"
          + '<span class="' + CLASS + '-paint-stock">' + stock + " left</span></div>";
      }).join("");
      let progress = "";
      if (player) {
        const filled = view.mode === "advanced" ? player.photo_types.length : player.photo_progress;
        let pips = "";
        for (let index = 0; index < cost; index += 1) {
          pips += '<i class="' + CLASS + "-pip" + (index < filled ? " is-on" : "") + '"></i>';
        }
        progress = '<div class="' + CLASS + '-photo-row"><span>Photo progress</span><span class="' + CLASS + '-pips">' + pips + "</span><span>" + filled + "/" + cost + (view.mode === "advanced" ? " different paints" : " paints") + "</span></div>";
      }
      return '<div class="' + CLASS + '-caption"><h3>PAINT</h3><span>yours · points each · shared stock</span></div>'
        + '<div class="' + CLASS + '-paints">' + paints + "</div>" + progress;
    }

    function renderHand() {
      const player = me();
      const cards = player ? player.cards || [] : [];
      const options = (player && player.card_options) || {};
      const cardsHtml = cards.map((card) => {
        const info = cardInfo(card.id);
        const list = options[card.uid] || [];
        const playable = can("play_card") && list.length > 0;
        const chosen = !!selection && selection.kind === "card" && selection.uid === card.uid;
        const key = "card" + card.uid;
        explanations[key] = cardExplanation(card, info, list);
        return '<button type="button" class="' + CLASS + "-card" + (chosen ? " is-chosen" : "") + (list.length ? "" : " is-stuck") + '" data-cp-card="' + escape(card.uid) + '" ' + ATTR + '="' + escape(key) + '" aria-pressed="' + chosen + '"' + (playable ? "" : " disabled") + ">"
          + '<span class="' + CLASS + '-card-emoji">' + escape(info.emoji) + "</span>"
          + '<span class="' + CLASS + '-card-name">' + escape(info.name_en) + " · " + escape(info.name_zh) + "</span>"
          + '<span class="' + CLASS + '-card-text">' + escape(cardEffect(card.id, false)) + "</span></button>";
      }).join("");
      const photoCount = player ? player.photos : 0;
      const photoChosen = !!selection && selection.kind === "photo";
      const photoButton = '<button type="button" class="' + CLASS + "-photo-btn" + (photoChosen ? " is-chosen" : "") + '" data-cp-photo ' + ATTR + '="photo" aria-pressed="' + photoChosen + '"' + (can("place_photo") ? "" : " disabled") + ">📷 Cat photos ×" + photoCount + " · Place</button>";
      let chooser = "";
      if (selection && selection.kind === "card" && player) {
        const card = cards.find((entry) => entry.uid === selection.uid);
        const list = card ? options[card.uid] || [] : [];
        if (card && list.length) {
          const chips = list.length > 1
            ? list.map((option, index) => '<button type="button" class="' + CLASS + "-chip" + (selection.option === index ? " is-on" : "") + '" data-cp-option="' + index + '">' + escape(optionLabel(option)) + "</button>").join("")
            : "";
          chooser = (chips ? '<div class="' + CLASS + '-card-options">' + chips + "</div>" : "")
            + '<div class="' + CLASS + '-card-play"><button type="button" class="primary" data-cp-play-card ' + ATTR + '="card_play">Play card</button><span>' + escape(cardEffect(card.id, false)) + "</span></div>";
        }
      }
      return '<div class="' + CLASS + '-caption"><h3>CARDS &amp; PHOTOS</h3><span>' + cards.length + "/" + statics().hand_limit + " cards · " + view.card_deck_count + " left</span></div>"
        + (cardsHtml ? '<div class="' + CLASS + '-cards">' + cardsHtml + "</div>" : '<p class="' + CLASS + '-empty">No chance cards yet. Cover a rain-tiger icon with its colour to draw one.</p>')
        + chooser
        + '<div class="' + CLASS + '-photo-row">' + photoButton + "</div>";
    }

    function miniCanvas(player) {
      const size = statics().canvas.size;
      let html = '<span class="' + CLASS + '-thumb" aria-hidden="true">';
      for (let row = 0; row < size; row += 1) {
        for (let col = 0; col < size; col += 1) {
          const uid = player.canvas[row + "," + col];
          const color = uid !== undefined && player.pieces[uid] ? player.pieces[uid].color : null;
          html += color ? '<i style="background:' + colorInfo(color).hex + '"></i>' : "<i></i>";
        }
      }
      return html + "</span>";
    }

    function renderPlayers() {
      return '<div class="' + CLASS + '-caption"><h3>PLAYERS</h3><span>score · paint · photos · cards · canvas</span></div>'
        + '<div class="' + CLASS + '-players">' + view.players.map((player) => {
          const key = "player" + player.player_id;
          const isMe = player.player_id === view.you;
          explanations[key] = {
            zh: player.name + "。总分 " + player.score.total + "，颜料 " + player.score.paint_count + " 枚，猫咪照片 " + player.photos + " 张，机会卡 " + player.card_count + " 张，已盖 " + player.score.covered + "/36 格" + (player.trophy ? "，奖杯第 " + player.trophy + " 名" : "") + "。",
            en: player.name + ". Total " + player.score.total + ", " + player.score.paint_count + " paints, " + player.photos + " photos, " + player.card_count + " cards, " + player.score.covered + "/36 cells covered" + (player.trophy ? ", trophy rank " + player.trophy : "") + ".",
          };
          return '<article class="' + CLASS + "-player" + (isMe ? " is-me" : "") + (player.active ? " is-active" : "") + '" ' + ATTR + '="' + escape(key) + '">'
            + '<div class="' + CLASS + '-player-head">' + dot(player.seat) + "<strong>" + escape(player.name) + "</strong>" + (isMe ? "<em>You</em>" : "") + (player.is_bot ? "<em>Bot</em>" : "")
            + '<span class="' + CLASS + '-player-score">' + player.score.total + "</span></div>"
            + '<div class="' + CLASS + '-player-body">' + miniCanvas(player)
            + '<div class="' + CLASS + '-player-meta">' + player.score.paint_count + " paints<br>" + player.photos + " photos · " + player.card_count + " cards<br>" + player.score.covered + "/36" + (player.trophy ? " · trophy " + player.trophy : "") + (player.finished ? " · finished" : "") + "</div></div></article>";
        }).join("") + "</div>";
    }

    function logLine(entry) {
      const who = entry.player_id ? nameOf(entry.player_id) : "";
      if (entry.kind === "place") {
        const paints = (entry.paints || []).map((paint) => paintInfo(paint).emoji).join("");
        const cards = entry.icons && entry.icons.length ? " · drew " + entry.cards + " card" + (entry.cards === 1 ? "" : "s") : "";
        const frames = entry.frames && entry.frames.length ? " · finished a cat picture" : "";
        return who + " placed " + entry.shape + " (" + entry.color + ")" + (paints ? " · mixed " + paints : "") + cards + frames;
      }
      if (entry.kind === "card") return who + " played " + cardInfo(entry.card).name_en;
      if (entry.kind === "photo") return who + " earned a cat photo";
      if (entry.kind === "trophy") return who + " filled the canvas and took trophy " + (entry.text || "").replace(/[^0-9]/g, "");
      if (entry.kind === "finish") return who + " filled the canvas";
      if (entry.kind === "pass") return who + " could not place a piece";
      if (entry.kind === "end") return "Game over (" + (view.end_reason || "") + ")";
      return entry.text || "";
    }
    function renderLog() {
      const log = view.log || [];
      const entries = log.slice(-14).reverse();
      const body = entries.length
        ? entries.map((entry) => "<p>" + escape(logLine(entry)) + "</p>").join("")
        : "<p>No moves yet.</p>";
      return '<details class="' + CLASS + '-log" ' + ATTR + '="log"><summary>Recent moves <small>' + log.length + "</small></summary>"
        + '<div class="' + CLASS + '-log-body">' + body + "</div></details>";
    }

    function renderReview() {
      if (view.stage !== "final_review" && view.stage !== "game_over") return "";
      const summary = view.summary || {};
      const rows = view.players.map((player) => {
        const row = summary[player.player_id] || player.score;
        const winner = view.winners.includes(player.player_id);
        const paints = statics().paints.map((paint) => {
          const count = row.paints[paint.id] || 0;
          return count ? '<span class="' + CLASS + '-rv-item">' + paint.emoji + " " + count + "×" + paint.points + " = <strong>" + (count * paint.points) + "</strong></span>" : "";
        }).join("");
        const item = (label, value) => '<span class="' + CLASS + '-rv-item">' + label + " <strong>" + value + "</strong></span>";
        return '<div class="' + CLASS + "-rv-row" + (winner ? " is-winner" : "") + '">'
          + '<div class="' + CLASS + '-rv-name">' + dot(player.seat) + "<strong>" + escape(player.name) + "</strong>" + (winner ? "<em>Winner</em>" : "") + "</div>"
          + '<div class="' + CLASS + '-rv-total">' + row.total + "</div>"
          + '<div class="' + CLASS + '-rv-detail">' + item("Paint", row.paint_points) + item("Full set", "+" + row.set_bonus) + item("Cats", "+" + row.cat_points) + item("Trophy", "+" + row.trophy) + item("Control", "-" + row.control) + "</div>"
          + '<div class="' + CLASS + '-rv-paints">' + (paints || '<span class="' + CLASS + '-rv-item">no paint mixed</span>') + "</div></div>";
      }).join("");
      const waiting = view.players.filter((player) => !view.ready.includes(player.player_id)).map((player) => player.name);
      const mine = view.ready.includes(view.you);
      let action;
      let heading;
      if (view.stage === "game_over") {
        heading = view.winners.map(nameOf).join(" & ") + " wins";
        action = '<button type="button" class="primary" data-cp-play-again ' + ATTR + '="play_again"' + (busy ? " disabled" : "") + ">Play Again</button>"
          + "<span>All results confirmed.</span>";
      } else {
        heading = "Final scores";
        action = '<button type="button" class="primary" data-cp-action="confirm_end" ' + ATTR + '="confirm_end"' + (!mine && can("confirm_end") ? "" : " disabled") + ">" + (mine ? "Waiting for the table…" : "Confirm final scores") + "</button>"
          + "<span>" + (waiting.length ? "Waiting for " + escape(waiting.join(", ")) : "") + "</span>";
      }
      return '<section class="' + CLASS + '-review" ' + ATTR + '="review"><h3>' + escape(heading) + "</h3>"
        + '<p class="' + CLASS + '-rv-note">Paint points + full set +' + statics().set_bonus + " · each cat picture +1 · trophies " + statics().trophies.join("/") + " · uncovered control cells subtract</p>"
        + '<div class="' + CLASS + '-rv-rows">' + rows + "</div>"
        + '<div class="' + CLASS + '-inline">' + action + "</div></section>";
    }

    function placeOverlay() {
      const wrap = byId("CanvasWrap");
      const canvas = byId("Canvas");
      const overlay = byId("Overlay");
      const controls = byId("Controls");
      if (!wrap || !canvas || !overlay || !view) return;
      const wrapBox = wrap.getBoundingClientRect();
      if (!wrapBox.width) return;
      lastWidth = wrapBox.width;
      const rectOf = (row, col) => {
        const node = canvas.querySelector('[data-cp-cell="' + row + "," + col + '"]');
        if (!node) return null;
        const box = node.getBoundingClientRect();
        return {
          left: box.left - wrapBox.left,
          top: box.top - wrapBox.top,
          right: box.right - wrapBox.left,
          bottom: box.bottom - wrapBox.top,
          width: box.width,
          height: box.height,
        };
      };
      const bounds = (boxes) => ({
        left: Math.min.apply(null, boxes.map((box) => box.left)),
        top: Math.min.apply(null, boxes.map((box) => box.top)),
        right: Math.max.apply(null, boxes.map((box) => box.right)),
        bottom: Math.max.apply(null, boxes.map((box) => box.bottom)),
      });
      const player = me();
      let html = "";
      statics().canvas.frames.forEach((frame) => {
        const boxes = frame.cells.map((cell) => rectOf(cell[0], cell[1])).filter(Boolean);
        if (!boxes.length) return;
        const box = bounds(boxes);
        const done = !!player && frame.cells.every((cell) => player.canvas[cell[0] + "," + cell[1]] !== undefined);
        html += '<div class="' + CLASS + "-frame" + (done ? " is-done" : "") + '" style="left:' + box.left + "px;top:" + box.top + "px;width:" + (box.right - box.left) + "px;height:" + (box.bottom - box.top) + 'px"><span>' + (done ? "🐱✓" : "🐱") + "</span></div>";
      });
      const dots = [];
      (player ? player.junctions : []).forEach((junction) => dots.push({ a: junction.a, b: junction.b, paint: junction.paint, preview: false }));
      const preview = ghost();
      if (preview) preview.check.junctions.forEach((junction) => dots.push({ a: junction.a, b: junction.b, paint: junction.paint, preview: true }));
      dots.forEach((entry) => {
        const boxA = rectOf(entry.a[0], entry.a[1]);
        const boxB = rectOf(entry.b[0], entry.b[1]);
        if (!boxA || !boxB) return;
        const x = (boxA.left + boxA.width / 2 + boxB.left + boxB.width / 2) / 2;
        const y = (boxA.top + boxA.height / 2 + boxB.top + boxB.height / 2) / 2;
        const paint = paintInfo(entry.paint);
        html += '<i class="' + CLASS + "-junction" + (entry.preview ? " is-preview" : "") + '" style="left:' + x + "px;top:" + y + "px;--cp-color:" + paint.hex + '">' + escape(paint.symbol) + "</i>";
      });
      let ghostBox = null;
      if (preview) {
        const boxes = preview.cells.map((cell) => rectOf(cell[0], cell[1])).filter(Boolean);
        if (boxes.length) {
          ghostBox = bounds(boxes);
          html += '<div class="' + CLASS + "-ghost-outline " + (preview.check.ok ? "is-ok" : "is-bad") + '" style="left:' + ghostBox.left + "px;top:" + ghostBox.top + "px;width:" + (ghostBox.right - ghostBox.left) + "px;height:" + (ghostBox.bottom - ghostBox.top) + 'px"></div>';
        }
      }
      overlay.innerHTML = html;
      if (controls) {
        controls.classList.toggle("hidden", !preview || !ghostBox);
        if (preview && ghostBox) {
          const barBox = controls.getBoundingClientRect();
          const centre = (ghostBox.left + ghostBox.right) / 2;
          const left = Math.max(4, Math.min(wrapBox.width - barBox.width - 4, centre - barBox.width / 2));
          let top = ghostBox.bottom + 6;
          if (top + barBox.height > wrapBox.height) top = ghostBox.top - barBox.height - 6;
          if (top < 0) top = Math.max(0, wrapBox.height - barBox.height);
          controls.style.left = left + "px";
          controls.style.top = top + "px";
        }
      }
    }

    function render() {
      if (!view || !statics()) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      byId("Turn").textContent = "TURN " + (view.turn + 1) + " · " + (view.mode === "advanced" ? "ADVANCED" : "BASIC");
      byId("State").textContent = statusText();
      byId("Results").innerHTML = renderReview();
      const pass = view.legal_actions.includes("pass")
        ? '<div class="' + CLASS + '-inline"><button type="button" data-cp-action="pass" ' + ATTR + '="pass"' + (can("pass") ? "" : " disabled") + ">Pass · end the game</button><span>No front piece fits your canvas.</span></div>"
        : "";
      byId("Board").innerHTML = '<div class="' + CLASS + '-main">'
        + '<section class="' + CLASS + '-section" ' + ATTR + '="market">' + renderMarket() + "</section>"
        + '<section class="' + CLASS + '-canvas-wrap" id="' + PREFIX + 'CanvasWrap" ' + ATTR + '="canvas">' + renderCanvas() + "</section>"
        + pass
        + "</div>"
        + '<div class="' + CLASS + '-side">'
        + '<section class="' + CLASS + '-section" ' + ATTR + '="stock">' + renderStock() + "</section>"
        + '<section class="' + CLASS + '-section" ' + ATTR + '="hand">' + renderHand() + "</section>"
        + '<section class="' + CLASS + '-section" ' + ATTR + '="players">' + renderPlayers() + "</section>"
        + renderLog()
        + "</div>";
      const controls = byId("Controls");
      if (controls) controls.innerHTML = renderControls();
      placeOverlay();
      explain.refresh();
      hintWidget.refresh();
    }

    function evaluatePlacement(player, color, cells) {
      const check = checkPlacement(player, color, cells);
      if (!check.ok) return null;
      const canvas = statics().canvas;
      const cost = statics().photo_cost;
      const gains = { paints: [], icons: 0, frames: [], control: 0 };
      let value = 0;
      check.junctions.forEach((junction) => {
        const paint = paintInfo(junction.paint);
        value += paint.points;
        if (!(player.paints[junction.paint] > 0)) value += 0.8;
        if (view.mode === "advanced") {
          value += player.photo_types.includes(junction.paint) ? 0.5 : (player.photo_types.length + 1 >= cost ? 2.5 : 0.5);
        } else {
          value += player.photo_progress + 1 >= cost ? 0.6 : 0.3;
        }
        gains.paints.push(junction.paint);
      });
      cells.forEach((cell) => {
        const icon = canvas.icons.find((entry) => entry.cell[0] === cell[0] && entry.cell[1] === cell[1]);
        if (icon && icon.color === color) { value += 3; gains.icons += 1; }
        const control = canvas.control.find((entry) => entry.cell[0] === cell[0] && entry.cell[1] === cell[1]);
        if (control) { value += 0.7 * control.value; gains.control += control.value; }
      });
      const occupied = new Set(Object.keys(player.canvas));
      cells.forEach((cell) => occupied.add(cell[0] + "," + cell[1]));
      canvas.frames.forEach((frame) => {
        const doneBefore = frame.cells.every((cell) => player.canvas[cell[0] + "," + cell[1]] !== undefined);
        const newly = frame.cells.filter((cell) => cells.some((other) => other[0] === cell[0] && other[1] === cell[1])).length;
        const covered = frame.cells.filter((cell) => occupied.has(cell[0] + "," + cell[1])).length;
        if (covered === frame.cells.length && !doneBefore) { value += 1.5; gains.frames.push(frame.id); }
        else value += 0.15 * newly;
      });
      const size = canvas.size;
      cells.forEach((cell) => {
        NEIGHBOURS.forEach((delta) => {
          const row = cell[0] + delta[0];
          const col = cell[1] + delta[1];
          if (row < 0 || col < 0 || row >= size || col >= size || occupied.has(row + "," + col)) return;
          let free = 0;
          NEIGHBOURS.forEach((inner) => {
            const nextRow = row + inner[0];
            const nextCol = col + inner[1];
            if (nextRow >= 0 && nextCol >= 0 && nextRow < size && nextCol < size && !occupied.has(nextRow + "," + nextCol)) free += 1;
          });
          if (free === 0) value -= 1.2;
        });
      });
      const touches = check.touches || {};
      Object.keys(touches).forEach((uid) => {
        const paint = mixPaint(color, player.pieces[uid].color);
        value += (paint ? 0.12 : 0.04) * touches[uid].length;
        if (paint && touches[uid].length < 2) value += 0.1;
      });
      return { value: value + 0.02 * cells.length, gains: gains };
    }

    function bestPlacement(player) {
      const size = statics().canvas.size;
      let best = null;
      view.front.forEach((piece, slot) => {
        const color = player.recolor || piece.color;
        orientationsOf(piece.shape).forEach((variant) => {
          const box = shapeBox(variant.cells);
          for (let row = 0; row + box.height <= size; row += 1) {
            for (let col = 0; col + box.width <= size; col += 1) {
              const cells = variant.cells.map((cell) => [row + cell[0], col + cell[1]]);
              const result = evaluatePlacement(player, color, cells);
              if (result && (!best || result.value > best.value)) {
                best = { slot: slot, color: color, row: row, col: col, value: result.value, gains: result.gains, piece: piece };
              }
            }
          }
        });
      });
      return best;
    }

    function hintSection(title, body) {
      return '<section class="obg-help-section"><h3>' + escape(title) + "</h3>" + body + "</section>";
    }

    function hintContent(language) {
      const zh = language !== "en";
      const text = (zhText, enText) => (zh ? zhText : enText);
      if (!view) {
        return hintSection(text("现在可以做什么", "What you can do now"), "<p>" + escape(text("游戏还没开始。准备好之后在 Room Control 里点 Start。", "The game has not started yet. Ready up, then press Start in Room Control.")) + "</p>");
      }
      const player = me();
      const blocks = [];
      let action;
      if (view.stage === "game_over") {
        action = text("本局已经结束。点终局面板里的 Play Again 再来一局。", "The game is over. Press Play Again on the final scores panel for another game.");
      } else if (view.stage === "final_review") {
        action = view.ready.includes(view.you)
          ? text("你已经确认，正在等其他人确认。", "You confirmed. Waiting for the other players.")
          : text("点 Confirm final scores 确认最终得分。", "Press Confirm final scores to confirm the final scores.");
      } else if (!player) {
        action = text("你在观战，不能操作。", "You are watching and cannot act.");
      } else if (view.active_player !== view.you) {
        action = text("现在轮到 " + nameOf(view.active_player) + "，等他操作完。", "It is " + nameOf(view.active_player) + "'s turn. Wait for them to finish.");
      } else {
        const parts = [];
        if (view.legal_actions.includes("place")) parts.push(text("从前排选 1 块拼图放到画板上", "pick 1 front-row piece and place it on your canvas"));
        if (view.legal_actions.includes("place_photo")) parts.push(text("放 1 张猫咪照片", "place a cat photo"));
        if (view.legal_actions.includes("play_card")) parts.push(text("打 1 张机会卡", "play 1 chance card"));
        if (view.legal_actions.includes("pass")) parts.push(text("放不下任何拼图，只能 Pass 结束本局", "nothing fits, so Pass ends the game"));
        action = parts.join(text("，或", ", or ")) + text("。", ".");
      }
      blocks.push(hintSection(text("现在可以做什么", "What you can do now"), "<p>" + escape(action) + "</p>"));

      if (player) {
        const cost = statics().photo_cost;
        const items = [];
        items.push(text("你：总分 " + player.score.total + "，颜料 " + player.score.paint_count + " 枚，已盖 " + player.score.covered + "/36 格。",
          "You: total " + player.score.total + ", " + player.score.paint_count + " paints, " + player.score.covered + "/36 cells covered."));
        if (view.mode === "advanced") {
          items.push(text("照片进度 " + player.photo_types.length + "/" + cost + " 种不同颜料，手里 " + player.photos + " 张照片。",
            "Photo progress " + player.photo_types.length + "/" + cost + " different paints, " + player.photos + " photos in hand."));
        } else {
          items.push(text("照片进度 " + player.photo_progress + "/" + cost + "，手里 " + player.photos + " 张照片。",
            "Photo progress " + player.photo_progress + "/" + cost + ", " + player.photos + " photos in hand."));
        }
        if (player.score.control > 0) {
          items.push(text("还没盖住控制格，现在要扣 " + player.score.control + " 分。", "Uncovered control cells cost you " + player.score.control + " points right now."));
        }
        const rivals = view.players.filter((member) => member.player_id !== view.you).sort((a, b) => b.score.total - a.score.total);
        if (rivals.length) {
          items.push(text("领先对手：" + rivals[0].name + " " + rivals[0].score.total + " 分。", "Leading rival: " + rivals[0].name + " on " + rivals[0].score.total + "."));
        }
        blocks.push(hintSection(text("当前局势", "Where you stand"), "<ul>" + items.slice(0, 4).map((item) => "<li>" + escape(item) + "</li>").join("") + "</ul>"));
      }

      const myTurn = player && view.stage === "playing" && view.active_player === view.you;
      if (myTurn) {
        const best = view.legal_actions.includes("place") ? bestPlacement(player) : null;
        const priorities = [];
        if (best && best.gains.paints.length) {
          const names = best.gains.paints.filter((paint, index, list) => list.indexOf(paint) === index).map((paint) => paintInfo(paint).emoji).join(" ");
          priorities.push({
            title: text("先混出颜料", "Mix paint first"),
            why: text("当前最好的摆法能混出 " + names + "，颜料既是分数也推进照片进度。", "The best placement right now mixes " + names + ", and paint is both score and photo progress."),
          });
        }
        if (best && best.gains.icons) {
          priorities.push({
            title: text("盖住雨虎图标", "Cover a rain-tiger icon"),
            why: text("用同色拼图盖住图标可以抽 1 张机会卡。", "Covering an icon with its matching colour draws a chance card."),
          });
        }
        if (best && best.gains.frames.length) {
          priorities.push({
            title: text("完成一幅猫咪图案", "Finish a cat picture"),
            why: text("把 2×2 虚线框填满，终局多 1 分。", "Filling a 2×2 frame scores 1 point at the end."),
          });
        }
        if (best && best.gains.control) {
          priorities.push({
            title: text("盖住控制格", "Cover a control cell"),
            why: text("没盖住的控制格会按印刷数字扣分。", "An uncovered control cell subtracts its printed value."),
          });
        }
        if (player.photos > 0) {
          priorities.push({
            title: text("用照片补单格的洞", "Use a photo on a single-cell hole"),
            why: text("照片是 1 格百搭块，颜色任选，不占用前排名额。", "A photo is a one-cell wild patch in any colour and does not use your front-row pick."),
          });
        }
        if (!priorities.length) {
          priorities.push({
            title: text("保持画板连通", "Keep the canvas open"),
            why: text("留出成片的空格，后面的拼图才放得下。", "Leave connected empty areas so later pieces still fit."),
          });
        }
        blocks.push(hintSection(text("优先级", "Priorities"), "<ol>" + priorities.slice(0, 3).map((item) => "<li><strong>" + escape(item.title) + "</strong><br>" + escape(item.why) + "</li>").join("") + "</ol>"));
        if (best) {
          const reasons = [];
          if (best.gains.paints.length) reasons.push(text("混出 " + best.gains.paints.map((paint) => paintInfo(paint).emoji).join(" ") + " 颜料", "mixes " + best.gains.paints.map((paint) => paintInfo(paint).emoji).join(" ") + " paint"));
          if (best.gains.icons) reasons.push(text("盖住雨虎图标抽卡", "covers a rain-tiger icon and draws a card"));
          if (best.gains.frames.length) reasons.push(text("完成猫咪图案", "finishes a cat picture"));
          if (best.gains.control) reasons.push(text("盖住 " + best.gains.control + " 分的控制格", "covers control worth " + best.gains.control));
          if (!reasons.length) reasons.push(text("不会混出颜料，但能占住空间", "mixes no paint but keeps your canvas open"));
          const label = text("前排第 " + (best.slot + 1) + " 块（" + best.piece.shape + "，" + colorName(best.color, true) + "）", "Front piece " + (best.slot + 1) + " (" + best.piece.shape + ", " + colorName(best.color, false) + ")");
          const body = "<p><strong>" + escape(label) + "</strong> " + escape(text("放到第 " + (best.row + 1) + " 行第 " + (best.col + 1) + " 列，", "at row " + (best.row + 1) + ", column " + (best.col + 1) + ", "))
            + escape(reasons.join(text("，", ", ")) + text("。", ".")) + "</p>";
          blocks.push(hintSection(text("建议这一步", "Suggested move"), body));
        }
      }
      return blocks.join("");
    }

    function togglePiece(slot) {
      if (!can("place")) return;
      if (selection && selection.kind === "piece" && selection.slot === slot) { selection = null; render(); return; }
      const size = statics().canvas.size;
      selection = { kind: "piece", slot: slot };
      orientation = { rotation: 0, flip: false };
      centreOn(Math.floor((size - 1) / 2), Math.floor((size - 1) / 2));
      render();
    }
    function togglePhoto() {
      if (!can("place_photo")) return;
      if (selection && selection.kind === "photo") { selection = null; render(); return; }
      const size = statics().canvas.size;
      selection = { kind: "photo", color: statics().colors[0].id };
      anchor = { row: Math.floor((size - 1) / 2), col: Math.floor((size - 1) / 2) };
      render();
    }
    function toggleCard(uid) {
      if (!can("play_card")) return;
      if (selection && selection.kind === "card" && selection.uid === uid) { selection = null; render(); return; }
      selection = { kind: "card", uid: uid, option: 0 };
      render();
    }
    function commit() {
      const preview = ghost();
      if (!preview || !preview.check.ok) return;
      if (preview.piece.kind === "photo") {
        if (!can("place_photo")) return;
        send({ type: "place_photo", row: anchor.row, col: anchor.col, color: preview.piece.color });
      } else {
        if (!can("place")) return;
        send({ type: "place", slot: preview.piece.slot, row: anchor.row, col: anchor.col, rotation: orientation.rotation, flip: orientation.flip });
      }
    }
    function playAgain() {
      if (busy || !sessionReady()) return;
      busy = true;
      socket.emit("room:start", { room_id: activeRoom });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { busy = false; render(); }, 8000);
    }
    function playCard() {
      if (!selection || selection.kind !== "card" || !can("play_card")) return;
      const player = me();
      const list = ((player && player.card_options) || {})[selection.uid] || [];
      const option = list[selection.option] || list[0];
      if (!option) return;
      send(Object.assign({ type: "play_card", card: selection.uid }, option));
    }

    function renderState(data) {
      if (!data || data.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id && currentRoomState.room_id !== data.room_id) return;
      const stepChanged = !view || data.room_id !== activeRoom || view.step !== data.view.step;
      activeRoom = data.room_id;
      view = data.view;
      busy = false;
      clearTimeout(requestTimer);
      if (stepChanged) selection = null;
      hideTip();
      render();
    }

    function syncRoomConfig(state) {
      const select = document.getElementById("catPaletteMode");
      const seed = document.getElementById("catPaletteSeed");
      if (!state || state.game_type !== GAME_ID || !select) return;
      const signature = JSON.stringify([state.room_id]);
      if (configSignature !== signature) {
        select.value = state.game_config && state.game_config.mode === "advanced" ? "advanced" : "basic";
        if (seed) seed.value = "";
        configSignature = signature;
      }
    }

    function syncRoom(room) {
      if (!room || room.game_type !== GAME_ID || room.status === "lobby" || activeRoom !== room.room_id) {
        view = null;
        selection = null;
        busy = false;
        clearTimeout(requestTimer);
        hideTip();
        help.close();
        explain.exit();
        hintWidget.close();
        byId("Lobby").classList.remove("hidden");
        byId("Table").classList.add("hidden");
      }
      activeRoom = room && room.game_type === GAME_ID ? room.room_id : null;
      syncRoomConfig(room);
    }

    panel.addEventListener("pointerdown", (event) => { press = { x: event.clientX, y: event.clientY }; moved = false; });
    panel.addEventListener("pointermove", (event) => { if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) moved = true; });
    panel.addEventListener("pointercancel", () => { moved = true; press = null; });
    panel.addEventListener("click", (event) => {
      if (moved) { moved = false; return; }
      const target = event.target;
      const slot = target.closest("[data-cp-slot]");
      if (slot && !slot.disabled) { togglePiece(Number(slot.dataset.cpSlot)); return; }
      const moveButton = target.closest("[data-cp-move]");
      if (moveButton) {
        const parts = moveButton.dataset.cpMove.split(",").map(Number);
        anchor.row += parts[0];
        anchor.col += parts[1];
        clampAnchor();
        render();
        return;
      }
      if (target.closest("[data-cp-rotate]")) {
        keepCentre(() => { orientation = { rotation: (orientation.rotation + 1) % 4, flip: orientation.flip }; });
        render();
        return;
      }
      if (target.closest("[data-cp-flip]")) {
        keepCentre(() => { orientation = { rotation: orientation.rotation, flip: !orientation.flip }; });
        render();
        return;
      }
      if (target.closest("[data-cp-commit]")) { commit(); return; }
      const color = target.closest("[data-cp-color]");
      if (color) {
        if (selection && selection.kind === "photo") { selection.color = color.dataset.cpColor; render(); }
        return;
      }
      const cell = target.closest("[data-cp-cell]");
      if (cell) {
        if (selection && (selection.kind === "piece" || selection.kind === "photo")) {
          const parts = cell.dataset.cpCell.split(",").map(Number);
          centreOn(parts[0], parts[1]);
          render();
        } else if (cell.dataset.cpTip) {
          showTip(cell);
        }
        return;
      }
      if (target.closest("[data-cp-photo]")) { togglePhoto(); return; }
      const card = target.closest("[data-cp-card]");
      if (card && !card.disabled) { toggleCard(card.dataset.cpCard); return; }
      const option = target.closest("[data-cp-option]");
      if (option && selection && selection.kind === "card") { selection.option = Number(option.dataset.cpOption); render(); return; }
      if (target.closest("[data-cp-play-card]")) { playCard(); return; }
      if (target.closest("[data-cp-play-again]")) { playAgain(); return; }
      const action = target.closest("[data-cp-action]");
      if (action && !action.disabled) { send({ type: action.dataset.cpAction }); return; }
      const tip = target.closest("[data-cp-tip]");
      if (tip && !tip.closest("button")) { showTip(tip); return; }
      if (selection && !target.closest("button, summary, details, ." + CLASS + "-controls")) { selection = null; render(); }
    });
    panel.addEventListener("pointerover", (event) => {
      if (event.pointerType !== "mouse") return;
      const node = event.target.closest("[data-cp-tip]");
      if (node && !node.closest("button")) showTip(node);
    });
    panel.addEventListener("pointerout", (event) => { if (event.target.closest("[data-cp-tip]")) hideTip(); });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        hideTip();
        if (selection) { selection = null; render(); }
        return;
      }
      if (!selection || (selection.kind !== "piece" && selection.kind !== "photo")) return;
      if (event.target && /INPUT|SELECT|TEXTAREA/.test(event.target.tagName)) return;
      const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
      if (moves[event.key]) {
        event.preventDefault();
        anchor.row += moves[event.key][0];
        anchor.col += moves[event.key][1];
        clampAnchor();
        render();
      } else if (event.key === "r" || event.key === "R") {
        if (selection.kind === "piece") { keepCentre(() => { orientation = { rotation: (orientation.rotation + 1) % 4, flip: orientation.flip }; }); render(); }
      } else if (event.key === "f" || event.key === "F") {
        if (selection.kind === "piece") { keepCentre(() => { orientation = { rotation: orientation.rotation, flip: !orientation.flip }; }); render(); }
      } else if (event.key === "Enter") {
        event.preventDefault();
        commit();
      }
    });
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", () => { hideTip(); placeOverlay(); });
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(() => {
        const wrap = byId("CanvasWrap");
        const width = wrap ? wrap.getBoundingClientRect().width : 0;
        if (width && Math.abs(width - lastWidth) > 1) placeOverlay();
      }).observe(panel);
    }

    byId("HintBtn").addEventListener("click", () => hintWidget.open());
    byId("HelpBtn").addEventListener("click", () => help.open());
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    window.showCatPaletteHeaderActions = (visible) => {
      byId("HeaderActions").style.display = visible ? "flex" : "none";
      const shell = panel.closest(".game-panel");
      if (shell) shell.classList.toggle("cp-active", Boolean(visible));
      if (!visible) { help.close(); explain.exit(); hintWidget.close(); hideTip(); }
      if (typeof syncRoomControlsExplainButton === "function") syncRoomControlsExplainButton();
    };
    window.getCatPaletteConfig = () => {
      const select = document.getElementById("catPaletteMode");
      const seedInput = document.getElementById("catPaletteSeed");
      const config = { mode: select && select.value === "advanced" ? "advanced" : "basic" };
      const seed = seedInput ? parseInt(seedInput.value, 10) : NaN;
      if (Number.isFinite(seed)) config.seed = seed;
      return config;
    };
    window.updateCatPaletteConfigUI = () => {
      const box = document.getElementById("catPaletteConfigBox");
      if (!box) return;
      const visible = typeof currentGameType !== "undefined" && currentGameType === GAME_ID
        && typeof currentRoomState !== "undefined" && !!currentRoomState && currentRoomState.status === "lobby";
      box.classList.toggle("hidden", !visible);
      box.setAttribute("aria-hidden", String(!visible));
    };
    window.renderCatPaletteGameState = renderState;
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => { if (busy) { busy = false; clearTimeout(requestTimer); render(); } });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined"
      && currentRoomState && currentRoomState.status !== "lobby"
      && lastGameStatePayload && lastGameStatePayload.room_id === currentRoomState.room_id) renderState(lastGameStatePayload);
    window.updateCatPaletteConfigUI();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
