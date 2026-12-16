(function () {
  "use strict";

  const FALLBACK_CAMELS = [
    { id: "blue", en: "Blue", zh: "蓝", color: "#2f6fd0" },
    { id: "green", en: "Green", zh: "绿", color: "#2f9e5b" },
    { id: "purple", en: "Purple", zh: "紫", color: "#8b4fc9" },
    { id: "red", en: "Red", zh: "红", color: "#d6453d" },
    { id: "yellow", en: "Yellow", zh: "黄", color: "#e0a81b" },
    { id: "black", en: "Black", zh: "黑", color: "#2b2b33" },
    { id: "white", en: "White", zh: "白", color: "#f4f1e8" }
  ];
  const TEXT_COLOR = { blue: "#ffffff", green: "#ffffff", purple: "#ffffff", red: "#ffffff", yellow: "#1f2937", black: "#ffffff", white: "#1f2937" };
  const SHORT = { blue: "B", green: "G", purple: "P", red: "R", yellow: "Y", black: "↩", white: "↩" };
  const CRAZY = { black: true, white: true };
  const GREY_DIE = { id: "grey", en: "Grey", zh: "灰", color: "#9ca3af", text: "#ffffff" };
  const MARKERS = ["●", "◆", "▲", "■", "★"];
  const MARKER_COLORS = ["#2f5d8a", "#b23a48", "#2f9e5b", "#8b4fc9", "#d9772b"];
  const SIDE_ICON = { cheer: "👏", boo: "👎" };
  const SIDE_WORD = { cheer: { zh: "喝彩", en: "cheering" }, boo: { zh: "嘘声", en: "booing" } };

  function init() {
    const byId = (suffix) => document.getElementById(`camelUp${suffix}`);
    const panel = byId("Panel");
    if (!panel || panel.dataset.cuReady) return;
    panel.dataset.cuReady = "true";
    const sock = typeof socket !== "undefined" ? socket : null;
    let view = null;
    let activeRoom = null;
    let mask = null;
    let inFlight = false;
    let flashText = null;
    let lastStage = null;
    let flashTimer = null;
    let requestTimer = null;
    let tooltipTimer = null;
    let gesture = null;
    let suppressClick = false;
    let camels = {};
    const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
    const tooltip = byId("Tooltip");
    if (tooltip && tooltip.parentElement !== document.body) document.body.appendChild(tooltip);
    const ticketSection = byId("Tickets")?.closest("section");
    const pileSection = byId("Piles")?.closest("section");
    const centerWrap = byId("Center")?.parentElement;

    const CAMEL_UP_HELP = {
      gameId: "camel_up",
      title: { zh: "骆驼大赛", en: "Camel Up" },
      basic: {
        win: {
          zh: "比赛结束时钱最多的玩家获胜。钱来自赛段票、摇骰子、观众板块和总冠军与总垫底的竞猜。",
          en: "The player with the most coins when the race ends wins. Coins come from leg tickets, die rolls, spectator tiles and the winner and last-place bets."
        },
        turn: {
          zh: "轮到你时从四个行动里选一个，拿一张赛段票，放置或移动观众板块，摇一颗骰子，或者押一次总冠军或总垫底。",
          en: "On your turn choose one of four actions: take a leg ticket, place or move your spectator tile, roll a die, or place a winner or last-place bet."
        },
        key: {
          zh: "骰子是从金字塔里随机抽出来的，摇到谁谁走，所以你押的骆驼随时可能被压在一起的队友或逆向跑的疯驼改变名次。",
          en: "Dice come out of the pyramid at random, so any camel can move on any roll and the camel you backed can change place through a stackmate or a crazy camel running the wrong way."
        }
      },
      sections: [
        {
          id: "flow",
          label: { zh: "一局怎么进行", en: "How a race runs" },
          html: {
            zh: "<h3>赛道和赛段</h3><p>赛道有 16 格，5 只赛驼(🐪)顺时针跑。每一段开始时金字塔里有 5 颗赛驼骰子和 1 颗灰色骰子，还有 5 张金字塔票。玩家轮流行动，直到 5 张金字塔票全部用完，这一段就结算，然后收回所有赛段票开始下一段。</p><h3>比赛结束</h3><p>任何一只骆驼越过终点线，比赛立刻结束。最后一段照常结算，然后再结算总冠军和总垫底的竞猜。钱最多的玩家获胜，钱一样多的玩家一起获胜。</p>",
            en: "<h3>Track and legs</h3><p>The track has 16 spaces and five racing camels run clockwise. Every leg starts with five racing dice and one grey die in the pyramid, plus five pyramid tickets. Players take turns until all five pyramid tickets are used, the leg is scored, and every leg ticket returns to the stacks for the next leg.</p><h3>End of the race</h3><p>The race ends the moment any camel crosses the finish line. The last leg is scored as usual and then the winner and last-place bets are scored. The richest player wins, and players tied for the most coins share the win.</p>"
          }
        },
        {
          id: "actions",
          label: { zh: "四个行动", en: "The four actions" },
          html: {
            zh: "<table><thead><tr><th>行动</th><th>做法</th><th>得到什么</th></tr></thead><tbody><tr><th>赛段票</th><td>从一只赛驼的票堆顶上拿一张，面值按 5、3、2、2 递减</td><td>这张票在本段结算时按名次算钱</td></tr><tr><th>观众板块</th><td>把自己的板块放到一个空格，翻到喝彩面(👏)或嘘声面(👎)</td><td>驼队停在上面时你得 1 块，这队骆驼还会再前进或后退一格</td></tr><tr><th>摇骰子</th><td>从金字塔里随机抽一颗骰子(🎲)掷出</td><td>对应骆驼前进，你拿 1 张金字塔票</td></tr><tr><th>总冠军或总垫底</th><td>打出一张自己的骆驼牌，押它是最后的冠军或最后一名</td><td>押中时按顺序赔 8、5、3、2、1</td></tr></tbody></table><h3>观众板块放哪里</h3><p>只能放在没有骆驼、没有任何板块的空格，不能放在第 1 格，也不能和别人的板块相邻。每次都要换一个新的空格，可以顺便翻面。板块效果对所有驼队生效，包括疯驼，疯驼受到的方向和赛驼相反。</p>",
            en: "<table><thead><tr><th>Action</th><th>What you do</th><th>What you gain</th></tr></thead><tbody><tr><th>Leg ticket</th><td>Take the top ticket from one racing camel's stack, where values drop from 5 to 3 to 2 to 2</td><td>The ticket pays coins when this leg is scored</td></tr><tr><th>Spectator tile</th><td>Put your tile on an empty space, cheering side(👏) or booing side(👎) up</td><td>A camel unit that stops there pays you 1 coin and moves one more space forward or back</td></tr><tr><th>Roll a die</th><td>Draw a random die(🎲) from the pyramid and roll it</td><td>That camel moves and you take 1 pyramid ticket</td></tr><tr><th>Winner or last-place bet</th><td>Play one of your camel cards onto the winner pile or the last-place pile</td><td>A correct card pays 8, 5, 3, 2, 1 in placement order</td></tr></tbody></table><h3>Where a spectator tile may go</h3><p>Only on an empty space with no camel and no other tile, never on space 1 and never next to another spectator tile. Each time you must move it to a different space, and you may flip the side. Tiles affect every camel unit including crazy camels, whose movement direction is the opposite of the racing camels.</p>"
          }
        },
        {
          id: "payouts",
          label: { zh: "赛段票怎么算钱", en: "Leg ticket payouts" },
          html: {
            zh: "<h3>每张赛段票</h3><table><thead><tr><th>这只赛驼在本段的名次</th><th>每张票</th></tr></thead><tbody><tr><th>第一名</th><td>票面面值，也就是 5、3、2 或 2</td></tr><tr><th>第二名</th><td>1</td></tr><tr><th>第三到第五名</th><td>-1</td></tr></tbody></table><h3>金字塔票</h3><p>每摇一次骰子拿 1 张金字塔票，结算时每张换 1 块钱。</p><h3>结算顺序</h3><p>先把一名玩家这一段的赛段票和金字塔票加总，再和原有的钱合在一起，钱不会低于 0。疯驼不参与名次。</p>",
            en: "<h3>Each leg ticket</h3><table><thead><tr><th>Camel's place in the leg</th><th>Coins per ticket</th></tr></thead><tbody><tr><th>First</th><td>The ticket's face value, which is 5, 3, 2 or 2</td></tr><tr><th>Second</th><td>1</td></tr><tr><th>Third to fifth</th><td>-1</td></tr></tbody></table><h3>Pyramid tickets</h3><p>Every die roll gives you 1 pyramid ticket, and each one is worth 1 coin at scoring.</p><h3>Scoring order</h3><p>All of a player's leg tickets and pyramid tickets from the leg are added together and then applied to their coins, and money never drops below 0. Crazy camels are ignored for places.</p>"
          }
        },
        {
          id: "racebets",
          label: { zh: "总冠军与总垫底", en: "Winner and last-place bets" },
          html: {
            zh: "<h3>怎么押</h3><p>每名玩家手里有 5 张骆驼牌，分别对应 5 只赛驼，每张只能打一次。打出时选冠军牌堆(🏆)或垫底牌堆，牌面朝下，只有你自己看得见。</p><h3>怎么赔</h3><p>比赛结束后每个牌堆从最先放进去的牌开始看。押中的牌按顺序赔 8、5、3、2、1，押错的牌每张扣 1。冠军和垫底的赔钱加总后再和钱合并，钱不会低于 0。</p>",
            en: "<h3>Placing a bet</h3><p>Each player holds 5 camel cards, one for each racing camel, and each card can be played once. Play it onto the winner pile(🏆) or the last-place pile face down, so only you can see the camel.</p><h3>Payouts</h3><p>When the race ends each pile is read from the first card placed. Correct cards pay 8, 5, 3, 2, 1 in that order, and every wrong card costs 1 coin. Winner and last-place gains are added together and applied to your coins, which never drop below 0.</p>"
          }
        },
        {
          id: "camels",
          label: { zh: "叠驼、疯驼和板块", en: "Stacks, crazy camels and tiles" },
          html: {
            zh: "<h3>叠驼</h3><p>骆驼落到的格子上已经有骆驼时，它会压在最上面。压在下面的骆驼移动时，会带走它上面的所有骆驼，整队一起落到新格子的最上面。</p><h3>疯驼</h3><p>黑驼和白驼逆时针跑，灰色骰子摇到它们时它们带着背上的骆驼一起往回走。有两只疯驼都驮着赛驼时，骰子显示哪只就动哪只。如果只有一只驮着赛驼，就动那只。如果一只疯驼直接压在另一只疯驼上面，就动上面那只。</p><h3>板块效果</h3><p>喝彩面(👏)让停上去的驼队顺着它自己的方向再走一格，嘘声面(👎)让它反方向退一格并钻到已有驼队的下面。板块留在原地，可以被多次触发，每次主人都得 1 块。</p><h3>越线</h3><p>被疯驼背着逆向越过终点线的赛驼，算作最落后的骆驼。</p>",
            en: "<h3>Stacks</h3><p>A camel that lands on an occupied space goes on top. When a camel moves it carries every camel above it, and the whole unit lands on top of whatever is on the new space.</p><h3>Crazy camels</h3><p>The black and white camels run counterclockwise, and the grey die moves them along with any camel on their back. When both crazy camels carry racing camels, the one shown on the die moves. If only one of them carries a racing camel, that one moves. If one crazy camel sits directly on top of the other, the upper one moves.</p><h3>Tile effects</h3><p>A cheering tile(👏) moves the unit that stopped on it one more space in its own direction. A booing tile(👎) moves it one space the other way and puts it underneath any unit there. The tile stays in place and can trigger again, paying its owner 1 coin every time.</p><h3>Crossing the line</h3><p>Racing camels carried across the finish line backward by a crazy camel count as the least advanced camels.</p>"
          }
        },
        {
          id: "screen",
          label: { zh: "界面怎么用", en: "Using the screen" },
          html: {
            zh: "<h3>赛道环</h3><p>16 格顺时针排成一圈，每格里的色块是驼队，最上面的色块是这队里最高的骆驼。中间的方框显示赛段、金字塔票、剩余骰子和最近一次摇骰结果。</p><h3>四个行动的位置</h3><ul><li>摇骰子按钮(🎲)在赛道中间，轮到你时点它就摇。</li><li>赛段票是赛道旁的五张彩色票，点一张后在原地确认。</li><li>观众板块直接点在赛道上，轮到你时空格会显示虚线边框，点一个空格再选喝彩面(👏)或嘘声面(👎)。</li><li>竞猜牌堆在赛段票下面，点冠军牌堆(🏆)或垫底牌堆，再选一张自己的骆驼牌。</li></ul><h3>结算</h3><p>每段结束会弹出结算面板，所有人都点 Next Leg 才会开始下一段。终局面板列出每一笔得分，所有人都确认后才能点 Play Again。</p>",
            en: "<h3>The track ring</h3><p>The 16 spaces run clockwise in a ring, and the colored blocks in a space are its camel stack with the highest camel at the top. The box in the middle shows the leg, the pyramid tickets, the dice still in the pyramid and the latest roll.</p><h3>Where the four actions are</h3><ul><li>The roll button(🎲) sits in the middle of the track and rolls as soon as you press it on your turn.</li><li>Leg tickets are the five colored tickets beside the track. Tap one and confirm in place.</li><li>Spectator tiles go on the track itself. On your turn legal spaces get a dashed border, and tapping one lets you choose the cheering side(👏) or the booing side(👎).</li><li>The race-bet piles sit below the leg tickets. Tap the winner pile(🏆) or the last-place pile and pick one of your camel cards.</li></ul><h3>Scoring panels</h3><p>A results panel opens at the end of every leg, and the next leg starts only after everyone presses Next Leg. The final panel lists every payout, and Play Again appears only after everyone confirms.</p>"
          }
        }
      ]
    };

    const help = typeof window.obgCreateHelp === "function" ? window.obgCreateHelp(CAMEL_UP_HELP) : { open() {}, close() {}, isOpen: () => false };
    const explanations = {
      ranking: {
        zh: "实时名次，只数 5 只赛驼，从第一名排到最后一名，疯驼不参与排名。@ 后面的数字是这只骆驼所在的格子。赛段结束时这个名次决定赛段票的输赢。",
        en: "Live standings for the five racing camels only, from first to last. Crazy camels never count. The number after @ is the space that camel is on. This order decides leg ticket payouts when the leg ends."
      },
      track: {
        zh: "16 格赛道，骆驼顺时针前进，终点线在第 16 格之后。每格里的色块是驼队，最上面的色块是这队里最高的骆驼，上面的骆驼移动时会带走它上方的所有骆驼。黑驼和白驼是疯驼，逆时针走，色块上带返回标记(↩)。",
        en: "The 16-space track. Camels run clockwise and the finish line is just past space 16. The blocks in a space are its stack, highest camel on top, and a camel carries everything above it when it moves. The black and white camels are crazy camels that run counterclockwise and carry a back arrow(↩)."
      },
      center: {
        zh: "赛道中间显示当前赛段、这一段还剩几张金字塔票、还在金字塔里的骰子，以及最近一次摇骰的结果。",
        en: "The middle of the track shows the current leg, the pyramid tickets left this leg, the dice still in the pyramid and the latest roll."
      },
      roll: {
        zh: "从金字塔里随机抽一颗骰子并掷出。对应骆驼带着压在它上面的骆驼一起前进，摇骰的人得到 1 张金字塔票，结算时值 1 块钱。最后一张金字塔票用完时这一段立刻结算。",
        en: "Draw a random die from the pyramid and roll it. That camel moves with everything stacked above it and you take 1 pyramid ticket worth 1 coin at scoring. The leg ends as soon as the last pyramid ticket is used."
      },
      tickets: {
        zh: "赛段票。每只赛驼有一叠票，面值按 5、3、2、2 递减，拿走后上面的数字就是你现在能拿到的面值。结算时押中第一名拿面值，第二名拿 1，其他名次扣 1。",
        en: "Leg tickets. Each racing camel has a stack worth 5, 3, 2, 2 from the top, and the number shown is the value you would take now. At scoring a ticket pays its value if that camel leads, 1 if it is second, and loses 1 otherwise."
      },
      piles: {
        zh: "总冠军和总垫底牌堆。打出的牌面朝下，只有你自己看得见牌面，彩色小方块是你已经放进去的牌。结算时每堆按放入顺序看，押中的牌赔 8、5、3、2、1，押错的牌每张扣 1。",
        en: "The winner and last-place piles. Cards are placed face down and only you can see your own, shown as colored mini blocks. At the end each pile pays 8, 5, 3, 2, 1 for correct cards in placement order, and every wrong card costs 1 coin."
      },
      players: {
        zh: "玩家列表。每个人的钱(💰)、手里的赛段票、金字塔票(🎟)、还没打出的竞猜牌(🃏)数量、观众板块所在格和朝向，以及是否已经确认结算。",
        en: "Players. Each row shows coins(💰), held leg tickets, pyramid tickets(🎟), race-bet cards left(🃏), the spectator tile's space and side, and whether that player has confirmed the results."
      },
      log: {
        zh: "历史记录，按时间倒序列出每次行动和摇骰结果。竞猜牌的牌面不会出现在这里，因为它是保密的。",
        en: "History, newest first. It lists every action and die roll. The camel on a race bet never appears here because those cards are secret."
      },
      review: {
        zh: "结算面板，列出这一段或终局每个人的每一笔得分。所有玩家确认后才会开始下一段，或在终局后开放 Play Again。",
        en: "The results panel with every payout for this leg or for the whole race. Nothing moves on until all players confirm, and Play Again opens only after the final confirmation."
      },
      offtrack: {
        zh: "越线区。第一只骆驼越过终点线时比赛立刻结束，越线的驼队显示在这里。",
        en: "Off-track area. The race ends as soon as a camel crosses the finish line, and the camels that crossed are shown here."
      },
      mask_take: {
        zh: "拿走这张赛段票，这会结束你的回合。",
        en: "Take this leg ticket. It uses your whole turn."
      },
      mask_place: {
        zh: "把这张骆驼牌面朝下放进牌堆，这会结束你的回合。",
        en: "Place this camel card face down on the pile. It uses your whole turn."
      },
      mask_cancel: {
        zh: "取消这次选择。",
        en: "Cancel this choice."
      },
      tile_cheer: {
        zh: "喝彩面：停上去的驼队再前进一格并压在最上面，板块主人得 1 块钱。放在你看好的骆驼前面两三格最有用。",
        en: "Cheering side: the unit that stops here moves one more space forward and lands on top, and the tile owner gains 1 coin. It is strongest two or three spaces ahead of a camel you back."
      },
      tile_boo: {
        zh: "嘘声面：停上去的驼队后退一格并钻到已有驼队下面，板块主人得 1 块钱。适合放在别人看好的骆驼前面拖慢它。",
        en: "Booing side: the unit that stops here moves one space back and goes underneath any unit there, and the tile owner gains 1 coin. Use it ahead of a camel your rivals are backing."
      }
    };
    const explain = typeof window.obgCreateExplain === "function" ? window.obgCreateExplain({
      gameId: "camel_up", attribute: "data-camel-up-explain", explanations: explanations,
      button: byId("ExplainBtn"), root: () => panel,
      bypass: ["#camelUpHelpBtn", "#camelUpExplainBtn", "#camelUpHintBtn", ".obg-hint-dialog", ".obg-help-dialog"]
    }) : { exit() {}, toggle() {}, isActive: () => false, refresh() {} };

    const meta = (id) => camels[id] || { id, en: id, zh: id, color: "#888" };
    const camelName = (id) => meta(id).en;
    const short = (id) => SHORT[id] || meta(id).en.slice(0, 1).toUpperCase();
    const textColor = (id) => TEXT_COLOR[id] || "#ffffff";
    const isCrazy = (id) => Boolean(CRAZY[id]);
    const player = (id) => (view?.players || []).find((entry) => entry.player_id === id) || null;
    const name = (id) => player(id)?.name || "Guest";
    const own = () => (view ? player(view.you) : null);
    const can = (type) => Boolean(view && !inFlight && (view.legal_actions || []).includes(type));
    const reviewing = () => Boolean(view && ["leg_end", "final_review", "game_over"].includes(view.stage));
    const lang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
    const signed = (value) => (value > 0 ? `+${value}` : String(value));
    const gainClass = (value) => (value > 0 ? "cu-plus" : value < 0 ? "cu-minus" : "");
    const shortName = (id) => Array.from(name(id)).slice(0, 3).join("");
    const racingIds = () => (view?.static?.racing_camels || FALLBACK_CAMELS.slice(0, 5)).map((entry) => entry.id);
    const marker = (id) => {
      const index = Math.max(0, (view?.players || []).findIndex((entry) => entry.player_id === id));
      return { shape: MARKERS[index % MARKERS.length], color: MARKER_COLORS[index % MARKER_COLORS.length] };
    };
    const camelToken = (id) => {
      const info = meta(id);
      return `<span class="cu-camel${isCrazy(id) ? " cu-crazy" : ""}" style="--cu-color:${info.color};--cu-text:${textColor(id)}">${esc(short(id))}</span>`;
    };
    const camelChip = (id, extra = "") => `<span class="cu-mini" style="--cu-color:${meta(id).color};--cu-text:${textColor(id)}">${esc(short(id) + extra)}</span>`;
    const stackHtml = (list) => {
      const ordered = list.slice().reverse();
      const visible = ordered.slice(0, 3);
      const hidden = ordered.length - visible.length;
      return `<div class="cu-stack">${hidden > 0 ? `<span class="cu-more">+${hidden}</span>` : ""}${visible.map(camelToken).join("")}</div>`;
    };

    function describe(node, key, text, passive = false) {
      if (!node) return;
      explanations[key] = typeof text === "string" ? { zh: text, en: text } : text;
      node.setAttribute("data-camel-up-explain", key);
      if (passive) {
        node.dataset.cuTip = key;
        if (node.tabIndex < 0) node.tabIndex = 0;
      } else {
        delete node.dataset.cuTip;
      }
    }
    function hideTooltip() {
      clearTimeout(tooltipTimer);
      tooltip?.classList.add("hidden");
    }
    function showTooltip(node) {
      if (explain.isActive?.() || !tooltip) return;
      const text = explanations[node.dataset.cuTip];
      if (!text) return;
      tooltip.textContent = text[lang()] || text.en;
      tooltip.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      const left = Math.max(8, Math.min(window.innerWidth - tooltip.offsetWidth - 8, rect.left + rect.width / 2 - tooltip.offsetWidth / 2));
      let top = rect.bottom + 6;
      if (top + tooltip.offsetHeight > window.innerHeight - 8) top = Math.max(8, rect.top - tooltip.offsetHeight - 6);
      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${top}px`;
      clearTimeout(tooltipTimer);
      tooltipTimer = setTimeout(hideTooltip, 3000);
    }
    function flash(text) {
      flashText = text;
      const node = byId("Status");
      if (node) {
        node.textContent = text;
        node.classList.add("cu-alert");
      }
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => { flashText = null; if (view) renderStatus(); }, 3200);
    }
    function send(action) {
      if (!view || inFlight || !sock) return;
      inFlight = true;
      mask = null;
      hideTooltip();
      sock.emit("game:action", { action: { revision: view.revision, ...action } });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { inFlight = false; if (view) render(); }, 5000);
    }
    function button(text, className, onClick, explainKey) {
      const node = document.createElement("button");
      node.type = "button";
      node.className = className;
      node.textContent = text;
      if (explainKey) node.setAttribute("data-camel-up-explain", explainKey);
      node.addEventListener("click", onClick);
      return node;
    }

    // ---- in-place confirmation masks -------------------------------------
    function showMask(id, host, spec) {
      if (!host) return;
      let node = document.getElementById(id);
      if (!spec) {
        if (node) {
          node.replaceChildren();
          node.classList.add("hidden");
        }
        host.classList.remove("cu-mask-open");
        return;
      }
      if (!node) {
        node = document.createElement("div");
        node.id = id;
        node.className = "cu-confirm hidden";
        node.setAttribute("role", "group");
        node.setAttribute("aria-label", "Confirm your choice");
        host.appendChild(node);
      }
      host.classList.add("cu-mask-open");
      node.classList.remove("hidden");
      node.replaceChildren();
      const title = document.createElement("div");
      title.className = "cu-confirm-title";
      title.textContent = spec.title;
      node.appendChild(title);
      if (spec.body) {
        const body = document.createElement("div");
        body.className = "cu-confirm-body";
        body.textContent = spec.body;
        node.appendChild(body);
      }
      if (spec.extra) node.appendChild(spec.extra);
      const actions = document.createElement("div");
      actions.className = "cu-confirm-actions";
      (spec.actions || []).forEach((entry) => {
        const actionNode = button(entry.label, `cu-btn ${entry.className || ""}`, entry.onClick, entry.explainKey);
        actionNode.setAttribute("aria-disabled", String(Boolean(entry.disabled)));
        actions.appendChild(actionNode);
      });
      node.appendChild(actions);
      if (spec.explainKey) describe(node, spec.explainKey, spec.explain, false);
    }
    function closeMask() {
      if (!mask) return;
      mask = null;
      render();
    }
    function renderMasks() {
      const spectator = mask?.kind === "spectator" && can("spectator") ? mask : null;
      if (spectator) {
        const space = spectator.space;
        showMask("camelUpConfirm", centerWrap, {
          title: `Space ${space} — your spectator tile`,
          body: "A camel unit that stops here pays you 1 coin, then moves one more space forward on Cheer or one space back on Boo.",
          explainKey: "mask_spectator",
          explain: {
            zh: `把你的观众板块放到第 ${space} 格。喝彩面让停上去的驼队顺着行进方向再走一格，嘘声面让它反方向退一格并钻到已有驼队下面。板块留在原地，每次被踩你都得 1 块钱。`,
            en: `Place your spectator tile on space ${space}. A cheering tile moves the unit that stops there one more space in its direction of travel. A booing tile moves it one space the other way and underneath any unit there. The tile stays and pays you 1 coin every time it triggers.`
          },
          actions: [
            { label: "👏 Cheer", className: "cu-primary", explainKey: "tile_cheer",
              onClick: () => send({ type: "spectator", space, side: "cheer" }) },
            { label: "👎 Boo", className: "cu-primary", explainKey: "tile_boo",
              onClick: () => send({ type: "spectator", space, side: "boo" }) },
            { label: "Cancel", explainKey: "mask_cancel", onClick: closeMask }
          ]
        });
        describe(document.querySelector("#camelUpConfirm [data-camel-up-explain='tile_cheer']"), "tile_cheer", {
          zh: `喝彩面：停上去的驼队再前进一格并压在最上面，板块主人得 1 块钱。放在你看好的骆驼前面两三格最有用。`,
          en: "Cheering side: the unit that stops here moves one more space forward and lands on top, and the tile owner gains 1 coin. It is strongest two or three spaces ahead of a camel you back."
        });
        describe(document.querySelector("#camelUpConfirm [data-camel-up-explain='tile_boo']"), "tile_boo", {
          zh: `嘘声面：停上去的驼队后退一格并钻到已有驼队下面，板块主人得 1 块钱。适合放在别人看好的骆驼前面拖慢它。`,
          en: "Booing side: the unit that stops here moves one space back and goes underneath any unit there, and the tile owner gains 1 coin. Use it ahead of a camel your rivals are backing."
        });
        describe(document.querySelector("#camelUpConfirm [data-camel-up-explain='mask_cancel']"), "mask_cancel", {
          zh: "取消这次放置，板块留在原来的位置。",
          en: "Cancel this placement and leave your tile where it is."
        });
      } else {
        showMask("camelUpConfirm", centerWrap, null);
      }

      const ticket = mask?.kind === "ticket" && can("bet_ticket") ? mask : null;
      if (ticket) {
        const camel = ticket.camel;
        const top = (view.ticket_stacks?.[camel] || [])[0];
        if (top) {
          showMask("camelUpTicketMask", ticketSection, {
            title: `Take the ${top} ticket on ${camelName(camel)}?`,
            body: `Pays ${top} coins if ${camelName(camel)} leads this leg, 1 if it is second, and loses 1 otherwise.`,
            explainKey: "mask_ticket",
            explain: {
              zh: `拿${meta(camel).zh}驼票堆最上面的 ${top} 分票。这段结束时${meta(camel).zh}驼第一名就得 ${top} 块，第二名得 1 块，其他名次扣 1 块。`,
              en: `Take the top ${top}-value ticket on the ${camelName(camel)} camel. It pays ${top} coins if ${camelName(camel)} leads this leg, 1 coin if it is second, and loses 1 coin otherwise.`
            },
            actions: [
              { label: "Take ticket", className: "cu-primary", explainKey: "mask_take",
                onClick: () => send({ type: "bet_ticket", camel }) },
              { label: "Cancel", explainKey: "mask_cancel", onClick: closeMask }
            ]
          });
        } else {
          showMask("camelUpTicketMask", ticketSection, null);
        }
      } else {
        showMask("camelUpTicketMask", ticketSection, null);
      }

      const finish = mask?.kind === "finish" && can("finish_bet") ? mask : null;
      if (finish) {
        const pile = finish.pile;
        const cards = document.createElement("div");
        cards.className = "cu-confirm-actions";
        (view.my_cards || []).forEach((camel) => {
          const card = document.createElement("button");
          card.type = "button";
          card.className = `cu-card-btn${finish.camel === camel ? " cu-selected" : ""}`;
          card.style.setProperty("--cu-color", meta(camel).color);
          card.setAttribute("aria-pressed", String(finish.camel === camel));
          card.innerHTML = `${camelChip(camel)}<span>${esc(camelName(camel))}</span>`;
          describe(card, `card_${camel}`, {
            zh: `打出${meta(camel).zh}驼的竞猜牌，押它是${pile === "winner" ? "最后的冠军" : "最后一名"}。牌面朝下，只有你能看见。`,
            en: `Play your ${camelName(camel)} card on the ${pile === "winner" ? "winner" : "last-place"} pile. It is placed face down and only you can see it.`
          });
          card.addEventListener("click", () => {
            if (explain.isActive?.()) return;
            mask = { kind: "finish", pile, camel };
            renderMasks();
          });
          cards.appendChild(card);
        });
        showMask("camelUpPileMask", pileSection, {
          title: pile === "winner" ? "Race bet — winner pile" : "Race bet — last-place pile",
          body: "Pick one of your camel cards. Correct cards pay 8, 5, 3, 2, 1 in placement order.",
          extra: cards,
          explainKey: "mask_finish",
          explain: {
            zh: `${pile === "winner" ? "冠军" : "垫底"}牌堆。从你剩下的骆驼牌里选一张打出来，押中的牌按放入顺序赔 8、5、3、2、1，押错扣 1。`,
            en: `${pile === "winner" ? "Winner" : "Last-place"} pile. Pick one of your remaining camel cards. Correct cards pay 8, 5, 3, 2, 1 in placement order and a wrong card costs 1 coin.`
          },
          actions: [
            { label: "Place bet", className: "cu-primary", explainKey: "mask_place", disabled: !finish.camel,
              onClick: () => {
                if (!finish.camel) { flash("Pick one of your camel cards first."); return; }
                send({ type: "finish_bet", pile, camel: finish.camel });
              } },
            { label: "Cancel", explainKey: "mask_cancel", onClick: closeMask }
          ]
        });
      } else {
        showMask("camelUpPileMask", pileSection, null);
      }
    }

    // ---- text helpers ----------------------------------------------------
    function maskStatus() {
      if (mask.kind === "spectator") return `Space ${mask.space} — choose Cheer or Boo for your tile`;
      if (mask.kind === "ticket") return `${camelName(mask.camel)} leg ticket — confirm in place`;
      return "Race bet — pick a camel card, then confirm";
    }
    function statusText() {
      if (!view) return "";
      if (view.game_over) return "Race over — check the final results";
      if (view.stage === "final_review") return "Final results — everyone must confirm";
      if (view.stage === "leg_end") return `Leg ${view.leg} scored — everyone must confirm`;
      if (!own()) return "Spectating";
      if (view.active_player !== view.you) return `Waiting for ${name(view.active_player)}`;
      if (mask) return maskStatus();
      return "Your turn — take a leg ticket, place your tile, roll a die, or place a race bet";
    }
    function rollWhy() {
      if (!own()) return "Spectators cannot roll.";
      if (view.stage !== "playing") return "The leg is over — confirm the results first.";
      if (view.active_player !== view.you) return "You can roll only on your own turn.";
      if (!view.pyramid_tickets) return "No pyramid tickets are left this leg.";
      return "Rolling is not available right now.";
    }
    function spaceReason(space, stack, tile, legalSpaces) {
      if (view.active_player !== view.you || !can("spectator")) return null;
      if (legalSpaces.has(space)) return null;
      if (space === 1) return { zh: "第 1 格不能放观众板块。", en: "Space 1 can never take a spectator tile." };
      if (stack.length) return { zh: `第 ${space} 格上有骆驼。`, en: `Space ${space} has a camel on it.` };
      if (tile) return { zh: `第 ${space} 格已经有观众板块。`, en: `Space ${space} already has a spectator tile.` };
      const tiles = new Set((view.tiles || []).map((entry) => entry.space));
      if (tiles.has(space - 1) || tiles.has(space + 1)) {
        return { zh: `第 ${space} 格和别的观众板块相邻。`, en: `Space ${space} is next to another spectator tile.` };
      }
      const mine = own()?.tile?.space;
      if (mine === space) return { zh: `你的板块已经在第 ${space} 格。`, en: `Your tile is already on space ${space}.` };
      return { zh: `第 ${space} 格现在不能放板块。`, en: `Space ${space} cannot take your tile.` };
    }
    function cellText(space, stack, tile, reason) {
      const parts = [];
      if (stack.length) {
        const order = stack.slice().reverse().map((id) => camelName(id)).join(", ");
        parts.push({
          zh: `第 ${space} 格，驼队从上到下是 ${order}。压在上面的骆驼移动时会带走它上方的所有骆驼。`,
          en: `Space ${space}. The stack from top to bottom is ${order}. A camel carries everything above it when it moves.`
        });
      } else {
        parts.push({ zh: `第 ${space} 格是空的。`, en: `Space ${space} is empty.` });
      }
      if (tile) {
        parts.push({
          zh: `${name(tile.owner)} 的观众板块在这里，翻到${SIDE_WORD[tile.side].zh}面。`,
          en: `A spectator tile of ${name(tile.owner)} is here on its ${SIDE_WORD[tile.side].en} side.`
        });
      }
      if (space === view.track_length) {
        parts.push({ zh: "终点线在这一格之后。", en: "The finish line is just past this space." });
      }
      if (reason) parts.push({ zh: reason.zh, en: reason.en });
      return { zh: parts.map((part) => part.zh).join(""), en: parts.map((part) => part.en).join(" ") };
    }
    function rollText(roll) {
      if (!roll) return "No die rolled this leg";
      const who = roll.player_id ? name(roll.player_id) : "Pyramid";
      const arrow = roll.direction < 0 ? "↩" : "";
      let text = `${who}: ${camelName(roll.camel)} ${arrow}${roll.value} (${roll.from} → ${roll.to})`;
      if (roll.tile) text += ` · tile ${SIDE_ICON[roll.tile.side]} ${name(roll.tile.owner)} +1`;
      return text;
    }
    function logText(entry) {
      const who = entry.player_id ? name(entry.player_id) : "";
      if (entry.kind === "ticket") return `Leg ${entry.leg} · ${who} took the ${entry.value} ticket on ${camelName(entry.camel)}.`;
      if (entry.kind === "tile") return `Leg ${entry.leg} · ${who} put their tile on space ${entry.space} (${entry.side}).`;
      if (entry.kind === "roll") {
        const arrow = entry.direction < 0 ? "back " : "";
        const tile = entry.tile ? ` Tile on space ${entry.tile.space} (${entry.tile.side}) paid ${name(entry.tile.owner)} 1 coin.` : "";
        return `Leg ${entry.leg} · ${who} rolled ${camelName(entry.camel)} ${arrow}${entry.value}: ${entry.from} → ${entry.to}.${tile}`;
      }
      if (entry.kind === "finish_bet") return `Leg ${entry.leg} · ${who} placed a race bet on the ${entry.pile === "winner" ? "winner" : "last-place"} pile.`;
      if (entry.kind === "leg_end") {
        const payouts = (entry.payouts || []).map((row) => `${shortName(row.player_id)} ${signed(row.total)}`).join(", ");
        return `Leg ${entry.leg} scored · ${camelName(entry.first)} led, ${camelName(entry.second)} second.${payouts ? ` Net: ${payouts}.` : ""}`;
      }
      if (entry.kind === "race_end") return `Race over · ${camelName(entry.winner)} won, ${camelName(entry.loser)} was last.`;
      return `Leg ${entry.leg}`;
    }
    function reviewTitle() {
      if (view.stage === "leg_end") return `Leg ${view.leg} results`;
      const winners = view.winners || [];
      if (winners.length === 1) return `${name(winners[0])} wins with ${player(winners[0])?.coins ?? 0} coins`;
      if (winners.length > 1) return `Shared win: ${winners.map(name).join(", ")}`;
      return "Final results";
    }
    function reviewProgressText() {
      const total = (view.players || []).length;
      const ready = (view.ready || []).length;
      if (view.stage === "leg_end") return `Leg ${view.leg} scored · ${ready}/${total} ready`;
      if (view.stage === "final_review") return `Final results · ${ready}/${total} confirmed`;
      return reviewTitle();
    }
    function reviewPrimary() {
      if (!own()) return null;
      if (view.stage === "leg_end" && can("continue")) {
        return { label: "Next Leg", explainKey: "dock_continue", onClick: () => send({ type: "continue" }) };
      }
      if (view.stage === "final_review" && can("confirm_end")) {
        return { label: "Confirm results", explainKey: "dock_confirm", onClick: () => send({ type: "confirm_end" }) };
      }
      if (view.game_over) {
        return { label: "Play Again", explainKey: "play_again", onClick: playAgain };
      }
      return null;
    }
    function playAgain() {
      if (inFlight || !sock) return;
      inFlight = true;
      sock.emit("room:start", { config: {} });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { inFlight = false; if (view) render(); }, 5000);
    }
    function cellPos(space) {
      const index = space - 1;
      if (index < 5) return [1, index + 1];
      if (index < 9) return [index - 3, 5];
      if (index < 13) return [5, 13 - index];
      return [17 - index, 1];
    }

    // ---- review tables ---------------------------------------------------
    function tableNode(head, rows) {
      const table = document.createElement("table");
      table.className = "cu-grid";
      table.innerHTML = `<thead><tr>${head.map((cell) => `<th>${esc(cell)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody>`;
      return table;
    }
    function legTable(result) {
      const rows = result.payouts.map((payout) => {
        const tickets = payout.items.filter((item) => item.kind === "ticket")
          .map((item) => `${camelName(item.camel)} ${item.value} (${signed(item.gain)})`).join(", ");
        const pyramid = payout.items.find((item) => item.kind === "pyramid");
        return `<tr><th>${esc(name(payout.player_id))}</th><td>${tickets ? esc(tickets) : "—"}</td>`
          + `<td class="cu-num">${pyramid ? `+${pyramid.gain}` : "—"}</td>`
          + `<td class="cu-num ${gainClass(payout.total)}">${signed(payout.total)}</td>`
          + `<td class="cu-num">${payout.coins_before} → ${payout.coins_after}</td></tr>`;
      });
      return tableNode(["Player", "Tickets", "Pyramid", "Net", "Coins"], rows);
    }
    function pileTable(cards) {
      if (!cards.length) return muted("No cards placed.");
      const rows = cards.map((card, index) => `<tr><td class="cu-num">${index + 1}</td><td>${esc(name(card.owner))}</td>`
        + `<td>${camelChip(card.camel)} ${esc(camelName(card.camel))}</td>`
        + `<td class="cu-num ${card.correct ? "cu-plus" : "cu-minus"}">${card.correct ? "correct" : "wrong"} ${signed(card.gain)}</td></tr>`);
      return tableNode(["#", "Player", "Camel", "Result"], rows);
    }
    function legHistory() {
      const legs = (view.log || []).filter((entry) => entry.kind === "leg_end");
      if (!legs.length) return muted("No leg has been scored yet.");
      const rows = legs.map((entry) => {
        const payouts = (entry.payouts || []).map((row) => `${esc(name(row.player_id))} ${signed(row.total)}`).join(", ");
        return `<tr><td class="cu-num">${entry.leg}</td><td>${esc(camelName(entry.first))}</td><td>${esc(camelName(entry.second))}</td><td>${payouts || "—"}</td></tr>`;
      });
      return tableNode(["Leg", "1st", "2nd", "Net per player"], rows);
    }
    function standingsTable(result) {
      const winners = new Set(result.winners || []);
      const rows = result.standings.map((row) => `<tr class="${winners.has(row.player_id) ? "cu-win" : ""}">`
        + `<th>${esc(name(row.player_id))}${winners.has(row.player_id) ? " 🏆" : ""}</th>`
        + `<td class="cu-num">${row.coins_before}</td><td class="cu-num ${gainClass(row.finish_gain)}">${signed(row.finish_gain)}</td>`
        + `<td class="cu-num">${row.coins_after}</td></tr>`);
      return tableNode(["Player", "Coins before bets", "Race bets", "Final coins"], rows);
    }
    function para(text, className = "") {
      const node = document.createElement("p");
      if (className) node.className = className;
      node.textContent = text;
      return node;
    }
    function muted(text) { return para(text, "cu-muted"); }
    function heading(text) {
      const node = document.createElement("h4");
      node.textContent = text;
      return node;
    }
    function rankingLine(ranking) {
      return ranking.map((id, index) => `${index + 1}. ${camelName(id)} (space ${view.positions?.[id]?.space ?? "?"})`).join(" · ");
    }
    function reviewBody() {
      const fragment = document.createDocumentFragment();
      const leg = view.leg_result;
      const result = view.final_result;
      if (view.stage === "leg_end") {
        if (leg) {
          fragment.append(para(rankingLine(leg.ranking)), legTable(leg));
        } else {
          fragment.append(muted("No leg result yet."));
        }
        fragment.append(muted("Tickets pay their face value for 1st place, 1 coin for 2nd and lose 1 coin otherwise. Each pyramid ticket pays 1 coin. Money never drops below 0."));
        return fragment;
      }
      if (result) fragment.append(para(`Winner camel: ${camelName(result.winner)} · Last camel: ${camelName(result.loser)}`));
      fragment.append(heading(`Last leg (leg ${leg?.leg ?? view.leg})`), leg ? legTable(leg) : muted("No leg result."));
      fragment.append(heading("Race bets"));
      if (result) {
        fragment.append(para("Winner pile"), pileTable(result.piles.winner), para("Last-place pile"), pileTable(result.piles.loser));
        fragment.append(muted("Cards are listed in the order they were placed. Correct cards pay 8, 5, 3, 2, 1 in that order, and each wrong card costs 1 coin."));
      } else {
        fragment.append(muted("No race bets placed."));
      }
      fragment.append(heading("Leg history"), legHistory());
      fragment.append(heading("Final standings"), result ? standingsTable(result) : muted("—"));
      return fragment;
    }
    function renderReview() {
      const dialog = byId("Review");
      if (!dialog) return;
      if (!reviewing()) {
        if (dialog.open) dialog.close();
        return;
      }
      const previous = dialog.querySelector(".cu-review-body");
      const scroll = previous ? previous.scrollTop : 0;
      const head = document.createElement("div");
      head.className = "cu-review-head";
      const title = document.createElement("h3");
      title.textContent = reviewTitle();
      head.append(title, button("Close", "cu-btn", () => dialog.close(), null));
      const body = document.createElement("div");
      body.className = "cu-review-body";
      body.appendChild(reviewBody());
      const foot = document.createElement("div");
      foot.className = "cu-review-foot";
      const progress = document.createElement("span");
      progress.className = "cu-progress";
      progress.textContent = reviewProgressText();
      foot.appendChild(progress);
      const primary = reviewPrimary();
      if (primary) {
        foot.appendChild(button(primary.label, "cu-btn cu-primary", primary.onClick, primary.explainKey));
      } else if (view.stage !== "game_over") {
        const waiting = document.createElement("span");
        waiting.className = "cu-progress";
        waiting.textContent = own() ? "Waiting for the other players…" : "Spectating";
        foot.appendChild(waiting);
      }
      dialog.replaceChildren(head, body, foot);
      body.scrollTop = scroll;
      describe(dialog, "review", {
        zh: `${reviewTitle()}。面板列出每个人的每一笔得分和钱的变动。所有玩家确认后才会继续。`,
        en: `${reviewTitle()}. The panel lists every payout and coin change for each player. Nothing continues until everyone confirms.`
      });
      describe(foot.querySelector("[data-camel-up-explain='dock_continue']"), "dock_continue", {
        zh: "确认已经看过本段结算。所有玩家都点过之后下一段才开始，赛段票会重新发回牌堆。",
        en: "Confirm that you have read this leg's result. The next leg starts once every player has pressed it, and all leg tickets return to the stacks."
      });
      describe(foot.querySelector("[data-camel-up-explain='dock_confirm']"), "dock_confirm", {
        zh: "确认已经看过终局结算。所有玩家都确认之后才会出现 Play Again。",
        en: "Confirm that you have read the final results. Play Again appears only after every player has confirmed."
      });
      describe(foot.querySelector("[data-camel-up-explain='play_again']"), "play_again", {
        zh: "所有玩家都已确认结果。用同样的玩家重新开一局。",
        en: "Everyone has confirmed the results. Start a new race with the same players."
      });
    }
    function openReview() {
      const dialog = byId("Review");
      if (!dialog || !reviewing()) return;
      renderReview();
      if (dialog.open) return;
      try {
        dialog.showModal();
      } catch (error) {
        dialog.setAttribute("open", "open");
      }
    }

    // ---- section renderers ----------------------------------------------
    function renderStatus() {
      const node = byId("Status");
      if (!node) return;
      node.textContent = flashText || statusText();
      node.classList.toggle("cu-alert", Boolean(flashText));
    }
    function renderRanking() {
      const node = byId("Ranking");
      node.replaceChildren();
      (view.ranking || []).forEach((id, index) => {
        const info = meta(id);
        const space = view.positions?.[id]?.space ?? "?";
        const chip = document.createElement("span");
        chip.className = "cu-rank-chip";
        chip.innerHTML = `<b>${index + 1}</b><span class="cu-dot" style="background:${info.color}"></span>${esc(info.en)}<i>@${space}</i>`;
        describe(chip, `rank_${id}`, {
          zh: `现在第 ${index + 1} 名：${info.zh}驼在第 ${space} 格。赛段结束时第一名拿面值，第二名拿 1，其他名次扣 1。`,
          en: `Currently ${index + 1}: the ${info.en} camel on space ${space}. At leg scoring first place pays the ticket value, second pays 1 and every other place loses 1.`
        }, true);
        node.appendChild(chip);
      });
      describe(node, "ranking", {
        zh: `实时名次，只数 5 只赛驼，疯驼不参与。现在的顺序是 ${(view.ranking || []).map(camelName).join("、")}。`,
        en: `Live standings for the five racing camels only. The current order is ${(view.ranking || []).map(camelName).join(", ")}.`
      });
    }
    function renderOfftrack(stacks) {
      const node = byId("Offtrack");
      if (!node) return;
      const off = Array.from(stacks.entries())
        .filter(([space]) => space < 1 || space > view.track_length)
        .sort((first, second) => first[0] - second[0]);
      node.classList.toggle("hidden", !off.length);
      node.replaceChildren();
      off.forEach(([space, list]) => {
        const item = document.createElement("div");
        item.className = "cu-off-item";
        const label = space > view.track_length ? `Past the line (+${space - view.track_length})` : `Before the start (${space})`;
        item.innerHTML = `<span class="cu-off-label">${esc(label)}</span><span class="cu-off-row">${list.slice().reverse().map(camelToken).join("")}</span>`;
        describe(item, `offtrack_${space}`, {
          zh: `越线的驼队，从上到下是 ${list.slice().reverse().map((id) => meta(id).zh).join("、")}。比赛已经结束。`,
          en: `A unit that crossed the line, from top to bottom: ${list.slice().reverse().map(camelName).join(", ")}. The race has ended.`
        }, true);
        node.appendChild(item);
      });
    }
    function renderTrack() {
      const track = byId("Track");
      track.replaceChildren();
      const stacks = new Map((view.stacks || []).map((entry) => [entry.space, entry.camels]));
      const tiles = new Map((view.tiles || []).map((entry) => [entry.space, entry]));
      const legalSpaces = new Set(view.legal_spaces || []);
      const placing = can("spectator");
      for (let space = 1; space <= view.track_length; space += 1) {
        const [row, col] = cellPos(space);
        const stack = stacks.get(space) || [];
        const tile = tiles.get(space);
        const legal = placing && legalSpaces.has(space);
        const node = document.createElement(legal ? "button" : "div");
        const picked = mask?.kind === "spectator" && mask.space === space;
        node.className = `cu-cell${legal ? " cu-legal" : ""}${picked ? " cu-picked" : ""}${space === view.track_length ? " cu-finish-cell" : ""}`;
        node.style.gridRow = String(row);
        node.style.gridColumn = String(col);
        if (legal) {
          node.type = "button";
          node.setAttribute("aria-label", `Space ${space}: place your spectator tile`);
        }
        const owner = tile ? Array.from(name(tile.owner)).slice(0, 2).join("") : "";
        node.innerHTML = `<span class="cu-space-no">${space}</span>`
          + (tile ? `<span class="cu-tile">${SIDE_ICON[tile.side]}${esc(owner)}</span>` : "")
          + (stack.length ? stackHtml(stack) : "");
        const reasonText = legal ? null : spaceReason(space, stack, tile, legalSpaces);
        describe(node, `cell_${space}`, cellText(space, stack, tile, reasonText), !legal);
        if (legal) {
          describe(node, `cell_${space}`, {
            zh: `${cellText(space, stack, tile, { zh: "轮到你时可以点这一格放置观众板块。", en: "" }).zh}`,
            en: `${cellText(space, stack, tile, { zh: "", en: "On your turn you can tap this space to place your spectator tile." }).en}`
          }, false);
          node.addEventListener("click", () => {
            if (explain.isActive?.()) return;
            mask = { kind: "spectator", space };
            render();
          });
        }
        track.appendChild(node);
      }
      describe(track, "track", {
        zh: `16 格赛道，骆驼顺时针前进，终点线在第 ${view.track_length} 格之后。本段还剩 ${view.pyramid_tickets} 张金字塔票。`,
        en: `The 16-space track. Camels run clockwise and the finish line is just past space ${view.track_length}. ${view.pyramid_tickets} pyramid tickets are left this leg.`
      });
      renderOfftrack(stacks);
    }
    function renderCenter() {
      const me = own();
      byId("Leg").textContent = `Leg ${view.leg}`;
      const total = view.static?.pyramid_tickets || 5;
      const left = view.pyramid_tickets;
      const pyramid = byId("Pyramid");
      pyramid.innerHTML = `<span aria-hidden="true">🎟</span>${Array.from({ length: total }, (_, index) =>
        `<span class="cu-pyr-token${index < total - left ? " cu-out" : ""}"></span>`).join("")}`;
      pyramid.setAttribute("aria-label", `${left} pyramid tickets left this leg`);
      describe(pyramid, "pyramid_tickets", {
        zh: `金字塔票：本段还剩 ${left} 张，共 ${total} 张。每摇一次骰子用掉 1 张并给你 1 张，结算时每张换 1 块钱。全部用完这一段就结束。`,
        en: `Pyramid tickets: ${left} of ${total} left this leg. Each die roll uses one and gives you one, worth 1 coin at scoring. The leg ends when the last one is used.`
      }, true);

      const leftSet = new Set(view.dice_left || []);
      const rolled = new Map((view.dice_out || []).map((entry) => [entry.die, entry.value]));
      const dice = byId("Dice");
      dice.replaceChildren();
      [...racingIds(), "grey"].forEach((die) => {
        const out = !leftSet.has(die);
        const info = die === "grey" ? GREY_DIE : meta(die);
        const node = document.createElement("span");
        node.className = `cu-die${out ? " cu-out" : ""}`;
        node.style.setProperty("--cu-color", info.color);
        node.style.setProperty("--cu-text", die === "grey" ? GREY_DIE.text : textColor(die));
        node.textContent = out ? String(rolled.get(die) ?? "–") : (die === "grey" ? "↩" : short(die));
        const text = die === "grey"
          ? {
            zh: out ? `灰色骰子：这一段已经摇过，掷出 ${rolled.get(die)}。` : "灰色骰子：还在金字塔里。摇到它会让一只疯驼逆时针走 1 到 3 格，并带走背上的骆驼。",
            en: out ? `Grey die: already rolled this leg, showing ${rolled.get(die)}.` : "Grey die: still in the pyramid. It sends one crazy camel 1 to 3 spaces counterclockwise, carrying any camel on its back."
          }
          : {
            zh: out ? `${info.zh}驼骰子：这一段已经摇过，掷出 ${rolled.get(die)}，所以本段不会再走。` : `${info.zh}驼骰子：还在金字塔里，摇到它${info.zh}驼前进 1 到 3 格。`,
            en: out ? `${info.en} die: already rolled this leg, showing ${rolled.get(die)}, so that camel cannot move again this leg.` : `${info.en} die: still in the pyramid. Rolling it moves the ${info.en} camel 1 to 3 spaces.`
          };
        describe(node, `die_${die}`, text, true);
        dice.appendChild(node);
      });

      const lastRoll = byId("LastRoll");
      lastRoll.textContent = rollText(view.last_roll);
      if (view.last_roll) {
        const roll = view.last_roll;
        const tile = roll.tile ? ` 板块在第 ${roll.tile.space} 格，${name(roll.tile.owner)} 得 1 块钱。` : "";
        const tileEn = roll.tile ? ` The tile on space ${roll.tile.space} paid ${name(roll.tile.owner)} 1 coin.` : "";
        describe(lastRoll, "last_roll", {
          zh: `最近一次摇骰：${roll.player_id ? name(roll.player_id) : "金字塔"}摇出${meta(roll.camel).zh}驼 ${roll.value}，从第 ${roll.from} 格到第 ${roll.to} 格。${tile}`,
          en: `Latest roll: ${roll.player_id ? name(roll.player_id) : "the pyramid"} moved the ${camelName(roll.camel)} camel ${roll.value} from space ${roll.from} to space ${roll.to}.${tileEn}`
        }, true);
      } else {
        describe(lastRoll, "last_roll", {
          zh: "这一段还没有摇过骰子。",
          en: "No die has been rolled this leg yet."
        }, true);
      }

      const rollBtn = byId("RollBtn");
      rollBtn.setAttribute("aria-disabled", String(!can("pyramid")));
      describe(rollBtn, "roll", {
        zh: `从金字塔里随机抽一颗骰子并掷出，对应骆驼前进，你拿 1 张金字塔票。现在金字塔里有 ${(view.dice_left || []).length} 颗骰子。${can("pyramid") ? "轮到你，可以摇。" : "只有轮到你时才能摇。"}`,
        en: `Draw a random die from the pyramid and roll it. That camel moves and you take 1 pyramid ticket. ${(view.dice_left || []).length} dice are still in the pyramid.${can("pyramid") ? " It is your turn, so you can roll." : " You can roll only on your own turn."}`
      });

      const finish = byId("Finish");
      const tileText = me?.tile ? `your tile: space ${me.tile.space} ${SIDE_ICON[me.tile.side]}` : (me ? "your tile: not placed" : "");
      finish.textContent = `🏁 finish line after space ${view.track_length}${tileText ? ` · ${tileText}` : ""}`;
      describe(finish, "finish_line", {
        zh: `终点线在第 ${view.track_length} 格之后，任何一只骆驼越过它比赛就立刻结束。${me?.tile ? `你的观众板块在第 ${me.tile.space} 格，${SIDE_WORD[me.tile.side].zh}面。` : ""}`,
        en: `The finish line is past space ${view.track_length}, and the race ends the moment any camel crosses it.${me?.tile ? ` Your spectator tile is on space ${me.tile.space}, ${SIDE_WORD[me.tile.side].en} side.` : ""}`
      }, true);
      describe(byId("Center"), "center", {
        zh: `现在是第 ${view.leg} 段，金字塔里还有 ${(view.dice_left || []).length} 颗骰子和 ${left} 张金字塔票。`,
        en: `Leg ${view.leg}. The pyramid holds ${(view.dice_left || []).length} dice and ${left} pyramid tickets.`
      });
    }
    function renderTickets() {
      const row = byId("Tickets");
      row.replaceChildren();
      const enabledTurn = can("bet_ticket");
      racingIds().forEach((id) => {
        const values = view.ticket_stacks?.[id] || [];
        const top = values[0];
        const info = meta(id);
        const node = document.createElement("button");
        node.type = "button";
        node.className = `cu-ticket${top ? "" : " cu-empty"}${mask?.kind === "ticket" && mask.camel === id ? " cu-selected" : ""}`;
        node.style.setProperty("--cu-color", info.color);
        node.style.setProperty("--cu-text", textColor(id));
        node.setAttribute("aria-disabled", String(!top || !enabledTurn));
        node.setAttribute("aria-label", `${info.en} leg ticket${top ? `, value ${top}, ${values.length} left` : ", none left"}`);
        node.innerHTML = `<span class="cu-ticket-name">${esc(info.en)}</span><span class="cu-ticket-value">${top ?? "—"}</span><span class="cu-ticket-left">${values.length} left</span>`;
        const rank = (view.ranking || []).indexOf(id) + 1;
        describe(node, `ticket_${id}`, {
          zh: top
            ? `${info.zh}驼赛段票，牌堆顶上现在是 ${top} 分，还剩 ${values.length} 张。${info.zh}驼现在第 ${rank} 名。拿这张票会结束你的回合。`
            : `${info.zh}驼的赛段票这一段已经拿完。`,
          en: top
            ? `${info.en} leg ticket, top value ${top}, ${values.length} left. ${info.en} is currently ${rank}. Taking a ticket uses your whole turn.`
            : `No ${info.en} leg tickets are left this leg.`
        });
        node.addEventListener("click", () => {
          if (explain.isActive?.()) return;
          if (!top) { flash(`No ${info.en} tickets are left this leg.`); return; }
          if (!enabledTurn) { flash("You can take a leg ticket only on your own turn."); return; }
          mask = { kind: "ticket", camel: id };
          render();
        });
        row.appendChild(node);
      });
      byId("TicketHint").textContent = "1st pays face value · 2nd pays 1 · otherwise −1";
      describe(ticketSection, "tickets", {
        zh: `赛段票。每只赛驼一叠，按 5、3、2、2 递减。上面的大数字是现在能拿到的面值，下面是这一叠还剩几张。`,
        en: "Leg tickets. Each racing camel has a stack worth 5, 3, 2, 2 from the top. The big number is the value you would take now and the small number is how many are left."
      });
    }
    function renderPiles() {
      const row = byId("Piles");
      row.replaceChildren();
      const cardsLeft = (view.my_cards || []).length;
      [["winner", "🏆 Winner"], ["loser", "🐢 Last place"]].forEach(([pile, label]) => {
        const cards = view.finish_piles?.[pile] || [];
        const mine = cards.filter((card) => card.owner === view.you && card.camel);
        const node = document.createElement("button");
        node.type = "button";
        node.className = `cu-pile${mask?.kind === "finish" && mask.pile === pile ? " cu-selected" : ""}`;
        node.setAttribute("aria-disabled", String(!can("finish_bet") || !cardsLeft));
        node.innerHTML = `<span class="cu-pile-title">${label}</span><span class="cu-pile-count">${cards.length} card${cards.length === 1 ? "" : "s"}</span>`
          + `<span class="cu-pile-mine">${mine.map((card) => camelChip(card.camel)).join("")}</span>`;
        describe(node, `pile_${pile}`, {
          zh: `${pile === "winner" ? "冠军" : "垫底"}牌堆，现在有 ${cards.length} 张牌，其中 ${mine.length} 张是你的。${cardsLeft ? `你还有 ${cardsLeft} 张骆驼牌可以打。` : "你的骆驼牌已经用完。"}`,
          en: `The ${pile === "winner" ? "winner" : "last-place"} pile holds ${cards.length} card${cards.length === 1 ? "" : "s"}, ${mine.length} of them yours.${cardsLeft ? ` You still have ${cardsLeft} camel cards to play.` : " You have no camel cards left."}`
        });
        node.addEventListener("click", () => {
          if (explain.isActive?.()) return;
          if (!cardsLeft) { flash("You have no camel cards left to play."); return; }
          if (!can("finish_bet")) { flash("You can place a race bet only on your own turn."); return; }
          mask = { kind: "finish", pile, camel: cardsLeft === 1 ? view.my_cards[0] : null };
          render();
        });
        row.appendChild(node);
      });
      byId("CardsLeft").textContent = `${cardsLeft} card${cardsLeft === 1 ? "" : "s"} left`;
      describe(pileSection, "piles", {
        zh: "总冠军和总垫底牌堆。打出的牌面朝下，只有你自己看得见牌面。结算时按放入顺序，押中的牌赔 8、5、3、2、1，押错的牌每张扣 1。",
        en: "Winner and last-place piles. Cards go face down and only you can see your own. At the end, correct cards pay 8, 5, 3, 2, 1 in placement order and every wrong card costs 1 coin."
      });
    }
    function renderPlayers() {
      const list = byId("Players");
      list.replaceChildren();
      const review = reviewing();
      view.players.forEach((entry) => {
        const row = document.createElement("div");
        row.className = `cu-player${entry.active ? " cu-active" : ""}${entry.is_you ? " cu-you" : ""}`;
        const mark = marker(entry.player_id);
        const tickets = (entry.tickets || []).map((ticket) => camelChip(ticket.camel, ticket.value)).join("");
        const tile = entry.tile ? `<span class="cu-ptile">${SIDE_ICON[entry.tile.side]}${entry.tile.space}</span>` : "";
        const ready = review ? `<span class="cu-pready">${entry.ready ? "✓ ready" : "…"}</span>` : "";
        row.innerHTML = `<span class="cu-pmark" style="color:${mark.color}" aria-hidden="true">${mark.shape}</span>`
          + `<span class="cu-pname">${esc(entry.name)}${entry.is_bot ? " <small>Bot</small>" : ""}${entry.is_you ? " <small>you</small>" : ""}</span>`
          + `<span class="cu-pstat">💰${entry.coins}</span>`
          + (tickets ? `<span class="cu-ptickets">${tickets}</span>` : "")
          + (entry.pyramid_tickets ? `<span class="cu-pstat">🎟${entry.pyramid_tickets}</span>` : "")
          + `<span class="cu-pstat">🃏${entry.cards_left}</span>${tile}${ready}`;
        const held = (entry.tickets || []).map((ticket) => `${meta(ticket.camel).zh}驼 ${ticket.value} 分`).join("、");
        const heldEn = (entry.tickets || []).map((ticket) => `${camelName(ticket.camel)} ${ticket.value}`).join(", ");
        describe(row, `player_${entry.player_id}`, {
          zh: `${entry.name}${entry.is_you ? "（你）" : ""}：${entry.coins} 块钱。${held ? `手里的赛段票：${held}。` : "手里没有赛段票。"}金字塔票 ${entry.pyramid_tickets} 张，还有 ${entry.cards_left} 张竞猜牌没打。${entry.tile ? `观众板块在第 ${entry.tile.space} 格，${SIDE_WORD[entry.tile.side].zh}面。` : "还没有放观众板块。"}${review ? (entry.ready ? "已经确认结算。" : "还没有确认结算。") : ""}`,
          en: `${entry.name}${entry.is_you ? " (you)" : ""}: ${entry.coins} coins. ${heldEn ? `Leg tickets held: ${heldEn}.` : "No leg tickets held."} ${entry.pyramid_tickets} pyramid tickets and ${entry.cards_left} race-bet cards left. ${entry.tile ? `Spectator tile on space ${entry.tile.space}, ${SIDE_WORD[entry.tile.side].en} side.` : "No spectator tile placed."}${review ? (entry.ready ? " Has confirmed the results." : " Has not confirmed the results yet.") : ""}`
        }, true);
        list.appendChild(row);
      });
    }
    function renderLog() {
      const list = byId("Log");
      list.replaceChildren();
      (view.log || []).slice().reverse().forEach((entry) => {
        const node = document.createElement("li");
        node.textContent = logText(entry);
        if (entry.player_id && entry.player_id === view.you) node.className = "cu-mine";
        list.appendChild(node);
      });
    }
    function renderDock() {
      const dock = byId("Dock");
      const show = reviewing();
      dock.classList.toggle("hidden", !show);
      dock.replaceChildren();
      if (!show) return;
      const text = document.createElement("span");
      text.textContent = reviewProgressText();
      dock.append(text, button("View results", "cu-btn", openReview, "dock_view"));
      const primary = reviewPrimary();
      if (primary) dock.appendChild(button(primary.label, "cu-btn cu-primary", primary.onClick, primary.explainKey));
      describe(dock, "dock_view", {
        zh: "重新打开结算面板查看每一笔得分。",
        en: "Reopen the results panel to read every payout."
      });
      describe(dock.querySelector("[data-camel-up-explain='dock_continue']"), "dock_continue", {
        zh: "确认已经看过本段结算。所有玩家都点过之后下一段才开始。",
        en: "Confirm that you have read this leg's result. The next leg starts once every player has pressed it."
      });
      describe(dock.querySelector("[data-camel-up-explain='dock_confirm']"), "dock_confirm", {
        zh: "确认已经看过终局结算。所有玩家都确认之后才会出现 Play Again。",
        en: "Confirm that you have read the final results. Play Again appears only after every player has confirmed."
      });
      describe(dock.querySelector("[data-camel-up-explain='play_again']"), "play_again", {
        zh: "所有玩家都已确认结果。用同样的玩家重新开一局。",
        en: "Everyone has confirmed the results. Start a new race with the same players."
      });
    }

    function render() {
      if (!view) return;
      camels = {};
      FALLBACK_CAMELS.forEach((entry) => { camels[entry.id] = entry; });
      [...(view.static?.racing_camels || []), ...(view.static?.crazy_camels || [])].forEach((entry) => {
        camels[entry.id] = { ...camels[entry.id], ...entry };
      });
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      if (mask?.kind === "ticket" && !(view.ticket_stacks?.[mask.camel] || []).length) mask = null;
      if (mask?.kind === "spectator" && !(view.legal_spaces || []).includes(mask.space)) mask = null;
      renderStatus();
      renderRanking();
      renderTrack();
      renderCenter();
      renderTickets();
      renderPiles();
      renderMasks();
      renderPlayers();
      renderLog();
      renderDock();
      renderReview();
      const needs = Boolean((view.legal_actions || []).length) && !view.game_over;
      document.body.classList.toggle("camel-up-needs-action", needs);
      hintWidget.refresh();
      explain.refresh?.();
    }

    const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: "camel_up",
      button: byId("HintBtn"),
      className: "cu-hint-dialog",
      onOpen: () => { explain.exit(); help.close(); hideTooltip(); },
      onClick: (event, dialog) => {
        const node = event.target.closest?.("[data-cu-hint]");
        if (!node) return;
        dialog.close();
        applyHintAction(node.dataset.cuHint, node.dataset);
      },
      render: (hintLang) => {
        const advice = window.camelUpHintTools?.build ? window.camelUpHintTools.build(view, { inFlight, mask }, hintLang) : null;
        if (!advice) return "<p>Hints are not available right now.</p>";
        const items = advice.items.map((entry, index) => {
          const action = entry.action;
          const attrs = action ? [`data-cu-hint="${esc(action.type)}"`] : [];
          if (action?.camel) attrs.push(`data-cu-camel="${esc(action.camel)}"`);
          if (action?.pile) attrs.push(`data-cu-pile="${esc(action.pile)}"`);
          if (action?.space) attrs.push(`data-cu-space="${esc(action.space)}"`);
          const jump = action ? `<p><button type="button" class="cu-btn" ${attrs.join(" ")}>Show me</button></p>` : "";
          return `<li><h4>${esc(entry.title)}</h4><p>${esc(entry.reason)}</p>${jump}</li>`;
        }).join("");
        return `<p class="cu-hint-summary">${esc(advice.summary)}</p><ol class="cu-hint-list">${items}</ol><p class="cu-hint-caveat">${esc(advice.caveat)}</p>`;
      }
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    function applyHintAction(type, data) {
      if (!view || view.active_player !== view.you) return;
      if (type === "bet_ticket" && data.cuCamel && can("bet_ticket")) {
        mask = { kind: "ticket", camel: data.cuCamel };
        render();
        ticketSection?.scrollIntoView({ block: "nearest" });
      } else if (type === "spectator" && data.cuSpace && can("spectator")) {
        const space = Number(data.cuSpace);
        if (!(view.legal_spaces || []).includes(space)) { flash(`Space ${space} cannot take your tile right now.`); return; }
        mask = { kind: "spectator", space };
        render();
      } else if (type === "finish_bet" && data.cuPile && can("finish_bet")) {
        mask = { kind: "finish", pile: data.cuPile, camel: (view.my_cards || []).length === 1 ? view.my_cards[0] : null };
        render();
        pileSection?.scrollIntoView({ block: "nearest" });
      } else if (type === "pyramid" && can("pyramid")) {
        flash("Press Roll a die in the middle of the track when you are ready.");
      }
    }

    function renderState(data) {
      if (data?.game_type !== "camel_up" || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState?.room_id && currentRoomState.room_id !== data.room_id) return;
      const incoming = data.view;
      const roomChanged = activeRoom !== data.room_id;
      const viewerChanged = Boolean(view && view.you !== incoming.you);
      const changed = roomChanged || viewerChanged || view?.revision !== incoming.revision;
      const stageChanged = roomChanged || viewerChanged || lastStage !== incoming.stage;
      if (roomChanged || viewerChanged) hintWidget.close();
      activeRoom = data.room_id;
      view = incoming;
      inFlight = false;
      flashText = null;
      lastStage = incoming.stage;
      clearTimeout(requestTimer);
      clearTimeout(flashTimer);
      hideTooltip();
      if (changed) mask = null;
      render();
      if (stageChanged && reviewing()) openReview();
    }

    function reset() {
      hintWidget.close();
      help.close();
      explain.exit();
      const dialog = byId("Review");
      if (dialog?.open) dialog.close();
      view = null;
      activeRoom = null;
      inFlight = false;
      flashText = null;
      mask = null;
      lastStage = null;
      clearTimeout(requestTimer);
      clearTimeout(flashTimer);
      hideTooltip();
      document.body.classList.remove("camel-up-needs-action");
      byId("Table").classList.add("hidden");
      byId("Lobby").classList.remove("hidden");
      showMask("camelUpConfirm", centerWrap, null);
      showMask("camelUpTicketMask", ticketSection, null);
      showMask("camelUpPileMask", pileSection, null);
      ["Ranking", "Track", "Dice", "Tickets", "Piles", "Players", "Log", "Dock", "Offtrack"].forEach((suffix) => byId(suffix)?.replaceChildren());
    }

    function syncRoom(room) {
      if (!room || room.game_type !== "camel_up" || room.status === "lobby" || (activeRoom && activeRoom !== room.room_id)) reset();
    }

    byId("HintBtn")?.addEventListener("click", () => hintWidget.open());
    byId("HelpBtn")?.addEventListener("click", () => { hintWidget.close(); explain.exit(); hideTooltip(); help.open(); });
    byId("ExplainBtn")?.addEventListener("click", () => { hintWidget.close(); hideTooltip(); explain.toggle(); });
    byId("RollBtn")?.addEventListener("click", () => {
      if (explain.isActive?.()) return;
      if (can("pyramid")) send({ type: "pyramid" });
      else flash(rollWhy());
    });
    const reviewDialog = byId("Review");
    reviewDialog?.addEventListener("click", (event) => { if (event.target === reviewDialog) reviewDialog.close(); });

    panel.addEventListener("pointerdown", (event) => {
      gesture = { id: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false, touch: event.pointerType === "touch" };
      suppressClick = false;
    });
    document.addEventListener("pointermove", (event) => {
      if (gesture?.id === event.pointerId && Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) > 9) gesture.moved = true;
    }, true);
    document.addEventListener("pointerup", (event) => {
      if (gesture?.id !== event.pointerId) return;
      suppressClick = gesture.moved;
      if (gesture.touch && !gesture.moved) {
        const node = event.target.closest?.("[data-cu-tip]");
        if (node && panel.contains(node)) showTooltip(node);
      }
      gesture = null;
    }, true);
    document.addEventListener("pointercancel", () => { suppressClick = Boolean(gesture?.moved); gesture = null; }, true);
    panel.addEventListener("click", (event) => {
      if (event.target.closest?.("dialog")) return;
      if (suppressClick) {
        suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (mask && !event.target.closest?.(".cu-confirm, .cu-ticket-row, .cu-pile-row, .cu-track")) closeMask();
    }, true);
    panel.addEventListener("pointerover", (event) => {
      if (event.pointerType === "touch") return;
      const node = event.target.closest?.("[data-cu-tip]");
      if (node && panel.contains(node)) showTooltip(node);
    });
    panel.addEventListener("focusin", (event) => {
      const node = event.target.closest?.("[data-cu-tip]");
      if (node && panel.contains(node)) showTooltip(node);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || hintWidget.isOpen() || help.isOpen?.()) return;
      hideTooltip();
      if (mask && !byId("Review")?.open) closeMask();
    });
    window.addEventListener("scroll", hideTooltip, true);

    if (sock) {
      sock.on("room:state", syncRoom);
      sock.on("system:error", () => {
        if (!inFlight) return;
        inFlight = false;
        clearTimeout(requestTimer);
        if (view) render();
      });
    }
    window.renderCamelUpGameState = renderState;
    window.showCamelUpHeaderActions = (show) => {
      const header = byId("HeaderActions");
      if (header) header.style.display = show ? "flex" : "none";
      if (!show) reset();
    };
    window.camelUpDebug = {
      openReview,
      closeReview: () => byId("Review")?.close(),
      snapshot: () => ({
        revision: view?.revision ?? 0,
        stage: view?.stage ?? null,
        leg: view?.leg ?? 0,
        activePlayer: view?.active_player ?? null,
        legal: view?.legal_actions || [],
        legalSpaces: view?.legal_spaces || [],
        pyramidTickets: view?.pyramid_tickets ?? 0,
        diceLeft: view?.dice_left || [],
        ranking: view?.ranking || [],
        mask: mask ? { ...mask } : null,
        inFlight,
        gameOver: Boolean(view?.game_over),
        winners: view?.winners || [],
        ready: view?.ready || [],
        reviewOpen: Boolean(byId("Review")?.open),
        you: view?.you ?? null,
        players: (view?.players || []).map((entry) => ({
          id: entry.player_id, name: entry.name, coins: entry.coins, isBot: entry.is_bot,
          tickets: entry.tickets, cardsLeft: entry.cards_left, tile: entry.tile, ready: entry.ready
        }))
      })
    };
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined"
        && lastGameStatePayload?.room_id === currentRoomState?.room_id && currentRoomState?.status !== "lobby") renderState(lastGameStatePayload);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
