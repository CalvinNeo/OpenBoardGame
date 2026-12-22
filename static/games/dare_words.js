// --- Help & Explain (designs/task40.md, designs/task185.md) -------------
const DARE_WORDS_HELP_CONFIG = {
  gameId: "dare_words",
  title: { zh: "胆敢造词 · Dare to Make Words", en: "Dare to Make Words" },
  basic: {
    win: {
      zh: "收走字卡最多的玩家获胜，字卡数量就是分数，并列时共享胜利。",
      en: "Whoever collects the most character cards wins, since each card you take is one point, and a tie is a shared victory."
    },
    turn: {
      zh: "轮到你时翻开 1 张字卡(🀄)，它会接到桌面字列的末尾，然后把翻牌权交给下一位。",
      en: "On your turn you flip one character card (🀄) onto the end of the table row and then hand the flipping duty to the next seat."
    },
    key: {
      zh: "抢答(🗣)不看回合，任何人都能随时发起，但你只能用桌面上已经翻开的字，而且每个字卡在一次词句里最多用一次。",
      en: "Claiming (🗣) ignores turn order and anyone may start one at any time, but you may only use characters already on the table and each card at most once per phrase."
    }
  },
  sections: [
    {
      id: "flow",
      label: { zh: "流程", en: "Flow" },
      html: {
        zh: "<p>牌堆里全是单字卡，把字翻到桌面上，谁先用桌面上的字凑出一句通顺的话，谁就把那些字卡收走。</p>"
          + "<ol>"
          + "<li>翻牌权按座位顺时针轮转，轮到的人翻 1 张字卡(🀄)，接到桌面字列末尾。</li>"
          + "<li>任何人包括刚刚翻牌的人都可以随时发起抢答(🗣)。</li>"
          + "<li>判定方式由房间设置决定。玩家投票时，抢答者以外的所有玩家投认可(✅)或不认可(❌)。Agent 判定时，常见词句和读得通、意思明确的口语句子算成立，口语里省略主语或谓语、口语化或带点方言的说法也没关系。把字硬凑在一起、简单堆叠名词、生搬人名或意思荒诞的不算。</li>"
          + "<li>结算(📣)之后所有人点 Next 才进入下一轮。</li>"
          + "</ol>"
          + "<p>牌堆可以选择 Short 共 60 张、Full 共 100 张、Extended 共 200 张，或 Endless 无尽模式。无尽模式每翻完一批自动续牌，桌面字卡和分数保留，可在翻牌阶段点击结束本局(🏁)。</p>"
          + "<p>房间设置里还能选择抢答词句的最短字数：3 个字是经典规则，4 个字和 5 个字明显更难凑。</p>"
          + "<p>房间设置里可以选择判定方式：玩家投票，或由 Agent 判定。选 Agent 判定前，需要先在 Settings → Agent 里保存 Agent 设置。</p>",
        en: "<p>The deck holds nothing but single-character cards. Characters reach the table one at a time, and the first player to build a readable phrase out of them takes those cards.</p>"
          + "<ol>"
          + "<li>The flipping duty rotates clockwise, and the player on duty flips one character card (🀄) onto the end of the table row.</li>"
          + "<li>Anyone, including the player who just flipped, may start a claim (🗣) at any moment.</li>"
          + "<li>The room settings pick the judge. With player voting, every player except the claimer votes accept (✅) or reject (❌). With Agent judging, common words and phrases pass, and so do ordinary spoken-style sentences that read naturally and mean something clear, even when they leave out a subject or a verb, or use casual or dialect wording. Characters forced together, bare lists of nouns, made-up personal names and absurd combinations do not.</li>"
          + "<li>After the result (📣) everyone presses Next before the next round begins.</li>"
          + "</ol>"
          + "<p>Choose Short with 60 cards, Full with 100, Extended with 200, or Endless. Endless automatically refills the deck after each batch, keeping table cards and scores. During flipping, anyone may press Finish (🏁).</p>"
          + "<p>The room settings also pick the shortest legal phrase: three characters is the classic rule, while four and five are noticeably harder to reach.</p>"
          + "<p>The room settings also pick who judges a claim: the other players vote, or the Agent decides. Agent judging needs Agent settings saved in Settings → Agent first.</p>"
      }
    },
    {
      id: "claim",
      label: { zh: "抢答与用字", en: "Claiming" },
      html: {
        zh: "<p>一次合法的抢答至少要用房间设置里选定的字数（3、4 或 5 个字，默认 3 个字），最多 24 个字，而且只能使用汉字，标点、字母和数字都不行。</p>"
          + "<p>词句里的每一个字都必须来自桌面字列，同一个字卡在一次词句里只能用一次，桌上有两张同样的字才可以用两次。</p>"
          + "<p>词句只能靠点桌面字卡(🀄)拼出来，没有任何输入框，手机和电脑都不需要打字。</p>"
          + "<p>点一次字卡就把它接到词句末尾，再点一次同一张卡可以取回；点已选字卡区里的字同样可以取回，点面板空白处清空全部。</p>"
          + "<p>凑够房间设置要求的字数且不超过 24 个字时，抢答按钮才会亮起。</p>",
        en: "<p>A legal claim uses at least the number of characters chosen in the room settings (three, four or five, three by default) and at most twenty four, and every one of them must be a Chinese character. Punctuation, letters and digits are rejected.</p>"
          + "<p>Each character in the phrase must come from the table row, and one card can only be spent once per phrase, so using the same character twice needs two copies of it on the table.</p>"
          + "<p>The phrase is built only by tapping the character cards (🀄) on the table. There is no input box, so neither a phone nor a desktop ever needs the keyboard.</p>"
          + "<p>One tap appends a card to the end of the phrase and a second tap on the same card returns it. Tapping a character in the picked area also returns it, and tapping empty space on the panel clears everything.</p>"
          + "<p>The claim button lights up once the phrase reaches the length the room settings ask for and stays within twenty four characters.</p>"
      }
    },
    {
      id: "vote",
      label: { zh: "表决与结算", en: "Voting and scoring" },
      html: {
        zh: "<p>抢答者以外的所有玩家都要投票。认可(✅)票数多于不认可(❌)票数时抢答才算成立，平票视为不成立。</p>"
          + "<p>抢答成立时，抢答者收走词句用到的全部字卡，每张记 1 分。</p>"
          + "<p>抢答不成立时，字卡留在桌上，抢答者必须等桌面上再翻出 1 张新牌之后才能再次抢答。</p>"
          + "<p>投票期间只显示已投人数，结算(📣)之后才公开每个人的票。结算画面会一直保留到所有人点 Next。</p>"
          + "<p>选择 Agent 判定时不再投票：抢答后由 Agent 判断词句是不是一句成立的汉语并给出一句理由。常见词句算成立，读得通、搭配自然、意思明确的口语句子也算成立，省略主语或谓语、口语化或带点方言没关系。把字硬凑在一起、简单堆叠名词、生搬人名、语序错乱或意思荒诞的不算。结算(📣)里会显示判定结果和理由。Agent 暂时无法判定时游戏会暂停，按提示点 Retry 继续。</p>",
        en: "<p>Every player except the claimer casts a vote. The claim succeeds only when accept (✅) votes outnumber reject (❌) votes, and a tie counts as a failure.</p>"
          + "<p>A successful claim lets the claimer take every card the phrase used, scoring one point for each.</p>"
          + "<p>A failed claim leaves the cards on the table, and the claimer must wait until one more card is flipped before claiming again.</p>"
          + "<p>During voting only the number of votes cast is visible. Individual votes are revealed in the result (📣), which stays on screen until everyone presses Next.</p>"
          + "<p>With Agent judging nobody votes: the Agent decides whether the phrase is valid Chinese and gives a one-line reason. Common words and phrases pass, and so do ordinary spoken-style sentences that read naturally and mean something clear, even when they leave out a subject or a verb, or use casual or dialect wording. Characters forced together, bare lists of nouns, made-up personal names, scrambled word order or absurd combinations do not. The result (📣) shows that verdict and reason. If the Agent cannot answer, the game pauses until someone taps Retry.</p>"
      }
    },
    {
      id: "ending",
      label: { zh: "结束与胜负", en: "Ending" },
      html: {
        zh: "<p>有限牌堆翻完且桌面字数低于房间设置的最短词句字数时，游戏自动结束。</p>"
          + "<p>牌堆已经空了但桌上还够凑词时，可以按结束本局(🏁)提前结算。</p>"
          + "<p>无尽模式不会因牌堆耗尽自动结束，翻牌阶段任何玩家都能点击结束本局(🏁)，投票和结算暂停期间不能提前结束。</p>"
          + "<p>结束时字卡最多的玩家获胜，出现并列时这些人共享胜利。</p>"
          + "<p>本局结束后可以按 Play Again 用同样的牌堆配置立刻再来一局。</p>",
        en: "<p>A finite game ends automatically once the deck is empty and the table has fewer characters than the room's minimum phrase length.</p>"
          + "<p>When the deck is empty but the table can still form a phrase, anyone may press Finish (🏁) to score the game early.</p>"
          + "<p>Endless never ends because the deck runs out. Anyone may press Finish (🏁) during flipping, but not during voting or the result pause.</p>"
          + "<p>The player holding the most character cards wins, and several players share the victory when they tie.</p>"
          + "<p>After the game ends you may press Play Again to start a fresh game with the same deck setting.</p>"
      }
    },
    {
      id: "icons",
      label: { zh: "图标速查", en: "Icons" },
      html: {
        zh: "<p>字卡与牌堆(🀄) · 抢答(🗣) · 认可(✅) · 不认可(❌) · 结算(📣) · 结束本局(🏁) · 获胜(🏆) · 当前翻牌玩家(▶) · 机器人(🤖)</p>"
          + "<p>牌堆图标后面的数字是还没翻开的字卡数量，无尽模式显示 ∞ 和累计翻牌数。桌面字列标题后面的数字是桌上现有的字卡数量。</p>",
        en: "<p>Cards and deck (🀄) · Claim (🗣) · Accept (✅) · Reject (❌) · Result (📣) · Finish (🏁) · Winner (🏆) · Current flipper (▶) · Bot (🤖)</p>"
          + "<p>The deck icon shows face-down cards, or ∞ and total cards flipped in Endless. The table heading counts cards currently on the table.</p>"
      }
    }
  ]
};

const DARE_WORDS_EXPLAIN = {
  turn: {
    zh: "当前阶段。翻牌权按座位顺时针轮转，而抢答随时可以发起，不看回合。",
    en: "The current phase. The flipping duty rotates clockwise, while a claim may be started at any time regardless of whose turn it is."
  },
  row: {
    zh: "桌面字列。抢答只能使用这里的字，每张字卡在一次词句里最多用一次。点字卡可以把它加进你的词句。",
    en: "The row of characters on the table. A claim may only use these characters and each card at most once. Tap a card to add it to your phrase."
  },
  flip: {
    zh: "轮到你时翻 1 张字卡，它会接到桌面字列末尾，然后翻牌权交给下一位。",
    en: "Flip one character card onto the end of the table row, then pass the flipping duty to the next seat."
  },
  finish: {
    zh: "有限模式在牌堆翻完后可结束本局并结算分数；无尽模式在翻牌阶段随时可结束。投票和结算暂停期间不可结束。",
    en: "End and score a finite game after its deck runs out, or end Endless at any time during flipping. Unavailable during voting and the result pause."
  },
  claim: {
    zh: "凑出房间设置要求的最少字数（3、4 或 5 个字）、只用桌面上的字的词语、短语或短句，就可以抢答。是否通顺由其他玩家投票决定，Agent 判定时认可常见词句和读得通、意思明确的口语句子，省略主语或谓语、口语化或带点方言也没关系。",
    en: "Claim with a word, phrase or short sentence that reaches the minimum length chosen in the room settings (three, four or five characters) and uses only characters from the table. The other players vote on whether it reads well. With Agent judging, common words and readable spoken-style sentences pass, even when they leave out a subject or a verb, or use casual or dialect wording."
  },
  phrase: {
    zh: "已选字卡区。点桌面字卡按顺序拼词，这里按顺序显示你选的字和序号；再点一次桌面上的同一张卡、或点这里的字都能取回，点面板空白处清空全部。",
    en: "Your picked cards. Tap table cards to build the phrase in order; this area shows the picked characters with their order. Tap the same table card again or tap a character here to return it, and tap empty space to clear everything."
  },
  claim_btn: {
    zh: "抢答按钮。词句合法时才能按下，抢答之后其他人会投票，认可票更多才算成功。",
    en: "The claim button. It only becomes pressable once the phrase is legal, and after the claim the others vote, with more accept votes needed to succeed; with Agent judging, the Agent decides instead."
  },
  vote: {
    zh: "表决区。抢答者以外的所有玩家都要投票，认可票多于不认可票时抢答者收走用到的字卡，否则字卡留在桌上。",
    en: "The voting area. Everyone except the claimer votes, and the claimer takes the cards only when accept votes outnumber reject votes. With Agent judging this area waits for the verdict and shows no vote buttons."
  },
  accept: {
    zh: "投认可票，表示你认为这个词句通顺合理。",
    en: "Vote to accept, meaning you find the phrase readable and reasonable."
  },
  reject: {
    zh: "投不认可票，表示你认为这个词句不通顺。",
    en: "Vote to reject, meaning you find the phrase unreadable."
  },
  result: {
    zh: "本轮结算。展示词句、每个人的投票或 Agent 的判定理由，以及得分变化，所有玩家点 Next 之后才继续。",
    en: "The result of this round. It shows the phrase, every vote or the Agent's reason, and the score change, and the game continues only after everyone presses Next."
  },
  judge: {
    zh: "Agent 判定。Agent 认可常见词语、成语、俗语、惯用语和固定短语，也认可读得通、搭配自然、意思明确的口语句子，省略主语或谓语、口语化或带点方言没关系；把字硬凑在一起、简单堆叠名词、生搬人名（「老王」这类「老/小」加姓也算）、语序错乱或意思荒诞的不成立，并会给出一句理由。成立时抢答者收走字卡，不成立时字卡留在桌上。",
    en: "Agent judging. The Agent accepts common words, idioms, sayings and fixed phrases, and also ordinary spoken-style sentences that read naturally and mean something clear, even when they leave out a subject or a verb, or use casual or dialect wording. Characters forced together, bare lists of nouns, made-up personal names (including 老/小 plus a surname, as in 老王), scrambled word order and absurd combinations do not count. It gives a one-line reason. A valid claim takes the cards; an invalid one leaves them on the table."
  },
  next: {
    zh: "确认看完结算。所有玩家都点过之后才进入下一轮。",
    en: "Confirm that you have read the result. The next round starts only after every player has pressed it."
  },
  scores: {
    zh: "玩家分数。每人收走的字卡数量就是分数，获胜(🏆)标记本局赢家，翻牌(▶)标记当前翻牌玩家。",
    en: "Player scores. Each card collected is one point, the winner mark (🏆) shows who won, and the flipper mark (▶) shows who flips next."
  },
  history: {
    zh: "抢答记录。按时序列出每一次抢答的词句、抢答者和结果。",
    en: "The claim history, listing every claim in order with its phrase, the claimer and the outcome."
  }
};

let dareWordsHelpWidget = null;
let dareWordsExplainWidget = null;

function initDareWordsHelpExplain() {
  if (dareWordsHelpWidget || typeof window.obgCreateHelp !== "function") return;
  dareWordsHelpWidget = window.obgCreateHelp(DARE_WORDS_HELP_CONFIG);
  dareWordsExplainWidget = window.obgCreateExplain({
    gameId: "dare_words",
    attribute: "data-dw-explain",
    explanations: DARE_WORDS_EXPLAIN,
    button: document.getElementById("dareWordsExplainBtn"),
    root: () => document.getElementById("dareWordsPanel"),
    bypass: ["#dareWordsHelpBtn", "#dareWordsExplainBtn"]
  });
  document.getElementById("dareWordsHelpBtn")?.addEventListener("click", () => {
    dareWordsExplainWidget?.exit();
    dareWordsHelpWidget.open();
  });
  document.getElementById("dareWordsExplainBtn")?.addEventListener("click", () => dareWordsExplainWidget?.toggle());
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initDareWordsHelpExplain);
} else {
  initDareWordsHelpExplain();
}

(() => {
  const GAME_ID = "dare_words";
  const id = (name) => document.getElementById(`dareWords${name}`);
  const panel = id("Panel");
  let view = null;
  let activeRoom = null;
  let pending = false;
  let selection = [];
  let tipTimer = null;
  let touchTipGesture = null;
  let configSignature = null;

  const ownId = () => view?.you || (typeof playerId !== "undefined" ? playerId : null);
  const active = () => typeof currentGameType === "undefined" || currentGameType === GAME_ID;
  const connected = () => typeof socket !== "undefined" && socket.connected
    && (typeof roomSessionReady === "undefined" || roomSessionReady);
  const can = (type) => connected() && !pending && Boolean(view?.legal_actions?.includes(type));
  const setText = (name, value) => { const element = id(name); if (element) element.textContent = value; };
  const setHidden = (name, hidden) => { const element = id(name); if (element) element.hidden = hidden; };
  const node = (tag, cls, value) => {
    const element = document.createElement(tag);
    element.className = cls;
    if (value != null) element.textContent = value;
    return element;
  };
  const nameFor = (pid) => view?.players?.find((player) => player.player_id === pid)?.name || pid || "—";
  const rowCards = () => view?.row || [];
  const cardById = (cardId) => rowCards().find((card) => card.card_id === cardId);
  const minChars = () => view?.min_chars || 3;
  const maxChars = () => view?.max_chars || 24;
  const MIN_CHOICES = ["3", "4", "5"];
  // Room settings and the live view must agree on the phrase minimum, so both
  // go through the same whitelist instead of trusting a raw payload.
  const minCharsValue = (config) => {
    const value = String(config?.min_chars ?? "");
    return MIN_CHOICES.includes(value) ? value : "3";
  };
  const selectedMinChars = () => Number(minCharsValue({ min_chars: id("MinCharsSelect")?.value }));
  // The judge select and the live view must agree too, so the judge mode goes
  // through the same kind of whitelist instead of trusting a raw payload.
  const JUDGE_CHOICES = ["vote", "agent"];
  const judgeModeValue = (config) => {
    const value = String(config?.judge_mode ?? "");
    return JUDGE_CHOICES.includes(value) ? value : "vote";
  };
  const selectedJudgeMode = () => judgeModeValue({ judge_mode: id("JudgeSelect")?.value });
  let agentEnablePending = false;
  let agentEnableError = "";
  const isHan = (character) => /[\u3400-\u4DBF\u4E00-\u9FFF]/.test(character);
  let phraseEmptyNode = null;
  const phraseEmpty = () => {
    if (!phraseEmptyNode) phraseEmptyNode = id("PhraseEmpty");
    return phraseEmptyNode;
  };
  // The phrase is built by tapping table cards only, so the characters are always
  // legal by construction and only the length limits remain as client checks.
  const phraseText = () => selection.map((cardId) => cardById(cardId)?.char || "").join("");

  // Help and Explain now live in the shared widgets above.
  function checkPhrase(text) {
    const characters = (text || "").replace(/\s+/g, "");
    if (!characters.length) return { ok: false, message: "" };
    if (characters.length < minChars()) return { ok: false, message: `至少 ${minChars()} 个字。` };
    if (characters.length > maxChars()) return { ok: false, message: `最多 ${maxChars()} 个字。` };
    for (const character of characters) {
      if (!isHan(character)) return { ok: false, message: "只能用汉字，不能加标点、字母或数字。" };
    }
    const available = new Map();
    rowCards().forEach((card) => available.set(card.char, (available.get(card.char) || 0) + 1));
    for (const character of characters) {
      const left = available.get(character) || 0;
      if (left <= 0) {
        const onTable = rowCards().some((card) => card.char === character);
        return { ok: false, message: onTable ? `「${character}」不够用。` : `「${character}」不在桌面上。` };
      }
      available.set(character, left - 1);
    }
    return { ok: true, message: `✓ ${characters.length} 个字，全部来自桌面` };
  }

  function updateConfig(state) {
    const box = id("ConfigBox");
    const deckSelect = id("DeckSelect");
    const minSelect = id("MinCharsSelect");
    const judgeSelect = id("JudgeSelect");
    const visible = state?.game_type === GAME_ID;
    box.classList.toggle("hidden", !visible);
    box.setAttribute("aria-hidden", String(!visible));
    if (!visible) {
      configSignature = null;
      return;
    }
    const config = state.status !== "lobby" && view ? view.config || {} : state.game_config || {};
    const minValue = minCharsValue(config);
    // In the lobby the judge mode is the room's Agent switch, so every player
    // sees the same choice; in a running game it is the locked game config.
    const judgeValue = state.status === "lobby"
      ? (state.agent?.enabled ? "agent" : "vote")
      : judgeModeValue(config);
    const signature = JSON.stringify([state.room_id, config.deck_size || "full", minValue, judgeValue]);
    if (signature !== configSignature) {
      deckSelect.value = ["short", "full", "extended", "endless"].includes(config.deck_size) ? config.deck_size : "full";
      minSelect.value = minValue;
      if (judgeSelect) judgeSelect.value = judgeValue;
      configSignature = signature;
    }
    const locked = !connected() || state.status !== "lobby";
    deckSelect.disabled = locked;
    minSelect.disabled = locked;
    if (judgeSelect) judgeSelect.disabled = locked;
    renderJudgeHint(state);
  }

  // The judge hint doubles as the Agent readiness line for the lobby: it says
  // whether the room's Agent is on, configured, or still waiting on settings.
  function renderJudgeHint(state = typeof currentRoomState === "undefined" ? null : currentRoomState) {
    const hint = id("JudgeHint");
    const settings = id("JudgeSettingsBtn");
    if (!hint || !settings) return;
    const mode = selectedJudgeMode();
    const agent = state?.agent || null;
    let text = mode === "agent"
      ? "抢答后由 Agent 判定并给出一句理由，常见词句和读得通的口语句子算成立。"
      : "抢答后由其他玩家投票决定词句是否成立。";
    let showSettings = false;
    let ready = false;
    if (mode === "agent" && state?.status === "lobby") {
      // Readiness is a room property: once any player has configured the
      // room's Agent, the others do not need their own settings.
      const local = Boolean(window.obgRoomAgent?.hasLocalConfig?.());
      // Every lobby state keeps the judging standard in view, because the
      // Agent applies a fixed standard instead of a table vote.
      const standard = "Agent 认可常见词句和读得通的口语句子。";
      if (agent?.enabled && agent.configured) {
        text = "抢答后由 Agent 判定并给出一句理由，常见词句和读得通的口语句子算成立。Agent 已就绪 ✓";
        ready = true;
      } else if (!local) {
        text = `${standard}需要先在 Settings → Agent 里添加 Agent 设置。`;
        showSettings = true;
      } else if (!agent?.enabled) {
        text = agentEnableError || (agentEnablePending
          ? `${standard}正在为本房间开启 Agent…`
          : `${standard}开局前需要为本房间开启 Agent。`);
      } else {
        text = `${standard}正在把 Agent 设置发送到房间…`;
      }
    }
    hint.textContent = text;
    hint.classList.toggle("is-ready", ready);
    settings.hidden = !showSettings;
  }

  // The judge select drives the room's Agent switch both ways: picking Agent
  // judging turns it on, picking player voting turns it off. room.js then sends
  // this browser's credentials automatically once the Agent is enabled again.
  function syncJudgeAgent() {
    const api = window.obgRoomAgent;
    const state = typeof currentRoomState === "undefined" ? null : currentRoomState;
    const agent = state?.agent;
    agentEnableError = "";
    if (state?.status !== "lobby" || !api?.setEnabled) {
      renderJudgeHint(state);
      return;
    }
    const wantsAgent = selectedJudgeMode() === "agent";
    if (Boolean(agent?.enabled) === wantsAgent || agentEnablePending) {
      renderJudgeHint(state);
      return;
    }
    agentEnablePending = true;
    renderJudgeHint(state);
    api.setEnabled(wantsAgent).then((response) => {
      agentEnablePending = false;
      agentEnableError = response?.ok
        ? ""
        : (response?.message || (wantsAgent ? "无法开启 Agent。" : "无法关闭 Agent。"));
      renderJudgeHint();
    });
  }

  function renderRow() {
    const container = id("Row");
    const scrollTop = container.scrollTop;
    const cards = rowCards();
    const claimable = can("claim");
    id("RowEmpty").hidden = cards.length > 0;
    setText("RowCount", `${cards.length} 张`);
    // Rebuild only when the table itself changed. Tapping a card must keep the
    // other buttons alive so fast taps and keyboard focus are not dropped.
    const children = [...container.children];
    const sameOrder = children.length === cards.length
      && cards.every((card, index) => Number(children[index].dataset.cardId) === card.card_id);
    const existing = new Map(sameOrder ? children.map((child) => [Number(child.dataset.cardId), child]) : []);
    if (!sameOrder) container.replaceChildren();
    cards.forEach((card) => {
      let button = existing.get(card.card_id);
      if (!button) {
        button = node("button", "dare-words-card", card.char);
        button.type = "button";
        button.dataset.cardId = String(card.card_id);
        button.setAttribute("aria-label", `字卡 ${card.char}`);
        container.append(button);
      }
      const order = selection.indexOf(card.card_id);
      button.classList.toggle("is-selected", order >= 0);
      button.classList.toggle("is-order", order >= 0);
      if (order >= 0) button.dataset.order = String(order + 1);
      else delete button.dataset.order;
      button.setAttribute("aria-pressed", String(order >= 0));
      button.classList.toggle("is-locked", !claimable && order < 0);
    });
    container.scrollTop = scrollTop;
  }

  function renderStatus() {
    const phase = view?.phase;
    const flipper = view?.flipper;
    let status = "等待开始";
    if (view) {
      if (phase === "game_over") {
        const winners = (view.winner || []).map(nameFor);
        status = winners.length ? `🏆 ${winners.join("、")} 获胜` : "🏁 本局结束";
      } else if (phase === "judging") {
        status = "🤖 Agent 判定中…";
      } else if (phase === "voting") {
        status = view.claim?.is_you ? "等待大家表决…" : `${nameFor(view.claim?.player_id)} 抢答中，请表决`;
      } else if (phase === "reveal") {
        status = "结算完成，点 Next 继续";
      } else if (!view.deck_remaining) {
        status = "牌堆已空 · 只能抢答或结束本局";
      } else if (flipper === ownId()) {
        status = "轮到你翻牌 · 你也可以直接抢答";
      } else {
        status = `${nameFor(flipper)} 翻牌中 · 你可以随时抢答`;
      }
    }
    setText("Status", status);
    id("Status").parentElement.classList.toggle("is-your-turn",
      Boolean(view && view.phase === "flipping" && flipper === ownId()));
    setText("DeckCount", !view ? "🀄 牌堆 —" : view.deck_size === "endless"
      ? `🀄 ∞ · 已翻 ${view.flips}` : `🀄 牌堆 ${view.deck_remaining} / ${view.deck_total}`);
    id("DeckCount").dataset.dwTip = view?.deck_size === "endless"
      ? "无尽模式自动续牌，数字为累计翻开的字卡数。" : "牌堆里还没翻开的字卡数量。";
  }

  function renderFlip() {
    const flip = id("FlipBtn");
    const finish = id("FinishBtn");
    flip.disabled = !can("flip");
    finish.hidden = !view?.legal_actions?.includes("finish_game");
    finish.disabled = !can("finish_game");
    let hint = "";
    if (view) {
      if (view.phase === "flipping" && view.deck_remaining) {
        hint = view.flipper === ownId() ? "轮到你翻 1 张字卡" : `等待 ${nameFor(view.flipper)} 翻牌`;
      } else if (view.phase === "flipping") {
        hint = "牌堆已空";
      }
    }
    setText("FlipHint", hint);
  }

  function renderPhrase(check, claimable) {
    const container = id("Phrase");
    const empty = phraseEmpty();
    empty.textContent = `点字卡拼出至少 ${minChars()} 个字`;
    container.replaceChildren();
    container.classList.toggle("is-ready", Boolean(check.ok));
    container.classList.toggle("is-locked", !claimable);
    if (!selection.length) {
      empty.hidden = false;
      container.append(empty);
      return;
    }
    empty.hidden = true;
    selection.forEach((cardId, index) => {
      const card = cardById(cardId);
      if (!card) return;
      const pick = node("button", "dare-words-pick", card.char);
      pick.type = "button";
      pick.dataset.cardId = String(cardId);
      pick.dataset.order = String(index + 1);
      pick.setAttribute("aria-label", `移除第 ${index + 1} 个字 ${card.char}`);
      container.append(pick);
    });
  }

  function renderClaim() {
    const button = id("ClaimBtn");
    const feedback = id("Feedback");
    const claimable = can("claim");
    const check = checkPhrase(phraseText());
    renderPhrase(check, claimable);
    button.disabled = !claimable || !check.ok;
    button.textContent = pending ? "…" : "🗣 抢答";
    setText("ClaimHint", selection.length
      ? `已选 ${selection.length} 个字 · 点已选的字可以取回`
      : "点桌面字卡，按顺序拼词");
    if (view && !view.legal_actions?.includes("claim") && view.phase === "flipping") {
      const me = view.players?.find((player) => player.player_id === ownId());
      feedback.classList.remove("is-ok");
      feedback.textContent = rowCards().length < minChars()
        ? `桌面不足 ${minChars()} 张字卡，先翻牌。`
        : me?.blocked ? "抢答失败后需要等桌上再翻出 1 张牌。" : "";
      return;
    }
    feedback.classList.toggle("is-ok", check.ok);
    if (!feedback.dataset.error) feedback.textContent = check.message;
  }

  function renderVote() {
    const section = id("Vote");
    const claim = view?.claim;
    section.hidden = !claim;
    if (!claim) return;
    // An agent-judged claim shows the phrase and a waiting note; nobody votes.
    const agentJudge = view.judge_mode === "agent";
    setText("VoteTitle", agentJudge ? "🤖 Agent 判定中" : "🗣 抢答中");
    setText("VoteName", claim.is_you ? "你" : claim.player_name);
    id("VotePhrase").textContent = claim.phrase;
    const accept = id("AcceptBtn");
    const reject = id("RejectBtn");
    setHidden("VoteActions", agentJudge);
    setHidden("JudgeNote", !agentJudge);
    if (agentJudge) {
      setText("VoteProgress", "");
      return;
    }
    const voted = claim.your_vote != null;
    accept.disabled = !can("vote");
    reject.disabled = !can("vote");
    accept.setAttribute("aria-pressed", String(claim.your_vote === true));
    reject.setAttribute("aria-pressed", String(claim.your_vote === false));
    setText("VoteProgress", claim.is_you
      ? `等待其他人表决 ${claim.votes_cast} / ${claim.votes_needed}`
      : voted
        ? `已投票 · 等待其他人 ${claim.votes_cast} / ${claim.votes_needed}`
        : `请表决 ${claim.votes_cast} / ${claim.votes_needed}`);
  }

  function renderResult() {
    const section = id("Result");
    const result = view?.last_result;
    const visible = Boolean(view && result && ["reveal", "game_over"].includes(view.phase));
    section.hidden = !visible;
    if (!visible) return;
    section.classList.toggle("is-win", Boolean(result.accepted));
    section.classList.toggle("is-lose", !result.accepted && !result.ended);
    if (result.ended) {
      setText("ResultTitle", "🏁 本局结束");
      id("ResultPhrase").textContent = view.deck_size === "endless" ? "无尽模式已结束" : "牌堆已空";
      setText("ResultScore", "");
    } else {
      setText("ResultTitle", result.accepted ? "✅ 抢答成功" : "❌ 抢答失败");
      id("ResultPhrase").textContent = `${result.player_name}：${result.phrase}`;
      setText("ResultScore", result.accepted ? `+${result.cards} 张字卡` : "字卡留在桌上");
    }
    const votes = id("ResultVotes");
    votes.replaceChildren();
    setHidden("ResultReason", true);
    setText("ResultReason", "");
    if (result.ended) {
      votes.append(node("span", "dare-words-vote-chip", "按字卡数量结算"));
    } else if (result.judge === "agent") {
      votes.append(node("span", "dare-words-vote-chip is-agent",
        `🤖 Agent 判定：${result.accepted ? "成立" : "不成立"}`));
      if (result.reason) {
        setText("ResultReason", result.reason);
        setHidden("ResultReason", false);
      }
    } else {
      (view.players || []).filter((player) => player.player_id !== result.player_id).forEach((player) => {
        const accepted = result.votes?.[player.player_id];
        const chip = node("span", "dare-words-vote-chip",
          `${player.name} ${accepted ? "✅" : "❌"}`);
        chip.classList.add(accepted ? "is-accept" : "is-reject");
        votes.append(chip);
      });
    }
    const next = id("NextBtn");
    const gameOver = view.phase === "game_over";
    next.textContent = gameOver ? "🔁 Play Again" : pending ? "…" : "Next ▶";
    next.disabled = gameOver ? !can("play_again") : !can("next_round");
    setText("NextHint", gameOver
      ? ""
      : `已确认 ${(view.ready || []).length} / ${(view.players || []).length}`);
  }

  function renderScoreboard() {
    const board = id("Scoreboard");
    board.replaceChildren();
    (view?.players || []).forEach((player) => {
      const chip = node("div", "dare-words-player");
      chip.classList.toggle("is-you", player.is_you);
      chip.classList.toggle("is-flipper", player.is_flipper);
      chip.classList.toggle("is-winner", Boolean(view.game_over && view.winner?.includes(player.player_id)));
      const name = node("div", "dare-words-player-name");
      const marks = [
        player.is_flipper ? "▶" : "",
        view.game_over && view.winner?.includes(player.player_id) ? "🏆" : "",
        player.is_bot ? "🤖" : "",
        player.is_you ? "You" : "",
      ].filter(Boolean).join(" ");
      name.append(node("span", "", `${marks ? marks + " " : ""}${player.name}`));
      chip.append(name, node("span", "dare-words-player-score", String(player.score)));
      board.append(chip);
    });
  }

  function renderHistory() {
    const list = id("History");
    const entries = (view?.history || []).slice().reverse();
    list.replaceChildren();
    setText("HistoryCount", String(entries.length));
    if (!entries.length) {
      list.append(node("div", "dare-words-history-empty", "还没有抢答记录。"));
      return;
    }
    entries.forEach((entry) => {
      const row = node("div", "dare-words-history-row");
      row.append(
        node("span", "dare-words-history-mark", entry.ended ? "🏁" : entry.accepted ? "✅" : "❌"),
        node("span", "dare-words-history-phrase", entry.ended ? "本局结束" : entry.phrase),
        node("span", "dare-words-history-meta",
          entry.ended ? entry.player_name
            : `${entry.player_name} · ${entry.accepted ? "+" + entry.cards : "0"}${entry.judge === "agent" ? " · 🤖" : ""}`),
      );
      list.append(row);
    });
  }

  function render() {
    updateConfig(typeof currentRoomState === "undefined" ? null : currentRoomState);
    renderStatus();
    renderRow();
    renderFlip();
    renderClaim();
    renderVote();
    renderResult();
    renderScoreboard();
    renderHistory();
  }

  function clearSelection() {
    selection = [];
    id("Feedback").dataset.error = "";
    id("Feedback").textContent = "";
  }

  function send(type, extra = {}) {
    if (!view || !can(type)) return;
    pending = true;
    id("Feedback").dataset.error = "";
    render();
    sendAction({ type, game_token: view.game_token, window_id: view.window_id, ...extra });
  }

  function submitClaim() {
    const phrase = phraseText();
    if (!checkPhrase(phrase).ok) return;
    send("claim", { phrase });
  }

  function hideTip() {
    clearTimeout(tipTimer);
    id("Tooltip").hidden = true;
  }

  const INTERACTIVE_SELECTOR = "button, a, input, select, textarea, label, [role='button']";

  // Interactive elements explain themselves when used, so they never raise a
  // floating tip; only the surrounding static labels do.
  function tipAnchor(target) {
    if (!target || typeof target.closest !== "function") return null;
    if (target.closest(INTERACTIVE_SELECTOR)) return null;
    const anchor = target.closest("[data-dw-tip]");
    return anchor && !anchor.matches(INTERACTIVE_SELECTOR) ? anchor : null;
  }

  function showTip(target) {
    hideTip();
    if (!target?.dataset.dwTip) return;
    const tip = id("Tooltip");
    tip.textContent = target.dataset.dwTip;
    tip.hidden = false;
    const rect = target.getBoundingClientRect();
    const margin = 12;
    const left = Math.max(margin, Math.min(innerWidth - tip.offsetWidth - margin, rect.left));
    const coversControl = (top) => {
      const right = left + tip.offsetWidth;
      const bottom = top + tip.offsetHeight;
      return [...panel.querySelectorAll("button")].some((button) => {
        if (button.contains(target)) return false;
        const other = button.getBoundingClientRect();
        if (!other.width || !other.height) return false;
        return left < other.right && right > other.left && top < other.bottom && bottom > other.top;
      });
    };
    // Prefer below the anchor, then above, then the viewport edge. A tip that
    // would still land on a button is dropped instead of covering it.
    const candidates = [
      rect.bottom + 8,
      rect.top - tip.offsetHeight - 8,
      Math.max(margin, innerHeight - tip.offsetHeight - margin),
    ];
    const top = candidates.find((value) => value >= margin && !coversControl(value));
    if (top == null) {
      tip.hidden = true;
      return;
    }
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
    tipTimer = setTimeout(hideTip, 3000);
  }

  id("Row").addEventListener("click", (event) => {
    const button = event.target.closest(".dare-words-card");
    if (!button || !can("claim")) return;
    const cardId = Number(button.dataset.cardId);
    const index = selection.indexOf(cardId);
    const feedback = id("Feedback");
    feedback.dataset.error = "";
    if (index >= 0) {
      selection.splice(index, 1);
    } else if (cardById(cardId)) {
      if (selection.length >= maxChars()) {
        feedback.classList.remove("is-ok");
        feedback.textContent = `最多 ${maxChars()} 个字。`;
        return;
      }
      selection.push(cardId);
    }
    renderRow();
    renderClaim();
  });

  id("Phrase").addEventListener("click", (event) => {
    const pick = event.target.closest(".dare-words-pick");
    if (!pick || !can("claim")) return;
    const index = selection.indexOf(Number(pick.dataset.cardId));
    if (index < 0) return;
    selection.splice(index, 1);
    id("Feedback").dataset.error = "";
    renderRow();
    renderClaim();
  });
  id("FlipBtn").addEventListener("click", () => send("flip"));
  id("FinishBtn").addEventListener("click", () => send("finish_game"));
  id("ClaimBtn").addEventListener("click", submitClaim);
  id("AcceptBtn").addEventListener("click", () => send("vote", { accept: true }));
  id("RejectBtn").addEventListener("click", () => send("vote", { accept: false }));
  id("NextBtn").addEventListener("click", () => send(view?.phase === "game_over" ? "play_again" : "next_round"));
  [id("DeckSelect"), id("MinCharsSelect")].forEach((select) => {
    select.addEventListener("change", () => {
      if (typeof updateRoomActionButtons === "function") updateRoomActionButtons();
    });
  });
  id("JudgeSelect")?.addEventListener("change", () => {
    if (typeof updateRoomActionButtons === "function") updateRoomActionButtons();
    syncJudgeAgent();
  });
  id("JudgeSettingsBtn")?.addEventListener("click", () => window.obgRoomAgent?.openSettings?.());

  panel.addEventListener("click", (event) => {
    if (event.target.closest("button, label, summary, details, a")) return;
    if (!selection.length) return;
    clearSelection();
    renderRow();
    renderClaim();
  });

  panel.addEventListener("pointerover", (event) => {
    if (event.pointerType === "mouse") showTip(tipAnchor(event.target));
  });
  panel.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse") return;
    touchTipGesture = {
      pointerId: event.pointerId, x: event.clientX, y: event.clientY,
      target: tipAnchor(event.target), started: performance.now(), moved: false,
    };
    hideTip();
  });
  document.addEventListener("pointermove", (event) => {
    if (touchTipGesture?.pointerId === event.pointerId
        && Math.hypot(event.clientX - touchTipGesture.x, event.clientY - touchTipGesture.y) > 8) {
      touchTipGesture.moved = true;
    }
  });
  document.addEventListener("pointerup", (event) => {
    const gesture = touchTipGesture;
    touchTipGesture = null;
    if (event.pointerType === "mouse" || !gesture || gesture.pointerId !== event.pointerId) return;
    const moved = Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y);
    if (!gesture.moved && moved <= 8 && performance.now() - gesture.started <= 600
        && gesture.target && gesture.target === tipAnchor(event.target)) {
      showTip(gesture.target);
    }
  });
  document.addEventListener("pointercancel", () => { touchTipGesture = null; });
  panel.addEventListener("pointerout", (event) => { if (event.pointerType === "mouse") hideTip(); });
  panel.addEventListener("focusin", (event) => { if (!touchTipGesture) showTip(tipAnchor(event.target)); });
  panel.addEventListener("focusout", hideTip);
  document.addEventListener("scroll", () => {
    if (touchTipGesture) touchTipGesture.moved = true;
    hideTip();
  }, true);
  window.getDareWordsConfig = () => ({
    deck_size: ["short", "full", "extended", "endless"].includes(id("DeckSelect").value) ? id("DeckSelect").value : "full",
    min_chars: selectedMinChars(),
    judge_mode: selectedJudgeMode(),
  });
  window.obgOnAgentSettingsChanged = () => {
    if (selectedJudgeMode() === "agent") syncJudgeAgent();
    else renderJudgeHint();
  };
  window.renderDareWordsGameState = (data) => {
    if (!active()) return;
    if (data?.game_type && data.game_type !== GAME_ID) return;
    if (data?.room_id && data.room_id !== currentRoomState?.room_id) return;
    const next = data?.view || data;
    if (!next || (next.game_id && next.game_id !== GAME_ID)) return;
    const previousPhase = view?.phase;
    view = next;
    pending = false;
    if (previousPhase !== view.phase) clearSelection();
    selection = selection.filter((cardId) => Boolean(cardById(cardId)));
    render();
  };
  window.showDareWordsHeaderActions = (visible) => {
    id("HeaderActions").style.display = visible ? "flex" : "none";
    if (!visible) {
      view = null;
      pending = false;
      clearSelection();
    }
    render();
  };

  function syncRoom(state) {
    if (state?.game_type !== GAME_ID) {
      activeRoom = null;
      updateConfig(state);
      view = null;
      clearSelection();
      render();
      return;
    }
    if (state.room_id !== activeRoom || state.status === "lobby") {
      view = null;
      clearSelection();
    }
    activeRoom = state.room_id;
    updateConfig(state);
    render();
  }

  function initialize() {
    socket.on("room:state", syncRoom);
    socket.on("system:error", (error) => {
      if (!active() || !pending) return;
      pending = false;
      const message = typeof error === "string" ? error : error?.message || "操作失败，请重试。";
      const feedback = id("Feedback");
      feedback.dataset.error = "1";
      feedback.classList.remove("is-ok");
      feedback.textContent = message;
      render();
    });
    socket.on("disconnect", () => { pending = false; if (active()) render(); });
    socket.on("connect", () => { if (active()) render(); });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === GAME_ID) {
      window.renderDareWordsGameState(lastGameStatePayload);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize, { once: true });
  else initialize();
})();
