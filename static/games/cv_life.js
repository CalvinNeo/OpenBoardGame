(() => {
  "use strict";

  const panel = document.getElementById("cvLifePanel");
  const header = document.getElementById("cvLifeHeaderActions");
  const helpButton = document.getElementById("cvLifeHelpBtn");
  const explainButton = document.getElementById("cvLifeExplainBtn");
  const hintButton = document.getElementById("cvLifeHintBtn");
  if (!panel || !header || !helpButton || !explainButton) return;

  const SYMBOLS = { H: "➕", K: "💡", R: "👥", M: "💵", L: "😊", B: "☹️", W: "🃏" };
  const SYMBOL_NAMES = {
    H: { zh: "健康", en: "Health" }, K: { zh: "知识", en: "Knowledge" }, R: { zh: "关系", en: "Relationship" },
    M: { zh: "金钱", en: "Money" }, L: { zh: "好运", en: "Good luck" }, B: { zh: "厄运", en: "Bad luck" },
    W: { zh: "万能", en: "Any symbol" },
  };
  const TYPES = {
    health: { zh: "健康", en: "Health", icon: "🏃" }, knowledge: { zh: "知识", en: "Knowledge", icon: "📘" },
    relationship: { zh: "关系", en: "Relationship", icon: "🤝" }, work: { zh: "工作", en: "Work", icon: "💼" },
    possession: { zh: "财产", en: "Possession", icon: "🏠" }, event: { zh: "事件", en: "Event", icon: "⚡" },
    goal: { zh: "人生目标", en: "Life goal", icon: "🎯" },
  };
  const STACKS = ["health", "knowledge", "relationship", "work", "possession"];
  const DECKS = { early: { zh: "青年", en: "Early adulthood" }, middle: { zh: "壮年", en: "Middle age" }, old: { zh: "晚年", en: "Old age" } };
  const MARKERS = ["cvl-seat-0", "cvl-seat-1", "cvl-seat-2", "cvl-seat-3"];

  const explanations = {
    status: {
      zh: "状态条显示当前阶段、轮次和该谁行动。每轮由持有自行车(🚲)的玩家开始，按座位顺时针进行。",
      en: "The status bar shows the current phase, the round and whose turn it is. Every round starts with the player holding the bicycle (🚲) and continues clockwise.",
    },
    track: {
      zh: "牌轨是 5 张公开牌。每回合最多买 2 张，费用用骰子符号和标记支付。每轮结束弃掉最左边一张，2 人局每回合都弃。",
      en: "The track holds 5 face-up cards. You may buy up to 2 per turn, paying with dice symbols and tokens. The leftmost card is discarded at the end of each round, or after every turn with 2 players.",
    },
    deck: {
      zh: "牌堆按人生阶段排列：先发青年(🚲)牌，用完发壮年(🚗)牌，最后发晚年(👓)牌。某个牌堆抽完时会触发社会援助。",
      en: "Decks follow the stages of life: early adulthood (🚲) first, then middle age (🚗), then old age (👓). When a deck runs out, social assistance is checked.",
    },
    goals: {
      zh: "公共人生目标(🎯)对所有人开放，终局时完成得最好的玩家得到全部分数，并列则各得一份。每人还有一张秘密的个人目标。",
      en: "Public life goals (🎯) are open to everyone. At the end the player who fulfils each one best takes its full points, and a tie shares them. Everyone also holds one secret personal goal.",
    },
    card: {
      zh: "卡牌上方是费用行，下方是效果行。标题栏颜色和右上角图标表示类型：健康(🏃)、知识(📘)、关系(🤝)、工作(💼)、财产(🏠)、事件(⚡)。",
      en: "A card shows its cost row on top and its effect row at the bottom. The title colour and the icon mark the type: health (🏃), knowledge (📘), relationship (🤝), work (💼), possession (🏠) or event (⚡).",
    },
    cost: {
      zh: "费用行是要支付的符号：健康(➕)、知识(💡)、关系(👥)、金钱(💵)。有的卡只有文字条件。3 个好运(😊)可以代替整行符号费用。",
      en: "The cost row lists the symbols to pay: health (➕), knowledge (💡), relationship (👥) and money (💵). Some cards only state a condition. Three good luck (😊) can replace the whole symbol cost.",
    },
    effect: {
      zh: "效果行是这张卡生效时提供的东西：每回合的符号、额外骰子(🎲)、重掷(🔄)、胜利点(✌️)或特殊能力。被红色斜杠划掉的符号是每回合必须支付的维持费。",
      en: "The effect row is what the card gives while it is the active card of its stack: symbols each turn, extra dice (🎲), rerolls (🔄), points (✌️) or a special ability. A symbol with a red slash is an upkeep cost paid every turn.",
    },
    dice: {
      zh: "基础为 4 颗骰子和 2 次重掷，生效卡可以增加骰子或重掷次数。厄运(☹️)骰通常被冻结，但生效的心理治疗允许每回合在一次重掷中重掷厄运骰。",
      en: "Start with 4 dice and 2 rerolls. Active cards can add dice or rerolls. Bad luck (☹️) dice are normally frozen, but active Psychotherapy allows bad luck dice in one reroll per turn.",
    },
    pool: {
      zh: "符号池是你本回合可以花掉的符号：骰面、标记(生效卡每回合提供的符号)、打出的手牌和借用的邻居符号。没用掉的符号回合结束就作废。",
      en: "The pool holds the symbols you can spend this turn: dice, tokens from your active cards, played hand cards and a borrowed neighbour symbol. Unused symbols are lost at the end of the turn.",
    },
    roll: {
      zh: "Roll 掷出本回合的骰子。点选骰子后按 Reroll 重掷选中的骰子，按 Done 进入购牌阶段。",
      en: "Roll throws this turn's dice. Tap dice to select them, press Reroll to throw the selected ones again, and press Done to move on to buying.",
    },
    end_turn: {
      zh: "End Turn 结束购牌。如果厄运(☹️)符号达到 3 个，你会遭遇不幸，必须弃掉 1 张生效卡。之后自动结算维持费、补牌并轮到下一位。",
      en: "End Turn finishes buying. With 3 bad luck (☹️) symbols you suffer a misfortune and must discard one active card. Upkeep is then paid, the track refills and play passes on.",
    },
    buy: {
      zh: "点选牌轨上的牌，再在弹出的面板里确认 Buy。费用自动用符号池支付，有折扣时少付 1 个符号。",
      en: "Tap a track card and confirm with Buy in the panel. The cost is paid from your pool automatically, and each discount removes one symbol.",
    },
    play: {
      zh: "手牌是童年卡和事件卡，打出后移出游戏。事件卡提供一次性的符号、折扣、额外骰子或保险。",
      en: "Hand cards are childhood and event cards. Playing one removes it from the game and gives a one-off symbol, discount, extra dice or insurance.",
    },
    cv: {
      zh: "你的履历按类型分成 5 叠，只有每叠最上面的牌生效。健康(🏃)、知识(📘)、关系(🤝)的新牌可以放在顶上或压在任意牌下面，工作(💼)和财产(🏠)必须放在顶上。",
      en: "Your CV is five stacks by type and only the top card of each stack is active. New health (🏃), knowledge (📘) and relationship (🤝) cards may go on top or under any card, while work (💼) and possession (🏠) cards must go on top.",
    },
    tokens: {
      zh: "标记代表你生效卡每回合提供的符号，回合开始时刷新，不会累积。",
      en: "Tokens are the symbols your active cards provide each turn. They refresh at the start of your turn and do not accumulate.",
    },
    players: {
      zh: "玩家栏显示每位玩家的履历牌数、各类型张数和当前标记。点开可以查看对方的完整履历。",
      en: "The player list shows each player's CV size, cards per type and current tokens. Tap a player to read their full CV.",
    },
    log: {
      zh: "日志记录公开行动：掷骰、购牌、弃牌、社会援助和计分。可以折叠。",
      en: "The log records public actions: rolls, purchases, discards, social assistance and scoring. It can be folded.",
    },
    next_round: {
      zh: "一轮结束后所有人查看本轮摘要并点击 Next Round，游戏才进入下一轮。",
      en: "When a round ends everyone reviews the summary and presses Next Round before the next round begins.",
    },
    final: {
      zh: "终局面板列出每项得分：健康(🏃)、知识(📘)、关系(🤝)按张数计分，财产(🏠)按牌面分数，个人目标(🎯)和公共目标(🎯)另算。总分最高者胜，同分时履历牌少者胜。",
      en: "The final panel lists every score: health (🏃), knowledge (📘) and relationship (🤝) sets by card count, possession (🏠) points, the personal goal (🎯) and public goals (🎯). The highest total wins, and a tie goes to the smaller CV.",
    },
    draft: {
      zh: "童年轮抽：每人 3 张童年卡，选 1 张留下，其余传给左手边，再从收到的 2 张里选 1 张。持有自行车(🚲)的人成为起始玩家。",
      en: "Childhood draft: everyone keeps 1 of 3 childhood cards and passes the rest to the left, then keeps 1 of the 2 received. Whoever holds the bicycle (🚲) starts.",
    },
    misfortune: {
      zh: "每有 3 个厄运(☹️)符号就遭遇一次不幸，必须弃掉 1 张生效卡（某个牌叠最上面的牌）。人寿保险可以抵消一次。",
      en: "Every 3 bad luck (☹️) symbols cause a misfortune: discard one active card, the top card of a stack. Life insurance cancels one.",
    },
    social: {
      zh: "社会援助：某个牌堆抽完时，履历牌数不超过别人一半的玩家可以免费从牌轨上拿 1 张牌，但仍须满足卡牌的取得条件。Skip 会放弃本次援助并继续游戏。",
      en: "Social assistance: when a deck runs out, a player whose CV is at most half of someone else's may take one track card for free, but must still meet its requirements. Skip declines this assistance and continues play.",
    },
    ability: {
      zh: "特殊能力来自你的生效卡，例如把符号换成另一种符号，或借用相邻玩家工作卡(💼)上的一个符号。每回合一次的能力用完就变灰。",
      en: "Abilities come from your active cards, such as turning one symbol into another or borrowing a symbol from a neighbour's work card (💼). Once-per-turn abilities grey out after use.",
    },
    upkeep: {
      zh: "带红色斜杠的符号是维持费：这张卡生效期间每回合都要支付，付不起就失去这张卡。",
      en: "A symbol with a red slash is upkeep: it must be paid every turn while the card is active, or the card is lost.",
    },
    discount: {
      zh: "折扣方块表示：购买费用里含有这个符号时，少付 1 个符号。",
      en: "A discount square means you pay one fewer symbol when a cost includes that symbol.",
    },
    dialog_close: { zh: "关闭当前面板并回到牌桌。", en: "Close the panel and return to the table." },
  };


  const CVL_HELP_CONFIG = {
    gameId: "cv_life",
    title: { zh: "人生履历 · CV", en: "CV: The Game of Life" },
    basic: {
      win: {
        zh: "掷骰子(🎲)买下经历卡拼成一份履历，终局按健康(🏃)、知识(📘)、关系(🤝)的张数、财产(🏠)分数和人生目标(🎯)计分，总分最高者获胜。",
        en: "Roll dice (🎲) to buy life cards into a CV, then score health (🏃), knowledge (📘) and relationship (🤝) sets, possession (🏠) points and life goals (🎯). The highest total wins.",
      },
      turn: {
        zh: "每回合掷 4 颗骰子并最多重掷 2 次，用骰面符号和标记从牌轨买 1 到 2 张牌放进履历，然后结束回合。",
        en: "Each turn you roll 4 dice with up to 2 rerolls, spend the symbols and your tokens on 1 or 2 track cards for your CV, then end the turn.",
      },
      key: {
        zh: "每叠只有最上面的牌生效，所以买牌要算好保留哪张效果，同时盯着自己的秘密目标(🎯)和场上的公共目标(🎯)。",
        en: "Only the top card of each stack is active, so plan which effect to keep, and keep your secret goal (🎯) and the public goals (🎯) in sight.",
      },
    },
    sections: [
      {
        id: "goal",
        label: { zh: "目标", en: "Goal" },
        html: {
          zh: "<p>每位玩家从童年、青年、壮年到晚年买下经历卡，拼出一份履历。终局分数来自四部分：健康(🏃)、知识(📘)、关系(🤝)三类牌按张数查表，财产(🏠)牌面印的分数，个人人生目标(🎯)，以及公共人生目标(🎯)。</p><p>总分最高者获胜。同分时履历牌数少者获胜，仍然同分则并列。</p>",
          en: "<p>Everyone buys life cards from childhood through old age to build a CV. The final score has four parts: health (🏃), knowledge (📘) and relationship (🤝) cards scored by count, the points printed on possession (🏠) cards, your personal life goal (🎯) and the public life goals (🎯).</p><p>The highest total wins. A tie goes to the smaller CV, and a remaining tie is shared.</p>",
        },
      },
      {
        id: "setup",
        label: { zh: "准备", en: "Setup" },
        html: {
          zh: "<p>青年(🚲)、壮年(🚗)、晚年(👓)三个牌堆洗好，先从青年牌堆翻开 5 张放在牌轨上。每人发 1 张秘密的人生目标(🎯)，再公开「人数减 1」张作为公共目标。</p><p>童年卡每人 3 张，轮流选 1 张留下、其余传给左手边。4 人局用全部 12 张，2 或 3 人局用自行车(🚲)加随机 5 张或 8 张。持有自行车的人把它翻开放进财产(🏠)叠并成为起始玩家。</p>",
          en: "<p>Shuffle the early adulthood (🚲), middle age (🚗) and old age (👓) decks and reveal 5 cards from the early adulthood deck onto the track. Deal one secret life goal (🎯) to each player and reveal one fewer than the player count as public goals.</p><p>Everyone gets 3 childhood cards and drafts: keep 1 and pass the rest to the left. A 4 player game uses all 12, while 2 or 3 players use the bicycle (🚲) plus 5 or 8 random cards. The bicycle holder places it in their possession (🏠) stack and starts.</p>",
        },
      },
      {
        id: "turn",
        label: { zh: "回合", en: "Your turn" },
        html: {
          zh: "<p><strong>掷骰</strong>：掷 4 颗骰子，厄运(☹️)骰被冻结，其余可以重掷，最多 2 次。</p><p><strong>购牌</strong>：从牌轨买 1 到 2 张牌，用骰面符号加标记支付费用。可以打出手牌帮忙，3 个好运(😊)可以免费拿一张牌。</p><p><strong>不幸</strong>：每有 3 个厄运(☹️)符号，弃掉 1 张生效卡。</p><p><strong>写入履历</strong>：健康(🏃)、知识(📘)、关系(🤝)的新牌可以放顶上或压在任意牌下面，工作(💼)和财产(🏠)必须放顶上，事件(⚡)牌留在手里。带红色斜杠的维持费在回合结束前支付，付不起就失去那张卡。</p><p><strong>整理</strong>：牌轨左移并补满 5 张，每轮结束弃掉最左边一张（2 人局每回合都弃），然后轮到下一位。</p>",
          en: "<p><strong>Roll</strong>: throw 4 dice. Bad luck (☹️) dice are frozen and the rest may be rerolled twice.</p><p><strong>Buy</strong>: take 1 or 2 track cards, paying with dice symbols and tokens. Hand cards can help, and 3 good luck (😊) take one card for free.</p><p><strong>Misfortune</strong>: every 3 bad luck (☹️) symbols cost you one active card.</p><p><strong>Add to CV</strong>: new health (🏃), knowledge (📘) and relationship (🤝) cards may go on top or under any card, work (💼) and possession (🏠) cards must go on top, and event (⚡) cards stay in hand. Upkeep marked with a red slash is paid before the turn ends or the card is lost.</p><p><strong>Clean up</strong>: slide the track left and refill to 5, discard the leftmost card at the end of a round (after every turn with 2 players), then pass the turn.</p>",
        },
      },
      {
        id: "cards",
        label: { zh: "卡牌与符号", en: "Cards and symbols" },
        html: {
          zh: "<p>骰面和费用使用六种符号：健康(➕)、知识(💡)、关系(👥)、金钱(💵)、好运(😊)、厄运(☹️)。万能(🃏)可以当作健康、知识、关系或金钱之一。</p><p>效果行可能出现额外骰子(🎲)、重掷(🔄)、胜利点(✌️)、折扣方块（费用里有该符号时少付 1 个）、箭头（把左边的符号换成右边的，或双向）以及红色斜杠的维持费。带两个类型图标的卡在取得时选择归入哪一叠。</p><p>特殊卡：人寿保险抵消一次不幸，动物园之旅本回合多掷 2 颗骰子，魔术师每回合改 1 个符号，环球旅行把 1 个厄运(☹️)换成任意基础符号，记忆大师每回合提供 1 个万能(🃏)，心理治疗允许重掷厄运骰，提前退休之后不能再拿工作(💼)牌。</p>",
          en: "<p>Dice and costs use six symbols: health (➕), knowledge (💡), relationship (👥), money (💵), good luck (😊) and bad luck (☹️). Any (🃏) counts as health, knowledge, relationship or money.</p><p>An effect row can show extra dice (🎲), rerolls (🔄), points (✌️), a discount square (pay one fewer when the cost includes that symbol), arrows (turn the left symbol into the right one, or both ways) and upkeep with a red slash. A card with two type icons lets you choose its stack when you take it.</p><p>Special cards: life insurance cancels one misfortune, zoo trip adds 2 dice this turn, magician changes one symbol per turn, trip around the world turns one bad luck (☹️) into a basic symbol, memory master adds one any (🃏) each turn, psychotherapy lets you reroll bad luck dice, and early retirement forbids further work (💼) cards.</p>",
        },
      },
      {
        id: "scoring",
        label: { zh: "计分", en: "Scoring" },
        html: {
          zh: "<p>健康(🏃)、知识(📘)、关系(🤝)按各自张数查表：1 张 1 分，2 张 3 分，3 张 6 分，4 张 10 分，5 张 15 分，6 张 21 分，7 张 28 分，8 张 36 分，9 张 45 分，10 张 55 分。马拉松运动员、名人、教授生效时让对应类型多算 1 张。</p><p>财产(🏠)把牌面分数相加。个人目标(🎯)按条件计算。公共目标(🎯)只给完成得最好的人，并列则各得全部分数。</p><p>当一轮结束、补完牌轨后，晚年(👓)牌堆剩余张数少于玩家人数时游戏结束。</p>",
          en: "<p>Health (🏃), knowledge (📘) and relationship (🤝) score by count: 1 card 1 point, 2 cards 3, 3 cards 6, 4 cards 10, 5 cards 15, 6 cards 21, 7 cards 28, 8 cards 36, 9 cards 45 and 10 cards 55. Marathon runner, celebrity and professor add one card to their type while active.</p><p>Possession (🏠) cards add their printed points. The personal goal (🎯) scores by its condition. Each public goal (🎯) goes to whoever fulfils it best, and a tie takes the full points.</p><p>The game ends when a round finishes, the track has been refilled and the old age (👓) deck holds fewer cards than there are players.</p>",
        },
      },
      {
        id: "controls",
        label: { zh: "操作", en: "Controls" },
        html: {
          zh: "<p>点选牌轨或手牌会弹出确认面板，在面板里选类型和位置后确认，点面板外侧或按 Esc 取消。掷骰阶段点选骰子再按 Reroll。点任意卡牌可以查看完整说明。</p><p>Explain 之后点选高亮元素查看说明。带说明的图标可以悬停、聚焦或触屏点击查看提示，触屏提示三秒后消失。</p><p>Hint 按钮(💡)在问号左边：它按当前局势列出你现在可以做的事，按优先级排序并说明理由。提示只用公开信息和你的手牌，不会泄露别人的秘密目标。</p>",
          en: "<p>Tapping a track or hand card opens a confirmation panel where you choose the type and position, and tapping outside it or pressing Esc cancels. In the roll phase tap dice and press Reroll. Tap any card to read its full text.</p><p>In Explain mode tap any highlighted element for a description. Icons with a tip can be hovered, focused or tapped, and a tip on a touch screen disappears after three seconds.</p><p>The Hint button (💡) sits left of the question mark: it lists what you can do now, ranked by priority with the reason for each suggestion. Hints use public information and your own hand only, and never reveal another player's secret goal.</p>",
        },
      },
    ],
  };

  let view = null;
  let selected = null;
  let diceSelection = new Set();
  let pending = false;
  let pendingTimer = null;
  let tipTimer = null;
  let signature = null;
  let freshSymbols = new Set();
  let freshTimer = null;
  function poolCounts(state) {
    const counts = {};
    (state?.turn?.pool || []).forEach((item) => { counts[item.sym] = (counts[item.sym] || 0) + 1; });
    return counts;
  }

  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const lang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
  const text = (value) => (value && typeof value === "object" ? value[lang()] || value.en || value.zh || "" : String(value ?? ""));
  const cardName = (card) => text(card?.name);
  const typeName = (type) => (TYPES[type] ? TYPES[type][lang()] : type);
  const typeIcon = (type) => (TYPES[type] ? TYPES[type].icon : "");
  const playerName = (id) => view?.players.find((player) => player.player_id === id)?.name || "—";
  const allowed = (action) => !pending && Boolean(view?.legal_actions?.includes(action));
  const cardById = (id) => view?.cards?.[id];
  const isMine = () => Boolean(view?.players?.some((player) => player.player_id === view.you));
  const me = () => view?.players?.find((player) => player.player_id === view.you) || null;
  const tip = (value, key) => `data-cvl-tip="${esc(value)}"${key ? ` data-cvl-explain="${esc(key)}"` : ""}`;

  const pick = (value, language) => (value && typeof value === "object" ? value[language] || value.en || value.zh || "" : String(value ?? ""));
  const nameOf = (card, language) => pick(card?.name, language);
  const typeNameOf = (type, language) => (TYPES[type] ? TYPES[type][language] : type);
  const typeLabel = (type, language) => `${typeNameOf(type, language)}(${typeIcon(type)})`;
  const symLabel = (symbol, language) => `${SYMBOL_NAMES[symbol] ? SYMBOL_NAMES[symbol][language] : symbol}(${SYMBOLS[symbol] || symbol})`;
  const listLabels = (symbols, language) => symbols.map((symbol) => symLabel(symbol, language)).join(language === "zh" ? "、" : ", ");
  const explain = (key, zh, en) => { explanations[key] = { zh, en }; };
  const tipOf = (zh, en) => (lang() === "en" ? en : zh);
  const dense = (html) => ((html.match(/class="cvl-sym/g) || []).length > 4 ? " cvl-dense" : "");

  function costSentence(card, language) {
    const parts = (card.cost || []).map((symbol) => symLabel(symbol, language));
    let body = parts.join(" ");
    if (card.cost_text) body += (body ? " " : "") + pick(card.cost_text, language);
    if (!body) body = language === "zh" ? "免费" : "free";
    return language === "zh" ? `费用：${body}。` : `Cost: ${body}. `;
  }

  function cardExplanation(card) {
    const typesZh = (card.types || []).map((type) => typeLabel(type, "zh")).join(" / ");
    const typesEn = (card.types || []).map((type) => typeLabel(type, "en")).join(" / ");
    return {
      zh: `「${nameOf(card, "zh")}」· ${typesZh} · #${card.id}。${costSentence(card, "zh")}${card.text_zh}`,
      en: `${nameOf(card, "en")} · ${typesEn} · #${card.id}. ${costSentence(card, "en")}${card.text_en}`,
    };
  }

  function registerStaticExplanations() {
    STACKS.forEach((kind) => {
      const flex = ["health", "knowledge", "relationship"].includes(kind);
      explanations[`type_${kind}`] = {
        zh: `${typeLabel(kind, "zh")}卡：新卡${flex ? "可以放在牌叠顶上或压在任意牌下面" : "必须放在牌叠顶上"}，只有每叠最上面的牌生效。`,
        en: `${typeLabel(kind, "en")} cards: a new card ${flex ? "may go on top or under any card of the stack" : "must go on top of the stack"}, and only the top card of each stack is active.`,
      };
      explanations[`stack_${kind}`] = {
        zh: `你的${typeLabel(kind, "zh")}牌叠：只有最上面的牌生效，点开可以查看整叠。`,
        en: `Your ${typeLabel(kind, "en")} stack: only the top card is active, and tapping it shows the whole stack.`,
      };
      explanations[`count_${kind}`] = {
        zh: `这位玩家的${typeLabel(kind, "zh")}卡数量。`,
        en: `The number of ${typeLabel(kind, "en")} cards this player holds.`,
      };
    });
    explanations.type_event = {
      zh: "事件卡(⚡)：一次性使用，打出后移出游戏，不会进入履历。",
      en: "Event cards (⚡) are used once, leave the game after use and never enter the CV.",
    };
    Object.keys(SYMBOLS).forEach((symbol) => {
      explanations[`dice_${symbol}`] = {
        zh: `这颗骰子显示${symLabel(symbol, "zh")}。${symbol === "B" ? "厄运(☹️)骰通常被冻结。生效的心理治疗允许每回合在一次重掷中选中厄运骰。" : "点选后可以重掷。"}`,
        en: `This die shows ${symLabel(symbol, "en")}. ${symbol === "B" ? "Bad luck (☹️) dice are normally frozen. Active Psychotherapy allows selecting them in one reroll per turn." : "Select it to reroll."}`,
      };
      explanations[`pool_${symbol}`] = {
        zh: `符号池里的${symLabel(symbol, "zh")}：本回合可以用来支付费用。没用掉的符号回合结束就作废。`,
        en: `${symLabel(symbol, "en")} in your pool: you can spend it this turn. Unused symbols are lost at the end of the turn.`,
      };
      explanations[`tokens_${symbol}`] = {
        zh: `标记：你的生效卡每回合提供${symLabel(symbol, "zh")}，回合开始时刷新，不会累积。`,
        en: `Tokens: your active cards provide ${symLabel(symbol, "en")} each turn. They refresh at the start of your turn and do not accumulate.`,
      };
    });
  }

  function costHTML(card) {
    const parts = (card.cost || []).map((symbol, index) => {
      const key = `cost_${card.id}_${index}`;
      explain(key, `「${nameOf(card, "zh")}」的费用需要 1 个${symLabel(symbol, "zh")}。`, `The cost of ${nameOf(card, "en")} needs one ${symLabel(symbol, "en")}.`);
      return `<span class="cvl-sym cvl-sym-${symbol}" tabindex="0" data-cvl-tip="${esc(`${symLabel(symbol, lang())} · ${lang() === "en" ? card.text_en : card.text_zh}`)}" data-cvl-explain="${key}">${SYMBOLS[symbol]}</span>`;
    });
    if (card.cost_text) {
      const key = `cost_${card.id}_text`;
      const condition = card.condition === "has_work"
        ? ["取得条件：已拥有至少 1 张工作卡(💼)。", "Requirement: you already have a work card (💼)."]
        : card.condition === "no_work"
          ? ["取得条件：没有任何工作卡(💼)。", "Requirement: you have no work card (💼)."]
          : [`费用行文字：${pick(card.cost_text, "zh")}。`, `Cost row text: ${pick(card.cost_text, "en")}.`];
      explain(key, `「${nameOf(card, "zh")}」没有符号费用。${condition[0]}`, `${nameOf(card, "en")} has no symbol cost. ${condition[1]}`);
      parts.push(`<span class="cvl-card-text" tabindex="0" data-cvl-tip="${esc(pick(card.cost_text, lang()))}" data-cvl-explain="${key}">${esc(text(card.cost_text))}</span>`);
    }
    if (!parts.length) {
      const key = `cost_${card.id}_free`;
      explain(key, `「${nameOf(card, "zh")}」没有费用。`, `${nameOf(card, "en")} has no cost.`);
      parts.push(`<span class="cvl-card-text cvl-free" tabindex="0" data-cvl-tip="${esc(lang() === "en" ? "Free" : "免费")}" data-cvl-explain="${key}">${lang() === "en" ? "Free" : "免费"}</span>`);
    }
    return parts.join("");
  }

  function effectHTML(card) {
    const parts = [];
    const effect = card.effect || {};
    const event = card.event || {};
    const conversions = effect.convert || [];
    const zhName = `「${nameOf(card, "zh")}」`;
    const enName = nameOf(card, "en");
    const chip = (className, content, tipText, zh, en) => {
      const key = `eff_${card.id}_${parts.length}`;
      explain(key, zh, en);
      parts.push(`<span class="cvl-sym ${className}" tabindex="0" data-cvl-tip="${esc(tipText)}" data-cvl-explain="${key}">${content}</span>`);
    };
    (effect.tokens || []).forEach((symbol) => chip(`cvl-sym-${symbol}`, SYMBOLS[symbol], symLabel(symbol, lang()),
      `${zhName}生效时每回合提供 1 个${symLabel(symbol, "zh")}。${symbol === "W" ? "万能(🃏)可以当作健康、知识、关系或金钱之一。" : ""}`,
      `While active, ${enName} adds one ${symLabel(symbol, "en")} each turn.${symbol === "W" ? " Any (🃏) counts as health, knowledge, relationship or money." : ""}`));
    for (let index = 0; index < (effect.dice || 0); index += 1) {
      chip("cvl-sym-die", "🎲", tipOf("额外骰子(🎲)", "Extra die (🎲)"),
        `${zhName}生效时每回合多掷 1 颗骰子(🎲)，最多 7 颗。`, `While active, ${enName} adds one extra die (🎲) each turn, up to 7 dice.`);
    }
    if (effect.throws) chip("cvl-sym-rr", "🔄", tipOf("额外一次掷骰(🔄)", "Extra throw (🔄)"),
      `${zhName}生效时每回合多一次掷骰机会(🔄)，也就是可以重掷 3 次。`, `While active, ${enName} gives one extra throw (🔄) each turn, so you may reroll three times.`);
    if (effect.reroll_badluck) chip("cvl-sym-rr", "1×🔄", tipOf("每回合一次重掷厄运骰(🔄☹️)", "Once per turn reroll bad luck dice (🔄☹️)"),
      `${zhName}生效时，每回合可以在一次重掷中重掷厄运(☹️)骰。`, `While active, ${enName} lets you reroll bad luck (☹️) dice in one reroll each turn.`);
    (effect.upkeep || []).forEach((symbol) => chip(`cvl-sym-${symbol} cvl-upkeep`, SYMBOLS[symbol], tipOf(`${symLabel(symbol, "zh")} · 维持费`, `${symLabel(symbol, "en")} · upkeep`),
      `${zhName}生效时每回合必须支付 1 个${symLabel(symbol, "zh")}，付不起就失去这张卡。`, `While active, ${enName} costs one ${symLabel(symbol, "en")} each turn, or the card is lost.`));
    if (effect.discount) {
      const value = effect.discount;
      const isType = Boolean(TYPES[value]);
      chip(isType ? "cvl-sym-x cvl-x-type" : `cvl-sym-x cvl-x-${value}`, `${isType ? typeIcon(value) : SYMBOLS[value]}<span class="cvl-sym-badge">−1</span>`,
        tipOf(`少付 1 个${isType ? typeLabel(value, "zh") : symLabel(value, "zh")}`, `Pay one fewer ${isType ? typeLabel(value, "en") : symLabel(value, "en")}`),
        isType ? `${zhName}生效时，购买${typeLabel(value, "zh")}卡少付 1 个符号。` : `${zhName}生效时，购买费用里含有${symLabel(value, "zh")}的卡少付 1 个符号。`,
        isType ? `While active, ${enName} makes ${typeLabel(value, "en")} cards cost one fewer symbol.` : `While active, ${enName} makes cards whose cost includes ${symLabel(value, "en")} one symbol cheaper.`);
    }
    conversions.forEach((entry) => {
      const reverse = conversions.some((other) => other.from.join() === entry.to.join() && other.to.join() === entry.from.join());
      const from = entry.from.length > 2 ? SYMBOLS.W : entry.from.map((symbol) => SYMBOLS[symbol]).join("");
      const to = entry.to.length > 2 ? SYMBOLS.W : entry.to.map((symbol) => SYMBOLS[symbol]).join("");
      const limit = entry.once ? ["每回合一次：", "once per turn "] : ["", ""];
      chip("cvl-sym-conv", `${from}${reverse ? "↔" : "→"}${to}`, tipOf(`把${from}换成${to}`, `Turn ${from} into ${to}`),
        `${zhName}生效时，${limit[0]}把${listLabels(entry.from, "zh")}换成${listLabels(entry.to, "zh")}。`,
        `While active, ${enName} ${limit[1]}turns ${listLabels(entry.from, "en")} into ${listLabels(entry.to, "en")}.`);
    });
    if (effect.double) chip("cvl-sym-double", `+1${typeIcon(effect.double)}`, tipOf(`计分时多算 1 张${typeName(effect.double)}卡`, `Counts as one extra ${typeNameOf(effect.double, "en")} card at scoring`),
      `${zhName}生效时，终局计分多算 1 张${typeLabel(effect.double, "zh")}卡。`, `While active, ${enName} counts as one extra ${typeLabel(effect.double, "en")} card at scoring.`);
    if (effect.neighbor_work) chip("cvl-sym-text", "🤝💼", tipOf("借用相邻玩家工作卡上的 1 个符号", "Use one symbol from a neighbour's work card"),
      `${zhName}生效时，每回合可以使用相邻玩家生效工作卡(💼)上的 1 个符号，对方不会失去它。`, `While active, ${enName} lets you use one symbol from a neighbour's active work card (💼) each turn, and the neighbour keeps it.`);
    if (effect.no_more_work) chip("cvl-sym-text", "🚫💼", tipOf("不能再拿工作卡", "No more work cards"),
      `取得${zhName}后，本局不能再取得任何工作卡(💼)。`, `After taking ${enName}, you may not take any more work cards (💼) this game.`);
    if (card.vp) chip("cvl-sym-vp", `✌️${card.vp}`, tipOf(`胜利点(✌️) ${card.vp}`, `Victory points (✌️) ${card.vp}`),
      `${zhName}在终局计 ${card.vp} 分。`, `${enName} scores ${card.vp} points at the end.`);
    (event.tokens || []).forEach((symbol) => chip(`cvl-sym-${symbol}`, SYMBOLS[symbol], symLabel(symbol, lang()),
      `打出${zhName}后，本回合获得 1 个${symLabel(symbol, "zh")}。事件卡一次性使用，用完移出游戏。`,
      `Playing ${enName} adds one ${symLabel(symbol, "en")} for this turn. Event cards are used once and leave the game.`));
    for (let index = 0; index < (event.dice || 0); index += 1) {
      chip("cvl-sym-die", "🎲", tipOf("本回合额外骰子(🎲)", "Extra die this turn (🎲)"),
        `打出${zhName}后，本回合多掷 1 颗骰子(🎲)，最多 7 颗。`, `Playing ${enName} adds one extra die (🎲) for this turn, up to 7 dice.`);
    }
    if (event.discount) {
      const value = event.discount;
      const isType = Boolean(TYPES[value]);
      chip(isType ? "cvl-sym-x cvl-x-type" : `cvl-sym-x cvl-x-${value}`, `${isType ? typeIcon(value) : SYMBOLS[value]}<span class="cvl-sym-badge">−1</span>`,
        tipOf(`少付 1 个${isType ? typeLabel(value, "zh") : symLabel(value, "zh")}`, `Pay one fewer ${isType ? typeLabel(value, "en") : symLabel(value, "en")}`),
        isType ? `打出${zhName}后，本回合购买${typeLabel(value, "zh")}卡少付 1 个符号。` : `打出${zhName}后，本回合购买费用里含有${symLabel(value, "zh")}的卡少付 1 个符号。`,
        isType ? `Playing ${enName} makes ${typeLabel(value, "en")} cards cost one fewer symbol this turn.` : `Playing ${enName} makes cards whose cost includes ${symLabel(value, "en")} one symbol cheaper this turn.`);
    }
    if (event.insurance) chip("cvl-sym-text", "🛡️", tipOf("抵消一次不幸", "Cancels one misfortune"),
      `打出${zhName}可以抵消一次不幸，不用弃牌。`, `Playing ${enName} cancels one misfortune, so you lose no card.`);
    if (event.old_age_only) chip("cvl-sym-text", "👓", tipOf("只能在晚年打出", "Old age only"),
      `${zhName}只能在晚年阶段打出，也就是牌轨上已经出现晚年(👓)卡之后。`, `${enName} can only be played in old age, once an old age (👓) card is on the track.`);
    if (card.starting_player) chip("cvl-sym-text", "🚲", tipOf("起始玩家", "Starting player"),
      `持有${zhName}的玩家翻开它并成为起始玩家。`, `Whoever holds ${enName} reveals it and is the starting player.`);
    if (!parts.length) {
      const key = `eff_${card.id}_text`;
      explain(key, `${zhName}的效果：${card.text_zh}`, `Effect of ${enName}: ${card.text_en}`);
      return `<span class="cvl-card-text" tabindex="0" data-cvl-tip="${esc(lang() === "en" ? card.text_en : card.text_zh)}" data-cvl-explain="${key}">${esc(lang() === "en" ? card.text_en : card.text_zh)}</span>`;
    }
    return parts.join("");
  }

  function cardHTML(card, options = {}) {
    if (!card) return "";
    const tag = options.button ? "button" : "div";
    const types = card.types || [];
    const classes = ["cvl-card", `cvl-t-${types[0] || "event"}`];
    if (types.length > 1) classes.push("cvl-dual", `cvl-t2-${types[1]}`);
    if (options.selected) classes.push("is-selected");
    if (options.disabled) classes.push("is-disabled");
    if (options.active) classes.push("is-active");
    if (options.large) classes.push("cvl-card-large");
    const cardKey = `card_${card.id}`;
    explanations[cardKey] = cardExplanation(card);
    const tipText = lang() === "en" ? card.text_en : card.text_zh;
    const attrs = options.button
      ? `type="button" data-cvl-card="${card.id}" ${options.dataset || ""} aria-label="${esc(cardName(card))}" aria-disabled="${options.disabled ? "true" : "false"}" data-cvl-tip="${esc(tipText)}" data-cvl-explain="${cardKey}"`
      : `tabindex="0" data-cvl-detail="${card.id}" data-cvl-tip="${esc(tipText)}" data-cvl-explain="${cardKey}"`;
    const icons = types.map((entry) => `<span class="cvl-card-type" tabindex="0" data-cvl-tip="${esc(typeLabel(entry, lang()))}" data-cvl-explain="type_${entry}">${typeIcon(entry)}</span>`).join("");
    const cost = costHTML(card);
    const effect = effectHTML(card);
    return `<${tag} class="${classes.join(" ")}" ${attrs}>
      <span class="cvl-card-head">${icons}<span class="cvl-card-name">${esc(cardName(card))}</span><span class="cvl-card-num">#${card.id}</span></span>
      <span class="cvl-card-cost${dense(cost)}" data-cvl-tip="${esc(lang() === "en" ? "Cost row" : "费用行")}" data-cvl-explain="cost">${cost}</span>
      <span class="cvl-card-art" aria-hidden="true">${esc(card.emoji || "")}</span>
      <span class="cvl-card-effect${dense(effect)}" data-cvl-tip="${esc(lang() === "en" ? "Effect row" : "效果行")}" data-cvl-explain="effect">${effect}</span>
    </${tag}>`;
  }

  function statusText() {
    if (!view) return "";
    const mine = isMine();
    const who = playerName(view.current_turn);
    const en = lang() === "en";
    if (view.phase === "draft") return en ? "Childhood draft — keep one card and pass the rest left" : "童年轮抽：选 1 张留下，其余传给左手边";
    if (view.phase === "game_over") return en ? "Game over — review the final scores" : "对局结束，查看最终得分";
    if (view.phase === "round_end") return en ? `Round ${view.round} complete — review and continue` : `第 ${view.round} 轮结束，确认后继续`;
    if (view.phase === "social") {
      const actor = view.social?.queue?.[0];
      if (actor === view.you) return en ? "Social assistance — take one track card for free" : "社会援助：免费从牌轨拿 1 张牌";
      return en ? `${playerName(actor)} is taking social assistance` : `${playerName(actor)} 正在领取社会援助`;
    }
    if (!mine) return en ? "Spectating" : "观战中";
    if (view.current_turn !== view.you) return en ? `Waiting for ${who}` : `等待 ${who} 行动`;
    if (view.phase === "roll") {
      if (view.turn?.rolled) return en ? "Reroll the dice you select, or continue" : "点选骰子重掷，或继续";
      return en ? "Your turn — roll the dice" : "轮到你了，掷骰子";
    }
    if (view.phase === "buy") return en ? "Buy up to 2 cards, then end your turn" : "最多买 2 张牌，然后结束回合";
    if (view.phase === "misfortune") return en ? "Misfortune — discard one active card" : "不幸：弃掉 1 张生效卡";
    return "";
  }

  function renderTrack() {
    const en = lang() === "en";
    const decks = Object.entries(DECKS).map(([key, label]) => {
      const count = view.decks[key];
      const done = view.exhausted.includes(key);
      const icon = key === "early" ? "🚲" : key === "middle" ? "🚗" : "👓";
      explain(`deck_${key}`, `${label.zh}牌堆还剩 ${count} 张${done ? "（已抽完）" : ""}。牌堆抽完时触发社会援助。`, `The ${label.en} deck holds ${count} cards${done ? " (empty)" : ""}. When a deck runs out, social assistance is checked.`);
      return `<span class="cvl-deck ${done ? "is-empty" : ""}" tabindex="0" data-cvl-tip="${esc(`${text(label)} ${count}`)}" data-cvl-explain="deck_${key}">${icon} ${count}</span>`;
    }).join("");
    const goals = view.public_goals.map((goal) => {
      explain(`goal_${goal.id}`, `公共人生目标「${nameOf(goal, "zh")}」：${goal.text_zh}。终局时完成得最好的玩家得到全部分数，并列则各得一份。`, `Public life goal ${nameOf(goal, "en")}: ${goal.text_en}. At the end the player who fulfils it best takes the full points, and a tie shares them.`);
      return `<button type="button" class="cvl-goal" data-cvl-goal="${goal.id}" data-cvl-tip="${esc(lang() === "en" ? goal.text_en : goal.text_zh)}" data-cvl-explain="goal_${goal.id}">🎯 ${esc(text(goal.name))}</button>`;
    }).join("");
    const canBuy = allowed("buy") && view.phase === "buy";
    const canTake = allowed("social_take") && view.phase === "social";
    const slots = (view.turn?.slots?.length ? view.turn.slots : view.social_slots) || [];
    const cards = view.track.map((cardId, index) => {
      const card = cardById(cardId);
      if (!card) return `<div class="cvl-slot is-empty"></div>`;
      const info = slots.find((slot) => slot.card === cardId);
      const blocked = info?.blocked;
      const usable = (canBuy && info && (info.affordable || info.luck) && !blocked) || (canTake && info && !blocked);
      return `<div class="cvl-slot">${cardHTML(card, { button: usable || canBuy || canTake, dataset: `data-cvl-slot="${index}"`, selected: selected?.slot === index, disabled: (canBuy || canTake) && !usable })}</div>`;
    }).join("");
    return `<section class="cvl-box cvl-track-box">
      <header class="cvl-box-head"><h3>${en ? "Track" : "牌轨"}</h3><div class="cvl-decks">${decks}</div></header>
      <div class="cvl-track" data-cvl-explain="track">${cards}</div>
      <div class="cvl-goals" data-cvl-explain="goals">${goals || `<span class="cvl-muted">${en ? "No public goals" : "没有公共目标"}</span>`}</div>
      ${allowed("social_skip") ? `<div class="cvl-actions"><button type="button" data-cvl-act="social_skip" data-cvl-explain="social">Skip</button></div>` : ""}
    </section>`;
  }

  function poolHTML() {
    const counts = {};
    (view.turn?.pool || []).forEach((item) => { counts[item.sym] = (counts[item.sym] || 0) + 1; });
    const chips = Object.keys(SYMBOLS).filter((symbol) => counts[symbol]).map((symbol) => `<span class="cvl-pool-chip${freshSymbols.has(symbol) ? " cvl-fresh" : ""}" tabindex="0" data-cvl-tip="${esc(`${symLabel(symbol, lang())} × ${counts[symbol]}`)}" data-cvl-explain="pool_${symbol}"><span class="cvl-sym cvl-sym-${symbol}">${SYMBOLS[symbol]}</span><b>${counts[symbol]}</b></span>`).join("");
    return chips || `<span class="cvl-muted">${lang() === "en" ? "Nothing to spend" : "没有可用符号"}</span>`;
  }

  function renderDice() {
    const en = lang() === "en";
    const turn = view.turn;
    if (!turn) return "";
    const mine = view.current_turn === view.you && isMine();
    const rolling = mine && view.phase === "roll";
    const dice = turn.dice.map((die, index) => {
      const selectable = rolling && turn.rolled && turn.throws_left > 0 && (!die.frozen || turn.can_reroll_badluck);
      const chosen = diceSelection.has(index);
      const frozenLabel = turn.can_reroll_badluck ? (en ? " · Psychotherapy available" : " · 可用心理治疗重掷") : (en ? " · frozen" : " · 已冻结");
      const label = `${SYMBOL_NAMES[die.sym]?.[lang()] || ""}(${SYMBOLS[die.sym] || "?"})${die.frozen ? frozenLabel : ""}`;
      return `<button type="button" class="cvl-die ${die.frozen ? "is-frozen" : ""} ${chosen ? "is-selected" : ""} ${selectable ? "" : "is-locked"}" data-cvl-die="${index}" aria-disabled="${selectable ? "false" : "true"}" aria-pressed="${chosen}" data-cvl-tip="${esc(label)}" data-cvl-explain="dice_${die.sym}">${SYMBOLS[die.sym] || "?"}</button>`;
    }).join("");
    const actions = [];
    if (rolling && !turn.rolled) actions.push(`<button type="button" class="cvl-primary" data-cvl-act="roll" data-cvl-explain="roll" ${allowed("roll") ? "" : "disabled"}>${en ? "Roll" : "掷骰"}</button>`);
    if (rolling && turn.rolled) {
      actions.push(`<button type="button" data-cvl-act="reroll" data-cvl-explain="roll" ${allowed("reroll") && diceSelection.size && turn.throws_left > 0 ? "" : "disabled"}>${en ? `Reroll (${turn.throws_left})` : `重掷（${turn.throws_left}）`}</button>`);
      actions.push(`<button type="button" class="cvl-primary" data-cvl-act="end_roll" data-cvl-explain="roll" ${allowed("end_roll") ? "" : "disabled"}>${en ? "Done" : "继续"}</button>`);
    }
    if (mine && view.phase === "buy") actions.push(`<button type="button" class="cvl-primary" data-cvl-act="end_buy" data-cvl-explain="end_turn" ${allowed("end_buy") ? "" : "disabled"}>${en ? "End Turn" : "结束回合"}</button>`);
    if (mine && view.phase === "misfortune" && allowed("discard")) {
      actions.push(`<button type="button" class="cvl-primary" data-cvl-act="open_discard" data-cvl-explain="misfortune">${en ? "Discard an active card" : "弃掉一张生效卡"}</button>`);
    }
    if (mine && view.phase === "misfortune" && turn.hand_info.some((entry) => entry.playable)) {
      const insurance = turn.hand_info.find((entry) => entry.playable);
      actions.push(`<button type="button" data-cvl-hand="${insurance.card}" data-cvl-explain="misfortune" ${allowed("play_hand") ? "" : "disabled"}>${en ? "Play Life Insurance" : "打出人寿保险"}</button>`);
    }
    const abilities = (turn.abilities || []).map((ability, index) => {
      const label = ability.kind === "convert" ? (en ? "Convert" : "换符号") : (en ? "Borrow" : "借用");
      const action = ability.kind === "convert" ? "convert" : "neighbor_symbol";
      const abilityCard = cardById(ability.card);
      const abilityKey = `ability_${ability.card}_${ability.kind === "convert" ? ability.index : "neighbor"}`;
      if (ability.kind === "convert") {
        const pairs = ability.options.map((option) => `${symLabel(option.from, "zh")} → ${symLabel(option.to, "zh")}`).join("；");
        const pairsEn = ability.options.map((option) => `${symLabel(option.from, "en")} → ${symLabel(option.to, "en")}`).join("; ");
        explain(abilityKey, `「${nameOf(abilityCard, "zh")}」的能力（${ability.once ? "每回合一次" : "不限次数"}）：${pairs}。`, `${nameOf(abilityCard, "en")} ability (${ability.once ? "once per turn" : "any number of times"}): ${pairsEn}.`);
      } else {
        explain(abilityKey, `「${nameOf(abilityCard, "zh")}」的能力：每回合可以借用相邻玩家生效工作卡(💼)上的 1 个符号。`, `${nameOf(abilityCard, "en")} ability: each turn borrow one symbol from a neighbour's active work card (💼).`);
      }
      return `<button type="button" class="cvl-ability" data-cvl-ability="${index}" data-cvl-tip="${esc(label)}" data-cvl-explain="${abilityKey}" ${ability.used || !allowed(action) ? "disabled" : ""}>${label}</button>`;
    }).join("");
    const pendingCards = turn.bought.map((item) => cardById(item.card)).filter(Boolean);
    const throws = turn.rolled ? (en ? `${turn.throws_left} rerolls left` : `可重掷 ${turn.throws_left} 次`) : (en ? "Not rolled" : "尚未掷骰");
    return `<section class="cvl-box cvl-dice-box">
      <header class="cvl-box-head"><h3>${en ? "Dice & symbols" : "骰子与符号"}</h3><span class="cvl-throws" ${tip(en ? "Throws left this turn" : "本回合剩余掷骰次数", "dice")}>${throws}</span></header>
      <div class="cvl-dice-row" data-cvl-explain="dice">${dice || `<span class="cvl-muted">${en ? "Press Roll" : "点击掷骰"}</span>`}</div>
      <div class="cvl-pool" data-cvl-explain="pool">${poolHTML()}</div>
      ${turn.played.length ? `<div class="cvl-played" data-cvl-explain="play"><span>${en ? "Played this turn" : "本回合已打出"}</span>${turn.played.map((cardId) => { const card = cardById(cardId); return card ? `<span class="cvl-played-chip" tabindex="0" data-cvl-tip="${esc(lang() === "en" ? card.text_en : card.text_zh)}" data-cvl-explain="card_${cardId}">${esc(cardName(card))}</span>` : ""; }).join("")}</div>` : ""}
      ${pendingCards.length ? `<div class="cvl-pending" data-cvl-explain="cv">${pendingCards.map((card) => cardHTML(card)).join("")}</div>` : ""}
      <div class="cvl-actions">${actions.join("")}${abilities}</div>
    </section>`;
  }

  function stackDetail(kind, player) {
    const stack = player.stacks[kind] || [];
    const cards = stack.map((cardId, index) => cardHTML(cardById(cardId), { active: index === stack.length - 1 })).reverse();
    return `<div class="cvl-stack-detail"><h4>${typeIcon(kind)} ${typeName(kind)} · ${stack.length}</h4>${cards.join("") || `<p class="cvl-muted">${lang() === "en" ? "Empty" : "空"}</p>`}</div>`;
  }

  function renderCv() {
    const en = lang() === "en";
    const player = me();
    if (!player) return "";
    const stacks = STACKS.map((kind) => {
      const stack = player.stacks[kind] || [];
      const activeCard = stack.length ? cardById(stack[stack.length - 1]) : null;
      const covered = stack.slice(0, -1).map((cardId) => {
        const card = cardById(cardId);
        explanations[`card_${cardId}`] = cardExplanation(card);
        return `<span class="cvl-strip" tabindex="0" data-cvl-detail="${cardId}" data-cvl-tip="${esc(lang() === "en" ? card.text_en : card.text_zh)}" data-cvl-explain="card_${cardId}">${esc(cardName(card))}</span>`;
      }).join("");
      return `<div class="cvl-stack" data-cvl-explain="cv">
        <header><span class="cvl-stack-icon">${typeIcon(kind)}</span><span class="cvl-stack-name">${typeName(kind)}</span><span class="cvl-stack-count">${stack.length}</span></header>
        ${activeCard ? cardHTML(activeCard, { active: true }) : `<div class="cvl-empty-stack">${en ? "Empty" : "空"}</div>`}
        <div class="cvl-strips">${covered}</div>
        <button type="button" class="cvl-pill" data-cvl-stack="${kind}" aria-label="${typeName(kind)} ${stack.length}" data-cvl-tip="${esc(`${typeLabel(kind, lang())} × ${stack.length}`)}" data-cvl-explain="stack_${kind}">${typeIcon(kind)}<b>${stack.length}</b>${activeCard ? `<small>${esc(cardName(activeCard))}</small>` : ""}</button>
      </div>`;
    }).join("");
    const tokens = Object.entries(player.tokens).filter(([, count]) => count > 0).map(([symbol, count]) => `<span class="cvl-pool-chip" tabindex="0" data-cvl-tip="${esc(`${symLabel(symbol, lang())} × ${count}`)}" data-cvl-explain="tokens_${symbol}"><span class="cvl-sym cvl-sym-${symbol}">${SYMBOLS[symbol]}</span><b>${count}</b></span>`).join("");
    return `<section class="cvl-box cvl-cv-box">
      <header class="cvl-box-head"><h3>${en ? "Your CV" : "你的履历"}</h3><span class="cvl-cv-count" ${tip(en ? "Cards in your CV" : "履历牌总数", "cv")}>${player.cv_count}</span></header>
      <div class="cvl-stacks">${stacks}</div>
      <div class="cvl-token-row" data-cvl-explain="tokens">${tokens || `<span class="cvl-muted">${en ? "No tokens yet" : "还没有标记"}</span>`}</div>
    </section>`;
  }

  function renderHand() {
    const en = lang() === "en";
    const info = view.turn?.hand_info || [];
    if (!view.hand.length) return "";
    const cards = view.hand.map((cardId) => {
      const card = cardById(cardId);
      const entry = info.find((item) => item.card === cardId);
      const playable = allowed("play_hand") && entry?.playable;
      return cardHTML(card, { button: true, dataset: `data-cvl-hand="${cardId}"`, disabled: !playable, selected: selected?.card === cardId });
    }).join("");
    return `<section class="cvl-box cvl-hand-box">
      <header class="cvl-box-head"><h3>${en ? "Hand" : "手牌"}</h3><span class="cvl-muted">${view.hand.length}</span></header>
      <div class="cvl-hand" data-cvl-explain="play">${cards}</div>
    </section>`;
  }

  function renderPlayers() {
    const en = lang() === "en";
    const rows = view.players.map((player) => {
      const own = player.player_id === view.you;
      const current = player.player_id === view.current_turn && ["roll", "buy", "misfortune"].includes(view.phase);
      const counts = STACKS.map((kind) => `<span class="cvl-mini" tabindex="0" data-cvl-tip="${esc(typeLabel(kind, lang()))}" data-cvl-explain="count_${kind}">${typeIcon(kind)}${player.stacks[kind].length}</span>`).join("");
      const tokens = Object.entries(player.tokens).filter(([, count]) => count > 0).map(([symbol, count]) => `<span class="cvl-mini" tabindex="0" data-cvl-tip="${esc(`${symLabel(symbol, lang())} × ${count}`)}" data-cvl-explain="tokens_${symbol}">${SYMBOLS[symbol]}${count}</span>`).join("");
      const ready = (view.phase === "round_end" || view.phase === "game_over") && player.ready ? ` · ${en ? "Ready" : "已确认"}` : "";
      return `<button type="button" class="cvl-player ${current ? "is-current" : ""} ${own ? "is-own" : ""}" data-cvl-player="${esc(player.player_id)}" data-cvl-explain="players">
        <span class="cvl-marker ${MARKERS[player.seat % MARKERS.length]}" aria-hidden="true"></span>
        <span class="cvl-player-name">${esc(player.name)}${own ? ` <small>${en ? "You" : "你"}</small>` : ""}${player.is_bot ? " 🤖" : ""}</span>
        <span class="cvl-player-counts">${counts}</span>
        <span class="cvl-player-tokens">${tokens}</span>
        <span class="cvl-player-meta">${en ? "Hand" : "手牌"} ${player.hand_count}${player.no_more_work ? " · 🚫💼" : ""}${ready}</span>
      </button>`;
    }).join("");
    return `<section class="cvl-box cvl-players-box"><header class="cvl-box-head"><h3>${en ? "Players" : "玩家"}</h3></header><div class="cvl-players">${rows}</div></section>`;
  }

  function renderLog() {
    const en = lang() === "en";
    const entries = view.log.slice(-40).reverse().map((entry) => `<p><small>R${entry.round}</small><span>${esc(entry.text)}</span></p>`).join("");
    return `<details class="cvl-box cvl-log-box"><summary data-cvl-explain="log">${en ? "Log" : "日志"}</summary><div class="cvl-log">${entries || `<p class="cvl-muted">${en ? "No activity yet." : "暂无记录。"}</p>`}</div></details>`;
  }

  function renderDraft() {
    const en = lang() === "en";
    const options = me()?.draft_options || [];
    const picked = me()?.draft_picked;
    const step = view.draft?.step || 1;
    const cards = options.map((cardId) => cardHTML(cardById(cardId), { button: allowed("draft_pick"), dataset: `data-cvl-draft="${cardId}"`, selected: selected?.card === cardId })).join("");
    const waiting = view.players.filter((player) => !player.draft_picked).map((player) => esc(player.name)).join(" · ");
    const hint = picked ? (en ? "Waiting for the others to choose." : "已选好，等待其他玩家。") : (en ? "Keep one card. The rest pass to your left." : "选 1 张留下，其余传给左手边。");
    return `<section class="cvl-box cvl-draft-box" data-cvl-explain="draft">
      <header class="cvl-box-head"><h3>${en ? `Childhood draft · step ${step} of 2` : `童年轮抽 · 第 ${step} / 2 步`}</h3></header>
      <p class="cvl-hint">${hint}</p>
      <div class="cvl-draft">${cards}</div>
      ${waiting ? `<p class="cvl-muted">${en ? "Still choosing:" : "还在选择："} ${waiting}</p>` : ""}
    </section>`;
  }

  function renderRoundEnd() {
    if (view.phase !== "round_end") return "";
    const en = lang() === "en";
    const events = view.round_summary?.events || [];
    const rows = events.map((event) => {
      const card = event.card ? cardById(event.card) : null;
      const verb = event.kind === "bought" ? (en ? "bought" : "取得") : event.kind === "social" ? (en ? "received" : "获得社会援助") : (en ? "lost" : "失去");
      const note = event.note === "misfortune" ? ` <small>${en ? "misfortune" : "不幸"}</small>` : event.note === "upkeep" ? ` <small>${en ? "upkeep" : "维持费"}</small>` : "";
      return `<li><strong>${esc(playerName(event.player_id))}</strong> ${verb} ${card ? cardHTML(card) : ""}${note}</li>`;
    }).join("");
    const label = view.ready.includes(view.you) ? (en ? "Waiting…" : "等待中…") : (en ? "Next Round" : "下一轮");
    return `<section class="cvl-box cvl-review" data-cvl-explain="next_round">
      <header class="cvl-box-head"><h3>${en ? `Round ${view.round} summary` : `第 ${view.round} 轮小结`}</h3><span>${view.ready.length} / ${view.players.length}</span></header>
      <ul class="cvl-events">${rows || `<li class="cvl-muted">${en ? "Nothing happened this round." : "本轮没有购牌或弃牌。"}</li>`}</ul>
      <div class="cvl-actions"><button type="button" class="cvl-primary" data-cvl-act="next_round" ${allowed("next_round") ? "" : "disabled"}>${label}</button></div>
    </section>`;
  }

  function renderFinal() {
    if (view.phase !== "game_over") return "";
    const en = lang() === "en";
    const rows = view.final_results.map((row) => {
      const goal = view.goals[row.personal_goal_id];
      const publicGoals = row.public_goals.map((entry) => `<span class="cvl-final-goal">🎯 ${esc(text(view.goals[entry.goal]?.name))} +${entry.points}</span>`).join("");
      return `<tr class="${row.rank === 1 ? "is-winner" : ""}">
        <th>${row.rank === 1 ? "🏆 " : ""}${esc(playerName(row.player_id))}</th>
        <td>${row.sets.health}</td><td>${row.sets.knowledge}</td><td>${row.sets.relationship}</td>
        <td>${row.possession_points}</td>
        <td>🎯 ${esc(text(goal?.name))} +${row.personal_goal}</td>
        <td>${publicGoals || "—"}</td>
        <td class="cvl-total">${row.total}</td>
        <td>${row.cv_count}</td>
      </tr>`;
    }).join("");
    const cards = view.final_results.map((row) => {
      const goal = view.goals[row.personal_goal_id];
      const publicGoals = row.public_goals.map((entry) => `<span class="cvl-final-goal">🎯 ${esc(text(view.goals[entry.goal]?.name))} +${entry.points}</span>`).join("");
      return `<article class="cvl-final-card ${row.rank === 1 ? "is-winner" : ""}">
        <header><strong>${row.rank === 1 ? "🏆 " : ""}${esc(playerName(row.player_id))}</strong><b>${row.total}</b></header>
        <div class="cvl-final-line">🏃 ${row.sets.health} · 📘 ${row.sets.knowledge} · 🤝 ${row.sets.relationship} · 🏠 ${row.possession_points}</div>
        <div class="cvl-final-line">🎯 ${esc(text(goal?.name))} +${row.personal_goal}</div>
        ${publicGoals ? `<div class="cvl-final-line">${publicGoals}</div>` : ""}
        <div class="cvl-final-line cvl-muted">${en ? "CV cards" : "履历牌"} ${row.cv_count}</div>
      </article>`;
    }).join("");
    const winners = view.winner.map((id) => playerName(id)).join(" / ");
    const label = view.ready.includes(view.you) ? (en ? "Waiting…" : "等待中…") : (en ? "Confirm" : "确认");
    return `<section class="cvl-box cvl-final" data-cvl-explain="final">
      <header class="cvl-box-head"><h3>🏆 ${esc(winners)}</h3><span>${view.ready.length} / ${view.players.length}</span></header>
      <div class="cvl-final-scroll"><table class="cvl-final-table">
        <thead><tr><th>${en ? "Player" : "玩家"}</th><th>🏃</th><th>📘</th><th>🤝</th><th>🏠</th><th>${en ? "Personal goal" : "个人目标"}</th><th>${en ? "Public goals" : "公共目标"}</th><th>${en ? "Total" : "总分"}</th><th>${en ? "CV" : "履历牌"}</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div><div class="cvl-final-cards">${cards}</div>
      <div class="cvl-actions"><button type="button" class="cvl-primary" data-cvl-act="confirm_end" ${allowed("confirm_end") ? "" : "disabled"}>${label}</button></div>
    </section>`;
  }

  function sheetFor(kind) {
    const en = lang() === "en";
    if (kind === "buy" || kind === "take") {
      const card = cardById(view.track[selected.slot]);
      const info = (view.turn?.slots?.length ? view.turn.slots : view.social_slots || []).find((slot) => slot.card === card.id);
      const kinds = info?.kinds || [];
      const chosenKind = selected.type || kinds[0] || null;
      const stack = chosenKind ? me().stacks[chosenKind] || [] : [];
      const flex = ["health", "knowledge", "relationship"].includes(chosenKind);
      const options = [];
      if (kinds.length > 1) {
        const buttons = kinds.map((entry) => `<button type="button" data-cvl-kind="${entry}" class="${entry === chosenKind ? "is-on" : ""}">${typeIcon(entry)} ${typeName(entry)}</button>`).join("");
        options.push(`<div class="cvl-option"><span>${en ? "Type" : "类型"}</span><div class="cvl-seg">${buttons}</div></div>`);
      }
      if (flex && stack.length) {
        const under = stack.map((cardId) => `<button type="button" data-cvl-under="${cardId}" class="${selected.under === cardId ? "is-on" : ""}">${en ? "Under" : "压在"} ${esc(cardName(cardById(cardId)))}</button>`).join("");
        options.push(`<div class="cvl-option"><span>${en ? "Place" : "位置"}</span><div class="cvl-seg"><button type="button" data-cvl-under="" class="${selected.under == null ? "is-on" : ""}">${en ? "On top" : "放最上面"}</button>${under}</div></div>`);
      }
      if (kind === "buy" && info?.luck) {
        options.push(`<label class="cvl-option cvl-check"><input type="checkbox" data-cvl-luck ${selected.luck ? "checked" : ""}><span>${en ? "Use 3 good luck (free)" : "用 3 个好运免费拿"}</span></label>`);
      }
      let note = info?.blocked ? esc(info.blocked) : "";
      if (!note && kind === "buy") note = selected.luck ? (en ? "Free with 3 good luck." : "用 3 个好运免费取得。") : (en ? "The cost is paid from your pool." : "费用会从符号池自动支付。");
      if (!note) note = en ? "Free with social assistance." : "社会援助免费取得。";
      const confirm = kind === "buy" ? (en ? "Buy" : "购买") : (en ? "Take" : "领取");
      const blocked = Boolean(info?.blocked) || (kind === "buy" && !selected.luck && !info?.affordable);
      return { card, html: `<p class="cvl-sheet-note">${note}</p>${options.join("")}<div class="cvl-sheet-actions"><button type="button" class="cvl-primary" data-cvl-act="${kind}" ${blocked ? "disabled" : ""}>${confirm}</button><button type="button" data-cvl-act="cancel">${en ? "Cancel" : "取消"}</button></div>` };
    }
    if (kind === "play" || kind === "draft") {
      const card = cardById(selected.card);
      const info = (view.turn?.hand_info || []).find((entry) => entry.card === card.id);
      const note = kind === "play" && info && !info.playable ? `<p class="cvl-sheet-note">${esc(info.reason)}</p>` : "";
      const confirm = kind === "play" ? (en ? "Play" : "打出") : (en ? "Keep" : "留下");
      const blocked = kind === "play" ? !allowed("play_hand") || !info?.playable : !allowed("draft_pick");
      return { card, html: `${note}<div class="cvl-sheet-actions"><button type="button" class="cvl-primary" data-cvl-act="${kind}" ${blocked ? "disabled" : ""}>${confirm}</button><button type="button" data-cvl-act="cancel">${en ? "Cancel" : "取消"}</button></div>` };
    }
    if (kind === "discard") {
      const player = me();
      const stacks = STACKS.filter((stack) => player.stacks[stack].length);
      const chosen = selected.stack && player.stacks[selected.stack]?.length ? selected.stack : stacks[0];
      const rows = stacks.map((stack) => {
        const card = cardById(player.stacks[stack][player.stacks[stack].length - 1]);
        return `<button type="button" class="cvl-pick ${stack === chosen ? "is-on" : ""}" data-cvl-pick="${stack}">${cardHTML(card, { active: true })}</button>`;
      }).join("");
      return { card: null, html: `<p class="cvl-sheet-note">${en ? "Choose the active card to lose." : "选择要弃掉的生效卡。"}</p><div class="cvl-picks">${rows}</div><div class="cvl-sheet-actions"><button type="button" class="cvl-primary" data-cvl-act="discard">${en ? "Discard" : "弃掉"}</button><button type="button" data-cvl-act="cancel">${en ? "Cancel" : "取消"}</button></div>` };
    }
    if (kind === "ability") {
      const ability = view.turn.abilities[selected.index];
      let body = "";
      if (ability.kind === "convert") {
        const sources = [...new Set(ability.options.map((option) => option.from))];
        const targets = [...new Set(ability.options.filter((option) => option.from === selected.from).map((option) => option.to))];
        const fromButtons = sources.map((symbol) => `<button type="button" data-cvl-from="${symbol}" class="${selected.from === symbol ? "is-on" : ""}">${SYMBOLS[symbol]}</button>`).join("");
        const toButtons = targets.map((symbol) => `<button type="button" data-cvl-to="${symbol}" class="${selected.to === symbol ? "is-on" : ""}">${SYMBOLS[symbol]}</button>`).join("");
        body = `<div class="cvl-option"><span>${en ? "From" : "从"}</span><div class="cvl-seg">${fromButtons}</div></div><div class="cvl-option"><span>${en ? "To" : "换成"}</span><div class="cvl-seg">${toButtons}</div></div>`;
      } else {
        const neighbor = ability.neighbors.find((entry) => entry.player_id === selected.neighbor) || ability.neighbors[0];
        const neighborButtons = ability.neighbors.map((entry) => `<button type="button" data-cvl-neighbor="${esc(entry.player_id)}" class="${neighbor && entry.player_id === neighbor.player_id ? "is-on" : ""}">${esc(playerName(entry.player_id))}</button>`).join("");
        const symbolButtons = (neighbor?.symbols || []).map((symbol) => `<button type="button" data-cvl-symbol="${symbol}" class="${selected.symbol === symbol ? "is-on" : ""}">${SYMBOLS[symbol]}</button>`).join("");
        body = `<div class="cvl-option"><span>${en ? "Neighbour" : "邻居"}</span><div class="cvl-seg">${neighborButtons}</div></div><div class="cvl-option"><span>${en ? "Symbol" : "符号"}</span><div class="cvl-seg">${symbolButtons}</div></div>`;
      }
      const ready = ability.kind === "convert" ? Boolean(selected.from && selected.to && selected.from !== selected.to) : Boolean(selected.neighbor && selected.symbol);
      return { card: cardById(ability.card), html: `${body}<div class="cvl-sheet-actions"><button type="button" class="cvl-primary" data-cvl-act="ability" ${ready ? "" : "disabled"}>${en ? "Use" : "使用"}</button><button type="button" data-cvl-act="cancel">${en ? "Cancel" : "取消"}</button></div>` };
    }
    if (kind === "stack") {
      const player = view.players.find((entry) => entry.player_id === selected.player) || me();
      const cards = STACKS.map((stack) => stackDetail(stack, player)).join("");
      const goal = player.goal && view.goals[player.goal] ? ` · 🎯 ${esc(text(view.goals[player.goal].name))}` : "";
      return { card: null, html: `<h3 class="cvl-sheet-title">${esc(player.name)}${goal}</h3><div class="cvl-stack-list">${cards}</div><div class="cvl-sheet-actions"><button type="button" data-cvl-act="cancel" data-cvl-explain="dialog_close">${en ? "Close" : "关闭"}</button></div>` };
    }
    if (kind === "goal") {
      const goal = view.goals[selected.goal];
      return { card: null, html: `<h3 class="cvl-sheet-title">🎯 ${esc(text(goal.name))}</h3><p class="cvl-sheet-note">${esc(lang() === "en" ? goal.text_en : goal.text_zh)}</p><div class="cvl-sheet-actions"><button type="button" data-cvl-act="cancel" data-cvl-explain="dialog_close">${en ? "Close" : "关闭"}</button></div>` };
    }
    const card = cardById(selected.card);
    return { card, html: `<p class="cvl-sheet-note">${esc(lang() === "en" ? card.text_en : card.text_zh)}</p><div class="cvl-sheet-actions"><button type="button" data-cvl-act="cancel" data-cvl-explain="dialog_close">${en ? "Close" : "关闭"}</button></div>` };
  }

  function renderOverlay() {
    if (!selected) return "";
    const sheet = sheetFor(selected.sheet);
    return `<div class="cvl-overlay" data-cvl-overlay><div class="cvl-sheet" role="dialog" aria-label="${esc(selected.sheet)}">
      ${sheet.card ? cardHTML(sheet.card, { large: true }) : ""}
      ${sheet.html}
    </div></div>`;
  }

  const SET_SCORE = [0, 1, 3, 6, 10, 15, 21, 28, 36, 45, 55];
  const SYMBOL_WORTH = { H: 1, K: 1, R: 1, M: 1.15, L: 0.5, B: -1, W: 1.2 };
  const FLEX = ["health", "knowledge", "relationship"];

  function stackCounts(player) {
    const counts = {};
    STACKS.forEach((kind) => { counts[kind] = (player.stacks[kind] || []).length; });
    return counts;
  }

  function tokenWorth(card) {
    const effect = card.effect || {};
    const event = card.event || {};
    const tokens = effect.tokens || event.tokens || [];
    let worth = tokens.reduce((sum, symbol) => sum + (SYMBOL_WORTH[symbol] || 0), 0);
    worth += 0.9 * (effect.dice || 0) + 0.6 * (effect.throws || 0);
    if (effect.reroll_badluck) worth += 0.8;
    if (effect.discount) worth += 1.4;
    if (effect.convert && effect.convert.length) worth += 0.9;
    if (effect.neighbor_work) worth += 0.7;
    if (effect.double) worth += 1.5;
    if (effect.upkeep && effect.upkeep.length) worth -= 0.8 * effect.upkeep.length;
    if (event.insurance) worth += 0.6;
    if (event.dice) worth += 0.8;
    if (event.discount) worth += 0.9;
    return worth;
  }

  function goalWorth(view, player, card) {
    const counts = stackCounts(player);
    const types = card.types.filter((type) => STACKS.includes(type));
    const goals = (view.public_goals || []).map((goal) => ({ goal, own: false }));
    if (view.goal && view.goals[view.goal]) goals.push({ goal: view.goals[view.goal], own: true });
    let bonus = 0;
    goals.forEach(({ goal }) => {
      const kind = goal.kind;
      if (kind === "collector" && types.includes("possession")) bonus += 1.2;
      else if (kind === "hard_worker" && types.includes("work")) bonus += 2;
      else if (kind === "renaissance_man" && types.length) {
        const lowest = Math.min(...STACKS.map((stack) => counts[stack]));
        bonus += types.some((type) => counts[type] === lowest) ? 1.5 : 0.4;
      } else if (kind === "sound_mind" && types.some((type) => type === "knowledge" || type === "health")) bonus += 1;
      else if (kind === "activist" && types.some((type) => type === "relationship" || type === "health")) bonus += 1;
      else if (kind === "successful_person" && types.some((type) => type === "possession" || type === "work")) bonus += 1;
      else if (kind === "life_of_the_party" && types.some((type) => type === "relationship" || type === "knowledge")) bonus += 1;
      else if (kind === "jack_of_all_trades") bonus += 0.4 * ((card.effect?.tokens || []).length);
    });
    return bonus;
  }

  function cardWorth(view, player, card) {
    if (card.types[0] === "event") return 0.6 * tokenWorth(card) + 0.3;
    const counts = stackCounts(player);
    const cardsLeft = view.decks.early + view.decks.middle + view.decks.old + view.track.filter(Boolean).length;
    const turns = Math.max(1, Math.floor(cardsLeft / Math.max(1, view.players.length)));
    let worth = 0;
    if (card.types.includes("possession")) worth += (card.vp || 0) * 1.2;
    FLEX.forEach((kind) => {
      if (!card.types.includes(kind)) return;
      const have = counts[kind];
      worth += (SET_SCORE[Math.min(have + 1, 10)] - SET_SCORE[Math.min(have, 10)]) * 1.2;
    });
    if (card.types.includes("work")) worth += 1;
    worth += tokenWorth(card) * Math.min(turns, 5) * 0.55;
    return worth + goalWorth(view, player, card);
  }

  function costText(card, language) {
    const parts = (card.cost || []).map((symbol) => SYMBOLS[symbol]);
    let body = parts.join("");
    if (card.cost_text) body += (body ? " " : "") + pick(card.cost_text, language);
    return body || (language === "zh" ? "免费" : "free");
  }

  function missingSymbols(pool, need) {
    const short = [];
    Object.keys(need || {}).forEach((symbol) => {
      const gap = (need[symbol] || 0) - (pool[symbol] || 0);
      if (gap > 0) short.push(`${SYMBOLS[symbol]}×${gap}`);
    });
    return short;
  }

  function cardReasons(view, player, card) {
    const en = lang() === "en";
    const out = [];
    const effect = card.effect || {};
    if (card.types[0] === "event") {
      out.push(en ? card.text_en : card.text_zh);
      return out;
    }
    const counts = stackCounts(player);
    if (card.vp) out.push(en ? `Scores ${card.vp} points at the end.` : `终局直接 ${card.vp} 分。`);
    FLEX.forEach((kind) => {
      if (!card.types.includes(kind)) return;
      const have = counts[kind];
      const gain = SET_SCORE[Math.min(have + 1, 10)] - SET_SCORE[Math.min(have, 10)];
      if (gain > 0) {
        out.push(en ? `${typeNameOf(kind, "en")} set goes from ${have} to ${have + 1} cards, worth +${gain} points.`
          : `${typeNameOf(kind, "zh")}从 ${have} 张变 ${have + 1} 张，套装分 +${gain}。`);
      }
    });
    const tokens = effect.tokens || [];
    if (tokens.length) {
      out.push(en ? `While active it adds ${tokens.map((symbol) => symLabel(symbol, "en")).join(" ")} each turn.`
        : `生效时每回合提供 ${tokens.map((symbol) => symLabel(symbol, "zh")).join(" ")}。`);
    }
    if (effect.dice) out.push(en ? `One more die each turn.` : `每回合多掷 ${effect.dice} 颗骰子。`);
    if (effect.throws) out.push(en ? "One extra throw each turn." : "每回合多一次掷骰机会。");
    if (effect.reroll_badluck) out.push(en ? "Lets you reroll bad luck dice once per turn." : "每回合可以重掷一次厄运骰。");
    if (effect.discount) {
      const value = effect.discount;
      const label = TYPES[value] ? typeLabel(value, lang()) : symLabel(value, lang());
      out.push(en ? `Makes costs with ${label} one symbol cheaper.` : `买含${label}的卡少付 1 个符号。`);
    }
    if (effect.convert && effect.convert.length) {
      const entry = effect.convert[0];
      out.push(en ? `Turns ${listLabels(entry.from, "en")} into ${listLabels(entry.to, "en")}.`
        : `可以把${listLabels(entry.from, "zh")}换成${listLabels(entry.to, "zh")}。`);
    }
    if (effect.double) out.push(en ? `Counts as one extra ${typeNameOf(effect.double, "en")} card at scoring.` : `计分时多算 1 张${typeNameOf(effect.double, "zh")}卡。`);
    if (effect.neighbor_work) out.push(en ? "Borrows one symbol from a neighbour's work card." : "可以借邻居工作卡上的 1 个符号。");
    if (effect.upkeep && effect.upkeep.length) {
      out.push(en ? `Costs ${effect.upkeep.map((symbol) => symLabel(symbol, "en")).join(" ")} every turn while active.`
        : `生效时每回合要付 ${effect.upkeep.map((symbol) => symLabel(symbol, "zh")).join(" ")}。`);
    }
    const goals = (view.public_goals || []).map((goal) => ({ goal, own: false }));
    if (view.goal && view.goals[view.goal]) goals.push({ goal: view.goals[view.goal], own: true });
    const blank = { types: [], effect: {} };
    goals.forEach(({ goal, own }) => {
      const gain = goalBonusFor(goal, player, card) - goalBonusFor(goal, player, blank);
      if (gain < 0.5) return;
      const label = own ? (en ? "your life goal" : "你的人生目标") : (en ? "public goal" : "公共目标");
      out.push(en ? `Fits ${label} "${nameOf(goal, "en")}".` : `契合${label}「${nameOf(goal, "zh")}」。`);
    });
    return out;
  }

  function goalBonusFor(goal, player, card) {
    const counts = stackCounts(player);
    const types = card.types.filter((type) => STACKS.includes(type));
    const kind = goal.kind;
    if (kind === "collector") return types.includes("possession") ? 1.2 : 0;
    if (kind === "hard_worker") return types.includes("work") ? 2 : 0;
    if (kind === "renaissance_man") {
      if (!types.length) return 0;
      const lowest = Math.min(...STACKS.map((stack) => counts[stack]));
      return types.some((type) => counts[type] === lowest) ? 1.5 : 0.4;
    }
    if (kind === "sound_mind") return types.some((type) => type === "knowledge" || type === "health") ? 1 : 0;
    if (kind === "activist") return types.some((type) => type === "relationship" || type === "health") ? 1 : 0;
    if (kind === "successful_person") return types.some((type) => type === "possession" || type === "work") ? 1 : 0;
    if (kind === "life_of_the_party") return types.some((type) => type === "relationship" || type === "knowledge") ? 1 : 0;
    if (kind === "jack_of_all_trades") return 0.4 * ((card.effect?.tokens || []).length);
    return 0;
  }

  function placementAdvice(player, card, kind) {
    const en = lang() === "en";
    const stack = player.stacks[kind] || [];
    if (!FLEX.includes(kind) || !stack.length) return "";
    const top = cardById(stack[stack.length - 1]);
    if (!top) return "";
    const topEffect = top.effect || {};
    if (topEffect.double && !(card.effect || {}).double) {
      return en ? `Put it under "${nameOf(top, "en")}" so that card stays active and keeps its scoring bonus.`
        : `压在「${nameOf(top, "zh")}」下面，让它继续生效并保留计分加成。`;
    }
    if (tokenWorth(top) > tokenWorth(card) + 0.2) {
      return en ? `Put it under "${nameOf(top, "en")}" to keep the stronger effect active.`
        : `压在「${nameOf(top, "zh")}」下面，保留更强的效果。`;
    }
    return en ? "Put it on top so its effect is active." : "放在最上面，让它的效果生效。";
  }

  function poolCountsOf(turn) {
    const counts = {};
    (turn?.pool || []).forEach((item) => { counts[item.sym] = (counts[item.sym] || 0) + 1; });
    return counts;
  }

  function upkeepNotes(view, player, turn, planned) {
    const en = lang() === "en";
    const notes = [];
    const pool = poolCountsOf(turn);
    (planned || []).forEach((symbol) => { pool[symbol] = Math.max(0, (pool[symbol] || 0) - 1); });
    STACKS.forEach((kind) => {
      const stack = player.stacks[kind] || [];
      const top = stack.length ? cardById(stack[stack.length - 1]) : null;
      const upkeep = top?.effect?.upkeep || [];
      upkeep.forEach((symbol) => {
        if ((pool[symbol] || 0) < 1) {
          notes.push(en ? `"${nameOf(top, "en")}" needs one ${symLabel(symbol, "en")} for upkeep this turn and you cannot pay it, so it will be lost.`
            : `「${nameOf(top, "zh")}」这回合要付 1 个${symLabel(symbol, "zh")}维持费，你付不起，会失去这张卡。`);
        }
      });
    });
    return notes;
  }

  function buildHint(view) {
    const en = lang() === "en";
    const player = me();
    const hint = { summary: "", items: [], notes: [] };
    if (!player) {
      hint.summary = en ? "You are spectating, so there is nothing for you to do." : "你在观战，现在没有可以做的事。";
      return hint;
    }
    const phase = view.phase;
    const turn = view.turn;
    const mine = view.current_turn === view.you;
    const item = (rank, text, why) => hint.items.push({ rank, text, why: (Array.isArray(why) ? why : [why]).filter(Boolean) });

    if (phase === "draft") {
      const options = (player.draft_options || []).map((cardId) => ({ card: cardById(cardId), worth: cardWorth(view, player, cardById(cardId)) }))
        .sort((a, b) => b.worth - a.worth);
      hint.summary = en ? "Keep one childhood card; the other cards pass to your left." : "从童年卡里留 1 张，其余传给左手边。";
      options.slice(0, 2).forEach((option, index) => {
        const card = option.card;
        const why = cardReasons(view, player, card);
        if (card.starting_player) why.push(en ? "It makes you the starting player." : "它让你成为起始玩家。");
        item(index === 0 ? "first" : "next", en ? `Keep "${nameOf(card, "en")}"` : `留「${nameOf(card, "zh")}」`, why);
      });
      return hint;
    }
    if (phase === "round_end") {
      hint.summary = en ? "The round is over. Everyone has to confirm before the next round starts." : "本轮结束，所有人确认后才进入下一轮。";
      const ready = view.ready.includes(view.you);
      item("first", ready ? (en ? "Wait for the others to confirm." : "等其他人确认。") : (en ? "Press Next Round." : "点 Next Round。"),
        en ? `Decks left: early ${view.decks.early}, middle ${view.decks.middle}, old ${view.decks.old}. The game ends when the old age deck holds fewer cards than there are players.`
          : `牌堆剩余：青年 ${view.decks.early}、壮年 ${view.decks.middle}、晚年 ${view.decks.old}。晚年牌堆少于玩家人数时游戏结束。`);
      return hint;
    }
    if (phase === "game_over") {
      hint.summary = en ? "The game is over. Check the score table, then confirm." : "对局结束，查看得分表后确认。";
      const ready = view.ready.includes(view.you);
      item("first", ready ? (en ? "Wait for the others to confirm." : "等其他人确认。") : (en ? "Press Confirm." : "点 Confirm。"),
        en ? "After everyone confirms you can use Play Again in Room Control." : "全员确认后可以在 Room Control 里 Play Again。");
      return hint;
    }
    if (phase === "social") {
      const actor = view.social?.queue?.[0];
      if (actor !== view.you) {
        hint.summary = en ? `${playerName(actor)} is taking social assistance.` : `${playerName(actor)} 正在领取社会援助。`;
        return hint;
      }
      hint.summary = en ? "Social assistance: take one track card for free." : "社会援助：免费从牌轨拿 1 张牌。";
      const options = (view.social_slots || []).filter((slot) => !slot.blocked).map((slot) => ({ slot, card: cardById(slot.card), worth: cardWorth(view, player, cardById(slot.card)) }))
        .sort((a, b) => b.worth - a.worth);
      options.slice(0, 2).forEach((option, index) => {
        const card = option.card;
        const why = cardReasons(view, player, card);
        const place = option.slot.kinds.length === 1 ? placementAdvice(player, card, option.slot.kinds[0]) : "";
        if (place) why.push(place);
        item(index === 0 ? "first" : "next", en ? `Take "${nameOf(card, "en")}" for free` : `免费拿「${nameOf(card, "zh")}」`, why);
      });
      if (!options.length) item("first", en ? "Press Skip." : "点跳过。", en ? "No card on the track can be taken." : "牌轨上没有可以拿的牌。");
      return hint;
    }
    if (!mine) {
      hint.summary = en ? `${playerName(view.current_turn)} is acting. You can look at the track and the public goals while you wait.`
        : `现在轮到 ${playerName(view.current_turn)}，你可以先看牌轨和公共目标，想好下回合要买什么。`;
      return hint;
    }
    if (phase === "misfortune") {
      hint.summary = en ? "Misfortune: every three bad luck symbols cost you one active card." : "不幸：每 3 个厄运要弃掉 1 张生效卡。";
      const stacks = STACKS.filter((kind) => (player.stacks[kind] || []).length)
        .map((kind) => ({ kind, card: cardById(player.stacks[kind][player.stacks[kind].length - 1]) }))
        .filter((entry) => entry.card)
        .map((entry) => ({ ...entry, worth: cardWorth(view, player, entry.card) }))
        .sort((a, b) => a.worth - b.worth);
      const insurance = (turn.hand_info || []).find((entry) => entry.playable && (cardById(entry.card)?.event || {}).insurance);
      if (insurance) {
        const insuranceCard = cardById(insurance.card);
        item("first", en ? `Play "${nameOf(insuranceCard, "en")}"` : `打出「${nameOf(insuranceCard, "zh")}」`,
          en ? "It cancels this misfortune, so you keep every card." : "它抵消这次不幸，一张卡都不用弃。");
      }
      stacks.slice(0, 2).forEach((entry, index) => {
        const why = [en ? `It is the weakest active card in your CV: ${entry.card.text_en}` : `它是你履历里最弱的生效卡：${entry.card.text_zh}`];
        if (entry.card.vp) why.push(en ? `You also lose its ${entry.card.vp} points.` : `同时会失去它的 ${entry.card.vp} 分。`);
        item(insurance ? "next" : (index === 0 ? "first" : "next"), en ? `Discard "${nameOf(entry.card, "en")}" (${typeNameOf(entry.kind, "en")})` : `弃掉「${nameOf(entry.card, "zh")}」（${typeNameOf(entry.kind, "zh")}）`, why);
      });
      return hint;
    }
    if (phase === "roll") {
      const pool = poolCountsOf(turn);
      const targets = (turn.slots || []).filter((slot) => !slot.blocked).map((slot) => ({ slot, card: cardById(slot.card), worth: cardWorth(view, player, cardById(slot.card)) }))
        .sort((a, b) => b.worth - a.worth);
      if (!turn.rolled) {
        hint.summary = en ? "Your turn: roll the dice first." : "轮到你了，先掷骰。";
        item("first", en ? "Press Roll." : "点 Roll 掷骰。", en ? "You roll four dice and may reroll twice. Bad luck dice are frozen." : "掷 4 颗骰子，最多重掷 2 次；厄运骰会被冻结。");
        targets.slice(0, 2).forEach((target) => {
          item("next", en ? `Aim for "${nameOf(target.card, "en")}" (${costText(target.card, "en")})` : `瞄准「${nameOf(target.card, "zh")}」（${costText(target.card, "zh")}）`,
            en ? `It is one of the most valuable cards on the track right now: ${cardReasons(view, player, target.card)[0] || ""}` : `它是现在牌轨上最值的卡之一：${cardReasons(view, player, target.card)[0] || ""}`);
        });
        return hint;
      }
      const ready = targets.filter((target) => target.slot.affordable || target.slot.luck);
      const luckDice = (turn.dice || []).filter((die) => die.sym === "L").length;
      if (ready.length) {
        hint.summary = en ? "You can already pay for a card, so stop rolling." : "已经有付得起的卡了，不用再掷。";
        item("first", en ? "Press Done and buy." : "点 Done 进入购牌。", ready.slice(0, 2).map((target) => en ? `"${nameOf(target.card, "en")}" is affordable.` : `「${nameOf(target.card, "zh")}」已经付得起。`));
        return hint;
      }
      if (turn.throws_left > 0) {
        const wanted = {};
        targets.slice(0, 2).forEach((target) => { Object.keys(target.slot.need || {}).forEach((symbol) => { wanted[symbol] = (wanted[symbol] || 0) + (target.slot.need[symbol] || 0); }); });
        const keep = {};
        const reroll = [];
        (turn.dice || []).forEach((die, index) => {
          if (die.frozen) { keep[die.sym] = (keep[die.sym] || 0) + 1; return; }
          if (wanted[die.sym] && (keep[die.sym] || 0) < wanted[die.sym]) { keep[die.sym] = (keep[die.sym] || 0) + 1; return; }
          if (die.sym === "L" && luckDice >= 2) { keep.L = (keep.L || 0) + 1; return; }
          reroll.push(index);
        });
        hint.summary = en ? `You have ${turn.throws_left} reroll(s) left.` : `还可以重掷 ${turn.throws_left} 次。`;
        if (reroll.length) {
          item("first", en ? `Select dice ${reroll.map((index) => index + 1).join(", ")} and press Reroll.` : `点选第 ${reroll.map((index) => index + 1).join("、")} 颗骰子再按 Reroll。`,
            en ? `They do not help with ${targets.slice(0, 2).map((target) => `"${nameOf(target.card, "en")}"`).join(" or ")}, which are your best targets.`
              : `它们对${targets.slice(0, 2).map((target) => `「${nameOf(target.card, "zh")}」`).join("或")}没有帮助，而这两张是你最值得买的。`);
        } else {
          item("first", en ? "Press Done." : "点 Done。", en ? "Every die already helps with your targets." : "每颗骰子都已经对目标卡有用。");
        }
        if (luckDice >= 2) hint.notes.push(en ? "Two good luck dice are showing: one more good luck takes any card for free." : "已经有 2 个好运骰：再掷出 1 个好运就能免费拿任意一张牌。");
        return hint;
      }
      hint.summary = en ? "No rerolls left." : "重掷次数用完了。";
      item("first", en ? "Press Done and see what you can buy." : "点 Done，看看能买什么。", en ? "Unused symbols are lost at the end of the turn." : "没用掉的符号回合结束就作废。");
      return hint;
    }
    if (phase === "buy") {
      const pool = poolCountsOf(turn);
      const left = 2 - (turn.bought || []).length;
      const options = (turn.slots || []).filter((slot) => !slot.blocked && (slot.affordable || slot.luck))
        .map((slot) => ({ slot, card: cardById(slot.card), worth: cardWorth(view, player, cardById(slot.card)) }))
        .sort((a, b) => b.worth - a.worth);
      const planned = [];
      if (left > 0 && options.length) {
        hint.summary = en ? `You may buy up to ${left} more card(s).` : `本回合还可以买 ${left} 张。`;
        options.slice(0, left).forEach((option, index) => {
          const card = option.card;
          const useLuck = option.slot.luck && !option.slot.affordable;
          const why = cardReasons(view, player, card);
          why.unshift(useLuck ? (en ? "Three good luck symbols take it for free." : "用 3 个好运免费拿。")
            : (en ? `Cost ${costText(card, "en")}, which your pool covers.` : `费用 ${costText(card, "zh")}，你的符号池付得起。`));
          const place = option.slot.kinds.length === 1 ? placementAdvice(player, card, option.slot.kinds[0]) : "";
          if (place) why.push(place);
          if (option.slot.kinds.length > 1) why.push(en ? "It is a two-colour card: pick the stack when you buy it." : "这是双色卡，买的时候要选归入哪一叠。");
          const verb = useLuck ? (en ? "Take " : "免费拿") : (en ? "Buy " : "买");
          item(index === 0 ? "first" : "next", verb + (en ? `"${nameOf(card, "en")}"` : `「${nameOf(card, "zh")}」`), why);
          (card.cost || []).forEach((symbol) => planned.push(symbol));
        });
      } else {
        hint.summary = left > 0 ? (en ? "Nothing on the track is affordable right now." : "现在牌轨上没有付得起的牌。") : (en ? "You already bought two cards this turn." : "本回合已经买满 2 张。");
        const targets = (turn.slots || []).filter((slot) => !slot.blocked).map((slot) => ({ slot, card: cardById(slot.card), worth: cardWorth(view, player, cardById(slot.card)) })).sort((a, b) => b.worth - a.worth);
        const target = targets[0];
        if (target && left > 0) {
          const short = missingSymbols(pool, target.slot.need);
          const playable = (turn.hand_info || []).filter((entry) => entry.playable).map((entry) => cardById(entry.card)).filter(Boolean);
          const helpful = playable.map((card) => {
            const event = card.event || {};
            let gain = 0;
            (event.tokens || []).forEach((symbol) => { if (short.some((text) => text.startsWith(SYMBOLS[symbol]))) gain += 1; });
            if (event.discount && (target.slot.need || {})[event.discount]) gain += 1;
            return { card, gain };
          }).filter((entry) => entry.gain > 0).sort((a, b) => b.gain - a.gain);
          if (helpful.length) {
            item("first", en ? `Play "${nameOf(helpful[0].card, "en")}"` : `打出「${nameOf(helpful[0].card, "zh")}」`,
              en ? `It supplies what "${nameOf(target.card, "en")}" is missing (${short.join(" ")}).` : `它正好补上「${nameOf(target.card, "zh")}」缺的 ${short.join(" ")}。`);
          }
          const ability = (turn.abilities || []).find((entry) => entry.kind === "convert" && !entry.used && entry.options.some((option) => short.some((text) => text.startsWith(SYMBOLS[option.to])) && (pool[option.from] || 0) > 0));
          if (ability) {
            const option = ability.options.find((candidate) => short.some((text) => text.startsWith(SYMBOLS[candidate.to])) && (pool[candidate.from] || 0) > 0);
            item("next", en ? `Use "${nameOf(cardById(ability.card), "en")}" to turn ${symLabel(option.from, "en")} into ${symLabel(option.to, "en")}` : `用「${nameOf(cardById(ability.card), "zh")}」把${symLabel(option.from, "zh")}换成${symLabel(option.to, "zh")}`,
              en ? `That makes "${nameOf(target.card, "en")}" affordable.` : `这样「${nameOf(target.card, "zh")}」就付得起了。`);
          }
          if (target.slot.luck) item("next", en ? `Use your three good luck symbols on "${nameOf(target.card, "en")}"` : `用 3 个好运免费拿「${nameOf(target.card, "zh")}」`, en ? "Three good luck symbols replace the whole symbol cost." : "3 个好运可以代替整行符号费用。");
        }
        item("option", en ? "Press End Turn." : "点 End Turn 结束回合。", en ? "Unused symbols do not carry over, and the track refills for the next player." : "没用掉的符号不会留到下回合，牌轨会补满给下一位。");
      }
      hint.notes.push(...upkeepNotes(view, player, turn, planned));
      if ((turn.bad_luck || 0) >= 3) {
        const insurance = (turn.hand_info || []).some((entry) => (cardById(entry.card)?.event || {}).insurance);
        hint.notes.push(en ? `You hold ${turn.bad_luck} bad luck symbols, so ending the turn costs you one active card${insurance ? " unless you play Life Insurance" : ""}.`
          : `你有 ${turn.bad_luck} 个厄运，结束回合要弃 1 张生效卡${insurance ? "（除非打出人寿保险）" : ""}。`);
      }
      return hint;
    }
    return hint;
  }

  let hintDialog = null;
  function renderHint() {
    if (!hintDialog || !view) return;
    const hint = buildHint(view);
    const en = lang() === "en";
    const rankLabel = { first: en ? "Do first" : "优先", next: en ? "Then" : "其次", option: en ? "Optional" : "可选" };
    hintDialog.querySelector(".cvl-hint-title").textContent = en ? "Hint" : "提示";
    hintDialog.querySelector(".cvl-hint-close").textContent = en ? "Close" : "关闭";
    hintDialog.querySelector(".cvl-hint-body").innerHTML = `<p class="cvl-hint-summary">${esc(hint.summary)}</p>`
      + (hint.items.length ? `<ol class="cvl-hint-list">${hint.items.map((entry) => `<li class="cvl-hint-item cvl-hint-${entry.rank}"><span class="cvl-hint-rank">${esc(rankLabel[entry.rank] || "")}</span><div><strong>${esc(entry.text)}</strong>${entry.why.map((line) => `<p>${esc(line)}</p>`).join("")}</div></li>`).join("")}</ol>` : "")
      + hint.notes.map((line) => `<p class="cvl-hint-note">${esc(line)}</p>`).join("");
  }

  function openHint() {
    if (!view) return;
    if (!hintDialog) {
      hintDialog = document.createElement("dialog");
      hintDialog.className = "cvl-hint-dialog";
      hintDialog.innerHTML = '<div class="cvl-hint-head"><strong class="cvl-hint-title"></strong><button type="button" class="cvl-hint-close"></button></div><div class="cvl-hint-body"></div>';
      document.body.append(hintDialog);
      hintDialog.querySelector(".cvl-hint-close").addEventListener("click", () => hintDialog.close());
      hintDialog.addEventListener("click", (event) => { if (event.target === hintDialog) hintDialog.close(); });
    }
    renderHint();
    if (!hintDialog.open) hintDialog.showModal();
  }

  function render() {
    if (!view) return;
    const en = lang() === "en";
    const logOpen = panel.querySelector(".cvl-log-box")?.open;
    const logScroll = panel.querySelector(".cvl-log")?.scrollTop || 0;
    const main = view.phase === "draft" ? renderDraft() : `${renderFinal()}${renderRoundEnd()}${renderTrack()}${renderDice()}${renderCv()}${renderHand()}`;
    panel.innerHTML = `<div class="cvl-surface">
      <div class="cvl-status" role="status" aria-live="polite" data-cvl-explain="status">
        <span class="cvl-round">${en ? `Round ${view.round}` : `第 ${view.round} 轮`}</span>
        <span class="cvl-phase">${esc(statusText())}</span>
      </div>
      <div class="cvl-layout"><main class="cvl-main">${main}</main><aside class="cvl-side">${renderPlayers()}${renderLog()}</aside></div>
      ${renderOverlay()}
    </div>`;
    const logBox = panel.querySelector(".cvl-log-box");
    if (logBox) logBox.open = Boolean(logOpen);
    if (hintDialog?.open) renderHint();
    const log = panel.querySelector(".cvl-log");
    if (log) log.scrollTop = logScroll;
  }

  function submit(action) {
    if (pending) return;
    pending = true;
    hideTip();
    render();
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => { pending = false; render(); }, 5000);
    if (typeof sendAction === "function") sendAction({ step: view.step, ...action });
  }

  const tipBox = document.createElement("div");
  tipBox.className = "cvl-tooltip";
  tipBox.setAttribute("role", "tooltip");
  tipBox.hidden = true;
  document.body.append(tipBox);

  function hideTip() {
    tipBox.hidden = true;
    clearTimeout(tipTimer);
  }

  function showTip(anchor, temporary = false) {
    if (!anchor?.dataset?.cvlTip || cvLifeExplainWidget?.isActive() || cvLifeHelpWidget?.isOpen()) return;
    hideTip();
    tipBox.textContent = anchor.dataset.cvlTip;
    tipBox.hidden = false;
    const box = anchor.getBoundingClientRect();
    const size = tipBox.getBoundingClientRect();
    tipBox.style.left = `${Math.max(8, Math.min(box.left, window.innerWidth - size.width - 8))}px`;
    const top = box.top - size.height - 8 > 8 ? box.top - size.height - 8 : box.bottom + 8;
    tipBox.style.top = `${Math.max(8, Math.min(top, window.innerHeight - size.height - 8))}px`;
    if (temporary) tipTimer = setTimeout(hideTip, 3000);
  }

  function openDiscard() {
    const player = me();
    const first = STACKS.find((stack) => player.stacks[stack].length) || null;
    openSelection({ sheet: "discard", stack: first });
  }

  function openSelection(next) {
    selected = next;
    hideTip();
    render();
    panel.querySelector(".cvl-sheet [data-cvl-act]:not([disabled])")?.focus();
  }

  panel.addEventListener("click", (event) => {
    if (!view) return;
    const target = event.target;
    if (target.matches?.("[data-cvl-overlay]")) { selected = null; render(); return; }
    const button = target.closest("button");
    if (button && !button.disabled) {
      const data = button.dataset;
      if (data.cvlAct === "cancel") { selected = null; render(); return; }
      if (data.cvlAct === "roll") { submit({ type: "roll" }); return; }
      if (data.cvlAct === "reroll") { submit({ type: "reroll", dice: [...diceSelection].sort((a, b) => a - b) }); return; }
      if (data.cvlAct === "end_roll") { submit({ type: "end_roll" }); return; }
      if (data.cvlAct === "end_buy") { submit({ type: "end_buy" }); return; }
      if (data.cvlAct === "social_skip") { submit({ type: "social_skip" }); return; }
      if (data.cvlAct === "next_round") { submit({ type: "next_round" }); return; }
      if (data.cvlAct === "confirm_end") { submit({ type: "confirm_end" }); return; }
      if (data.cvlAct === "open_discard") { openDiscard(); return; }
      if (data.cvlSlot !== undefined) {
        const card = cardById(view.track[Number(data.cvlSlot)]);
        const info = (view.turn?.slots?.length ? view.turn.slots : view.social_slots || []).find((slot) => slot.card === card.id);
        const kind = view.phase === "social" ? "take" : "buy";
        if (!info || info.blocked || (kind === "buy" && !info.affordable && !info.luck)) { openSelection({ sheet: "detail", card: card.id }); return; }
        openSelection({ sheet: kind, slot: Number(data.cvlSlot), type: info.kinds[0] || null, under: null, luck: false });
        return;
      }
      if (data.cvlHand !== undefined) { openSelection({ sheet: "play", card: Number(data.cvlHand) }); return; }
      if (data.cvlDraft !== undefined) { openSelection({ sheet: "draft", card: Number(data.cvlDraft) }); return; }
      if (data.cvlDie !== undefined) {
        if (button.getAttribute("aria-disabled") === "true") return;
        const index = Number(data.cvlDie);
        if (diceSelection.has(index)) diceSelection.delete(index); else diceSelection.add(index);
        render();
        return;
      }
      if (data.cvlStack !== undefined) {
        if (view.phase === "misfortune" && view.current_turn === view.you) { openDiscard(); return; }
        openSelection({ sheet: "stack", player: view.you, stack: data.cvlStack });
        return;
      }
      if (data.cvlPlayer !== undefined) { openSelection({ sheet: "stack", player: data.cvlPlayer }); return; }
      if (data.cvlGoal !== undefined) { openSelection({ sheet: "goal", goal: Number(data.cvlGoal) }); return; }
      if (data.cvlAbility !== undefined) {
        const ability = view.turn.abilities[Number(data.cvlAbility)];
        const first = ability.kind === "convert" ? ability.options[0] : null;
        openSelection({ sheet: "ability", index: Number(data.cvlAbility), from: first?.from || null, to: first?.to || null,
          neighbor: ability.neighbors?.[0]?.player_id || null, symbol: ability.neighbors?.[0]?.symbols?.[0] || null });
        return;
      }
      if (data.cvlPick !== undefined && selected) { selected.stack = data.cvlPick; render(); return; }
      if (data.cvlKind !== undefined && selected) { selected.type = data.cvlKind; selected.under = null; render(); return; }
      if (data.cvlUnder !== undefined && selected) { selected.under = data.cvlUnder === "" ? null : Number(data.cvlUnder); render(); return; }
      if (data.cvlFrom !== undefined && selected) { selected.from = data.cvlFrom; selected.to = null; render(); return; }
      if (data.cvlTo !== undefined && selected) { selected.to = data.cvlTo; render(); return; }
      if (data.cvlNeighbor !== undefined && selected) { selected.neighbor = data.cvlNeighbor; selected.symbol = null; render(); return; }
      if (data.cvlSymbol !== undefined && selected) { selected.symbol = data.cvlSymbol; render(); return; }
      if (data.cvlAct === "buy" && selected) {
        const action = { type: "buy", slot: selected.slot, luck: Boolean(selected.luck) };
        if (selected.type) action.kind = selected.type;
        if (selected.under != null) action.under = selected.under;
        selected = null;
        submit(action);
        return;
      }
      if (data.cvlAct === "take" && selected) {
        const action = { type: "social_take", slot: selected.slot };
        if (selected.type) action.kind = selected.type;
        if (selected.under != null) action.under = selected.under;
        selected = null;
        submit(action);
        return;
      }
      if (data.cvlAct === "play" && data.cvlCard !== undefined) { submit({ type: "play_hand", card: Number(data.cvlCard) }); return; }
      if (data.cvlAct === "play" && selected) {
        const action = { type: "play_hand", card: selected.card };
        selected = null;
        submit(action);
        return;
      }
      if (data.cvlAct === "draft" && selected) {
        const action = { type: "draft_pick", card: selected.card };
        selected = null;
        submit(action);
        return;
      }
      if (data.cvlAct === "discard" && selected) {
        const action = { type: "discard", kind: selected.stack };
        selected = null;
        submit(action);
        return;
      }
      if (data.cvlAct === "ability" && selected) {
        const ability = view.turn.abilities[selected.index];
        const action = ability.kind === "convert"
          ? { type: "convert", card: ability.card, from: selected.from, to: selected.to, count: 1 }
          : { type: "neighbor_symbol", neighbor: selected.neighbor, symbol: selected.symbol };
        selected = null;
        submit(action);
        return;
      }
      return;
    }
    const detail = target.closest("[data-cvl-detail]");
    if (detail) {
      if (view.phase === "misfortune" && view.current_turn === view.you && detail.closest(".cvl-cv-box")) { openDiscard(); return; }
      openSelection({ sheet: "detail", card: Number(detail.dataset.cvlDetail) });
      return;
    }
    const tipAnchor = target.closest("[data-cvl-tip]");
    if (tipAnchor) showTip(tipAnchor, true);
  });

  panel.addEventListener("change", (event) => {
    if (event.target.matches?.("[data-cvl-luck]") && selected) { selected.luck = event.target.checked; render(); }
  });
  panel.addEventListener("pointerover", (event) => { if (event.pointerType === "mouse") showTip(event.target.closest("[data-cvl-tip]")); });
  panel.addEventListener("pointerout", (event) => { if (event.pointerType === "mouse") hideTip(); });
  panel.addEventListener("focusin", (event) => showTip(event.target.closest("[data-cvl-tip]")));
  panel.addEventListener("focusout", hideTip);
  panel.addEventListener("keydown", (event) => {
    if ((event.key === "Enter" || event.key === " ") && event.target.matches("[data-cvl-detail]")) {
      event.preventDefault();
      openSelection({ sheet: "detail", card: Number(event.target.dataset.cvlDetail) });
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    cvLifeExplainWidget?.exit();
    hideTip();
    if (selected) { selected = null; render(); }
  });
  document.addEventListener("obg:help-lang", () => { if (view) render(); });
  window.addEventListener("resize", hideTip);
  window.addEventListener("blur", hideTip);
  document.addEventListener("scroll", hideTip, true);

  let cvLifeHelpWidget = null;
  let cvLifeExplainWidget = null;
  function initCvLifeHelpExplain() {
    if (cvLifeHelpWidget || typeof window.obgCreateHelp !== "function") return;
    cvLifeHelpWidget = window.obgCreateHelp(CVL_HELP_CONFIG);
    cvLifeExplainWidget = window.obgCreateExplain({
      gameId: "cv_life",
      attribute: "data-cvl-explain",
      explanations: explanations,
      button: explainButton,
      root: () => panel,
      bypass: ["#cvLifeHelpBtn", "#cvLifeExplainBtn", "#cvLifeHintBtn", ".cvl-tooltip"],
    });
    helpButton.addEventListener("click", () => { cvLifeExplainWidget?.exit(); cvLifeHelpWidget.open(); });
    explainButton.addEventListener("click", () => cvLifeExplainWidget?.toggle());
    hintButton?.addEventListener("click", () => { cvLifeExplainWidget?.exit(); hideTip(); openHint(); });
  }

  window.renderCvLifeGameState = (data) => {
    const next = data.view;
    if (!next || next.game_id !== "cv_life") return;
    const nextSignature = JSON.stringify([data.room_id, next.you, next.step, next.phase, next.current_turn]);
    if (signature !== nextSignature) { selected = null; diceSelection = new Set(); hideTip(); }
    signature = nextSignature;
    const before = view ? poolCounts(view) : null;
    view = next;
    const after = poolCounts(next);
    freshSymbols = new Set(before ? Object.keys(after).filter((symbol) => (after[symbol] || 0) > (before[symbol] || 0)) : []);
    clearTimeout(freshTimer);
    if (freshSymbols.size) freshTimer = setTimeout(() => { freshSymbols = new Set(); if (view) render(); }, 2200);
    pending = false;
    clearTimeout(pendingTimer);
    render();
  };
  window.showCvLifeHeaderActions = (visible) => {
    header.style.display = visible ? "flex" : "none";
    if (!visible) {
      view = null; signature = null; selected = null; diceSelection = new Set(); pending = false;
      clearTimeout(pendingTimer);
      cvLifeExplainWidget?.exit();
      hideTip();
      if (hintDialog?.open) hintDialog.close();
      panel.innerHTML = "";
    }
  };

  function connectEvents() {
    if (typeof socket !== "undefined") socket.on("system:error", () => {
      if (pending) { pending = false; clearTimeout(pendingTimer); render(); }
    });
  }
  registerStaticExplanations();
  initCvLifeHelpExplain();
  if (document.readyState === "loading" || typeof socket === "undefined") window.addEventListener("DOMContentLoaded", connectEvents, { once: true });
  else connectEvents();
})();

