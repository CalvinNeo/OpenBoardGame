(function () {
  "use strict";
  const GAME_ID = "got_five";
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const L = (en, zh) => ({ en, zh });
  const COLOR_ORDER = ["green", "pink", "blue", "red", "orange"];
  const COLOR_META = {
    green: { hex: "#2fb457", emoji: "🟩", en: "Green", zh: "绿" },
    pink: { hex: "#e58fc0", emoji: "🌸", en: "Pink", zh: "粉" },
    blue: { hex: "#2f9fd6", emoji: "🟦", en: "Blue", zh: "蓝" },
    red: { hex: "#e03a34", emoji: "🟥", en: "Red", zh: "红" },
    orange: { hex: "#f29a1f", emoji: "🟧", en: "Orange", zh: "橙" },
  };
  const SEATS = [
    { color: "#7c5cff", shape: "circle" },
    { color: "#0ea5a4", shape: "square" },
    { color: "#f97316", shape: "diamond" },
    { color: "#db2777", shape: "triangle" },
  ];
  const NOTCH_LABELS = ["<1", "1-2", "2-3", "3-4", "4-5", ">5"];
  const MARK_ORDER = ["", "exclude", "keep", "sure"];

  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { en: "Got Five!", zh: "五猜缤纷" },
    basic: {
      win: {
        en: "The first player to correctly call out their five hidden numbers wins immediately.",
        zh: "最先正确报出自己五枚隐藏数字的玩家立刻获胜。",
      },
      turn: {
        en: "Each turn, reveal one tile of a colour you choose, then use one face-up tile to ask a neighbour for a Sort or Compare clue.",
        zh: "每回合先从供应堆翻开一枚自选颜色的板块，再从明牌里选一枚向邻座要一条排序或比较线索。",
      },
      key: {
        en: "You can see everyone's tiles except your own, so every deduction comes from public tiles and clues.",
        zh: "你能看见所有人的板块，唯独看不见自己的，只能靠公开信息和线索做排除。",
      },
    },
    sections: [
      {
        id: "first_turn",
        label: { en: "First turn", zh: "快速上手" },
        html: {
          en: "<p>Each player has five tiles sorted from smallest to largest, with the numbers facing your opponents. You can read everyone else's numbers but never your own, and on your own stand you only see the colours.</p><p>On your turn you do two things in order. First reveal a tile by choosing a colour and flipping one tile of that colour into the face-up pool. Then ask for a clue by picking one face-up tile and asking a neighbour how it relates to your five hidden tiles.</p><p>Every revealed tile and every clue lets everyone cross more numbers off their deduction board.</p>",
          zh: "<p>每人面前有 5 枚按从小到大排好的板块，数字面朝向对手，所以你能看清所有人的数字，唯独不知道自己的。看自己的支架时，只能看到每枚板块的颜色。</p><p>轮到自己时做两件事，顺序不能反。先翻牌：从供应堆里选一种颜色抽 1 枚，正面朝上放进明牌池。然后要线索：从明牌池里选 1 枚，请邻座告诉你它和你自己 5 枚板块的关系。</p><p>每翻出一枚板块，或者每得到一条线索，所有人都会在自己的推理板上划掉新的不可能数字。</p>",
        },
      },
      {
        id: "clues",
        label: { en: "Sort and Compare", zh: "两种线索" },
        html: {
          en: "<p><b>Sort</b>: your neighbour places the chosen tile into one of the six notches of your sorting zone. The notch tells you which two of your tiles it falls between. If tile 37 lands in notch 2, it is larger than your first tile and smaller than your second.</p><p><b>Compare</b>: hold the chosen tile above any one of your five tiles and your neighbour answers only Yes or No, telling you whether the two tiles show the same number of dots (●). The colours do not need to match.</p><p>A tile used for a clue leaves the pool and stays in your clue zone, face up, for the rest of the game.</p>",
          zh: "<p><b>排序 Sort</b>：邻座把选中的板块插进你排序区的 6 个槽口之一。槽口位置说明这枚板块的数字落在你哪两枚板块之间。比如板块 37 落在第 2 个槽口，就表示它大于你的第 1 枚、小于你的第 2 枚。</p><p><b>比较 Compare</b>：把选中的板块举到你支架上任意一枚的上方，邻座只回答是或否，告诉你两枚板块的圆点 (●) 数量是否相同。颜色不必一样。</p><p>用过的板块会离开明牌池，留在你的线索区里，整局都公开。</p>",
        },
      },
      {
        id: "tiles",
        label: { en: "The 60 tiles", zh: "板块规律" },
        html: {
          en: "<p>The 60 tiles come in five colours, Green(🟩), Pink(🌸), Blue(🟦), Red(🟥) and Orange(🟧), twelve of each, and each number from 1 to 60 appears once.</p><ul><li>Colour follows the number. Green(🟩) holds 1, 6, 11 up to 56. Pink(🌸) holds 2, 7, 12 up to 57. Blue(🟦) holds 3, 8, 13 up to 58. Red(🟥) holds 4, 9, 14 up to 59. Orange(🟧) holds 5, 10, 15 up to 60.</li><li>Dots (●) repeat inside each colour. The first tile has one dot, the second has two, the third has three, and then the pattern repeats.</li></ul><p>Your five tiles are all different colours, so each slot has only twelve possible numbers, and a Compare answer about dots (●) narrows that to four.</p>",
          zh: "<p>60 枚板块分成 Green(🟩)、Pink(🌸)、Blue(🟦)、Red(🟥)、Orange(🟧) 五种颜色，每种 12 枚，数字 1 到 60 各出现一次。</p><ul><li>颜色由数字决定。Green(🟩) 是 1、6、11 一直到 56，Pink(🌸) 是 2、7、12 一直到 57，Blue(🟦) 是 3、8、13 一直到 58，Red(🟥) 是 4、9、14 一直到 59，Orange(🟧) 是 5、10、15 一直到 60。</li><li>圆点 (●) 按同色内的顺序循环：每种颜色的第 1 枚 1 个点，第 2 枚 2 个点，第 3 枚 3 个点，然后重复。</li></ul><p>因为你的 5 枚板块颜色各不相同，每个槽位的候选只有同色的 12 个数字，再用一条关于圆点 (●) 的比较线索就能缩小到 4 个。</p>",
        },
      },
      {
        id: "shout",
        label: { en: "Shouting", zh: "抢答与出局" },
        html: {
          en: "<p>You get a single chance. At any moment, even when it is not your turn, shout GOT FIVE! and list your five numbers in ascending order.</p><ul><li>All five correct wins the game immediately.</li><li>One or more mistakes eliminates you. Your stand stays visible and the others keep playing.</li><li>If everyone but one player has guessed wrong, the last player standing wins automatically.</li></ul><p>Whenever a deduction goes wrong, wipe your board and start over. All revealed tiles and clues stay on the table.</p>",
          zh: "<p>你只有一次机会。任何时候都可以喊 GOT FIVE!，不必等到自己的回合，然后按从小到大报出 5 个数字。</p><ul><li>5 个全对，你立刻获胜。</li><li>只要错 1 个，你就出局，支架仍然公开，剩下的玩家继续。</li><li>如果只剩 1 位玩家没有猜错过，这位玩家自动获胜。</li></ul><p>推理走偏时不用慌，可以擦掉推理板重新整理，因为所有翻开的板块和线索都还摆在桌上。</p>",
        },
      },
      {
        id: "tips",
        label: { en: "Deduction tips", zh: "推理技巧" },
        html: {
          en: "<ul><li>Start with elimination. Numbers on opponents' stands, in the pool and in any clue zone can never be yours.</li><li>Sort clues are strongest early because one notch sets upper and lower bounds for all five slots at once.</li><li>When a slot has only a few candidates, ask a Compare clue about it. The dots (●) answer removes two thirds of them in one go.</li><li>Reveal the colour where you still have the most candidates, since a revealed tile always rules out one possibility for you.</li><li>Do not shout while you are unsure. One wrong call and you are out.</li></ul>",
          zh: "<ul><li>先做排除：对手支架上的数字、明牌池和所有线索区里的板块都不可能是你的。</li><li>排序线索在开局最有用，它同时给 5 个槽位划出上下界。</li><li>当某个槽位只剩几个候选时，对它做比较线索，圆点 (●) 相同与否能一次砍掉三分之二。</li><li>翻牌时选自己候选最多的颜色，因为翻出的板块一定会排除掉你的一个候选。</li><li>不确定就先别喊，猜错一次就没有第二次。</li></ul>",
        },
      },
    ],
  };

  const EXPLANATIONS = {
    hint: L("Hint shows what you can do right now and which clue gives the most information in your situation.", "Hint 会告诉你现在能做什么，以及哪条线索在当前局面下信息量最大。"),
    status: L("Shows the turn number, the current step and who is acting. The red GOT FIVE! button appears here whenever you may call your numbers.", "显示回合数、当前步骤和正在行动的玩家。你可以报数时，这里会出现红色的 GOT FIVE! 按钮。"),
    stand: L("Your five tiles, sorted from smallest (slot 1) to largest (slot 5). You only see their colours until the game ends. Under them are your own clues: Sort tiles grouped by notch, and Compare tiles under the slot they were compared with.", "你的 5 枚板块，按从小到大排列（第 1 格最小，第 5 格最大）。对局结束前你只能看到颜色。下方是你的线索区：排序板块按槽口分组，比较板块放在所比较的那一格下面。"),
    pool: L("The face-up tiles near the supply. On your turn you first reveal one tile of a chosen colour into this pool, then pick a pool tile and ask a clue about it.", "供应堆旁的面朝上板块。轮到你时先选一种颜色翻开一枚放进这里，再从这里选一枚去要线索。"),
    opponents: L("Every other player's stand is visible to you. Use their tiles to rule numbers out. The counts show how many clues each player has collected.", "其他玩家的支架对你完全可见，可以用它们排除数字。数字显示每位玩家已经拿到多少条线索。"),
    board: L("Your deduction board: all 60 tiles by colour. Crossed-out tiles are public and cannot be yours. Click a tile to cycle your own marks between ruled out, possible and sure.", "你的推理板：按颜色列出全部 60 枚板块。被划掉的是已公开的板块，不可能是你的。点击格子可在“排除、保留、确定”之间循环标记。"),
    final: L("Final result. Everyone sees all five stands and every player must confirm before Play Again becomes available in Room Control.", "终局结算。所有人都会看到全部支架，每位玩家确认后，Room Control 才会开放 Play Again。"),
    dock: L("Opens the deduction board as an overlay so you can check your marks while choosing a clue.", "把推理板以浮层方式打开，方便在选线索时查看标记。"),
    reveal: L("Reveal the top tile of this colour from the supply into the face-up pool. Everyone sees its number and dots, so it is ruled out for every player.", "从供应堆翻开该颜色的一枚板块放进明牌池。所有人都能看到它的数字和圆点，因此它对每位玩家都被排除。"),
    sort: L("Ask your neighbour to place the selected tile in your sorting zone. The notch tells you which two of your tiles it falls between.", "请邻座把选中的板块放进你的排序区。槽口位置会告诉你它落在你哪两枚板块之间。"),
    compare: L("Ask your neighbour whether the selected tile and one of your tiles have the same number of dots. Then click the slot you want to compare.", "问邻座选中的板块与你某一枚板块的圆点数是否相同，然后点击要比较的那一格。"),
    slot: L("Choose this slot for the Compare clue.", "选择这一格来做比较线索。"),
    neighbor: L("Choose which neighbour answers your question. The answer is the same either way because it comes from the tiles themselves.", "选择由哪位邻座回答。答案由板块本身决定，所以选谁都一样。"),
    guess: L("Open the GOT FIVE! sheet and list your five numbers. You get one call: all five correct wins, any mistake eliminates you.", "打开 GOT FIVE! 面板并报出你的 5 个数字。你只有一次机会：全对获胜，错一个就出局。"),
    confirm_end: L("Confirm the final result. Play Again unlocks only after every player confirms.", "确认终局结果。所有玩家都确认后才会开放 Play Again。"),
    note: L("Click this slot, then click a highlighted tile on the board to write it here. Tiles that are already crossed out cannot be chosen. It is a private note and is not sent anywhere.", "点这个槽位，再点推理板上亮起的格子，把数字填进来。已被叉掉的格子不能选。这只是你的私人笔记，不会发送给任何人。"),
    opponent: L("Another player's stand, visible to you from smallest to largest. Their tiles can never be yours, and their clue count shows how far along their deduction is.", "另一位玩家的支架，按从小到大显示。他们的板块不可能是你的，线索数量可以看出他们推理到了哪一步。"),
    cell: L("Click to mark this tile: ruled out, possible, sure, blank. While a slot button above is active, clicking a highlighted tile writes it into that slot instead. Marks are private notes.", "点击给这枚板块做标记：排除、保留、确定、空白，依次循环。如果上方的槽位按钮已激活，点击亮起的格子会把它填进该槽位。标记只是私人笔记。"),
    pick: L("Choose this number for the slot. Tiles already crossed out are public and cannot be yours.", "为这一格选择该数字。被划掉的是已公开的板块，不可能是你的。"),
    guess_submit: L("Submit your five numbers. This is your single call and cannot be undone.", "提交你的 5 个数字。这是你唯一的一次报数，不能撤销。"),
    guess_cancel: L("Close the sheet without calling.", "关闭面板，暂不报数。"),
  };

  function init() {
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
    const panel = document.getElementById("gotFivePanel");
    if (!panel || panel.dataset.initialized) return;
    panel.dataset.initialized = "true";
    const $ = (suffix) => document.getElementById("gotFive" + suffix);
    const dialog = $("GuessDialog");

    let view = null;
    let activeRoom = null;
    let busy = false;
    let requestTimer = null;
    let tipTimer = null;
    let press = null;
    let moved = false;
    let selectedTile = null;
    let clueKind = null;
    let neighbor = null;
    let marks = {};
    let notes = ["", "", "", "", ""];
    let boardOpen = false;
    let noteSlot = null;
    let guessDraft = [null, null, null, null, null];
    let guessArmed = false;
    let storageKey = "";

    const isEn = () => (typeof window.obgHelpLang === "function" ? window.obgHelpLang() === "en" : false);
    const t = (en, zh) => (isEn() ? en : zh);
    const me = () => view?.players.find((p) => p.player_id === view.you) || null;
    const player = (id) => view?.players.find((p) => p.player_id === id) || null;
    const name = (id) => player(id)?.name || "Player";
    const can = (kind) => !busy && !!view?.legal_actions?.includes(kind);
    const isDesktop = () => window.matchMedia("(min-width:900px)").matches;
    const seat = (id) => SEATS[Math.max(0, view?.players.findIndex((p) => p.player_id === id) ?? 0) % SEATS.length];
    const colorLabel = (color) => {
      const meta = COLOR_META[color];
      return meta ? `${meta.emoji} ${t(meta.en, meta.zh)}` : color;
    };
    const slotLabel = (index) => (isEn() ? `Slot ${index + 1}` : `第 ${index + 1} 格`);
    const notchText = (notch) => {
      if (notch <= 0) return t("before slot 1", "第 1 格之前");
      if (notch >= 4) return t("after slot 5", "第 5 格之后");
      return isEn() ? `between slots ${notch} and ${notch + 1}` : `第 ${notch} 与第 ${notch + 1} 格之间`;
    };
    const pips = (dots) => [1, 2, 3].map((i) => `<i class="gf-pip${i <= dots ? " on" : ""}"></i>`).join("");

    function tileHTML(tile, size = "", attrs = "") {
      const meta = COLOR_META[tile.color] || { hex: "#889" };
      const hidden = tile.number == null;
      return `<span class="gf-tile ${size}" style="--gf-color:${meta.hex}" ${attrs}><b>${hidden ? "?" : tile.number}</b><span class="gf-pips">${hidden ? "" : pips(tile.dots)}</span></span>`;
    }
    function tileTip(tile) {
      const meta = COLOR_META[tile.color] || { hex: "#889", emoji: "", en: tile.color, zh: tile.color };
      if (tile.number == null) return L(`${meta.emoji} ${meta.en}. The number is hidden from you.`, `${meta.emoji} ${meta.zh}色。数字对你不可见。`);
      return L(`${meta.emoji} ${meta.en} ${tile.number} with ${tile.dots} dot${tile.dots === 1 ? "" : "s"}. Face-up tiles are public and can never be yours.`, `${meta.emoji} ${meta.zh}色 ${tile.number}，${tile.dots} 个圆点。已公开的板块不可能是你的。`);
    }
    function marker(id) {
      const s = seat(id);
      return `<span class="gf-marker ${s.shape}" style="--seat-color:${s.color}" aria-hidden="true"></span>`;
    }
    function publicNumbers() {
      const set = new Set();
      if (!view) return set;
      view.pool.forEach((tile) => set.add(tile.number));
      view.players.forEach((p) => {
        p.clues.forEach((clue) => set.add(clue.tile));
        if (!p.stand_hidden) p.stand.forEach((slot) => { if (slot.number != null) set.add(slot.number); });
      });
      return set;
    }
    const pickText = (value) => (typeof value === "string" ? value : isEn() ? value.en : value.zh);

    const explanations = EXPLANATIONS;
    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-got-five-explain",
      explanations: EXPLANATIONS,
      root: () => panel,
      button: $("ExplainBtn"),
      bypass: ["#gotFiveHelpBtn", "#gotFiveExplainBtn", "#gotFiveHintBtn", "[data-gf-close]", "[data-gf-cancel]"],
    });
    const hint = typeof window.obgCreateHint === "function"
      ? window.obgCreateHint({
          gameId: GAME_ID,
          button: $("HintBtn"),
          title: L("Hint", "提示"),
          onOpen: () => { explain.exit(); help.close(); hideTip(); },
          render: (language) => hintHTML(language === "en"),
        })
      : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    function clueText(record) {
      const who = name(record.player);
      if (record.kind === "sort") {
        return isEn()
          ? `${who} sorted tile ${record.tile} ${notchText(record.notch)}`
          : `${who} 把 ${record.tile} 排到${notchText(record.notch)}`;
      }
      return isEn()
        ? `${who} compared tile ${record.tile} with slot ${record.slot + 1}: ${record.same ? "Yes" : "No"}`
        : `${who} 用 ${record.tile} 比较第 ${record.slot + 1} 格：${record.same ? "是" : "否"}`;
    }
    function lastActionText() {
      if (view.last_clue) return clueText(view.last_clue);
      if (view.last_reveal) return isEn() ? `${name(view.last_reveal.player)} revealed ${view.last_reveal.tile}` : `${name(view.last_reveal.player)} 翻出了 ${view.last_reveal.tile}`;
      return "";
    }
    function logText(entry) {
      if (entry.kind === "reveal") return isEn() ? `${name(entry.player)} revealed ${entry.tile}.` : `${name(entry.player)} 翻出了 ${entry.tile}。`;
      if (entry.kind === "sort" || entry.kind === "compare") return clueText(entry) + ".";
      if (entry.kind === "guess_ok") return isEn() ? `${name(entry.player)} called GOT FIVE! and was right: ${entry.numbers.join(", ")}.` : `${name(entry.player)} 喊出 GOT FIVE! 并全部猜对：${entry.numbers.join("、")}。`;
      if (entry.kind === "guess_fail") return isEn() ? `${name(entry.player)} called GOT FIVE! and was wrong: ${entry.numbers.join(", ")}.` : `${name(entry.player)} 喊出 GOT FIVE! 但猜错了：${entry.numbers.join("、")}。`;
      return "";
    }

    function statusInfo() {
      const self = me();
      if (["final_review", "game_over"].includes(view.stage)) {
        return { title: t("Final result", "终局结算"), detail: t("Review the table below and confirm.", "查看下方结算并确认。") };
      }
      if (self && !self.alive) {
        return { title: t("You are out", "你已出局"), detail: t("Your stand is public now. Watch the others finish.", "你的支架已公开，旁观其余玩家对局。") };
      }
      if (view.active_player === view.you) {
        if (view.stage === "reveal") {
          return { title: t("Your turn · Step 1: reveal a tile", "轮到你 · 第 1 步：翻牌"), detail: t("Choose a colour below. The tile joins the face-up pool.", "在下方选一种颜色，翻开的板块会进入明牌池。") };
        }
        return { title: t("Your turn · Step 2: ask for a clue", "轮到你 · 第 2 步：要线索"), detail: t("Pick a face-up tile, then choose Sort or Compare.", "点一枚明牌，再选择排序或比较。") };
      }
      const step = view.stage === "reveal" ? t("revealing a tile", "正在翻牌") : t("asking for a clue", "正在要线索");
      return { title: `${marker(view.active_player)} ${esc(name(view.active_player))} ${t("is playing", "行动中")}`, detail: step };
    }
    function renderStatus() {
      const info = statusInfo();
      const stageLabel = {
        reveal: t("STEP 1 · REVEAL", "第 1 步 · 翻牌"),
        clue: t("STEP 2 · CLUE", "第 2 步 · 线索"),
        final_review: t("FINAL", "终局"),
        game_over: t("OVER", "结束"),
      }[view.stage] || view.stage;
      const last = lastActionText();
      const guess = can("guess")
        ? `<button type="button" class="gf-guess-btn" data-gf-guess data-got-five-explain="guess">GOT FIVE!</button>`
        : "";
      return `<div class="gf-status-main"><span class="gf-status-turn">${t("TURN", "回合")} ${view.turn} · ${stageLabel}</span><strong>${info.title}</strong><span>${esc(info.detail)}${last ? ` · ${esc(last)}` : ""}</span></div>${guess}`;
    }

    function renderStand() {
      const self = me();
      if (!self) return `<div class="gf-caption"><h3>${t("TABLE", "牌桌")}</h3></div>`;
      const target = clueKind === "compare" && selectedTile != null;
      const slots = self.stand.map((tile, index) => {
        const compares = self.clues.filter((c) => c.kind === "compare" && c.slot === index);
        const chips = compares.map((c) => `<span class="gf-cmp ${c.same ? "yes" : "no"}" data-gf-tip="${esc(pickText(tileTip(c.tile_info)))}">${tileHTML(c.tile_info, "s")}<em class="${c.same ? "yes" : "no"}">${c.same ? "✓" : "✕"}</em></span>`).join("");
        const body = tileHTML(tile, "l");
        const label = `<span class="gf-slot-label">${slotLabel(index)}</span>`;
        const tip = esc(isEn()
          ? `Slot ${index + 1}${index === 0 ? " (smallest)" : index === 4 ? " (largest)" : ""}. ${COLOR_META[tile.color]?.en || tile.color}. The number is hidden from you.`
          : `第 ${index + 1} 格${index === 0 ? "（最小）" : index === 4 ? "（最大）" : ""}。${COLOR_META[tile.color]?.zh || tile.color}色。数字对你不可见。`);
        const head = target
          ? `<button type="button" class="gf-slot is-target" data-gf-slot="${index}" data-got-five-explain="slot">${body}${label}</button>`
          : `<div class="gf-slot" data-gf-tip="${tip}">${body}${label}</div>`;
        return `<div class="gf-slot-col">${head}<div class="gf-slot-compare">${chips}</div></div>`;
      }).join("");
      const notches = NOTCH_LABELS.map((label, notch) => {
        const items = self.clues.filter((c) => c.kind === "sort" && c.notch === notch);
        return `<div class="gf-notch" data-gf-tip="${esc(notchText(notch))}"><small>${label}</small><div class="gf-notch-tiles">${items.map((c) => `<span data-gf-tip="${esc(pickText(tileTip(c.tile_info)))}">${tileHTML(c.tile_info, "s")}</span>`).join("") || `<span class="gf-empty">·</span>`}</div></div>`;
      }).join("");
      return `<div class="gf-caption"><h3>${t("YOUR STAND", "你的支架")}</h3><span>${t("smallest → largest", "小 → 大")} · ${t("Sort clues", "排序线索")} · ${t("Compare clues", "比较线索")}</span></div>`
        + `<div class="gf-stand-slots">${slots}</div><div class="gf-notches">${notches}</div>`;
    }

    function renderPool() {
      const fresh = view.last_reveal?.tile;
      const tiles = view.pool.map((tile) => {
        const selectable = can("ask");
        const selected = selectedTile === tile.number;
        const classes = ["gf-pool-tile", selectable ? "is-selectable" : "", selected ? "is-selected" : "", fresh === tile.number ? "is-new" : ""].filter(Boolean).join(" ");
        const inner = tileHTML(tile);
        return selectable
          ? `<button type="button" class="${classes}" data-gf-tile="${tile.number}" data-got-five-explain="tile_${tile.number}" aria-pressed="${selected}">${inner}</button>`
          : `<div class="${classes}" data-gf-tip="${esc(pickText(tileTip(tile)))}">${inner}</div>`;
      }).join("");
      const supply = COLOR_ORDER.map((color) => `<span><i class="gf-swatch" style="--gf-color:${COLOR_META[color].hex}"></i> ${view.supply_by_color[color]}</span>`).join("");
      let actions = "";
      if (can("reveal")) {
        actions = `<div class="gf-actions"><div class="gf-color-buttons">${COLOR_ORDER.map((color) => {
          const count = view.supply_by_color[color];
          return `<button type="button" class="gf-color-btn" style="--gf-color:${COLOR_META[color].hex}" data-gf-reveal="${color}" data-got-five-explain="reveal" ${count ? "" : "disabled"}><span>${colorLabel(color)}</span><small>${count} ${t("left", "张")}</small></button>`;
        }).join("")}</div></div>`;
      } else if (can("ask")) {
        const nbs = view.neighbors || [];
        const who = neighbor && nbs.includes(neighbor) ? neighbor : nbs[0];
        const neighborBar = nbs.length > 1
          ? `<div class="gf-neighbors">${t("Ask", "询问")}: ${nbs.map((id) => `<button type="button" data-gf-neighbor="${esc(id)}" data-got-five-explain="neighbor" aria-pressed="${who === id}">${marker(id)} ${esc(name(id))}</button>`).join("")}</div>`
          : "";
        const picked = selectedTile != null ? view.pool.find((x) => x.number === selectedTile) : null;
        const bar = picked
          ? `<div class="gf-ask-bar">${tileHTML(picked, "s")}<span>${t("Ask a clue with this tile", "用这枚板块要线索")}</span><button type="button" data-gf-sort data-got-five-explain="sort">${t("Sort", "排序")}</button><button type="button" data-gf-compare data-got-five-explain="compare" aria-pressed="${clueKind === "compare"}">${t("Compare", "比较")}</button></div>`
          : `<div class="gf-hintline">${t("Tap a face-up tile to see Sort and Compare.", "点一枚明牌，出现排序和比较按钮。")}</div>`;
        const next = clueKind === "compare" && picked
          ? `<div class="gf-hintline">${t("Now tap one of your own slots above.", "现在点上方你自己支架的一格。")}</div>`
          : "";
        actions = `<div class="gf-actions gf-ask">${neighborBar}${bar}${next}</div>`;
      }
      return `<div class="gf-caption"><h3>${t("FACE-UP POOL", "明牌池")}</h3><span>${view.pool.length} ${t("tiles", "枚")} · ${t("Supply", "供应堆")} ${view.supply_total}</span></div>`
        + `<div class="gf-pool-row"><div class="gf-pool-tiles">${tiles}</div><div class="gf-supply">${supply}</div></div>${actions}`;
    }

    function renderOpponents() {
      const others = view.players.filter((p) => p.player_id !== view.you);
      if (!others.length) return "";
      const cards = others.map((p) => {
        const stand = p.stand.map((tile) => `<div data-gf-tip="${esc(pickText(tileTip(tile)))}">${tileHTML(tile)}</div>`).join("");
        const chips = p.clues.map((c) => {
          const badge = c.kind === "compare" ? `<em class="${c.same ? "yes" : "no"}">${c.same ? "✓" : "✕"}</em>` : "";
          return `<span class="gf-cmp ${c.kind === "compare" && !c.same ? "no" : ""}" data-gf-tip="${esc(clueText({ ...c, player: p.player_id }))}">${tileHTML(c.tile_info, "s")}${badge}</span>`;
        }).join("");
        const status = !p.alive ? t("OUT", "出局") : p.is_active ? t("PLAYING", "行动中") : "";
        return `<article class="gf-opp ${p.is_active ? "is-active" : ""} ${p.alive ? "" : "is-out"}" data-got-five-explain="opponent">`
          + `<div class="gf-opp-head">${marker(p.player_id)}<strong>${esc(p.name)}</strong><small>${status}</small></div>`
          + `<div class="gf-opp-stand">${stand}</div>`
          + `<div class="gf-opp-clues"><span><b>${p.clues.length}</b> ${t("clues", "条线索")}</span>${chips}</div></article>`;
      }).join("");
      return `<div class="gf-caption"><h3>${t("OPPONENTS", "对手")}</h3><span>${t("their tiles are visible to you", "他们的板块对你可见")}</span></div><div class="gf-opponents">${cards}</div>`;
    }

    function renderBoard() {
      const pub = publicNumbers();
      const self = me();
      const rows = COLOR_ORDER.map((color) => {
        const meta = COLOR_META[color];
        const cells = view.catalog.filter((tile) => tile.color === color).map((tile) => {
          const isPublic = pub.has(tile.number);
          const mark = marks[tile.number] || "";
          const crossed = isPublic || mark === "exclude";
          const classes = ["gf-cell", isPublic ? "is-public" : "", mark ? `mark-${mark}` : "", noteSlot != null && !crossed ? "is-pickable" : ""].filter(Boolean).join(" ");
          return `<button type="button" class="${classes}" style="--gf-color:${meta.hex}" data-gf-cell="${tile.number}" data-got-five-explain="cell" ${isPublic ? "disabled" : ""} data-gf-tip="${esc(pickText(tileTip(tile)))}"><b>${tile.number}</b><span class="gf-pips">${pips(tile.dots)}</span></button>`;
        }).join("");
        return `<div class="gf-board-row"><i class="gf-swatch" style="--gf-color:${meta.hex}"></i>${cells}</div>`;
      }).join("");
      const noteBoxes = self
        ? self.stand.map((slot, index) => {
            const value = notes[index] || "";
            const active = noteSlot === index;
            const label = `${slotLabel(index)}: ${value || t("empty", "未填")}`;
            return `<button type="button" class="gf-note" style="--gf-color:${COLOR_META[slot.color]?.hex || "#889"}" data-gf-note-btn="${index}" data-got-five-explain="note" aria-pressed="${active}" aria-label="${esc(label)}"><small>${index + 1}</small><b>${esc(value)}</b></button>`;
          }).join("")
        : "";
      const legend = noteSlot != null
        ? t(`Pick a tile for slot ${noteSlot + 1}: tap a highlighted tile. Tap the slot button again to cancel.`, `为第 ${noteSlot + 1} 格选数字：点亮起的格子填入。再点一次按钮取消。`)
        : t("Struck through = already public. Click a tile: ✕ ruled out, ★ possible, ✓ sure.", "被划掉的表示已公开。点击格子：✕ 排除，★ 保留，✓ 确定。");
      return (noteBoxes ? `<div class="gf-notes">${noteBoxes}</div>` : "")
        + `<div class="gf-board-grid">${rows}</div>`
        + `<p class="gf-board-legend">${esc(legend)}</p>`;
    }

    function renderFinal() {
      if (!["final_review", "game_over"].includes(view.stage)) return "";
      const winnerNames = view.winners.map((id) => name(id)).join(" & ");
      const heading = view.winners.length > 1 ? t("Draw", "平局") : `${esc(winnerNames)} ${t("wins", "获胜")}`;
      const reason = {
        solved: t("A correct GOT FIVE! call ended the game.", "有玩家正确喊出 GOT FIVE!，对局结束。"),
        last_standing: t("Everyone else guessed wrong. The last player standing wins.", "其余玩家都猜错了，最后留在局中的玩家获胜。"),
        no_tiles: t("No tiles were left to question, so the remaining players share the win.", "没有可用于提问的板块了，留在局中的玩家平分胜利。"),
      }[view.end_reason] || "";
      const rows = view.players.map((p) => {
        const won = view.winners.includes(p.player_id);
        const state = won ? t("Winner", "获胜") : p.alive ? t("Still in", "仍在局中") : t("Out · wrong call", "出局 · 猜错");
        const tiles = p.stand.map((tile) => tileHTML(tile, "s")).join("");
        const guess = p.guess && !won ? `<small>${t("called", "报数")} ${p.guess.join(", ")}</small>` : "";
        return `<div class="gf-final-row">${marker(p.player_id)}<span class="gf-name">${esc(p.name)}</span><span>${state}</span><span class="gf-tiles">${tiles}</span><small>${p.clues.length} ${t("clues", "条线索")} · ${p.turns} ${t("turns", "回合")}</small>${guess}</div>`;
      }).join("");
      const ready = view.ready.includes(view.you);
      const action = view.stage === "game_over"
        ? `<span>${t("All results confirmed · use Play Again in Room Control.", "全部确认完毕 · 请在 Room Control 中使用 Play Again。")}</span>`
        : view.you
          ? `<button type="button" data-gf-confirm data-got-five-explain="confirm_end" ${ready || busy ? "disabled" : ""}>${ready ? t("Waiting for the table…", "等待其他玩家确认…") : t("Confirm result", "确认结果")}</button><span>${view.ready.length}/${view.players.length} ${t("confirmed", "已确认")}</span>`
          : "";
      return `<h3>${heading}</h3><p>${esc(reason)}</p>${rows}<div class="gf-final-actions">${action}</div>`;
    }

    function renderLog() {
      return view.history.slice(-30).reverse().map((entry) => `<p>${esc(logText(entry))}</p>`).join("") || `<p>${t("No actions yet.", "暂无行动。")}</p>`;
    }

    function hintHTML(language) {
      const en = language === "en";
      const h = (e, z) => (en ? e : z);
      if (!view) return `<p>${h("Start a game to get advice.", "开局后会给出建议。")}</p>`;
      const self = me();
      if (!self) return `<p>${h("Spectators do not get hints.", "旁观者不提供提示。")}</p>`;
      if (!self.alive) return `<p>${h("You are out. Watch which clues the remaining players collect.", "你已出局。可以观察其余玩家拿到了哪些线索。")}</p>`;
      if (["final_review", "game_over"].includes(view.stage)) {
        return `<p>${h("The game is over. Review the stands and confirm the result.", "对局已结束。查看支架并确认结果。")}</p>`;
      }
      const a = view.analysis;
      const parts = [];
      const now = view.active_player === view.you
        ? (view.stage === "reveal"
            ? h("It is your turn. Reveal one tile: pick the colour where you still have the most candidates.", "轮到你翻牌：选你候选数最多的那种颜色。")
            : h("It is your turn. Pick a face-up tile and ask for a clue.", "轮到你选一枚明牌去要线索。"))
        : h(`It is ${name(view.active_player)}'s turn. Use the time to update your board.`, `现在是 ${name(view.active_player)} 的回合。趁这段时间整理推理板。`);
      parts.push(`<p><b>${h("Right now", "现在")}</b>: ${esc(now)}</p>`);
      if (a) {
        const total = a.truncated ? `${a.total}+` : String(a.total);
        const slots = a.slots.map((slot, index) => {
          const list = slot.count <= 4 ? ` (${slot.candidates.join(", ")})` : "";
          return `${slotLabel(index)} ${colorLabel(slot.color)}: <b>${slot.count}</b>${esc(list)}`;
        }).join(" · ");
        parts.push(`<p><b>${h("Where you stand", "当前局面")}</b>: ${h("about", "约")} <b>${esc(total)}</b> ${h("possible rows remain.", "种可能的排列。")}</p><p>${slots}</p>`);
        if (a.solved && a.answer) {
          parts.push(`<p><b>${h("You can shout", "可以报数了")}</b>: ${h("only one row fits every clue. Call GOT FIVE! with", "所有线索只容许一种排列。立刻报出")} <b>${a.answer.join(", ")}</b>.</p>`);
        } else if (a.suggestion) {
          const s = a.suggestion;
          const what = s.clue === "sort"
            ? h(`Ask SORT with tile ${s.tile}.`, `用 ${s.tile} 做排序线索。`)
            : h(`Ask COMPARE with tile ${s.tile} against slot ${s.slot + 1}.`, `用 ${s.tile} 对第 ${s.slot + 1} 格做比较线索。`);
          const why = s.clue === "sort"
            ? h("A notch sets bounds for all five slots at once, so it cuts the most possibilities for one question.", "一个槽口会同时给 5 个槽位划出上下界，一问就能砍掉最多可能。")
            : h(`A yes or no on dots (●) removes two thirds of the candidates in that slot.`, "圆点 (●) 相同与否能把那一格的候选一次砍掉三分之二。");
          parts.push(`<p><b>${h("Best next clue", "最佳下一步")}</b>: ${esc(what)} ${h("It should leave about", "预计还剩约")} <b>${s.expected_remaining}</b> ${h("of", "／")} ${s.sample_size} ${h("sampled rows.", "个样本排列。")}</p><p><b>${h("Why", "理由")}</b>: ${esc(why)}</p>`);
        } else if (a.reveal_color) {
          parts.push(`<p><b>${h("Best reveal", "最佳翻牌")}</b>: ${esc(colorLabel(a.reveal_color))}. ${h("A revealed tile always rules out one of your candidates in that colour.", "翻出的板块一定会排除你该颜色下的一个候选。")}</p>`);
        }
      }
      parts.push(`<ul><li>${h("Priority 1: shout only when every slot is certain.", "第一优先：五个槽位都确定时才报数。")}</li><li>${h("Priority 2: use Sort early, Compare when a slot is down to a few numbers.", "第二优先：前期多用排序，某个槽位只剩少数候选时改用比较。")}</li><li>${h("Priority 3: keep the board marks tidy so you can re-check them quickly.", "第三优先：整理好推理板上的标记，方便随时复核。")}</li></ul>`);
      return parts.join("");
    }

    function refreshExplanations() {
      view.pool.forEach((tile) => { explanations[`tile_${tile.number}`] = tileTip(tile); });
    }

    function send(action) {
      if (busy || !view || !view.legal_actions.includes(action.type)) return;
      if (typeof roomSessionReady !== "undefined" && !roomSessionReady) return;
      busy = true;
      socket.emit("game:action", { action: { ...action, step: view.step } });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { busy = false; render(); }, 8000);
    }
    function sendAsk(kind, slot) {
      const action = { type: "ask", tile: selectedTile, clue: kind };
      const nbs = view.neighbors || [];
      const who = neighbor && nbs.includes(neighbor) ? neighbor : nbs[0];
      if (who) action.neighbor = who;
      if (kind === "compare") action.slot = slot;
      selectedTile = null;
      clueKind = null;
      send(action);
    }
    function clearSelection() {
      if (selectedTile == null && clueKind == null && noteSlot == null) return;
      selectedTile = null;
      clueKind = null;
      noteSlot = null;
      render();
    }

    function saveNotes() {
      if (!storageKey) return;
      try { localStorage.setItem(storageKey, JSON.stringify({ marks, notes })); } catch (error) { /* storage unavailable */ }
    }
    function loadNotes() {
      marks = {};
      notes = ["", "", "", "", ""];
      storageKey = `openboardgame:got_five:${activeRoom || "room"}`;
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const saved = JSON.parse(raw);
          if (saved && typeof saved === "object") {
            marks = saved.marks && typeof saved.marks === "object" ? saved.marks : {};
            notes = Array.isArray(saved.notes) ? saved.notes.slice(0, 5).map((value) => String(value ?? "")) : notes;
            while (notes.length < 5) notes.push("");
          }
        }
      } catch (error) { /* storage unavailable */ }
    }
    function resetNotes() {
      marks = {};
      notes = ["", "", "", "", ""];
      if (storageKey) {
        try { localStorage.removeItem(storageKey); } catch (error) { /* storage unavailable */ }
      }
    }

    function openGuess() {
      const self = me();
      if (!self || !can("guess")) return;
      guessDraft = self.stand.map((_, index) => {
        const value = Number.parseInt(notes[index], 10);
        return Number.isInteger(value) && value >= 1 && value <= 60 ? value : null;
      });
      guessArmed = false;
      renderGuess();
      if (!dialog.open) dialog.showModal();
    }
    function closeGuess() {
      guessArmed = false;
      if (dialog.open) dialog.close();
    }
    function renderGuess() {
      const self = me();
      if (!self) return;
      const en = isEn();
      const pub = publicNumbers();
      const rows = self.stand.map((slot, index) => {
        const meta = COLOR_META[slot.color] || { hex: "#889", emoji: "", en: slot.color, zh: slot.color };
        const picks = view.catalog.filter((tile) => tile.color === slot.color).map((tile) => {
          const chosen = guessDraft[index] === tile.number;
          const disabled = pub.has(tile.number);
          return `<button type="button" class="gf-pick" style="--gf-color:${meta.hex}" data-gf-pick="${index}:${tile.number}" data-got-five-explain="pick" aria-pressed="${chosen}" ${disabled ? "disabled" : ""}><b>${tile.number}</b><span class="gf-pips">${pips(tile.dots)}</span></button>`;
        }).join("");
        return `<div class="gf-guess-slot"><div class="gf-guess-label"><b>${slotLabel(index)}</b><br>${meta.emoji} ${en ? meta.en : meta.zh}</div><div class="gf-guess-nums">${picks}</div></div>`;
      }).join("");
      const complete = guessDraft.every((value) => value != null);
      const ascending = complete && guessDraft.every((value, index) => index === 0 || value > guessDraft[index - 1]);
      const error = !complete
        ? (en ? "Pick one number for every slot." : "每个槽位都要选一个数字。")
        : !ascending
          ? (en ? "Numbers must rise from slot 1 to slot 5." : "数字必须从第 1 格到第 5 格严格递增。")
          : "";
      dialog.innerHTML = `<form method="dialog" class="gf-guess">`
        + `<div class="gf-guess-head"><strong>GOT FIVE!</strong><button type="button" data-gf-close aria-label="Close">✕</button></div>`
        + `<div class="gf-guess-body"><p>${en ? "List your five numbers in ascending order, one per slot. You only get one call." : "按从小到大逐格报出 5 个数字。你只有这一次机会。"}</p>${rows}<p class="gf-guess-error">${esc(error)}</p></div>`
        + `<div class="gf-guess-foot"><button type="button" data-gf-cancel data-got-five-explain="guess_cancel">Cancel</button>`
        + `<button type="button" class="primary" data-gf-submit data-got-five-explain="guess_submit" ${ascending ? "" : "disabled"}>${guessArmed ? (en ? "Confirm — my only call" : "确认 —— 仅有一次机会") : "GOT FIVE!"}</button></div></form>`;
      explain.refresh();
    }
    function submitGuess() {
      const complete = guessDraft.every((value) => value != null);
      const ascending = complete && guessDraft.every((value, index) => index === 0 || value > guessDraft[index - 1]);
      if (!ascending) return;
      if (!guessArmed) { guessArmed = true; renderGuess(); return; }
      const numbers = guessDraft.slice();
      closeGuess();
      send({ type: "guess", numbers });
    }

    function isCrossed(number) {
      return marks[number] === "exclude" || publicNumbers().has(number);
    }
    function fillNote(index, number) {
      notes[index] = String(notes[index]) === String(number) ? "" : String(number);
      noteSlot = null;
      saveNotes();
      render();
    }

    function cycleMark(number, cell) {
      const current = marks[number] || "";
      const next = MARK_ORDER[(MARK_ORDER.indexOf(current) + 1) % MARK_ORDER.length];
      if (next) marks[number] = next;
      else delete marks[number];
      cell.classList.remove("mark-exclude", "mark-keep", "mark-sure");
      if (next) cell.classList.add(`mark-${next}`);
      saveNotes();
    }

    function hideTip() {
      clearTimeout(tipTimer);
      $("Tooltip").classList.add("hidden");
    }
    function showTip(node) {
      hideTip();
      const target = $("Tooltip");
      target.textContent = node.dataset.gfTip;
      target.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      const box = target.getBoundingClientRect();
      target.style.left = `${Math.max(12, Math.min(window.innerWidth - box.width - 12, rect.left))}px`;
      target.style.top = `${Math.max(12, Math.min(window.innerHeight - box.height - 12, rect.bottom + 6))}px`;
      tipTimer = setTimeout(hideTip, 3000);
    }

    function render() {
      if (!view) return;
      $("Lobby").classList.add("hidden");
      $("Table").classList.remove("hidden");
      $("Status").innerHTML = renderStatus();
      $("StandSection").innerHTML = renderStand();
      $("PoolSection").innerHTML = renderPool();
      $("Opponents").innerHTML = renderOpponents();
      $("Board").innerHTML = renderBoard();
      const finalHTML = renderFinal();
      $("Final").innerHTML = finalHTML;
      $("Final").classList.toggle("hidden", !finalHTML);
      $("Log").innerHTML = renderLog();
      $("Board").classList.toggle("is-open", boardOpen);
      const dock = $("DockBtn");
      dock.classList.toggle("hidden", isDesktop() || view.stage === "game_over");
      dock.setAttribute("aria-expanded", String(boardOpen));
      refreshExplanations();
      explain.refresh();
      hint.refresh();
    }

    function renderState(data) {
      if (data?.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState?.room_id && currentRoomState.room_id !== data.room_id) return;
      const next = data.view;
      const freshGame = !view || data.room_id !== activeRoom || next.step < view.step || (next.step === 0 && next.history.length === 0);
      activeRoom = data.room_id;
      view = next;
      selectedTile = null;
      clueKind = null;
      neighbor = null;
      guessArmed = false;
      noteSlot = null;
      busy = false;
      clearTimeout(requestTimer);
      hideTip();
      if (freshGame) {
        storageKey = `openboardgame:got_five:${activeRoom || "room"}`;
        if (next.step === 0 && next.history.length === 0) resetNotes();
        else loadNotes();
      }
      if (dialog.open) closeGuess();
      render();
    }

    function syncRoom(room) {
      if (room?.game_type !== GAME_ID || room.status === "lobby" || activeRoom !== room.room_id) {
        view = null;
        selectedTile = null;
        clueKind = null;
        neighbor = null;
        busy = false;
        boardOpen = false;
        noteSlot = null;
        clearTimeout(requestTimer);
        hideTip();
        help.close();
        hint.close();
        explain.exit();
        closeGuess();
        $("Lobby").classList.remove("hidden");
        $("Table").classList.add("hidden");
        $("DockBtn").classList.add("hidden");
      }
      activeRoom = room?.game_type === GAME_ID ? room.room_id : null;
    }

    panel.addEventListener("pointerdown", (event) => { press = { x: event.clientX, y: event.clientY }; moved = false; });
    panel.addEventListener("pointermove", (event) => { if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) moved = true; });
    panel.addEventListener("pointercancel", () => { moved = true; press = null; });
    panel.addEventListener("click", (event) => {
      if (moved) { moved = false; return; }
      const target = event.target;
      if (target.closest("[data-gf-close],[data-gf-cancel]")) { closeGuess(); return; }
      const reveal = target.closest("[data-gf-reveal]");
      if (reveal && !reveal.disabled) { selectedTile = null; clueKind = null; send({ type: "reveal", color: reveal.dataset.gfReveal }); return; }
      if (target.closest("[data-gf-sort]")) { if (selectedTile != null) sendAsk("sort"); return; }
      if (target.closest("[data-gf-compare]")) { if (selectedTile != null) { clueKind = "compare"; render(); } return; }
      const slot = target.closest("[data-gf-slot]");
      if (slot && clueKind === "compare" && selectedTile != null) { sendAsk("compare", Number(slot.dataset.gfSlot)); return; }
      const tile = target.closest("[data-gf-tile]");
      if (tile) { selectedTile = Number(tile.dataset.gfTile); clueKind = null; render(); return; }
      const nb = target.closest("[data-gf-neighbor]");
      if (nb) { neighbor = nb.dataset.gfNeighbor; render(); return; }
      if (target.closest("[data-gf-guess]")) { openGuess(); return; }
      if (target.closest("[data-gf-confirm]")) { send({ type: "confirm_end" }); return; }
      if (target.closest("[data-gf-dock]")) { boardOpen = !boardOpen; if (!boardOpen) noteSlot = null; render(); return; }
      const noteBtn = target.closest("[data-gf-note-btn]");
      if (noteBtn) {
        const index = Number(noteBtn.dataset.gfNoteBtn);
        noteSlot = noteSlot === index ? null : index;
        render();
        return;
      }
      const cell = target.closest("[data-gf-cell]");
      if (cell) {
        const number = Number(cell.dataset.gfCell);
        if (noteSlot != null) {
          if (!cell.disabled && !isCrossed(number)) fillNote(noteSlot, number);
          return;
        }
        if (!cell.disabled) cycleMark(number, cell);
        return;
      }
      const pick = target.closest("[data-gf-pick]");
      if (pick && !pick.disabled) {
        const [index, number] = pick.dataset.gfPick.split(":").map(Number);
        guessDraft[index] = number;
        guessArmed = false;
        renderGuess();
        return;
      }
      if (target.closest("[data-gf-submit]")) { submitGuess(); return; }
      const tipNode = target.closest("[data-gf-tip]");
      if (tipNode && !tipNode.closest("button")) { showTip(tipNode); return; }
      if (!target.closest("button, input, summary, details, dialog")) { clearSelection(); }
    });
    // Dock: a deliberate tap anywhere outside the board closes it. Drags and
    // scrolls are never taps, so panning the page keeps the board open.
    const setBoardOpen = (open) => {
      boardOpen = open;
      if (!open) noteSlot = null;
      $("Board").classList.toggle("is-open", boardOpen);
      $("DockBtn").setAttribute("aria-expanded", String(boardOpen));
    };
    let outsidePress = null;
    document.addEventListener("pointerdown", (event) => {
      if (!boardOpen || isDesktop()) { outsidePress = null; return; }
      outsidePress = { id: event.pointerId, x: event.clientX, y: event.clientY, at: Date.now() };
    }, true);
    document.addEventListener("pointerup", (event) => {
      const start = outsidePress;
      outsidePress = null;
      if (!start || !boardOpen || isDesktop() || start.id !== event.pointerId) return;
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) return;
      if (Date.now() - start.at > 700) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("#gotFiveBoard, #gotFiveDockBtn, dialog")) return;
      setBoardOpen(false);
    }, true);
    document.addEventListener("pointercancel", () => { outsidePress = null; }, true);
    panel.addEventListener("pointerover", (event) => { const node = event.target.closest("[data-gf-tip]"); if (event.pointerType === "mouse" && node && !node.closest("button")) showTip(node); });
    panel.addEventListener("pointerout", (event) => { if (event.target.closest("[data-gf-tip]")) hideTip(); });
    panel.addEventListener("focusin", (event) => { if (event.target.matches("[data-gf-tip]")) showTip(event.target); });
    document.addEventListener("keydown", (event) => { if (event.key === "Escape") { hideTip(); clearSelection(); if (boardOpen && !isDesktop()) setBoardOpen(false); } });
    document.addEventListener("obg:help-lang", () => { if (view) { render(); if (dialog.open) renderGuess(); } });
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", () => { hideTip(); if (view) render(); });
    dialog.addEventListener("close", () => { guessArmed = false; });

    $("HelpBtn").addEventListener("click", () => help.open());
    $("HintBtn").addEventListener("click", () => (hint.isOpen() ? hint.close() : hint.open()));
    $("ExplainBtn").addEventListener("click", () => explain.toggle());
    window.showGotFiveHeaderActions = (visible) => {
      $("HeaderActions").style.display = visible ? "flex" : "none";
      if (!visible) { help.close(); hint.close(); explain.exit(); hideTip(); closeGuess(); }
    };
    window.renderGotFiveGameState = renderState;
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => { if (busy) { busy = false; clearTimeout(requestTimer); render(); } });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined" && currentRoomState?.status !== "lobby" && lastGameStatePayload?.room_id === currentRoomState?.room_id) renderState(lastGameStatePayload);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
