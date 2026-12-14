(function () {
  "use strict";
  const GAME_ID = "sky_team";
  const PREFIX = "skyTeam";
  const ATTR = "data-sky-team-explain";
  const GEAR = [[1, 2], [3, 4], [5, 6]];
  const FLAP = [[1, 2], [2, 3], [4, 5], [5, 6]];
  const BRAKE = [2, 4, 6];
  const ICE = [2, 3, 4, 5];
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "天合小队 · Sky Team", en: "Sky Team" },
    basic: {
      win: {
        zh: "七轮之内把飞机停在机场，并且满足全部着陆条件。",
        en: "Reach the airport within seven rounds and satisfy every landing check.",
      },
      turn: {
        zh: "每轮各自掷四颗骰子，轮流各放一颗到控制面板上。",
        en: "Each round you roll four dice and take turns placing one die at a time.",
      },
      key: {
        zh: "掷骰之后不能说话，你放骰子的位置就是给搭档的信号。",
        en: "No talking once the dice are rolled, so where you place a die is your signal.",
      },
    },
    sections: [
      {
        id: "flow",
        label: { zh: "回合流程", en: "Round flow" },
        html: {
          zh: "<p>每轮三个阶段。</p><p><strong>讨论与掷骰</strong>：双方先商量本轮目标，然后各自在屏风后掷四颗骰子。轮首若当前进近位置印有交通骰图标，就按图标数量掷黑骰，并在从当前位置数第 N 格放一架飞机。</p><p><strong>放置骰子</strong>：先手由高度轨当前格的箭头决定，之后轮流各放一颗。</p><p><strong>回合结束</strong>：高度下降一千英尺，收回骰子，检查是否进入最终着陆轮。</p>",
          en: "<p>Every round has three phases.</p><p><strong>Discuss and roll</strong>: agree on a goal, then roll four dice behind your screen. If the current approach space prints traffic icons, roll the black die once per icon and put a plane on the space that many steps ahead.</p><p><strong>Place dice</strong>: the altitude track arrow names the first player, then you alternate one die at a time.</p><p><strong>End of round</strong>: descend one thousand feet, take the dice back and check for the final round.</p>",
        },
      },
      {
        id: "cockpit",
        label: { zh: "操控区", en: "Cockpit" },
        html: {
          zh: "<p><strong>轴线</strong>：双方各放一颗。第二颗放下时按点数差转动，偏向点数高的一方。箭头指向红叉即失控。</p><p><strong>引擎</strong>：双方各放一颗。两颗点数相加后与速度表比较，低于蓝标不前进，介于两标之间前进一格，高于橙标前进两格。</p><p><strong>起落架</strong>（机长）与<strong>襟翼</strong>（副机长）：按格子上印的点数放，起落架顺序任意，襟翼必须按顺序。每亮一格绿灯就把对应的气动标记右移一格。</p><p><strong>刹车</strong>（机长）：依次放 2、4、6，终局速度必须低于刹车值。</p><p><strong>无线电</strong>：放一颗骰子，移除从当前位置数第 N 格的一架飞机，N 就是骰子点数。</p><p><strong>集中区</strong>：放一颗用不上的骰子，换一个咖啡标记。咖啡可以把自己正在放的骰子加减一，不能跨越 1 和 6。</p>",
          en: "<p><strong>Axis</strong>: both players place one die. When the second lands, the difference turns the disc towards the higher die. Pointing at a red cross is a spin.</p><p><strong>Engines</strong>: both players place one die. Their sum is compared with the speed gauge: below the blue marker means no movement, between the markers one space, above the orange marker two spaces.</p><p><strong>Landing gear</strong> (pilot) and <strong>flaps</strong> (co-pilot): match the printed numbers, gear in any order, flaps in order. Each green light moves its aerodynamic marker one step right.</p><p><strong>Brakes</strong> (pilot): place 2, then 4, then 6. The final speed must be below the brake value.</p><p><strong>Radio</strong>: remove one plane from the space that many steps ahead of the current position.</p><p><strong>Concentration</strong>: dump a spare die for a coffee token. Coffee shifts the die you are placing by one, without wrapping between 1 and 6.</p>",
        },
      },
      {
        id: "modules",
        label: { zh: "进阶模块", en: "Modules" },
        html: {
          zh: "<p><strong>交通骰</strong>：轮首在当前格按图标数量掷黑骰并放飞机。盒内只有十二个飞机标记，用完就不再放。</p><p><strong>转弯</strong>：离开印有图标的格子时，轴线必须落在图标允许的位置，否则坠毁。前进两格时还要检查途经格。</p><p><strong>煤油</strong>：在煤油格放一颗骰子，燃料减少该点数。整轮没人放就减少 6。降到红叉即失败。</p><p><strong>实习生</strong>：从自己一侧取走最近的标记，它就是一颗额外的骰子。终局时版图上不能剩下标记。</p><p><strong>风</strong>：轴线结算后风圈跟着轴线偏离中心的格数转动，引擎总和加上风值。顶风剧本把风值取反。</p><p><strong>结冰刹车</strong>：2、3、4、5 四个数字各有两个格子，两格都放满才算完成一个数字。终局前必须越过 5。</p>",
          en: "<p><strong>Traffic die</strong>: at the start of a round, roll the black die once per printed icon and place a plane. The box only holds twelve plane tokens.</p><p><strong>Turns</strong>: when you leave a space with a turn icon, the axis must sit on one of the allowed marks. Moving two spaces also checks the space you pass through.</p><p><strong>Kerosene</strong>: a die on the fuel space lowers the marker by its value. An empty space costs six at the end of the round. Reaching the red cross loses.</p><p><strong>Intern</strong>: take the token nearest your side and use it as an extra die. The board must be empty at the end.</p><p><strong>Wind</strong>: after the axis resolves, the wind ring follows how far the axis is off centre, and the wind value joins the engine total. Head-on scenarios invert it.</p><p><strong>Ice brakes</strong>: 2, 3, 4 and 5 each have two spaces, and a number only counts when both are filled. The marker must pass 5 before the end.</p>",
        },
      },
      {
        id: "landing",
        label: { zh: "着陆判定", en: "Landing" },
        html: {
          zh: "<p>高度轨走到着陆图标且飞机在机场格时，进入最终着陆轮。轮末逐条检查。</p><p>进近轨上不能有任何飞机标记。</p><p>起落架与襟翼全部亮绿灯。</p><p>轴线完全水平。</p><p>最终速度低于刹车值。</p><p>使用模块时还要满足结冰刹车与实习生的要求。任一项不满足即坠毁。</p>",
          en: "<p>When the altitude track shows the landing icon and the plane sits on the airport, the final round begins. At its end every check must pass.</p><p>No plane tokens left on the approach track.</p><p>All gear and flap lights are green.</p><p>The axis is level.</p><p>The final speed is below the brake value.</p><p>Ice brakes and the intern board must also be complete when those modules are in play.</p>",
        },
      },
    ],
  };

  const EXPLANATIONS = {
    lobby: { zh: "天合小队是双人合作游戏。选好机场后按 Start 开始。", en: "Sky Team is a two-player cooperative game. Pick an airport and press Start." },
    board: { zh: "驾驶舱面板。上方是进近轨与高度轨，中间是操控区，下方是你的骰子。", en: "The cockpit. Approach track and altitude on top, controls in the middle, your dice at the bottom." },
    status: { zh: "当前轮次、高度、位置、先手、咖啡与重掷标记。", en: "Round, altitude, position, first player, coffee and reroll tokens." },
    track: { zh: "进近轨。飞机从起始云朵格前进到机场格。前进时当前位置不能有飞机，否则相撞。", en: "Approach track. The plane moves from the cloud space to the airport. Moving while planes sit on your current space is a collision." },
    altitude: { zh: "高度轨。每轮下降一千英尺，箭头决定本轮先手，圆形图标是重掷标记。", en: "Altitude track. You descend one thousand feet per round, the arrow names the first player and the round icon is a reroll token." },
    tray: { zh: "你的骰子。点选一颗骰子，再点面板上亮起的空格完成放置。", en: "Your dice. Tap a die, then tap a highlighted space on the panel." },
    axis: { zh: "轴线区。双方各放一颗，第二颗放下时按点数差转动。", en: "Axis. Both players place one die and the difference turns the disc." },
    engine: { zh: "引擎区。双方各放一颗，总和决定本轮前进几格。", en: "Engines. Both players place one die and the sum decides how far the plane moves." },
    gear: { zh: "起落架。机长专用，格子上印的点数必须匹配，顺序任意。", en: "Landing gear. Pilot only, the die must match the printed numbers and the order is free." },
    flaps: { zh: "襟翼。副机长专用，必须从左到右按顺序放。", en: "Flaps. Co-pilot only, and they must be filled in order." },
    brakes: { zh: "刹车。机长专用，依次放 2、4、6。终局速度必须低于刹车值。", en: "Brakes. Pilot only, place 2 then 4 then 6. The final speed must stay below the brake value." },
    radio: { zh: "无线电。移除从当前位置数第 N 格的一架飞机，N 是骰子点数。", en: "Radio. Remove one plane from the space that many steps ahead of the current position." },
    concentration: { zh: "集中区。放一颗骰子换一个咖啡标记，这里不能用咖啡。", en: "Concentration. Place a die for a coffee token. Coffee cannot be used here." },
    coffee: { zh: "咖啡标记。双方共享，最多三个，可以把正在放的骰子加减一。", en: "Coffee tokens. Shared, at most three, each shifts the die you are placing by one." },
    reroll: { zh: "重掷标记。任何一方消耗一个，双方都可以重掷任意数量未放置的骰子。", en: "Reroll tokens. Either player spends one and both may reroll any number of unplaced dice." },
    kerosene: { zh: "煤油轨。放一颗骰子减少该点数，整轮没人放就减少 6。", en: "Kerosene track. A die lowers it by its value, an empty space costs six." },
    intern: { zh: "实习生版图。取走离自己最近的那个标记，当作一颗额外骰子。", en: "Intern board. Take the token nearest your side and use it as an extra die." },
    wind: { zh: "风圈。风值等于轴线偏离中心的格数，顶风剧本取反。", en: "Wind ring. The value equals how far the axis is off centre, inverted on head-on scenarios." },
    ice: { zh: "结冰刹车。两个格子都放满才算完成一个数字。", en: "Ice brakes. A number only counts when both of its spaces are filled." },
    dice: { zh: "你的骰子只有你自己能看到。", en: "Only you can see your own dice." },
    log: { zh: "本局发生过的操作记录。", en: "Everything that happened this game." },
    next_round: { zh: "双方都确认后才开始下一轮。", en: "The next round starts once both players confirm." },
    play_again: { zh: "双方都确认后用同样的设置重新开始。", en: "Both players confirm to restart with the same setup." },
    abilities: { zh: "能力卡。剧本卡上的星标数字决定可以选几张。", en: "Special abilities. The star on the scenario card says how many you may take." },
    result: { zh: "终局判定。逐条列出着陆条件。", en: "The landing verdict, check by check." },
  };

  function init() {
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
    if (typeof socket === "undefined") return;
    const panel = document.getElementById(PREFIX + "Panel");
    if (!panel || panel.dataset.initialized) return;
    panel.dataset.initialized = "true";
    const byId = (suffix) => document.getElementById(PREFIX + suffix);
    let view = null;
    let activeRoom = null;
    let selected = null;
    let rerollMode = false;
    let rerollPicks = new Set();
    let busy = false;
    let catalog = null;
    let requestTimer = null;
    let tipTimer = null;
    let configSignature = null;

    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: ATTR,
      explanations: EXPLANATIONS,
      root: () => panel,
      button: byId("ExplainBtn"),
      bypass: ["#" + PREFIX + "HelpBtn", "#" + PREFIX + "ExplainBtn", "#" + PREFIX + "HintBtn", ".obg-hint-dialog"],
    });
    const hint = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: GAME_ID,
      button: byId("HintBtn"),
      className: "st-hint-dialog",
      onOpen: () => { explain.exit(); help.close(); hideTip(); },
      render: (language) => hintMarkup(language),
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    function hintMarkup(language) {
      if (typeof window.getSkyTeamHints !== "function") return "";
      const model = window.getSkyTeamHints(view, language);
      const items = model.items.map((item) =>
        '<li class="st-hint-item"><span class="st-hint-priority">' + escape(item.priority) + "</span>"
        + '<div class="st-hint-content"><h3>' + escape(item.title) + "</h3>"
        + item.reasons.map((reason) => "<p>" + escape(reason) + "</p>").join("")
        + "</div></li>").join("");
      return '<p class="st-hint-summary">' + escape(model.summary) + "</p>"
        + '<ol class="st-hint-list">' + items + "</ol>"
        + model.notes.map((note) => '<p class="st-hint-note">' + escape(note) + "</p>").join("");
    }

    function me() { return view ? view.you : null; }
    function role() { return view ? view.your_role : null; }
    function otherRole() { return role() === "pilot" ? "copilot" : "pilot"; }
    function can(action) { return !!view && !busy && (view.legal_actions || []).includes(action); }

    function send(action) {
      if (!can(action.type) || (typeof roomSessionReady !== "undefined" && !roomSessionReady)) return;
      busy = true;
      socket.emit("game:action", { action: Object.assign({}, action, { step: view.step }) });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { busy = false; render(); }, 8000);
    }

    // ---- helpers ---------------------------------------------------------- //
    function myDice() {
      if (!view || !role()) return [];
      return (view.dice[role()] || []).filter((die) => !die.placed && !die.locked);
    }
    function myExtras() { return view && role() ? (view.extra[role()] || []) : []; }
    function dieValue(id) {
      const found = myDice().find((die) => die.id === id) || myExtras().find((die) => die.id === id);
      return found ? Number(found.value) : null;
    }
    function selectedValue() {
      if (!selected) return null;
      const base = dieValue(selected.die);
      return base === null ? null : base + selected.coffee;
    }
    function spaceAllowed(space) {
      if (!selected || !view || !view.moves) return null;
      const moves = view.moves[selected.die];
      if (!moves) return null;
      const found = moves.find((move) => move.space === space);
      if (!found) return null;
      const value = selectedValue();
      return value !== null && found.values.includes(value) ? found : null;
    }
    function spaceLabel(space) {
      if (space === "axis_pilot" || space === "axis_copilot") return "Axis";
      if (space === "engine_pilot" || space === "engine_copilot") return "Eng";
      if (space.startsWith("gear")) return GEAR[Number(space[4])].join("/");
      if (space.startsWith("flap")) return FLAP[Number(space[4])].join("/");
      if (space.startsWith("brake")) return String(BRAKE[Number(space[5])]);
      if (space === "ice_top" || space === "ice_bottom") return String(ICE[Math.min(view.ice_level, ICE.length - 1)]);
      if (space.startsWith("radio")) return "Radio";
      if (space.startsWith("conc")) return "☕";
      if (space === "kerosene") return "Fuel";
      if (space === "intern") return "Intern";
      return space;
    }
    function spaceTone(space) {
      if (space === "axis_pilot" || space === "engine_pilot" || space.startsWith("gear")
        || space.startsWith("brake") || space === "radio_p0" || space === "ice_top") return "is-pilot";
      if (space === "axis_copilot" || space === "engine_copilot" || space.startsWith("flap")
        || space === "radio_c0" || space === "radio_c1") return "is-copilot";
      return "is-both";
    }
    function spaceValue(space) {
      const panel = view.panel;
      if (space === "axis_pilot" || space === "axis_copilot") return panel.axis[space.split("_")[1]];
      if (space === "engine_pilot" || space === "engine_copilot") return panel.engine[space.split("_")[1]];
      if (space.startsWith("gear")) return panel.gear[Number(space[4])] ? "✓" : null;
      if (space.startsWith("flap")) return panel.flaps[Number(space[4])] ? "✓" : null;
      if (space.startsWith("brake")) return panel.brake[Number(space[5])] ? "✓" : null;
      if (space === "ice_top") return panel.ice.top;
      if (space === "ice_bottom") return panel.ice.bottom;
      if (space === "radio_p0") return panel.radio.pilot[0];
      if (space === "radio_c0") return panel.radio.copilot[0];
      if (space === "radio_c1") return panel.radio.copilot[1];
      if (space.startsWith("conc")) return panel.concentration[Number(space[4])];
      if (space === "kerosene") return panel.kerosene;
      if (space === "intern") return panel.intern[role()];
      return null;
    }
    function dieChip(value, tone, extra) {
      const classes = ["st-die", tone || "", extra || ""].filter(Boolean).join(" ");
      return '<span class="' + classes + '">' + escape(value) + "</span>";
    }
    function spaceButton(space) {
      const value = spaceValue(space);
      const legal = spaceAllowed(space);
      const tone = spaceTone(space);
      const classes = ["st-space", tone];
      if (space === "ice_top" || space === "ice_bottom") classes.push("is-ice");
      if (legal) classes.push("is-legal");
      if (value !== null && value !== undefined) classes.push("is-done");
      const label = value !== null && value !== undefined ? dieChip(value, tone === "is-copilot" ? "is-copilot" : "", "is-small") : escape(spaceLabel(space));
      return '<button type="button" class="' + classes.join(" ") + '" data-st-space="' + escape(space) + '"'
        + (legal ? "" : " disabled") + ">" + label + "</button>";
    }
    function section(id, title, note, body, wide) {
      return '<div class="st-section' + (wide ? " is-wide" : "") + '" ' + ATTR + '="' + id + '" data-st-tip="' + escape(title) + '">'
        + '<div class="st-section-head"><span>' + escape(title) + '</span><span class="st-section-note">' + note + "</span></div>"
        + '<div class="st-row">' + body + "</div></div>";
    }

    // ---- rendering -------------------------------------------------------- //
    function renderStatus() {
      const bits = [];
      bits.push('<span class="st-chip">Round ' + view.round + " / 7</span>");
      const altitude = view.altitude_track[Math.min(view.altitude_index, view.altitude_track.length - 1)].altitude;
      bits.push('<span class="st-chip">' + (altitude ? altitude + " ft" : "Landing") + "</span>");
      bits.push('<span class="st-chip">✈ ' + view.position + " / " + view.airport_index + "</span>");
      bits.push('<span class="st-chip ' + (view.first_player === "pilot" ? "is-pilot" : "is-copilot") + '">First: '
        + escape(view.first_player === "pilot" ? "Pilot" : "Co-pilot") + "</span>");
      bits.push('<span class="st-chip" data-st-tip="Coffee tokens">☕ ' + view.coffee + "</span>");
      bits.push('<span class="st-chip" data-st-tip="Reroll tokens">🎲 ' + view.reroll_supply + "</span>");
      if (view.final_round) bits.push('<span class="st-chip is-warn">Final round</span>');
      if (view.wind !== 0) bits.push('<span class="st-chip" data-st-tip="Wind">🌬 ' + (view.wind > 0 ? "+" : "") + view.wind + "</span>");
      byId("Status").innerHTML = bits.join("");
    }

    function renderTrack() {
      const track = view.scenario.track;
      const cells = track.map((space, index) => {
        const classes = ["st-cell"];
        if (space.airport) classes.push("is-airport");
        if (index < view.position) classes.push("is-past");
        if (index === view.position) classes.push("is-here");
        const marks = [];
        marks.push('<span class="st-planes' + (space.planes || view.planes[index] ? "" : " is-empty") + '">✈'
          + view.planes[index] + "</span>");
        if (space.traffic) marks.push('<span class="st-traffic">⬢' + space.traffic + "</span>");
        let turn = "";
        if (space.turn) {
          turn = '<span class="st-turn">' + [-2, -1, 0, 1, 2].map((mark) => {
            const ok = space.turn.includes(mark);
            const here = mark === view.axis;
            return '<span class="' + (ok ? "is-ok" : "is-bad") + (here ? " is-axis" : "") + '"></span>';
          }).join("") + "</span>";
        }
        const tip = (space.airport ? "Airport. " : "Space " + index + ". ") + view.planes[index] + " plane(s)."
          + (space.traffic ? " Traffic die x" + space.traffic + "." : "")
          + (space.turn ? " Axis must be " + space.turn.join(", ") + " to leave." : "");
        return '<div class="' + classes.join(" ") + '" data-st-tip="' + escape(tip) + '">'
          + '<span class="st-cell-top">' + (space.airport ? "Airport" : index) + "</span>"
          + '<span class="st-cell-marks">' + marks.join("") + "</span>" + turn + "</div>";
      });
      byId("Track").innerHTML = cells.join("");
    }

    function renderAltitude() {
      const cells = view.altitude_track.map((space, index) => {
        const classes = ["st-alt-cell", space.first === "pilot" ? "is-pilot" : "is-copilot"];
        if (index === view.altitude_index) classes.push("is-here");
        if (index < view.altitude_index) classes.push("is-past");
        const reroll = view.reroll_on_track[index] ? " 🎲" : "";
        const tip = (space.altitude ? space.altitude + " ft. " : "Landing. ") + (space.first === "pilot" ? "Pilot" : "Co-pilot") + " plays first."
          + (space.reroll ? " Reroll token." : "");
        return '<div class="' + classes.join(" ") + '" data-st-tip="' + escape(tip) + '">'
          + (space.altitude ? space.altitude : "🛬") + reroll + "</div>";
      });
      byId("Altitude").innerHTML = cells.join("");
    }

    function renderPanel() {
      const parts = [];
      const axis = [-3, -2, -1, 0, 1, 2, 3].map((mark) => {
        const classes = ["st-axis-mark"];
        const here = mark === view.axis;
        return '<span class="' + (here ? "is-here " : "") + (Math.abs(mark) >= 3 ? "is-danger" : "") + '">'
          + (mark > 0 ? "+" + mark : mark) + "</span>";
      }).join("");
      parts.push(section("axis", "Axis", '<span class="st-axis">' + axis + "</span>",
        spaceButton("axis_pilot") + spaceButton("axis_copilot")));
      const blue = view.speed_markers[0];
      const orange = view.speed_markers[1];
      const speed = view.speed === null || view.speed === undefined ? "–" : view.speed;
      parts.push(section("engine", "Engines", "speed " + escape(speed) + " · " + blue + " / " + orange,
        spaceButton("engine_pilot") + spaceButton("engine_copilot")));
      parts.push(section("gear", "Landing gear", view.panel.gear.filter(Boolean).length + " / 3",
        [0, 1, 2].map((index) => spaceButton("gear" + index)).join("")));
      parts.push(section("flaps", "Flaps", view.panel.flaps.filter(Boolean).length + " / 4",
        [0, 1, 2, 3].map((index) => spaceButton("flap" + index)).join("")));
      const ice = view.scenario.modules.includes("ice_brakes");
      if (ice) {
        const level = Math.min(view.ice_level, ICE.length - 1);
        parts.push(section("ice", "Ice brakes", "level " + view.ice_level + " / 4 · brake " + view.brake_value,
          spaceButton("ice_top") + spaceButton("ice_bottom"), true));
      } else {
        parts.push(section("brakes", "Brakes", "value " + view.brake_value,
          [0, 1, 2].map((index) => spaceButton("brake" + index)).join("")));
      }
      parts.push(section("radio", "Radio", "clear a plane",
        spaceButton("radio_p0") + spaceButton("radio_c0") + spaceButton("radio_c1")));
      const coffee = [0, 1, 2].map((index) => '<span class="' + (index < view.coffee ? "is-on" : "") + '">☕</span>').join("");
      parts.push(section("concentration", "Concentration", '<span class="st-coffee">' + coffee + "</span>",
        [0, 1, 2].map((index) => spaceButton("conc" + index)).join(""), true));
      byId("PanelGrid").innerHTML = parts.join("");
    }

    function renderModules() {
      const modules = view.scenario.modules;
      const parts = [];
      if (modules.includes("kerosene")) {
        const left = Math.max(0, Number(view.kerosene));
        const percent = Math.max(0, Math.min(100, (left / 20) * 100));
        const blocked = modules.includes("kerosene_leak");
        parts.push(section("kerosene", "Kerosene", escape(view.kerosene) + " / 20",
          '<div class="st-kerosene-bar"><i style="left:' + percent + '%"></i></div>'
          + (blocked ? '<span class="st-section-note">Leak: fuel drops by the engine gap plus one.</span>'
            : spaceButton("kerosene")), true));
      }
      if (modules.includes("intern")) {
        const board = (view.intern_board || []).map((value) => dieChip(value, "is-token", "is-small")).join("");
        const mine = (view.extra[role()] || []).filter((die) => die.kind === "intern").length;
        parts.push(section("intern", "Intern", "left " + (view.intern_board || []).length + " · held " + mine,
          '<div class="st-intern">' + (board || '<span class="st-section-note">Board cleared</span>') + "</div>"
          + spaceButton("intern"), true));
      }
      if (modules.includes("wind")) {
        parts.push(section("wind", "Wind", (view.wind > 0 ? "+" : "") + view.wind,
          '<span class="st-section-note">'
          + (view.scenario.wind_head_on ? "Head-on: the ring is inverted." : "Follows the axis offset.")
          + "</span>", true));
      }
      byId("Modules").innerHTML = parts.join("");
    }

    function renderTray() {
      const rows = [];
      const dice = myDice().map((die) => {
        const picked = rerollMode ? rerollPicks.has(die.id) : (selected && selected.die === die.id);
        return '<button type="button" class="st-die' + (picked ? " is-selected" : "") + '" data-st-die="'
          + escape(die.id) + '" ' + ATTR + '="dice">' + escape(die.value) + "</button>";
      }).join("");
      const extras = myExtras().map((die) => {
        const picked = selected && selected.die === die.id;
        const tone = die.kind === "sync" ? "is-black" : "is-token";
        return '<button type="button" class="st-die ' + tone + (picked ? " is-selected" : "") + '" data-st-die="'
          + escape(die.id) + '">' + escape(die.value) + "</button>";
      }).join("");
      rows.push('<div class="st-tray-row"><span class="st-tray-label">'
        + escape(role() === "pilot" ? "Pilot" : "Co-pilot") + "</span>" + dice + extras + "</div>");

      const controls = [];
      if (selected && !rerollMode) {
        const base = dieValue(selected.die);
        const isToken = myExtras().some((die) => die.id === selected.die);
        if (!isToken && view.coffee > 0) {
          const down = base + selected.coffee - 1;
          const up = base + selected.coffee + 1;
          controls.push('<button type="button" class="st-btn is-coffee" data-st-coffee="-1"'
            + (down >= 1 && Math.abs(selected.coffee - 1) <= view.coffee ? "" : " disabled") + ">☕ −1</button>");
          controls.push('<button type="button" class="st-btn is-coffee" data-st-coffee="1"'
            + (up <= 6 && Math.abs(selected.coffee + 1) <= view.coffee ? "" : " disabled") + ">☕ +1</button>");
        }
        controls.push('<span class="st-tray-label">placing '
          + escape(selectedValue()) + "</span>");
      }
      const window_ = view.reroll_window;
      if (window_ && !window_[role()] && can("reroll")) {
        controls.push('<button type="button" class="st-btn is-primary" data-st-act="reroll-confirm">'
          + (rerollMode ? "Reroll " + rerollPicks.size + " dice" : "Answer reroll") + "</button>");
        if (!rerollMode) controls.push('<button type="button" class="st-btn" data-st-act="reroll-skip">Skip</button>');
      } else if (!window_ && view.reroll_supply > 0 && can("reroll")) {
        controls.push('<button type="button" class="st-btn" data-st-act="reroll-start">'
          + (rerollMode ? "Reroll " + rerollPicks.size + " dice" : "Use reroll 🎲") + "</button>");
      }
      if (can("ability")) {
        (view.abilities || []).forEach((name) => {
          if (name === "working_together" && !view.pending) return;
          if (view.pending && name !== "working_together") return;
          controls.push('<button type="button" class="st-btn" data-st-ability="' + escape(name) + '">'
            + escape((view.ability_catalog[name] || {}).name || name) + "</button>");
        });
      }
      if (controls.length) rows.push('<div class="st-tray-row">' + controls.join("") + "</div>");

      const note = turnNote();
      if (note) rows.push('<div class="st-turn-note">' + escape(note) + "</div>");
      byId("Tray").innerHTML = rows.join("");
    }

    function turnNote() {
      if (!view) return "";
      if (view.pending) {
        return view.pending.from === role()
          ? "Waiting for your partner to place a die on Working Together."
          : "Working Together: choose one of your dice to swap.";
      }
      if (view.reroll_window) {
        return view.reroll_window[role()]
          ? "Waiting for your partner to answer the reroll."
          : "Your partner used a reroll token. Pick dice to reroll or skip.";
      }
      if (view.phase !== "place") return "";
      if (view.current === role()) return "Your turn: place one die.";
      return "Waiting for " + (view.current === "pilot" ? "the Pilot" : "the Co-pilot") + ".";
    }

    function renderLog() {
      const lines = (view.log || []).slice(-40).reverse().map((entry) => {
        const who = entry.role ? (entry.role === "pilot" ? "Pilot" : "Co-pilot") : "";
        let text = entry.kind;
        if (entry.kind === "place") text = who + " put " + entry.value + " on " + entry.space;
        else if (entry.kind === "axis") text = "Axis → " + entry.axis + " (pilot " + entry.pilot + ", co-pilot " + entry.copilot + ")";
        else if (entry.kind === "engine") text = "Engines " + entry.total + " (pilot " + entry.pilot + ", co-pilot " + entry.copilot + ")";
        else if (entry.kind === "advance") text = "Advanced " + entry.steps + " → space " + entry.position;
        else if (entry.kind === "radio") text = "Radio cleared space " + entry.space;
        else if (entry.kind === "kerosene") text = "Kerosene −" + entry.amount + " → " + entry.left;
        else if (entry.kind === "traffic") text = "Traffic rolls " + (entry.rolls || []).join(", ");
        else if (entry.kind === "intern") text = who + " took intern " + entry.token;
        else if (entry.kind === "ice") text = "Ice brake level " + entry.level;
        else if (entry.kind === "coffee") text = "Coffee → " + entry.coffee;
        else if (entry.kind === "reroll") text = who + " rerolled " + entry.count + " dice";
        else if (entry.kind === "reroll_gain") text = "Reroll token gained (" + entry.source + ")";
        else if (entry.kind === "round_end") text = "Round " + entry.round + " ends";
        else if (entry.kind === "landing") text = entry.win ? "Safe landing" : "Landing failed";
        else if (entry.kind === "lose") text = "Lost: " + entry.reason;
        return "<div>" + escape(text) + "</div>";
      });
      byId("Log").innerHTML = lines.join("");
    }

    function renderOverlay() {
      const overlay = byId("Overlay");
      if (view.phase === "round_end") {
        const report = view.round_report || {};
        const notes = (report.notes || []).map((note) => {
          if (note === "final_round") return "The altitude track reached the landing icon. Next round is the final round.";
          if (note === "auto_advance") return "The approach track advanced one space on its own.";
          if (note === "kerosene_idle") return "Nobody filled the fuel space, so six kerosene were lost.";
          if (note === "ice_discarded") return "An unmatched ice brake die was discarded.";
          return note;
        });
        overlay.innerHTML = '<div class="st-card" ' + ATTR + '="next_round"><h3>Round ' + view.round + " complete</h3>"
          + "<p>Altitude index " + view.altitude_index + " · position " + view.position + " of " + view.airport_index + ".</p>"
          + notes.map((note) => "<p>" + escape(note) + "</p>").join("")
          + '<button type="button" class="st-btn is-primary" data-st-act="next-round"'
          + (can("next_round") ? "" : " disabled") + ">Next Round</button>"
          + (view.ready.length ? '<p class="hint">Waiting for the other player.</p>' : "") + "</div>";
        overlay.classList.remove("hidden");
        return;
      }
      if (view.phase === "game_over" && view.result) {
        const result = view.result;
        const rows = [];
        if (result.checks) {
          Object.keys(result.checks).forEach((key) => {
            rows.push('<li class="' + (result.checks[key] ? "" : "is-bad") + '">' + (result.checks[key] ? "✅ " : "❌ ") + escape(checkLabel(key)) + "</li>");
          });
        }
        const english = typeof obgHelpLang === "function" && obgHelpLang() === "en";
        overlay.innerHTML = '<div class="st-card" ' + ATTR + '="result"><h3>'
          + (result.win ? (english ? "Safe landing" : "安全着陆") : (english ? "The plane crashed" : "飞机坠毁")) + "</h3>"
          + (result.reason ? "<p>" + escape(reasonLabel(result.reason)) + "</p>" : "")
          + (rows.length ? '<ul class="st-checks">' + rows.join("") + "</ul>" : "")
          + '<button type="button" class="st-btn is-primary" data-st-act="play-again"'
          + (can("play_again") ? "" : " disabled") + ">Play Again</button>"
          + (view.rematch_ready.length ? '<p class="hint">Waiting for the other player.</p>' : "") + "</div>";
        overlay.classList.remove("hidden");
        return;
      }
      overlay.classList.add("hidden");
      overlay.innerHTML = "";
    }

    function checkLabel(key) {
      const labels = {
        no_planes: ["No planes left on the approach track", "进近轨上没有飞机"],
        gear_and_flaps: ["All gear and flaps are green", "起落架与襟翼全部亮绿灯"],
        axis_level: ["The axis is level", "轴线水平"],
        speed_below_brakes: ["Speed is below the brakes", "速度低于刹车值"],
        ice_brakes_complete: ["The ice brake marker passed 5", "结冰刹车标记越过 5"],
        intern_board_clear: ["The intern board is empty", "实习生版图已清空"],
        kerosene_left: ["Kerosene is left", "煤油未耗尽"],
      };
      const pair = labels[key] || [key, key];
      return (typeof obgHelpLang === "function" && obgHelpLang() === "en") ? pair[0] : pair[1];
    }
    function reasonLabel(reason) {
      const labels = {
        spin: ["The axis reached a red cross.", "轴线到达红叉，飞机失控。"],
        collision: ["The plane moved into a space that still had planes on it.", "当前位置还有飞机就前进，撞上了。"],
        overshoot: ["The plane flew past the airport.", "飞机冲过了机场。"],
        not_at_airport: ["The altitude ran out before the plane reached the airport.", "高度用尽时飞机还没到机场。"],
        missing_axis: ["A mandatory axis die was missing.", "轴线区缺少必须的骰子。"],
        missing_engine: ["A mandatory engine die was missing.", "引擎区缺少必须的骰子。"],
        kerosene: ["The kerosene ran out.", "煤油耗尽。"],
        turn: ["The axis was not on an allowed turn mark.", "轴线不在转弯图标允许的位置。"],
        landing: ["One of the landing checks failed.", "着陆检查未全部通过。"],
      };
      const pair = labels[reason] || [reason, reason];
      return (typeof obgHelpLang === "function" && obgHelpLang() === "en") ? pair[0] : pair[1];
    }

    function render() {
      if (!view) return;
      byId("Lobby").classList.toggle("hidden", true);
      byId("Table").classList.remove("hidden");
      renderStatus();
      renderTrack();
      renderAltitude();
      renderPanel();
      renderModules();
      renderTray();
      renderLog();
      renderOverlay();
      explain.refresh();
      hint.refresh();
    }

    // ---- interaction ------------------------------------------------------ //
    function selectDie(id) {
      if (rerollMode) {
        if (rerollPicks.has(id)) rerollPicks.delete(id); else rerollPicks.add(id);
        render();
        return;
      }
      if (selected && selected.die === id) { selected = null; render(); return; }
      selected = { die: id, coffee: 0 };
      render();
    }

    panel.addEventListener("click", (event) => {
      const target = event.target.closest("[data-st-space],[data-st-die],[data-st-coffee],[data-st-act],[data-st-ability]");
      if (!target) {
        if (selected || rerollMode) { selected = null; rerollMode = false; rerollPicks = new Set(); render(); }
        return;
      }
      if (target.dataset.stSpace) {
        const space = target.dataset.stSpace;
        if (!selected || !spaceAllowed(space)) return;
        const action = { type: "place", die: selected.die, space: space, coffee: selected.coffee };
        selected = null;
        send(action);
        return;
      }
      if (target.dataset.stDie) { selectDie(target.dataset.stDie); return; }
      if (target.dataset.stCoffee) {
        if (!selected) return;
        selected.coffee += Number(target.dataset.stCoffee);
        render();
        return;
      }
      if (target.dataset.stAbility) {
        const name = target.dataset.stAbility;
        const action = { type: "ability", name: name };
        if (name === "working_together" || name === "adaptation" || name === "anticipation") {
          if (!selected || selected.die[0] !== "r") return;
          action.die = Number(selected.die.slice(1));
        }
        selected = null;
        send(action);
        return;
      }
      const act = target.dataset.stAct;
      if (act === "next-round") { send({ type: "next_round" }); return; }
      if (act === "play-again") { send({ type: "play_again" }); return; }
      if (act === "reroll-start") { rerollMode = true; rerollPicks = new Set(); selected = null; render(); return; }
      if (act === "reroll-skip") { send({ type: "reroll", dice: [] }); return; }
      if (act === "reroll-confirm") {
        if (!rerollMode) { rerollMode = true; rerollPicks = new Set(); render(); return; }
        const dice = Array.from(rerollPicks).map((id) => Number(id.slice(1))).filter((value) => Number.isInteger(value));
        rerollMode = false;
        rerollPicks = new Set();
        send({ type: "reroll", dice: dice });
      }
    });

    function showTip(text, anchor) {
      const tip = byId("Tip");
      tip.textContent = text;
      tip.classList.remove("hidden");
      const box = anchor.getBoundingClientRect();
      const width = tip.offsetWidth || 160;
      tip.style.left = Math.max(8, Math.min(window.innerWidth - width - 8, box.left)) + "px";
      tip.style.top = Math.max(8, box.top - (tip.offsetHeight || 30) - 6) + "px";
      clearTimeout(tipTimer);
      tipTimer = setTimeout(hideTip, 3000);
    }
    function hideTip() { byId("Tip").classList.add("hidden"); }
    panel.addEventListener("mouseover", (event) => {
      const anchor = event.target.closest("[data-st-tip]");
      if (anchor && window.matchMedia("(hover: hover)").matches) showTip(anchor.dataset.stTip, anchor);
    });
    panel.addEventListener("mouseout", (event) => {
      if (event.target.closest("[data-st-tip]")) hideTip();
    });
    panel.addEventListener("click", (event) => {
      const anchor = event.target.closest("[data-st-tip]");
      if (anchor && !window.matchMedia("(hover: hover)").matches && !event.target.closest("button")) {
        showTip(anchor.dataset.stTip, anchor);
      }
    });
    window.addEventListener("scroll", hideTip, true);

    // ---- room configuration ----------------------------------------------- //
    function configBox() { return document.getElementById(PREFIX + "ConfigBox"); }
    function scenarioSelect() { return document.getElementById(PREFIX + "Scenario"); }

    async function loadCatalog() {
      if (catalog) return catalog;
      try {
        const response = await fetch("/api/sky_team/scenarios");
        catalog = await response.json();
      } catch (error) {
        catalog = { scenarios: [], abilities: [], modules: {} };
      }
      return catalog;
    }

    function selectedScenario() {
      const select = scenarioSelect();
      const id = select ? select.value : null;
      return (catalog.scenarios || []).find((item) => item.id === id) || null;
    }

    function renderAbilityChoices() {
      const box = document.getElementById(PREFIX + "AbilityBox");
      if (!box || !catalog) return;
      const scenario = selectedScenario();
      const allowed = scenario ? scenario.ability_cards : 0;
      if (!allowed) {
        box.innerHTML = '<p class="hint">This scenario uses no special ability cards.</p>';
        return;
      }
      const chosen = Array.from(box.querySelectorAll("input:checked")).map((input) => input.value);
      box.innerHTML = '<div class="st-config-label">Special abilities (pick ' + allowed + ")</div>"
        + (catalog.abilities || []).map((ability) => {
          const checked = chosen.includes(ability.id) ? " checked" : "";
          const disabled = !checked && chosen.length >= allowed ? " disabled" : "";
          return '<label class="st-config-ability"><input type="checkbox" value="' + escape(ability.id) + '"'
            + checked + disabled + " /><span>" + escape(ability.name) + "</span></label>";
        }).join("");
    }

    function renderScenarioInfo() {
      const info = document.getElementById(PREFIX + "ScenarioInfo");
      const scenario = selectedScenario();
      if (!info || !scenario) return;
      const modules = (scenario.modules || []).map((id) => (catalog.modules[id] || {}).name || id).join(", ") || "None";
      info.textContent = scenario.difficulty.toUpperCase() + " · " + scenario.spaces + " spaces · " + scenario.planes
        + " planes · modules: " + modules + (scenario.special ? " · " + scenario.special : "");
    }

    async function buildConfigUI() {
      const box = configBox();
      if (!box || box.dataset.ready === "true") return;
      await loadCatalog();
      const select = scenarioSelect();
      if (!select) return;
      select.innerHTML = (catalog.scenarios || []).map((scenario) => '<option value="' + escape(scenario.id) + '">'
        + escape(scenario.airport + " · " + scenario.name + " (" + scenario.difficulty + ")") + "</option>").join("");
      select.addEventListener("change", () => { renderScenarioInfo(); renderAbilityChoices(); });
      box.addEventListener("change", (event) => {
        if (event.target.matches("#" + PREFIX + "AbilityBox input")) renderAbilityChoices();
      });
      box.dataset.ready = "true";
      renderScenarioInfo();
      renderAbilityChoices();
    }

    window.getSkyTeamConfig = () => {
      const select = scenarioSelect();
      const seat = document.getElementById(PREFIX + "PilotSeat");
      const box = document.getElementById(PREFIX + "AbilityBox");
      const abilities = box ? Array.from(box.querySelectorAll("input:checked")).map((input) => input.value) : [];
      return {
        scenario: select ? select.value : "yul_basic",
        pilot_seat: seat ? Number(seat.value) : 0,
        abilities: abilities,
      };
    };
    window.updateSkyTeamConfigUI = () => {
      const box = configBox();
      if (!box) return;
      const visible = typeof currentGameType !== "undefined" && currentGameType === GAME_ID
        && typeof currentRoomState !== "undefined" && !!currentRoomState && currentRoomState.status === "lobby";
      box.classList.toggle("hidden", !visible);
      box.setAttribute("aria-hidden", String(!visible));
      if (visible) buildConfigUI();
    };
    window.showSkyTeamHeaderActions = (visible) => {
      byId("HeaderActions").style.display = visible ? "flex" : "none";
      if (!visible) { hint.close(); help.close(); explain.exit(); hideTip(); }
    };

    // ---- socket wiring ---------------------------------------------------- //
    function renderState(data) {
      if (!data || data.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id
        && currentRoomState.room_id !== data.room_id) return;
      if (!view || data.room_id !== activeRoom || view.step !== data.view.step) {
        selected = null;
        rerollMode = false;
        rerollPicks = new Set();
      }
      activeRoom = data.room_id;
      view = data.view;
      busy = false;
      clearTimeout(requestTimer);
      render();
    }

    function syncRoom(room) {
      const roomId = room && room.game_type === GAME_ID ? room.room_id : null;
      if (roomId !== activeRoom) {
        activeRoom = roomId;
        view = null;
        selected = null;
        rerollMode = false;
        rerollPicks = new Set();
      }
      const inLobby = !room || room.status === "lobby";
      byId("Lobby").classList.toggle("hidden", !inLobby);
      byId("Table").classList.toggle("hidden", inLobby);
      if (inLobby) { help.close(); explain.exit(); hideTip(); }
      window.updateSkyTeamConfigUI();
      const signature = room ? JSON.stringify(room.game_config || {}) : "";
      if (signature !== configSignature) {
        configSignature = signature;
        const config = room ? room.game_config || {} : {};
        const select = scenarioSelect();
        if (select && config.scenario && catalog) {
          select.value = config.scenario;
          renderScenarioInfo();
          renderAbilityChoices();
        }
      }
    }

    byId("HintBtn").addEventListener("click", () => hint.open());
    byId("HelpBtn").addEventListener("click", () => { hint.close(); help.open(); });
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    window.renderSkyTeamGameState = renderState;
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => { if (busy) { busy = false; clearTimeout(requestTimer); render(); } });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined"
      && currentRoomState && currentRoomState.status !== "lobby"
      && lastGameStatePayload && lastGameStatePayload.room_id === currentRoomState.room_id) renderState(lastGameStatePayload);
    window.updateSkyTeamConfigUI();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
