/* Battleship (海战棋) board UI.
 *
 * The server owns every rule. This file renders the viewer's own waters, the
 * enemy waters with only the shots the viewer is allowed to know about, the
 * fleet tray, placement tools, and the end-of-game panel.
 */
(function () {
  "use strict";

  const GAME_ID = "battleship";
  const PREFIX = "battleship";
  const SIZE = 10;
  const COLUMNS = "ABCDEFGHIJ";
  const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const ICON_HIT = "💥";
  const ICON_MISS = "💧";
  const ICON_SUNK = "🔥";
  const ICON_AIM = "🎯";
  const NUDGES = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

  const EXPLANATIONS = {
    hint: {
      zh: "提示（💡）：告诉你现在能做什么、局势如何，以及最该先打哪里和理由。",
      en: "Hint (💡): what you can do now, where you stand, and the best square to fire at with the reason.",
    },
    status: {
      zh: "状态栏：告诉你现在该做什么。布置阶段显示还剩几艘船没放，开火阶段显示轮到谁，以及上一炮的结果。",
      en: "The status bar tells you what to do now. During deployment it counts the ships left to place. During battle it shows whose turn it is and the last shot.",
    },
    tabs: {
      zh: "标签：在敌方海域和自己的舰队之间切换，每次只显示一块棋盘。被对手命中（💥）后，「我的舰队」会变红并带上 💥，点它去看落点。",
      en: "Tabs that switch between enemy waters and your own fleet. Only one board is shown at a time. After the opponent hits you (💥), My fleet turns red with a 💥 so you can check the damage.",
    },
    enemy_board: {
      zh: "敌方海域：开火阶段的主棋盘。只有你打过的格子才显示结果，击沉（🔥）之前看不到对方船的位置。",
      en: "Enemy waters, the main board during battle. Only squares you have fired at show a result. Enemy ship positions stay hidden until they sink (🔥).",
    },
    enemy_fleet: {
      zh: "敌方舰队：列出对方的五艘船。击沉的船会被划掉，还没击沉的看不出中了多少炮。",
      en: "The enemy fleet of five ships. Sunk ships are crossed out. For ships still afloat you cannot tell how many hits they took.",
    },
    enemy_unknown: {
      zh: "敌方海域里还没打过的一格。轮到你时可以点它瞄准。",
      en: "An enemy square you have not fired at yet. On your turn, tap it to aim.",
    },
    enemy_hit: {
      zh: "命中（💥）：这一格有船，但这艘船还没沉。",
      en: "Hit (💥): a ship occupies this square, but that ship is not sunk yet.",
    },
    enemy_miss: {
      zh: "未中（💧）：这一格是水，不用再打。",
      en: "Miss (💧): open water. No need to fire here again.",
    },
    enemy_sunk: {
      zh: "击沉（🔥）：这艘船的每一格都被打中，整艘船的位置已经公开。",
      en: "Sunk (🔥): every square of this ship was hit, so the whole ship is revealed.",
    },
    enemy_revealed: {
      zh: "终局公开（🚢）：对局结束后亮出的敌舰位置，这一格还没被打过。",
      en: "Revealed at game over (🚢): an enemy ship square shown once the game ends. It was never fired at.",
    },
    aim: {
      zh: "瞄准（🎯）：已选中的目标格。再点一次，或点右上角的开火按钮，就会开火。点别的格子可以改目标。",
      en: "Aim (🎯): the target you picked. Tap it again, or use the Fire button, to fire. Tap another square to change target.",
    },
    own_board: {
      zh: "自己的海域：布置阶段在这里摆船，开火阶段在这里看对手打到了哪里。",
      en: "Your own waters. Place your fleet here during deployment, and watch enemy shots land here during battle.",
    },
    own_fleet: {
      zh: "我方舰队：每艘船已中的炮数和是否被击沉。",
      en: "Your fleet, with the hits each ship took and whether it is sunk.",
    },
    own_water: {
      zh: "自己海域里的一格水。",
      en: "Open water in your own grid.",
    },
    own_ship: {
      zh: "自己的一艘船占着这一格。布置阶段点它可以选中这艘船来调整位置。",
      en: "One square of your own ship. During deployment, tap it to select that ship for adjusting.",
    },
    own_hit: {
      zh: "对手打中了你的这一格（💥）。",
      en: "The enemy hit this square of your fleet (💥).",
    },
    own_miss: {
      zh: "对手打在了水上（💧）。",
      en: "The enemy fired into open water here (💧).",
    },
    own_sunk: {
      zh: "你的这艘船被击沉了（🔥）。",
      en: "This ship of yours is sunk (🔥).",
    },
    fleet_tray: {
      zh: "舰队托盘：五艘船。点一艘选中它，再去棋盘上放。灰色的表示已经放好。",
      en: "The fleet tray with your five ships. Tap one to select it, then tap the board to place it. Greyed chips are already placed.",
    },
    ship_chip: {
      zh: "一艘船。名字后面的方块数就是这艘船占的格数。",
      en: "One ship. The blocks after the name show how many squares it occupies.",
    },
    orientation: {
      zh: "方向：切换下一艘要放的船是横放还是竖放。已经放好的船用船旁的旋转按钮。",
      en: "Orientation: switch whether the next ship is placed across or down. Ships already placed use the rotate button beside them.",
    },
    random: {
      zh: "随机（🎲）：让系统随机摆好全部五艘船。",
      en: "Random (🎲): let the system place all five ships for you.",
    },
    ready: {
      zh: "准备（✅）：五艘都放好后锁定布置。双方都准备后开火阶段开始。",
      en: "Ready (✅): lock your fleet once all five ships are placed. Battle starts when both players are ready.",
    },
    place_controls: {
      zh: "布置操作条：出现在选中的船旁边，用来旋转和移动这艘船。",
      en: "Placement tools shown next to the selected ship. They rotate and move that ship.",
    },
    rotate: {
      zh: "旋转（⟳）：把这艘船横竖翻转，旋转重心在船的中间。",
      en: "Rotate (⟳): turn the ship across or down. It turns around its middle.",
    },
    nudge: {
      zh: "移动（◀▲▼▶）：把这艘船朝对应方向挪一格。",
      en: "Move (◀▲▼▶): shift the ship one square in that direction.",
    },
    fire_button: {
      zh: "开火：向已瞄准的格子开炮。不管中没中，这一回合都结束并轮到对手。",
      en: "Fire: shoot at the square you aimed at. Hit or miss, your turn ends and the opponent goes next.",
    },
    log: {
      zh: "战报：按时间倒序列出每一炮的落点和结果。",
      en: "Battle log, newest first, with every shot and its result.",
    },
    end_panel: {
      zh: "终局结算：胜负，以及双方的开火数、命中数、命中率和击沉数。",
      en: "The result summary: who won, plus shots, hits, accuracy and ships sunk for both players.",
    },
    confirm_end: {
      zh: "确认终局：每位玩家都要确认一次，全员确认后才会出现再来一局。",
      en: "Confirm the result. Every player confirms once, then Play Again appears.",
    },
    play_again: {
      zh: "再来一局：用同样的房间和设置重新开始。",
      en: "Play Again: start a new game in the same room with the same settings.",
    },
  };

  function escape(value) {
    const source = value === null || value === undefined ? "" : String(value);
    let out = "";
    for (let index = 0; index < source.length; index += 1) out += ESCAPES[source.charAt(index)] || source.charAt(index);
    return out;
  }

  function lang() {
    return typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh";
  }

  function text(zh, en) {
    return lang() === "en" ? en : zh;
  }

  function figureHtml(src, alt, caption) {
    return '<figure class="bs-help-figure"><img src="' + src + '" alt="' + escape(alt) + '"><figcaption>' + escape(caption) + "</figcaption></figure>";
  }

  function fleetTableHtml(zh) {
    const rows = [
      ["🛳️", "航空母舰", "Carrier", 5],
      ["🚢", "战列舰", "Battleship", 4],
      ["⛴️", "巡洋舰", "Cruiser", 3],
      ["⚓", "潜艇", "Submarine", 3],
      ["🚤", "驱逐舰", "Destroyer", 2],
    ];
    return '<table class="bs-help-table"><thead><tr><th>'
      + escape(zh ? "舰型" : "Ship") + "</th><th>" + escape(zh ? "占格" : "Squares") + "</th></tr></thead><tbody>"
      + rows.map((row) => "<tr><td>" + escape(zh ? row[1] + "（" + row[0] + "）" : row[2] + " (" + row[0] + ")") + "</td><td>" + row[3] + "</td></tr>").join("")
      + "</tbody></table>";
  }

  function setupHelpHtml(zh) {
    const steps = zh ? [
      "<strong>① 选船</strong>：点舰队托盘里的一艘船。已经放好的船会变灰。",
      "<strong>② 放下</strong>：点自己海域的一格，这艘船会以该格为中心放下。放不下时会提示越界或重叠。",
      "<strong>③ 调整</strong>：点棋盘上已放好的船可以选中它，船旁会出现旋转（⟳）和移动（◀▲▼▶）按钮。点船以外的空白处取消选择。",
      "<strong>④ 随机</strong>：不想一个个摆时点随机（🎲），系统直接摆好五艘。",
      "<strong>⑤ 准备</strong>：五艘都放好后点准备（✅）。双方都准备后开火阶段开始。",
    ] : [
      "<strong>① Pick a ship</strong> from the fleet tray. Ships already placed turn grey.",
      "<strong>② Place it</strong> by tapping a square in your own waters. The ship lands centred on that square. If it would hang off the board or overlap, a message tells you.",
      "<strong>③ Adjust</strong> a placed ship by tapping it. Rotate (⟳) and move (◀▲▼▶) buttons appear beside it. Tap empty space outside the board to deselect.",
      "<strong>④ Random</strong> (🎲) places all five ships for you.",
      "<strong>⑤ Ready</strong> (✅) locks your fleet. Battle starts once both players are ready.",
    ];
    const tail = zh
      ? "船只能横放或竖放，必须整个在 10×10 海域内，不能和其他船重叠。船与船可以挨着，也可以贴边。准备之后不能再改。布置是双方同时进行的，对手看不到你的摆法。"
      : "Ships run across or down, must fit inside the 10×10 grid and may not overlap. Ships may touch each other and the edge. Once you are ready the fleet is locked. Both players deploy at the same time and neither sees the other's layout.";
    return "<p>" + (zh ? "开局先布置舰队。" : "Every game starts with deployment.") + "</p>"
      + '<ul class="bs-help-steps">' + steps.map((step) => "<li>" + step + "</li>").join("") + "</ul>"
      + figureHtml("/static/assets/battleship/help_setup.png?v=2",
        zh ? "手机版布置界面，标出了托盘、棋盘、操作条和准备按钮" : "Deployment on a phone with the tray, board, tools and Ready button marked",
        zh ? "图中：① 舰队托盘　② 自己的海域　③ 布置操作条　④ 随机与准备" : "In the picture: ① Fleet tray  ② Your waters  ③ Placement tools  ④ Random and Ready")
      + "<p>" + tail + "</p>";
  }

  function fireHelpHtml(zh) {
    const steps = zh ? [
      "<strong>① 瞄准</strong>：点敌方海域里还没打过的格子，出现瞄准（🎯）标记。",
      "<strong>② 开火</strong>：再点同一格，或者点棋盘右上角的开火按钮。",
      "<strong>③ 看结果</strong>：未中（💧）是水，命中（💥）是打中了船，击沉（🔥）表示这艘船每一格都被打中，整艘船的位置会公开。",
    ] : [
      "<strong>① Aim</strong> by tapping an enemy square you have not fired at. It shows the aim mark (🎯).",
      "<strong>② Fire</strong> by tapping the same square again, or the Fire button at the top right of the board.",
      "<strong>③ Read the result</strong>: miss (💧) is water, hit (💥) is a ship square, and sunk (🔥) reveals the whole ship once every square of it is hit.",
    ];
    const tail = zh
      ? "不管打中还是没打中，这一回合都结束，轮到对手。对手开火后，落点会出现在你自己的海域里。手机版用棋盘上方的两个标签切换敌方海域和自己的舰队，桌面版两块海域并排显示。被对手命中后，「我的舰队」标签会变红并带上 💥，点它去看落点。手机版自己打中对手时手机会震动一下，击沉时多震一下。"
      : "Hit or miss, your turn ends and the opponent fires next. Enemy shots show up in your own waters. On a phone, the two tabs above the board switch between enemy waters and your fleet. On a desktop both boards sit side by side. After the opponent hits your fleet, the My fleet tab turns red with a 💥 so you can check the damage. On a phone, your device vibrates when your own shot hits and buzzes twice when it sinks a ship.";
    return "<p>" + (zh ? "开火阶段双方轮流行动，每回合只打一炮。" : "During battle the players alternate, one shot per turn.") + "</p>"
      + '<ul class="bs-help-steps">' + steps.map((step) => "<li>" + step + "</li>").join("") + "</ul>"
      + figureHtml("/static/assets/battleship/help_fire.png?v=2",
        zh ? "手机版开火界面，标出了敌方海域、开火按钮、舰队状态和标签" : "Battle on a phone with the enemy board, Fire button, fleet status and tabs marked",
        zh ? "图中：① 敌方海域　② 开火按钮　③ 敌方舰队状态　④ 切换标签" : "In the picture: ① Enemy waters  ② Fire button  ③ Enemy fleet status  ④ Tabs")
      + "<p>" + tail + "</p>";
  }

  function fleetHelpHtml(zh) {
    const icons = zh ? [
      "命中（💥）：这一格有船。",
      "未中（💧）：这一格是水。",
      "击沉（🔥）：一艘船的每一格都被打中。",
      "瞄准（🎯）：开火前选中的目标格。",
      "随机（🎲）：随机摆好五艘船。",
      "准备（✅）：锁定布置。",
      "旋转（⟳）和移动（◀▲▼▶）：调整已放好的船。",
    ] : [
      "Hit (💥): a ship occupies this square.",
      "Miss (💧): open water.",
      "Sunk (🔥): every square of a ship was hit.",
      "Aim (🎯): the target chosen before firing.",
      "Random (🎲): place all five ships at random.",
      "Ready (✅): lock your fleet.",
      "Rotate (⟳) and move (◀▲▼▶): adjust a placed ship.",
    ];
    return "<p>" + (zh ? "每方有五艘船，一共占 17 格。" : "Each player has five ships covering 17 squares.") + "</p>"
      + fleetTableHtml(zh)
      + "<p>" + (zh ? "界面上的图标含义如下。" : "The icons on the boards mean:") + "</p>"
      + "<ul>" + icons.map((line) => "<li>" + line + "</li>").join("") + "</ul>";
  }

  function endHelpHtml(zh) {
    const lines = zh ? [
      "一方五艘船全部被击沉时游戏结束，另一方获胜。",
      "终局结算列出胜负，以及双方的开火数、命中数、命中率和击沉数。两边的舰队这时全部公开，可以复盘。",
      "每位玩家都要点一次确认终局，全员确认后才会出现再来一局。",
      "单人玩时可以在房间里加一个电脑对手，难度有简单、普通、困难三档。",
    ] : [
      "The game ends when one side loses all five ships. The other player wins.",
      "The result summary lists the winner plus shots, hits, accuracy and ships sunk for both players. Both fleets are revealed so you can review the game.",
      "Every player confirms the result once, and Play Again appears only after everyone has confirmed.",
      "To play alone, add a bot to the room. It has three levels: easy, normal and hard.",
    ];
    return lines.map((line) => "<p>" + line + "</p>").join("")
      + figureHtml("/static/assets/battleship/help_end.png?v=2",
        zh ? "终局结算，标出了胜负、统计表和确认按钮" : "The result summary with the result, stats table and confirm button marked",
        zh ? "图中：① 胜负　② 统计表　③ 确认终局" : "In the picture: ① Result  ② Stats table  ③ Confirm result");
  }

  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "海战棋", en: "Battleship" },
    basic: {
      win: {
        zh: "先击沉对方全部五艘军舰的一方获胜。",
        en: "Sink all five enemy ships before your opponent sinks yours.",
      },
      turn: {
        zh: "布置阶段把自己的五艘船放进海域。开火阶段轮到你时，在对方海域选一格打一炮，然后轮到对方。",
        en: "During deployment you place your five ships. During battle you fire one shot at an enemy square on your turn, then the opponent fires.",
      },
      key: {
        zh: "未中（💧）和命中（💥）都会结束回合，所以每一炮都要挑最可能藏船的位置。",
        en: "A miss (💧) and a hit (💥) both end your turn, so every shot should go to the square most likely to hold a ship.",
      },
    },
    sections: [
      { id: "setup", label: { zh: "布置舰队", en: "Deploy" }, html: { zh: setupHelpHtml(true), en: setupHelpHtml(false) } },
      { id: "fire", label: { zh: "开火", en: "Firing" }, html: { zh: fireHelpHtml(true), en: fireHelpHtml(false) } },
      { id: "fleet", label: { zh: "舰队与图标", en: "Fleet and icons" }, html: { zh: fleetHelpHtml(true), en: fleetHelpHtml(false) } },
      { id: "end", label: { zh: "终局", en: "End of game" }, html: { zh: endHelpHtml(true), en: endHelpHtml(false) } },
    ],
  };

  let view = null;
  let activeRoom = null;
  let busy = false;
  let busyTimer = null;
  let lastVersion = null;
  let selectedShip = null;
  let orientation = "h";
  let advanceAfterPlace = false;
  let aim = null;
  let tab = "enemy";
  let flashText = "";
  let flashTimer = null;
  let pressPoint = null;
  let gameOverNotified = false;
  let drawerDismissToken = 0;
  let help = null;
  let hintWidget = null;
  let explain = null;
  let ownAlert = false;
  let seenShotKey = null;
  let lastPhase = null;

  function byId(suffix) {
    return document.getElementById(PREFIX + suffix);
  }

  function label(x, y) {
    return COLUMNS[x] + (y + 1);
  }

  function shipInfo(id) {
    return ((view && view.fleet) || []).find((ship) => ship.id === id) || { id: id, name: id, name_zh: id, size: 2, icon: "" };
  }

  function shipName(id) {
    const info = shipInfo(id);
    return text(info.name_zh || info.name, info.name);
  }

  function mePlayer() {
    return ((view && view.players) || []).find((player) => player.player_id === view.you) || null;
  }

  function oppPlayer() {
    return ((view && view.players) || []).find((player) => player.player_id !== view.you) || null;
  }

  function ownShip(id) {
    return (((view && view.own) || {}).ships || []).find((ship) => ship.id === id) || null;
  }

  function ownShips() {
    return (((view && view.own) || {}).ships) || [];
  }

  function sessionReady() {
    return !(typeof roomSessionReady !== "undefined" && !roomSessionReady);
  }

  function canSetup() {
    return !!view && !view.game_over && view.phase === "setup" && (view.legal_actions || []).includes("place") && !busy;
  }

  function canFire() {
    return !!view && !view.game_over && view.phase === "battle" && view.current_turn === view.you
      && (view.legal_actions || []).includes("fire") && !busy;
  }

  function pivot(size) {
    return Math.floor(size / 2);
  }

  function clamp(value, low, high) {
    return Math.max(low, Math.min(high, value));
  }

  function anchorFor(size, x, y, orient) {
    const offset = pivot(size);
    return { x: orient === "h" ? x - offset : x, y: orient === "v" ? y - offset : y };
  }

  function cellsFor(size, ax, ay, orient) {
    const cells = [];
    for (let index = 0; index < size; index += 1) {
      cells.push(orient === "h" ? { x: ax + index, y: ay } : { x: ax, y: ay + index });
    }
    return cells;
  }

  function canPlace(shipId, ax, ay, orient) {
    const size = shipInfo(shipId).size;
    const cells = cellsFor(size, ax, ay, orient);
    if (!cells.every((cell) => cell.x >= 0 && cell.x < SIZE && cell.y >= 0 && cell.y < SIZE)) return false;
    const taken = new Set();
    ownShips().forEach((ship) => {
      if (!ship.placed || ship.id === shipId) return;
      cellsFor(ship.size, ship.x, ship.y, ship.orientation).forEach((cell) => taken.add(cell.x + "," + cell.y));
    });
    return cells.every((cell) => !taken.has(cell.x + "," + cell.y));
  }

  function flash(zh, en) {
    flashText = text(zh, en);
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      flashText = "";
      if (view) renderStatus();
    }, 2800);
    renderStatus();
    const status = byId("Status");
    if (status) {
      status.classList.remove("bs-flash");
      void status.offsetWidth;
      status.classList.add("bs-flash");
    }
  }

  function send(action) {
    if (!view || busy || !sessionReady()) return false;
    busy = true;
    clearTimeout(busyTimer);
    busyTimer = setTimeout(() => {
      busy = false;
      render();
    }, 6000);
    if (typeof window.sendAction === "function") window.sendAction(action);
    return true;
  }

  function placeShip(shipId, ax, ay, orient) {
    if (!canPlace(shipId, ax, ay, orient)) {
      flash("这里放不下：船不能越界，也不能和其他船重叠。", "It does not fit there. Ships must stay on the board and cannot overlap.");
      return false;
    }
    return send({ type: "place", ship: shipId, x: ax, y: ay, orientation: orient });
  }

  function nextUnplaced() {
    const next = ownShips().find((ship) => !ship.placed);
    return next ? next.id : null;
  }

  function selectShip(id) {
    if (!canSetup()) return;
    selectedShip = selectedShip === id ? null : id;
    const ship = selectedShip ? ownShip(selectedShip) : null;
    if (ship && ship.placed) orientation = ship.orientation;
    render();
  }

  function clickOwn(x, y) {
    if (!canSetup()) return;
    const cell = view.own.cells[y][x];
    const selected = selectedShip ? ownShip(selectedShip) : null;
    if (selected) {
      if (selected.placed && cell.ship === selected.id) {
        selectedShip = null;
        render();
        return;
      }
      if (cell.ship && cell.ship !== selected.id) {
        selectShip(cell.ship);
        return;
      }
      const orient = selected.placed ? selected.orientation : orientation;
      const anchor = anchorFor(selected.size, x, y, orient);
      const wasUnplaced = !selected.placed;
      if (placeShip(selected.id, anchor.x, anchor.y, orient) && wasUnplaced) advanceAfterPlace = true;
      return;
    }
    if (cell.ship) {
      selectShip(cell.ship);
    }
  }

  function handleTool(tool) {
    const ship = selectedShip ? ownShip(selectedShip) : null;
    if (!ship || !ship.placed || !canSetup()) return;
    const offset = pivot(ship.size);
    let ax = ship.x;
    let ay = ship.y;
    let orient = ship.orientation;
    if (tool === "rotate") {
      if (orient === "h") {
        orient = "v";
        ax = ship.x + offset;
        ay = clamp(ship.y - offset, 0, SIZE - ship.size);
      } else {
        orient = "h";
        ax = clamp(ship.x - offset, 0, SIZE - ship.size);
        ay = ship.y + offset;
      }
    } else if (NUDGES[tool]) {
      ax += NUDGES[tool][0];
      ay += NUDGES[tool][1];
    } else {
      return;
    }
    placeShip(ship.id, ax, ay, orient);
  }

  function clickEnemy(x, y) {
    if (!canFire()) return;
    const cell = view.enemy.cells[y][x];
    if (cell.shot) return;
    if (aim && aim.x === x && aim.y === y) {
      fireNow();
      return;
    }
    aim = { x: x, y: y };
    render();
  }

  function fireNow() {
    if (!aim || !canFire()) return;
    const target = aim;
    aim = null;
    if (!send({ type: "fire", x: target.x, y: target.y })) render();
  }

  // Phones buzz when your own shot lands; desktop layouts never do.
  function phoneLayout() {
    return typeof window.matchMedia === "function" && window.matchMedia("(max-width: 899px)").matches;
  }

  function vibrateOnHit(shot) {
    if (!phoneLayout() || typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return false;
    try {
      return navigator.vibrate(shot.ship ? [70, 50, 140] : 70);
    } catch (error) {
      return false;
    }
  }

  function shotKey(shot) {
    return shot ? [shot.round, shot.shooter, shot.x, shot.y, shot.result, shot.ship || ""].join(":") : "";
  }

  // A fresh opponent hit on my fleet asks me to look at my own waters.
  function handleNewShot(shot) {
    if (!shot || !view) {
      ownAlert = false;
      return;
    }
    // The shot that wins the game is still my own hit, so it buzzes too.
    if (shot.shooter === view.you) {
      if (shot.result === "hit") vibrateOnHit(shot);
      return;
    }
    if (view.game_over) {
      ownAlert = false;
      return;
    }
    if (shot.target === view.you && shot.result === "hit" && tab !== "own") ownAlert = true;
  }

  function clearSelection() {
    if (!selectedShip && !aim) return;
    selectedShip = null;
    advanceAfterPlace = false;
    aim = null;
    render();
  }

  function handleEndAction(name) {
    if (!view || busy) return;
    if (name === "confirm_end") {
      if ((view.legal_actions || []).includes("confirm_end")) send({ type: "confirm_end" });
      return;
    }
    if (name === "play_again" && typeof socket !== "undefined" && activeRoom) {
      socket.emit("room:start", { room_id: activeRoom });
    }
  }

  function ownCellInfo(x, y) {
    const cell = view.own.cells[y][x];
    const classes = ["bs-cell"];
    if ((x + y) % 2 === 1) classes.push("bs-cell-alt");
    let explain = "own_water";
    let icon = "";
    if (cell.ship) {
      classes.push("bs-ship");
      explain = "own_ship";
      const ship = ownShip(cell.ship);
      if (ship && ship.placed) {
        const cells = cellsFor(ship.size, ship.x, ship.y, ship.orientation);
        const index = cells.findIndex((item) => item.x === x && item.y === y);
        const dir = ship.orientation === "h" ? "h" : "v";
        if (index === 0) classes.push("bs-ship-" + dir + "-first");
        if (index === cells.length - 1) classes.push("bs-ship-" + dir + "-last");
        if (selectedShip === cell.ship && canSetup()) classes.push("is-selected");
      }
    }
    if (cell.sunk) {
      classes.push("bs-sunk");
      icon = ICON_SUNK;
      explain = "own_sunk";
    } else if (cell.shot === "hit") {
      classes.push("bs-hit");
      icon = ICON_HIT;
      explain = "own_hit";
    } else if (cell.shot === "miss") {
      classes.push("bs-miss");
      icon = ICON_MISS;
      explain = "own_miss";
    }
    const last = view.last_shot;
    if (last && last.target === view.you && last.x === x && last.y === y) classes.push("bs-last");
    return { classes: classes, icon: icon, explain: explain, ship: cell.ship };
  }

  function enemyShipExtent(shipId) {
    const cells = [];
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        if (view.enemy.cells[y][x].ship === shipId) cells.push({ x: x, y: y });
      }
    }
    return cells;
  }

  // The server sends `ship` for sunk ships at all times and for the whole enemy
  // fleet once the game is over, so every revealed square draws as a ship square.
  function enemyCellInfo(x, y) {
    const cell = view.enemy.cells[y][x];
    const classes = ["bs-cell"];
    if ((x + y) % 2 === 1) classes.push("bs-cell-alt");
    let explain = "enemy_unknown";
    let icon = "";
    const revealed = !!cell.ship;
    if (revealed) {
      classes.push("bs-ship");
      const extent = enemyShipExtent(cell.ship);
      if (extent.length) {
        const xs = extent.map((item) => item.x);
        const ys = extent.map((item) => item.y);
        const horizontal = Math.max.apply(null, xs) > Math.min.apply(null, xs);
        const dir = horizontal ? "h" : "v";
        if (horizontal ? x === Math.min.apply(null, xs) : y === Math.min.apply(null, ys)) classes.push("bs-ship-" + dir + "-first");
        if (horizontal ? x === Math.max.apply(null, xs) : y === Math.max.apply(null, ys)) classes.push("bs-ship-" + dir + "-last");
      }
    }
    if (cell.sunk) {
      classes.push("bs-sunk");
      icon = ICON_SUNK;
      explain = "enemy_sunk";
    } else if (cell.shot === "hit") {
      classes.push("bs-hit");
      icon = ICON_HIT;
      explain = "enemy_hit";
    } else if (cell.shot === "miss") {
      classes.push("bs-miss");
      icon = ICON_MISS;
      explain = "enemy_miss";
    } else if (revealed) {
      explain = "enemy_revealed";
    } else if (canFire()) {
      classes.push("is-target");
    }
    if (aim && aim.x === x && aim.y === y) {
      classes.push("bs-aim");
      icon = ICON_AIM;
      explain = "aim";
    }
    const last = view.last_shot;
    if (last && last.shooter === view.you && last.x === x && last.y === y) classes.push("bs-last");
    return { classes: classes, icon: icon, explain: explain, ship: cell.ship };
  }

  function cellLabel(x, y, info) {
    let name = label(x, y);
    if (info.ship) name += text("，" + shipName(info.ship), ", " + shipName(info.ship));
    if (info.explain === "enemy_hit" || info.explain === "own_hit") name += text("，命中", ", hit");
    if (info.explain === "enemy_miss" || info.explain === "own_miss") name += text("，未中", ", miss");
    if (info.explain === "enemy_sunk" || info.explain === "own_sunk") name += text("，已击沉", ", sunk");
    return name;
  }

  function renderGrid(container, kind) {
    if (!container || !view) return;
    const attribute = kind === "own" ? "data-bs-own-cell" : "data-bs-enemy-cell";
    const cells = kind === "own" ? view.own.cells : view.enemy.cells;
    const html = [];
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const info = kind === "own" ? ownCellInfo(x, y) : enemyCellInfo(x, y);
        if (kind === "own" && canSetup() && (selectedShip || cells[y][x].ship)) info.classes.push("is-placeable");
        html.push('<button type="button" class="' + info.classes.join(" ") + '" ' + attribute + '="' + x + "," + y
          + '" data-bs-explain="' + info.explain + '" aria-label="' + escape(cellLabel(x, y, info)) + '">' + info.icon + "</button>");
      }
    }
    container.innerHTML = html.join("");
  }

  function blocksHtml(size) {
    let out = "";
    for (let index = 0; index < size; index += 1) out += "<i></i>";
    return out;
  }

  function chipHtml(ship, extra, count, asButton) {
    const info = shipInfo(ship.id);
    const classes = ["bs-chip"];
    if (ship.sunk) classes.push("is-sunk");
    if (extra) classes.push(extra);
    const tag = asButton ? "button" : "div";
    const attrs = asButton
      ? ' type="button" data-bs-ship="' + escape(ship.id) + '" aria-pressed="' + String(selectedShip === ship.id) + '"'
      : "";
    return "<" + tag + ' class="' + classes.join(" ") + '"' + attrs + ' data-bs-explain="ship_chip">'
      + '<span class="bs-chip-icon" aria-hidden="true">' + escape(info.icon || "") + "</span>"
      + '<span class="bs-chip-name">' + escape(shipName(ship.id)) + "</span>"
      + (count ? '<span class="bs-chip-count">' + escape(count) + "</span>" : "")
      + '<span class="bs-chip-blocks" aria-hidden="true">' + blocksHtml(ship.size) + "</span>"
      + "</" + tag + ">";
  }

  function renderTray() {
    const box = byId("OwnFleet");
    if (!box) return;
    if (view.phase !== "setup" || view.game_over) {
      box.innerHTML = "";
      return;
    }
    box.innerHTML = ownShips().map((ship) => {
      const extra = [];
      if (selectedShip === ship.id) extra.push("is-selected");
      if (ship.placed) extra.push("is-placed");
      return chipHtml(ship, extra.join(" "), ship.placed ? text("已放", "set") : "", true);
    }).join("");
  }

  function renderSetupActions() {
    const setup = canSetup();
    const placed = ownShips().filter((ship) => ship.placed).length;
    const me = mePlayer();
    const orient = byId("OrientationBtn");
    const random = byId("RandomBtn");
    const ready = byId("ReadyBtn");
    const progress = byId("SetupProgress");
    if (orient) {
      orient.textContent = orientation === "h" ? text("⟳ 横放", "⟳ Across") : text("⟳ 竖放", "⟳ Down");
      orient.disabled = !setup;
      orient.setAttribute("aria-label", text("方向：", "Orientation: ") + orient.textContent);
    }
    if (random) random.disabled = !setup;
    if (ready) ready.disabled = !setup || placed < ownShips().length;
    if (progress) {
      progress.textContent = me && me.ready
        ? text("已准备", "Ready")
        : placed + "/" + ownShips().length + text(" 已放", " placed");
    }
  }

  function positionTools(ship) {
    const box = byId("PlaceTools");
    const frame = byId("OwnFrame");
    const grid = byId("OwnBoard");
    if (!box || !frame || !grid) return;
    const cells = cellsFor(ship.size, ship.x, ship.y, ship.orientation);
    const xs = cells.map((cell) => cell.x);
    const ys = cells.map((cell) => cell.y);
    const minX = Math.min.apply(null, xs);
    const maxX = Math.max.apply(null, xs);
    const minY = Math.min.apply(null, ys);
    const maxY = Math.max.apply(null, ys);
    const cell = grid.clientWidth / SIZE;
    const half = 86;
    const center = clamp(grid.offsetLeft + ((minX + maxX + 1) / 2) * cell, half, Math.max(half, frame.clientWidth - half));
    let top = grid.offsetTop + (maxY + 1) * cell + 4;
    if (top + 38 > frame.clientHeight) top = grid.offsetTop + minY * cell - 42;
    box.style.left = Math.round(center) + "px";
    box.style.top = Math.round(Math.max(2, top)) + "px";
  }

  function renderPlaceTools() {
    const box = byId("PlaceTools");
    if (!box) return;
    const ship = selectedShip && canSetup() ? ownShip(selectedShip) : null;
    if (!ship || !ship.placed) {
      box.classList.add("hidden");
      box.innerHTML = "";
      return;
    }
    box.classList.remove("hidden");
    box.innerHTML =
      '<button type="button" data-bs-tool="rotate" data-bs-explain="rotate" aria-label="' + escape(text("旋转", "Rotate")) + '">⟳</button>'
      + '<button type="button" data-bs-tool="left" data-bs-explain="nudge" aria-label="' + escape(text("左移", "Move left")) + '">◀</button>'
      + '<button type="button" data-bs-tool="up" data-bs-explain="nudge" aria-label="' + escape(text("上移", "Move up")) + '">▲</button>'
      + '<button type="button" data-bs-tool="down" data-bs-explain="nudge" aria-label="' + escape(text("下移", "Move down")) + '">▼</button>'
      + '<button type="button" data-bs-tool="right" data-bs-explain="nudge" aria-label="' + escape(text("右移", "Move right")) + '">▶</button>';
    positionTools(ship);
  }

  function renderFireBar() {
    const bar = byId("FireBar");
    if (!bar) return;
    if (view.game_over || view.phase !== "battle") {
      bar.innerHTML = "";
      return;
    }
    if (canFire() && aim) {
      bar.innerHTML = '<button type="button" class="bs-fire-btn" id="' + PREFIX + 'FireBtn" data-bs-explain="fire_button">'
        + escape(ICON_AIM + " " + text("开火 " + label(aim.x, aim.y), "Fire " + label(aim.x, aim.y))) + "</button>";
    } else if (canFire()) {
      bar.innerHTML = '<span class="bs-fire-hint">' + escape(text("点一格瞄准", "Tap a square to aim")) + "</span>";
    } else {
      bar.innerHTML = '<span class="bs-fire-hint">' + escape(text("等待对手", "Waiting")) + "</span>";
    }
  }

  function renderFleetStatus() {
    const enemyBox = byId("EnemyFleet");
    const ownBox = byId("OwnFleetStatus");
    if (!enemyBox || !ownBox) return;
    if (view.phase === "setup" && !view.game_over) {
      enemyBox.innerHTML = "";
      ownBox.classList.add("hidden");
      return;
    }
    ownBox.classList.remove("hidden");
    enemyBox.innerHTML = (view.enemy.ships || []).map((ship) => chipHtml(ship, "", ship.sunk ? text("沉", "sunk") : "", false)).join("");
    ownBox.innerHTML = ownShips().map((ship) => chipHtml(ship, "", ship.sunk ? text("沉", "sunk") : ship.hits + "/" + ship.size, false)).join("");
  }

  function renderTitles() {
    const opp = oppPlayer();
    const me = mePlayer();
    const enemyTitle = byId("EnemyTitle");
    const ownTitle = byId("OwnTitle");
    if (enemyTitle) enemyTitle.textContent = ICON_AIM + " " + text("敌方海域 · ", "Enemy waters · ") + (opp ? opp.name : "");
    if (ownTitle) ownTitle.textContent = "⚓ " + text("我的海域 · ", "My waters · ") + (me ? me.name : "");
  }

  function shotSummary(shot) {
    const shooter = ((view && view.players) || []).find((player) => player.player_id === shot.shooter);
    const name = shooter ? shooter.name : shot.shooter;
    let result;
    if (shot.ship) result = ICON_SUNK + " " + text("击沉 " + shipName(shot.ship), "sank the " + shipName(shot.ship));
    else if (shot.result === "hit") result = ICON_HIT + " " + text("命中", "hit");
    else result = ICON_MISS + " " + text("未中", "miss");
    return text(name + " → " + shot.label + "：", name + " → " + shot.label + ": ") + result;
  }

  function headline() {
    const winners = (view && view.winner) || [];
    if (!winners.length) return text("平局", "Draw");
    const winner = ((view && view.players) || []).find((player) => player.player_id === winners[0]);
    const name = winner ? winner.name : winners[0];
    return winners.includes(view.you) ? text("你赢了！", "You win!") : text(name + " 获胜", name + " wins");
  }

  function renderStatus() {
    const box = byId("Status");
    if (!box || !view) return;
    const opp = oppPlayer();
    const me = mePlayer();
    let message = "";
    let tone = "";
    if (flashText) {
      message = flashText;
      tone = "mine";
    } else if (view.game_over) {
      message = headline();
      tone = "over";
    } else if (view.phase === "setup") {
      tone = "mine";
      const left = ownShips().filter((ship) => !ship.placed).length;
      if (me && me.ready) {
        message = text("已准备，等待 " + (opp ? opp.name : "对手") + "…", "Ready. Waiting for " + (opp ? opp.name : "your opponent") + "…");
      } else if (left > 0) {
        message = text("布置舰队：还有 " + left + " 艘船没放。", "Deploy your fleet: " + left + (left === 1 ? " ship" : " ships") + " left.");
      } else {
        message = text("五艘都放好了，点准备（✅）。", "All five ships are placed. Press Ready (✅).");
      }
    } else if (view.current_turn === view.you) {
      tone = "mine";
      message = aim
        ? text("已瞄准 " + label(aim.x, aim.y) + "：再点一次或点开火。", "Aiming at " + label(aim.x, aim.y) + ": tap again or press Fire.")
        : text("轮到你：点敌方海域的一格瞄准。", "Your turn: tap an enemy square to aim.");
    } else {
      message = text((opp ? opp.name : "对手") + " 正在瞄准…", (opp ? opp.name : "Your opponent") + " is aiming…");
    }
    const last = view.last_shot;
    const sub = last && !view.game_over && !flashText ? shotSummary(last) : "";
    // The result summary carries the headline, so the status line steps aside once the game is over.
    box.className = "bs-status" + (tone === "mine" ? " bs-status-mine" : tone === "over" ? " bs-status-over" : "")
      + (view.game_over ? " hidden" : "");
    box.innerHTML = escape(message) + (sub ? '<span class="bs-status-sub">' + escape(sub) + "</span>" : "");
  }

  function renderTabs() {
    const box = byId("Tabs");
    const boards = byId("Boards");
    if (!box || !boards) return;
    const setup = view.phase === "setup" && !view.game_over;
    if (setup) {
      box.innerHTML = "";
    } else {
      const entries = [
        ["enemy", ICON_AIM + " " + text("敌方海域", "Enemy waters")],
        ["own", "⚓ " + text("我的舰队", "My fleet")],
      ];
      const alertNote = text("有新的命中", "New hit");
      box.innerHTML = entries.map((entry) => {
        const alert = entry[0] === "own" && ownAlert && !view.game_over;
        return '<button type="button" role="tab" data-bs-tab="' + entry[0] + '" aria-selected="' + String(tab === entry[0]) + '"'
          + (alert ? ' class="is-alert" data-bs-alert="true"' : "") + ">" + escape(entry[1])
          + (alert ? '<span class="bs-tab-badge" aria-hidden="true">' + ICON_HIT + '</span><span class="bs-tab-note">'
            + escape(alertNote) + "</span>" : "")
          + "</button>";
      }).join("");
    }
    // Deployment shows a single board, so the mobile tab filter must not hide it.
    boards.classList.toggle("bs-tab-enemy", !setup && tab === "enemy");
    boards.classList.toggle("bs-tab-own", !setup && tab === "own");
  }

  function renderEnd() {
    const box = byId("End");
    if (!box) return;
    if (!view.game_over) {
      box.classList.add("hidden");
      box.innerHTML = "";
      return;
    }
    box.classList.remove("hidden");
    const result = view.result || { players: {} };
    const rows = (view.players || []).map((player) => {
      const stats = (result.players && result.players[player.player_id]) || {};
      return "<tr><td>" + escape(player.name) + "</td><td>" + (stats.shots_fired || 0) + "</td><td>" + (stats.hits_scored || 0)
        + "</td><td>" + (stats.accuracy || 0) + "%</td><td>" + (stats.ships_sunk || 0) + "</td><td>" + (stats.ships_lost || 0) + "</td></tr>";
    }).join("");
    const confirmed = view.confirmed || [];
    const everyone = (view.order || []).every((pid) => confirmed.includes(pid));
    let actions = "";
    if (!confirmed.includes(view.you)) {
      actions += '<button type="button" class="bs-primary" data-bs-action="confirm_end" data-bs-explain="confirm_end">'
        + escape(text("确认终局", "Confirm result")) + "</button>";
    } else if (!everyone) {
      actions += '<span class="bs-end-reason">' + escape(text("已确认，等待对手确认…", "Confirmed. Waiting for the other player…")) + "</span>";
    }
    if (everyone) {
      actions += '<button type="button" class="bs-primary" data-bs-action="play_again" data-bs-explain="play_again">'
        + escape(text("再来一局", "Play Again")) + "</button>";
    }
    box.innerHTML = '<div class="bs-end-title">' + escape(headline()) + "</div>"
      + '<div class="bs-end-reason">' + escape(text("对方的五艘军舰全部被击沉。", "All five enemy ships were sunk.")) + "</div>"
      + '<table class="bs-end-table"><thead><tr><th>' + escape(text("玩家", "Player")) + "</th><th>" + escape(text("开火", "Shots"))
      + "</th><th>" + escape(text("命中", "Hits")) + "</th><th>" + escape(text("命中率", "Accuracy")) + "</th><th>"
      + escape(text("击沉", "Sunk")) + "</th><th>" + escape(text("损失", "Lost")) + "</th></tr></thead><tbody>" + rows + "</tbody></table>"
      + '<div class="bs-end-actions">' + actions + "</div>";
  }

  function renderLog() {
    const list = byId("LogList");
    const summary = byId("LogSummary");
    const entries = ((view && view.log) || []).slice().reverse();
    if (list) list.innerHTML = entries.map((shot) => "<li>" + escape(shotSummary(shot)) + "</li>").join("");
    if (summary) summary.textContent = text("战报（" + entries.length + "）", "Battle log (" + entries.length + ")");
  }

  function hintSection(title, html) {
    return "<h4>" + escape(title) + "</h4>" + html;
  }

  function reasonText(candidate) {
    if (candidate.reason === "extend_line") {
      return text("它接着一排已经命中的格子，同一艘船最可能往这里延伸。",
        "It continues a line of hits, so the same ship most likely extends here.");
    }
    if (candidate.reason === "adjacent_hit") {
      return text("它紧挨着一个命中格。船身是直的，剩下的格子多半在这条线上。",
        "It sits next to a hit. Ships are straight, so the rest of the ship is probably along this line.");
    }
    return text("有 " + candidate.score + " 种可能的摆法覆盖这一格，是全盘最多的。",
      candidate.score + " possible ship placements cover this square, more than anywhere else.");
  }

  function hintHtml() {
    if (!view) return "";
    const analysis = view.analysis;
    const opp = oppPlayer();
    const me = mePlayer();
    const blocks = [];
    if (view.game_over) {
      blocks.push(hintSection(text("现在可以做什么", "What you can do now"),
        "<p>" + escape(text("对局已结束。确认终局后可以再来一局。", "The game is over. Confirm the result to play again.")) + "</p>"));
      return blocks.join("");
    }
    if (view.phase === "setup") {
      const left = ownShips().filter((ship) => !ship.placed);
      const now = me && me.ready
        ? text("你已经准备好，现在等对手布置完。", "You are ready. Wait for your opponent to finish deploying.")
        : left.length
          ? text("还要放 " + left.map((ship) => shipName(ship.id)).join("、") + "。先点船，再点海域。",
            "Still to place: " + left.map((ship) => shipName(ship.id)).join(", ") + ". Tap a ship, then tap your waters.")
          : text("五艘都放好了，点准备（✅）锁定舰队。", "All five ships are placed. Press Ready (✅) to lock your fleet.");
      blocks.push(hintSection(text("现在可以做什么", "What you can do now"), "<p>" + escape(now) + "</p>"));
      if (opp) {
        blocks.push(hintSection(text("当前局势", "Where you stand"),
          "<p>" + escape(text("对手已放 " + opp.placed + "/5 艘" + (opp.ready ? "，并已准备。" : "。"),
            "Your opponent has placed " + opp.placed + " of 5 ships" + (opp.ready ? " and is ready." : "."))) + "</p>"));
      }
      blocks.push(hintSection(text("先做什么", "What to do first"), "<ol>"
        + "<li>" + escape(text("把船分散摆，别让几艘挤在一起。", "Spread your ships out instead of clustering them."))
        + "<br>" + escape(text("这样对手一条线打过来，不容易连续撞上两艘。", "A line of enemy shots is then less likely to run through two ships at once.")) + "</li>"
        + "<li>" + escape(text("横竖混合着摆。", "Mix across and down placements."))
        + "<br>" + escape(text("对手更难猜出你的规律。", "It makes your layout harder to guess.")) + "</li></ol>"));
      return blocks.join("");
    }
    const myTurn = view.current_turn === view.you;
    const now = myTurn
      ? (aim
        ? text("已瞄准 " + label(aim.x, aim.y) + "，可以开火了。", "Aiming at " + label(aim.x, aim.y) + ". You can fire now.")
        : text("在敌方海域点一格瞄准，再点一次开火。", "Tap an enemy square to aim, then tap it again to fire."))
      : text("现在是对手的回合，等他开火。", "It is your opponent's turn. Wait for their shot.");
    blocks.push(hintSection(text("现在可以做什么", "What you can do now"), "<p>" + escape(now) + "</p>"));
    const afloat = me ? me.ships_lost : 0;
    const enemyAfloat = opp ? opp.ships_lost : 0;
    const standing = text("你还剩 " + (5 - afloat) + " 艘，对手还剩 " + (5 - enemyAfloat) + " 艘。",
      "You have " + (5 - afloat) + " ships left and your opponent has " + (5 - enemyAfloat) + ".");
    const openHits = analysis && analysis.open_hits ? analysis.open_hits : [];
    blocks.push(hintSection(text("当前局势", "Where you stand"), "<p>" + escape(standing) + "</p>"
      + (openHits.length
        ? "<p>" + escape(text("有 " + openHits.length + " 个命中还没连成沉船：" + openHits.join("、") + "。",
          openHits.length + " hit(s) not yet part of a sunk ship: " + openHits.join(", ") + ".")) + "</p>"
        : "")));
    if (myTurn && analysis && analysis.candidates && analysis.candidates.length) {
      const items = analysis.candidates.slice(0, 3).map((candidate) =>
        "<li><strong>" + escape(candidate.label) + "</strong> " + escape(reasonText(candidate)) + "</li>").join("");
      blocks.push(hintSection(text("先做什么", "What to do first"), "<ol>" + items + "</ol>"));
    }
    return blocks.join("");
  }

  // The shared shell writes the panel title as plain text. Split it so the
  // English half can be dropped on narrow screens without cutting the name off.
  function syncHeaderTitle() {
    const panel = document.querySelector('.game-panel[data-game-theme="battleship"]');
    const heading = panel && panel.querySelector(".game-panel-title h2");
    if (!heading || heading.querySelector(".bs-title-sub")) return;
    const full = (heading.textContent || "").trim();
    const cut = full.indexOf(" · ");
    if (cut < 0) return;
    const main = document.createElement("span");
    main.className = "bs-title-main";
    main.textContent = full.slice(0, cut);
    const sub = document.createElement("span");
    sub.className = "bs-title-sub";
    sub.textContent = full.slice(cut);
    heading.textContent = "";
    heading.append(main, sub);
  }

  function watchHeaderTitle() {
    const panel = document.querySelector(".game-panel");
    const heading = panel && panel.querySelector(".game-panel-title h2");
    if (!panel || !heading || typeof MutationObserver !== "function") return;
    const observer = new MutationObserver(() => syncHeaderTitle());
    observer.observe(heading, { childList: true, characterData: true, subtree: true });
    observer.observe(panel, { attributes: true, attributeFilter: ["data-game-theme"] });
    syncHeaderTitle();
  }

  function render() {
    syncHeaderTitle();
    if (!view) return;
    const table = byId("Table");
    const setup = view.phase === "setup" && !view.game_over;
    if (table) {
      table.classList.toggle("bs-phase-setup", setup);
      table.classList.toggle("bs-phase-over", !!view.game_over);
    }
    renderTitles();
    renderStatus();
    renderTabs();
    renderGrid(byId("OwnBoard"), "own");
    renderGrid(byId("EnemyBoard"), "enemy");
    renderTray();
    renderSetupActions();
    renderPlaceTools();
    renderFireBar();
    renderFleetStatus();
    renderEnd();
    renderLog();
    if (hintWidget) hintWidget.refresh();
  }

  function showTable(onTable) {
    const lobby = byId("Lobby");
    const table = byId("Table");
    if (lobby) lobby.classList.toggle("hidden", onTable);
    if (table) table.classList.toggle("hidden", !onTable);
  }

  function resetState() {
    view = null;
    selectedShip = null;
    advanceAfterPlace = false;
    aim = null;
    busy = false;
    lastVersion = null;
    flashText = "";
    gameOverNotified = false;
    ownAlert = false;
    seenShotKey = null;
    lastPhase = null;
    drawerDismissToken += 1;
    clearTimeout(busyTimer);
    clearTimeout(flashTimer);
    if (help) help.close();
    if (explain) explain.exit();
    if (hintWidget) hintWidget.close();
    showTable(false);
  }

  function renderState(data) {
    if (!data || data.game_type !== GAME_ID || !data.view) return;
    if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id
      && currentRoomState.room_id !== data.room_id) return;
    const versionKey = data.room_id + ":" + data.state_version;
    const fresh = versionKey !== lastVersion;
    lastVersion = versionKey;
    activeRoom = data.room_id;
    view = data.view;
    busy = false;
    clearTimeout(busyTimer);
    if (fresh) {
      aim = null;
      flashText = "";
      if (view.phase !== "setup" || view.game_over) {
        selectedShip = null;
        advanceAfterPlace = false;
      } else if (selectedShip && !ownShip(selectedShip)) {
        selectedShip = null;
      }
      // The board tab is the player's choice during battle; only the opening
      // state of a battle returns to enemy waters.
      if (view.phase === "battle" && lastPhase !== "battle") tab = "enemy";
      lastPhase = view.phase;
      const key = shotKey(view.last_shot);
      if (seenShotKey === null) {
        seenShotKey = key;
      } else if (key !== seenShotKey) {
        seenShotKey = key;
        handleNewShot(view.last_shot);
      }
      if (view.game_over || view.phase !== "battle") ownAlert = false;
    }
    if (advanceAfterPlace && selectedShip) {
      const ship = ownShip(selectedShip);
      advanceAfterPlace = false;
      if (ship && ship.placed) selectedShip = nextUnplaced();
    }
    showTable(true);
    render();
    if (view.game_over && !gameOverNotified) {
      gameOverNotified = true;
      dismissRoomControlsSoon();
    } else if (!view.game_over) {
      gameOverNotified = false;
    }
  }

  // The shared shell re-opens Room Controls when a game ends and covers the
  // game panel. Fold it back while the result still has to be confirmed.
  function dismissRoomControlsSoon() {
    const token = ++drawerDismissToken;
    [0, 150, 400, 800, 1400, 2000].forEach((delay) => {
      setTimeout(() => {
        if (token !== drawerDismissToken || !view || !view.game_over) return;
        const drawerOpen = document.body.classList.contains("room-controls-drawer-open");
        const popoverOpen = document.body.classList.contains("room-controls-desktop-popover");
        if (!drawerOpen && !popoverOpen) return;
        const button = document.querySelector(drawerOpen ? "#roomControlsCollapseBtn" : "#roomControlsToggleBtn");
        if (button && typeof button.click === "function") button.click();
      }, delay);
    });
  }

  function syncRoom(room) {
    const inGame = !!room && room.game_type === GAME_ID && room.status !== "lobby" && activeRoom === room.room_id;
    if (!inGame) resetState();
    activeRoom = room && room.game_type === GAME_ID ? room.room_id : null;
  }

  function fillAxisLabels() {
    const cols = Array.from(document.querySelectorAll("#" + PREFIX + "Panel .bs-cols"));
    const rows = Array.from(document.querySelectorAll("#" + PREFIX + "Panel .bs-rows"));
    const colHtml = COLUMNS.split("").map((letter) => "<span>" + letter + "</span>").join("");
    let rowHtml = "";
    for (let index = 1; index <= SIZE; index += 1) rowHtml += "<span>" + index + "</span>";
    cols.forEach((node) => { node.innerHTML = colHtml; });
    rows.forEach((node) => { node.innerHTML = rowHtml; });
  }

  function init() {
    const panel = byId("Panel");
    if (!panel) return;
    fillAxisLabels();
    watchHeaderTitle();

    if (typeof window.obgCreateHelp === "function") help = window.obgCreateHelp(HELP);
    if (typeof window.obgCreateHint === "function") {
      hintWidget = window.obgCreateHint({
        gameId: GAME_ID,
        button: byId("HintBtn"),
        title: { zh: "提示", en: "Hint" },
        render: hintHtml,
      });
    }
    if (typeof window.obgCreateExplain === "function") {
      explain = window.obgCreateExplain({
        gameId: GAME_ID,
        attribute: "data-bs-explain",
        button: byId("ExplainBtn"),
        explanations: EXPLANATIONS,
      });
    }

    panel.addEventListener("pointerdown", (event) => {
      pressPoint = { x: event.clientX, y: event.clientY };
    }, true);

    panel.addEventListener("click", (event) => {
      if (pressPoint && Math.hypot(event.clientX - pressPoint.x, event.clientY - pressPoint.y) > 12) {
        pressPoint = null;
        return;
      }
      pressPoint = null;
      const button = event.target.closest("button");
      if (button && panel.contains(button)) {
        if (button.id === PREFIX + "OrientationBtn") {
          orientation = orientation === "h" ? "v" : "h";
          renderSetupActions();
          return;
        }
        if (button.id === PREFIX + "RandomBtn") {
          if (canSetup()) {
            selectedShip = null;
            advanceAfterPlace = false;
            send({ type: "auto_place" });
          }
          return;
        }
        if (button.id === PREFIX + "ReadyBtn") {
          if (canSetup()) send({ type: "ready" });
          return;
        }
        if (button.id === PREFIX + "FireBtn") {
          fireNow();
          return;
        }
      }
      const node = event.target.closest("[data-bs-ship], [data-bs-own-cell], [data-bs-enemy-cell], [data-bs-tool], [data-bs-tab], [data-bs-action]");
      if (!node || !panel.contains(node)) {
        clearSelection();
        return;
      }
      if (node.dataset.bsShip) {
        selectShip(node.dataset.bsShip);
      } else if (node.dataset.bsOwnCell) {
        const parts = node.dataset.bsOwnCell.split(",");
        clickOwn(Number(parts[0]), Number(parts[1]));
      } else if (node.dataset.bsEnemyCell) {
        const parts = node.dataset.bsEnemyCell.split(",");
        clickEnemy(Number(parts[0]), Number(parts[1]));
      } else if (node.dataset.bsTool) {
        handleTool(node.dataset.bsTool);
      } else if (node.dataset.bsTab) {
        tab = node.dataset.bsTab;
        if (tab === "own") ownAlert = false;
        renderTabs();
      } else if (node.dataset.bsAction) {
        handleEndAction(node.dataset.bsAction);
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !(explain && explain.isActive())) clearSelection();
    });

    document.addEventListener("obg:help-lang", () => {
      if (view) render();
    });

    const hintBtn = byId("HintBtn");
    const helpBtn = byId("HelpBtn");
    const explainBtn = byId("ExplainBtn");
    if (hintBtn) hintBtn.addEventListener("click", () => hintWidget && hintWidget.open());
    if (helpBtn) helpBtn.addEventListener("click", () => help && help.open());
    if (explainBtn) explainBtn.addEventListener("click", () => explain && explain.toggle());

    window.renderBattleshipGameState = renderState;
    window.showBattleshipHeaderActions = (visible) => {
      const header = byId("HeaderActions");
      if (header) header.style.display = visible ? "flex" : "none";
      if (!visible) resetState();
      if (typeof syncRoomControlsExplainButton === "function") syncRoomControlsExplainButton();
    };
    window.getBattleshipConfig = () => {
      const select = document.getElementById("battleshipDifficulty");
      return { ai_difficulty: select ? select.value : "normal" };
    };
    window.updateBattleshipConfigUI = () => {
      const box = document.getElementById("battleshipConfigBox");
      if (!box) return;
      const room = typeof currentRoomState === "undefined" ? null : currentRoomState;
      const show = !!room && typeof currentGameType !== "undefined" && currentGameType === GAME_ID && room.status === "lobby";
      box.classList.toggle("hidden", !show);
      box.setAttribute("aria-hidden", String(!show));
      const select = document.getElementById("battleshipDifficulty");
      const configured = room && room.game_config ? room.game_config.ai_difficulty : null;
      if (show && select && ["easy", "normal", "hard"].includes(configured)) select.value = configured;
    };

    if (typeof socket !== "undefined") {
      socket.on("room:state", syncRoom);
      socket.on("system:error", () => {
        if (busy) {
          busy = false;
          clearTimeout(busyTimer);
          render();
        }
      });
    }
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined"
      && currentRoomState && currentRoomState.status !== "lobby"
      && lastGameStatePayload && lastGameStatePayload.room_id === currentRoomState.room_id) {
      renderState(lastGameStatePayload);
    }
    window.updateBattleshipConfigUI();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
