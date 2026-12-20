(() => {
  "use strict";
  const GAME_ID = "codenames_duet";
  const SIDES = ["dawn", "dusk"];
  const element = suffix => document.getElementById(`codenamesDuet${suffix}`);
  const panel = element("Panel");
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"})[character]);
  const other = side => side === "dusk" ? "dawn" : "dusk";
  const sideName = side => side === "dawn" ? "🌅 Dawn" : side === "dusk" ? "🌙 Dusk" : "—";
  const sideMark = side => side === "dawn" ? "🌅" : side === "dusk" ? "🌙" : "·";
  const sideShort = side => side === "dawn" ? "Dawn" : side === "dusk" ? "Dusk" : "—";
  const identitySymbol = identity => ({agent: "◆", bystander: "○", assassin: "✕"})[identity] || "·";
  const identityName = identity => ({agent: "◆ Agent", bystander: "○ Bystander", assassin: "✕ Assassin"})[identity] || "Unidentified";
  const identityText = (identity, lang) => lang === "zh"
    ? ({agent: "特工(◆)", bystander: "旁观者(○)", assassin: "刺客(✕)"})[identity] || "未知"
    : ({agent: "Agent (◆)", bystander: "Bystander (○)", assassin: "Assassin (✕)"})[identity] || "Unknown";
  const live = build => ({get zh() { return build("zh"); }, get en() { return build("en"); }});
  const pictures = () => view?.edition === "pictures";
  const pictureUrl = card => `/static/codenames/pictures/${/^p\d{3}$/.test(card?.picture_id) ? card.picture_id : "p001"}.svg?v=2`;

  let view = null;
  let roomKey = null;
  let selected = null;
  let pending = false;
  let pendingTimer = null;
  let gesture = null;
  let suppressClick = false;
  let tipTimer = null;
  let composing = false;
  let explain = null;
  let hintWidget = null;
  let explainCardIndex = null;
  let inspected = null;

  const sock = () => (typeof socket !== "undefined" ? socket : null);
  const connected = () => Boolean(sock()?.connected && typeof roomSessionReady !== "undefined" && roomSessionReady);
  const can = kind => Boolean(view && view.legal_actions.includes(kind) && connected() && !pending);
  const me = () => view?.players.find(player => player.player_id === view.you) || null;
  const finishedPhase = () => ["result", "game_over"].includes(view?.phase);

  const helpConfig = {
    gameId: GAME_ID,
    title: {zh: "行动代号：二重奏 · Codenames: Duet", en: "Codenames: Duet"},
    basic: {
      win: {
        zh: "两人合作，在时间标记用完之前找出全部 15 名特工(🟢)，并且不能碰到任何刺客(✕)。",
        en: "Work together to contact all 15 agents (🟢) before the time tokens run out, without touching any assassin (✕)."
      },
      turn: {
        zh: "一方给出一个词和一个数字，另一方按线索逐张猜词或图片。猜中特工可以继续猜，猜到旁观者(○)本回合结束，然后双方交换角色。",
        en: "One side gives one word and a number, then the other side guesses cards one at a time. Agents let you keep guessing, a bystander (○) ends the turn, and then the sides swap roles."
      },
      key: {
        zh: "每人只看得到自己那半张身份板，猜词结果却按出线索一方的身份板判定，所以要用线索把同伴引离你看得见的刺客(✕)。",
        en: "Each side sees only its own half of the key card while guesses are judged by the clue-giver's half, so your job is to steer your partner away from the assassins (✕) you can see."
      }
    },
    sections: [
      {id: "keycard", label: {zh: "双面身份板", en: "The two-sided key"}, html: {
        zh: "<p>Start 后先进入独立设置页。两名玩家默认分在晨曦(🌅)和黄昏(🌙)两侧，每侧共享同一半身份板。三到四人时可以多人共用一侧。</p><p>你这一侧有 9 名特工(🟢)、3 名刺客(✕)和 13 名旁观者(○)。两半身份板并不相同，只有 3 张牌在两侧都是特工，所以两人合计只要找出 15 名特工。</p><p>每侧的 3 名刺客里，有一个在对面也是刺客，有一个在对面是特工，还有一个在对面是旁观者。也就是说，你迟早要去猜一张在自己身份板上看是刺客的牌。</p>",
        en: "<p>Start opens a separate setup screen. Two players default to the Dawn (🌅) and Dusk (🌙) sides, and each side shares one half of the key card. With three or four players, several people can share a side.</p><p>Your half shows 9 agents (🟢), 3 assassins (✕), and 13 bystanders (○). The two halves differ and only 3 cards are agents on both, so together you need to find 15 agents.</p><p>Of your 3 assassins, one is also an assassin on the other half, one is an agent there, and one is a bystander there. That means sooner or later you must guess a card that looks like an assassin on your own key.</p>"}},
      {id: "turns", label: {zh: "回合流程", en: "Turn flow"}, html: {
        zh: "<p>出线索的一方给出一个连续的词和一个数字。数字表示这个词与自己身份板上的几名特工有关。0 表示它不指向自己的任何特工，通常用来提醒同伴别碰某一类词。</p><p>猜词的一方至少要猜一次。猜中出线索一方的特工(🟢)就用绿色特工卡盖住，并且可以继续猜，没有次数上限。猜到出线索一方的旁观者(○)，在这张牌上放一枚时间标记(⏳)并结束回合。猜到出线索一方的刺客(✕)，任务立刻失败。</p><p>旁观者标记只属于一侧，这张牌不会被盖住，另一侧以后仍然可能需要猜它。两侧都放过标记的词不能再猜，已经盖住的特工卡也不能再猜。</p><p>猜词时自己的身份板不作数，结果只看得到同伴那一侧，所以在你看来是旁观者甚至刺客的牌，可能正是同伴要你找的特工。</p>",
        en: "<p>The clue-giving side gives one continuous word and a number. The number says how many of its own agents relate to the clue. A 0 means no agents of that side relate to it and usually warns the partner away from that topic.</p><p>The guessing side must guess at least once. An agent (🟢) on the clue-giver's key is covered with a green card and you may keep guessing with no limit. A bystander (○) on the clue-giver's key gets a time token (⏳) and ends the turn. An assassin (✕) on the clue-giver's key ends the mission immediately.</p><p>A bystander token belongs to one side only and does not cover the card, so the other side may still need it later. A word marked from both sides can no longer be guessed, and covered agents cannot be guessed again either.</p><p>When you guess, your own key does not matter and only your partner's half decides, so a card that looks like a bystander or even an assassin to you may be the agent they want.</p>"}},
      {id: "tokens", label: {zh: "时间标记与突然死亡", en: "Time tokens and sudden death"}, html: {
        zh: "<p>标准任务用 9 枚时间标记(⏳)，设置页可以放宽到 10 或 11 枚。每回合固定用掉 1 枚，要么放在猜错的旁观者上，要么由猜词一方主动结束回合时拿走。</p><p>时间标记用完时任务还没完成，就进入突然死亡。不再给线索，双方都可以根据之前的线索猜词，任何一次猜错都会失败，即使只是旁观者。</p><p>出线索的一方没有合适线索时可以 Pass。Pass 之后这一侧不再出线索，另一侧负责剩下的全部回合。如果两边都无法再出线索，也会直接进入突然死亡。</p>",
        en: "<p>A standard mission uses 9 time tokens (⏳), and the setup screen can relax that to 10 or 11. Every turn costs exactly 1 token, either placed on a wrong bystander or taken by the guessing side to end the turn.</p><p>If agents remain when the time tokens run out, the mission goes to sudden death. No more clues are given, both sides may guess from earlier clues, and any wrong guess loses, even a bystander.</p><p>A clue-giver with no good clue may Pass. After passing, that side gives no more clues and the other side takes every remaining turn. If neither side can give clues, the mission also goes straight to sudden death.</p>"}},
      {id: "clues", label: {zh: "合法线索", en: "Valid clues"}, html: {
        zh: "<p>线索必须是一个连续的词，只能包含文字，不能有空格、数字或标点。文字版的线索不能是桌面上仍可见的词，也不能包含这样的词或被它包含，已经盖住的特工词不再限制线索。图形版的卡面是图片，不做字面重合检查。</p><p>线索只能指向词义或图中物体，不能暗示位置、拼写、颜色或身份板的颜色。出完线索后不能再补充任何暗示。服务器只检查格式，词义和词形的争议由玩家商量决定。</p>",
        en: "<p>A clue is one continuous word made of letters only, with no spaces, numbers, or punctuation. In Words it cannot be a word still visible on the table, contain one, or be contained in one, and words already covered by an agent card no longer restrict clues. In Pictures the cards show drawings, so there is no literal overlap check.</p><p>Clues must point at meaning or depicted objects and may not hint at position, spelling, color, or key colors. The clue-giver stays silent afterwards. The server checks format only, and players settle disputes about meaning and word forms together.</p>"}},
      {id: "pictures", label: {zh: "图形版卡面", en: "Picture cards"}, html: {
        zh: "<p>图形版发出 25 张原创黑白组合图，身份板、时间和胜负规则与文字版完全相同。每张图由两个物体组合而成，线索可以描述其中一个物体，也可以描述两者之间的关系。</p><p>点击任何一张图片卡都会打开大图。Previous 和 Next 只在本地浏览，不会提交行动。Back to board 保留当前选择，Esc 或点遮罩会关闭大图并取消选择。</p><p>只有轮到猜词的一方才能点 Confirm guess。图片加载失败时可以点 Retry image。</p>",
        en: "<p>Pictures deals 25 original black-and-white composite drawings, with the same key, timing, and win rules as Words. Each drawing combines two objects, so a clue can name one object or the relationship between them.</p><p>Tap any picture card to enlarge it. Previous and Next only browse locally and send no action. Back to board keeps the current selection, while Esc or the backdrop closes the view and cancels the selection.</p><p>Only the guessing side can press Confirm guess. If an image fails to load, tap Retry image.</p>"}},
      {id: "ending", label: {zh: "结算与计分", en: "Ending and score"}, html: {
        zh: "<p>15 名特工全部找到即共同获胜。碰到刺客(✕)或突然死亡中猜错则共同失败。终局公开两半身份板和每位玩家的贡献，所有人点击 Confirm result 之后才能再来一局。</p><p>官方结算可以按时间标记计分。放在旁观者上的标记 0 分，主动结束回合拿走的标记每枚 1 分，没用掉的标记每枚 3 分，用到突然死亡减 1 分。5 分已经是很不错的成绩。</p><p>练习机器人只靠本地词库的语义标签出线索和猜词，读不到同伴那半张身份板，也不能理解任意真人线索。建议和真人一起玩。</p>",
        en: "<p>Contacting all 15 agents wins together. Contacting an assassin (✕) or guessing wrong in sudden death loses together. The debrief reveals both halves of the key and each player's contribution, and everyone must Confirm result before Play Again.</p><p>The official debrief can score your time tokens. Tokens placed on bystanders score 0, tokens taken to end a turn score 1 each, unused tokens score 3 each, and needing sudden death costs 1 point. A score of 5 is already very good.</p><p>Practice bots use semantic tags from the local word deck for clues and guesses. They cannot read the partner's half of the key or understand arbitrary human clues, so playing with a human is best.</p>"}}
    ]
  };

  function describeCard(index, lang) {
    const zh = lang === "zh";
    const card = index === null || index === undefined ? null : view?.board?.[index];
    if (!card) {
      const art = pictures() ? (zh ? "每张图片卡都是一幅原创黑白组合图，点击可以打开大图。" : "Each picture card is an original black-and-white composite drawing that opens a large view when tapped.") : "";
      const body = zh
        ? "卡面顶部的徽章来自你自己那一半身份板，分别是特工(◆)、旁观者(○)和刺客(✕)。底部的标记是公开信息，✓ 表示已被特工卡盖住，⏳ 表示某一侧在这里放过旁观者标记。"
        : "The badge on top of a card comes from your own half of the key and shows Agent (◆), Bystander (○), or Assassin (✕). Chips at the bottom are public: ✓ means an agent card already covers it, and ⏳ means that side placed a bystander token here.";
      return art ? `${art}${zh ? "" : " "}${body}` : body;
    }
    const parts = [];
    if (pictures()) {
      const number = String(index + 1).padStart(2, "0");
      parts.push(zh
        ? `第 ${number} 张图片卡是一幅原创黑白组合图，在你那一半身份板上是${card.key ? identityText(card.key, lang) : "隐藏的（旁观者看不到身份板)"}。`
        : `Picture card ${number} is an original black-and-white composite drawing and is ${card.key ? identityText(card.key, lang) : "hidden because spectators have no key"} on your half of the key.`);
    } else {
      parts.push(zh
        ? `「${card.word}」在你那一半身份板上是${card.key ? identityText(card.key, lang) : "隐藏的（旁观者看不到身份板)"}。`
        : `"${card.word}" is ${card.key ? identityText(card.key, lang) : "hidden because spectators have no key"} on your half of the key.`);
    }
    if (card.agent_found) {
      parts.push(zh ? "它已经被绿色特工卡盖住，不需要再猜。" : "It is already covered by a green agent card and needs no further guess.");
    } else if (card.bystander_marks.length) {
      const sides = card.bystander_marks.map(side => sideName(side)).join(zh ? "、" : " and ");
      parts.push(zh
        ? `${sides}一侧的身份板在这里是旁观者，并且已经被猜错过，所以轮到该侧出线索时不能再猜这张牌。`
        : `The ${sides} half shows a bystander here and it has already been guessed wrong, so it cannot be guessed while that side is giving clues.`);
    } else {
      parts.push(zh ? "它还没有被猜过。" : "It has not been guessed yet.");
    }
    if (card.keys) {
      parts.push(zh
        ? `终局公开的两半身份板：晨曦(🌅)为${identityText(card.keys.dawn, lang)}，黄昏(🌙)为${identityText(card.keys.dusk, lang)}。`
        : `Revealed key: Dawn (🌅) shows ${identityText(card.keys.dawn, lang)} and Dusk (🌙) shows ${identityText(card.keys.dusk, lang)}.`);
    }
    parts.push(zh
      ? "徽章的含义是特工(◆)、旁观者(○)和刺客(✕)。底部的 ✓ 表示已被特工卡盖住，⏳ 表示某一侧在这里放过旁观者标记。"
      : "Badges mean Agent (◆), Bystander (○), or Assassin (✕). A ✓ chip means an agent card already covers the word, and ⏳ means a side placed a bystander token here.");
    return parts.join(zh ? "" : " ");
  }

  const explanations = {
    sides: {
      zh: "选择晨曦(🌅)或黄昏(🌙)一侧。每侧共享同一半身份板，另一侧看不到它，所以两侧都必须至少有一名玩家。",
      en: "Pick the Dawn (🌅) or Dusk (🌙) side. Each side shares one half of the key card and cannot see the other half, so both sides need at least one player."
    },
    language: {
      zh: "文字版选择中文或英文词库，决定 25 张词卡的语言。图形版只决定练习机器人出线索的语言，卡面没有文字。只能由房主在任务开始前更改。",
      en: "Words selects the Chinese or English deck for the 25 cards. Pictures only selects the practice bots' clue language, and the artwork has no text. Only the host can change it before the mission begins."
    },
    edition: {
      zh: "选择文字版或图形版。文字版是 25 张词卡，图形版是 25 张原创黑白组合图，身份板规则相同。只能由房主在任务开始前选择。",
      en: "Choose Words or Pictures. Words deals 25 word cards and Pictures deals 25 original black-and-white composite drawings, with the same key rules. Only the host can choose before the mission begins."
    },
    tokens: {
      zh: "时间标记(⏳)的数量。标准是 9 枚，10 或 11 枚更宽松。每回合固定用掉 1 枚，用完后进入突然死亡。",
      en: "The number of time tokens (⏳). Standard is 9, and 10 or 11 makes the mission easier. Every turn costs 1 token, and running out leads to sudden death."
    },
    firstSide: {
      zh: "决定哪一侧先出线索。官方规则允许任意一方先开始，这里可以随机或指定一侧。",
      en: "Choose which side gives the first clue. The official rules let either side start, so you can pick a side or leave it random."
    },
    begin: {
      zh: "两侧都有人后，房主开始任务并发出 25 张词卡和双面身份板。开始后不能再换边或改设置。",
      en: "Once both sides have a player, the host deals 25 word cards and the two-sided key. Sides and setup lock when the mission begins."
    },
    bank: live(lang => {
      const left = view?.timer_tokens_left ?? 0;
      const total = view?.timer_tokens_total ?? 9;
      return lang === "zh"
        ? `时间标记(⏳)还剩 ${left} / ${total}。每回合固定用掉 1 枚，要么放在猜错的旁观者上，要么由猜词一方结束回合时拿走。圆点表示每枚标记的状态，标记用完后进入突然死亡。`
        : `Time tokens (⏳) left: ${left} / ${total}. Every turn costs exactly 1 token, placed on a wrong bystander or taken by the guessing side to end the turn. The dots mirror each token, and an empty bank triggers sudden death.`;
    }),
    agents: live(lang => {
      const found = view?.agents_found ?? 0;
      const total = view?.agents_total ?? 15;
      return lang === "zh"
        ? `已经被绿色特工卡盖住的特工数是 ${found} / ${total}。两半身份板合计 15 名特工，全部找到即共同获胜。`
        : `Agents already covered by a green card: ${found} / ${total}. The two halves of the key hold 15 agents in all, and finding every one wins together.`;
    }),
    sideStatus: live(lang => {
      const sides = SIDES.map(side => `${sideName(side)}: ${view?.players.filter(player => player.side === side).map(player => player.name).join(", ") || "-"}`).join(" · ");
      return lang === "zh"
        ? `两侧当前的状态。${sides}。高亮的一侧正在出线索或猜词。某一侧显示没有词可出时，另一侧会负责剩下的全部回合。`
        : `Current state of both sides. ${sides}. The highlighted side is giving the clue or guessing. When one side has no words left to clue, the other side takes every remaining turn.`;
    }),
    clue: {
      zh: "线索是一个连续的词加一个数字。数字表示它与出线索一方身份板上的几名特工有关。文字版的线索不能与桌面上仍可见的词重合，图形版可以描述图中的物体。出完后保持沉默。",
      en: "A clue is one continuous word plus a number telling how many agents on the clue-giver's key relate to it. In Words it cannot overlap a word still visible on the table, and Pictures lets you describe depicted objects. The clue-giver stays silent afterwards."
    },
    number: {
      zh: "线索数字只提供信息。二重奏没有猜词次数上限，猜中就能继续猜。0 表示这个词不指向自己的任何特工，通常用来提醒同伴避开。",
      en: "The number is information only. Duet has no guess limit and a correct guess lets you continue. A 0 means no agent of the clue-giver relates to the word and usually warns the partner away."
    },
    pass: {
      zh: "没有合适线索时可以 Pass。Pass 之后这一侧不再出线索，另一侧负责剩下的全部回合，猜词照常进行。",
      en: "Pass when you have no good clue. After passing, your side gives no more clues and the other side takes every remaining turn, while guessing continues as normal."
    },
    key: {
      zh: "词卡顶部的徽章来自你自己那一半身份板：特工(◆)、旁观者(○)和刺客(✕)。底部的标记是公开信息，✓ 表示已被特工卡盖住，⏳ 表示某一侧在这里放过旁观者标记。",
      en: "Badges on top of a card come from your own half of the key: Agent (◆), Bystander (○), or Assassin (✕). Chips at the bottom are public: ✓ means an agent card already covers the word, and ⏳ means a side placed a bystander token here."
    },
    card: live(lang => describeCard(explainCardIndex, lang)),
    guess: {
      zh: "确认选中的词，代表你这一侧正式接触它。结果由出线索一方的身份板决定：特工(◆)可以继续猜，旁观者(○)结束回合并用掉 1 枚时间标记，刺客(✕)直接失败。",
      en: "Commit the selected word for your side. The clue-giver's key decides: an Agent (◆) lets you keep guessing, a Bystander (○) ends the turn and costs 1 time token, and an Assassin (✕) loses the mission."
    },
    end: {
      zh: "至少猜过一次后可以主动结束回合并拿走 1 枚时间标记(⏳)。继续猜不额外花标记，但猜到刺客会直接失败。",
      en: "After at least one guess you may end the turn and take 1 time token (⏳). Extra guesses cost no token, but touching an assassin loses the mission."
    },
    next: {
      zh: "Next Round 表示看过本回合结果，所有人确认后才换边出线索。Confirm result 表示确认终局结算，全部确认后才能 Play Again，不会再弹确认框。",
      en: "Next Round acknowledges this turn's reveals and the sides swap only after everyone confirms. Confirm result acknowledges the debrief, and Play Again unlocks after everyone confirms without another dialog."
    },
    sudden: {
      zh: "突然死亡：时间标记用完或双方都无法出线索时进入。不再给线索，双方都可以根据之前的线索猜词，任何一次猜错都会失败。",
      en: "Sudden death: entered when the time tokens run out or neither side can give clues. No more clues are given, both sides may guess from earlier clues, and any wrong guess loses."
    },
    result: live(lang => {
      const win = view?.outcome === "win";
      const score = view?.score ?? 0;
      return lang === "zh"
        ? `终局结算。${win ? "任务成功" : "任务失败"}，共找到 ${view?.agents_found ?? 0} / ${view?.agents_total ?? 15} 名特工，用了 ${view?.turn ?? 0} 个回合，时间标记得分 ${score} 分。下表列出每枚时间标记的计分和每位玩家找到的特工、撞到的旁观者与刺客。`
        : `Final debrief. ${win ? "Mission complete" : "Mission failed"} with ${view?.agents_found ?? 0} / ${view?.agents_total ?? 15} agents in ${view?.turn ?? 0} turns and a time-token score of ${score}. The tables list how each token scored and how many agents, bystanders, and assassins each player hit.`;
    }),
    picture: {
      zh: "大图预览。任何人都可以打开，Previous 和 Next 只在本地浏览，不会提交行动。Back to board 保留当前选择，Esc 或点遮罩会关闭并取消选择。只有猜词一方的 Confirm guess 才会揭晓这张图。图片加载失败时可以点 Retry image。",
      en: "Large picture view. Anyone can open it, and Previous and Next only browse locally without sending an action. Back to board keeps the current selection, while Esc or the backdrop closes it and cancels the selection. Only the guessing side's Confirm guess reveals the picture. If an image fails to load, tap Retry image."
    },
    history: {
      zh: "可折叠并滚动的公开记录，只包含已公布的线索、已揭晓的词和标记，不包含对方那一半身份板。",
      en: "A collapsible, scrollable public log of announced clues, revealed words, and tokens. It never includes the other side's half of the key."
    }
  };

  function hintAdvice(lang) {
    const zh = lang === "zh";
    const own = me();
    const items = [];
    let summary = "";
    const caveat = zh ? "提示只使用你自己的视角和公开信息。" : "Advice uses only your own view and public information.";
    if (!view || view.phase === "setup") {
      summary = zh ? "任务还没开始，先把两侧和设置定下来。" : "The mission has not started yet. Finish the sides and the setup.";
      if (view && !view.sides_valid) {
        items.push({title: zh ? "让两侧都有玩家" : "Staff both sides",
          reason: zh ? "每侧至少要有一名玩家，因为两侧看到的身份板不一样。" : "Each side needs at least one player because the two sides see different keys."});
      }
      if (own?.player_id === view?.host) {
        items.push({title: zh ? "选好词库和时间标记后开始" : "Choose the deck and time bank, then begin",
          reason: zh ? "标准是 9 枚时间标记，想轻松一点可以选 10 或 11 枚。开始后设置不能再改。" : "Standard is 9 time tokens, and 10 or 11 makes the mission easier. Setup locks once you begin."});
      } else {
        items.push({title: zh ? "确认自己所在的一侧" : "Confirm your side",
          reason: zh ? "你和同侧队友共享半张身份板，另一侧看不到它。" : "You share one half of the key with your side, and the other side cannot see it."});
      }
      items.push({title: zh ? "等房主点击 Begin mission" : "Wait for the host to press Begin mission",
        reason: zh ? "等待时可以先看 Help 熟悉流程。" : "Use the wait to read Help if the rules are new to you."});
    } else if (view.phase === "clue") {
      const agents = own ? view.board.filter(card => !card.agent_found && card.key === "agent").map(card => card.word) : [];
      const danger = own ? view.board.filter(card => !card.agent_found && card.key === "assassin").map(card => card.word) : [];
      if (can("clue")) {
        summary = zh ? `轮到你方出线索，还剩 ${view.timer_tokens_left} 枚时间标记。` : `Your side gives the clue. ${view.timer_tokens_left} time token${view.timer_tokens_left === 1 ? "" : "s"} left.`;
        items.push({title: zh ? "用一个词串起两名或更多特工" : "Link two or more of your agents with one word",
          reason: zh ? `15 名特工要靠 ${view.timer_tokens_total} 个回合找完，平均每回合接近两个。你还没找到的特工是：${agents.join("、") || "无"}。` : `Fifteen agents in ${view.timer_tokens_total} turns averages almost two per turn. Your open agents: ${agents.join(", ") || "none"}.`});
        items.push({title: zh ? "把同伴引离你的刺客" : "Steer your partner away from your assassins",
          reason: zh ? `猜到刺客任务立刻失败。你身份板上的刺客是：${danger.join("、") || "无"}。` : `One touch ends the mission. Your assassins: ${danger.join(", ") || "none"}.`});
        if (view.timer_tokens_left <= 3) {
          items.push({title: zh ? "时间标记不多了，宁可少猜也别冒险" : "The time bank is low, so favour a safe clue",
            reason: zh ? "标记用完会进入突然死亡，那时任何一次猜错都会失败。" : "Running out of tokens triggers sudden death, where any wrong guess loses."});
        }
        items.push({title: zh ? "实在没有好线索就 Pass" : "Pass if nothing connects",
          reason: zh ? "Pass 之后你方不再出线索，另一侧负责剩下的全部回合。" : "Passing means your side gives no more clues and the other side takes every remaining turn."});
      } else {
        summary = zh ? "等待对方出线索，同时准备你下一条线索。" : "Wait for the other side's clue and prepare your next one.";
        items.push({title: zh ? "先想好你下一回合的线索" : "Draft your next clue now",
          reason: zh ? `你还没找到的特工是：${agents.join("、") || "无"}。` : `Your open agents: ${agents.join(", ") || "none"}.`});
        items.push({title: zh ? "记住你的刺客位置" : "Keep your assassins in mind",
          reason: zh ? `你身份板上的刺客是：${danger.join("、") || "无"}。` : `Your assassins: ${danger.join(", ") || "none"}.`});
      }
    } else if (view.phase === "guess") {
      const clue = view.clue || {word: "", number: 0};
      if (can("guess")) {
        summary = zh ? `线索是「${clue.word}」${clue.number}，你方至少要猜一次。` : `The clue is "${clue.word}" ${clue.number}. Your side must guess at least once.`;
        if (selected !== null && view.board[selected]) {
          items.push({title: zh ? `确认或取消选中的「${view.board[selected].word}」` : `Confirm or cancel "${view.board[selected].word}"`,
            reason: zh ? "只有 Confirm guess 才会真正揭晓这张牌。" : "Only Confirm guess reveals the card."});
        }
        items.push({title: zh ? "先猜和线索关系最明显的词" : "Start with the word most clearly tied to the clue",
          reason: zh ? "猜中特工可以继续猜，没有次数上限，也不额外消耗时间标记。" : "Each agent you contact lets you guess again with no limit and no extra token cost."});
        items.push({title: zh ? "别被自己的身份板限制" : "Do not rule words out from your own key",
          reason: zh ? "结果只看得到同伴那一侧。你身份板上是旁观者甚至刺客的词，可能正是同伴的特工。" : "Results come from your partner's key. A word that looks like a bystander or an assassin on your key may be their agent."});
        items.push({title: zh ? "拿不准时就停" : "Stop when you are unsure",
          reason: zh ? "每回合固定用掉 1 枚时间标记。猜到旁观者会结束回合，猜到刺客则直接失败。" : "Every turn costs exactly one token either way. A bystander ends the turn, and an assassin ends the mission."});
      } else {
        summary = zh ? "对方正在猜词，保持沉默。" : "The other side is guessing. Stay silent.";
        items.push({title: zh ? "记下哪些词可能对应之前的线索" : "Note which words fit earlier clues",
          reason: zh ? "以后轮到你猜时可以补猜之前没找到的词。" : "On your own guessing turns you may still guess words from earlier clues."});
      }
    } else if (view.phase === "turn_end") {
      summary = zh ? "本回合结束，所有人确认后进入下一回合。" : "The turn is over. Everyone confirms before the next turn.";
      items.push({title: zh ? "看清刚才揭晓了什么" : "Review what was revealed",
        reason: zh ? "盖住的特工卡和旁观者标记都是公开信息，下一回合会用上。" : "Agent cards and bystander tokens are public and matter for the next turn."});
      items.push({title: zh ? "点击 Next Round" : "Press Next Round",
        reason: zh ? "所有人确认后才会换边出线索。" : "The clue-giver switches only after every player confirms."});
    } else if (view.phase === "sudden_death") {
      if (can("guess")) {
        summary = zh ? "突然死亡：没有新线索，任何一次猜错都会失败。" : "Sudden death: no new clues, and any wrong guess loses.";
        items.push({title: zh ? "只猜你最有把握的词" : "Guess only the words you are sure about",
          reason: zh ? "回顾之前的线索，挑出关联最清楚的那几张。" : "Review earlier clues and pick the words they point to most clearly."});
        items.push({title: zh ? "跳过已经放过旁观者标记的词" : "Skip words already marked with a bystander token for the key you are guessing against",
          reason: zh ? "那些词在对应身份板上是旁观者，猜了会直接失败。" : "Those are bystanders on the relevant key, so guessing them loses immediately."});
      } else {
        summary = zh ? "突然死亡：现在由另一侧来猜。" : "Sudden death: the other side makes the guesses.";
        items.push({title: zh ? "等待对方行动" : "Wait for your partner",
          reason: zh ? "只有对应身份板上还有未找到特工的一侧才能猜。" : "Only a side whose partner still has open agents may guess."});
      }
    } else {
      summary = zh ? "任务结束，请查看结算并确认。" : "The mission is over. Review the debrief and confirm.";
      items.push({title: zh ? "查看得分明细" : "Read the score breakdown",
        reason: zh ? "结算表列出时间标记的用法和每位玩家的贡献。" : "The debrief lists how the time tokens were used and what each player contributed."});
      items.push({title: zh ? "点击 Confirm result" : "Press Confirm result",
        reason: zh ? "所有人确认后才能再来一局。" : "Play Again unlocks after every player confirms."});
    }
    return {summary, items, caveat};
  }
  window.codenamesDuetHintAdvice = lang => hintAdvice(lang);

  function renderHint(lang) {
    const advice = hintAdvice(lang);
    return `<p class="cnd-hint-summary">${escapeHtml(advice.summary)}</p>`
      + `<ol class="cnd-hint-list">${advice.items.map((item, index) => `<li><h4>${index + 1}. ${escapeHtml(item.title)}</h4><p>${escapeHtml(item.reason)}</p></li>`).join("")}</ol>`
      + `<p class="cnd-hint-caveat">${escapeHtml(advice.caveat)}</p>`;
  }

  function setError(message = "") {
    element("Error").textContent = message;
    element("Error").hidden = !message;
  }
  function clearPending() {
    pending = false;
    clearTimeout(pendingTimer);
  }
  function hideTip() {
    clearTimeout(tipTimer);
    element("Tooltip").hidden = true;
  }
  function showTip(target) {
    if (!target?.dataset.cndTip) return;
    const tooltip = element("Tooltip");
    tooltip.textContent = target.dataset.cndTip;
    tooltip.hidden = false;
    const bounds = target.getBoundingClientRect();
    tooltip.style.left = `${Math.max(12, Math.min(bounds.left, innerWidth - tooltip.offsetWidth - 12))}px`;
    tooltip.style.top = `${Math.max(12, Math.min(bounds.bottom + 6, innerHeight - tooltip.offsetHeight - 12))}px`;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(hideTip, 3000);
  }
  function submit(type, fields = {}) {
    if (!can(type)) return;
    pending = true;
    setError();
    sock().emit("game:action", {action: {type, game_token: view.game_token, revision: view.revision, ...fields}});
    renderControls();
    pendingTimer = setTimeout(() => {
      clearPending();
      setError("No response yet. Reconnect before retrying if the connection was lost.");
      renderControls();
    }, 8000);
  }
  function isGuessable(index) {
    const card = view?.board?.[index];
    if (!card || card.agent_found) return false;
    const key = view.checked_key_side;
    return !key || !card.bystander_marks.includes(key);
  }
  function canGuessCard(index) {
    return can("guess") && isGuessable(index);
  }
  function fateIndex() {
    if (!finishedPhase()) return null;
    const hit = [...view.history].reverse().find(entry => entry.type === "guess" && entry.result === "assassin");
    if (!hit) return null;
    return view.board.findIndex(card => pictures() ? card.picture_id === hit.picture_id : card.word === hit.word);
  }
  function renderSelection() {
    if (selected !== null && !view?.board?.[selected]) selected = null;
    element("Selection").hidden = selected === null || !can("guess");
    element("SelectedWord").textContent = selected === null ? "" : view.board[selected].word;
    panel.querySelectorAll("[data-cnd-index]").forEach(card => {
      const active = Number(card.dataset.cndIndex) === selected;
      card.classList.toggle("cnd-selected", active);
      card.setAttribute("aria-pressed", String(active));
    });
  }
  function renderControls() {
    if (!view) return;
    element("Edition").disabled = !can("edition");
    element("Language").disabled = !can("language");
    element("Tokens").disabled = !can("timer_tokens");
    element("FirstSide").disabled = !can("first_side");
    element("Begin").disabled = !can("begin") || !view.sides_valid;
    element("ClueWord").disabled = !can("clue");
    element("ClueNumber").disabled = !can("clue");
    element("SendClue").disabled = !can("clue");
    element("Pass").disabled = !can("pass");
    const own = me();
    element("EndTurn").hidden = !(view.phase === "guess" && own && own.side !== view.active_side);
    element("EndTurn").disabled = !can("end_turn");
    const reviewing = ["turn_end", "result", "game_over"].includes(view.phase);
    element("Next").hidden = !reviewing;
    const confirmed = view.confirmations.includes(view.you);
    element("Next").textContent = confirmed ? "Confirmed ✓" : view.phase === "turn_end" ? "Next Round" : "Confirm result";
    element("Next").disabled = !(can("next_round") || can("confirm_result"));
    panel.querySelectorAll("[data-cnd-side]").forEach(button => { button.disabled = !can("choose_side"); });
    panel.querySelectorAll("[data-cnd-index]").forEach(button => {
      if (pictures()) button.removeAttribute("aria-disabled");
      else button.setAttribute("aria-disabled", String(!canGuessCard(Number(button.dataset.cndIndex))));
    });
    document.body.classList.toggle("cnd-needs-action", connected() && view.phase !== "setup" && view.legal_actions.length > 0);
    renderSelection();
    renderPictureDialog();
    hintWidget?.refresh();
  }
  function renderPictureDialog() {
    if (inspected === null || !view || !pictures() || !element("PictureDialog")) return;
    const card = view.board[inspected];
    if (!card) return;
    element("PictureTitle").textContent = card.word;
    const image = element("PictureLarge");
    if (image.dataset.pictureId !== card.picture_id) {
      image.dataset.pictureId = card.picture_id;
      image.hidden = false;
      element("PictureFailure").hidden = true;
      image.src = pictureUrl(card);
    }
    image.alt = `Original black-and-white drawing, ${card.word}`;
    element("PictureIdentity").textContent = card.keys
      ? `Revealed key: Dawn ${identityName(card.keys.dawn)} · Dusk ${identityName(card.keys.dusk)}`
      : card.key ? `Your key: ${identityName(card.key)}` : "Keys hidden";
    element("PictureGuess").hidden = !canGuessCard(inspected);
  }
  function closePicture(cancel = false) {
    inspected = null;
    const dialog = element("PictureDialog");
    if (dialog?.open) dialog.close();
    const image = element("PictureLarge");
    if (image) {
      image.removeAttribute("src");
      image.alt = "";
      image.hidden = false;
      delete image.dataset.pictureId;
    }
    if (element("PictureFailure")) element("PictureFailure").hidden = true;
    if (element("PictureIdentity")) element("PictureIdentity").textContent = "";
    if (element("PictureTitle")) element("PictureTitle").textContent = "Image";
    if (cancel) selected = null;
    if (view) renderSelection();
  }
  function inspectPicture(index) {
    if (!view?.board?.length || !element("PictureDialog")) return;
    inspected = (index + view.board.length) % view.board.length;
    selected = canGuessCard(inspected) ? inspected : null;
    hideTip();
    renderSelection();
    renderPictureDialog();
    if (!element("PictureDialog").open) element("PictureDialog").showModal();
  }
  function cardMarkup(card, index) {
    const marks = card.bystander_marks || [];
    const badges = card.keys
      ? SIDES.map(side => `<span class="cnd-key cnd-key-${card.keys[side]}" title="${sideName(side)}: ${identityName(card.keys[side])}">${sideMark(side)}${identitySymbol(card.keys[side])}</span>`).join("")
      : card.key ? `<span class="cnd-key cnd-key-${card.key}" title="Your key: ${identityName(card.key)}">${identitySymbol(card.key)}</span>` : "";
    const chips = [];
    if (card.agent_found) chips.push('<span class="cnd-chip cnd-chip-agent">✓<span class="cnd-chip-text"> Agent</span></span>');
    marks.forEach(side => chips.push(`<span class="cnd-chip" title="Bystander on ${sideName(side)}'s key">⏳${sideMark(side)}<span class="cnd-chip-text"> ${sideShort(side)}</span></span>`));
    const foot = chips.length ? chips.join("") : `<span>${String(index + 1).padStart(2, "0")}</span>`;
    const state = card.agent_found ? "agent" : marks.length ? "marked" : "open";
    const fate = fateIndex() === index ? "assassin" : "";
    const label = `${card.word} · ${card.key ? identityName(card.key) : "Key hidden"}${card.agent_found ? " · Contacted" : marks.length ? " · Bystander token" : ""}`;
    if (pictures()) {
      const number = String(index + 1).padStart(2, "0");
      const pictureLabel = `Picture card ${number} · ${card.key ? `Your key: ${identityName(card.key)}` : "Key hidden"}${card.agent_found ? " · Contacted" : marks.length ? " · Bystander token" : ""} · Enlarge image`;
      return `<button type="button" class="cnd-card cnd-picture-card" data-cnd-index="${index}" data-cnd-explain="card" data-state="${state}"${fate ? ` data-fate="${fate}"` : ""} aria-pressed="false" aria-label="${escapeHtml(pictureLabel)}"><span class="cnd-card-keys">${badges}</span><img class="cnd-card-picture" src="${pictureUrl(card)}" alt="Original black-and-white drawing, picture card ${number}" draggable="false" /><span class="cnd-image-error" hidden>Retry image</span><span class="cnd-card-foot">${foot}</span></button>`;
    }
    return `<button type="button" class="cnd-card" data-cnd-index="${index}" data-cnd-explain="card" data-state="${state}"${fate ? ` data-fate="${fate}"` : ""} aria-pressed="false" aria-label="${escapeHtml(label)}"><span class="cnd-card-keys">${badges}</span><span class="cnd-card-word">${escapeHtml(card.word)}</span><span class="cnd-card-foot">${foot}</span></button>`;
  }
  function renderRoster() {
    element("Sides").innerHTML = SIDES.map(side => {
      const members = view.players.filter(player => player.side === side);
      const clues = view.history.filter(entry => entry.type === "clue" && entry.side === side).length;
      const notes = [view.passed.includes(side) ? "Passed" : "", view.side_done[side] ? "No words left" : ""].filter(Boolean).join(" · ");
      return `<section class="cnd-side cnd-${side}"><h4>${sideName(side)}</h4>${members.map(member => `<p title="${escapeHtml(member.name)}">${escapeHtml(member.name)}${member.player_id === view.you ? " · You" : ""}<br><small>${member.is_bot ? "Bot" : "Operative"}${notes ? ` · ${notes}` : ""}</small></p>`).join("")}<p><small>${clues} clue${clues === 1 ? "" : "s"} given</small></p></section>`;
    }).join("");
  }
  function renderSetup() {
    const own = me();
    element("Board").replaceChildren();
    element("Result").hidden = true;
    element("SideChoices").innerHTML = SIDES.map(side => {
      const members = view.players.filter(player => player.side === side);
      const mine = own?.side === side;
      return `<div class="cnd-side-choice cnd-${side}"><button type="button" data-cnd-side="${side}" aria-pressed="${mine}">${sideName(side)}${mine ? " · You" : ""}</button><span class="cnd-side-members">${members.map(member => escapeHtml(member.name)).join(", ") || "No one on this side yet"}</span></div>`;
    }).join("");
    element("Edition").value = view.edition || "words";
    element("Language").value = view.language;
    element("LanguageLabel").textContent = pictures() ? "Bot clue language" : "Word deck";
    element("Tokens").value = String(view.timer_tokens_total);
    element("FirstSide").value = view.first_side;
    const host = view.players.find(player => player.player_id === view.host);
    element("SetupStatus").textContent = view.sides_valid
      ? `Both sides staffed. ${host.name} can begin the mission.`
      : "Each side of the key card needs at least one player.";
  }
  function sideStateText(side, sudden) {
    if (view.side_done[side]) return "No words left to clue";
    if (view.passed.includes(side)) return "Passed · no more clues";
    if (sudden) return view.eligible_guess_sides.includes(side) ? "May guess" : "Waiting";
    if (view.phase === "clue") return view.active_side === side ? "Giving the clue" : "Waiting to guess";
    if (view.phase === "guess") return view.active_side === side ? "Clue given · stay silent" : "Making guesses";
    return "Stand by";
  }
  function renderMission() {
    const own = me();
    const finished = finishedPhase();
    const sudden = view.phase === "sudden_death";
    const dots = Array.from({length: view.timer_tokens_total}, (_, index) => `<span class="cnd-token${index < view.timer_tokens_left ? "" : " cnd-token-spent"}"></span>`).join("");
    const chips = SIDES.map(side => {
      const members = view.players.filter(player => player.side === side).map(player => escapeHtml(player.name)).join(", ");
      const active = !sudden && ((view.phase === "clue" && view.active_side === side) || (view.phase === "guess" && view.active_side !== side));
      return `<div class="cnd-side-chip cnd-${side}${active ? " cnd-active" : ""}"><span>${sideMark(side)} ${sideShort(side)}</span><span class="cnd-side-members">${members}</span><span class="cnd-side-state">${sideStateText(side, sudden)}</span></div>`;
    }).join("");
    element("Status").innerHTML = `<div class="cnd-metric" data-cnd-explain="bank" data-cnd-tip="Time bank. Every turn costs exactly one token, and unused tokens score 3 points each at debrief." tabindex="0"><span class="cnd-metric-label">⏳ Time bank</span><strong>${view.timer_tokens_left} / ${view.timer_tokens_total}</strong><span class="cnd-tokens" aria-hidden="true">${dots}</span></div>`
      + `<div class="cnd-metric" data-cnd-explain="agents" data-cnd-tip="Agents contacted by either side. Contact all 15 to win together." tabindex="0"><span class="cnd-metric-label">◆ Agents</span><strong>${view.agents_found} / ${view.agents_total}</strong></div>`
      + `<div class="cnd-side-status" data-cnd-explain="sideStatus">${chips}</div>`;
    element("Role").textContent = !own ? "Spectator"
      : sudden ? `${sideName(own.side)} · Sudden death`
      : view.phase === "clue" ? `${sideName(own.side)} · ${own.side === view.active_side ? "Giving the clue" : "Waiting for the clue"}`
      : view.phase === "guess" ? `${sideName(own.side)} · ${own.side === view.active_side ? "Clue given" : "Making guesses"}`
      : sideName(own.side);
    element("Phase").textContent = ({clue: "Awaiting clue", guess: "Making contact", turn_end: "Turn complete", sudden_death: "Sudden death", result: "Confirm debrief", game_over: "Mission closed"})[view.phase] || "";
    element("ClueForm").hidden = !view.legal_actions.includes("clue");
    element("ClueDisplay").hidden = sudden || (view.phase === "clue" && own && own.side === view.active_side);
    element("ClueDisplay").innerHTML = sudden ? "No more clues." : view.clue ? `${escapeHtml(view.clue.word)} <b>${view.clue.number}</b>` : "Waiting for the next lead…";
    element("Sudden").hidden = !sudden;
    element("KeyLabel").textContent = finished ? "Both keys revealed" : own ? "Your private key" : "Keys hidden";
    element("KeyLabel").dataset.cndTip = finished ? "Both halves of the key card are now public."
      : own ? "The badge on each card shows what your half of the key sees. Your partner's half stays hidden."
      : "Spectators cannot see either key until the mission ends.";
    element("Legend").textContent = finished ? "Two badges per card show both halves of the key."
      : own ? `Your key badge: ◆ agent · ○ bystander · ✕ assassin. ✓ means an agent card covers the ${pictures() ? "card" : "word"}. ⏳ marks a bystander for that side.${pictures() ? " Tap a picture to enlarge it." : ""}`
      : `Spectator view: both keys stay hidden until the debrief.${pictures() ? " Tap a picture to enlarge it." : ""}`;
    element("Legend").dataset.cndTip = "Badges come from your own half of the key. Chips at the bottom of a card are public information.";
    element("BoardTitle").textContent = pictures() ? "Picture grid" : "Word grid";
    element("Board").setAttribute("aria-label", pictures() ? "Codenames Duet picture grid" : "Codenames Duet word grid");
    element("Board").innerHTML = view.board.map(cardMarkup).join("");
    element("StatusLine").textContent = !connected() ? "Disconnected. Use Reconnect."
      : ["turn_end", "result", "game_over"].includes(view.phase) ? `${view.confirmations.length} / ${view.players.length} confirmed`
      : sudden ? (view.legal_actions.includes("guess") ? "Your side may guess. Any wrong guess loses." : "Waiting for the other side to guess.")
      : view.phase === "guess" ? `${view.guesses} correct guess${view.guesses === 1 ? "" : "es"} this turn`
      : view.phase === "clue" ? (view.legal_actions.includes("clue") ? "Give one word and how many of your agents it links." : "The other side is preparing a clue.")
      : "";
    element("Result").hidden = !finished;
    if (finished) renderResult();
  }
  function renderResult() {
    const win = view.outcome === "win";
    const reason = ({all_agents: "All 15 agents were contacted.", assassin: "An assassin was contacted.", sudden_death: "A wrong guess in sudden death ended the mission."})[view.end_reason] || "";
    element("ResultTitle").textContent = win ? "Mission complete" : "Mission failed";
    const detail = `${view.agents_found} / ${view.agents_total} agents contacted in ${view.turn} turn${view.turn === 1 ? "" : "s"}.`;
    element("ResultReason").textContent = view.end_reason === "all_agents" ? detail : `${reason} ${detail}`;
    const left = view.timer_tokens_left;
    const ended = view.tokens_end_turn;
    const bystanders = view.tokens_bystander;
    element("ResultStats").innerHTML = `<div class="cnd-table-scroll"><table class="cnd-table"><thead><tr><th>Debrief score</th><th>Tokens</th><th>Each</th><th>Points</th></tr></thead><tbody>`
      + `<tr><td>Unused in the time bank</td><td>${left}</td><td>× 3</td><td>${left * 3}</td></tr>`
      + `<tr><td>Taken to end a turn</td><td>${ended}</td><td>× 1</td><td>${ended}</td></tr>`
      + `<tr><td>Placed on bystanders</td><td>${bystanders}</td><td>× 0</td><td>0</td></tr>`
      + `<tr><td>Sudden death needed</td><td>${view.sudden_death_used ? "Yes" : "No"}</td><td>${view.sudden_death_used ? "− 1" : "0"}</td><td>${view.sudden_death_used ? -1 : 0}</td></tr>`
      + `<tr class="cnd-total"><th>Total</th><th></th><th></th><th>${view.score}</th></tr></tbody></table></div>`;
    element("ResultPlayers").innerHTML = `<div class="cnd-table-scroll"><table class="cnd-table"><thead><tr><th>Operative</th><th>Side</th><th>Agents</th><th>Bystanders</th><th>Assassins</th></tr></thead><tbody>`
      + view.players.map(player => {
        const guesses = view.history.filter(entry => entry.type === "guess" && entry.player_id === player.player_id);
        const count = result => guesses.filter(entry => entry.result === result).length;
        return `<tr><td>${escapeHtml(player.name)}${player.is_bot ? " · Bot" : ""}</td><td>${sideMark(player.side)} ${sideShort(player.side)}</td><td>${count("agent")}</td><td>${count("bystander")}</td><td>${count("assassin")}</td></tr>`;
      }).join("") + "</tbody></table></div>";
  }
  function renderHistory() {
    const rows = element("HistoryRows");
    const scroll = rows.scrollTop;
    rows.innerHTML = [...view.history].reverse().map(entry => {
      const head = `<span class="cnd-${entry.side}">T${entry.turn} ${sideMark(entry.side)} ${sideShort(entry.side)}</span>`;
      if (entry.type === "clue") return `<li>${head} · Clue <strong>${escapeHtml(entry.word)}</strong> / ${entry.number}</li>`;
      if (entry.type === "guess") return `<li>${head} · ${escapeHtml(entry.word)} → ${identityName(entry.result)} <small>(judged by the ${sideShort(entry.key_side)} key)</small></li>`;
      if (entry.type === "end_turn") return `<li>${head} · Ended the turn and took a time token</li>`;
      return `<li>${head} · Passed: no more clues from this side</li>`;
    }).join("");
    rows.scrollTop = scroll;
  }
  function render() {
    if (!view) return;
    const setup = view.phase === "setup";
    const finished = finishedPhase();
    const sudden = view.phase === "sudden_death";
    panel.classList.toggle("cnd-pictures", pictures());
    element("Waiting").hidden = true;
    element("Content").hidden = false;
    element("Setup").hidden = !setup;
    element("Mission").hidden = setup;
    element("Eyebrow").textContent = setup ? "MISSION SETUP / TWO-SIDED KEY" : sudden ? "SUDDEN DEATH / NO CLUES" : pictures() ? "DUET MISSION / 25 PICTURES" : "DUET MISSION / 25 CODENAMES";
    element("Turn").textContent = setup ? "PRE-FLIGHT" : sudden ? "SUDDEN DEATH" : `TURN ${String(view.turn).padStart(2, "0")}`;
    element("Headline").textContent = setup ? "Choose your side of the key."
      : finished ? (view.outcome === "win" ? "Mission complete." : "Mission failed.")
      : sudden ? "No more clues. Guess only what you know."
      : view.phase === "clue" ? `${sideName(view.active_side)} is giving a clue.`
      : view.phase === "guess" ? `${sideName(other(view.active_side))} is making contact.`
      : "Turn complete. Review the board.";
    renderRoster();
    if (setup) renderSetup(); else renderMission();
    renderHistory();
    renderControls();
  }
  function clearState() {
    clearPending();
    hideTip();
    explain?.exit();
    hintWidget?.close();
    closePicture(true);
    view = null;
    roomKey = null;
    selected = null;
    gesture = null;
    explainCardIndex = null;
    element("Board").replaceChildren();
    element("SideChoices").replaceChildren();
    element("Sides").replaceChildren();
    element("HistoryRows").replaceChildren();
    element("Status").replaceChildren();
    element("ResultStats").replaceChildren();
    element("ResultPlayers").replaceChildren();
    element("Content").hidden = true;
    element("Waiting").hidden = false;
    element("ClueWord").value = "";
    setError();
    document.body.classList.remove("cnd-needs-action");
  }
  window.renderCodenamesDuetGameState = data => {
    const currentType = typeof currentGameType !== "undefined" ? currentGameType : null;
    const currentRoom = typeof roomId !== "undefined" ? roomId : null;
    if (data.game_type !== GAME_ID || currentType !== GAME_ID || data.room_id !== currentRoom || !data.view) return;
    if (view && roomKey === data.room_id && view.game_token === data.view.game_token && data.view.revision < view.revision) return;
    const changed = !view || view.game_token !== data.view.game_token || view.revision !== data.view.revision;
    if (changed) {
      closePicture(true);
      selected = null;
      clearPending();
      hideTip();
      setError();
    }
    if (!view || view.game_token !== data.view.game_token || view.turn !== data.view.turn) element("ClueWord").value = "";
    roomKey = data.room_id;
    view = data.view;
    render();
  };
  window.showCodenamesDuetHeaderActions = visible => {
    element("HeaderActions").style.display = visible ? "flex" : "none";
    if (!visible) clearState();
  };

  function initialize() {
    if (!panel) return;
    document.addEventListener("pointerdown", event => {
      const card = event.target.closest?.("[data-cnd-index]");
      explainCardIndex = card ? Number(card.dataset.cndIndex) : null;
    }, true);
    const help = typeof window.obgCreateHelp === "function" ? window.obgCreateHelp(helpConfig) : {open() {}, close() {}};
    if (typeof window.obgCreateExplain === "function") {
      explain = window.obgCreateExplain({
        gameId: GAME_ID, attribute: "data-cnd-explain", explanations: explanations,
        button: element("ExplainBtn"), root: () => panel,
        bypass: ["#codenamesDuetHelpBtn", "#codenamesDuetExplainBtn", "#codenamesDuetHintBtn", ".obg-hint-dialog", "#codenamesDuetPictureClose"]
      });
    } else {
      explain = {exit() {}, toggle() {}};
    }
    hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: GAME_ID, button: element("HintBtn"), title: {zh: "提示", en: "Hint"}, className: "cnd-hint-dialog",
      onOpen: () => { explain.exit(); help.close(); hideTip(); },
      render: renderHint
    }) : {open() {}, close() {}, refresh() {}, isOpen: () => false};
    element("HintBtn").addEventListener("click", () => hintWidget.open());
    element("HelpBtn").addEventListener("click", () => { hintWidget.close(); explain.exit(); help.open(); });
    element("ExplainBtn").addEventListener("click", () => { hintWidget.close(); selected = null; renderSelection(); explain.toggle(); });

    document.addEventListener("pointerdown", event => {
      if (!panel.contains(event.target)) return;
      gesture = {id: event.pointerId, x: event.clientX, y: event.clientY, moved: false,
        touch: event.pointerType !== "mouse", tip: event.target.closest?.("[data-cnd-tip]")};
      suppressClick = false;
    }, true);
    document.addEventListener("pointermove", event => {
      if (gesture && gesture.id === event.pointerId && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 8) gesture.moved = true;
    }, true);
    document.addEventListener("pointerup", event => {
      if (!gesture || gesture.id !== event.pointerId) return;
      suppressClick = gesture.moved || Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 8;
      if (!suppressClick && gesture.touch) showTip(gesture.tip);
      gesture = null;
    }, true);
    document.addEventListener("pointercancel", () => { gesture = null; suppressClick = true; }, true);
    document.addEventListener("scroll", () => { hideTip(); if (gesture) gesture.moved = true; }, true);
    window.addEventListener("resize", hideTip);
    window.addEventListener("blur", () => { gesture = null; hideTip(); });
    panel.addEventListener("pointerover", event => { if (event.pointerType === "mouse") showTip(event.target.closest?.("[data-cnd-tip]")); });
    panel.addEventListener("pointerout", hideTip);
    panel.addEventListener("focusin", event => showTip(event.target.closest?.("[data-cnd-tip]")));
    panel.addEventListener("focusout", hideTip);
    panel.addEventListener("click", event => {
      if (suppressClick && event.detail) {
        event.preventDefault();
        event.stopImmediatePropagation();
        suppressClick = false;
      }
    }, true);
    panel.addEventListener("click", event => {
      const card = event.target.closest("[data-cnd-index]");
      if (card) {
        const index = Number(card.dataset.cndIndex);
        if (pictures()) {
          const image = card.querySelector("img");
          if (image && card.classList.contains("cnd-image-failed")) {
            card.classList.remove("cnd-image-failed");
            image.src = `${pictureUrl(view.board[index])}&retry=${Date.now()}`;
          }
          inspectPicture(index);
          return;
        }
        if (canGuessCard(index)) {
          selected = selected === index ? null : index;
          renderSelection();
          hintWidget.refresh();
        }
        return;
      }
      const side = event.target.closest("[data-cnd-side]");
      if (side && !side.disabled) submit("choose_side", {side: side.dataset.cndSide});
    });
    document.addEventListener("click", event => {
      if (selected !== null && !event.target.closest("#codenamesDuetBoard, #codenamesDuetSelection, #codenamesDuetPictureDialog")) {
        selected = null;
        renderSelection();
        hintWidget.refresh();
      }
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        closePicture(true);
        selected = null;
        if (view) renderSelection();
        hideTip();
      }
    });
    element("ClueWord").addEventListener("compositionstart", () => { composing = true; });
    element("ClueWord").addEventListener("compositionend", () => { composing = false; });
    element("ClueForm").addEventListener("submit", event => {
      event.preventDefault();
      if (composing) return;
      const word = element("ClueWord").value.normalize("NFKC").trim();
      if (!/^\p{L}+$/u.test(word) || Array.from(word).length > 32) {
        setError("Use one word, with letters or Chinese characters only.");
        return;
      }
      submit("clue", {word, number: Number(element("ClueNumber").value)});
    });
    element("Edition").addEventListener("change", () => submit("edition", {edition: element("Edition").value}));
    element("Language").addEventListener("change", () => submit("language", {language: element("Language").value}));
    element("Tokens").addEventListener("change", () => submit("timer_tokens", {timer_tokens: Number(element("Tokens").value)}));
    element("FirstSide").addEventListener("change", () => submit("first_side", {first_side: element("FirstSide").value}));
    element("Begin").addEventListener("click", () => submit("begin"));
    element("Pass").addEventListener("click", () => submit("pass"));
    element("EndTurn").addEventListener("click", () => submit("end_turn"));
    element("Next").addEventListener("click", () => submit(view.phase === "turn_end" ? "next_round" : "confirm_result"));
    element("ConfirmGuess").addEventListener("click", () => { if (selected !== null) submit("guess", {index: selected}); });
    element("CancelGuess").addEventListener("click", () => { selected = null; renderSelection(); });
    panel.addEventListener("error", event => {
      if (event.target.matches?.(".cnd-card-picture")) event.target.closest(".cnd-card")?.classList.add("cnd-image-failed");
      if (event.target === element("PictureLarge") && inspected !== null) {
        event.target.hidden = true;
        element("PictureFailure").hidden = false;
      }
    }, true);
    panel.addEventListener("load", event => {
      if (event.target.matches?.(".cnd-card-picture")) event.target.closest(".cnd-card")?.classList.remove("cnd-image-failed");
      if (event.target === element("PictureLarge")) {
        event.target.hidden = false;
        element("PictureFailure").hidden = true;
      }
    }, true);
    element("PictureClose").addEventListener("click", () => closePicture());
    element("PictureDialog").addEventListener("cancel", event => { event.preventDefault(); closePicture(true); });
    element("PictureDialog").addEventListener("click", event => {
      if (event.target !== element("PictureDialog")) return;
      const bounds = event.target.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closePicture(true);
    });
    element("PictureRetry").addEventListener("click", () => {
      if (inspected === null) return;
      element("PictureFailure").hidden = true;
      element("PictureLarge").hidden = false;
      element("PictureLarge").src = `${pictureUrl(view.board[inspected])}&retry=${Date.now()}`;
    });
    element("PicturePrevious").addEventListener("click", () => { if (inspected !== null) inspectPicture(inspected - 1); });
    element("PictureNext").addEventListener("click", () => { if (inspected !== null) inspectPicture(inspected + 1); });
    element("PictureGuess").addEventListener("click", () => {
      const index = inspected;
      if (index !== null && selected === index && canGuessCard(index)) {
        closePicture();
        submit("guess", {index});
      }
    });

    const client = sock();
    if (client) {
      const syncRoom = state => {
        if (state?.game_type !== GAME_ID || state.status === "lobby" || (roomKey && roomKey !== state.room_id)) clearState();
      };
      client.on("room:state", syncRoom);
      client.on("system:error", data => {
        if (view && typeof currentGameType !== "undefined" && currentGameType === GAME_ID) {
          clearPending();
          setError(data.message || "Action rejected.");
          renderControls();
        }
      });
      client.on("disconnect", () => { closePicture(true); clearPending(); selected = null; hideTip(); if (view) render(); });
      client.on("connect", () => { if (view) render(); });
      client.on("system:info", () => { if (view) render(); });
      if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    }
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === GAME_ID) {
      window.renderCodenamesDuetGameState(lastGameStatePayload);
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize, {once: true});
  else initialize();
})();
