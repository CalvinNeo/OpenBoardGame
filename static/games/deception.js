(() => {
  "use strict";
  const byId = suffix => document.getElementById(`deception${suffix}`);
  const panel = byId("Panel"), header = byId("HeaderActions"), tooltip = byId("Tooltip");
  const mobileLayout = window.matchMedia("(max-width: 600px)");
  let view = null, pending = false, pendingTimer, tipTimer;
  let selected = {}, draft = null, replaceId = null, expandedTile = null, caseKey = null, configKey = null;
  let activeSuspect = null, discussOpened = false;
  let tagCategory = "players", tagsOpen = false, tagKey = "";
  const agentRow = byId("AgentRow"), agentToggle = byId("AgentToggle"), agentHint = byId("AgentHint");
  let agentEnablePending = false, agentEnableError = "";
  const roles = {forensic: "🔬 法医", murderer: "🗡️ 凶手", accomplice: "🎭 帮凶", witness: "👁️ 目击者", investigator: "🔎 侦探"};
  const roleNamesEn = {forensic: "Forensic Scientist", murderer: "Murderer", accomplice: "Accomplice", witness: "Witness", investigator: "Investigator"};
  const roleBriefs = {
    forensic: "通过场景板给线索；不能说话或用其他方式提示。",
    murderer: "从自己的牌中秘密确定一对答案，讨论时隐藏身份。",
    accomplice: "你知道凶手和答案，与凶手共同获胜。",
    witness: "你知道两名罪犯，但不知道谁是凶手；不要让凶手认出你。",
    investigator: "结合场景线索找出同一人面前的手段和关键线索。",
  };
  const phaseNames = {
    crime: {zh: "凶手定案", en: "Murderer picks the answer"},
    scene_setup: {zh: "法医选地点", en: "Forensic picks the location"},
    evidence: {zh: "法医放标记", en: "Forensic places markers"},
    discussion: {zh: "自由讨论", en: "Discussion"},
    presentation: {zh: "轮流陈述", en: "Presentations"},
    round_review: {zh: "本轮复盘", en: "Round review"},
    reversal: {zh: "目击者反转", en: "Witness reversal"},
    game_over: {zh: "结案", en: "Case closed"},
  };
  const SEAT_COLORS = ["#1f6a8a", "#9a5a1e", "#3f7d58", "#8b4a6b", "#5b62b3", "#a8552a", "#2f7f86", "#7a6a2f", "#6d4f9c", "#9c4f4f", "#3d6b9c", "#5e8a3a"];
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[ch]));

  const DECEPTION_HELP_CONFIG = {
    gameId: "deception",
    title: { zh: "犯罪现场 · Deception", en: "Deception: Murder in Hong Kong" },
    basic: {
      win: {
        zh: "侦探方要在三轮内指认出凶手，并说中他面前的一张手段(🗡️)和一张线索(🧩)，三项全对才算破案。",
        en: "The investigators win by naming the murderer together with one means (🗡️) and one clue (🧩) from that player's hand, all three correct, within three rounds."
      },
      turn: {
        zh: "法医(🔬)在六张场景板(📋)上逐个放下标记(📍)，其他玩家随时可以讨论(💬)和指认，陈述阶段只有当前发言人能开口。",
        en: "The forensic scientist (🔬) drops one marker (📍) on each of the six scene tiles (📋), while everyone else may discuss (💬) and accuse at any time, and during presentations only the current speaker may talk."
      },
      key: {
        zh: "法医知道答案却只能用标记说话，你要把这些标记读成三件事：谁是凶手、用了什么手段、留下了什么线索。",
        en: "The forensic scientist knows the answer but can only speak through markers, so you must read those markers as three facts: who did it, which means was used, and which clue was left behind."
      }
    },
    sections: [
      {
        id: "roles",
        label: { zh: "身份", en: "Roles" },
        html: {
          zh: "<p>身份随机发放。法医(🔬)的身份全程公开，其他身份要到结案才公开。</p>"
            + "<ul><li>法医(🔬)知道答案，只能用场景板(📋)上的标记(📍)给线索，不能写文字、说话或做手势。</li>"
            + "<li>凶手(🗡️)从自己面前的牌里秘密选出一张手段(🗡️)和一张线索(🧩)作为答案，之后混进讨论。</li>"
            + "<li>侦探(🔎)负责解读线索、参与讨论和正式指认，法医也站在侦探这一边。</li>"
            + "<li>帮凶(🎭)和目击者(👁️)是六人以上才能开启的可选角色。帮凶知道凶手和答案，与凶手同胜同负。目击者只知道两名罪犯是谁，不知道谁是凶手，也不知道答案。</li></ul>",
          en: "<p>Roles are dealt at random. The forensic scientist (🔬) is public for the whole game, while every other role stays hidden until the case closes.</p>"
            + "<ul><li>The forensic scientist (🔬) knows the answer and may only give clues through markers (📍) on the scene tiles (📋), never through words or gestures.</li>"
            + "<li>The murderer (🗡️) secretly picks one means (🗡️) and one clue (🧩) from their own cards as the answer, then blends into the discussion.</li>"
            + "<li>The investigators (🔎) read the clues, join the discussion and make formal accusations. The forensic scientist is on their side.</li>"
            + "<li>The accomplice (🎭) and the witness (👁️) are optional roles that need at least six players. The accomplice knows the murderer and the answer and shares that side's win. The witness only knows which two players are guilty, not which of them is the murderer and not the answer.</li></ul>"
        }
      },
      {
        id: "cards",
        label: { zh: "手牌", en: "Cards" },
        html: {
          zh: "<p>每位非法医玩家面前公开摆着同样数量的手段(🗡️)和线索(🧩)。数量由房间设置决定，三张是简单，四张是标准，五张是困难。法医(🔬)这两类牌都没有。</p>"
            + "<p>所有牌对所有人公开，所以你能看到每个人手里有什么，却看不出凶手选了哪两张。</p>"
            + "<p>指认时必须选同一位其他玩家的一张手段(🗡️)和一张线索(🧩)，两张都指对才算成功。</p>",
          en: "<p>Every player except the forensic scientist has the same number of means (🗡️) and clues (🧩) laid out face up. The room setting decides how many: three is easy, four is standard, five is hard. The forensic scientist (🔬) holds neither kind.</p>"
            + "<p>All cards are public, so you can see what everyone holds but never which two the murderer picked.</p>"
            + "<p>An accusation must name one means (🗡️) and one clue (🧩) belonging to the same other player, and both have to be right.</p>"
        }
      },
      {
        id: "forensics",
        label: { zh: "场景板与标记", en: "Tiles and markers" },
        html: {
          zh: "<p>案子定下之后，法医(🔬)先从四组地点板里选一组。它与死亡原因板和四张随机场景板(📋)一起组成六张板，地点板一旦选定本局都不能更换。</p>"
            + "<p>每张板都有六个描述。法医按任意顺序为每张板挑一个描述并放下标记(📍)，确认之后标记不能移动。六枚标记全部放完，讨论阶段才开始。</p>"
            + "<p>第二、三轮法医各抽到一张新场景板(🔄)，用它换掉一张普通板并重新标记。死亡原因板和地点板不能被替换，被换掉的旧板连同它的标记可以在 Case history 里回看。</p>",
          en: "<p>Once the crime is set, the forensic scientist (🔬) picks one of four location tiles. Together with the cause of death and four random scene tiles (📋) it forms the six tiles, and the location can never be swapped for the rest of the game.</p>"
            + "<p>Every tile carries six descriptions. The forensic scientist works through them in any order, picks one description per tile and drops a marker (📍) there. A confirmed marker can never move. The discussion phase opens only after all six markers are down.</p>"
            + "<p>In rounds two and three the forensic scientist draws one new scene tile (🔄), swaps it for an ordinary tile and marks it again. The cause of death and the location can never be replaced, and the retired tile stays visible with its marker in Case history.</p>"
        }
      },
      {
        id: "round",
        label: { zh: "讨论与陈述", en: "Discussion" },
        html: {
          zh: "<p>第一枚标记(📍)放下后，非法医玩家就可以开始讨论(💬)。六枚标记放完后继续讨论，由法医(🔬)点击 Begin Presentations 进入陈述。</p>"
            + "<p>陈述从法医的下一个座位开始，每位非法医玩家轮流发言。发言时只有他能发文字，其他人不得插话，但任何人都可以正式指认。</p>"
            + "<p>第一、二轮陈述结束后案子停在复盘阶段，所有席位都点击 Next Round 才进入下一轮。第三轮最后一位陈述结束时案子自动了结。</p>",
          en: "<p>As soon as the first marker (📍) is down, every player except the forensic scientist may discuss (💬). After the sixth marker the talk continues until the forensic scientist (🔬) presses Begin Presentations.</p>"
            + "<p>Presentations start from the seat after the forensic scientist, and every non-forensic player speaks in turn. Only the current speaker may type, nobody else may interrupt, yet anyone may still make a formal accusation.</p>"
            + "<p>After the presentations of rounds one and two the case pauses for review, and the next round starts only once every seat has pressed Next Round. The case closes by itself when the last speaker of round three finishes.</p>"
        }
      },
      {
        id: "accuse",
        label: { zh: "警徽与胜负", en: "Badges and winning" },
        html: {
          zh: "<p>除法医(🔬)外每位玩家只有一枚警徽(🛡️)，也就是一次正式指认机会。案子定好之后，你可以随时点选同一位其他玩家的一张手段(🗡️)和一张线索(🧩)再确认。</p>"
            + "<p>指认只有全对和全错两种结果，不会告诉你哪一张对了。警徽用掉之后你不能再指认，但仍然可以讨论和陈述。</p>"
            + "<p>指认正确时，若房间启用了目击者(👁️)，案子会先进入反转。凶手(🗡️)和帮凶(🎭)可以讨论，再由凶手指认一名玩家。指中目击者则罪犯方反败为胜，指错则侦探方获胜。</p>"
            + "<p>所有警徽都用光，或者第三轮最后一次陈述结束仍无人破案，罪犯方获胜。结案时公开全部身份和答案。</p>",
          en: "<p>Everyone except the forensic scientist (🔬) holds a single badge (🛡️), which is one formal accusation. Once the crime is set you may at any time pick one means (🗡️) and one clue (🧩) from the same other player and confirm.</p>"
            + "<p>An accusation is either completely right or completely wrong, and it never tells you which part you missed. Once the badge is spent you cannot accuse again, but you can still discuss and present.</p>"
            + "<p>When an accusation is correct and the room runs with a witness (👁️), the case first enters the reversal. The murderer (🗡️) and the accomplice (🎭) may talk it over, then the murderer names one player. Hitting the witness turns the loss into a win for the guilty side, missing hands the game to the investigators.</p>"
            + "<p>The guilty side also wins once every badge is spent, or when the last presentation of round three ends with the case unsolved. Closing the case reveals every role and the answer.</p>"
        }
      },
      {
        id: "online",
        label: { zh: "线上操作", en: "Playing online" },
        html: {
          zh: "<p>选好之后按 Confirm 提交。按 Cancel、点击空白区域或按 Esc 都能撤销尚未提交的选择。</p>"
            + "<p>Private briefing 里可以查看自己的身份和合法获得的秘密信息。Case history 保留了标记顺序、被替换的场景板和每一次指认。</p>"
            + "<p>本实现使用原创的中英双语文字牌与场景描述，卡池和实体版不同，也没有商业卡图。它包含基础三轮以及帮凶(🎭)、目击者(👁️)选项，不含事件牌和扩展角色。机器人只使用自己看得到的信息，读不懂自由文字讨论，真人局的推理体验更完整。</p>"
            + "<p><a href=\"https://www.gen42.com/wp-content/uploads/Deception_Rules_online_EN_202402.pdf\" target=\"_blank\" rel=\"noopener noreferrer\">Publisher rulebook</a></p>",
          en: "<p>Press Confirm to submit a selection. Press Cancel, click the empty area or hit Esc to drop a selection you have not submitted.</p>"
            + "<p>Private briefing shows your role and the secrets you are entitled to. Case history keeps the order of the markers, the replaced scene tiles and every accusation.</p>"
            + "<p>This implementation uses original bilingual text cards and scene descriptions, so the deck differs from the physical edition and carries no commercial art. It covers the basic three rounds plus the accomplice (🎭) and witness (👁️) options, and it has no event cards or extra roles. Bots only use what they can see and cannot follow free text discussion, so a table of humans plays much better.</p>"
            + "<p><a href=\"https://www.gen42.com/wp-content/uploads/Deception_Rules_online_EN_202402.pdf\" target=\"_blank\" rel=\"noopener noreferrer\">Publisher rulebook</a></p>"
        }
      },
      {
        id: "tags",
        label: { zh: "快捷词条", en: "Quick tags" },
        html: {
          zh: "<p>讨论输入框上方是快捷词条(🏷️)，手机上收在屏幕底部的抽屉里。切换玩家、手段(🗡️)、线索(🧩)、现场(📍)四类，点一下按钮就把文字填进发言框，可以连续点几个再补自己的话。</p>"
            + "<p>每个词条用所属玩家的座位底色，和嫌疑人区、讨论消息里的色点一致。手机上点底部横条展开或收起抽屉，抽屉打开时页面仍可滚动。</p>",
          en: "<p>Above the discussion box sits Quick tags (🏷️), which on a phone lives in a drawer at the bottom of the screen. Switch between players, means (🗡️), clues (🧩) and scene markers (📍), then tap a tag to drop its text into the message box. You can tap several in a row and keep typing.</p>"
            + "<p>Every tag uses the seat colour of the player it belongs to, matching the dots in the suspect area and the discussion. On a phone, tap the bar to open or close the drawer, and keep scrolling the page while it is open.</p>"
        }
      }
    ]
  };

  const DECEPTION_EXPLAIN = {
    round: { zh: "调查(🔎)进度，最多三轮。第一轮放满六枚标记(📍)，第二、三轮各替换一张普通场景板(📋)。第三轮最后一位陈述结束时若仍无人破案，罪犯方获胜。", en: "Case progress, three rounds at most. Round one places all six markers (📍), and rounds two and three each replace one ordinary scene tile (📋). If nobody solves the case by the end of the last presentation in round three, the guilty side wins." },
    badge: { zh: "警徽(🛡️)，也就是一次正式指认机会。除法医(🔬)外每人只有一枚，用掉之后不能再指认，但仍然可以讨论和陈述。这里的数字是场上还没用掉的警徽数量。", en: "A badge (🛡️) is one formal accusation. Everyone except the forensic scientist (🔬) has exactly one, and once it is spent you cannot accuse again, though you may still discuss and present. The number counts the badges still on the table." },
    status: { zh: "状态栏。左边说明当前阶段正在发生什么，中间显示现在谁在陈述，右边在本轮结束时显示已确认下一轮的席位。", en: "The status bar. The left tells you what the current phase is about, the middle shows who is presenting, and the right shows how many seats have confirmed the next round." },
    role: { zh: "你的秘密身份(🔒)。展开 Private briefing 查看自己的角色和合法获得的秘密。法医(🔬)的身份公开，其他身份要到结案才公开。", en: "Your secret role (🔒). Open Private briefing to see your role and the secrets you are entitled to. The forensic scientist (🔬) is public, every other role is revealed only when the case closes." },
    tabs: { zh: "嫌疑人切换标签。手机上一个屏幕只展开一名嫌疑人的牌，点名字切换。盾牌(🛡️)表示他还有指认机会，空心圆(○)表示已用掉，对话气泡(💬)表示他正在陈述。", en: "Suspect tabs. On a phone only one suspect's cards are expanded at a time, and tapping a name switches to it. A shield (🛡️) means that player can still accuse, a hollow circle (○) that the badge is spent, and a speech bubble (💬) that the player is presenting." },
    card: { zh: "手段(🗡️)与线索(🧩)。所有牌公开，凶手(🗡️)从自己面前的牌里各选一张作为答案。指认时必须选同一位其他玩家的一张手段(🗡️)和一张线索(🧩)。", en: "Means (🗡️) and clues (🧩). Every card is public, and the murderer (🗡️) picks one of each from their own cards as the answer. An accusation must name one means (🗡️) and one clue (🧩) belonging to the same other player." },
    scene: { zh: "场景板(📋)。点开一张板会展开六个描述，法医(🔬)为每张板挑一个并放下标记(📍)，确认之后标记不能移动。", en: "A scene tile (📋). Expanding a tile shows its six descriptions. The forensic scientist (🔬) picks one per tile and drops a marker (📍) there, and a confirmed marker can never move." },
    location: { zh: "地点(📍)。开局由法医(🔬)从四组地点板里选一组，它与死亡原因板和四张随机场景板组成六张板，本局都不能更换。", en: "The location (📍). At the start the forensic scientist (🔬) picks one of four location tiles. It joins the cause of death and four random scene tiles to form the six tiles, and it can never be swapped." },
    replacement: { zh: "替换场景(🔄)。第二、三轮法医(🔬)各抽到一张新场景板，用它换掉一张普通板并重新标记。死亡原因板与地点板不能替换，旧板可以在 Case history 里回看。", en: "Scene replacement (🔄). In rounds two and three the forensic scientist (🔬) draws one new scene tile, swaps it for an ordinary tile and marks it again. The cause of death and the location can never be replaced, and the old tile stays visible in Case history." },
    present: { zh: "Begin Presentations。六个标记放完后由法医(🔬)开启陈述，从法医的下一个座位开始，每位非法医玩家轮流发言。", en: "Begin Presentations. Once all six markers are placed the forensic scientist (🔬) opens the presentation round, starting from the seat after the forensic scientist, and every non-forensic player speaks in turn." },
    finish: { zh: "Finish Presentation。只有当前发言人能点击。第三轮最后一位点完时案子了结，若仍无人破案则罪犯方获胜。任何人都可以在别人陈述时正式指认。", en: "Finish Presentation. Only the current speaker can press it. When the last speaker of round three finishes, the case closes and the guilty side wins if it is still unsolved. Anyone may make a formal accusation while somebody else is presenting." },
    next: { zh: "Next Round。第一、二轮陈述结束后停在复盘阶段，所有席位（包括法医）都确认之后才进入下一轮。", en: "Next Round. After the presentations of rounds one and two the case pauses for review, and the next round starts only once every seat, including the forensic scientist, has confirmed." },
    tags: { zh: "快捷词条(🏷️)。把本局出现的玩家名字、手段(🗡️)、线索(🧩)和法医已放下的现场标记(📍)做成一排按钮，点一下就把文字填进发言框，不用手打。每个词条用所属玩家的座位底色，和嫌疑人区、讨论消息里的色点一致。手机上它收在屏幕底部的抽屉里，点横条展开或收起。", en: "Quick tags (🏷️). Player names, means (🗡️), clues (🧩) and the scene markers (📍) the forensic scientist has placed become buttons that drop their text into the message box with one tap. Each tag uses the seat colour of the player it belongs to, matching the dots in the suspect area and the discussion. On a phone it lives in a drawer at the bottom of the screen: tap the bar to open or close it." },
    chat: { zh: "讨论(💬)。第一枚标记放下后非法医玩家就能发言，陈述阶段只有当前发言人能发文字，法医(🔬)始终不能发言。反转阶段只有凶手(🗡️)和帮凶(🎭)能讨论，内容对所有人公开。", en: "Discussion (💬). Once the first marker is placed every non-forensic player may talk, during presentations only the current speaker may type, and the forensic scientist (🔬) can never speak. In the reversal only the murderer (🗡️) and the accomplice (🎭) may talk, and what they write is public." },
    history: { zh: "Case history。按时间记录每一枚标记、每一次换板、每一次指认和每一段陈述。结案后用它复盘哪条线索把大家带偏了。", en: "Case history. A timeline of every marker, tile swap, accusation and presentation. Use it after the case closes to see which clue misled the table." },
    confirm: { zh: "Confirm。提交当前选择。定案、标记、指认和目击者选择一旦提交就无法撤回。", en: "Confirm. Submits the current selection. A crime choice, a marker, an accusation or a witness pick can never be taken back once submitted." },
    cancel: { zh: "Cancel。取消尚未提交的选择，也可以点击周围空白区域或按 Esc。", en: "Cancel. Drops the selection you have not submitted yet. Clicking the empty area around the board or pressing Esc does the same." },
    witness: { zh: "目击者反转(👁️)。答案被正确指认后，凶手(🗡️)和帮凶(🎭)先讨论，再由凶手指一名玩家。指中目击者(👁️)则罪犯方反败为胜，指错则侦探方获胜。", en: "The witness reversal (👁️). After a correct accusation the murderer (🗡️) and the accomplice (🎭) talk it over, then the murderer names one player. Hitting the witness (👁️) turns the loss into a win for the guilty side, and missing gives the game to the investigators." },
    roster: { zh: "结案名单。公开每位玩家的身份，奖杯(🏆)标出获胜的一方，答案牌在下方嫌疑人牌区用绿色标出。", en: "The closing roster. It reveals every player's role and marks the winning side with a trophy (🏆), while the answer cards are highlighted in green in the suspect area below." }
  };

  let deceptionHelpWidget = null;
  let deceptionExplainWidget = null;
  let deceptionHintWidget = null;

  function initDeceptionHelpExplain() {
    if (deceptionHelpWidget || typeof window.obgCreateHelp !== "function") return;
    deceptionHelpWidget = window.obgCreateHelp(DECEPTION_HELP_CONFIG);
    deceptionExplainWidget = window.obgCreateExplain({
      gameId: "deception",
      attribute: "data-deception-explain",
      explanations: DECEPTION_EXPLAIN,
      button: byId("ExplainBtn"),
      root: () => document.getElementById("deceptionPanel"),
      bypass: ["#deceptionHelpBtn", "#deceptionHintBtn", "#deceptionExplainBtn", ".obg-help-dialog", ".obg-hint-dialog", ".obg-explain-dialog"]
    });
    const hintButton = byId("HintBtn");
    if (typeof window.obgCreateHint === "function" && hintButton) {
      deceptionHintWidget = window.obgCreateHint({
        gameId: "deception",
        title: "💡 Hint",
        button: hintButton,
        className: "deception-hint-dialog",
        onOpen: () => { deceptionExplainWidget?.exit(); deceptionHelpWidget?.close(); hideTip(); },
        render: language => hintMarkup(language),
      });
    } else hintButton?.classList.add("hidden");
    hintButton?.addEventListener("click", () => {
      if (!deceptionHintWidget) return;
      if (deceptionHintWidget.isOpen()) deceptionHintWidget.close(); else deceptionHintWidget.open();
    });
    byId("HelpBtn")?.addEventListener("click", () => {
      deceptionExplainWidget?.exit(); deceptionHintWidget?.close(); deceptionHelpWidget.open();
    });
    byId("ExplainBtn")?.addEventListener("click", () => deceptionExplainWidget?.toggle());
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initDeceptionHelpExplain);
  } else {
    initDeceptionHelpExplain();
  }

  function node(tag, className, text) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  }
  function button(label, explanation, handler, disabled = false, className = "") {
    const n = node("button", className, label); n.type = "button"; n.disabled = disabled;
    if (explanation) n.dataset.deceptionExplain = explanation;
    n.addEventListener("click", handler); return n;
  }
  const name = pid => view?.players.find(p => p.player_id === pid)?.name || "—";
  const legal = kind => !!view?.legal_actions.includes(kind);
  const available = kind => legal(kind) && !pending && socket.connected;
  const card = id => view?.players.flatMap(p => [...p.means, ...p.clues]).find(c => c.id === id);
  const label = id => { const c = card(id); return c ? `${c.emoji} ${c.zh}` : "—"; };
  const allTiles = () => [...(view?.scenes || []), ...(view?.discarded_scenes || []), ...(view?.locations || []), view?.replacement].filter(Boolean);
  const tileName = id => allTiles().find(t => t.id === id)?.zh || id;
  const seatColor = pid => SEAT_COLORS[Math.max(0, view?.players.findIndex(p => p.player_id === pid) ?? 0) % SEAT_COLORS.length];
  function dot(pid) {
    const d = node("span", "deception-dot");
    d.style.setProperty("--dc-seat", seatColor(pid));
    d.setAttribute("aria-hidden", "true");
    return d;
  }
  function text(suffix, value) { const target = byId(suffix); if (target) target.textContent = value; }
  function hasSelection() { return !!(selected.target_id || draft || replaceId); }
  function clearSelection() { selected = {}; draft = null; replaceId = null; renderBoard(); renderPlayers(); }
  function dispatch(kind, fields = {}) {
    if (!available(kind)) return;
    pending = true;
    if (["place_marker", "replace_scene"].includes(kind)) expandedTile = null;
    selected = {}; draft = null; replaceId = null;
    sendAction({type: kind, case_token: view.case_token, round: view.round, ...fields});
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => { pending = false; render(); }, 4000);
    render();
  }
  function confirms(parent, message, callback, enabled = true) {
    parent.append(node("p", "", message));
    const row = node("div", "deception-confirm-buttons");
    row.append(button("Confirm", "confirm", callback, !enabled || pending || !socket.connected, "deception-primary"),
      button("Cancel", "cancel", clearSelection));
    parent.append(row);
  }

  // Explain must describe the concrete thing on screen, not only the generic
  // control, so every card, tile and option registers its own entry.
  function syncExplain() {
    if (!view) return;
    const X = DECEPTION_EXPLAIN;
    for (const p of view.players) {
      const youZh = p.player_id === view.you ? "（你）" : "", youEn = p.player_id === view.you ? " (you)" : "";
      X[`suspect:${p.player_id}`] = {
        zh: `${p.name}${youZh}：面前的手段(🗡️)和线索(🧩)全部公开。${p.role ? `身份是${roles[p.role]}。` : "身份要到结案才公开。"}警徽：${p.badge ? "还有 🛡️，可以正式指认一次" : "已用掉，不能再指认"}。指认时必须选同一名玩家的一张手段(🗡️)和一张线索(🧩)。`,
        en: `${p.name}${youEn}: all means (🗡️) and clues (🧩) in front of this player are public. ${p.role ? `Role: ${roleNamesEn[p.role] || p.role}.` : "The role stays hidden until the case closes."} Badge: ${p.badge ? "still has 🛡️ and may make one formal accusation" : "already spent"}. An accusation must name one means (🗡️) and one clue (🧩) belonging to the same player.`
      };
      X[`tab:${p.player_id}`] = X[`suspect:${p.player_id}`];
      const selectable = (legal("choose_crime") && p.player_id === view.you) || (legal("accuse") && p.player_id !== view.you);
      for (const [key, zhKind, enKind, emoji, field] of [["means", "手段", "means", "🗡️", "means_id"], ["clues", "线索", "clue", "🧩", "clue_id"]]) {
        for (const c of p[key]) {
          const answer = view.solution ? (view.solution[field] === c.id ? 1 : -1) : 0;
          X[`card:${c.id}`] = {
            zh: `${c.emoji} ${c.zh}（${c.en}）：${p.name} 的一张${zhKind}(${emoji})。${answer > 0 ? "这是本局答案之一。" : answer < 0 ? "不是本局答案。" : "凶手(🗡️)从自己面前各选一张作为答案。"}${selectable ? "点它可以加入当前的定案或指认选择。" : "这张牌现在只能查看。"}`,
            en: `${c.emoji} ${c.zh} (${c.en}): one ${enKind} (${emoji}) belonging to ${p.name}. ${answer > 0 ? "This card is part of the answer." : answer < 0 ? "This card is not part of the answer." : "The murderer (🗡️) secretly picks one card of each type as the answer."} ${selectable ? "Click it to add it to your current crime or accusation choice." : "You can only inspect this card right now."}`
          };
        }
      }
    }
    for (const tile of allTiles()) {
      const marked = tile.marker == null ? null : tile.options[tile.marker];
      X[`scene:${tile.id}`] = {
        zh: `${tile.fixed ? "📌 " : ""}${tile.zh}：一张场景板(📋)，下面有六项描述。${marked ? `法医(🔬)已在这里放下标记(📍)，选中「${marked.zh} · ${marked.en}」。` : "法医还没有在这里放标记(📍)。"}${tile.fixed ? "这张板整局不能被替换。" : "第二、三轮可能被新板替换。"}`,
        en: `${tile.fixed ? "📌 " : ""}${tile.zh}: a scene tile (📋) with six descriptions. ${marked ? `The forensic scientist (🔬) placed the marker (📍) on "${marked.zh} · ${marked.en}".` : "No marker (📍) has been placed here yet."} ${tile.fixed ? "This tile can never be replaced." : "This tile may be swapped in rounds two and three."}`
      };
      tile.options.forEach((option, index) => {
        X[`option:${tile.id}:${index}`] = {
          zh: `${option.zh} · ${option.en}：「${tile.zh}」上的一项描述。${tile.marker === index ? "法医(🔬)把标记(📍)放在这一项，说明答案牌和这个描述有关。" : "法医没有选这一项。"}`,
          en: `${option.zh} · ${option.en}: one description on "${tile.zh}". ${tile.marker === index ? "The forensic scientist (🔬) put the marker (📍) here, so an answer card relates to this description." : "The forensic scientist did not pick this one."}`
        };
      });
    }
  }

  // ---- Hint ---------------------------------------------------------------
  function hintItems() {
    const list = [];
    const add = (zhDo, enDo, zhWhy, enWhy) => list.push({do: [zhDo, enDo], why: [zhWhy, enWhy]});
    if (!view) {
      add("等房主开始游戏。", "Wait for the host to start the game.",
        "开局后这里会按你的身份和当前阶段给出优先级。", "Advice is ranked by priority once the game starts and follows your role and the current phase.");
      return list;
    }
    const role = view.private?.role, phase = view.phase;
    if (!socket.connected) {
      add("检查网络，然后点页面顶部的 Reconnect。", "Check your connection, then press Reconnect at the top of the page.",
        "掉线时任何操作都不会生效。", "No action goes through while you are disconnected.");
    }
    if (phase === "crime") {
      if (legal("choose_crime")) {
        add("从自己的牌里选一张手段(🗡️)和一张线索(🧩)，再按 Confirm。", "Pick one means (🗡️) and one clue (🧩) from your own cards, then press Confirm.",
          "侦探方必须同时说中凶手、手段和线索才算破案，这一对就是你要保护的全部秘密。", "Investigators must name the murderer, the means and the clue together, and this pair is the whole secret you have to protect.");
        add("优先选意思在别人牌里也出现过的两张。", "Prefer a pair whose meaning also shows up among other players' cards.",
          "和你牌面相似的人越多，法医的标记越难单独指向你。", "The more suspects share those meanings, the harder the markers point at you alone.");
      } else {
        add("先看每个人的手段(🗡️)和线索(🧩)，记住哪些牌意思相近。", "Read everyone's means (🗡️) and clues (🧩) and note which ones mean similar things.",
          "凶手定案后，法医的标记只能靠这些牌面来解读，提前熟悉能更快对上号。", "Once the crime is set the markers can only be read against these cards, so knowing them early makes the first clues easier to read.");
      }
    } else if (phase === "scene_setup") {
      if (legal("choose_location")) {
        add("选一组地点板(📍)，挑六项描述里至少有一项能直接指向答案牌的。", "Pick a location tile (📍) where at least one of the six descriptions clearly hints at an answer card.",
          "地点板整局都不能换，选得准可以一直帮你缩小范围。", "The location can never be swapped, so a good one keeps narrowing the field all game.");
        add("避开描述太泛、和谁都对得上的地点。", "Avoid locations whose descriptions fit almost anyone.",
          "泛泛的标记会让侦探把警徽浪费在错误的人身上。", "Vague markers push investigators to spend badges on the wrong player.");
      } else {
        add("趁法医选地点，先把死亡原因板和每个人的牌过一遍。", "While the forensic scientist picks the location, read the cause-of-death tile and every hand.",
          "死亡原因板整局不变，它是第一条稳定的线索。", "The cause-of-death tile never changes, so it is your first solid anchor.");
      }
    } else if (phase === "evidence") {
      if (legal("place_marker")) {
        if (view.round === 1) {
          add("按任意顺序给六张板各放一枚标记(📍)，先放最能指向答案的那张。", "Place one marker (📍) on each of the six tiles, starting with the one that points most clearly at the answer.",
            "标记放下就不能改，第一枚越准，侦探越早锁定方向。", "A marker can never move, so an accurate first one sets the direction early.");
          add("别把标记放在同时符合好几个人的描述上。", "Avoid descriptions that fit several players at once.",
            "指向模糊的标记只会浪费这一轮的信息。", "An ambiguous marker wastes this round's information.");
        } else {
          add("挑一张指向最模糊或最容易误导的普通板，换成新场景板(🔄)并重新标记。", "Replace the ordinary tile whose marker was vague or misleading with the new scene tile (🔄) and mark it again.",
            "每轮只有一次换板机会，用来纠正上一轮最弱的那条线索最划算。", "You get one swap per round, so spend it on fixing the weakest clue.");
          add("新标记尽量确认或修正大家对答案牌的猜测。", "Use the new marker to confirm or correct what the table currently suspects.",
            "陈述马上开始，一条明确的修正能直接影响警徽去向。", "Presentations follow right after, and a clear correction changes where the badges go.");
        }
      } else {
        add("把每个标记和每位嫌疑人的牌对照，圈出牌面吻合最多的两三个人。", "Match every marker against every suspect's cards and shortlist the two or three players whose cards fit the most markers.",
          "凶手只有一个，答案牌只在他面前，所以吻合最多的人最可疑。", "There is one murderer and the answer cards sit in front of them, so the best overall fit is the prime suspect.");
        add("先别急着指认，警徽(🛡️)只有一枚。", "Hold your badge (🛡️) for now, you only get one.",
          "指认只有全对和全错，不会告诉你哪一张对了。", "An accusation is all or nothing and never tells you which card was right.");
      }
    } else if (phase === "discussion") {
      if (role === "forensic") {
        if (available("start_presentations")) {
          add("等大家读完标记后按 Begin Presentations。", "Press Begin Presentations once everyone has read the markers.",
            "轮流陈述能逼每个人开口，凶手的故事最容易在细节上出错。", "Taking turns forces everyone to talk, and the murderer's story is the easiest to catch slipping.");
        } else {
          add("再等一等，让侦探先把标记读一遍。", "Wait a little longer so the investigators can read the markers first.",
            "讨论太快结束会让好线索来不及被看懂。", "Ending the discussion too early wastes good clues that nobody had time to read.");
        }
        add("全程不要打字或用别的方式暗示。", "Do not type or hint in any other way.",
          "法医只能用标记说话，额外提示会让整局失去意义。", "The forensic scientist may only speak through markers, and anything else spoils the game.");
      } else if (role === "murderer" || role === "accomplice") {
        add("顺着一条听起来合理但错误的解读去讨论，别替真正的答案牌说话。", "Argue for a plausible but wrong reading and never defend the real answer cards.",
          "你只要让侦探把警徽花在别人身上就能赢。", "You win as soon as the investigators spend their badges on someone else.");
        add("发言要像侦探一样有依据，别过于沉默或过于积极。", "Sound like an investigator with reasons, neither silent nor over-eager.",
          "反常的沉默或热情都会让你成为众矢之的。", "Unusual silence or eagerness makes you the obvious target.");
      } else if (role === "witness") {
        add("先听两名罪犯怎么说，不要太早暴露你知道他们是谁。", "Listen to the two guilty players first and do not reveal that you know who they are too early.",
          "如果侦探指认正确，凶手会来猜目击者，指中你就能反败为胜。", "If the accusation lands, the murderer gets to guess the witness, and hitting you flips the win.");
        add("在讨论里把怀疑引向正确的方向，但只用标记做理由。", "Steer suspicion toward the right pair, but justify it with the markers.",
          "用公开线索说话最不容易被凶手盯上。", "Justifying with public clues keeps the murderer from noticing you.");
      } else {
        add("说出你认为哪名玩家的哪一对牌最吻合标记，并给出理由。", "Say which player's pair best fits the markers and give your reasons.",
          "把判断摆出来，其他侦探才能补充或反驳，范围会缩小得更快。", "Putting your read on the table lets the others confirm or refute it and narrows the field faster.");
        add("等两三条独立的标记都指向同一对牌时再用警徽(🛡️)。", "Use your badge (🛡️) only when several independent markers point to the same pair.",
          "一条标记可能是巧合，多条吻合才值得赌上唯一一次机会。", "One marker can be a coincidence, and several matches justify your single chance.");
      }
    } else if (phase === "presentation") {
      if (view.current_turn === view.you) {
        add("用一两句话说明你的判断，然后按 Finish Presentation。", "Give your read in a sentence or two, then press Finish Presentation.",
          "现在只有你能发言，说清楚理由比说得多更重要。", "Only you may talk right now, so a clear reason matters more than a long speech.");
      } else {
        add(`听 ${name(view.current_turn)} 的陈述，找他和标记对不上的地方。`, `Listen to ${name(view.current_turn)} and look for anything that does not match the markers.`,
          "陈述时只有一个人能说话，凶手的说法往往和场景矛盾。", "Only one player talks at a time, and a murderer's story tends to clash with the scene.");
        add("如果已经有把握，可以直接指认，指认能打断陈述。", "If you are confident, accuse right away, since an accusation can interrupt a presentation.",
          "等待不会带来新信息，警徽越早用在正确的牌上越稳。", "Waiting brings no new information, and an early correct badge is safer.");
      }
    } else if (phase === "round_review") {
      if (available("next_round")) {
        add("看完本轮记录后按 Next Round。", "Review this round, then press Next Round.",
          "所有席位都确认后才会进入下一轮。", "The next round starts only after every seat has confirmed.");
      } else {
        add("等其他人确认下一轮，同时翻看 Case history。", "Wait for the other seats and open Case history meanwhile.",
          "被替换的旧板和每次指认都记在那里，复盘时最有用。", "Replaced tiles and every accusation are recorded there, which makes it the best place to review.");
      }
      add("对照被换掉的旧标记，修正自己的怀疑名单。", "Compare the retired markers with the new ones and update your suspect list.",
        "换板说明法医认为旧线索不够清楚，新标记更可靠。", "A swap means the forensic scientist thought the old clue was unclear, so the new marker carries more weight.");
    } else if (phase === "reversal") {
      if (legal("identify_witness")) {
        add("和帮凶(🎭)在讨论里对一下意见，然后点一名玩家并确认。", "Compare notes with the accomplice (🎭) in the discussion, then pick one player and confirm.",
          "指中目击者(👁️)就能把败局反转成胜利。", "Naming the witness (👁️) turns the loss into a win.");
        add("优先猜发言不多、却总能说中方向的人。", "Favour the player who talked little but kept steering the table correctly.",
          "目击者知道两名罪犯却要装成普通侦探，言行最容易露出破绽。", "The witness knows the two guilty players yet must act like an ordinary investigator, which is hard to hide.");
      } else if (role === "accomplice") {
        add("在讨论里帮凶手缩小目击者的范围。", "Use the discussion to help the murderer narrow down the witness.",
          "帮凶和凶手同胜同负，指中目击者才算翻盘。", "You share the murderer's fate, and only hitting the witness flips the result.");
      } else {
        add("等凶手指认目击者，结果会立刻公开。", "Wait for the murderer to name the witness, the result is revealed immediately.",
          "这一段只有凶手行动，其他玩家只能等待。", "Only the murderer acts in this phase.");
      }
    } else if (phase === "game_over") {
      add("看结案名单里的身份和答案，再翻 Case history 复盘。", "Read the roles and the answer in the case summary, then review Case history.",
        "弄清哪条标记把大家带偏，下一局会读得更准。", "Seeing which marker misled the table makes you sharper in the next game.");
    }
    const mine = view.players.find(p => p.player_id === view.you);
    if (mine && !mine.badge && view.private?.role !== "forensic" && ["evidence", "discussion", "presentation"].includes(phase)) {
      add("你的警徽(🛡️)已经用掉，接下来靠发言帮助其他侦探。", "Your badge (🛡️) is spent, so help through discussion from now on.",
        "用掉的警徽不会回来，但你的判断仍能影响别人的指认。", "A spent badge never returns, but your read can still guide the others.");
    }
    return list;
  }
  function hintMarkup(lang) {
    const index = lang === "en" ? 1 : 0;
    const phase = phaseNames[view?.phase];
    const state = view
      ? (index
        ? `Round ${view.round} of 3 · ${phase?.en || view.phase}${view.private ? ` · Your role: ${roleNamesEn[view.private.role] || view.private.role}` : " · Spectating"}`
        : `第 ${view.round} / 3 轮 · ${phase?.zh || view.phase}${view.private ? ` · 你的身份：${roles[view.private.role]}` : " · 旁观中"}`)
      : "";
    return `<p class="deception-hint-state">${esc(state)}</p><ol class="deception-hint-list">`
      + hintItems().map((entry, position) =>
        `<li class="${position === 0 ? "is-top" : ""}"><strong>${esc(entry.do[index])}</strong><span>${esc(index ? "Why: " : "理由：")}${esc(entry.why[index])}</span></li>`).join("")
      + "</ol>";
  }

  function renderPrivate() {
    const body = byId("PrivateBody"); body.replaceChildren();
    if (!view?.private) { body.append(node("p", "", "Spectating · no private information")); return; }
    body.append(node("p", "", `${roles[view.private.role]} · ${roleBriefs[view.private.role]}`));
    if (view.private.solution) {
      const s = view.private.solution;
      body.append(node("p", "", `答案：${name(s.player_id)} · ${label(s.means_id)} ＋ ${label(s.clue_id)}`));
    }
    if (view.private.allies?.length) body.append(node("p", "", `罪犯：${view.private.allies.map(name).join("、")}`));
    if (view.private.suspects) body.append(node("p", "", `目击到的两人：${view.private.suspects.map(name).join("、")}（不分凶手／帮凶）`));
  }

  function renderBoard() {
    if (!view) return;
    document.querySelectorAll("#deceptionDraft").forEach(n => n.remove());
    const board = byId("Scenes"); board.replaceChildren();
    let draftHost = board;
    if (!view.scenes.length) board.append(node("p", "deception-empty", view.game_over ? "📁 案件在报告发布前被破获。" : view.phase === "reversal" ? "👁️ 案件已破，等待目击者反转。" : view.phase === "crime" ? "🔒 等待凶手秘密定案" : "📍 等待法医选择地点"));
    for (const tile of view.scenes) {
      const open = expandedTile === tile.id;
      const section = node("article", `deception-scene${open ? " is-open" : ""}${tile.marker != null ? " is-marked" : ""}`);
      const toggle = button("", `scene:${tile.id}`, () => { expandedTile = open ? null : tile.id; renderBoard(); }, false, "deception-scene-toggle");
      toggle.setAttribute("aria-expanded", String(open));
      toggle.dataset.deceptionTip = tile.marker == null ? `${tile.zh} · 等待标记` : `${tile.zh} · 标记：${tile.options[tile.marker].zh} · ${tile.options[tile.marker].en}`;
      toggle.append(node("strong", "", `${tile.fixed ? "📌 " : ""}${tile.zh}`), node("span", "", tile.marker == null ? "○ 等待标记 · Expand" : `📍 ${tile.options[tile.marker].zh} · ${open ? "−" : "+"}`));
      section.append(toggle);
      if (open) {
        const options = node("div", "deception-options");
        tile.options.forEach((option, index) => {
          let item;
          if (legal("place_marker") && tile.marker == null) {
            item = button(option.zh, `option:${tile.id}:${index}`, () => { draft = {type: "place_marker", tile_id: tile.id, option: index}; renderBoard(); }, pending,
              `deception-option${draft?.tile_id === tile.id && draft?.option === index ? " is-selected" : ""}`);
          } else {
            item = node("span", `deception-marker${tile.marker === index ? " is-marked" : ""}`, `${tile.marker === index ? "📍 " : ""}${option.zh}`);
            item.tabIndex = 0; item.dataset.deceptionExplain = `option:${tile.id}:${index}`;
          }
          item.dataset.deceptionTip = `${option.zh} · ${option.en}${tile.marker === index ? "（法医已选择）" : ""}`;
          options.append(item);
        });
        section.append(options);
        if (draft?.type === "place_marker" && draft.tile_id === tile.id) draftHost = section;
      }
      board.append(section);
    }
    const locations = byId("LocationChoices"); locations.replaceChildren();
    if (view.locations.length) {
      const grid = node("div", "deception-location");
      view.locations.forEach(tile => {
        const item = button(tile.zh, `scene:${tile.id}`, () => { draft = {type: "choose_location", tile_id: tile.id}; renderBoard(); }, pending, `deception-location-option${draft?.tile_id === tile.id ? " is-selected" : ""}`);
        item.append(node("small", "", tile.options.map(o => o.zh).join(" · "))); grid.append(item);
      });
      locations.append(grid);
      if (draft?.type === "choose_location") draftHost = grid;
    }
    const replacement = byId("Replacement"); replacement.replaceChildren();
    if (view.replacement) {
      const tile = view.replacement, box = node("div", "deception-replacement");
      box.append(node("strong", "", `🔄 新报告：${tile.zh}`), node("p", "", "选择要替换的旧板，再选一项描述。"));
      const targets = node("div", "deception-replace-targets");
      view.scenes.filter(t => !t.fixed).forEach(t => targets.append(button(t.zh, `scene:${t.id}`, () => {
        replaceId = t.id; if (draft?.type === "replace_scene") draft.replace_id = t.id; renderBoard();
      }, pending, replaceId === t.id ? "is-selected" : "")));
      box.append(targets);
      const options = node("div", "deception-options");
      tile.options.forEach((option, index) => options.append(button(option.zh, `option:${tile.id}:${index}`, () => {
        draft = {type: "replace_scene", tile_id: tile.id, replace_id: replaceId, option: index}; renderBoard();
      }, pending, `deception-option${draft?.option === index ? " is-selected" : ""}`)));
      box.append(options); replacement.append(box);
      if (draft?.type === "replace_scene") draftHost = box;
    }
    if (draft) {
      const tile = [...view.scenes, ...view.locations, view.replacement].find(t => t?.id === draft.tile_id);
      const prefix = draft.type === "replace_scene" ? (draft.replace_id ? `替换 ${tileName(draft.replace_id)} → ` : "先在上方选择要替换的旧板 → ") : "";
      const message = draft.type === "choose_location" ? `采用 ${tile.zh}？` : `${prefix}${tile.zh}：${tile.options[draft.option].zh}`;
      const payload = {...draft}; delete payload.type;
      const box = node("div", "deception-draft"); box.id = "deceptionDraft";
      confirms(box, message, () => dispatch(draft.type, payload), draft.type !== "replace_scene" || !!draft.replace_id);
      draftHost.append(box);
    }
  }

  function suspects() { return view ? view.players.filter(p => p.player_id !== view.forensic_id) : []; }
  function tabsMode(list) {
    return mobileLayout.matches && list.length > 1 && !legal("choose_crime") && !legal("identify_witness");
  }
  function renderTabs(list, on) {
    const tabs = byId("Tabs"); tabs.classList.toggle("hidden", !on); tabs.replaceChildren();
    if (!on) return;
    for (const p of list) {
      const active = p.player_id === activeSuspect;
      const tab = button("", `tab:${p.player_id}`, () => {
        activeSuspect = p.player_id;
        if (selected.target_id && selected.target_id !== p.player_id) selected = {};
        renderPlayers();
      }, false, `deception-tab${active ? " is-active" : ""}`);
      tab.setAttribute("role", "tab"); tab.setAttribute("aria-selected", String(active));
      tab.dataset.deceptionTip = p.name;
      tab.append(dot(p.player_id), node("span", "deception-tab-name", `${p.name}${p.player_id === view.you ? " · You" : ""}`),
        node("span", "deception-tab-marks", [p.badge ? "🛡️" : "○", p.player_id === view.current_turn && view.phase === "presentation" ? "💬" : ""].filter(Boolean).join(" ")));
      tabs.append(tab);
    }
  }
  function renderSuspect(p) {
    const section = node("article", `deception-suspect${p.player_id === view.current_turn && view.phase === "presentation" ? " is-speaking" : ""}`);
    section.dataset.player = p.player_id;
    const head = node("div", "deception-suspect-header"), who = node("div", "deception-suspect-name");
    who.append(dot(p.player_id), node("span", "deception-suspect-label", `${p.name}${p.player_id === view.you ? " · You" : ""}`),
      node("span", "deception-player-role", [p.role ? roles[p.role] : "身份未知", p.is_bot ? "Bot" : "", p.player_id === view.current_turn && view.phase === "presentation" ? "💬 陈述中" : ""].filter(Boolean).join(" · ")));
    who.tabIndex = 0; who.dataset.deceptionExplain = `suspect:${p.player_id}`;
    who.dataset.deceptionTip = `${p.name}${p.role ? ` · ${roles[p.role]}` : " · 身份未知"}`;
    const badge = node("span", "deception-badge", p.badge ? "🛡️" : "○"); badge.tabIndex = 0; badge.dataset.deceptionExplain = "badge";
    badge.dataset.deceptionTip = p.badge ? "警徽（🛡️）：尚有一次指认机会。" : "警徽（○）：已使用指认机会，仍可讨论和陈述。";
    head.append(who, badge); section.append(head);
    const canSelect = (legal("choose_crime") && p.player_id === view.you) || (legal("accuse") && p.player_id !== view.you);
    for (const [key, title] of [["means", "🗡️ 手段 · MEANS"], ["clues", "🧩 线索 · CLUES"]]) {
      const hand = node("div", `deception-hand ${key}`); hand.append(node("div", "deception-hand-title", title));
      const cards = node("div", "deception-cards");
      for (const c of p[key]) {
        const field = key === "means" ? "means_id" : "clue_id";
        const chosen = selected.target_id === p.player_id && selected[field] === c.id;
        const answer = view.solution?.[field] === c.id;
        const item = button("", `card:${c.id}`, () => {
          if (selected.target_id !== p.player_id) selected = {target_id: p.player_id};
          selected[field] = selected[field] === c.id ? null : c.id;
          renderPlayers();
        }, !canSelect || pending, `deception-card${chosen ? " is-selected" : ""}${answer ? " is-answer" : ""}`);
        item.dataset.card = c.id; item.setAttribute("aria-pressed", String(chosen));
        item.setAttribute("aria-label", `${c.zh} · ${c.en}`); item.dataset.deceptionTip = `${c.emoji} ${c.zh} · ${c.en}`;
        item.append(node("span", "deception-card-icon", c.emoji), node("span", "deception-card-label", c.zh)); cards.append(item);
      }
      hand.append(cards); section.append(hand);
    }
    if (selected.target_id === p.player_id && canSelect) {
      const confirm = node("div", "deception-pair-confirm");
      const choosing = legal("choose_crime"), payload = {means_id: selected.means_id, clue_id: selected.clue_id};
      if (!choosing) payload.target_id = p.player_id;
      confirms(confirm, `${choosing ? "秘密定案" : "消耗 🛡️ 指认"}：${label(selected.means_id)} ＋ ${label(selected.clue_id)}`,
        () => dispatch(choosing ? "choose_crime" : "accuse", payload), !!(selected.means_id && selected.clue_id));
      section.append(confirm);
    }
    if (legal("identify_witness") && p.player_id !== view.you) {
      section.append(button("👁️ Choose Witness", "witness", () => { selected = {target_id: p.player_id, witness: true}; renderPlayers(); }, pending, "deception-witness-button"));
      if (selected.target_id === p.player_id && selected.witness) {
        const confirm = node("div", "deception-pair-confirm"); confirms(confirm, `认定 ${p.name} 是目击者？`, () => dispatch("identify_witness", {target_id: p.player_id})); section.append(confirm);
      }
    }
    return section;
  }
  function renderPlayers() {
    if (!view) return;
    const area = byId("Players"); area.replaceChildren();
    const list = suspects();
    if (selected.target_id && list.some(p => p.player_id === selected.target_id)) activeSuspect = selected.target_id;
    else if (!list.some(p => p.player_id === activeSuspect)) activeSuspect = (list.find(p => p.player_id === view.you) || list[0])?.player_id ?? null;
    const tabsOn = tabsMode(list);
    renderTabs(list, tabsOn);
    const shown = tabsOn ? list.filter(p => p.player_id === activeSuspect) : list;
    for (const p of shown) area.append(renderSuspect(p));
  }
  function historyText(entry) {
    if (entry.type === "marker") return `📍 ${tileName(entry.tile_id)}：${[...view.scenes, ...view.discarded_scenes].find(t => t.id === entry.tile_id)?.options[entry.option]?.zh || "—"}`;
    if (entry.type === "replacement") return `🔄 ${tileName(entry.replaced_id)} → ${tileName(entry.tile_id)}：${[...view.scenes, ...view.discarded_scenes].find(t => t.id === entry.tile_id)?.options[entry.option]?.zh || "—"}`;
    if (entry.type === "accusation") return `${entry.correct ? "✅" : "❌"} ${name(entry.player_id)} 指认 ${name(entry.target_id)}：${label(entry.means_id)} ＋ ${label(entry.clue_id)} · ${entry.correct ? "正确" : "不正确"}`;
    if (entry.type === "presented") return `💬 ${name(entry.player_id)} 完成陈述`;
    if (entry.type === "witness_guess") return `👁️ ${name(entry.player_id)} · ${entry.correct ? "找到目击者" : "不是目击者"}`;
    return {crime_selected: "🔒 秘密案件已确定", location: "📍 地点板已选定", presentations: "💬 开始轮流陈述", new_round: "🔎 新一轮调查"}[entry.type] || entry.type;
  }
  function renderHistory() {
    const messages = byId("Messages"), nearBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 40, oldTop = messages.scrollTop;
    messages.replaceChildren();
    const chat = view.history.filter(e => e.type === "message");
    if (!chat.length) messages.append(node("li", "deception-empty", view.game_over ? "案件已结。" : view.phase === "reversal" ? "凶手与帮凶可讨论目击者身份。" : view.scenes.some(t => t.marker != null) ? "暂无讨论消息。" : "讨论将在第一枚标记后开放。"));
    for (const entry of chat) {
      const li = node("li"); li.append(dot(entry.player_id), node("strong", "", `${name(entry.player_id)}: `), document.createTextNode(entry.text)); messages.append(li);
    }
    messages.scrollTop = nearBottom ? messages.scrollHeight : oldTop;
    const history = byId("History"), scroll = history.scrollTop; history.replaceChildren();
    view.history.filter(e => e.type !== "message").forEach(entry => history.append(node("li", "", `R${entry.round} · ${historyText(entry)}`)));
    history.scrollTop = scroll;
  }
  function renderResult() {
    const result = byId("Result"); result.replaceChildren(); result.classList.toggle("hidden", !view.solution);
    if (!view.solution) return;
    const s = view.solution;
    result.append(node("strong", "", view.game_over ? view.winner_team === "murderer" ? "🎭 凶手阵营获胜" : "🔎 侦探阵营获胜" : "👁️ 目击者反转"),
      node("div", "deception-answer", `凶手：${name(s.player_id)} · ${label(s.means_id)} ＋ ${label(s.clue_id)}`));
    if (!view.game_over) return;
    const reasons = {solved: "两项证据均被正确指认。", badges_exhausted: "全部警徽已用尽，案件未破。", three_rounds: "三轮陈述结束，案件未破。", witness_found: "凶手成功找出目击者，反转获胜。", witness_safe: "凶手未找到目击者。"};
    result.append(node("div", "", reasons[view.end_reason] || ""));
    const roster = node("ul", "deception-roster"); roster.dataset.deceptionExplain = "roster"; roster.tabIndex = 0;
    roster.dataset.deceptionTip = "结案名单：公开每位玩家的身份，奖杯（🏆）标出获胜的一方。";
    const winners = view.winner_ids || [];
    for (const p of view.players) {
      const li = node("li");
      li.append(dot(p.player_id), node("span", "deception-roster-name", `${p.name}${p.player_id === view.you ? " · You" : ""}`),
        node("span", "deception-roster-role", roles[p.role] || "—"), node("span", "deception-roster-win", winners.includes(p.player_id) ? "🏆" : ""));
      roster.append(li);
    }
    result.append(roster);
  }
  function render() {
    if (!view) return;
    syncExplain();
    const role = view.private?.role;
    text("Round", `🔎 ${view.round} / 3`);
    text("BadgeCount", `🛡️ ${view.players.filter(p => p.badge && p.player_id !== view.forensic_id).length}`);
    text("ForensicName", `🔬 法医：${name(view.forensic_id)}`);
    const states = {crime: legal("choose_crime") ? "从你自己的牌中秘密选择一对答案" : "等待凶手秘密定案", scene_setup: legal("choose_location") ? "选择一组地点板并确认" : "法医正在选择地点板", evidence: legal("place_marker") ? (view.round === 1 ? "法医依次放置六枚标记" : "法医替换一张场景板") : (view.round === 1 ? "法医正在放置标记" : "法医正在替换场景板"), discussion: "自由讨论 · 法医准备好后开始陈述", presentation: `轮流陈述 · ${name(view.current_turn)}`, round_review: "本轮结束 · 查看报告后全员确认", reversal: "案件已破 · 凶手尝试找出目击者", game_over: "案件已结 · 身份与答案公开"};
    text("Status", states[view.phase] || view.phase);
    text("SelectionHint", legal("choose_crime") ? "选择自己的手段 + 线索" : legal("identify_witness") ? "选择目击者" : legal("accuse") ? "同一人的手段 + 线索" : "公开牌面");
    text("Speaker", view.phase === "presentation" ? (view.current_turn === view.you ? "💬 轮到你陈述" : `💬 ${name(view.current_turn)} 陈述中`) : role === "forensic" ? "🔬 法医不可发言" : "");
    text("Ready", view.phase === "round_review" ? `${view.next_round_ready.length} / ${view.players.length} ready` : "");
    text("DiscussionMeta", view.phase === "presentation" ? `${name(view.current_turn)}` : "");
    const present = byId("Present"), finish = byId("Finish"), next = byId("Next");
    present.classList.toggle("hidden", !(view.phase === "discussion" && role === "forensic"));
    present.disabled = !available("start_presentations");
    finish.classList.toggle("hidden", !(view.phase === "presentation" && view.current_turn === view.you));
    finish.disabled = !available("end_presentation");
    next.classList.toggle("hidden", view.phase !== "round_review");
    next.disabled = !available("next_round");
    const canTalk = available("discuss");
    byId("ChatInput").disabled = !canTalk; byId("Send").disabled = !canTalk;
    if (canTalk && !discussOpened) { byId("Discussion").open = true; discussOpened = true; }
    if (!canTalk) discussOpened = false;
    const latestAccusation = view.accusations[view.accusations.length - 1];
    byId("Verdict").classList.toggle("hidden", !latestAccusation || !!view.solution);
    text("Verdict", latestAccusation ? historyText(latestAccusation) : "");
    renderPrivate(); renderBoard(); renderPlayers(); renderHistory(); renderResult(); renderTags();
    deceptionHintWidget?.refresh();
  }

  // ---- Quick tags ---------------------------------------------------------
  // Tap-to-fill words for the discussion box: the players, their means and
  // clues, and the markers the forensic scientist has placed. Every tag wears
  // the seat colour of whoever owns it. Desktop keeps the tray inline above
  // the input; phones dock it at the bottom of the screen as a drawer.
  const TAG_CATS = [["players", "👤 玩家"], ["means", "🗡️ 手段"], ["clues", "🧩 线索"], ["scene", "📍 现场"]];
  const TAG_EMPTY = {players: "暂无玩家。", means: "牌面尚未发放。", clues: "牌面尚未发放。", scene: "法医还没放下标记(📍)。"};
  // Long names are clipped on the pill only; the full text still fills the input.
  const clip = (value, max) => { const s = String(value ?? ""); return s.length > max ? `${s.slice(0, max - 1)}…` : s; };
  function rgba(hex, alpha) {
    const value = parseInt(String(hex).replace("#", ""), 16);
    return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
  }
  function tagData() {
    const data = {players: [], means: [], clues: [], scene: []};
    if (!view) return data;
    for (const p of view.players) {
      const suffix = [p.player_id === view.you ? "（你）" : "", p.player_id === view.forensic_id ? "🔬" : ""].filter(Boolean).join(" ");
      data.players.push({key: `p:${p.player_id}`, text: clip(p.name, 24), badge: suffix, insert: p.name,
        color: seatColor(p.player_id), tip: `玩家：${p.name}${suffix ? ` ${suffix}` : ""}`});
      if (p.player_id === view.forensic_id) continue;
      for (const kind of ["means", "clues"]) {
        const zh = kind === "means" ? "手段(🗡️)" : "线索(🧩)";
        for (const c of p[kind]) {
          data[kind].push({key: `${kind}:${c.id}`, text: `${c.emoji} ${c.zh}`, owner: clip(p.name, 14), insert: c.zh,
            color: seatColor(p.player_id), tip: `${p.name} 的${zh}：${c.emoji} ${c.zh} · ${c.en}`});
        }
      }
    }
    for (const tile of view.scenes) {
      const option = tile.marker == null ? null : tile.options[tile.marker];
      if (!option) continue;
      data.scene.push({key: `s:${tile.id}`, text: option.zh, owner: clip(tile.zh, 14), insert: option.zh,
        color: seatColor(view.forensic_id), tip: `现场标记(📍) ${tile.zh}：${option.zh} · ${option.en}`});
    }
    return data;
  }
  function insertTag(value) {
    const input = byId("ChatInput");
    if (!value || !input || input.disabled) return;
    const limit = input.maxLength > 0 ? input.maxLength : 300;
    const focused = document.activeElement === input;
    const start = focused ? (input.selectionStart ?? input.value.length) : input.value.length;
    const end = focused ? (input.selectionEnd ?? input.value.length) : input.value.length;
    const before = input.value.slice(0, start), after = input.value.slice(end);
    const lead = before && !/\s$/.test(before) ? " " : "";
    const tail = after && !/^\s/.test(after) ? " " : "";
    const room = limit - before.length - after.length;
    if (room <= 0) { input.focus(); return; }
    const chunk = `${lead}${value}${tail}`.slice(0, room);
    input.value = `${before}${chunk}${after}`;
    const caret = before.length + chunk.length;
    input.focus();
    try { input.setSelectionRange(caret, caret); } catch (_) {}
    input.dispatchEvent(new Event("input", {bubbles: true}));
  }
  function syncDockSpace() {
    const tray = byId("Tags");
    if (!mobileLayout.matches) { panel.style.removeProperty("--dc-dock"); return; }
    panel.style.setProperty("--dc-dock", `${tray.classList.contains("hidden") ? 0 : tray.offsetHeight}px`);
  }
  function syncKeyboardInset() {
    const vv = window.visualViewport;
    const inset = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
    panel.style.setProperty("--dc-kb", `${Math.round(inset)}px`);
    syncDockSpace();
  }
  function setTagsOpen(open) {
    tagsOpen = open;
    byId("Tags").classList.toggle("is-open", open);
    byId("TagsToggle").setAttribute("aria-expanded", String(open));
    syncDockSpace();
    // The open drawer would sit on top of the message box; keep it reachable.
    if (open && mobileLayout.matches && view) {
      const overlap = byId("ChatForm").getBoundingClientRect().bottom - byId("Tags").getBoundingClientRect().top;
      if (overlap > -6 && typeof window.scrollBy === "function") window.scrollBy(0, overlap + 12);
    }
  }
  function placeTags() {
    const tray = byId("Tags");
    if (mobileLayout.matches) panel.append(tray);
    else byId("Discussion").insertBefore(tray, byId("ChatForm"));
    setTagsOpen(false);
  }
  function renderTags() {
    const tray = byId("Tags");
    const visible = !!view && !view.game_over && !!view.private && view.private.role !== "forensic";
    tray.classList.toggle("hidden", !visible);
    if (!visible) { tagKey = ""; syncDockSpace(); return; }
    const enabled = available("discuss"), data = tagData();
    const key = JSON.stringify([tagCategory, enabled, data]);
    if (key === tagKey) { syncDockSpace(); return; }
    tagKey = key;
    const cats = byId("TagsCats"); cats.replaceChildren();
    for (const [id, label] of TAG_CATS) {
      const active = id === tagCategory;
      const chip = button(label, "tags", () => { tagCategory = id; renderTags(); }, false, `deception-tag-cat${active ? " is-active" : ""}`);
      chip.setAttribute("role", "tab"); chip.setAttribute("aria-selected", String(active));
      chip.dataset.tagCat = id;
      cats.append(chip);
    }
    const list = byId("TagsList"); list.replaceChildren();
    const items = data[tagCategory] || [];
    list.setAttribute("aria-label", TAG_CATS.find(([id]) => id === tagCategory)?.[1] || tagCategory);
    if (!items.length) list.append(node("p", "deception-empty", TAG_EMPTY[tagCategory] || "—"));
    for (const item of items) {
      const tag = button("", null, () => insertTag(item.insert), !enabled, "deception-tag");
      tag.dataset.tag = item.key; tag.dataset.insert = item.insert;
      tag.dataset.deceptionTip = item.tip; tag.setAttribute("aria-label", item.tip);
      tag.style.background = rgba(item.color, 0.16);
      tag.style.borderColor = rgba(item.color, 0.55);
      const d = node("span", "deception-dot"); d.style.setProperty("--dc-seat", item.color); d.setAttribute("aria-hidden", "true");
      tag.append(d);
      if (item.owner) tag.append(node("span", "deception-tag-owner", item.owner));
      tag.append(node("span", "deception-tag-text", item.text));
      if (item.badge) tag.append(node("span", "deception-tag-badge", item.badge));
      list.append(tag);
    }
    list.scrollTop = 0;
    text("TagsHint", enabled ? "" : "现在不能发言，轮到你可以发言时再点词条。");
    syncDockSpace();
  }

  function hideTip() { clearTimeout(tipTimer); tooltip.classList.add("hidden"); }
  function showTip(target, temporary = false) {
    hideTip(); if (!target) return;
    tooltip.textContent = target.dataset.deceptionTip; tooltip.classList.remove("hidden");
    const r = target.getBoundingClientRect(), box = tooltip.getBoundingClientRect();
    tooltip.style.left = `${Math.max(12, Math.min(r.left, innerWidth - box.width - 12))}px`;
    tooltip.style.top = `${Math.max(12, Math.min(r.bottom + 7, innerHeight - box.height - 12))}px`;
    if (temporary) tipTimer = setTimeout(hideTip, 3000);
  }
  function targetAt(event, attribute) {
    return event.target.closest(`[${attribute}]`) || [...panel.querySelectorAll(`[${attribute}]`)].find(n => {
      const r = n.getBoundingClientRect();
      return r.width && r.height && event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom;
    });
  }
  // Touch taps only explain static icons. Anything interactive performs its
  // action instead of popping a floating tip (DEV_GUIDE).
  const isInteractive = n => !!n?.closest("button, input, select, textarea, a, summary, [role='tab']");
  document.addEventListener("keydown", event => {
    if (panel.classList.contains("hidden")) return;
    if (event.key === "Escape") { hideTip(); if (hasSelection()) clearSelection(); }
  }, true);
  panel.addEventListener("pointerover", event => { if (event.pointerType === "mouse") showTip(event.target.closest("[data-deception-tip]")); });
  panel.addEventListener("pointerout", event => { if (event.pointerType === "mouse") hideTip(); });
  panel.addEventListener("pointerdown", event => {
    if (event.pointerType !== "touch") return;
    const target = targetAt(event, "data-deception-tip");
    if (target && !isInteractive(target)) showTip(target, true);
  });
  panel.addEventListener("focusin", event => { if (event.target.matches?.(":focus-visible")) showTip(event.target.closest("[data-deception-tip]"), true); });
  panel.addEventListener("focusout", hideTip);
  panel.addEventListener("click", event => {
    const tipTarget = event.target.closest("[data-deception-tip]");
    if (tipTarget && !isInteractive(tipTarget)) showTip(tipTarget, true);
    if (!event.target.closest("button, input, a, summary, .deception-draft, .deception-pair-confirm") && hasSelection()) clearSelection();
  });
  document.addEventListener("scroll", hideTip, true); window.addEventListener("resize", hideTip); window.addEventListener("blur", hideTip);
  byId("Present").addEventListener("click", () => dispatch("start_presentations"));
  byId("Finish").addEventListener("click", () => dispatch("end_presentation"));
  byId("Next").addEventListener("click", () => dispatch("next_round"));
  byId("ChatForm").addEventListener("submit", event => {
    event.preventDefault(); const message = byId("ChatInput").value.trim();
    if (message && available("discuss")) { dispatch("discuss", {text: message}); byId("ChatInput").value = ""; }
  });
  byId("TagsToggle").addEventListener("click", () => setTagsOpen(!tagsOpen));
  byId("Witness").addEventListener("change", () => { if (byId("Witness").checked) byId("Accomplice").checked = true; });
  byId("Accomplice").addEventListener("change", () => { if (!byId("Accomplice").checked) byId("Witness").checked = false; });
  if (agentToggle) {
    agentToggle.addEventListener("change", async () => {
      const api = window.obgRoomAgent;
      if (!api?.setEnabled) { agentToggle.checked = false; return; }
      const wantsAgent = agentToggle.checked;
      agentEnablePending = true; agentEnableError = "";
      updateDeceptionAgentRow();
      const response = await api.setEnabled(wantsAgent);
      agentEnablePending = false;
      agentEnableError = response?.ok ? "" : response?.message || "无法更新房间的 Agent 开关。";
      updateDeceptionAgentRow();
    });
  }

  function clearState() {
    view = null; pending = false; selected = {}; draft = null; replaceId = null; expandedTile = null; caseKey = null;
    activeSuspect = null; discussOpened = false;
    tagsOpen = false; tagKey = ""; tagCategory = "players";
    clearTimeout(pendingTimer); hideTip();
    byId("Private").open = false; byId("ChatInput").value = "";
    byId("Tags").classList.add("hidden"); byId("Tags").classList.remove("is-open");
    ["TagsCats", "TagsList"].forEach(id => byId(id).replaceChildren()); text("TagsHint", "");
    ["Scenes", "Players", "Messages", "History", "PrivateBody", "LocationChoices", "Replacement", "Result", "Verdict", "Tabs"].forEach(id => byId(id).replaceChildren());
    document.querySelectorAll("#deceptionDraft").forEach(n => n.remove());
    byId("Tabs").classList.add("hidden");
    ["Result", "Verdict", "Next", "Present", "Finish"].forEach(id => byId(id).classList.add("hidden"));
    ["Present", "Finish", "Next", "Send", "ChatInput"].forEach(id => { byId(id).disabled = true; });
    text("Status", "Waiting to start"); text("Ready", ""); text("Speaker", ""); text("DiscussionMeta", "");
    text("Round", "🔎 — / 3"); text("BadgeCount", "🛡️ —");
  }
  // Lobby switch for the room Agent. It only replaces bot decisions: their
  // discussion turns, accusations, and the forensic bot's markers. Prompts
  // never carry more than the sponsor can already see from their own seat.
  function updateDeceptionAgentRow() {
    const state = typeof currentRoomState === "undefined" ? null : currentRoomState;
    const showRow = Boolean(state && state.game_type === "deception" && state.status === "lobby");
    if (agentRow) {
      agentRow.classList.toggle("hidden", !showRow);
      agentRow.setAttribute("aria-hidden", String(!showRow));
    }
    if (!showRow || !agentToggle || !agentHint) return;
    const agent = state.agent || null;
    const local = Boolean(window.obgRoomAgent?.hasLocalConfig?.());
    const enabled = Boolean(agent?.enabled);
    agentToggle.checked = enabled;
    agentToggle.disabled = !local || agentEnablePending;
    let text = "开启后，机器人座位的发言、指认与法医标记由你的 Agent 决定（只使用你本来就能看到的信息）。";
    if (enabled && agent.configured) {
      text = "Agent 已就绪：机器人座位的发言、指认与法医标记由 Agent 决定（只使用你本来就能看到的信息）。";
    } else if (enabled && !local) {
      text = "房间已开启 Agent，但本机没有 Agent 设置；请让开启它的玩家完成配置。";
    } else if (enabled) {
      text = agentEnableError || "正在把 Agent 设置发送到房间…";
    } else if (!local) {
      text = "先到 Settings → Agent 保存 Agent 设置，才能在这里开启。";
    } else if (agentEnableError) {
      text = agentEnableError;
    }
    agentHint.textContent = text;
  }

  const previousDeceptionAgentSettingsChanged = window.obgOnAgentSettingsChanged;
  window.obgOnAgentSettingsChanged = () => {
    if (typeof previousDeceptionAgentSettingsChanged === "function") previousDeceptionAgentSettingsChanged();
    updateDeceptionAgentRow();
  };

  function syncConfig(state) {
    const visible = state?.game_type === "deception" && state.status === "lobby";
    updateDeceptionAgentRow();
    byId("ConfigBox").classList.toggle("hidden", !visible); byId("ConfigBox").setAttribute("aria-hidden", String(!visible));
    if (state?.game_type !== "deception") return;
    const signature = JSON.stringify([state.room_id, state.game_config]);
    if (signature !== configKey) {
      byId("CardCount").value = String(state.game_config?.cards_per_type || 4);
      byId("Accomplice").checked = !!state.game_config?.accomplice; byId("Witness").checked = !!state.game_config?.witness; configKey = signature;
    }
    const enoughPlayers = state.players?.length >= 6;
    byId("Accomplice").disabled = !enoughPlayers; byId("Witness").disabled = !enoughPlayers;
    if (!enoughPlayers) { byId("Accomplice").checked = false; byId("Witness").checked = false; }
    if (visible && view) clearState();
  }
  window.getDeceptionConfig = () => ({cards_per_type: Number(byId("CardCount").value), accomplice: byId("Accomplice").checked, witness: byId("Witness").checked});
  window.renderDeceptionGameState = data => {
    if (data?.view?.game_id !== "deception" || currentGameType !== "deception" || (data.room_id && data.room_id !== currentRoomState?.room_id)) return;
    const incoming = data.view, signature = `${incoming.case_token}:${incoming.round}`;
    if (signature !== caseKey) { selected = {}; draft = null; replaceId = null; expandedTile = null; if (!caseKey || incoming.case_token !== view?.case_token) byId("Private").open = false; caseKey = signature; }
    if (draft && !incoming.legal_actions.includes(draft.type)) draft = null;
    if (!incoming.legal_actions.some(k => ["choose_crime", "accuse", "identify_witness"].includes(k))) selected = {};
    if (view?.phase !== incoming.phase) { draft = null; replaceId = null; }
    if (!view || view.revision !== incoming.revision) { pending = false; clearTimeout(pendingTimer); }
    view = incoming; hideTip(); render();
  };
  window.showDeceptionHeaderActions = visible => {
    header.style.display = visible ? "flex" : "none";
    if (!visible) { clearState(); byId("ConfigBox").classList.add("hidden"); }
    else if (typeof currentRoomState !== "undefined") syncConfig(currentRoomState);
  };
  function init() {
    byId("Discussion").open = !mobileLayout.matches;
    placeTags(); syncKeyboardInset();
    window.visualViewport?.addEventListener("resize", syncKeyboardInset);
    window.visualViewport?.addEventListener("scroll", syncKeyboardInset);
    if (typeof ResizeObserver === "function") new ResizeObserver(syncDockSpace).observe(byId("Tags"));
    mobileLayout.addEventListener("change", event => { placeTags(); byId("Discussion").open = !event.matches; discussOpened = false; if (view) render(); });
    socket.on("room:state", syncConfig);
    socket.on("system:error", () => { pending = false; clearTimeout(pendingTimer); if (view) render(); });
    socket.on("disconnect", () => { pending = false; clearTimeout(pendingTimer); hideTip(); if (view) render(); });
    socket.on("connect", () => { if (view) render(); });
    if (typeof currentRoomState !== "undefined") syncConfig(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === "deception") window.renderDeceptionGameState(lastGameStatePayload);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, {once: true}); else init();
})();
