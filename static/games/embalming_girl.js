/* Embalming Girl (冰冷的她醒来之前) — board script.
   The panel is the table: status, embalming pile, players, decision tray,
   your hand and the final settlement. Help / Explain / Hint come from the
   shared widgets in shared_help.js; card text comes from the server view
   (view.card_types) and falls back to the reference table below. */
(function () {
  "use strict";

  const CARD_REFERENCE = [
    {
      kind: "lady", row: "top", count: 3, mp: 1, priority: 4, icon: "🎀",
      name: { zh: "大小姐", en: "Lady" },
      ability: {
        zh: "随机抽另一名玩家的 1 张手牌，再背面给他 1 张（可以给刚抽到的那张）。",
        en: "Randomly draw 1 card from another player's hand, then give that player 1 card face down (you may return the card you drew)."
      },
      win: { zh: "没有被监禁则胜（与调和成败无关）", en: "Win if you are not imprisoned (whatever happens to the embalming)" }
    },
    {
      kind: "library", row: "top", count: 3, mp: 1, priority: 4, icon: "📚",
      name: { zh: "图书委员", en: "Library Committee" },
      ability: {
        zh: "查看调和堆里的全部牌（顺序不变）。",
        en: "Look at every card in the embalming pile (their order does not change)."
      },
      win: { zh: "调和成功则胜", en: "Win if the embalming succeeds" }
    },
    {
      kind: "newspaper", row: "top", count: 3, mp: 1, priority: 4, icon: "📰",
      name: { zh: "新闻部", en: "Newspaper Club" },
      ability: {
        zh: "每名还没结束的玩家各选 1 张手牌，背面传给左手边还没结束的玩家。",
        en: "Every unfinished player picks 1 hand card and passes it face down to the next unfinished player on the left."
      },
      win: { zh: "调和成功则胜", en: "Win if the embalming succeeds" }
    },
    {
      kind: "homecoming", row: "top", count: 3, mp: 0, priority: 5, icon: "🏠",
      name: { zh: "归宅部", en: "Homecoming Club" },
      ability: {
        zh: "把调和堆里的 1 张牌和自己手牌里的 1 张交换。",
        en: "Swap 1 card in the embalming pile with 1 card in your hand."
      },
      win: { zh: "没有人获胜时获胜", en: "Win if nobody else wins" }
    },
    {
      kind: "class_committee", row: "middle", count: 2, mp: 2, priority: 4, icon: "📋",
      name: { zh: "班长", en: "Class Committee" },
      ability: {
        zh: "选另一名玩家，你和他各选 1 张手牌，背面交换。",
        en: "Choose another player. You each pick 1 hand card and exchange them face down."
      },
      win: { zh: "调和成功则胜", en: "Win if the embalming succeeds" }
    },
    {
      kind: "discipline", row: "middle", count: 2, mp: 1, priority: 4, icon: "🛡️",
      name: { zh: "风纪委员", en: "Disciplinary Committee" },
      ability: {
        zh: "查看另一名玩家的全部手牌。",
        en: "Look at all the cards in another player's hand."
      },
      win: { zh: "调和成功则胜", en: "Win if the embalming succeeds" }
    },
    {
      kind: "talent", row: "middle", count: 2, mp: 2, priority: 4, icon: "🎓",
      name: { zh: "优等生", en: "Talent" },
      ability: {
        zh: "其他玩家闭眼，持有犯人的人吐舌头，再睁眼。你会知道谁吐了舌头，外星人可以假装成犯人。",
        en: "Everyone else closes their eyes and whoever holds the Criminal sticks out their tongue. You learn who did, and the Alien may pretend to be the Criminal."
      },
      win: { zh: "调和成功则胜", en: "Win if the embalming succeeds" }
    },
    {
      kind: "health", row: "middle", count: 2, mp: 1, priority: 4, icon: "💉",
      name: { zh: "保健委员", en: "Health Committee" },
      ability: {
        zh: "从另一名玩家已正面使用的牌里选 1 张（不能是保健委员），加入自己的手牌。",
        en: "Take 1 face-up used card from another player (not a Health Committee card) into your hand."
      },
      win: { zh: "调和成功则胜", en: "Win if the embalming succeeds" }
    },
    {
      kind: "president", row: "bottom", count: 1, mp: 3, priority: 4, icon: "🏅",
      name: { zh: "学生会长", en: "Student President" },
      ability: {
        zh: "没有效果。开局持有这张牌的人是起始玩家，需要公开声明。",
        en: "No effect. Whoever holds this card at the start is the first player and must say so."
      },
      win: { zh: "调和成功则胜", en: "Win if the embalming succeeds" }
    },
    {
      kind: "criminal", row: "bottom", count: 1, mp: 0, priority: 3, icon: "⛓️",
      name: { zh: "犯人", en: "Criminal" },
      ability: {
        zh: "不能正面或背面使用，只能被其他能力移动。",
        en: "Cannot be used face up or face down. It only moves through abilities."
      },
      win: { zh: "没有被监禁则胜", en: "Win if you are not imprisoned" }
    },
    {
      kind: "accomplice", row: "bottom", count: 1, mp: 0, priority: 3, icon: "🎭",
      name: { zh: "共犯", en: "Accomplice" },
      ability: {
        zh: "把某名玩家面前的 1 张质疑牌，移到另一名玩家（不能是自己）面前。",
        en: "Move 1 suspicion card from one player to another player (not yourself)."
      },
      win: { zh: "犯人获胜则胜", en: "Win if the Criminal wins" }
    },
    {
      kind: "alien", row: "bottom", count: 1, mp: -1, priority: 1, icon: "👽",
      name: { zh: "外星人", en: "Alien" },
      ability: {
        zh: "没有效果。优等生发动时，你可以假装成犯人吐舌头。",
        en: "No effect. When the Talent is used you may pretend to be the Criminal and stick out your tongue."
      },
      win: { zh: "被监禁则胜", en: "Win if you are imprisoned" }
    },
    {
      kind: "infected", row: "bottom", count: 1, mp: 0, priority: 2, icon: "☣️",
      name: { zh: "感染者", en: "Infected" },
      ability: {
        zh: "下个回合开始时，如果这张牌还在已使用区，就从调和堆拿 1 张加入手牌（打出后至少还要剩 2 张手牌才有效）。",
        en: "At the start of your next turn, if this card is still among your used cards, take 1 card from the embalming pile into your hand (you must still hold at least 2 cards after playing it)."
      },
      win: { zh: "调和失败则胜", en: "Win if the embalming fails" }
    }
  ];
  const REFERENCE = {};
  CARD_REFERENCE.forEach((entry) => { REFERENCE[entry.kind] = entry; });

  // Compact win labels for the small card face. The full sentence stays in the
  // tooltip, Explain and Help, where there is room for it.
  const WIN_SHORT = {
    lady: { zh: "未被监禁即胜", en: "Win if not imprisoned" },
    library: { zh: "调和成功则胜", en: "Win if embalming works" },
    newspaper: { zh: "调和成功则胜", en: "Win if embalming works" },
    homecoming: { zh: "无人获胜则胜", en: "Win if nobody wins" },
    class_committee: { zh: "调和成功则胜", en: "Win if embalming works" },
    discipline: { zh: "调和成功则胜", en: "Win if embalming works" },
    talent: { zh: "调和成功则胜", en: "Win if embalming works" },
    health: { zh: "调和成功则胜", en: "Win if embalming works" },
    president: { zh: "调和成功则胜", en: "Win if embalming works" },
    criminal: { zh: "未被监禁即胜", en: "Win if not imprisoned" },
    accomplice: { zh: "犯人获胜则胜", en: "Win with the Criminal" },
    alien: { zh: "被监禁则胜", en: "Win if imprisoned" },
    infected: { zh: "调和失败则胜", en: "Win if embalming fails" }
  };

  const TARGETED_SKILLS = ["lady", "class_committee", "discipline", "health"];
  const PENDING_KIND = {
    class_swap: "class_committee",
    lady_give: "lady",
    newspaper_pass: "newspaper",
    homecoming_swap: "homecoming",
    infected_take: "infected",
    health_take: "health",
    accomplice_move: "accomplice",
    talent_response: "talent"
  };
  const HAND_PICK_PENDING = ["class_swap", "lady_give", "newspaper_pass", "homecoming_swap"];
  const MODE_ORDER = ["skill", "embalm", "suspect"];
  const MODE_LABEL = {
    skill: { zh: "技能", en: "Skill" },
    embalm: { zh: "调和", en: "Embalm" },
    suspect: { zh: "质疑", en: "Suspect" }
  };
  const PRIORITY_TEXT = {
    1: { zh: "外星人 (👽) 被监禁", en: "Alien (👽) is imprisoned" },
    2: { zh: "感染者 (☣️) 且调和失败", en: "Infected (☣️) and the embalming fails" },
    3: { zh: "犯人 (⛓️) 没被监禁，共犯 (🎭) 一起赢", en: "Criminal (⛓️) is not imprisoned, Accomplice (🎭) wins with them" },
    4: { zh: "调和成功，或大小姐 (🎀) 没被监禁", en: "The embalming succeeds, or the Lady (🎀) is not imprisoned" },
    5: { zh: "前面没有人赢", en: "No earlier priority produced a winner" }
  };

  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
  const lang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
  const tr = (zhText, enText) => (lang() === "en" ? enText : zhText);

  const cardRows = (language) => CARD_REFERENCE.map((entry) =>
    `<tr><td>${esc(entry.name[language])} (${entry.icon})</td><td>${entry.mp}</td><td>${entry.priority}</td>`
    + `<td>${esc(entry.ability[language])}</td><td>${esc(entry.win[language])}</td></tr>`).join("");
  const cardRowsZh = cardRows("zh");
  const cardRowsEn = cardRows("en");

  const EMBALMING_GIRL_HELP = {
    gameId: "embalming_girl",
    title: { zh: "冰冷的她醒来之前", en: "Embalming Girl" },
    basic: {
      win: {
        zh: "每人最后手里只剩 1 张牌，它就是你的身份。调和堆的 MP 总和达到目标值算调和成功，再按优先级 1 到 5 判定谁赢。",
        en: "Everyone ends with 1 card in hand and that card is your identity. If the embalming pile's MP total reaches the target the embalming succeeds, then priorities 1 to 5 decide who wins."
      },
      turn: {
        zh: "每回合打 1 张手牌，三选一：正面发动技能，背面放进调和堆，或者背面放到别人面前当质疑牌。手牌剩 1 张就结束行动。",
        en: "Each turn play 1 hand card in one of three ways: face up for its skill, face down into the embalming pile, or face down in front of another player as a suspicion. You stop acting once 1 card is left in your hand."
      },
      key: {
        zh: "最后留下的那张牌决定你的胜利条件，所以每一回合都要想清楚把哪张牌留到最后。",
        en: "The card you keep to the end decides your win condition, so every turn ask yourself which card you want to be your last."
      }
    },
    sections: [
      {
        id: "round",
        label: { zh: "怎么玩", en: "How to play" },
        html: {
          zh: "<h3>一局分四步</h3><ol><li><strong>准备。</strong>目标值是 12 减玩家人数。3 到 4 人发 6 张，5 人发 5 张，6 人发 4 张。持有学生会长 (🏅) 的玩家先手。</li><li><strong>回合。</strong>按座位轮流，每回合打 1 张手牌。点一张手牌，再选技能、调和或质疑，最后点 Confirm。</li><li><strong>结束。</strong>手牌只剩 1 张的玩家不再行动。所有人都只剩 1 张时进入结算。</li><li><strong>结算。</strong>先看调和堆的总和，再看质疑牌，最后按优先级判定赢家。</li></ol><p>调和堆和质疑牌都是背面朝上，结算时才翻开，所以放进去的牌会影响所有人。</p>",
          en: "<h3>A game has four steps</h3><ol><li><strong>Setup.</strong> The target is 12 minus the number of players. Deal 6 cards for 3 to 4 players, 5 cards for 5 players and 4 cards for 6 players. Whoever holds the Student President (🏅) starts.</li><li><strong>Turns.</strong> Players act in seat order and play 1 hand card per turn. Tap a card, choose Skill, Embalm or Suspect, then tap Confirm.</li><li><strong>Ending.</strong> A player with 1 card left stops acting. Scoring starts once everyone is down to 1 card.</li><li><strong>Scoring.</strong> Check the pile total first, then the suspicions, then the victory priorities.</li></ol><p>Pile cards and suspicion cards stay face down until scoring, so every card you place affects everyone.</p>"
        }
      },
      {
        id: "cards",
        label: { zh: "卡牌", en: "Cards" },
        html: {
          zh: `<p>共 13 种牌。MP 是放进调和堆或当质疑牌时的数值，优先级是结算胜利时的顺序，数字越小越先判定。</p><table><thead><tr><th>牌</th><th>MP</th><th>优先级</th><th>技能（正面打出）</th><th>作为最后手牌的胜利条件</th></tr></thead><tbody>${cardRowsZh}</tbody></table>`,
          en: `<p>There are 13 kinds of cards. MP is the value a card adds to the pile or to a suspicion, and priority is the order used to decide the winner, lowest first.</p><table><thead><tr><th>Card</th><th>MP</th><th>Priority</th><th>Skill (played face up)</th><th>Win condition as your last hand card</th></tr></thead><tbody>${cardRowsEn}</tbody></table>`
        }
      },
      {
        id: "scoring",
        label: { zh: "结算与胜利", en: "Scoring and winning" },
        html: {
          zh: "<h3>三步结算</h3><ol><li><strong>调和堆。</strong>翻开全部牌，MP 相加，外星人 (👽) 是 -1。总和达到目标值就是调和成功。</li><li><strong>质疑牌。</strong>每人面前的质疑牌 MP 相加，小于 1 按 0 算。合计最高的人被监禁，并列最高就一起监禁。所有人相同则无人被指控。被监禁的人仍然参与胜利判定。</li><li><strong>优先级。</strong>从 1 到 5 依次检查，第一个有人达成的优先级就是赢家。没人达成则全员失败。</li></ol><table><thead><tr><th>优先级</th><th>条件</th></tr></thead><tbody><tr><td>1</td><td>外星人 (👽) 被监禁</td></tr><tr><td>2</td><td>感染者 (☣️) 持有且调和失败</td></tr><tr><td>3</td><td>犯人 (⛓️) 没被监禁，犯人赢，共犯 (🎭) 跟着赢</td></tr><tr><td>4</td><td>调和成功，班长 (📋)、图书委员 (📚) 等 7 种持有者赢；大小姐 (🎀) 只要没被监禁就赢，与调和成败无关</td></tr><tr><td>5</td><td>前面没有人赢，归宅部 (🏠) 持有者赢</td></tr></tbody></table>",
          en: "<h3>Scoring in three steps</h3><ol><li><strong>Embalming pile.</strong> Reveal every card and add the MP values, where the Alien (👽) is -1. Reaching the target means the embalming succeeds.</li><li><strong>Suspicions.</strong> Add the MP of the suspicion cards in front of each player, treating any total below 1 as 0. The highest total is imprisoned, and a tie imprisons everyone at the top. If every total is the same nobody is charged. Imprisoned players still take part in the victory check.</li><li><strong>Priorities.</strong> Check 1 to 5 in order. The first priority somebody satisfies produces the winners. If nobody satisfies one, everyone loses.</li></ol><table><thead><tr><th>Priority</th><th>Condition</th></tr></thead><tbody><tr><td>1</td><td>The Alien (👽) is imprisoned</td></tr><tr><td>2</td><td>An Infected (☣️) holder and the embalming fails</td></tr><tr><td>3</td><td>The Criminal (⛓️) is not imprisoned, and the Accomplice (🎭) wins with them</td></tr><tr><td>4</td><td>The embalming succeeds, so the 7 harmony holders such as Class Committee (📋) and Library Committee (📚) win; the Lady (🎀) wins whenever she is not imprisoned, whatever happens to the embalming</td></tr><tr><td>5</td><td>Nobody won earlier, so Homecoming Club (🏠) holders win</td></tr></tbody></table>"
        }
      },
      {
        id: "hidden",
        label: { zh: "暗牌与情报", en: "Hidden cards and information" },
        html: {
          zh: "<h3>哪些信息是公开的</h3><ul><li>正面打出的技能牌进入已使用区，所有人都看得到牌面。</li><li>调和堆和质疑牌只公开张数和是谁放的，牌面在结算时才翻开。你自己放进去的牌会记住牌面。</li><li>别人通过能力背面交给你的牌，你看不到牌面，只能背面放进调和堆、当质疑牌，或者继续背面转手。</li></ul><h3>两个要点</h3><ul><li>犯人 (⛓️) 不能打出，只能靠能力转手。收到一张打不出去的背面牌，就说明它是犯人。</li><li>调和堆左边到右边的顺序不变。归宅部 (🏠) 换牌时留在原位。</li></ul>",
          en: "<h3>What is public</h3><ul><li>A skill card played face up goes to the used area and everyone sees it.</li><li>For the pile and suspicions you only see the count and who placed each card. Faces are revealed at scoring, and you remember the cards you placed yourself.</li><li>A card another player hands you face down stays hidden. You can only put it into the pile, use it as a suspicion or pass it on face down.</li></ul><h3>Two things to remember</h3><ul><li>The Criminal (⛓️) cannot be played and only moves through abilities. A face-down card you cannot play is the Criminal.</li><li>The pile keeps its left to right order, and a Homecoming Club (🏠) swap stays in place.</li></ul>"
        }
      }
    ]
  };

  function init() {
    const byId = (suffix) => document.getElementById(`embalmingGirl${suffix}`);
    const panel = byId("Panel");
    if (!panel || panel.dataset.egReady) return;
    panel.dataset.egReady = "true";

    let view = null;
    let activeRoom = null;
    let inFlight = false;
    let flashText = null;
    let flashTimer = null;
    let requestTimer = null;
    let tooltipTimer = null;
    let gesture = null;
    let suppressClick = false;
    let lastPhase = null;
    let choice = null;
    let answer = null;

    // shared_help.js is always loaded first in the app; the guards only keep
    // stub-based load checks from tripping over the shared widgets.
    const help = typeof window.obgCreateHelp === "function" ? window.obgCreateHelp(EMBALMING_GIRL_HELP) : { open() {}, close() {} };
    const explanations = {
      round: {
        zh: "当前是第几轮。每名玩家按座位轮流行动，一圈算一轮。",
        en: "The current round. Players act in seat order and one full circle is a round."
      },
      target: {
        zh: "调和堆的目标值，等于 12 减去玩家人数。结算时调和堆的 MP 总和达到它，调和就成功。",
        en: "The pile's target, which is 12 minus the number of players. If the pile's MP total reaches it at scoring, the embalming succeeds."
      },
      pile_count: {
        zh: "调和堆里现在有几张牌。牌全部背面朝上，结算时才翻开。",
        en: "How many cards are in the embalming pile. They stay face down until scoring."
      },
      pile: {
        zh: "调和堆。背面放进去的牌按放入顺序从左到右排列，结算时全部翻开，MP 加起来和目标值比较。你自己放进去时记得牌面的那些，右下角会显示牌面图标。",
        en: "The embalming pile. Face-down cards sit left to right in the order they were placed, are revealed at scoring, and their MP is added and compared with the target. Cards whose face you know show their icon in the corner."
      },
      players: {
        zh: "所有玩家的公开信息：手牌数、已正面使用的牌、面前的质疑牌数量。手牌和质疑牌的牌面是保密的。",
        en: "Public information for every player: hand size, face-up used cards and suspicion count. Hand cards and suspicion faces are private."
      },
      tray: {
        zh: "当前需要你回应的提示。别人的能力让你选牌时，选择和确认都在这里。",
        en: "The prompt you need to answer. When an ability asks you for cards, you choose and confirm here."
      },
      me: {
        zh: "这是你。手牌区只显示你自己的牌。",
        en: "This is you. The hand area only shows your own cards."
      },
      hand: {
        zh: "你的手牌。轮到你时点一张牌，再选技能、调和或质疑。手牌剩 1 张就结束行动，所以最后留下的那张牌就是你的身份。",
        en: "Your hand. On your turn tap a card, then choose Skill, Embalm or Suspect. You stop acting at 1 card, so the last card you keep is your identity."
      },
      actions: {
        zh: "选中手牌后的用法：技能（正面打出并发动能力）、调和（背面放进调和堆）、质疑（背面放到别人面前）。选好后点 Confirm。",
        en: "Uses for the selected card: Skill (play it face up and trigger its ability), Embalm (face down into the pile) or Suspect (face down in front of another player). Confirm when ready."
      },
      notes: {
        zh: "只有你能看到的情报：图书委员看到的调和堆、风纪委员看到的手牌、优等生看到谁吐了舌头。",
        en: "Information only you can see: the pile seen by the Library Committee, a hand seen by the Disciplinary Committee, and who stuck out their tongue for the Talent."
      },
      summary: {
        zh: "终局结算。调和堆、质疑牌、每个人最后的手牌和五个优先级依次列出，高亮的是决定胜负的那一级。",
        en: "The final settlement: the pile, the suspicions, every final hand and the five priorities, with the deciding priority highlighted."
      },
      mode_skill: {
        zh: "技能：把牌正面打出，发动牌上的能力，然后它进入已使用区，所有人都看得到。",
        en: "Skill: play the card face up, trigger its ability and move it to the used area where everyone can see it."
      },
      mode_embalm: {
        zh: "调和：把牌背面放进调和堆。结算时它的 MP 计入总和，你自己会记得它的牌面。",
        en: "Embalm: put the card face down into the pile. Its MP counts toward the total at scoring and you remember its face."
      },
      mode_suspect: {
        zh: "质疑：把牌背面放到一名玩家面前。结算时它算进那个人的质疑牌合计，合计最高的人会被监禁。",
        en: "Suspect: put the card face down in front of a player. At scoring it adds to that player's suspicion total, and the highest total is imprisoned."
      },
      confirm_action: {
        zh: "确认当前选择并提交。",
        en: "Confirm the current selection and submit it."
      },
      cancel: {
        zh: "取消这次选择，牌留在手里。",
        en: "Cancel this selection and keep the card in hand."
      },
      confirm_results: {
        zh: "看过终局结算后点它。所有玩家都确认后才会出现 Play Again。",
        en: "Use it after reading the final result. Play Again appears only after every player confirms."
      },
      play_again: {
        zh: "所有人都已确认。用同样的玩家重新发牌。",
        en: "Everyone has confirmed. Deal a new game with the same players."
      },
      talent_yes: {
        zh: "假装成犯人吐舌头。持有犯人的人必须吐舌头，外星人可以假装，其他人吐不吐都没有效果。",
        en: "Pretend to be the Criminal and stick out your tongue. The Criminal must, the Alien may, and it has no effect for anyone else."
      },
      talent_no: {
        zh: "不吐舌头。持有犯人的人仍然会被优等生看到。",
        en: "Do not stick out your tongue. A Criminal holder is still seen by the Talent."
      }
    };
    const explain = typeof window.obgCreateExplain === "function" ? window.obgCreateExplain({
      gameId: "embalming_girl",
      attribute: "data-embalming-girl-explain",
      explanations: explanations,
      button: byId("ExplainBtn"),
      root: () => panel,
      bypass: ["#embalmingGirlHelpBtn", "#embalmingGirlExplainBtn", "#embalmingGirlHintBtn", ".obg-hint-dialog"]
    }) : { exit() {}, toggle() {}, isActive: () => false, refresh() {} };
    // Shared Hint dialog (shared_help.js) owns the chrome, language switch,
    // Escape, backdrop, focus return, scroll position and aria-expanded.
    const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: "embalming_girl",
      button: byId("HintBtn"),
      className: "eg-hint-dialog",
      onOpen: () => { explain.exit(); help.close(); hideTooltip(); },
      render: (hintLang) => {
        const tools = window.embalmingGirlHintTools;
        if (!tools || typeof tools.build !== "function") {
          return `<p class="eg-hint-summary">${esc(hintLang === "en" ? "Hints are not available." : "提示暂时不可用。")}</p>`;
        }
        const advice = tools.build(view, { choice: choice, answer: answer, inFlight: inFlight }, hintLang);
        return `<p class="eg-hint-summary">${esc(advice.summary)}</p>`
          + '<ol class="eg-hint-list">' + advice.items.map((suggestion, index) =>
            `<li data-eg-hint-action="${esc(suggestion.action?.type || "wait")}"><h4>${index + 1}. ${esc(suggestion.title)}</h4><p>${esc(suggestion.reason)}</p></li>`).join("") + "</ol>"
          + `<p class="eg-hint-caveat">${esc(advice.caveat)}</p>`;
      }
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    // ---- view helpers -------------------------------------------------- //

    const own = () => (view ? view.players.find((player) => player.player_id === view.you) || null : null);
    const playerOf = (id) => (view ? view.players.find((player) => player.player_id === id) || null : null);
    const playerName = (id) => playerOf(id)?.name || "Guest";
    const names = (ids) => (ids || []).map(playerName).join(tr("、", ", "));
    const legal = (type) => Boolean(view && view.legal_actions.includes(type));
    const can = (type) => legal(type) && !inFlight;
    const typeOf = (kind) => (kind ? (view?.card_types?.[kind] || REFERENCE[kind] || null) : null);
    const cardName = (kind) => {
      const entry = typeOf(kind);
      return entry ? tr(entry.name.zh, entry.name.en) : tr("背面牌", "Face-down card");
    };
    const cardLabel = (kind) => {
      const entry = typeOf(kind);
      return entry ? `${entry.icon} ${cardName(kind)}` : tr("? 背面牌", "? Face-down card");
    };
    const pendingKind = (pending) => PENDING_KIND[pending?.type] || null;

    function describe(node, key, text, passive = false) {
      explanations[key] = typeof text === "string" ? { zh: text, en: text } : text;
      node.setAttribute("data-embalming-girl-explain", key);
      if (passive) {
        node.dataset.egTip = key;
        node.tabIndex = 0;
      }
    }

    function hideTooltip() {
      clearTimeout(tooltipTimer);
      byId("Tooltip").classList.add("hidden");
    }

    function showTooltip(node) {
      if (explain.isActive?.()) return;
      const text = explanations[node.dataset.egTip];
      if (!text) return;
      const tooltip = byId("Tooltip");
      tooltip.textContent = lang() === "en" ? text.en : text.zh;
      tooltip.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      tooltip.style.left = `${Math.max(10, Math.min(innerWidth - tooltip.offsetWidth - 10, rect.left))}px`;
      tooltip.style.top = `${Math.max(8, Math.min(innerHeight - tooltip.offsetHeight - 10, rect.bottom + 7))}px`;
      clearTimeout(tooltipTimer);
      tooltipTimer = setTimeout(hideTooltip, 3000);
    }

    function flash(text) {
      flashText = text;
      byId("Status").textContent = text;
      byId("Status").classList.add("eg-alert");
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => { flashText = null; if (view) renderStatus(); }, 3200);
    }

    function send(action) {
      if (!view || inFlight) return;
      inFlight = true;
      hideTooltip();
      const payload = { revision: view.revision, ...action };
      if (typeof sendAction === "function") sendAction(payload);
      else socket.emit("game:action", { room_id: activeRoom, action: payload });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { inFlight = false; render(); }, 5000);
    }

    function actionButton(text, className, onClick, explainKey) {
      const node = document.createElement("button");
      node.type = "button";
      node.className = className;
      node.textContent = text;
      if (explainKey) node.setAttribute("data-embalming-girl-explain", explainKey);
      node.addEventListener("click", onClick);
      return node;
    }

    // ---- status -------------------------------------------------------- //

    function statusText() {
      if (view.game_over) return tr("游戏结束 · 结算在下方", "Game over · results below");
      if (view.phase === "final_review") {
        return legal("confirm")
          ? tr("终局结算 · 看完后请确认结果", "Final result · confirm once you have read it")
          : tr("终局结算 · 等待其他人确认", "Final result · waiting for the others");
      }
      const pending = view.pending;
      if (pending) {
        const actor = playerName(pending.actor);
        const skill = cardName(pendingKind(pending));
        if (legal("respond")) return tr(`${actor} 发动了${skill} · 请在下方回应`, `${actor} used ${skill} · respond below`);
        if ((pending.responded || []).includes(view.you)) {
          return tr(`${actor} 发动了${skill} · 你已回应，等待其他人`, `${actor} used ${skill} · you answered, waiting for the others`);
        }
        const waiting = (pending.responders || []).filter((id) => !(pending.responded || []).includes(id));
        return tr(`${actor} 发动了${skill} · 等待 ${names(waiting)}`, `${actor} used ${skill} · waiting for ${names(waiting)}`);
      }
      if (legal("play")) {
        if (choice?.card) return tr("选一种用法，再点 Confirm", "Pick a use, then Confirm");
        return tr("轮到你 · 点一张手牌", "Your turn · tap a hand card");
      }
      if (view.active) return tr(`等待 ${playerName(view.active)} 行动`, `Waiting for ${playerName(view.active)}`);
      return "";
    }

    function renderStatus() {
      byId("Round").textContent = tr(`第 ${view.round} 轮`, `Round ${view.round}`);
      byId("Target").textContent = tr(`目标 ${view.target}`, `Target ${view.target}`);
      byId("PileCount").textContent = tr(`调和堆 ${view.harmony_count} 张`, `Pile ${view.harmony_count}`);
      const status = byId("Status");
      status.textContent = flashText || statusText();
      status.classList.toggle("eg-alert", Boolean(flashText));
      describe(byId("Round"), "round", {
        zh: `现在是第 ${view.round} 轮。每名玩家按座位轮流行动，一圈算一轮。`,
        en: `Round ${view.round}. Players act in seat order and one full circle is a round.`
      }, true);
      describe(byId("Target"), "target", {
        zh: `调和堆的目标值是 ${view.target}（12 减玩家人数）。结算时调和堆的 MP 总和达到 ${view.target}，调和就成功。`,
        en: `The pile's target is ${view.target} (12 minus the number of players). If the pile's MP total reaches ${view.target} at scoring, the embalming succeeds.`
      }, true);
      describe(byId("PileCount"), "pile_count", {
        zh: `调和堆里现在有 ${view.harmony_count} 张背面牌，结算时才全部翻开。`,
        en: `The pile holds ${view.harmony_count} face-down cards. They are revealed at scoring.`
      }, true);
    }

    // ---- embalming pile ------------------------------------------------ //

    function pilePickable() {
      return can("respond") && (view.pending?.type === "homecoming_swap" || view.pending?.type === "infected_take");
    }

    function renderPile() {
      const node = byId("Pile");
      node.replaceChildren();
      const pile = view.harmony || [];
      const pickable = pilePickable();
      const label = document.createElement("span");
      label.className = "eg-pile-label";
      label.textContent = tr("调和堆", "Embalming pile");
      node.appendChild(label);
      if (!pile.length) {
        const empty = document.createElement("span");
        empty.className = "eg-pile-empty";
        empty.textContent = tr("还是空的", "Empty so far");
        node.appendChild(empty);
      }
      pile.forEach((entry) => {
        const picked = pickable && answer?.pileIndex === entry.index;
        const back = document.createElement(pickable ? "button" : "span");
        if (pickable) back.type = "button";
        back.className = "eg-back" + (entry.known_kind ? " eg-back-known" : "")
          + (pickable ? " eg-back-pickable" : "") + (picked ? " eg-back-picked" : "");
        if (entry.known_kind) {
          const sub = document.createElement("span");
          sub.className = "eg-back-sub";
          sub.textContent = typeOf(entry.known_kind)?.icon || "?";
          back.appendChild(sub);
        }
        if (pickable) {
          back.setAttribute("aria-pressed", String(picked));
          back.setAttribute("aria-label", tr(`调和堆第 ${entry.index + 1} 张`, `Pile card ${entry.index + 1}`));
          back.addEventListener("click", () => {
            if (explain.isActive?.()) return;
            answer = { ...(answer || {}), pileIndex: entry.index };
            render();
          });
        }
        const placed = entry.by ? tr(`由 ${playerName(entry.by)} 放入`, `placed by ${playerName(entry.by)}`) : "";
        describe(back, `pile_${entry.index}`, entry.known_kind ? {
          zh: `调和堆第 ${entry.index + 1} 张，${placed}。你知道它是 ${cardLabel(entry.known_kind)}，MP ${typeOf(entry.known_kind).mp}。`,
          en: `Pile card ${entry.index + 1}, ${placed}. You know it is ${cardLabel(entry.known_kind)}, MP ${typeOf(entry.known_kind).mp}.`
        } : {
          zh: `调和堆第 ${entry.index + 1} 张，${placed}。背面朝上，结算时翻开，计入 MP 总和。`,
          en: `Pile card ${entry.index + 1}, ${placed}. Face down, revealed at scoring and counted toward the MP total.`
        }, !pickable);
        node.appendChild(back);
      });
      describe(node, "pile", {
        zh: `调和堆里有 ${pile.length} 张背面牌，按放入顺序从左到右排列。结算时全部翻开，MP 加起来和目标值 ${view.target} 比较。`,
        en: `The pile holds ${pile.length} face-down cards in the order they were placed. At scoring they are revealed and their MP is compared with the target ${view.target}.`
      });
    }

    // ---- players ------------------------------------------------------- //

    function suspicionRow(player) {
      const row = document.createElement("div");
      row.className = "eg-used";
      const known = new Map((player.known_suspicions || []).map((entry) => [entry.index, entry.kind]));
      for (let index = 0; index < player.suspicion_count; index += 1) {
        const back = document.createElement("span");
        back.className = "eg-back" + (known.has(index) ? " eg-back-known" : "");
        if (known.has(index)) {
          const sub = document.createElement("span");
          sub.className = "eg-back-sub";
          sub.textContent = typeOf(known.get(index))?.icon || "?";
          back.appendChild(sub);
        }
        describe(back, `sus_${player.player_id}_${index}`, known.has(index) ? {
          zh: `${player.name} 面前的第 ${index + 1} 张质疑牌。你知道它是 ${cardLabel(known.get(index))}，MP ${typeOf(known.get(index)).mp}。`,
          en: `Suspicion card ${index + 1} in front of ${player.name}. You know it is ${cardLabel(known.get(index))}, MP ${typeOf(known.get(index)).mp}.`
        } : {
          zh: `${player.name} 面前的第 ${index + 1} 张质疑牌。背面朝上，结算时算进 ${player.name} 的合计。`,
          en: `Suspicion card ${index + 1} in front of ${player.name}. Face down, counted toward ${player.name}'s total at scoring.`
        }, true);
        row.appendChild(back);
      }
      return row;
    }

    function usedRow(player) {
      const row = document.createElement("div");
      row.className = "eg-used";
      const taking = can("respond") && view.pending?.type === "health_take" && view.pending.target === player.player_id;
      (player.used || []).forEach((card) => {
        const entry = typeOf(card.kind);
        const eligible = taking && card.kind !== "health";
        const picked = eligible && answer?.usedCard === card.id;
        const chip = document.createElement(eligible ? "button" : "span");
        if (eligible) chip.type = "button";
        chip.className = "eg-chip" + (picked ? " eg-chip-picked" : "") + (taking && !eligible ? " eg-chip-off" : "");
        chip.innerHTML = `<span aria-hidden="true">${entry?.icon || "?"}</span><span>${esc(cardName(card.kind))}</span><span class="eg-chip-mp">MP ${entry?.mp ?? "?"}</span>`;
        if (eligible) {
          chip.setAttribute("aria-pressed", String(picked));
          chip.addEventListener("click", () => {
            if (explain.isActive?.()) return;
            answer = { ...(answer || {}), usedCard: card.id };
            render();
          });
        }
        describe(chip, `used_${card.id}`, {
          zh: `${player.name} 已正面使用的 ${cardName(card.kind)} (${entry?.icon || "?"})，MP ${entry?.mp ?? "?"}。${eligible ? "点它拿回手牌。" : ""}`,
          en: `A face-up used card of ${player.name}: ${cardName(card.kind)} (${entry?.icon || "?"}), MP ${entry?.mp ?? "?"}.${eligible ? " Tap it to take it into your hand." : ""}`
        }, !eligible);
        row.appendChild(chip);
      });
      return row;
    }

    function playerNode(player) {
      const node = document.createElement("div");
      const active = view.phase === "play" && view.active === player.player_id;
      node.className = "eg-player" + (active ? " eg-active" : "") + (player.is_you ? " eg-me" : "");

      const head = document.createElement("div");
      head.className = "eg-phead";
      const marker = document.createElement("span");
      marker.className = "eg-marker";
      marker.setAttribute("aria-hidden", "true");
      marker.textContent = active ? "▶" : player.is_you ? "★" : "•";
      const name = document.createElement("span");
      name.className = "eg-pname";
      name.textContent = player.name;
      name.title = player.name;
      if (player.is_bot || player.is_you) {
        const extra = document.createElement("span");
        extra.className = "eg-pname-extra";
        extra.textContent = player.is_bot ? " · Bot" : " · you";
        name.appendChild(extra);
      }
      const meta = document.createElement("span");
      meta.className = "eg-pmeta";
      meta.textContent = tr(`${player.hand_count} 张`, `${player.hand_count} card${player.hand_count === 1 ? "" : "s"}`);
      head.append(marker, name, meta);

      const badges = document.createElement("div");
      badges.className = "eg-prow";
      const suspicion = document.createElement("span");
      suspicion.className = "eg-badge eg-badge-sus";
      suspicion.textContent = tr(`质疑牌 ${player.suspicion_count}`, `Suspicions ${player.suspicion_count}`);
      badges.appendChild(suspicion);
      if (player.finished) {
        const done = document.createElement("span");
        done.className = "eg-badge eg-badge-done";
        done.textContent = tr("已结束行动", "Done");
        badges.appendChild(done);
      }
      if (player.ready) {
        const ready = document.createElement("span");
        ready.className = "eg-badge eg-badge-done";
        ready.textContent = tr("已确认", "Confirmed");
        badges.appendChild(ready);
      }

      node.append(head, badges);
      if (player.suspicion_count > 0) node.appendChild(suspicionRow(player));
      if ((player.used || []).length) node.appendChild(usedRow(player));

      const usedNames = (player.used || []).map((card) => cardName(card.kind)).join(tr("、", ", "));
      describe(node, `player_${player.player_id}`, {
        zh: `${player.name}${player.is_you ? "（你）" : ""}：手牌 ${player.hand_count} 张，面前有 ${player.suspicion_count} 张质疑牌${usedNames ? `，已正面使用 ${usedNames}` : ""}。${player.finished ? "只剩 1 张手牌，已经结束行动。" : ""}手牌和质疑牌的牌面保密。`,
        en: `${player.name}${player.is_you ? " (you)" : ""}: ${player.hand_count} hand card(s), ${player.suspicion_count} suspicion card(s)${usedNames ? `, used ${usedNames}` : ""}. ${player.finished ? "Down to 1 card and done acting." : ""}Hand cards and suspicion faces are private.`
      });
      return node;
    }

    function renderPlayers() {
      const node = byId("Players");
      node.replaceChildren();
      view.players.forEach((player) => node.appendChild(playerNode(player)));
    }

    // ---- decision tray ------------------------------------------------- //

    function trayTitle(pending) {
      const actor = playerName(pending.actor);
      const target = pending.target ? playerName(pending.target) : "";
      switch (pending.type) {
        case "class_swap":
          return tr(`${actor} 发动了${cardName("class_committee")}：和 ${target} 各选 1 张手牌背面交换`,
            `${actor} used ${cardName("class_committee")}: trade 1 hand card face down with ${target}`);
        case "lady_give":
          return tr(`${actor} 发动了${cardName("lady")}：选 1 张手牌背面交给 ${target}`,
            `${actor} used ${cardName("lady")}: give 1 hand card face down to ${target}`);
        case "newspaper_pass":
          return tr(`${actor} 发动了${cardName("newspaper")}：每人选 1 张手牌背面传给下家`,
            `${actor} used ${cardName("newspaper")}: everyone passes 1 hand card face down to the left`);
        case "homecoming_swap":
          return tr(`${actor} 发动了${cardName("homecoming")}：调和堆的 1 张牌和手牌的 1 张交换`,
            `${actor} used ${cardName("homecoming")}: swap 1 pile card with 1 hand card`);
        case "infected_take":
          return tr(`${actor} 的${cardName("infected")}生效：从调和堆拿 1 张`,
            `${actor}'s ${cardName("infected")} triggers: take 1 card from the pile`);
        case "health_take":
          return tr(`${actor} 发动了${cardName("health")}：从 ${target} 的已使用牌里拿 1 张`,
            `${actor} used ${cardName("health")}: take 1 used card from ${target}`);
        case "accomplice_move":
          return tr(`${actor} 发动了${cardName("accomplice")}：把 1 张质疑牌移给别人`,
            `${actor} used ${cardName("accomplice")}: move 1 suspicion to another player`);
        case "talent_response":
          return tr(`${actor} 发动了${cardName("talent")}：请其他人闭眼`,
            `${actor} used ${cardName("talent")}: everyone else closes their eyes`);
        default:
          return tr("请回应", "Please respond");
      }
    }

    function trayHint(pending) {
      const target = pending.target ? playerName(pending.target) : "";
      switch (pending.type) {
        case "class_swap":
          return tr("点 1 张手牌，再点 Confirm。对方也会选 1 张。", "Tap 1 hand card, then Confirm. The other player picks 1 too.");
        case "lady_give":
          return tr("点 1 张手牌，再点 Confirm。对方看不到牌面。", "Tap 1 hand card, then Confirm. They will not see its face.");
        case "newspaper_pass":
          return tr("点 1 张手牌传给下家，再点 Confirm。", "Tap 1 hand card to pass left, then Confirm.");
        case "homecoming_swap":
          return tr("点调和堆里的 1 张牌，再点 1 张手牌，然后 Confirm。", "Tap 1 pile card and 1 hand card, then Confirm.");
        case "infected_take":
          return tr("点调和堆里的 1 张牌，再点 Confirm。", "Tap 1 pile card, then Confirm.");
        case "health_take":
          return tr(`点 ${target} 已使用牌里的 1 张，再点 Confirm。保健委员牌不能拿。`, `Tap 1 used card of ${target}, then Confirm. Health Committee cards cannot be taken.`);
        case "accomplice_move":
          return tr("选来源、其中一张质疑牌和接收者，再点 Confirm。", "Pick a source, one suspicion card and a receiver, then Confirm.");
        case "talent_response":
          return tr("你要假装成犯人吐舌头吗？犯人必须吐舌头，外星人可以假装，其他人吐不吐都没有效果。",
            "Pretend to be the Criminal and stick out your tongue? The Criminal must, the Alien may, and it has no effect for anyone else.");
        default:
          return "";
      }
    }

    function answerReady(pending) {
      if (!answer) return false;
      switch (pending.type) {
        case "class_swap":
        case "lady_give":
        case "newspaper_pass":
          return Boolean(answer.card);
        case "homecoming_swap":
          return Boolean(answer.card) && Number.isInteger(answer.pileIndex);
        case "infected_take":
          return Number.isInteger(answer.pileIndex);
        case "health_take":
          return Boolean(answer.usedCard);
        case "accomplice_move":
          return Boolean(answer.source) && Number.isInteger(answer.sourceIndex) && Boolean(answer.destination);
        default:
          return false;
      }
    }

    function answerSummary(pending) {
      if (!answer) return "";
      const parts = [];
      if (answer.card) {
        const card = view.your_hand.find((entry) => entry.id === answer.card);
        if (card) parts.push(tr("手牌：", "Hand: ") + cardLabel(card.kind));
      }
      if (Number.isInteger(answer.pileIndex)) parts.push(tr(`调和堆第 ${answer.pileIndex + 1} 张`, `Pile card ${answer.pileIndex + 1}`));
      if (answer.usedCard) {
        const owner = playerOf(pending.target);
        const card = (owner?.used || []).find((entry) => entry.id === answer.usedCard);
        if (card) parts.push(tr("已使用牌：", "Used: ") + cardLabel(card.kind));
      }
      if (answer.source) parts.push(tr("从 ", "From ") + playerName(answer.source) + (Number.isInteger(answer.sourceIndex) ? ` #${answer.sourceIndex + 1}` : ""));
      if (answer.destination) parts.push(tr("给 ", "to ") + playerName(answer.destination));
      return parts.join(tr("，", ", "));
    }

    function submitAnswer() {
      const pending = view.pending;
      if (!pending || !answerReady(pending)) return;
      const payload = { type: "respond", pending: pending.type };
      if (HAND_PICK_PENDING.includes(pending.type)) payload.card = answer.card;
      if (pending.type === "homecoming_swap" || pending.type === "infected_take") payload.pile_index = answer.pileIndex;
      if (pending.type === "health_take") payload.used_card = answer.usedCard;
      if (pending.type === "accomplice_move") {
        payload.source = answer.source;
        payload.source_index = answer.sourceIndex;
        payload.destination = answer.destination;
      }
      answer = null;
      send(payload);
    }

    function chipRow(title, options, key) {
      const row = document.createElement("div");
      row.className = "eg-tray-row";
      const label = document.createElement("span");
      label.className = "eg-tray-label";
      label.textContent = title;
      row.appendChild(label);
      options.forEach((option) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "eg-target" + (option.picked ? " eg-picked" : "");
        chip.textContent = option.label;
        chip.setAttribute("aria-pressed", String(option.picked));
        chip.addEventListener("click", () => { if (!explain.isActive?.()) option.onPick(); });
        describe(chip, `${key}_${option.id}`, option.explain || { zh: `${title}：${option.label}`, en: `${title}: ${option.label}` });
        row.appendChild(chip);
      });
      return row;
    }

    function accompliceRows() {
      const rows = [];
      const sources = view.players.filter((player) => player.suspicion_count > 0);
      rows.push(chipRow(tr("从谁面前移走", "Move from"), sources.map((player) => ({
        id: player.player_id,
        label: `${player.name} (${player.suspicion_count})`,
        picked: answer?.source === player.player_id,
        explain: {
          zh: `从 ${player.name} 面前移走 1 张质疑牌。${player.name} 现在有 ${player.suspicion_count} 张，移走一张会降低他被监禁的机会。`,
          en: `Move 1 suspicion away from ${player.name}. They hold ${player.suspicion_count} now, and moving one lowers their chance of being imprisoned.`
        },
        onPick: () => {
          answer = {
            source: player.player_id,
            sourceIndex: 0,
            destination: answer?.destination && answer.destination !== player.player_id ? answer.destination : null
          };
          render();
        }
      })), "accomplice_source"));
      const source = playerOf(answer?.source);
      if (source) {
        const known = new Map((source.known_suspicions || []).map((entry) => [entry.index, entry.kind]));
        const options = [];
        for (let index = 0; index < source.suspicion_count; index += 1) {
          const kind = known.get(index);
          options.push({
            id: String(index),
            label: kind ? `${index + 1} · ${typeOf(kind)?.icon || "?"}` : `#${index + 1}`,
            picked: answer.sourceIndex === index,
            explain: kind ? {
              zh: `移走 ${source.name} 面前的第 ${index + 1} 张质疑牌。你知道它是 ${cardLabel(kind)}，MP ${typeOf(kind).mp}。`,
              en: `Move suspicion card ${index + 1} from ${source.name}. You know it is ${cardLabel(kind)}, MP ${typeOf(kind).mp}.`
            } : {
              zh: `移走 ${source.name} 面前的第 ${index + 1} 张质疑牌。你不知道它的牌面。`,
              en: `Move suspicion card ${index + 1} from ${source.name}. You do not know its face.`
            },
            onPick: () => { answer = { ...answer, sourceIndex: index }; render(); }
          });
        }
        rows.push(chipRow(tr("移哪一张", "Which card"), options, "accomplice_card"));
      }
      const destinations = view.players.filter((player) => player.player_id !== view.you && player.player_id !== answer?.source);
      rows.push(chipRow(tr("移到谁面前", "Move to"), destinations.map((player) => ({
        id: player.player_id,
        label: player.name,
        picked: answer?.destination === player.player_id,
        explain: {
          zh: `把选中的质疑牌放到 ${player.name} 面前。${player.name} 现在有 ${player.suspicion_count} 张质疑牌。`,
          en: `Put the chosen suspicion in front of ${player.name}. They hold ${player.suspicion_count} now.`
        },
        onPick: () => { answer = { ...(answer || {}), destination: player.player_id }; render(); }
      })), "accomplice_destination"));
      return rows;
    }

    function renderTray() {
      const tray = byId("Tray");
      const pending = view.pending;
      tray.classList.toggle("hidden", !pending);
      tray.replaceChildren();
      if (!pending) return;
      const title = trayTitle(pending);
      const hint = trayHint(pending);
      const head = document.createElement("div");
      head.className = "eg-tray-head";
      head.textContent = title;
      const sub = document.createElement("div");
      sub.className = "eg-tray-sub";
      tray.append(head, sub);
      describe(tray, "tray", { zh: `${title}。${hint}`, en: `${title}. ${hint}` });

      if (!legal("respond")) {
        const waiting = (pending.responders || []).filter((id) => !(pending.responded || []).includes(id));
        sub.textContent = (pending.responded || []).includes(view.you)
          ? tr("你已经回应了，等待其他人。", "You have answered. Waiting for the others.")
          : tr(`等待 ${names(waiting)} 回应。`, `Waiting for ${names(waiting)}.`);
        return;
      }

      sub.textContent = hint;
      if (pending.type === "talent_response") {
        const row = document.createElement("div");
        row.className = "eg-tray-row";
        row.append(
          actionButton(tr("吐舌头", "Stick out tongue"), "eg-primary",
            () => { if (!explain.isActive?.()) { answer = null; send({ type: "respond", pending: "talent_response", pretend: true }); } }, "talent_yes"),
          actionButton(tr("不吐舌头", "Stay hidden"), "",
            () => { if (!explain.isActive?.()) { answer = null; send({ type: "respond", pending: "talent_response", pretend: false }); } }, "talent_no")
        );
        tray.appendChild(row);
        return;
      }
      if (pending.type === "accomplice_move") accompliceRows().forEach((row) => tray.appendChild(row));
      const ready = answerReady(pending);
      const row = document.createElement("div");
      row.className = "eg-tray-row";
      const summary = document.createElement("span");
      summary.className = "eg-tray-label";
      summary.textContent = answerSummary(pending) || tr("还没有选择", "Nothing selected yet");
      const confirm = actionButton("Confirm", "eg-primary", () => { if (!explain.isActive?.()) submitAnswer(); }, "confirm_action");
      confirm.setAttribute("aria-disabled", String(!ready));
      row.append(summary, confirm);
      tray.appendChild(row);
    }

    // ---- hand and action mask ------------------------------------------ //

    function handContext() {
      if (!own()) return "passive";
      if (legal("respond") && HAND_PICK_PENDING.includes(view.pending?.type)) return "answer";
      if (legal("play")) return "play";
      return "passive";
    }

    function cardFace(card) {
      const entry = typeOf(card.kind);
      if (!entry) {
        const sub = card.modes.length ? tr("只能背面用", "Face-down use") : tr("不能打出", "Cannot be played");
        return '<span class="eg-card-top"><span class="eg-card-mp">MP ?</span><span class="eg-card-pri">P ?</span></span>'
          + '<span class="eg-card-icon" aria-hidden="true">?</span>'
          + `<span class="eg-card-name">${esc(tr("背面牌", "Face-down"))}</span>`
          + `<span class="eg-card-sub">${esc(sub)}</span>`;
      }
      return `<span class="eg-card-top"><span class="eg-card-mp">MP ${entry.mp}</span><span class="eg-card-pri">P${entry.priority}</span></span>`
        + `<span class="eg-card-icon" aria-hidden="true">${entry.icon}</span>`
        + `<span class="eg-card-name">${esc(cardName(card.kind))}</span>`
        + `<span class="eg-card-sub">${esc(tr(WIN_SHORT[card.kind]?.zh || entry.win.zh, WIN_SHORT[card.kind]?.en || entry.win.en))}</span>`;
    }

    function handExplain(card, context) {
      const entry = typeOf(card.kind);
      const zhAction = context === "play" ? "点它选择用法。" : context === "answer" ? "点它作为回应。" : "";
      const enAction = context === "play" ? " Tap it to choose a use." : context === "answer" ? " Tap it to answer." : "";
      if (!entry) {
        const stuck = !card.modes.length;
        return {
          zh: `手牌：背面牌。别人背面交给你的牌，你看不到牌面，只能背面放进调和堆或当质疑牌。${stuck ? "它现在不能打出，说明它是犯人 (⛓️)。" : ""}${zhAction}`,
          en: `Hand card: face-down. Another player handed it to you face down, so you cannot see it and can only use it face down for the pile or a suspicion.${stuck ? " It cannot be played, which means it is the Criminal (⛓️)." : ""}${enAction}`
        };
      }
      return {
        zh: `手牌：${entry.name.zh} (${entry.icon})，MP ${entry.mp}，优先级 ${entry.priority}。技能：${entry.ability.zh}胜利条件：${entry.win.zh}。${zhAction}`,
        en: `Hand card: ${entry.name.en} (${entry.icon}), MP ${entry.mp}, priority ${entry.priority}. Skill: ${entry.ability.en} Win condition: ${entry.win.en}.${enAction}`
      };
    }

    function onHandCard(card, context) {
      if (explain.isActive?.() || inFlight) return;
      if (context === "answer") {
        answer = { ...(answer || {}), card: card.id };
        render();
        return;
      }
      choice = choice?.card === card.id ? null : { card: card.id, mode: null, target: null };
      render();
    }

    function renderHand() {
      const node = byId("Hand");
      node.replaceChildren();
      const me = own();
      byId("Me").textContent = me ? `${me.name}${me.is_bot ? " · Bot" : ""}` : tr("观战中", "Spectating");
      byId("MyMeta").textContent = me
        ? tr(`${me.hand_count} 张手牌 · 已用 ${me.used.length} 张 · 质疑牌 ${me.suspicion_count} 张`,
          `${me.hand_count} in hand · ${me.used.length} used · ${me.suspicion_count} suspicion(s)`)
        : "";
      if (me) {
        describe(byId("Me"), "me", {
          zh: `你是 ${me.name}。这里只显示你自己的手牌，其他人看不到。`,
          en: `You are ${me.name}. Only your own hand is shown here and nobody else can see it.`
        });
      }
      if (!me) {
        const empty = document.createElement("div");
        empty.className = "eg-hand-empty";
        empty.textContent = tr("其他人的手牌是保密的。", "Other players' hands are private.");
        node.appendChild(empty);
        return;
      }
      const context = handContext();
      view.your_hand.forEach((card) => {
        const playable = context === "play" && view.playable.includes(card.id);
        const interactive = context === "answer" || playable;
        const entry = typeOf(card.kind);
        const selected = playable && choice?.card === card.id;
        const picked = context === "answer" && answer?.card === card.id;
        const cardEl = document.createElement(interactive ? "button" : "div");
        if (interactive) cardEl.type = "button";
        cardEl.className = "eg-card" + (card.concealed ? " eg-blind" : ` eg-row-${entry?.row || "top"}`)
          + (selected ? " eg-selected" : "") + (picked ? " eg-tray-picked" : "")
          + (context === "play" && !playable ? " eg-unplayable" : "");
        if (interactive) {
          cardEl.setAttribute("aria-pressed", String(selected || picked));
          cardEl.addEventListener("click", () => onHandCard(card, context));
        }
        cardEl.innerHTML = cardFace(card);
        describe(cardEl, `hand_${card.id}`, handExplain(card, context), !interactive);
        node.appendChild(cardEl);
      });
      if (!view.your_hand.length) {
        const empty = document.createElement("div");
        empty.className = "eg-hand-empty";
        empty.textContent = tr("手里没有牌了。", "No cards left in hand.");
        node.appendChild(empty);
      }
      describe(node, "hand", {
        zh: `你的手牌，共 ${view.your_hand.length} 张。轮到你时点一张牌，再选技能、调和或质疑。手牌剩 1 张就结束行动。`,
        en: `Your hand, ${view.your_hand.length} card(s). On your turn tap a card, then choose Skill, Embalm or Suspect. You stop acting at 1 card.`
      });
    }

    function skillTargetsFor(card) {
      if (!card.kind || !TARGETED_SKILLS.includes(card.kind)) return null;
      const targets = view.options?.skill_targets?.[card.kind];
      return Array.isArray(targets) ? targets : [];
    }

    function modeExplain(card, mode) {
      const entry = typeOf(card.kind);
      if (mode === "skill") {
        return {
          zh: entry
            ? `技能：正面打出${entry.name.zh} (${entry.icon})。${entry.ability.zh}打出后它进入已使用区，所有人都看得到。`
            : "技能：背面牌不能正面打出。",
          en: entry
            ? `Skill: play ${entry.name.en} (${entry.icon}) face up. ${entry.ability.en} It moves to the used area where everyone can see it.`
            : "Skill: a face-down card cannot be played face up."
        };
      }
      if (mode === "embalm") {
        return {
          zh: entry
            ? `调和：把${entry.name.zh} (${entry.icon}) 背面放进调和堆。结算时它的 MP ${entry.mp} 计入总和，目标值是 ${view.target}。`
            : "调和：把这张背面牌放进调和堆。你不知道它的 MP，结算时翻开才知道。",
          en: entry
            ? `Embalm: put ${entry.name.en} (${entry.icon}) face down into the pile. Its MP ${entry.mp} counts toward the total at scoring, and the target is ${view.target}.`
            : "Embalm: put this face-down card into the pile. You do not know its MP until scoring."
        };
      }
      return {
        zh: entry
          ? `质疑：把${entry.name.zh} (${entry.icon}) 背面放到一名玩家面前。结算时它的 MP ${entry.mp} 算进那个人的合计，合计最高的人被监禁。`
          : "质疑：把这张背面牌放到一名玩家面前，算进他的质疑牌合计。",
        en: entry
          ? `Suspect: put ${entry.name.en} (${entry.icon}) face down in front of a player. Its MP ${entry.mp} adds to their total at scoring, and the highest total is imprisoned.`
          : "Suspect: put this face-down card in front of a player. It adds to their suspicion total."
      };
    }

    function submitPlay() {
      if (!choice || !choice.card || !choice.mode) return;
      const payload = { type: "play", card: choice.card, mode: choice.mode };
      if (choice.target) payload.target = choice.target;
      choice = null;
      send(payload);
    }

    function renderActions() {
      const mask = byId("Actions");
      const wrap = byId("HandWrap");
      const card = choice?.card ? view.your_hand.find((entry) => entry.id === choice.card) : null;
      const show = Boolean(card && legal("play") && !view.pending);
      mask.classList.toggle("hidden", !show);
      wrap.classList.toggle("eg-masked", show);
      mask.replaceChildren();
      if (!show) return;
      if (!card.modes.includes(choice.mode)) choice = { card: card.id, mode: null, target: null };
      const entry = typeOf(card.kind);

      const head = document.createElement("div");
      head.className = "eg-actions-head";
      head.textContent = cardLabel(card.kind);
      const sub = document.createElement("div");
      sub.className = "eg-actions-sub";
      sub.textContent = entry
        ? tr(`MP ${entry.mp} · 优先级 ${entry.priority} · ${entry.win.zh}`, `MP ${entry.mp} · priority ${entry.priority} · ${entry.win.en}`)
        : tr("你看不到牌面，只能背面使用。", "You cannot see its face. Face-down use only.");
      mask.append(head, sub);

      const modes = document.createElement("div");
      modes.className = "eg-actions-row";
      MODE_ORDER.forEach((mode) => {
        if (!card.modes.includes(mode)) return;
        const button = document.createElement("button");
        button.type = "button";
        button.className = choice.mode === mode ? "eg-primary" : "";
        button.textContent = tr(MODE_LABEL[mode].zh, MODE_LABEL[mode].en);
        button.setAttribute("aria-pressed", String(choice.mode === mode));
        button.addEventListener("click", () => {
          if (explain.isActive?.()) return;
          choice = { card: card.id, mode: mode, target: null };
          render();
        });
        describe(button, `mode_${mode}`, modeExplain(card, mode));
        modes.appendChild(button);
      });
      mask.appendChild(modes);

      let ready = false;
      if (choice.mode === "embalm") {
        ready = true;
      } else if (choice.mode === "suspect") {
        const targets = view.options?.suspect_targets || [];
        mask.appendChild(chipRow(tr("质疑谁", "Suspect"), targets.map((id) => ({
          id: id,
          label: playerName(id),
          picked: choice.target === id,
          explain: {
            zh: `把质疑牌放到 ${playerName(id)} 面前。他现在有 ${playerOf(id)?.suspicion_count || 0} 张质疑牌，结算时合计最高的人被监禁。`,
            en: `Put the suspicion in front of ${playerName(id)}. They hold ${playerOf(id)?.suspicion_count || 0} now, and the highest total is imprisoned at scoring.`
          },
          onPick: () => { choice = { ...choice, target: id }; render(); }
        })), "suspect_target"));
        ready = Boolean(choice.target);
      } else if (choice.mode === "skill") {
        const targets = skillTargetsFor(card);
        if (targets === null) {
          ready = true;
        } else if (!targets.length) {
          const note = document.createElement("div");
          note.className = "eg-actions-sub";
          note.textContent = tr("现在没有可选目标，发动后效果会跳过。", "No eligible target right now, so the skill will have no effect.");
          mask.appendChild(note);
          ready = true;
        } else {
          mask.appendChild(chipRow(tr("目标", "Target"), targets.map((id) => ({
            id: id,
            label: playerName(id),
            picked: choice.target === id,
            explain: {
              zh: `对 ${playerName(id)} 发动${cardName(card.kind)}。他手里有 ${playerOf(id)?.hand_count || 0} 张牌。`,
              en: `Use ${cardName(card.kind)} on ${playerName(id)}. They hold ${playerOf(id)?.hand_count || 0} card(s).`
            },
            onPick: () => { choice = { ...choice, target: id }; render(); }
          })), "skill_target"));
          ready = Boolean(choice.target);
        }
      }

      const row = document.createElement("div");
      row.className = "eg-actions-row";
      const confirm = actionButton("Confirm", "eg-primary", () => { if (ready && !explain.isActive?.()) submitPlay(); }, "confirm_action");
      confirm.setAttribute("aria-disabled", String(!ready));
      row.append(confirm, actionButton("Cancel", "", () => { if (!explain.isActive?.()) { choice = null; render(); } }, "cancel"));
      mask.appendChild(row);
      describe(mask, "actions", {
        zh: `${cardLabel(card.kind)} 的用法：技能（正面打出并发动能力）、调和（背面放进调和堆）、质疑（背面放到别人面前）。选好后点 Confirm。`,
        en: `Uses for ${cardLabel(card.kind)}: Skill (face up, triggers its ability), Embalm (face down into the pile) or Suspect (face down in front of another player). Confirm when ready.`
      });
    }

    // ---- private notes ------------------------------------------------- //

    function noteText(note) {
      if (note.type === "library") {
        const stale = note.cards.length !== view.harmony_count;
        return {
          zh: `第 ${note.round} 轮 · 图书委员看到的调和堆（从左到右）：${note.cards.map(cardName).join(" ")}${stale ? "（之后有变化）" : ""}`,
          en: `Round ${note.round} · pile seen by the Library Committee (left to right): ${note.cards.map(cardName).join(" ")}${stale ? " (changed since)" : ""}`
        };
      }
      if (note.type === "discipline") {
        return {
          zh: `第 ${note.round} 轮 · ${playerName(note.target)} 的手牌：${note.cards.map(cardName).join(" ")}`,
          en: `Round ${note.round} · ${playerName(note.target)}'s hand: ${note.cards.map(cardName).join(" ")}`
        };
      }
      if (note.type === "talent") {
        const who = note.tongues || [];
        return {
          zh: `第 ${note.round} 轮 · 优等生：${who.length ? `吐舌头的是 ${names(who)}` : "没有人吐舌头"}`,
          en: `Round ${note.round} · Talent: ${who.length ? `${names(who)} stuck out their tongue` : "nobody stuck out their tongue"}`
        };
      }
      return { zh: "", en: "" };
    }

    function renderNotes() {
      const node = byId("Notes");
      const notes = (view.notes || []).slice(-4).reverse();
      node.classList.toggle("hidden", !notes.length);
      node.replaceChildren();
      notes.forEach((note, index) => {
        const text = noteText(note);
        if (!text.zh) return;
        const row = document.createElement("div");
        row.className = "eg-note";
        const icons = document.createElement("span");
        icons.className = "eg-note-icons";
        const kinds = note.type === "library" || note.type === "discipline" ? note.cards || [] : [];
        icons.textContent = note.type === "library" ? "📚" : note.type === "discipline" ? "🛡️" : "🎓";
        if (kinds.length) icons.textContent += " " + kinds.map((kind) => typeOf(kind)?.icon || "?").join(" ");
        const body = document.createElement("span");
        body.textContent = lang() === "en" ? text.en : text.zh;
        row.append(icons, body);
        describe(row, `note_${index}`, text, true);
        node.appendChild(row);
      });
    }

    // ---- final settlement ---------------------------------------------- //

    function cardChip(kind, mp) {
      const entry = typeOf(kind);
      const chip = document.createElement("span");
      chip.className = "eg-chip";
      chip.innerHTML = `<span aria-hidden="true">${entry?.icon || "?"}</span><span>${esc(cardName(kind))}</span>`
        + `<span class="eg-chip-mp">MP ${mp ?? entry?.mp ?? "?"}</span>`;
      return chip;
    }

    function tableNode(headers) {
      const table = document.createElement("table");
      table.className = "eg-table";
      table.innerHTML = `<thead><tr>${headers.map((header) => `<th>${esc(header)}</th>`).join("")}</tr></thead>`;
      const wrap = document.createElement("div");
      wrap.className = "eg-table-wrap";
      wrap.appendChild(table);
      return { wrap: wrap, table: table };
    }

    function renderSummary() {
      const node = byId("Summary");
      const result = view.result;
      const show = Boolean(result && (view.phase === "final_review" || view.phase === "game_over"));
      node.classList.toggle("hidden", !show);
      node.replaceChildren();
      if (view.phase !== lastPhase) {
        lastPhase = view.phase;
        if (show) node.scrollIntoView({ block: "nearest" });
      }
      if (!show) return;

      const winners = result.winners || [];
      const heading = document.createElement("h3");
      if (winners.length) {
        const mine = winners.includes(view.you);
        heading.textContent = mine
          ? tr(`你赢了${winners.length > 1 ? "（并列）" : ""}`, `You win${winners.length > 1 ? " (shared)" : ""}`)
          : tr(`获胜：${names(winners)}`, `Winners: ${names(winners)}`);
        heading.className = mine ? "eg-outcome-ok" : "";
      } else {
        heading.textContent = tr("无人获胜 · 全员失败", "Nobody wins · everyone loses");
        heading.className = "eg-outcome-bad";
      }
      node.appendChild(heading);

      const harmonyTitle = document.createElement("h4");
      harmonyTitle.textContent = tr(`调和堆 · 总和 ${result.harmony_total} / 目标 ${result.target}`,
        `Embalming pile · total ${result.harmony_total} / target ${result.target}`);
      const harmonyCards = document.createElement("div");
      harmonyCards.className = "eg-pile-reveal";
      (result.harmony || []).forEach((row) => harmonyCards.appendChild(cardChip(row.kind, row.mp)));
      if (!(result.harmony || []).length) harmonyCards.textContent = tr("调和堆是空的", "The pile is empty");
      const harmonyLine = document.createElement("p");
      harmonyLine.className = result.harmony_success ? "eg-outcome-ok" : "eg-outcome-bad";
      harmonyLine.textContent = result.harmony_success
        ? tr(`调和成功：${result.harmony_total} 达到目标 ${result.target}`, `Embalming succeeded: ${result.harmony_total} reaches ${result.target}`)
        : tr(`调和失败：${result.harmony_total} 没达到目标 ${result.target}`, `Embalming failed: ${result.harmony_total} is below ${result.target}`);
      node.append(harmonyTitle, harmonyCards, harmonyLine);

      const suspicionTitle = document.createElement("h4");
      suspicionTitle.textContent = tr("质疑牌与监禁", "Suspicions and imprisonment");
      const suspicion = tableNode([tr("玩家", "Player"), tr("质疑牌", "Suspicions"), tr("合计", "Total"), tr("结果", "Result")]);
      const suspicionBody = document.createElement("tbody");
      view.players.forEach((player) => {
        const rows = result.suspicion[player.player_id] || [];
        const raw = result.suspicion_raw[player.player_id] || 0;
        const total = result.suspicion_totals[player.player_id] || 0;
        const jailed = (result.imprisoned || []).includes(player.player_id);
        const row = document.createElement("tr");
        if (jailed) row.className = "eg-row-prison";
        const cards = document.createElement("td");
        if (!rows.length) cards.textContent = "–";
        rows.forEach((entry) => cards.appendChild(cardChip(entry.kind, entry.mp)));
        const nameCell = document.createElement("th");
        nameCell.textContent = player.name + (player.is_you ? tr("（你）", " (you)") : "");
        const totalCell = document.createElement("td");
        totalCell.textContent = raw === total ? String(total) : `${raw} → ${total}`;
        const resultCell = document.createElement("td");
        resultCell.textContent = jailed ? tr("被监禁", "Imprisoned") : tr("未被监禁", "Not imprisoned");
        row.append(nameCell, cards, totalCell, resultCell);
        suspicionBody.appendChild(row);
      });
      suspicion.table.appendChild(suspicionBody);
      const suspicionNote = document.createElement("p");
      suspicionNote.textContent = result.no_charge
        ? tr("所有人的质疑牌合计相同，没有人被指控。", "Everyone has the same total, so nobody is charged.")
        : tr("合计最高的人被监禁，并列最高则全部监禁。被监禁的人仍然参与胜利判定。",
          "The highest total is imprisoned, and ties imprison everyone at the top. Imprisoned players still take part in the victory check.");
      node.append(suspicionTitle, suspicion.wrap, suspicionNote);

      const handsTitle = document.createElement("h4");
      handsTitle.textContent = tr("最后的手牌", "Final hands");
      const hands = tableNode([tr("玩家", "Player"), tr("留下的牌", "Cards left"), tr("胜利条件", "Win condition")]);
      const handsBody = document.createElement("tbody");
      view.players.forEach((player) => {
        const cards = result.hands[player.player_id] || [];
        const row = document.createElement("tr");
        if (winners.includes(player.player_id)) row.className = "eg-row-win";
        const nameCell = document.createElement("th");
        nameCell.textContent = player.name + (player.is_you ? tr("（你）", " (you)") : "");
        const cardCell = document.createElement("td");
        const winCell = document.createElement("td");
        cards.forEach((entry) => {
          cardCell.appendChild(cardChip(entry.kind));
          const type = typeOf(entry.kind);
          const line = document.createElement("div");
          line.textContent = type ? tr(type.win.zh, type.win.en) : "";
          winCell.appendChild(line);
        });
        if (!cards.length) cardCell.textContent = "–";
        row.append(nameCell, cardCell, winCell);
        handsBody.appendChild(row);
      });
      hands.table.appendChild(handsBody);
      node.append(handsTitle, hands.wrap);

      const ladderTitle = document.createElement("h4");
      ladderTitle.textContent = tr("胜利优先级（1 最先判定）", "Victory priorities (1 is checked first)");
      const ladder = document.createElement("div");
      ladder.className = "eg-ladder";
      (result.groups || []).forEach((group) => {
        const row = document.createElement("div");
        row.className = "eg-ladder-row" + (group.priority === result.deciding_priority ? " eg-ladder-decided" : "");
        const pri = document.createElement("span");
        pri.className = "eg-ladder-pri";
        pri.textContent = `P${group.priority}`;
        const desc = document.createElement("span");
        const kinds = [];
        group.holders.forEach((id) => (result.roles[id] || []).forEach((kind) => {
          if (typeOf(kind)?.priority === group.priority && !kinds.includes(kind)) kinds.push(kind);
        }));
        const condition = tr(PRIORITY_TEXT[group.priority].zh, PRIORITY_TEXT[group.priority].en);
        desc.textContent = `${condition} · ${tr("持有者", "Holders")}: ${group.holders.length ? names(group.holders) : "–"}`
          + (kinds.length ? ` (${kinds.map(cardName).join(tr("、", ", "))})` : "");
        const outcome = document.createElement("span");
        outcome.textContent = group.winners.length
          ? tr(`达成，赢家：${names(group.winners)}`, `Met, winners: ${names(group.winners)}`)
          : tr("未达成", "Not met");
        row.append(pri, desc, outcome);
        describe(row, `ladder_${group.priority}`, {
          zh: `优先级 ${group.priority}：${condition}。持有者：${group.holders.length ? names(group.holders) : "没有人"}。${group.winners.length ? `达成，赢家是 ${names(group.winners)}。` : "未达成。"}`,
          en: `Priority ${group.priority}: ${condition}. Holders: ${group.holders.length ? names(group.holders) : "nobody"}. ${group.winners.length ? `Met, the winners are ${names(group.winners)}.` : "Not met."}`
        }, true);
        ladder.appendChild(row);
      });
      node.append(ladderTitle, ladder);
      if (result.criminal_absent) {
        const note = document.createElement("p");
        note.textContent = tr("犯人 (⛓️) 不在任何人的最后手牌里，优先级 3 作废。",
          "The Criminal (⛓️) is in nobody's final hand, so priority 3 is void.");
        node.appendChild(note);
      }

      if (own()) {
        const actions = document.createElement("div");
        actions.className = "eg-summary-actions";
        if (view.phase === "final_review" && legal("confirm")) {
          actions.appendChild(actionButton("Confirm results", "eg-primary",
            () => { if (!explain.isActive?.()) send({ type: "confirm" }); }, "confirm_results"));
        }
        if (view.game_over) {
          actions.appendChild(actionButton("Play Again", "eg-primary", () => {
            if (inFlight || explain.isActive?.()) return;
            inFlight = true;
            socket.emit("room:start", { config: {} });
            clearTimeout(requestTimer);
            requestTimer = setTimeout(() => { inFlight = false; }, 5000);
          }, "play_again"));
        }
        if (view.phase !== "game_over") {
          const progress = document.createElement("span");
          progress.className = "eg-confirm-progress";
          progress.textContent = tr(`${(view.ready || []).length} / ${view.players.length} 已确认`,
            `${(view.ready || []).length} / ${view.players.length} confirmed`);
          actions.appendChild(progress);
        }
        node.appendChild(actions);
      }
      describe(node, "summary", {
        zh: `终局结算。调和${result.harmony_success ? "成功" : "失败"}（${result.harmony_total} / ${result.target}）。${winners.length ? `赢家：${names(winners)}，由优先级 ${result.deciding_priority} 决定。` : "没有人达成任何优先级，全员失败。"}`,
        en: `The final settlement. The embalming ${result.harmony_success ? "succeeded" : "failed"} (${result.harmony_total} / ${result.target}). ${winners.length ? `Winners: ${names(winners)}, decided by priority ${result.deciding_priority}.` : "Nobody met any priority, so everyone loses."}`
      });
    }

    // ---- history ------------------------------------------------------- //

    function logText(entry) {
      const actor = entry.actor ? playerName(entry.actor) : "";
      const target = entry.target ? playerName(entry.target) : "";
      const destination = entry.destination ? playerName(entry.destination) : "";
      const skill = entry.kind ? cardName(entry.kind) : "";
      switch (entry.key) {
        case "start":
          return tr(`${actor} 持有${cardName("president")}，是起始玩家`, `${actor} holds ${cardName("president")} and starts`);
        case "embalm":
          return tr(`${actor} 把 1 张牌背面放进调和堆`, `${actor} put 1 card face down into the pile`);
        case "suspect":
          return tr(`${actor} 对 ${target} 放了 1 张质疑牌`, `${actor} put 1 suspicion on ${target}`);
        case "skill":
          return tr(`${actor} 发动了${skill}${target ? `（目标：${target}）` : ""}`, `${actor} used ${skill}${target ? ` (target: ${target})` : ""}`);
        case "skill_skipped":
          return tr(`${actor} 的${skill}没有生效`, `${actor}'s ${skill} had no effect`);
        case "swap":
          return tr(`${actor} 和 ${target} 背面交换了 1 张牌`, `${actor} traded 1 card face down with ${target}`);
        case "give":
          return tr(`${actor} 背面给了 ${target} 1 张牌`, `${actor} gave ${target} 1 card face down`);
        case "pass":
          return tr(`${actor} 发动${cardName("newspaper")}，参与者各传 1 张牌`, `${actor} used ${cardName("newspaper")} and everyone passed 1 card`);
        case "pile_swap":
          return tr(`${actor} 用 1 张手牌换走了调和堆里的 1 张`, `${actor} swapped a hand card with a pile card`);
        case "pile_take":
          return tr(`${actor} 从调和堆拿走了 1 张`, `${actor} took 1 card from the pile`);
        case "health_take":
          return tr(`${actor} 从 ${target} 的已使用牌里拿走了 1 张`, `${actor} took 1 used card from ${target}`);
        case "move_suspicion":
          return tr(`${actor} 把 ${target} 的 1 张质疑牌移给了 ${destination}`, `${actor} moved 1 suspicion from ${target} to ${destination}`);
        case "talent_done":
          return tr(`${actor} 的${cardName("talent")}结算完成`, `${actor}'s ${cardName("talent")} resolved`);
        case "end":
          return tr("终局结算", "Final scoring");
        default:
          return entry.key;
      }
    }

    function renderLog() {
      const list = byId("Log");
      list.replaceChildren();
      (view.log || []).slice().reverse().forEach((entry) => {
        const item = document.createElement("li");
        item.textContent = `R${entry.round} · ${logText(entry)}`;
        if (entry.actor === view.you || entry.target === view.you || entry.destination === view.you) item.className = "eg-log-mine";
        list.appendChild(item);
      });
    }

    // ---- render and wiring --------------------------------------------- //

    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      renderStatus();
      renderPile();
      renderPlayers();
      renderTray();
      renderHand();
      renderActions();
      renderNotes();
      renderSummary();
      renderLog();
      document.body.classList.toggle("eg-needs-action", view.legal_actions.length > 0 && !view.game_over);
      hintWidget.refresh();
      explain.refresh?.();
    }

    function renderState(data) {
      if (data?.game_type !== "embalming_girl" || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState?.room_id && currentRoomState.room_id !== data.room_id) return;
      const changed = activeRoom !== data.room_id || view?.you !== data.view.you || view?.revision !== data.view.revision;
      if (activeRoom !== data.room_id || (view && view.you !== data.view.you)) hintWidget.close();
      activeRoom = data.room_id;
      view = data.view;
      inFlight = false;
      flashText = null;
      clearTimeout(requestTimer);
      clearTimeout(flashTimer);
      hideTooltip();
      if (changed) {
        choice = null;
        answer = null;
      }
      render();
    }

    function reset() {
      hintWidget.close();
      if (view || activeRoom) document.querySelectorAll("dialog.obg-explain-dialog[open]").forEach((dialog) => dialog.close());
      view = null;
      activeRoom = null;
      inFlight = false;
      flashText = null;
      lastPhase = null;
      choice = null;
      answer = null;
      clearTimeout(requestTimer);
      clearTimeout(flashTimer);
      hideTooltip();
      help.close();
      explain.exit();
      document.body.classList.remove("eg-needs-action");
      byId("Table").classList.add("hidden");
      byId("Lobby").classList.remove("hidden");
      ["Pile", "Players", "Tray", "Hand", "Actions", "Notes", "Summary", "Log"].forEach((suffix) => byId(suffix).replaceChildren());
      byId("Tray").classList.add("hidden");
      byId("Summary").classList.add("hidden");
      byId("Notes").classList.add("hidden");
      byId("Actions").classList.add("hidden");
      byId("HandWrap").classList.remove("eg-masked");
    }

    function syncRoom(room) {
      if (!room || room.game_type !== "embalming_girl" || room.status === "lobby" || (activeRoom && activeRoom !== room.room_id)) reset();
    }

    function clearSelection() {
      choice = null;
      answer = null;
    }

    byId("HintBtn").addEventListener("click", () => hintWidget.open());
    byId("HelpBtn").addEventListener("click", () => { hintWidget.close(); explain.exit(); hideTooltip(); help.open(); });
    byId("ExplainBtn").addEventListener("click", () => { hintWidget.close(); hideTooltip(); explain.toggle(); });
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
        const node = event.target.closest("[data-eg-tip]");
        if (node && panel.contains(node)) showTooltip(node);
      }
      gesture = null;
    }, true);
    document.addEventListener("pointercancel", () => { suppressClick = Boolean(gesture?.moved); gesture = null; }, true);
    panel.addEventListener("click", (event) => {
      if (event.target.closest("dialog")) return;
      if (suppressClick) {
        suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      // Tapping the empty table cancels the current selection (no Clear button).
      if (!event.target.closest("button, details, [data-eg-tip], .eg-actions, .eg-tray")) {
        clearSelection();
        render();
      }
    }, true);
    panel.addEventListener("pointerover", (event) => {
      if (event.pointerType === "touch") return;
      const node = event.target.closest("[data-eg-tip]");
      if (node) showTooltip(node);
    });
    panel.addEventListener("focusin", (event) => {
      const node = event.target.closest("[data-eg-tip]");
      if (node) showTooltip(node);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || hintWidget.isOpen()) return;
      hideTooltip();
      clearSelection();
      render();
    });
    window.addEventListener("scroll", hideTooltip, true);
    // A tooltip is placed in viewport coordinates, so a resize would leave it
    // outside the new viewport until it times out.
    window.addEventListener("resize", hideTooltip);
    if (typeof socket !== "undefined") {
      socket.on("room:state", syncRoom);
      socket.on("system:error", (payload) => {
        if (!inFlight) return;
        inFlight = false;
        clearTimeout(requestTimer);
        if (payload?.message) flash(String(payload.message));
        render();
      });
    }
    window.renderEmbalmingGirlGameState = renderState;
    window.showEmbalmingGirlHeaderActions = (show) => {
      byId("HeaderActions").style.display = show ? "flex" : "none";
      if (!show) reset();
    };
    window.embalmingGirlDebug = {
      snapshot: () => ({
        revision: view?.revision ?? 0,
        phase: view?.phase || null,
        round: view?.round || 0,
        turn: view?.turn || 0,
        legal: view?.legal_actions || [],
        playable: view?.playable || [],
        choice: choice ? { ...choice } : null,
        answer: answer ? { ...answer } : null,
        pending: view?.pending || null,
        hand: (view?.your_hand || []).map((card) => ({ id: card.id, kind: card.kind, concealed: card.concealed, modes: card.modes })),
        pile: view?.harmony || [],
        target: view?.target || 0,
        winner: view?.winner || [],
        winReason: view?.win_reason || null,
        gameOver: Boolean(view?.game_over),
        ready: view?.ready || [],
        you: view?.you || null,
        players: (view?.players || []).map((player) => ({
          id: player.player_id,
          name: player.name,
          isBot: player.is_bot,
          handCount: player.hand_count,
          used: player.used,
          suspicions: player.suspicion_count,
          finished: player.finished
        }))
      })
    };
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined"
        && lastGameStatePayload?.room_id === currentRoomState?.room_id && currentRoomState?.status !== "lobby") {
      renderState(lastGameStatePayload);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
