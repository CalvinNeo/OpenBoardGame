/* War Chest (战争之匣) board UI.
 *
 * The server sends the full list of legal actions for the viewer, so this file
 * never decides rules. It groups those actions into coin chips, action chips,
 * board targets and option buttons, and sends back the exact action object the
 * server offered.
 */
(function () {
  "use strict";

  const GAME_ID = "war_chest";
  const PREFIX = "warChest";
  const CLASS = "wc";
  const ATTR = "data-wc-explain";
  const TIP = "data-wc-tip";
  const SQRT3 = Math.sqrt(3);
  const PRIMARY = new Set(["deploy", "bolster", "move", "attack", "control", "tactic"]);
  const DIRECT = new Set(["initiative", "pass", "skip", "next_round", "confirm_end"]);
  const ORDER = ["deploy", "bolster", "move", "attack", "control", "tactic", "defense", "recruit", "initiative", "pass", "skip"];
  const INTENT_LABEL = {
    deploy: "Deploy",
    bolster: "Bolster",
    move: "Move",
    attack: "Attack",
    control: "Control",
    tactic: "Tactic",
    defense: "Royal Guard",
    recruit: "Recruit",
    initiative: "Initiative",
    pass: "Pass",
    skip: "Skip",
  };
  const TEAM_STYLE = [
    { fill: "#3b5bdb", glyph: "◆" },
    { fill: "#e8590c", glyph: "▲" },
  ];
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

  function fmt(value) {
    return Number(value).toFixed(3);
  }

  function hexPoints(cx, cy, size) {
    const points = [];
    for (let index = 0; index < 6; index += 1) {
      const angle = (Math.PI / 3) * index;
      points.push(fmt(cx + size * Math.cos(angle)) + "," + fmt(cy + size * Math.sin(angle)));
    }
    return points.join(" ");
  }

  function hexDistance(a, b) {
    const dq = a.q - b.q;
    const dr = a.r - b.r;
    return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
  }

  // Emoji and badge glyphs are placed from their real ink box, measured once
  // per string on a canvas, so a drawing sits in the middle of its disc on
  // every platform instead of wherever the font metrics happen to put it.
  const ICON_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  const ICON_INK = 0.58;
  const BADGE_OFFSET = 0.45;
  const TEAM_MARK_R = 0.16;
  const TEAM_MARK_INK = 0.17;
  const COIN_BADGE_R = 0.18;
  const COIN_COUNT_INK = 0.21;
  const layoutCache = new Map();
  let uiFontCache = null;

  function uiFont() {
    if (!uiFontCache) {
      const node = document.getElementById(PREFIX + "Board") || document.body;
      uiFontCache = (node && getComputedStyle(node).fontFamily) || "sans-serif";
    }
    return uiFontCache;
  }

  // Returns the font size (board units) and the offset from the wanted ink
  // centre to the SVG text origin (start anchor, alphabetic baseline).
  function inkLayout(text, family, weight, target, mode) {
    const cacheKey = [text, family, weight, target, mode].join("|");
    if (layoutCache.has(cacheKey)) return layoutCache.get(cacheKey);
    const px = 96;
    let layout = { size: target / 0.9, dx: -target * 0.55, dy: target * 0.36, measured: false };
    try {
      const side = 384;
      const originX = 96;
      const originY = 256;
      const canvas = document.createElement("canvas");
      canvas.width = side;
      canvas.height = side;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (ctx) {
        ctx.font = weight + " " + px + "px " + family;
        ctx.textAlign = "left";
        ctx.textBaseline = "alphabetic";
        ctx.fillStyle = "#000";
        ctx.fillText(text, originX, originY);
        const data = ctx.getImageData(0, 0, side, side).data;
        let left = side;
        let right = -1;
        let top = side;
        let bottom = -1;
        for (let y = 0; y < side; y += 1) {
          const row = y * side * 4;
          for (let x = 0; x < side; x += 1) {
            if (data[row + x * 4 + 3] > 8) {
              if (x < left) left = x;
              if (x > right) right = x;
              if (y < top) top = y;
              if (y > bottom) bottom = y;
            }
          }
        }
        if (right >= left && bottom >= top) {
          const inkW = right - left + 1;
          const inkH = bottom - top + 1;
          const scale = target / (mode === "height" ? inkH : Math.max(inkW, inkH));
          layout = {
            size: px * scale,
            dx: -((left + right + 1) / 2 - originX) * scale,
            dy: -((top + bottom + 1) / 2 - originY) * scale,
            measured: true,
          };
        }
      }
    } catch (error) {
      /* keep the fallback layout */
    }
    layoutCache.set(cacheKey, layout);
    return layout;
  }

  const UNIT_HELP = [
    ["弓兵（🏹）", "Archer (🏹)",
      "战术是攻击距离恰好两格的敌军，中间的格子可以有单位。弓兵不能进行普通攻击。",
      "Its tactic attacks a unit exactly two spaces away, and the space in between may be occupied. It cannot make a normal attack."],
    ["狂战士（💢）", "Berserker (💢)",
      "每次行动后，可以从自己身上弃掉一枚硬币再行动一次，可以重复多次，但不能弃掉最后一枚。",
      "After it manoeuvres you may discard one extra coin from its stack to manoeuvre again, as often as you like, but never its last coin."],
    ["骑兵（🐎）", "Cavalry (🐎)",
      "战术是先移动一格，再攻击相邻的敌军。",
      "Its tactic moves it one space and then attacks an adjacent enemy."],
    ["弩手（🎯）", "Crossbowman (🎯)",
      "战术是沿直线攻击距离恰好两格的敌军，中间的格子必须为空。它仍然可以进行普通攻击。",
      "Its tactic attacks a unit exactly two spaces away in a straight line, and the space in between must be empty. It can still make a normal attack."],
    ["旗手（🚩）", "Ensign (🚩)",
      "战术是选择两格以内的一名友军，让它执行一次普通移动，落点也要在旗手两格以内。",
      "Its tactic picks a friendly unit within two spaces and gives it a normal one-space move to a space that is also within two spaces of the Ensign."],
    ["步兵（🛡️）", "Footman (🛡️)",
      "可以同时部署两个步兵。移动或攻击时，若两队步兵都能行动，先选一队再点目标。发动战术时，指定先行动的步兵，两队各行动一次。",
      "You may deploy two Footman units. If both can move or attack, pick one before choosing a target. Their tactic lets each manoeuvre once, starting with the one you choose."],
    ["骑士（⚜️）", "Knight (⚜️)",
      "只有叠了两枚及以上硬币的单位才能攻击骑士。",
      "Only a unit with two or more coins on it can attack the Knight."],
    ["枪骑兵（🗡️）", "Lancer (🗡️)",
      "战术是沿直线移动一格或两格后攻击。枪骑兵不能进行普通攻击。",
      "Its tactic moves it one or two spaces in a straight line and then attacks along that same line. It cannot make a normal attack."],
    ["轻骑兵（🏇）", "Light Cavalry (🏇)",
      "战术是移动两格。",
      "Its tactic moves it two spaces."],
    ["元帅（🎖️）", "Marshal (🎖️)",
      "战术是选择两格以内的一名友军，让它在可以攻击时发动一次普通攻击。",
      "Its tactic picks a friendly unit within two spaces and lets it make a normal attack if it can."],
    ["雇佣兵（💰）", "Mercenary (💰)",
      "每当你征召一枚雇佣兵硬币，场上的雇佣兵单位可以免费执行一次行动。",
      "Whenever you recruit a Mercenary coin, your Mercenary unit may make one free manoeuvre."],
    ["长矛兵（🔱）", "Pikeman (🔱)",
      "被相邻单位攻击时，从攻击者身上移除一枚硬币。",
      "When an adjacent unit attacks it, remove one coin from the attacker."],
    ["王家卫队（🦁）", "Royal Guard (🦁)",
      "战术是弃掉王室硬币，让它移动最多两格并落到你控制的地点。被攻击时，可以改为从供应堆移除一枚王家卫队硬币。",
      "Its tactic discards the Royal Coin to move it up to two spaces onto a location you control. When it is attacked you may remove a Royal Guard coin from your supply instead of from the unit."],
    ["侦察兵（🦅）", "Scout (🦅)",
      "除了正常部署，还可以部署在任意友军相邻的空格。",
      "It may also be deployed onto an empty space next to any friendly unit."],
    ["剑士（⚔️）", "Swordsman (⚔️)",
      "攻击后可以再移动一格。",
      "After it attacks it may move one space."],
    ["战斗牧师（🔮）", "Warrior Priest (🔮)",
      "攻击或控制地点后，从布袋抽一枚硬币并立即用它执行任意行动。",
      "After it attacks or takes control, draw one coin from your bag and spend it at once on any action."],
  ];

  function unitHelpTable(language) {
    const zh = language !== "en";
    const rows = UNIT_HELP.map((row) =>
      "<tr><td>" + escape(zh ? row[0] : row[1]) + "</td><td>" + escape(zh ? row[2] : row[3]) + "</td></tr>").join("");
    return '<table class="' + CLASS + '-help-table"><thead><tr><th>' + (zh ? "兵种" : "Unit") + "</th><th>" + (zh ? "能力" : "Ability")
      + "</th></tr></thead><tbody>" + rows + "</tbody></table>";
  }

  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "战争之匣", en: "War Chest" },
    basic: {
      win: {
        zh: "先把手里的控制标记全部放到棋盘上的队伍获胜。每占住一个控制点就放一枚标记。",
        en: "The first team to place all of its Control Markers on the board wins. Taking a location puts one marker there.",
      },
      turn: {
        zh: "每回合从布袋抽 3 枚硬币，轮流每枚硬币做一个行动，可以部署、增援、暗置，或指挥场上的同名单位移动、攻击、控制、发动战术。",
        en: "Each round you draw 3 coins from your bag and spend them one at a time. A coin can deploy, bolster, go face-down, or order the matching unit on the board to move, attack, take control or use its tactic.",
      },
      key: {
        zh: "硬币既是兵力也是命令。只有站在控制点上的单位才能放控制标记，被打掉最后一枚硬币的单位会离场。",
        en: "Coins are both your army and your orders. Only a unit standing on a location can place a Control Marker, and a unit that loses its last coin leaves the board.",
      },
    },
    sections: [
      {
        id: "flow",
        label: { zh: "流程", en: "Flow" },
        html: {
          zh: "<p>开局时每人有 4 个兵种，4 人局每人 3 个。每个兵种有一叠硬币，其中 2 枚和王室硬币（👑）一起洗进布袋，其余留在供应堆。</p><p>每回合开始时所有人从自己的布袋抽 3 枚硬币，然后按座位轮流行动，每次花掉 1 枚硬币，直到所有人的手牌都用完。轮到你时先点一枚硬币，再点行动按钮。移动、部署和攻击要在棋盘上点一个高亮的目标，战术会列出可选方案，点方案即可。</p><p>回合结束时棋盘会停住，所有人都点 Next Round 之后才进入下一回合。</p>",
          en: "<p>You start with 4 unit types, or 3 in a four-player game. Each type has a stack of coins: 2 of them go into your bag together with the Royal Coin (👑), and the rest wait in your supply.</p><p>Every round everyone draws 3 coins from their bag, then players take turns spending one coin at a time until all hands are empty. On your turn tap a coin, then tap an action chip. Move, Deploy and Attack ask you to tap a highlighted target on the board, while Tactic lists the options you can pick.</p><p>When a round ends the board pauses, and the next round starts only after everyone has pressed Next Round.</p>",
        },
      },
      {
        id: "coins",
        label: { zh: "硬币与行动", en: "Coins and actions" },
        html: {
          zh: "<p><strong>部署</strong>：把硬币放到你控制的空控制点上，生成对应单位。侦察兵还可以部署在友军相邻的空格。</p><p><strong>增援</strong>：把硬币叠到场上同名单位身上。叠得越高越耐打。</p><p><strong>暗置行动</strong>：把硬币暗置进弃牌堆，可以抢先手、征召或跳过。抢先手每回合只能转移一次。征召是把供应堆的一枚硬币翻明放进弃牌堆。</p><p><strong>明置行动</strong>：移动一格、控制脚下的控制点、攻击相邻敌军，或发动兵种战术。用过的硬币翻明进入弃牌堆。</p><p><strong>攻击</strong>：从目标身上移除一枚硬币并移出游戏，最后一枚被移除时单位离场。</p><p>王室硬币没有自己的单位，只能暗置，或用来发动王家卫队的战术。</p>",
          en: "<p><strong>Deploy</strong> puts the coin on an empty location you control and creates that unit. The Scout may also deploy next to a friendly unit.</p><p><strong>Bolster</strong> stacks the coin on a matching unit already on the board, making it harder to remove.</p><p><strong>Face-down actions</strong> put the coin face-down into your discard. They are Claim Initiative, Recruit and Pass. Initiative may change hands only once per round. Recruit takes a coin from your supply and places it face-up into your discard.</p><p><strong>Face-up actions</strong> are Move one space, Control the location under the unit, Attack an adjacent enemy, and the unit's Tactic. The spent coin goes face-up into your discard.</p><p><strong>Attack</strong> removes one coin from the target for the rest of the game, and a unit whose last coin is removed leaves the board.</p><p>The Royal Coin has no unit of its own. It can only go face-down or pay for the Royal Guard tactic.</p>",
        },
      },
      {
        id: "units",
        label: { zh: "兵种", en: "Units" },
        html: {
          zh: "<p>每个兵种只有一种战术，用同名硬币明置发动。硬币只能指挥同名的单位。</p>" + unitHelpTable("zh"),
          en: "<p>Each unit type has one tactic, used face-up with a matching coin. A coin only orders units of its own type.</p>" + unitHelpTable("en"),
        },
      },
      {
        id: "ending",
        label: { zh: "终局", en: "Ending" },
        html: {
          zh: "<p>当一支队伍放完所有控制标记时游戏立即结束，这支队伍获胜。</p><p>如果双方都没放完，回合上限到达时比较场上控制标记数，多者获胜。仍然相同就比较场上硬币总数，再相同为平局。</p><p>终局面板会列出每队的控制标记、控制点、场上单位和硬币数量。所有人都确认之后才能点 Play Again 再来一局。</p>",
          en: "<p>The game ends the moment a team places its last Control Marker, and that team wins.</p><p>If neither team gets there, the round limit decides it: the team with more Control Markers on the board wins, then the team with more coins on the board, otherwise the game is a draw.</p><p>The final panel lists markers, locations, units and coins for both teams. Play Again appears only after every player has confirmed.</p>",
        },
      },
      {
        id: "tips",
        label: { zh: "技巧", en: "Tips" },
        html: {
          zh: "<p>单位尽量站上控制点，只有站在控制点上的单位才能放控制标记。</p><p>手里要留着能指挥关键单位的硬币，否则轮到自己时可能无单位可动。</p><p>抢先手很重要，想抢就在本回合暗置一枚硬币。</p><p>叠高硬币更耐打，但也更容易被对手集火。</p>",
          en: "<p>Keep units on locations, because only a unit standing on a location can place a Control Marker.</p><p>Hold on to coins that order your key units, otherwise you may have nothing useful to do on your turn.</p><p>Initiative matters. Spend a coin face-down to take it when you need the first move.</p><p>A tall stack survives more attacks, but it also gives the other team a target worth removing.</p>",
        },
      },
    ],
  };

  const explanations = {
    board: {
      zh: "棋盘（整体）。深色格子是普通地形，绿色格子是控制点（2 人局 10 个，4 人局 14 个）。绳圈颜色表示由哪支队伍控制。点单个格子或单位圆片，可以看那个格子或那个单位的说明。",
      en: "Dark hexes are open ground. Green hexes are locations (10 with two players, 14 with four). The ring colour shows which team controls a location. Tap a space or unit disc to read about it.",
    },
    status: {
      zh: "状态栏（整条）。从左到右依次是回合数、行动方、抢先手和两队的控制标记进度，每一项都可以单独点开看。",
      en: "The whole status bar. From left to right it shows the round, whose turn it is, who holds the initiative and each team's Control Marker progress. Tap an item to read about it.",
    },
    coins: {
      zh: "硬币区（整块）。从上到下依次是你的硬币、步骤提示、可选行动和具体方案，每一项都可以单独点开看。",
      en: "The whole coin area. From top to bottom it holds your coins, the step prompt, the available actions and the concrete options. Tap an item to read about it.",
    },
    teams: {
      zh: "两队概况（整块）。每队列出队员、各项数量和每个兵种的供应堆，每一项都可以单独点开看。",
      en: "Both team summaries. Each team lists its players, their counts and the supply left for every unit type. Tap an item to read about it.",
    },
    log: {
      zh: "本局最近的行动记录，默认折叠。格子用列字母加行号表示，例如 F4。",
      en: "Recent activity of this game, collapsed by default. Spaces are named by column letter and row number, such as F4.",
    },
    hint: {
      zh: "提示。告诉你现在能做什么、当前局面下先做什么，以及这样做的理由。",
      en: "Hint. Shows what you can do now, what to prioritise in this position and why.",
    },
    draft: {
      zh: "征兵。轮流从公共牌池里挑兵种，挑完后才正式开局。",
      en: "Draft. Players take turns picking unit types from the shared pool before the game starts.",
    },
    round: {
      zh: "回合结束后的暂停面板。所有人都点 Next Round 之后才会开始下一回合。",
      en: "Pause panel shown when a round ends. The next round starts only after everyone presses Next Round.",
    },
    next_round: {
      zh: "确认看过当前棋盘，然后进入下一回合。",
      en: "Confirm that you have seen the board and continue to the next round.",
    },
    results: {
      zh: "终局结算。列出每队的控制标记、控制点、场上单位、场上硬币、可循环硬币和供应堆剩余，并标明获胜队伍。",
      en: "Final scoring. Lists each team's markers, locations, units on the board, coins on the board, coins still in play and supply left, and names the winner.",
    },
    confirm_end: {
      zh: "确认终局得分。所有玩家都确认之后，才会出现 Play Again。",
      en: "Confirm the final scores. Play Again appears only after every player has confirmed.",
    },
    play_again: {
      zh: "用同样的设置再开一局，座位不变，硬币重新洗过。",
      en: "Start another game with the same settings and seats, and a freshly shuffled set of coins.",
    },
    prompt: {
      zh: "步骤提示。说明现在轮到谁，以及下一步要点硬币、点行动，还是点棋盘上的高亮目标。",
      en: "Step prompt. Says whose turn it is and whether to tap a coin, an action or a highlighted target on the board next.",
    },
    option: {
      zh: "具体方案。战术和征召会列出每个可选方案，点一个就执行。把鼠标移上去会在棋盘上高亮它涉及的单位和格子。",
      en: "A concrete option. Tactics and Recruit list every choice, and tapping one performs it. Hovering highlights the units and spaces it involves on the board.",
    },
    intent_deploy: {
      zh: "部署（Deploy）。把选中的硬币放到你控制的空控制点上，生成对应单位。侦察兵 Scout（🦅）还可以部署在友军相邻的空格。",
      en: "Deploy. Puts the selected coin on an empty location you control and creates that unit. The Scout (🦅) may also deploy onto an empty space next to a friendly unit.",
    },
    intent_bolster: {
      zh: "增援（Bolster）。把选中的硬币叠到场上同名单位身上。身上的硬币越多，单位越难被打掉。",
      en: "Bolster. Stacks the selected coin on a matching unit already on the board. More coins make the unit harder to remove.",
    },
    intent_move: {
      zh: "移动（Move）。让场上与所选硬币同名的单位移动到相邻的空格。",
      en: "Move. Moves the unit matching the selected coin to an adjacent empty space.",
    },
    intent_attack: {
      zh: "攻击（Attack）。让场上同名单位攻击相邻敌军，从目标身上移除一枚硬币并移出游戏。最后一枚被移除时单位离场。",
      en: "Attack. The matching unit attacks an adjacent enemy and removes one coin from it for the rest of the game. A unit that loses its last coin leaves the board.",
    },
    intent_control: {
      zh: "控制（Control）。在单位脚下的控制点放置己方标记。如果这里有对手的标记，就把它还给对手。",
      en: "Control. Place your team's marker on the unit's location. Return any opposing marker there to its team.",
    },
    intent_tactic: {
      zh: "战术（Tactic）。明置同名硬币，发动该兵种的战术。王家卫队（🦁）的战术要用王室硬币（👑）。",
      en: "Tactic. Spend a matching coin face-up to use a unit's tactic. The Royal Guard (🦁) uses the Royal Coin (👑) instead.",
    },
    intent_defense: {
      zh: "王家卫队 Royal Guard（🦁）的防御选择。决定被攻击时从单位身上移除硬币，还是改为从供应堆移除一枚王家卫队硬币。",
      en: "Royal Guard (🦁) defence choice. Decide whether the attack removes a coin from the unit or one Royal Guard coin from your supply instead.",
    },
    intent_recruit: {
      zh: "征召（Recruit）。暗置这枚硬币，把供应堆里的一枚硬币翻明放进弃牌堆，之后会随洗牌回到布袋。",
      en: "Recruit. Spends this coin face-down and puts one coin from your supply face-up into your discard, so it returns when the discard is reshuffled.",
    },
    intent_initiative: {
      zh: "抢先手（Initiative）。暗置这枚硬币，拿到下一回合的第一个行动。每回合抢先手只能转移一次。",
      en: "Claim Initiative. Spends this coin face-down so you act first next round. Initiative can change hands only once per round.",
    },
    intent_pass: {
      zh: "跳过（Pass）。把这枚硬币暗置进弃牌堆，本回合不再用它行动。",
      en: "Pass. Puts this coin face-down into your discard and ends your action with it.",
    },
    intent_skip: {
      zh: "跳过（Skip）。放弃这次追加行动或奖励行动，继续往下进行。",
      en: "Skip. Declines this follow-up or bonus action and moves on.",
    },
    status_round: {
      zh: "回合数。当前是第几回合，以及本局的回合上限。",
      en: "Round counter. Shows the current round and the round limit for this game.",
    },
    status_turn: {
      zh: "行动方。显示现在轮到谁行动，轮到你时会变成红色。",
      en: "Turn indicator. Shows who acts now, and turns red when it is your turn.",
    },
    status_init: {
      zh: "抢先手。显示谁持有抢先手，也就是下一回合谁先行动。",
      en: "Initiative. Shows who holds the initiative and therefore acts first next round.",
    },
    status_markers: {
      zh: "控制标记进度。这支队伍已经放上场的控制标记数，全部放完即获胜。",
      en: "Control Marker progress. How many markers this team has placed. Placing them all wins the game.",
    },
    team: {
      zh: "队伍。同一队的两名玩家共享胜利。队伍的颜色和符号与棋盘上的圆片、绳圈一致。",
      en: "Team. Both players on a team win together. The team colour and symbol match the discs and rings on the board.",
    },
    player: {
      zh: "玩家概况。显示手牌数、布袋数、场上硬币、明置和暗置弃牌数，以及每个兵种的供应堆剩余。",
      en: "Player summary. Shows hand size, bag size, coins on the board, face-up and face-down discards, and how many coins of each unit type remain in supply.",
    },
  };

  function emptyTargets() {
    return { hex: new Map(), unit: new Map(), buttons: [], focusHexes: new Set(), focusUnits: new Set() };
  }

  function intentOf(action) {
    if (action.type === "resolve") {
      if (action.skip) return "skip";
      if (action.choice) return "defense";
      if (action.to) return "move";
      return (action.maneuver || {}).kind || "skip";
    }
    return action.type;
  }

  function intentsOf(actions) {
    const seen = new Set();
    actions.forEach((action) => seen.add(intentOf(action)));
    const known = ORDER.filter((intent) => seen.has(intent));
    const extra = Array.from(seen).filter((intent) => !ORDER.includes(intent));
    return known.concat(extra);
  }

  function autoIntent(intents) {
    const primary = intents.filter((intent) => PRIMARY.has(intent));
    if (primary.length === 1) return primary[0];
    if (intents.length === 1 && !DIRECT.has(intents[0])) return intents[0];
    return null;
  }

  function collectFocus(action, hexes, units) {
    if (action.type === "resolve" && action.maneuver && action.maneuver.kind === "tactic") {
      collectFocus({ type: "tactic", params: action.maneuver.params }, hexes, units);
      return;
    }
    if (action.type !== "tactic") return;
    const params = action.params || {};
    if (params.kind === "mobilize") units.add(action.unit);
    if (params.target) units.add(params.target);
    if (params.to) hexes.add(params.to);
    if (params.path && params.path.length) hexes.add(params.path[params.path.length - 1]);
  }

  function buildTargets(actions) {
    const targets = emptyTargets();
    actions.forEach((action) => {
      const intent = intentOf(action);
      if (intent === "tactic" || intent === "recruit" || intent === "defense") {
        targets.buttons.push(action);
        collectFocus(action, targets.focusHexes, targets.focusUnits);
        return;
      }
      if (intent === "deploy") {
        targets.hex.set(action.hex, { action: action, kind: "deploy" });
      } else if (intent === "move") {
        const to = action.type === "resolve" ? (action.to || action.maneuver.to) : action.to;
        targets.hex.set(to, { action: action, kind: "move" });
      } else if (intent === "attack") {
        const target = action.type === "resolve" ? action.maneuver.target : action.target;
        targets.unit.set(target, { action: action, kind: "attack" });
      } else if (intent === "bolster") {
        targets.unit.set(action.unit, { action: action, kind: "own" });
      } else if (intent === "control") {
        const target = action.type === "resolve" ? action.maneuver && action.maneuver.kind === "control" ? action.maneuver.unit : null : action.unit;
        const unitId = target || (view && view.pending ? view.pending.unit : null);
        if (unitId) targets.unit.set(unitId, { action: action, kind: "own" });
      } else {
        targets.buttons.push(action);
      }
    });
    return targets;
  }

  let view = null;

  function init() {
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
    if (typeof socket === "undefined") return;
    const byId = (suffix) => document.getElementById(PREFIX + suffix);
    const panel = byId("Panel");
    if (!panel || panel.dataset.initialized) return;
    panel.dataset.initialized = "true";

    let activeRoom = null;
    let botStatus = null;
    let busy = false;
    let busyTimer = null;
    let tipTimer = null;
    let press = null;
    let moved = false;
    let configSignature = null;
    let selectedCoin = null;
    let selectedIntent = null;
    let selectedSource = null;
    let resultsHidden = false;
    let lastVersion = null;
    let currentTargets = emptyTargets();
    let cellByKey = new Map();
    let cellByUnit = new Map();
    let labels = new Map();

    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-wc-explain",
      explanations: explanations,
      root: () => panel.closest(".game-panel") || panel,
      button: byId("ExplainBtn"),
      bypass: ["#" + PREFIX + "HelpBtn", "#" + PREFIX + "ExplainBtn"],
    });
    const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: GAME_ID,
      button: byId("HintBtn"),
      title: { zh: "提示", en: "Hint" },
      render: (language) => hintContent(language),
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    const lang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
    const zh = () => lang() !== "en";
    const sessionReady = () => !(typeof roomSessionReady !== "undefined" && !roomSessionReady);
    const unitInfo = (type) => (view && view.unit_info && view.unit_info[type]) || { name: type, name_zh: type, icon: "•", coins: 0, text_en: "", text_zh: "" };
    const unitName = (type) => (zh() ? unitInfo(type).name_zh : unitInfo(type).name);
    const unitText = (type) => (zh() ? unitInfo(type).text_zh : unitInfo(type).text_en);
    const me = () => (view ? view.players.find((player) => player.player_id === view.you) || null : null);
    const playerOf = (pid) => (view ? view.players.find((player) => player.player_id === pid) || null : null);
    const nameOf = (pid) => (playerOf(pid) || {}).name || "Player";
    const teamOf = (team) => (view ? view.teams.find((entry) => entry.team === team) || null : null);
    const teamName = (team, isZh) => {
      const entry = teamOf(team);
      if (!entry) return "Team " + (team + 1);
      return (isZh === undefined ? zh() : isZh) ? entry.name_zh : entry.name;
    };
    const labelOf = (key) => labels.get(key) || key;
    const cellOfUnit = (uid) => cellByUnit.get(uid) || null;
    const hexOfUnit = (uid) => { const cell = cellOfUnit(uid); return cell ? cell.key : ""; };
    const typeOfUnit = (uid) => { const cell = cellOfUnit(uid); return cell && cell.unit ? cell.unit.type : ""; };
    const shortUnit = (type) => unitInfo(type).icon + " " + unitName(type);

    function indexBoard() {
      cellByKey = new Map();
      cellByUnit = new Map();
      labels = new Map();
      const columns = new Map();
      (view.board || []).forEach((cell) => {
        cellByKey.set(cell.key, cell);
        if (cell.unit) cellByUnit.set(cell.unit.id, cell);
        if (!columns.has(cell.q)) columns.set(cell.q, []);
        columns.get(cell.q).push(cell);
      });
      columns.forEach((cells, q) => {
        cells.sort((a, b) => a.r - b.r);
        cells.forEach((cell, index) => labels.set(cell.key, String.fromCharCode(65 + q) + (index + 1)));
      });
    }

    function isMyTurn() {
      if (!view || !me() || view.game_over) return false;
      if (view.pending) return view.pending.player_id === view.you;
      return view.phase === "play" && view.current_turn === view.you;
    }

    function bonusCoin() {
      if (!view || !view.pending || view.pending.kind !== "bonus_action" || view.pending.player_id !== view.you) return null;
      const legal = view.legal || [];
      if (!legal.length || !legal[0].coin) return null;
      return { id: legal[0].coin, type: view.pending.coin_type || "royal", bonus: true };
    }

    function handCoins() {
      const player = me();
      if (!player) return [];
      const coins = (player.hand || []).map((coin) => ({ id: coin.id, type: coin.type, bonus: false }));
      const bonus = bonusCoin();
      if (bonus) coins.push(bonus);
      return coins;
    }

    function selectedCoinType() {
      const coin = handCoins().find((entry) => entry.id === selectedCoin);
      return coin ? coin.type : "";
    }

    function currentActions() {
      const all = (view && view.legal) || [];
      if (!isMyTurn()) return [];
      if (view.pending && view.pending.kind === "bonus_action") {
        const bonus = bonusCoin();
        return bonus ? all.filter((action) => action.coin === bonus.id) : [];
      }
      if (view.pending) return all.filter((action) => action.type === "resolve");
      return selectedCoin ? all.filter((action) => action.coin === selectedCoin) : [];
    }

    function normalizeSelection() {
      if (!view || !isMyTurn()) {
        selectedCoin = null;
        selectedIntent = null;
        return;
      }
      const coins = handCoins();
      const bonus = coins.find((coin) => coin.bonus);
      if (bonus) selectedCoin = bonus.id;
      else if (view.pending) selectedCoin = null;
      else if (!coins.some((coin) => coin.id === selectedCoin)) selectedCoin = coins.length === 1 ? coins[0].id : null;
      const intents = intentsOf(currentActions());
      if (!selectedIntent || !intents.includes(selectedIntent)) selectedIntent = autoIntent(intents);
    }

    function computeTargets() {
      if (!selectedIntent) return emptyTargets();
      const actions = currentActions().filter((action) => intentOf(action) === selectedIntent);
      if (selectedIntent === "move" || selectedIntent === "attack") {
        const sources = new Set(actions.map((action) => action.unit).filter(Boolean));
        if (sources.size > 1) {
          const targets = buildTargets(actions.filter((action) => action.unit === selectedSource));
          sources.forEach((source) => targets.unit.set(source, { kind: "own", source }));
          return targets;
        }
      }
      return buildTargets(actions);
    }

    function unitTip(cell) {
      const unit = cell.unit;
      const info = unitInfo(unit.type);
      const owner = playerOf(unit.owner);
      const head = info.icon + " " + info.name + (zh() ? "（" + info.name_zh + "）" : "");
      const who = (owner ? owner.name : "") + " · " + teamName(unit.team);
      const coins = zh() ? unit.coins + " 枚硬币" : unit.coins + (unit.coins === 1 ? " coin" : " coins");
      return head + "\n" + who + " · " + coins + "\n" + unitText(unit.type);
    }

    function hexTip(cell) {
      const head = (cell.location ? (zh() ? "控制点 " : "Location ") : (zh() ? "空格 " : "Space ")) + labelOf(cell.key);
      if (!cell.location) return head;
      const holder = cell.control === 0 || cell.control === 1 ? teamName(cell.control) : (zh() ? "无人控制" : "neutral");
      return head + " · " + holder + (zh() ? "\n站在这里的单位可以放控制标记。" : "\nA unit standing here can place a Control Marker.");
    }

    function describeAction(action) {
      if (action.type === "tactic" || (action.type === "resolve" && action.maneuver && action.maneuver.kind === "tactic")) {
        const params = action.type === "tactic" ? action.params : action.maneuver.params;
        if (params.kind === "mobilize") return "Mobilize · " + labelOf(hexOfUnit(action.unit)) + " first";
        if (params.kind === "strike") return "Shoot " + shortUnit(typeOfUnit(params.target)) + " at " + labelOf(hexOfUnit(params.target));
        if (params.kind === "charge") {
          const dest = params.to || (params.path ? params.path[params.path.length - 1] : "");
          return "Charge to " + labelOf(dest) + ", attack " + shortUnit(typeOfUnit(params.target)) + " at " + labelOf(hexOfUnit(params.target));
        }
        if (params.kind === "ride") return "Ride to " + labelOf(params.path[params.path.length - 1]);
        if (params.kind === "royal_move") return "Move to " + labelOf(params.path[params.path.length - 1]);
        if (params.kind === "order_move" || params.kind === "order_attack") {
          const ally = shortUnit(typeOfUnit(params.ally)) + " " + labelOf(hexOfUnit(params.ally));
          if (params.kind === "order_move") return "Order " + ally + " to " + labelOf(params.to);
          return "Order " + ally + " to attack " + shortUnit(typeOfUnit(params.target)) + " " + labelOf(hexOfUnit(params.target));
        }
        return "Tactic";
      }
      if (action.type === "resolve" && action.choice === "unit") return "Lose a coin from the unit";
      if (action.type === "resolve" && action.choice === "supply") return "Lose a coin from the supply";
      if (action.type === "draft_pick") return shortUnit(action.unit);
      return INTENT_LABEL[intentOf(action)] || action.type;
    }

    function focusAttrs(action) {
      const hexes = new Set();
      const units = new Set();
      collectFocus(action, hexes, units);
      let attrs = "";
      const firstHex = Array.from(hexes)[0];
      const firstUnit = Array.from(units)[0];
      if (firstHex) attrs += ' data-wc-focus-hex="' + escape(firstHex) + '"';
      if (firstUnit) attrs += ' data-wc-focus-unit="' + escape(firstUnit) + '"';
      return attrs;
    }

    function promptText(intents) {
      if (busy) return zh() ? "正在发送…" : "Sending…";
      if (!view || view.game_over) return "";
      if (view.phase === "draft") return "";
      if (view.phase === "round_end") return "";
      if (!me()) return zh() ? "你在观战，不能操作。" : "You are watching and cannot act.";
      if (!isMyTurn()) {
        if (view.pending) return zh() ? "等待 " + nameOf(view.pending.player_id) + " 处理后续行动。" : "Waiting for " + nameOf(view.pending.player_id) + " to finish a follow-up.";
        return zh() ? "等待 " + nameOf(view.current_turn) + " 行动。" : "Waiting for " + nameOf(view.current_turn) + ".";
      }
      if (view.pending) {
        const kind = view.pending.kind;
        if (kind === "bonus_action") return zh() ? "战斗牧师的奖励币：现在用它做一个行动。" : "Warrior Priest bonus coin: spend it now on any action.";
        if (kind === "follow_move") return zh() ? "剑士攻击后的追加移动：点一个高亮的格子，或点 Skip 跳过。" : "Swordsman follow-up: tap a highlighted space, or press Skip.";
        if (kind === "berserker_repeat") return zh() ? "狂战士：弃掉一枚硬币再行动一次，或点 Skip 跳过。" : "Berserker: discard one of its coins to act again, or press Skip.";
        if (kind === "free_maneuver") return zh() ? "雇佣兵：选择一次免费行动，或点 Skip 跳过。" : "Mercenary: choose one free maneuver, or press Skip.";
        if (kind === "footman_maneuver") {
          const origin = labelOf(hexOfUnit(view.pending.unit));
          return zh() ? origin + " 的步兵：选择一次行动，或点 Skip 跳过。" : "Footman at " + origin + ": choose one maneuver, or press Skip.";
        }
        if (kind === "defense") return zh() ? "王家卫队被攻击：选择从单位还是供应堆移除一枚硬币。" : "Royal Guard attacked: choose whether to lose a coin from the unit or the supply.";
      }
      if (!selectedCoin) return zh() ? "先点一枚硬币。" : "Pick one of your coins.";
      if (!selectedIntent) return zh() ? "选择这枚硬币要做的行动。" : "Choose what this coin does.";
      if (selectedIntent === "recruit") return zh() ? "点选兵种，征召一枚硬币到明置弃牌堆。" : "Tap a unit to recruit one coin into your face-up discard.";
      if (Array.from(currentTargets.unit.values()).some((target) => target.source)) {
        if (!selectedSource) return zh() ? "先点要行动的步兵。" : "Tap the Footman you want to use.";
        const origin = labelOf(hexOfUnit(selectedSource));
        return zh() ? "为 " + origin + " 的步兵选择目标，或点另一个步兵切换。" : "Choose a target for the Footman at " + origin + " or tap the other Footman to switch.";
      }
      if (currentTargets.hex.size || currentTargets.unit.size) {
        return zh() ? "在棋盘上点一个高亮的目标。" : "Tap a highlighted target on the board.";
      }
      if (intents.length) return zh() ? "从下面的选项里选一个。" : "Pick one of the options below.";
      return "";
    }

    // Explain mode: register one entry per concrete element (coin, unit type,
    // board space, unit on the board, supply chip) so a tap explains that
    // element instead of the whole panel.
    function registerExplanations() {
      if (!view) return;
      const head = (entry, isZh) => (isZh
        ? entry.name_zh + " " + entry.name + "（" + entry.icon + "）"
        : entry.name + " (" + entry.icon + ")");
      const info = view.unit_info || {};
      Object.keys(info).forEach((type) => {
        const entry = info[type];
        const zhHead = head(entry, true);
        const enHead = head(entry, false);
        explanations["unit_" + type] = {
          zh: zhHead + "。每名玩家有 " + entry.coins + " 枚这种硬币。" + entry.text_zh,
          en: enHead + ". Each player has " + entry.coins + (entry.coins === 1 ? " coin" : " coins") + " of this type. " + entry.text_en,
        };
        explanations["coin_" + type] = type === "royal" ? {
          zh: zhHead + "。" + entry.text_zh,
          en: enHead + ". " + entry.text_en,
        } : {
          zh: zhHead + "硬币。打出去可以做三件事：部署一个" + entry.name_zh + "；增援场上已有的" + entry.name_zh + "；或指挥场上的"
            + entry.name_zh + "移动、攻击、控制、发动战术。" + entry.text_zh,
          en: enHead + " coin. Spend it to deploy a " + entry.name + ", to bolster a " + entry.name + " already on the board, or to order a "
            + entry.name + " on the board to move, attack, take control or use its tactic. " + entry.text_en,
        };
        explanations["bonus_" + type] = {
          zh: "战斗牧师 Warrior Priest（🔮）的奖励币：" + zhHead + "硬币，必须现在就用掉。" + entry.text_zh,
          en: "Warrior Priest (🔮) bonus coin: a " + enHead + " coin that must be spent right now. " + entry.text_en,
        };
      });
      (view.players || []).forEach((player) => {
        const supply = player.supply || {};
        (player.units || []).forEach((type) => {
          const entry = unitInfo(type);
          const left = supply[type] !== undefined ? supply[type] : 0;
          explanations["supply_" + player.player_id + "_" + type] = {
            zh: head(entry, true) + "供应堆，还剩 " + left + " 枚。征召时从这里拿一枚翻明放进弃牌堆。" + entry.text_zh,
            en: head(entry, false) + " supply: " + left + " left. Recruit takes one coin from here and puts it face-up into your discard. " + entry.text_en,
          };
        });
      });
      const coinType = selectedCoinType();
      (view.board || []).forEach((cell) => {
        const label = labelOf(cell.key);
        const hexTarget = currentTargets.hex.get(cell.key);
        let zhNote = "";
        let enNote = "";
        if (hexTarget) {
          zhNote = hexTarget.kind === "deploy" ? "现在点它会把所选硬币部署到这里。" : "现在点它会把所选单位移动到这里。";
          enNote = hexTarget.kind === "deploy" ? " Tapping it now deploys the selected coin here." : " Tapping it now moves the selected unit here.";
        } else if (currentTargets.focusHexes.has(cell.key)) {
          zhNote = "它是当前所选方案会用到的格子。";
          enNote = " It is a space used by the option you are looking at.";
        }
        const controlled = cell.control === 0 || cell.control === 1;
        const where = (isZh) => (isZh ? (cell.location ? "控制点 " : "空格 ") : (cell.location ? "Location " : "Space ")) + label;
        explanations["cell_" + cell.key] = cell.location ? {
          zh: where(true) + "，控制点，" + (controlled ? "目前由" + teamName(cell.control, true) + "控制。" : "目前无人控制。")
            + "站在这里的单位可以用控制行动放上控制标记。" + zhNote,
          en: where(false) + ", a location, "
            + (controlled ? "currently controlled by " + teamName(cell.control, false) + ". " : "currently uncontrolled. ")
            + "A unit standing here can place a Control Marker." + enNote,
        } : {
          zh: where(true) + "，普通地形，可以部署或移动到这里。" + zhNote,
          en: where(false) + ", open ground that a unit can be deployed or moved onto." + enNote,
        };
        if (!cell.unit) return;
        const unit = cell.unit;
        const entry = unitInfo(unit.type);
        const owner = playerOf(unit.owner);
        const ownerName = owner ? owner.name : "";
        const unitTarget = currentTargets.unit.get(unit.id);
        let zhUnit = "";
        let enUnit = "";
        if (unitTarget && unitTarget.source) {
          zhUnit = "点它选定这个步兵，再点移动或攻击的目标。";
          enUnit = " Tap to select this Footman, then choose its destination or attack target.";
        } else if (unitTarget) {
          zhUnit = unitTarget.kind === "attack" ? "现在点它会用所选单位攻击它。" : "现在点它会对它执行增援或控制。";
          enUnit = unitTarget.kind === "attack" ? " Tapping it now attacks it with the selected unit." : " Tapping it now bolsters it or takes control with it.";
        } else if (coinType && unit.type === coinType && unit.owner === view.you) {
          zhUnit = "它由你手里的同名硬币指挥。";
          enUnit = " It is ordered by the matching coin in your hand.";
        }
        explanations["unit_" + unit.id] = {
          zh: head(entry, true) + "，在 " + label + "，属于" + teamName(unit.team, true) + "的 " + ownerName + "，身上有 " + unit.coins
            + " 枚硬币。" + entry.text_zh + zhUnit,
          en: head(entry, false) + " at " + label + ", " + unit.coins + (unit.coins === 1 ? " coin" : " coins") + ", " + ownerName + " ("
            + teamName(unit.team, false) + "). " + entry.text_en + enUnit,
        };
      });
    }

    function coinMarkup(coin, enabled) {
      const info = unitInfo(coin.type);
      const tip = info.icon + " " + info.name + (zh() ? "（" + info.name_zh + "）" : "") + "\n"
        + (coin.bonus ? (zh() ? "战斗牧师奖励币，必须立即使用。" : "Warrior Priest bonus coin. Spend it now.") : unitText(coin.type));
      const classes = [CLASS + "-coin"];
      if (coin.id === selectedCoin) classes.push("is-selected");
      if (coin.bonus) classes.push("is-bonus");
      const tag = enabled ? "button" : "span";
      const explainKey = (coin.bonus ? "bonus_" : "coin_") + coin.type;
      return "<" + tag + ' class="' + classes.join(" ") + '" data-wc-coin="' + escape(coin.id) + '" ' + ATTR + '="'
        + escape(explainKey) + '" ' + TIP + '="' + escape(tip) + '"' + (enabled ? ' type="button"' : "") + '><span class="' + CLASS + '-coin-icon">'
        + escape(info.icon) + '</span><span class="' + CLASS + '-coin-name">' + escape(unitName(coin.type))
        + "</span></" + tag + ">";
    }

    function chipMarkup(intent) {
      const classes = [CLASS + "-chip"];
      if (intent === "initiative" || intent === "recruit" || intent === "pass") classes.push("is-face");
      if (intent === "pass" || intent === "skip") classes.push("is-pass");
      if (intent === selectedIntent) classes.push("is-selected");
      return '<button type="button" class="' + classes.join(" ") + '" data-wc-intent="' + escape(intent) + '" '
        + ATTR + '="intent_' + escape(intent) + '">' + escape(INTENT_LABEL[intent] || intent) + "</button>";
    }

    function unitCardContent(type, countLabel) {
      return '<span class="wc-draft-head"><span>' + escape(unitInfo(type).icon) + "</span><span>"
        + escape(unitName(type)) + "</span><small>" + escape(countLabel) + "</small></span>"
        + '<span class="wc-draft-text">' + escape(unitText(type)) + "</span>";
    }

    function renderCoins() {
      const box = byId("Coins");
      if (!box || !view) return;
      const player = me();
      if (!player) {
        box.innerHTML = '<p class="' + CLASS + '-note">' + escape(zh() ? "你在观战。" : "You are watching this game.") + "</p>";
        return;
      }
      const coins = handCoins();
      const myTurn = isMyTurn() && !busy && sessionReady();
      const intents = intentsOf(currentActions());
      const out = [];
      out.push('<h3 class="' + CLASS + '-caption"><span>' + escape(zh() ? "你的硬币" : "Your coins") + "</span><span>"
        + coins.length + escape(zh() ? " 枚在手" : " in hand") + "</span></h3>");
      out.push('<div class="' + CLASS + '-coin-row">' + coins.map((coin) => coinMarkup(coin, myTurn && (!view.pending || coin.bonus))).join("") + "</div>");
      if (!coins.length) out.push('<p class="' + CLASS + '-note">' + escape(zh() ? "手里没有硬币。" : "No coins in hand.") + "</p>");
      const prompt = promptText(intents);
      if (prompt) out.push('<p class="' + CLASS + '-prompt" role="status" ' + ATTR + '="prompt">' + escape(prompt) + "</p>");
      if (myTurn && intents.length) {
        out.push('<div class="' + CLASS + '-intents">' + intents.map(chipMarkup).join("") + "</div>");
      }
      if (myTurn && selectedIntent === "recruit") {
        out.push('<div class="wc-recruits">' + currentTargets.buttons.map((action, index) => {
          const type = action.recruit;
          const left = player.supply[type];
          return '<button type="button" class="wc-option wc-recruit" data-wc-option="' + index + '" ' + ATTR + '="'
            + escape("supply_" + player.player_id + "_" + type) + '">'
            + unitCardContent(type, zh() ? "剩 " + left + " 枚" : left + " left") + "</button>";
        }).join("") + "</div>");
      } else if (myTurn && currentTargets.buttons.length) {
        out.push('<div class="' + CLASS + '-options">' + currentTargets.buttons.map((action, index) =>
          '<button type="button" class="' + CLASS + '-option" data-wc-option="' + index + '" ' + ATTR + '="option"'
          + focusAttrs(action) + ">" + escape(describeAction(action)) + "</button>").join("") + "</div>");
      }
      box.innerHTML = out.join("");
    }

    function renderStatus() {
      const box = byId("Status");
      if (!box || !view) return;
      const out = [];
      out.push("<strong " + ATTR + '="status_round">' + escape("Round " + view.round + " / " + view.max_rounds) + "</strong>");
      let turn = "";
      let mine = false;
      if (view.game_over) turn = "Game over";
      else if (view.phase === "draft") {
        const picker = view.draft ? view.draft.order[view.draft.index] : null;
        turn = picker === view.you ? "Your draft pick" : "Draft: " + nameOf(picker);
        mine = picker === view.you;
      } else if (view.phase === "round_end") turn = "Round complete";
      else if (isMyTurn()) { turn = "Your turn"; mine = true; }
      else if (botStatus && botStatus.running && botStatus.player_id) turn = nameOf(botStatus.player_id) + " is thinking";
      else turn = "Waiting for " + nameOf(view.current_turn);
      out.push('<span class="' + CLASS + '-status-turn' + (mine ? " is-me" : "") + '" ' + ATTR + '="status_turn">' + escape(turn) + "</span>");
      out.push("<span " + ATTR + '="status_init">' + escape("Initiative: " + nameOf(view.initiative)) + "</span>");
      const score = view.teams.map((team) => '<span ' + ATTR + '="status_markers" data-wc-tip="' + escape(teamName(team.team)) + '"><i class="'
        + CLASS + '-glyph" style="--wc-team:' + TEAM_STYLE[team.team].fill + '">' + TEAM_STYLE[team.team].glyph
        + "</i>" + escape(team.name) + " " + team.markers_on_board + "/" + team.markers_total + "</span>").join("");
      out.push('<span class="' + CLASS + '-status-score">' + score + "</span>");
      box.innerHTML = out.join("");
    }

    // SVG text whose origin is computed from the glyph's measured ink box, so
    // the drawing lands exactly on (cx, cy).
    function glyphText(cls, text, family, weight, target, mode, cx, cy) {
      const layout = inkLayout(String(text), family, weight, target, mode);
      return '<text class="' + CLASS + "-" + cls + '" x="' + fmt(cx + layout.dx) + '" y="' + fmt(cy + layout.dy)
        + '" font-size="' + layout.size.toFixed(4) + '" font-family="' + escape(family) + '">' + escape(text) + "</text>";
    }

    function unitMarkup(cell, center, unitTarget, coinType, focused) {
      const unit = cell.unit;
      const info = unitInfo(unit.type);
      const style = TEAM_STYLE[unit.team] || TEAM_STYLE[0];
      const classes = [CLASS + "-unit", CLASS + "-team-" + unit.team];
      const source = selectedSource || (view.pending && view.pending.unit);
      if (source ? unit.id === source : coinType && unit.type === coinType && unit.owner === view.you) classes.push("is-match");
      const out = [];
      out.push('<g class="' + classes.join(" ") + '" data-wc-unit="' + escape(unit.id) + '" ' + ATTR + '="unit_' + escape(unit.id)
        + '" ' + TIP + '="' + escape(unitTip(cell)) + '">');
      if (unitTarget) {
        out.push('<circle class="' + CLASS + '-target wc-t-' + unitTarget.kind + '" cx="' + fmt(center.x) + '" cy="'
          + fmt(center.y) + '" r="0.8"/>');
      } else if (focused) {
        out.push('<circle class="' + CLASS + '-target wc-t-focus" cx="' + fmt(center.x) + '" cy="' + fmt(center.y)
          + '" r="0.8"/>');
      }
      out.push('<circle class="' + CLASS + '-unit-disc" cx="' + fmt(center.x) + '" cy="' + fmt(center.y) + '" r="0.56"/>');
      out.push(glyphText("unit-icon", info.icon, ICON_FONT, "400", ICON_INK, "fit", center.x, center.y));
      const markX = center.x - BADGE_OFFSET;
      const markY = center.y - BADGE_OFFSET;
      out.push('<circle class="' + CLASS + '-team-mark-bg" cx="' + fmt(markX) + '" cy="' + fmt(markY) + '" r="' + TEAM_MARK_R + '"/>');
      out.push(glyphText("team-mark", style.glyph, uiFont(), "800", TEAM_MARK_INK, "fit", markX, markY));
      const badgeX = center.x + BADGE_OFFSET;
      const badgeY = center.y + BADGE_OFFSET;
      out.push('<circle class="' + CLASS + '-coin-badge" cx="' + fmt(badgeX) + '" cy="' + fmt(badgeY) + '" r="' + COIN_BADGE_R + '"/>');
      out.push(glyphText("coin-count", String(unit.coins), uiFont(), "800", COIN_COUNT_INK, "height", badgeX, badgeY));
      out.push("</g>");
      return out.join("");
    }

    function renderBoard() {
      const svg = byId("Board");
      if (!svg || !view || !view.board) return;
      const cells = view.board;
      if (!cells.length) {
        svg.innerHTML = "";
        return;
      }
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      const centers = new Map();
      cells.forEach((cell) => {
        const x = 1.5 * cell.q;
        const y = SQRT3 * (cell.r + cell.q / 2);
        centers.set(cell.key, { x: x, y: y });
        minX = Math.min(minX, x - 1);
        maxX = Math.max(maxX, x + 1);
        minY = Math.min(minY, y - SQRT3 / 2);
        maxY = Math.max(maxY, y + SQRT3 / 2);
      });
      const pad = 0.12;
      svg.setAttribute("viewBox", [minX - pad, minY - pad, maxX - minX + 2 * pad, maxY - minY + 2 * pad].map(fmt).join(" "));
      const targets = currentTargets;
      const coinType = selectedCoinType();
      const out = [];
      cells.forEach((cell) => {
        const center = centers.get(cell.key);
        const hexTarget = targets.hex.get(cell.key);
        const unitTarget = cell.unit ? targets.unit.get(cell.unit.id) : null;
        const focused = targets.focusHexes.has(cell.key) || (cell.unit && targets.focusUnits.has(cell.unit.id));
        const classes = [CLASS + "-hex"];
        if (cell.location) classes.push("wc-loc");
        if (cell.control === 0 || cell.control === 1) classes.push("wc-own-" + cell.control);
        if (hexTarget || unitTarget || focused || (cell.unit && view.pending && cell.unit.id === view.pending.unit)) classes.push("is-target");
        out.push('<g class="' + classes.join(" ") + '" data-wc-hex="' + escape(cell.key) + '" ' + TIP + '="'
          + escape(hexTip(cell)) + '">');
        out.push('<polygon class="' + CLASS + '-hex-shape" points="' + hexPoints(center.x, center.y, 0.97) + '"/>');
        if (cell.location) {
          out.push('<circle class="' + CLASS + '-ctrl-ring" cx="' + fmt(center.x) + '" cy="' + fmt(center.y) + '" r="0.8"/>');
        }
        if (hexTarget) {
          out.push('<polygon class="' + CLASS + '-target wc-t-' + hexTarget.kind + '" points="'
            + hexPoints(center.x, center.y, 0.82) + '"/>');
        } else if (focused && !unitTarget) {
          out.push('<polygon class="' + CLASS + '-target wc-t-focus" points="' + hexPoints(center.x, center.y, 0.82) + '"/>');
        }
        if (cell.unit) {
          out.push(unitMarkup(cell, center, unitTarget, coinType, focused));
        } else {
          // Circular explain target: square bounding boxes of neighbouring
          // hexes overlap at the corners, circles of this radius do not.
          out.push('<circle class="' + CLASS + '-explain-hit" cx="' + fmt(center.x) + '" cy="' + fmt(center.y)
            + '" r="0.72" ' + ATTR + '="cell_' + escape(cell.key) + '"/>');
        }
        // Labels sit inside rings and target outlines instead of crossing them.
        const inset = cell.location || hexTarget || unitTarget || focused;
        const labelY = inset ? (cell.unit ? 0.655 : 0.56) : 0.74;
        out.push('<text class="' + CLASS + '-hex-label' + (inset && cell.unit ? " is-compact" : "") + '" x="' + fmt(center.x)
          + '" y="' + fmt(center.y + labelY) + '">' + escape(labelOf(cell.key)) + "</text>");
        out.push("</g>");
      });
      svg.innerHTML = out.join("");
    }

    function renderPlayer(player) {
      const tags = [];
      if (player.player_id === view.you) tags.push("<em>You</em>");
      if (player.is_bot) tags.push("<em>Bot</em>");
      if (view.initiative === player.player_id) tags.push("<em>Initiative</em>");
      const active = !view.game_over && view.current_turn === player.player_id;
      const stats = [
        (zh() ? "手牌 " : "Hand ") + player.hand_count,
        (zh() ? "布袋 " : "Bag ") + player.bag_count,
        (zh() ? "场上硬币 " : "On board ") + player.coins_on_board,
        (zh() ? "明置弃牌 " : "Face-up ") + (player.discard_up || []).length,
        (zh() ? "暗置弃牌 " : "Face-down ") + player.discard_down_count,
      ];
      const units = (player.units || []).map((type) => {
        const info = unitInfo(type);
        const left = player.supply && player.supply[type] !== undefined ? player.supply[type] : 0;
        const tip = info.icon + " " + info.name + (zh() ? "（" + info.name_zh + "）" : "") + " · "
          + (zh() ? "供应堆剩 " + left + " 枚" : left + " left in supply") + "\n" + unitText(type);
        return '<span class="' + CLASS + '-unit-chip" ' + ATTR + '="supply_' + escape(player.player_id) + "_" + escape(type)
          + '" ' + TIP + '="' + escape(tip) + '">' + escape(info.icon) + " "
          + escape(unitName(type)) + " <b>" + left + "</b></span>";
      }).join("");
      return '<div class="' + CLASS + '-player' + (active ? " is-active" : "") + '" ' + ATTR + '="player">'
        + '<div class="' + CLASS + '-player-head"><strong>' + escape(player.name) + "</strong>" + tags.join("") + "</div>"
        + '<div class="' + CLASS + '-player-stats">' + stats.map((item) => "<span>" + escape(item) + "</span>").join("") + "</div>"
        + '<div class="' + CLASS + '-player-units">' + units + "</div></div>";
    }

    function renderTeams() {
      const box = byId("Teams");
      if (!box || !view) return;
      box.innerHTML = view.teams.map((team) => {
        const style = TEAM_STYLE[team.team];
        const members = view.players.filter((player) => team.members.includes(player.player_id));
        return '<section class="' + CLASS + '-team ' + CLASS + '-team-' + team.team + '">'
          + '<h3 class="' + CLASS + '-caption" ' + ATTR + '="team"><span><i class="' + CLASS + '-glyph" style="--wc-team:' + style.fill + '">'
          + style.glyph + "</i>" + escape(teamName(team.team)) + "</span><span>" + team.markers_on_board + " / "
          + team.markers_total + (zh() ? " 枚标记" : " markers") + "</span></h3>"
          + members.map(renderPlayer).join("") + "</section>";
      }).join("");
    }

    function humanize(message) {
      return String(message || "").replace(/\b(\d{1,2}),(\d{1,2})\b/g, (match, q, r) => labels.get(q + "," + r) || match);
    }

    function renderLog() {
      const box = byId("LogList");
      if (!box || !view) return;
      box.innerHTML = (view.activity || []).slice().reverse().map((entry) =>
        "<li><b>R" + entry.round + "</b> " + escape(humanize(entry.message)) + "</li>").join("");
    }

    function renderDraft() {
      const draft = view.draft;
      if (!draft) return "";
      const picker = draft.order[draft.index];
      const mine = picker === view.you;
      const legal = new Set((view.legal || []).filter((action) => action.type === "draft_pick").map((action) => action.unit));
      const out = ['<section class="' + CLASS + '-card" ' + ATTR + '="draft">'];
      out.push("<h3>" + escape(zh() ? "征兵：轮流挑选兵种" : "Draft: take turns picking units") + "</h3>");
      out.push("<p>" + escape(mine
        ? (zh() ? "轮到你，点一张兵种牌。" : "Your pick: tap a unit card.")
        : (zh() ? "等待 " + nameOf(picker) + " 挑选。" : "Waiting for " + nameOf(picker) + " to pick.")) + "</p>");
      out.push('<div class="' + CLASS + '-draft-grid">');
      draft.pool.forEach((type) => {
        const info = unitInfo(type);
        out.push('<button type="button" class="' + CLASS + '-draft-card" data-wc-pick="' + escape(type) + '" '
          + ATTR + '="unit_' + escape(type) + '"'
          + (mine && legal.has(type) && !busy ? "" : " disabled") + ">");
        out.push(unitCardContent(type, info.coins + (zh() ? " 枚硬币" : " coins")));
        out.push("</button>");
      });
      out.push("</div>");
      const separator = zh() ? "、" : ", ";
      const picks = view.players.map((player) => {
        const list = (draft.picks[player.player_id] || []).map(shortUnit).join(separator);
        return "<span><b>" + escape(player.name) + "</b>: " + escape(list || (zh() ? "还没选" : "none yet")) + "</span>";
      }).join("");
      out.push('<div class="' + CLASS + '-draft-picks">' + picks + "</div>");
      out.push("</section>");
      return out.join("");
    }

    function renderRoundEnd() {
      const ready = view.round_ready || [];
      const mine = ready.includes(view.you);
      const waiting = view.players.filter((player) => !ready.includes(player.player_id)).map((player) => player.name);
      const canReady = (view.legal_actions || []).includes("next_round") && !busy && sessionReady();
      const markers = view.teams.map((team) => escape(teamName(team.team)) + " " + team.markers_on_board + "/"
        + team.markers_total).join(" · ");
      let out = '<section class="' + CLASS + '-card" ' + ATTR + '="round">';
      out += "<h3>" + escape("Round " + view.round + " complete") + "</h3>";
      out += "<p>" + escape(zh() ? "场上控制标记：" : "Control Markers on the board: ") + markers + "</p>";
      out += "<p>" + escape(zh() ? "下一回合由 " + nameOf(view.initiative) + " 先行动。" : "Next round starts with " + nameOf(view.initiative) + ".") + "</p>";
      out += '<div class="' + CLASS + '-card-actions">';
      out += '<button type="button" class="' + CLASS + '-btn primary" data-wc-action="next_round" ' + ATTR + '="next_round"'
        + (canReady && !mine ? "" : " disabled") + ">"
        + escape(mine ? (waiting.length ? "Waiting for " + waiting.join(", ") : "Waiting") : "Next Round") + "</button>";
      out += "</div></section>";
      return out;
    }

    function renderResults() {
      const result = view.result || { teams: [] };
      const confirmed = view.confirmed || [];
      const allConfirmed = view.players.every((player) => confirmed.includes(player.player_id));
      const mine = confirmed.includes(view.you);
      const waiting = view.players.filter((player) => !confirmed.includes(player.player_id)).map((player) => player.name);
      const tiedMarkers = result.teams[0].markers_on_board === result.teams[1].markers_on_board;
      const tiebreak = view.winner_team == null
        ? (zh() ? "控制标记和场上硬币均相同" : "Equal markers and coins on board")
        : (zh() ? "控制标记相同，场上硬币更多" : "Equal markers, more coins on board");
      const comparison = tiedMarkers ? tiebreak : (zh() ? "控制标记更多" : "More Control Markers");
      const reasons = {
        all_markers_placed: zh() ? "放完了全部控制标记" : "placed all Control Markers",
        round_limit: (zh() ? "达到回合上限：" : "Round limit: ") + comparison,
        no_coins: (zh() ? "硬币用尽：" : "No coins left: ") + comparison,
      };
      const winner = view.winner_team === null || view.winner_team === undefined
        ? (zh() ? "平局" : "Draw")
        : teamName(view.winner_team) + (zh() ? " 获胜" : " win");
      const out = ['<section class="' + CLASS + '-card" ' + ATTR + '="results">'];
      out.push("<h3>" + escape(zh() ? "终局：" + winner : "Game over: " + winner) + "</h3>");
      out.push("<p>" + escape((reasons[view.result_reason] || "") + " · " + (zh() ? "第 " + view.round + " 回合" : "Round " + view.round)) + "</p>");
      if (!resultsHidden) {
        out.push('<table class="' + CLASS + '-results-table"><thead><tr>'
          + "<th>" + escape(zh() ? "队伍" : "Team") + "</th>"
          + "<th>" + escape(zh() ? "控制标记" : "Markers") + "</th>"
          + "<th>" + escape(zh() ? "控制点" : "Locations") + "</th>"
          + "<th>" + escape(zh() ? "场上单位" : "Units") + "</th>"
          + "<th>" + escape(zh() ? "场上硬币" : "Coins on board") + "</th>"
          + "<th>" + escape(zh() ? "可循环硬币" : "Coins in play") + "</th>"
          + "<th>" + escape(zh() ? "供应堆" : "Supply") + "</th></tr></thead><tbody>");
        result.teams.forEach((team) => {
          const style = TEAM_STYLE[team.team];
          const won = view.winner_team === team.team;
          out.push('<tr class="' + (won ? "is-win" : "") + '"><td class="' + (won ? "is-win" : "") + '"><i class="'
            + CLASS + '-glyph" style="--wc-team:' + style.fill + '">' + style.glyph + "</i>"
            + escape(teamName(team.team)) + "</td><td>" + team.markers_on_board + " / " + team.markers_total
            + "</td><td>" + escape((team.locations || []).map(labelOf).join(", ") || "-") + "</td><td>"
            + team.units_on_board + "</td><td>" + team.coins_on_board + "</td><td>" + team.coins_available
            + "</td><td>" + team.supply_left + "</td></tr>");
        });
        out.push("</tbody></table>");
      }
      out.push('<div class="' + CLASS + '-card-actions">');
      const canConfirm = (view.legal_actions || []).includes("confirm_end") && !busy && sessionReady();
      if (!mine && !allConfirmed) {
        out.push('<button type="button" class="' + CLASS + '-btn primary" data-wc-action="confirm_end" ' + ATTR
          + '="confirm_end"' + (canConfirm ? "" : " disabled") + ">"
          + escape(zh() ? "确认终局得分" : "Confirm final scores") + "</button>");
      }
      if (allConfirmed) {
        out.push('<button type="button" class="' + CLASS + '-btn primary" data-wc-action="play_again" ' + ATTR
          + '="play_again"' + (busy ? " disabled" : "") + ">" + escape("Play Again") + "</button>");
      } else if (mine && waiting.length) {
        out.push("<span>" + escape(zh() ? "已确认，等待 " + waiting.join("、") : "Confirmed. Waiting for " + waiting.join(", ")) + "</span>");
      }
      out.push('<button type="button" class="' + CLASS + '-btn" data-wc-action="toggle_results">'
        + escape(resultsHidden ? (zh() ? "显示结算表" : "Show scores") : (zh() ? "收起结算表" : "Hide scores")) + "</button>");
      out.push("</div></section>");
      return out.join("");
    }

    function renderPhase() {
      const box = byId("Phase");
      const table = byId("Table");
      if (!box || !view) return;
      const drafting = view.phase === "draft";
      if (table) table.classList.toggle("is-drafting", drafting);
      let html = "";
      if (view.game_over) html = renderResults();
      else if (drafting) html = renderDraft();
      else if (view.phase === "round_end") html = renderRoundEnd();
      box.innerHTML = html;
      box.classList.toggle("hidden", !html);
    }

    function render() {
      if (!view) return;
      indexBoard();
      normalizeSelection();
      currentTargets = computeTargets();
      registerExplanations();
      renderStatus();
      renderPhase();
      renderBoard();
      renderCoins();
      renderTeams();
      renderLog();
      explain.refresh();
      hintWidget.refresh();
    }

    function hideTip() {
      clearTimeout(tipTimer);
      const tip = byId("Tip");
      if (tip) tip.classList.add("hidden");
    }

    function showTip(node, sticky) {
      const tip = byId("Tip");
      if (!tip || !node) return;
      const text = node.getAttribute(TIP);
      if (!text) return;
      clearTimeout(tipTimer);
      tip.textContent = text;
      tip.style.whiteSpace = "pre-line";
      tip.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      const box = tip.getBoundingClientRect();
      let left = rect.left + rect.width / 2 - box.width / 2;
      left = Math.max(10, Math.min(window.innerWidth - box.width - 10, left));
      let top = rect.top - box.height - 8;
      if (top < 10) top = Math.min(Math.max(10, window.innerHeight - box.height - 10), rect.bottom + 8);
      tip.style.left = Math.round(left) + "px";
      tip.style.top = Math.round(top) + "px";
      if (sticky) tipTimer = setTimeout(hideTip, 3000);
    }

    function sameAction(a, b) {
      return JSON.stringify(a) === JSON.stringify(b);
    }

    function send(action) {
      if (!view || busy || !sessionReady()) return;
      const match = (view.legal || []).find((candidate) => sameAction(candidate, action));
      if (!match) return;
      busy = true;
      if (typeof window.sendAction === "function") window.sendAction(match);
      else socket.emit("game:action", { room_id: activeRoom, action: match });
      selectedIntent = null;
      render();
      clearTimeout(busyTimer);
      busyTimer = setTimeout(() => { busy = false; render(); }, 6000);
    }

    function selectCoin(coinId) {
      if (!isMyTurn() || busy) return;
      selectedCoin = coinId;
      selectedSource = null;
      selectedIntent = autoIntent(intentsOf(currentActions()));
      render();
    }

    function chooseIntent(intent) {
      if (!isMyTurn() || busy) return;
      selectedIntent = intent;
      selectedSource = null;
      const subset = currentActions().filter((action) => intentOf(action) === intent);
      if (subset.length === 1 && (DIRECT.has(intent) || intent === "control" || intent === "bolster")) {
        send(subset[0]);
        return;
      }
      render();
    }

    function setFocus(hexKey, unitId) {
      const svg = byId("Board");
      if (!svg) return;
      svg.querySelectorAll(".is-focus").forEach((node) => node.classList.remove("is-focus"));
      if (hexKey) {
        const node = svg.querySelector('[data-wc-hex="' + hexKey + '"]');
        if (node) node.classList.add("is-focus");
      }
      if (unitId) {
        const node = svg.querySelector('[data-wc-unit="' + unitId + '"]');
        if (node) node.classList.add("is-focus");
      }
    }

    function handleBoardClick(target) {
      const unitNode = target.closest("[data-wc-unit]");
      const hexNode = target.closest("[data-wc-hex]");
      if (unitNode && currentTargets.unit.has(unitNode.dataset.wcUnit)) {
        hideTip();
        const choice = currentTargets.unit.get(unitNode.dataset.wcUnit);
        if (choice.source) {
          selectedSource = choice.source;
          render();
        } else send(choice.action);
        return;
      }
      if (hexNode && currentTargets.hex.has(hexNode.dataset.wcHex)) {
        send(currentTargets.hex.get(hexNode.dataset.wcHex).action);
        return;
      }
      const tipNode = target.closest("[" + TIP + "]");
      if (tipNode) showTip(tipNode, true);
    }

    function handleAction(name) {
      if (name === "next_round") send({ type: "next_round" });
      else if (name === "confirm_end") send({ type: "confirm_end" });
      else if (name === "toggle_results") { resultsHidden = !resultsHidden; render(); }
      else if (name === "play_again") {
        if (busy || !sessionReady()) return;
        busy = true;
        socket.emit("room:start", { room_id: activeRoom });
        render();
        clearTimeout(busyTimer);
        busyTimer = setTimeout(() => { busy = false; render(); }, 8000);
      }
    }

    panel.addEventListener("pointerdown", (event) => { press = { x: event.clientX, y: event.clientY }; moved = false; });
    panel.addEventListener("pointermove", (event) => {
      if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) moved = true;
    });
    panel.addEventListener("pointercancel", () => { moved = true; press = null; });
    panel.addEventListener("click", (event) => {
      if (moved) { moved = false; return; }
      const target = event.target;
      const coin = target.closest("[data-wc-coin]");
      if (coin && coin.tagName === "BUTTON" && !coin.disabled) { selectCoin(coin.dataset.wcCoin); return; }
      const chip = target.closest("[data-wc-intent]");
      if (chip && !chip.disabled) { chooseIntent(chip.dataset.wcIntent); return; }
      const option = target.closest("[data-wc-option]");
      if (option && !option.disabled) {
        const action = currentTargets.buttons[Number(option.dataset.wcOption)];
        if (action) send(action);
        return;
      }
      const button = target.closest("[data-wc-action]");
      if (button && !button.disabled) { handleAction(button.dataset.wcAction); return; }
      const pick = target.closest("[data-wc-pick]");
      if (pick && !pick.disabled) { send({ type: "draft_pick", unit: pick.dataset.wcPick }); return; }
      if (target.closest("#" + PREFIX + "Board")) { handleBoardClick(target); return; }
      const tipNode = target.closest("[" + TIP + "]");
      if (tipNode && !tipNode.closest("button")) { showTip(tipNode, true); return; }
      if (selectedCoin || selectedIntent) {
        selectedCoin = null;
        selectedIntent = null;
        selectedSource = null;
        render();
      }
    });
    panel.addEventListener("pointerover", (event) => {
      if (event.pointerType !== "mouse") return;
      const option = event.target.closest("[data-wc-option]");
      if (option) setFocus(option.dataset.wcFocusHex || "", option.dataset.wcFocusUnit || "");
      if (event.target.closest(".wc-hex.is-target")) return;
      const node = event.target.closest("[" + TIP + "]");
      if (node && !node.closest("button")) showTip(node, false);
    });
    panel.addEventListener("pointerout", (event) => {
      if (event.target.closest("[" + TIP + "]")) hideTip();
      if (event.target.closest("[data-wc-option]")) setFocus("", "");
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      hideTip();
      if (selectedCoin || selectedIntent) {
        selectedCoin = null;
        selectedIntent = null;
        selectedSource = null;
        render();
      }
    });
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", hideTip);

    function nearestOpenLocation(hexKey, team) {
      const origin = cellByKey.get(hexKey);
      if (!origin) return 99;
      let best = 99;
      (view.board || []).forEach((cell) => {
        if (!cell.location || cell.control === team) return;
        best = Math.min(best, hexDistance(origin, cell));
      });
      return best;
    }

    function hintSection(title, body) {
      return '<section class="obg-help-section"><h3>' + escape(title) + "</h3>" + body + "</section>";
    }

    function hintContent(language) {
      const isZh = language !== "en";
      const text = (zhText, enText) => (isZh ? zhText : enText);
      if (!view) {
        return hintSection(text("现在可以做什么", "What you can do now"),
          "<p>" + escape(text("游戏还没开始。准备好之后在 Room Control 里点 Start。",
            "The game has not started. Ready up, then press Start in Room Control.")) + "</p>");
      }
      const player = me();
      const blocks = [];
      const myTurn = isMyTurn();
      let now = "";
      if (view.game_over) {
        now = text("本局已结束。确认终局得分后点 Play Again 再来一局。",
          "The game is over. Confirm the final scores, then press Play Again.");
      } else if (view.phase === "draft") {
        now = myTurn ? text("轮到你征兵，点一张兵种牌。", "It is your draft pick: tap a unit card.")
          : text("等待其他玩家征兵。", "Waiting for another player to draft.");
      } else if (view.phase === "round_end") {
        now = text("本回合结束。所有人都点 Next Round 之后才继续。",
          "The round is over. It continues once everyone presses Next Round.");
      } else if (!player) {
        now = text("你在观战，不能操作。", "You are watching and cannot act.");
      } else if (!myTurn) {
        now = text("现在轮到 " + nameOf(view.current_turn) + "，等他行动完。",
          "It is " + nameOf(view.current_turn) + "'s turn. Wait for them to finish.");
      } else if (view.pending) {
        now = promptText(intentsOf(currentActions()));
      } else {
        const intents = intentsOf(view.legal || []).map((intent) => INTENT_LABEL[intent] || intent);
        now = text("选一枚硬币，可以做的行动有：", "Pick a coin. The actions available are: ")
          + intents.join(text("、", ", ")) + ".";
      }
      blocks.push(hintSection(text("现在可以做什么", "What you can do now"), "<p>" + escape(now) + "</p>"));

      if (player && !view.game_over) {
        const team = teamOf(player.team);
        const rival = view.teams.find((entry) => entry.team !== player.team);
        const items = [];
        if (team) {
          items.push(text("你的队伍已放 " + team.markers_on_board + " / " + team.markers_total + " 枚控制标记，还差 "
            + (team.markers_total - team.markers_on_board) + " 枚获胜。",
          "Your team has placed " + team.markers_on_board + " of " + team.markers_total
            + " Control Markers and needs " + (team.markers_total - team.markers_on_board) + " more to win."));
        }
        if (rival) {
          const left = rival.markers_total - rival.markers_on_board;
          items.push(text("对手已放 " + rival.markers_on_board + " / " + rival.markers_total + " 枚"
            + (left <= 2 ? "，只差 " + left + " 枚。" : "。"),
          "The other team has " + rival.markers_on_board + " of " + rival.markers_total
            + (left <= 2 ? " and needs only " + left + " more." : ".")));
        }
        items.push(text("你手里有 " + player.hand_count + " 枚硬币，布袋里还有 " + player.bag_count + " 枚。",
          "You hold " + player.hand_count + " coins with " + player.bag_count + " more in your bag."));
        blocks.push(hintSection(text("当前局势", "Where you stand"),
          "<ul>" + items.map((item) => "<li>" + escape(item) + "</li>").join("") + "</ul>"));
      }

      if (myTurn && view.phase === "play") {
        const legal = view.legal || [];
        const priorities = [];
        const rival = view.teams.find((entry) => entry.team !== player.team);
        if (rival && rival.markers_total - rival.markers_on_board <= 2 && legal.some((action) => action.type === "attack")) {
          priorities.push({
            title: text("阻止对手拿走控制点", "Stop the other team from taking a location"),
            why: text("对手只差 " + (rival.markers_total - rival.markers_on_board) + " 枚控制标记就获胜，优先打掉或挡住控制点上的单位。",
              "The other team needs only " + (rival.markers_total - rival.markers_on_board)
                + " more markers, so remove or block units on locations first."),
          });
        }
        if (legal.some((action) => action.type === "control")) {
          const team = teamOf(player.team);
          priorities.push({
            title: text("立刻控制脚下的地点", "Take the location under your unit"),
            why: text("控制标记是胜利条件" + (team ? "，你还差 " + (team.markers_total - team.markers_on_board) + " 枚。" : "。"),
              "Control Markers are how you win"
                + (team ? ", and you still need " + (team.markers_total - team.markers_on_board) + "." : ".")),
          });
        }
        const kills = legal.filter((action) => action.type === "attack" && cellOfUnit(action.target)
          && cellOfUnit(action.target).unit.coins === 1);
        if (kills.length) {
          priorities.push({
            title: text("打掉只剩一枚硬币的敌人", "Finish a one-coin enemy"),
            why: text("最后一枚硬币被打掉后单位会离场，对手要重新花硬币部署。",
              "A unit that loses its last coin leaves the board and must be deployed again."),
          });
        } else if (legal.some((action) => action.type === "attack")) {
          priorities.push({
            title: text("削弱相邻的敌人", "Thin an adjacent enemy"),
            why: text("被攻击移除的硬币直接移出游戏，不会回到弃牌堆。",
              "Coins removed by an attack leave the game and never return to the discard."),
          });
        }
        if (legal.some((action) => action.type === "deploy")) {
          priorities.push({
            title: text("部署新单位", "Deploy a unit"),
            why: text("场上的单位越多，越容易抢到控制点。",
              "More units on the board make it easier to reach and hold locations."),
          });
        }
        const moves = legal.filter((action) => action.type === "move");
        if (moves.length) {
          let best = null;
          moves.forEach((action) => {
            const score = nearestOpenLocation(action.to, player.team);
            if (!best || score < best.score) best = { score: score, to: action.to };
          });
          priorities.push({
            title: text("向没人控制的地点推进", "Advance toward an uncontrolled location"),
            why: text("只有站在控制点上的单位才能放控制标记"
              + (best ? "，最近的目标在 " + labelOf(best.to) + " 附近。" : "。"),
            "Only a unit standing on a location can place a Control Marker"
              + (best ? ", and the nearest target is around " + labelOf(best.to) + "." : ".")),
          });
        }
        if (!priorities.length) {
          if (legal.some((action) => action.type === "initiative")) {
            priorities.push({
              title: text("抢先手", "Claim the initiative"),
              why: text("暗置一枚硬币拿到下回合的先手。", "Spend a coin face-down to act first next round."),
            });
          }
          priorities.push({
            title: text("把硬币暗置跳过", "Pass face-down"),
            why: text("这枚硬币暂时用不上，暗置后等布袋抽空会重新洗回。",
              "If no unit can use this coin, pass it face-down and it returns when your bag is reshuffled."),
          });
        }
        blocks.push(hintSection(text("优先级", "Priorities"), "<ol>"
          + priorities.slice(0, 3).map((item) => "<li><strong>" + escape(item.title) + "</strong><br>"
            + escape(item.why) + "</li>").join("") + "</ol>"));
      }
      return blocks.join("");
    }

    function syncRoomConfig(room) {
      const mode = document.getElementById(PREFIX + "UnitsMode");
      const diff = document.getElementById(PREFIX + "Difficulty");
      const rounds = document.getElementById(PREFIX + "MaxRounds");
      if (!room || room.game_type !== GAME_ID || !mode) return;
      const signature = JSON.stringify([room.room_id]);
      if (configSignature !== signature) {
        const config = room.game_config || {};
        mode.value = config.units_mode || "recommended";
        if (diff) diff.value = config.ai_difficulty || "normal";
        if (rounds) rounds.value = String(config.max_rounds || 40);
        configSignature = signature;
      }
    }

    function renderState(data) {
      if (!data || data.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id
        && currentRoomState.room_id !== data.room_id) return;
      const versionKey = data.room_id + ":" + data.state_version;
      if (versionKey !== lastVersion) {
        selectedCoin = null;
        selectedIntent = null;
        selectedSource = null;
        lastVersion = versionKey;
      }
      activeRoom = data.room_id;
      view = data.view;
      if (!view.game_over) resultsHidden = false;
      botStatus = data.bot_status || null;
      busy = false;
      clearTimeout(busyTimer);
      hideTip();
      const lobby = byId("Lobby");
      const table = byId("Table");
      if (lobby) lobby.classList.add("hidden");
      if (table) table.classList.remove("hidden");
      render();
    }

    function syncRoom(room) {
      const inGame = room && room.game_type === GAME_ID && room.status !== "lobby" && activeRoom === room.room_id;
      if (!inGame) {
        view = null;
        botStatus = null;
        selectedCoin = null;
        selectedIntent = null;
        busy = false;
        lastVersion = null;
        clearTimeout(busyTimer);
        hideTip();
        help.close();
        explain.exit();
        hintWidget.close();
        const lobby = byId("Lobby");
        const table = byId("Table");
        if (lobby) lobby.classList.remove("hidden");
        if (table) table.classList.add("hidden");
      }
      activeRoom = room && room.game_type === GAME_ID ? room.room_id : null;
      syncRoomConfig(room);
      window.updateWarChestConfigRow();
    }

    window.showWarChestHeaderActions = (visible) => {
      const header = byId("HeaderActions");
      if (header) header.style.display = visible ? "flex" : "none";
      const shell = panel.closest(".game-panel");
      if (shell) shell.classList.toggle(CLASS + "-active", Boolean(visible));
      if (!visible) {
        help.close();
        explain.exit();
        hintWidget.close();
        hideTip();
      }
      if (typeof syncRoomControlsExplainButton === "function") syncRoomControlsExplainButton();
    };

    window.getWarChestConfig = () => {
      const mode = document.getElementById(PREFIX + "UnitsMode");
      const diff = document.getElementById(PREFIX + "Difficulty");
      const rounds = document.getElementById(PREFIX + "MaxRounds");
      let maxRounds = parseInt(rounds ? rounds.value : "40", 10);
      if (!Number.isFinite(maxRounds)) maxRounds = 40;
      maxRounds = Math.max(10, Math.min(80, maxRounds));
      return {
        units_mode: mode ? mode.value : "recommended",
        ai_difficulty: diff ? diff.value : "normal",
        max_rounds: maxRounds,
      };
    };

    window.updateWarChestConfigRow = () => {
      const box = document.getElementById(PREFIX + "ConfigBox");
      if (!box) return;
      const visible = typeof currentGameType !== "undefined" && currentGameType === GAME_ID
        && typeof currentRoomState !== "undefined" && !!currentRoomState && currentRoomState.status === "lobby";
      box.classList.toggle("hidden", !visible);
      box.setAttribute("aria-hidden", String(!visible));
    };

    byId("HintBtn").addEventListener("click", () => hintWidget.open());
    byId("HelpBtn").addEventListener("click", () => help.open());
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    document.addEventListener("obg:help-lang", () => { if (view) render(); });

    window.renderWarChestGameState = renderState;
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => {
      if (busy) {
        busy = false;
        clearTimeout(busyTimer);
        render();
      }
    });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined"
      && currentRoomState && currentRoomState.status !== "lobby"
      && lastGameStatePayload && lastGameStatePayload.room_id === currentRoomState.room_id) {
      renderState(lastGameStatePayload);
    }
    window.updateWarChestConfigRow();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
