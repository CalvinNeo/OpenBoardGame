(() => {
  "use strict";

  const GAME_ID = "avalon";
  const panel = document.getElementById("avalonPanel");
  const surface = document.getElementById("avalonSurface");
  const header = document.getElementById("avalonHeaderActions");
  const hintButton = document.getElementById("avalonHintBtn");
  const helpButton = document.getElementById("avalonHelpBtn");
  const explainButton = document.getElementById("avalonExplainBtn");
  const tooltip = document.getElementById("avalonTooltip");
  if (!panel || !surface) return;

  const ESCAPES = {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"};
  const escape = value => String(value ?? "").replace(/[&<>"']/g, ch => ESCAPES[ch]);
  const helpLang = () => (typeof window.obgHelpLang === "function" ? window.obgHelpLang() : "zh");
  const logText = entry => (helpLang() === "en" && entry?.en ? entry.en : (entry?.zh || ""));

  const phases = {
    setup: "牌局设置", night: "确认身份", propose: "领袖组队", team_vote: "组队投票",
    team_vote_review: "投票复核", quest: "执行任务", quest_review: "任务复核",
    lady: "湖中女神", assassination: "刺杀梅林", final_review: "终局揭晓", game_over: "牌局结束"
  };
  const steps = [
    ["setup", "设置"], ["night", "身份"], ["propose", "组队"], ["team_vote", "投票"],
    ["quest", "任务"], ["lady", "湖中女神"], ["assassination", "刺杀"], ["final_review", "终局"]
  ];
  const stepFor = {team_vote_review: "team_vote", quest_review: "quest", game_over: "final_review"};
  const roleText = {
    merlin: "梅林：知道除莫德雷德外的所有邪恶玩家。必须隐藏自己，否则好人三次成功后会被刺客指认。",
    percival: "派西维尔：看到梅林和莫甘娜，却分不清谁是谁。你的任务是保护真正的梅林。",
    servant: "亚瑟的忠诚侍从：只知道自己是好人，靠讨论和投票找出邪恶玩家。",
    assassin: "刺客：邪恶阵营的最后一击。好人三次任务成功后，从好人中指认梅林。",
    morgana: "莫甘娜：出现在派西维尔的视野里冒充梅林，替真正的梅林挡刀。",
    mordred: "莫德雷德：梅林看不到你，但邪恶队友能看到你。",
    oberon: "奥伯伦：你不认识队友，队友也不认识你。",
    minion: "莫德雷德的爪牙：与邪恶队友互认，配合让任务失败并找出梅林。"
  };
  const winReasons = {
    three_fails: "三次任务失败",
    rejections: "同一轮连续五次否决组队",
    assassination: "刺客指认梅林成功",
    three_successes: "三次任务成功且梅林未被指认"
  };
  const optionalRoles = [
    ["percival", "看到梅林与莫甘娜"],
    ["morgana", "在派西维尔眼中冒充梅林"],
    ["mordred", "梅林看不到他"],
    ["oberon", "不认识队友也不被队友认识"]
  ];

  const helpConfig = {
    gameId: GAME_ID,
    title: {zh: "阿瓦隆 · 真人牌桌", en: "The Resistance: Avalon · Human table"},
    basic: {
      win: {
        zh: "好人完成三次任务获胜。邪恶让三次任务失败、在同一轮连续五次否决组队，或在好人三次成功后由刺客指认出梅林，邪恶获胜。",
        en: "Good wins by completing three quests. Evil wins by failing three quests, by five rejected proposals within one quest, or by the Assassin naming Merlin after three good quests."
      },
      turn: {
        zh: "领袖秘密点选任务队伍，全员对队伍投同意或反对。通过后队伍成员秘密打出成功或失败牌，只公开失败牌的数量。",
        en: "The leader privately picks a team and everyone votes approve or reject. Once approved, team members secretly play success or fail, and only the number of fail cards is revealed."
      },
      key: {
        zh: "系统只负责发牌、夜晚信息、流程推进和规则校验，不提供发言。请线下或用外部语音讨论。票型在全员提交后才公开，任务牌永远不公开是谁打的。",
        en: "The system only deals roles, delivers night information, advances the flow and enforces rules. Speak in person or over external voice chat. Ballots are revealed after everyone submits, and quest cards never show who played them."
      }
    },
    sections: [
      {id: "roles", label: {zh: "角色与夜晚信息", en: "Roles and night info"}, html: {
        zh: "<p>好人阵营：梅林(🔮)知道除莫德雷德以外的所有邪恶玩家，必须隐藏自己。派西维尔(⚜️)看到梅林和莫甘娜，没有莫甘娜时只看到梅林。亚瑟的忠诚侍从(⚔️)只知道自己是好人。</p><p>邪恶阵营：刺客(🔪)负责最后的刺杀。莫甘娜(🐍)出现在派西维尔的视野里冒充梅林。莫德雷德(👑)不会被梅林看到。奥伯伦(👻)不认识队友，队友也不认识他。莫德雷德的爪牙(😈)与其他邪恶角色互认队友，但不知道彼此的具体角色。</p><p>梅林与刺客必定在场。可选角色各自替换同阵营的一个普通席位，由 1 号位在发牌前决定，发牌后不能更改。5 人局启用派西维尔时必须同时启用莫甘娜或莫德雷德。</p>",
        en: "<p>Good side: Merlin (🔮) knows every evil player except Mordred and must stay hidden. Percival (⚜️) sees Merlin and Morgana without knowing which is which, or only Merlin when Morgana is absent. Loyal Servants of Arthur (⚔️) know only that they are good.</p><p>Evil side: the Assassin (🔪) makes the final strike. Morgana (🐍) appears to Percival as a fake Merlin. Mordred (👑) is hidden from Merlin. Oberon (👻) does not know the other evil players and they do not know him. Minions of Mordred (😈) recognise their teammates but not their exact roles.</p><p>Merlin and the Assassin are always in play. Each optional role replaces one ordinary seat on its side and is chosen by seat 1 before dealing. Roles are locked after dealing. With five players, Percival requires Morgana or Mordred.</p>"}},
      {id: "flow", label: {zh: "流程与人数", en: "Flow and player counts"}, html: {
        zh: "<p>5 到 10 人入座后由 1 号位发牌。邪恶席位：5 人 2 个、6 人 2 个、7 人 3 个、8 人 3 个、9 人 3 个、10 人 4 个。</p><p>五次任务的队伍人数：5 人局 2/3/2/3/3，6 人局 2/3/4/3/4，7 人局 2/3/3/4/4，8 到 10 人局 3/4/4/5/5。只有 7 人以上第 4 次任务需要两张失败牌才算失败，其余任务一张失败牌即失败。</p><p>组队投票严格过半才算通过，平票否决。同一轮第 5 次组队仍被否决，邪恶阵营立即获胜。好人不能打出失败牌。</p><p>湖中女神(🌊)开启后，首任领袖的前一座位持有。第 2、3、4 次任务结束后，持有者查验一人的阵营，结果只有本人可见，随后持有权交给被查验者。担任过湖中女神的人不能再被查验。</p><p>三次任务成功后进入刺杀阶段，刺客从好人中指认梅林。刺中则邪恶获胜，刺错则好人获胜。</p><p>组队投票结果和任务结果都会暂停复核，全员点击 Next Round 后继续。终局公开全部身份，全员确认后牌局才正式结束。</p>",
        en: "<p>Seat 1 deals once 5 to 10 players are seated. Evil seats: two at 5 and 6 players, three at 7 to 9 players, four at 10 players.</p><p>Team sizes for the five quests: 2/3/2/3/3 at 5 players, 2/3/4/3/4 at 6, 2/3/3/4/4 at 7 and 3/4/4/5/5 at 8 to 10. Only quest 4 with seven or more players needs two fail cards to fail. Every other quest fails on a single fail card.</p><p>A team needs a strict majority of approvals, and a tie rejects it. A fifth rejected proposal within one quest hands the game to Evil. Good players may not play a fail card.</p><p>When the Lady of the Lake (🌊) is enabled, the seat before the first leader holds it. After quests 2, 3 and 4 the holder inspects one player's loyalty privately and then passes the token to that player. Anyone who has held the token cannot be inspected.</p><p>After three successful quests the Assassin names Merlin among the good players. A correct guess wins for Evil, a wrong one wins for Good.</p><p>Proposal votes and quest results pause for review until everyone presses Next Round. All roles are revealed at the end and the game closes only after everyone confirms.</p>"}},
      {id: "privacy", label: {zh: "隐私与范围", en: "Privacy and scope"}, html: {
        zh: "<p>身份默认遮盖，点击 Reveal 暂时显示，按 Hide、切换阶段或离开页面后重新遮盖。夜晚信息只发给对应的角色本人。</p><p>组队投票只公开谁已经提交，全员提交后才公开票型。任务阶段只公开失败牌的数量，不公开谁打了成功或失败。湖中女神的查验结果只写入持有者的私密记录，公开日志只记录谁查验了谁。</p><p>断线请用 Reconnect。系统不会替真人超时发言、投票或推进。本版不含内置语音，也不识别或裁决玩家的发言内容。</p><p>机器人只用于调试，不参与讨论或推理。机器人按座次选前几个座位组队，一律投同意，邪恶打失败、好人打成功，湖中女神和刺杀选择第一个合法目标。</p>",
        en: "<p>Roles are covered by default. Reveal shows your information until Hide, a phase change or leaving the page. Night information goes only to the role that may know it.</p><p>Proposal voting shows only who has submitted until everyone has voted, then the ballots are revealed. Quests reveal only the number of fail cards and never who played success or fail. Lady of the Lake results stay in the holder's private record while the public log records only who inspected whom.</p><p>Use Reconnect after a disconnection. The system never speaks, votes or advances on a human's behalf. There is no built-in voice and the system does not interpret or judge speech.</p><p>Bots are for debugging only, without discussion or deduction. They pick the next seats in order for a team, always approve, play fail for Evil and success for Good, and choose the first legal target for the Lady of the Lake and the assassination.</p>"}}
    ]
  };
  const help = typeof window.obgCreateHelp === "function" ? window.obgCreateHelp(helpConfig) : null;

  const explanations = {
    table: {zh: "真人阿瓦隆牌桌。系统是裁判，只负责发牌、夜晚信息、流程推进和规则校验，不替玩家发言或推理。", en: "A human Avalon table. The system is the referee: it deals roles, delivers night information, advances the flow and enforces rules, and never speaks or reasons for players."},
    phase: {zh: "当前所处阶段。阶段切换时你的私密面板会自动遮盖，避免旁人看到。", en: "The current phase. Your private panel is covered again whenever the phase changes so onlookers see nothing."},
    quest: {zh: "五次任务的人数、所需失败牌数和结果，以及当前比分。", en: "Team size, fail cards needed and result for each quest, plus the current score."},
    seat: {zh: "座位显示公开状态，例如领袖、任务队伍、湖中女神和是否已确认或已投票。身份在终局前不会公开。", en: "Seats show public status such as leader, quest team, Lady of the Lake and whether a player has confirmed or voted. Roles stay hidden until the end."},
    identity: {zh: "只在你的屏幕显示身份、夜晚信息和湖中女神查验记录。Reveal 后请注意旁人，切换阶段时自动遮盖。", en: "Your role, night information and Lady of the Lake results, visible only on your screen. Beware of onlookers after Reveal. A phase change covers them again."},
    action: {zh: "只提交当前阶段允许的操作。服务器会校验身份、队伍人数、目标、重复提交和过期请求。", en: "Submit only an action allowed in the current phase. The server validates identity, team size, targets, duplicates and stale requests."},
    ballot: {zh: "组队票和任务牌都是秘密提交。组队票在全员提交后公开票型，任务牌只公开失败牌数量。", en: "Team ballots and quest cards are submitted in secret. Ballots are revealed after everyone submits, while quests reveal only the number of fail cards."},
    review: {zh: "结果复核。所有席位都点击 Next Round 后才继续，不自动跳过离线玩家。终局需要全员确认。", en: "Review the result. Every seat must press Next Round before the game continues, and offline players are never skipped. The end requires everyone's confirmation."},
    setup: {zh: "1 号位选择可选角色和湖中女神，然后私密发牌。可选角色各自替换同阵营的一个普通席位，梅林与刺客必定在场。发牌后配置锁定。", en: "Seat 1 chooses the optional roles and the Lady of the Lake, then deals in secret. Each optional role replaces an ordinary seat on its side, and Merlin and the Assassin are always in play. The setup locks after dealing."},
    lady: {zh: "湖中女神持有者查验一名从未担任过湖中女神的玩家。结果只写入持有者的私密记录，随后持有权交给被查验者。", en: "The holder inspects one player who has never held the Lady of the Lake. The result is private to the holder, who then passes the token to the inspected player."},
    history: {zh: "只记录公开事件，包括发牌、组队、票型、任务结果和湖中女神的交接。隐藏身份和任务牌内容不进入公开记录。", en: "Only public events are recorded: deals, proposals, ballots, quest results and the Lady of the Lake handover. Hidden roles and quest card contents never appear here."}
  };
  const explain = typeof window.obgCreateExplain === "function" ? window.obgCreateExplain({
    gameId: GAME_ID, attribute: "data-avalon-explain", root: () => panel, button: explainButton,
    bypass: ["#avalonHintBtn", "#avalonHelpBtn", "#avalonExplainBtn"],
    explanations: explanations
  }) : null;

  let view = null;
  let signature = null;
  let pending = false;
  let pendingTimer = null;
  let revealed = false;
  let teamDraft = [];
  let targetDraft = null;
  let setupDraft = null;
  let historyOpen = false;
  let tipTimer = null;
  let hintWidget = null;

  const can = type => !!view && view.legal_actions.includes(type);
  const player = id => view?.players.find(entry => entry.player_id === id) || null;
  const name = id => player(id)?.name || "—";
  const names = ids => (ids || []).map(name).join("、");
  const connected = () => typeof socket === "undefined" || !!socket.connected;
  const enabled = () => !pending && connected();
  const questNo = () => Math.min((view?.quest_index || 0) + 1, 5);
  const teamSize = () => view?.quest_sizes?.[Math.min(view?.quest_index || 0, 4)] || 0;
  const roleName = role => {
    const info = view?.role_info?.[role];
    return info ? (info.icon + " " + info.name).trim() : "身份保密";
  };
  const teammates = () => new Set((view?.own?.night_info || []).filter(item => item.kind === "teammate").map(item => item.player_id));

  function button(text, action, options) {
    const opts = options || {};
    const disabled = !!opts.disabled || (!opts.always && !enabled());
    return '<button type="button" class="av-btn' + (opts.primary ? " av-primary" : "") + (opts.danger ? " av-danger" : "") + '" data-av-action="' + action + '" data-avalon-explain="' + (opts.key || "action") + '"' + (disabled ? " disabled" : "") + ">" + escape(text) + "</button>";
  }

  function hideTip() {
    clearTimeout(tipTimer);
    if (tooltip) tooltip.hidden = true;
  }

  function clearState() {
    view = null;
    signature = null;
    setupDraft = null;
    teamDraft = [];
    targetDraft = null;
    revealed = false;
    pending = false;
    clearTimeout(pendingTimer);
    hideTip();
    explain?.exit();
    document.body.classList.remove("av-needs-action");
    surface.innerHTML = "<p>Waiting to start</p>";
  }

  function syncExplanations() {
    if (!view) return;
    const need = view.fails_required;
    explanations.quest = {
      zh: "五次任务的人数和结果。当前是第 " + questNo() + " 次任务，需要 " + teamSize() + " 人，" + (need > 1 ? "两张失败牌才算失败" : "一张失败牌就算失败") + "。好人已完成 " + view.successes + " 次，邪恶已完成 " + view.fails + " 次。同一轮连续 5 次组队被否决时邪恶直接获胜。",
      en: "Team size and result for each quest. Quest " + questNo() + " needs " + teamSize() + " players and " + (need > 1 ? "two fail cards to fail" : "one fail card to fail") + ". Good has " + view.successes + " quests, Evil has " + view.fails + ". Five rejected proposals in one quest hand the game to Evil."
    };
    const hidden = {
      zh: "座位显示公开状态，例如领袖、任务队伍、湖中女神和是否已确认或已投票。身份在终局前不会公开。",
      en: "Seats show public status such as leader, quest team, Lady of the Lake and whether a player has confirmed or voted. Roles stay hidden until the end."
    };
    if (can("propose")) explanations.seat = {zh: "你是本轮领袖。点击座位选入或移出队伍，选满 " + teamSize() + " 人后在下方提交。", en: "You are the leader. Click seats to add or remove them and submit below once " + teamSize() + " are selected."};
    else if (can("lady")) explanations.seat = {zh: "你是湖中女神。点击一名从未担任过湖中女神的座位，在座位上确认查验。", en: "You hold the Lady of the Lake. Click a seat that has never held it and confirm on the seat."};
    else if (can("assassinate")) explanations.seat = {zh: "你是刺客。点击一名好人座位，在座位上确认指认梅林。", en: "You are the Assassin. Click a good seat and confirm the strike on the seat."};
    else explanations.seat = hidden;
  }

  function renderSteps() {
    const active = stepFor[view.phase] || view.phase;
    return '<div class="av-phase" data-avalon-explain="phase">' + steps.filter(([id]) => id !== "lady" || view.lady_enabled).map(([id, label]) => '<span' + (id === active ? ' class="av-active"' : "") + ">" + escape(label) + "</span>").join("") + "</div>";
  }

  function renderQuests() {
    const current = view.quest_index + 1;
    const cards = view.quest_plan.map(plan => {
      const record = view.history.find(item => item.quest === plan.quest);
      const running = !view.winning_team && plan.quest === current;
      const cls = record ? (record.result === "success" ? " av-ok" : " av-fail") : (running ? " av-current" : "");
      const status = record ? (record.result === "success" ? "成功" : "失败") : (running ? "进行中" : "待定");
      const tip = record ? "第 " + plan.quest + " 次任务：" + names(record.team) + "，" + record.fails + " 张失败牌" : "第 " + plan.quest + " 次任务需要 " + plan.size + " 人";
      return '<div class="av-quest' + cls + '" data-av-tip="' + escape(tip) + '"><span class="av-quest-no">' + plan.quest + "</span><strong>" + plan.size + " 人</strong>"
        + (plan.fails_required > 1 ? "<small>2 张失败</small>" : "") + '<span class="av-quest-status">' + status + "</span></div>";
    }).join("");
    const pips = [0, 1, 2, 3, 4].map(index => '<span class="av-pip' + (index < view.vote_track ? " av-pip-on" : "") + '"></span>').join("");
    return '<section class="av-quests" data-avalon-explain="quest"><div class="av-quest-row">' + cards + '</div><div class="av-score"><span>任务比分</span>'
      + '<strong class="av-good">好人 ' + view.successes + '</strong><strong class="av-evil">邪恶 ' + view.fails + '</strong>'
      + '<span class="av-track">本轮否决 ' + pips + " " + view.vote_track + "/5</span></div></section>";
  }

  function seatSelectable(entry) {
    if (!view || !enabled()) return false;
    if (can("propose")) return true;
    if (can("lady")) return entry.player_id !== view.you && !view.lady_history.includes(entry.player_id);
    if (can("assassinate")) return entry.player_id !== view.you && !teammates().has(entry.player_id);
    return false;
  }

  function seatStatus(entry) {
    switch (view.phase) {
      case "setup": return entry.player_id === view.dealer ? "发牌者" : "";
      case "night": return entry.ready ? "已确认身份" : "待确认身份";
      case "propose": return entry.leader ? "当前领袖" : "";
      case "team_vote": return entry.voted ? "已投票" : "待投票";
      case "quest": return entry.on_team ? (entry.submitted ? "已出牌" : "待出牌") : "不在队伍";
      case "team_vote_review":
      case "quest_review":
      case "final_review": return entry.ready ? "已确认" : "待确认";
      case "lady": return entry.player_id === view.lady_holder ? "持有湖中女神" : (view.lady_history.includes(entry.player_id) ? "已担任过" : "");
      default: return "";
    }
  }

  function renderSeats() {
    const teamMode = ["team_vote", "quest", "team_vote_review"].includes(view.phase);
    const cards = view.players.map(entry => {
      const selected = (can("propose") && teamDraft.includes(entry.player_id)) || targetDraft === entry.player_id;
      const badges = [];
      if (entry.player_id === view.you) badges.push("你");
      if (entry.leader) badges.push("领袖");
      if (teamMode && entry.on_team) badges.push("队伍");
      if (view.lady_enabled && entry.lady) badges.push("湖中女神");
      const role = entry.role ? roleName(entry.role) : "";
      const confirm = targetDraft === entry.player_id && (can("lady") || can("assassinate"))
        ? '<div class="av-seat-confirm">' + button(can("lady") ? "确认查验" : "确认刺杀", "confirm-target", {primary: true, key: "lady"}) + button("Cancel", "cancel-target") + "</div>"
        : "";
      return '<div class="av-seat-slot"><button type="button" class="av-seat' + (entry.leader ? " av-leader" : "") + (teamMode && entry.on_team ? " av-on-team" : "") + (selected ? " av-selected" : "") + '" data-av-player="' + escape(entry.player_id) + '" data-avalon-explain="seat" aria-pressed="' + selected + '"' + (seatSelectable(entry) ? "" : " disabled") + ">"
        + '<span class="av-seat-no">' + String(entry.seat).padStart(2, "0") + "</span>"
        + "<strong>" + escape(entry.name) + "</strong>"
        + (badges.length ? '<span class="av-badges">' + badges.map(badge => '<span class="av-badge">' + escape(badge) + "</span>").join("") + "</span>" : "")
        + (role ? '<small class="av-seat-role">' + escape(role) + "</small>" : "")
        + '<small class="av-seat-status">' + escape(seatStatus(entry)) + "</small></button>" + confirm + "</div>";
    }).join("");
    return '<div class="av-caption">座位 · ' + view.players.length + " 人 · 邪恶席位 " + view.evil_count + '</div><div class="av-seats">' + cards + "</div>";
  }

  function prompt() {
    const total = view.players.length;
    switch (view.phase) {
      case "night":
        return can("ready") ? "查看自己的身份和夜晚信息后点击 Ready，全部确认后开始第一次组队。" : "等待其他玩家确认身份（" + view.ready.length + "/" + total + "）。";
      case "propose":
        return can("propose") ? "你是本轮领袖。请点选 " + teamSize() + " 名队员，再提交队伍。" : "等待领袖 " + name(view.leader) + " 提名 " + teamSize() + " 人队伍。";
      case "team_vote":
        return can("vote") ? "对领袖 " + name(view.leader) + " 的队伍（" + names(view.proposal) + "）投同意或反对。" : "你已投票，等待全员提交后公开票型（" + view.submitted.length + "/" + total + "）。";
      case "team_vote_review":
        return (view.last_vote.approved ? "队伍通过。" : "队伍被否决（本轮 " + view.vote_track + "/5）。") + "请复核票型，全员点击 Next Round 后继续。";
      case "quest":
        return can("quest") ? "秘密打出一张任务牌。系统只公开失败牌数量，不公开谁打了什么。" : (view.submitted.includes(view.you) ? "你已出牌，等待队伍其他成员（" + view.submitted.length + "/" + view.proposal.length + "）。" : "任务队伍（" + names(view.proposal) + "）正在秘密出牌。");
      case "quest_review":
        return "第 " + view.last_quest.quest + " 次任务" + (view.last_quest.result === "success" ? "成功" : "失败") + "（失败牌 " + view.last_quest.fails + " 张）。全员点击 Next Round 后继续。";
      case "lady":
        return can("lady") ? "你是湖中女神。请选择一名从未担任过湖中女神的玩家查验阵营，结果只有你可见。" : "等待湖中女神 " + name(view.lady_holder) + " 查验一名玩家的阵营。";
      case "assassination":
        return can("assassinate") ? "你是刺客。请从好人中指认梅林，指认结果立即决定胜负。" : "邪恶阵营获得一次刺杀机会，正在指认梅林。";
      case "final_review":
        return "身份已全部公开。请所有人确认终局结果后再离开。";
      case "game_over":
        return "牌局已结束。";
      default:
        return "";
    }
  }

  function renderControls() {
    const total = view.players.length;
    let html = "";
    if (can("ready")) html += button("Ready · 确认身份", "ready", {primary: true});
    if (can("propose")) html += button("Propose Team · " + teamDraft.length + "/" + teamSize(), "propose", {primary: true, disabled: teamDraft.length !== teamSize()});
    if (can("vote")) html += button("Approve · 同意", "approve", {primary: true, key: "ballot"}) + button("Reject · 反对", "reject", {key: "ballot"});
    if (can("quest")) {
      const good = view.own?.team === "good";
      html += button("Success · 成功", "success", {primary: true, key: "ballot"}) + button("Fail · 失败", "fail", {danger: true, disabled: good, key: "ballot"});
      if (good) html += '<span class="av-note">好人只能打出成功牌。</span>';
    }
    if (can("next_round")) html += button("Next Round · " + view.ready.length + "/" + total, "next_round", {primary: true, key: "review"});
    if (can("confirm_end")) html += button("Confirm result · " + view.ready.length + "/" + total, "confirm_end", {primary: true, key: "review"});
    return html ? '<div class="av-controls" data-avalon-explain="action">' + html + "</div>" : "";
  }

  function renderResult() {
    if (!view.winning_team) return "";
    return '<div class="av-result av-' + view.winning_team + '" data-avalon-explain="review"><strong>' + (view.winning_team === "good" ? "好人阵营获胜" : "邪恶阵营获胜") + "</strong><span>" + escape(winReasons[view.win_reason] || "") + "</span></div>";
  }

  function nightLines() {
    const info = view.own.night_info || [];
    const lines = [];
    const evil = info.filter(item => item.kind === "evil").map(item => item.player_id);
    const mates = info.filter(item => item.kind === "teammate").map(item => item.player_id);
    const candidates = info.filter(item => item.kind === "merlin_candidate").map(item => item.player_id);
    if (evil.length) lines.push("你看到的邪恶玩家：" + names(evil) + "（莫德雷德不会出现在这里）。");
    if (candidates.length) lines.push("以下玩家之一是梅林：" + names(candidates) + "。");
    if (mates.length) lines.push("你的邪恶队友：" + names(mates) + "。");
    if (!lines.length) {
      if (view.own.role === "oberon") lines.push("你是奥伯伦：你不认识队友，队友也不认识你。");
      else if (view.own.team === "evil") lines.push("没有你能看到的队友（奥伯伦不与队友互认）。");
      else lines.push("你没有夜晚信息，靠讨论和投票判断。");
    }
    return lines;
  }

  function composition() {
    return Object.entries(view.role_counts).filter(([, count]) => count).map(([role, count]) => roleName(role) + " ×" + count).join(" · ");
  }

  function renderPrivate() {
    if (!view.own?.role) return "";
    const own = view.own;
    let content = "<p>身份与夜晚信息已遮盖。</p>";
    if (revealed) {
      const lady = (own.lady_results || []).map(record => "<li>第 " + record.quest + " 次任务后查验 " + escape(name(record.target)) + "：" + (record.team === "evil" ? "邪恶" : "好人") + "</li>").join("");
      content = '<h4 class="av-role" data-av-tip="' + escape(roleText[own.role]) + '">' + escape(roleName(own.role)) + "</h4><p>" + escape(roleText[own.role]) + "</p>"
        + nightLines().map(line => "<p>" + escape(line) + "</p>").join("")
        + (lady ? '<ul class="av-lady-list" data-avalon-explain="lady">' + lady + "</ul>" : "");
    }
    return '<aside class="av-private"><div class="av-caption">PRIVATE · ONLY YOU</div><div data-avalon-explain="identity">' + content + "</div>"
      + button(revealed ? "Hide" : "Reveal", "reveal", {key: "identity", always: true})
      + '<div class="av-rules"><div class="av-caption">TABLE RULES</div><p>' + escape(composition()) + "</p><p>" + (view.lady_enabled ? "湖中女神：已启用" : "湖中女神：未启用") + "</p></div></aside>";
  }

  function renderHistory() {
    const votes = view.vote_history.map(record => "<li>任务 " + record.quest + " 第 " + record.attempt + " 次组队（" + escape(names(record.team)) + "）："
      + view.players.map(entry => escape(entry.name) + (record.ballots[entry.player_id] === "approve" ? " 同意" : " 反对")).join("，")
      + (record.approved ? "，通过" : "，否决") + "</li>").join("");
    return '<details class="av-history" data-avalon-explain="history"' + (historyOpen ? " open" : "") + '><summary>Public Log · 公开记录 ' + (view.log.length + view.vote_history.length) + '</summary><ol class="av-records">'
      + view.log.map(entry => "<li>" + escape(logText(entry)) + "</li>").join("") + votes + "</ol></details>";
  }

  function setupProblem() {
    if (!setupDraft) return "";
    const optionalEvil = ["morgana", "mordred", "oberon"].filter(role => setupDraft.roles[role]).length;
    if (optionalEvil > view.evil_count - 1) return "邪恶可选角色过多：" + view.players.length + " 人局只有 " + view.evil_count + " 个邪恶席位（含刺客）。";
    if (view.players.length === 5 && setupDraft.roles.percival && !(setupDraft.roles.morgana || setupDraft.roles.mordred)) return "5 人局启用派西维尔时必须同时启用莫甘娜或莫德雷德。";
    return "";
  }

  function deckPreview() {
    const goodTotal = view.players.length - view.evil_count;
    const good = ["merlin"];
    if (setupDraft.roles.percival) good.push("percival");
    while (good.length < goodTotal) good.push("servant");
    const evil = ["assassin"];
    ["morgana", "mordred", "oberon"].forEach(role => { if (setupDraft.roles[role]) evil.push(role); });
    const counts = {};
    good.concat(evil).forEach(role => { counts[role] = (counts[role] || 0) + 1; });
    return Object.entries(counts).map(([role, count]) => roleName(role) + " ×" + count).join(" · ");
  }

  function renderSetup() {
    const count = view.players.length;
    if (!setupDraft || setupDraft.count !== count) {
      const rec = view.recommended || {};
      setupDraft = {count, roles: {percival: !!rec.percival, morgana: !!rec.morgana, mordred: !!rec.mordred, oberon: !!rec.oberon}, lady: !!rec.lady};
    }
    const summary = count + " 人局 · 好人 " + (count - view.evil_count) + " · 邪恶 " + view.evil_count;
    if (!can("deal")) return '<div class="av-banner"><strong>等待 1 号位发牌</strong><p>' + summary + "。请准备好线下或外部语音。</p></div>";
    return '<div class="av-banner"><strong>组建你的牌局</strong><p>' + summary + " · 梅林与刺客必定在场</p></div>"
      + '<div class="av-config" data-avalon-explain="setup">'
      + optionalRoles.map(([role, note]) => '<label class="av-option"><input type="checkbox" data-av-role="' + role + '"' + (setupDraft.roles[role] ? " checked" : "") + '><span><strong>' + escape(roleName(role)) + "</strong><small>" + escape(note) + "</small></span></label>").join("")
      + '<label class="av-option"><input type="checkbox" data-av-lady="1"' + (setupDraft.lady ? " checked" : "") + '><span><strong>🌊 湖中女神</strong><small>第 2、3、4 次任务后可查验一人的阵营</small></span></label>'
      + '</div><p class="av-deck" data-avalon-explain="setup">牌组：' + escape(deckPreview()) + "</p>"
      + '<div class="av-controls">' + button("Deal Roles · 发牌", "deal", {primary: true, disabled: !!setupProblem(), key: "setup"}) + "</div>"
      + '<p class="av-error" role="status" id="avalonError"></p>';
  }

  function refreshSetupPreview() {
    const deck = surface.querySelector(".av-deck");
    if (deck) deck.textContent = "牌组：" + deckPreview();
    const problem = setupProblem();
    const deal = surface.querySelector('[data-av-action="deal"]');
    if (deal) deal.disabled = !!problem || !enabled();
    const error = document.getElementById("avalonError");
    if (error) error.textContent = problem;
  }

  function focusKey() {
    const active = document.activeElement;
    if (!active || !surface.contains(active)) return null;
    if (active.dataset.avPlayer) return {player: active.dataset.avPlayer};
    if (active.dataset.avAction) return {action: active.dataset.avAction};
    return null;
  }

  function restoreFocus(key) {
    if (!key) return;
    const selector = key.player ? '[data-av-player="' + CSS.escape(key.player) + '"]' : '[data-av-action="' + key.action + '"]';
    const node = surface.querySelector(selector);
    if (node && !node.disabled) node.focus({preventScroll: true});
  }

  function render() {
    if (!view) return;
    hideTip();
    const key = focusKey();
    const records = surface.querySelector(".av-records");
    const logScroll = records?.scrollTop || 0;
    syncExplanations();
    const head = '<div class="av-mast"><div><div class="av-eyebrow">THE RESISTANCE: AVALON · HUMAN TABLE</div><h3>' + escape(phases[view.phase] || view.phase) + '</h3></div><div class="av-crest" aria-hidden="true">⚔️</div></div>';
    const body = view.phase === "setup"
      ? renderSetup()
      : '<div class="av-layout"><section>' + renderQuests() + renderSeats()
        + '<div class="av-banner" aria-live="polite"><strong>' + escape(phases[view.phase]) + "</strong><p>" + escape(prompt()) + "</p></div>"
        + renderResult() + renderControls() + '<p class="av-error" role="status" id="avalonError"></p></section>' + renderPrivate() + "</div>";
    surface.innerHTML = head + renderSteps() + body + renderHistory();
    const newRecords = surface.querySelector(".av-records");
    if (newRecords) newRecords.scrollTop = logScroll;
    surface.querySelector(".av-history")?.addEventListener("toggle", event => { historyOpen = event.target.open; });
    if (view.phase === "setup") refreshSetupPreview();
    document.body.classList.toggle("av-needs-action", view.legal_actions.length > 0 && !pending);
    restoreFocus(key);
    explain?.refresh();
    hintWidget?.refresh();
  }

  function submit(fields) {
    if (!enabled() || !view) return;
    pending = true;
    clearTimeout(pendingTimer);
    sendAction({...fields, game_token: view.game_token, window_id: view.window_id});
    pendingTimer = setTimeout(() => { pending = false; render(); }, 6000);
    render();
  }

  function toggleSeat(playerId) {
    if (!enabled()) return;
    if (can("propose")) {
      if (teamDraft.includes(playerId)) teamDraft = teamDraft.filter(id => id !== playerId);
      else if (teamDraft.length < teamSize()) teamDraft.push(playerId);
      render();
      return;
    }
    const entry = player(playerId);
    if ((can("lady") || can("assassinate")) && entry && seatSelectable(entry)) {
      targetDraft = targetDraft === playerId ? null : playerId;
      render();
    }
  }

  surface.addEventListener("change", event => {
    if (!setupDraft) return;
    const role = event.target.dataset.avRole;
    if (role) { setupDraft.roles[role] = event.target.checked; refreshSetupPreview(); return; }
    if (event.target.dataset.avLady) setupDraft.lady = event.target.checked;
  });

  surface.addEventListener("click", event => {
    const seat = event.target.closest("[data-av-player]");
    if (seat && !seat.disabled) { toggleSeat(seat.dataset.avPlayer); return; }
    const action = event.target.closest("[data-av-action]")?.dataset.avAction;
    if (!action) {
      if (!event.target.closest("button,input,label,select,details,[data-av-tip]") && targetDraft) { targetDraft = null; render(); }
      return;
    }
    if (action === "reveal") { revealed = !revealed; render(); return; }
    if (action === "cancel-target") { targetDraft = null; render(); return; }
    if (!enabled()) return;
    if (action === "deal") { submit({type: "deal", roles: {...setupDraft.roles}, lady: setupDraft.lady}); return; }
    if (action === "propose") { submit({type: "propose", team: view.players.filter(entry => teamDraft.includes(entry.player_id)).map(entry => entry.player_id)}); return; }
    if (action === "approve" || action === "reject") { submit({type: "vote", choice: action}); return; }
    if (action === "success" || action === "fail") { submit({type: "quest", choice: action}); return; }
    if (action === "confirm-target") { submit({type: can("lady") ? "lady" : "assassinate", target: targetDraft}); return; }
    if (action === "ready" || action === "next_round" || action === "confirm_end") { submit({type: action}); }
  });

  function showTip(event) {
    const target = event.target.closest("[data-av-tip]");
    if (!target || event.target.closest("button") || !tooltip) return;
    clearTimeout(tipTimer);
    tooltip.textContent = target.dataset.avTip;
    tooltip.hidden = false;
    const box = target.getBoundingClientRect();
    const width = tooltip.offsetWidth;
    const height = tooltip.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, box.left + box.width / 2 - width / 2));
    let top = box.bottom + 6;
    if (top + height > window.innerHeight - 8) top = Math.max(8, box.top - height - 6);
    tooltip.style.left = left + "px";
    tooltip.style.top = top + "px";
    tipTimer = setTimeout(hideTip, 3000);
  }
  surface.addEventListener("pointerover", event => { if (event.pointerType === "mouse") showTip(event); });
  surface.addEventListener("pointerout", event => {
    if (event.pointerType === "mouse" && !event.relatedTarget?.closest?.("[data-av-tip]")) hideTip();
  });
  surface.addEventListener("click", showTip);
  document.addEventListener("visibilitychange", () => { if (document.hidden) { revealed = false; hideTip(); render(); } });
  helpButton?.addEventListener("click", () => { explain?.exit(); help?.open(); });
  hintButton?.addEventListener("click", () => { explain?.exit(); hintWidget?.open(); });
  explainButton?.addEventListener("click", () => explain?.toggle());

  function renderHint(lang) {
    const engine = window.avalonHints;
    if (!engine) return "<p>Hints are not available.</p>";
    const data = engine.build(view, lang, {connected: connected(), pending: pending});
    return (data.summary ? '<p class="av-hint-summary">' + escape(data.summary) + "</p>" : "")
      + '<ol class="av-hint-list">' + data.items.map(item => "<li><strong>" + escape(item.title) + "</strong><p>" + escape(item.reason) + "</p>"
        + (item.next ? '<p class="av-hint-next">' + escape(item.next) + "</p>" : "") + "</li>").join("") + "</ol>"
      + (data.caveat ? '<p class="av-hint-caveat">' + escape(data.caveat) + "</p>" : "");
  }

  hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
    gameId: GAME_ID, button: hintButton,
    title: {zh: "阿瓦隆 · 提示", en: "Avalon · Hint"},
    render: renderHint
  }) : null;

  window.renderAvalonGameState = data => {
    if (data?.view?.game_id !== GAME_ID) return;
    if (typeof currentGameType !== "undefined" && currentGameType !== GAME_ID) return;
    if (data.room_id && typeof currentRoomState !== "undefined" && currentRoomState?.room_id !== data.room_id) return;
    const next = data.room_id + ":" + data.view.game_token + ":" + data.view.window_id + ":" + data.view.you;
    const changed = next !== signature;
    if (changed) {
      teamDraft = [];
      targetDraft = null;
      revealed = false;
      hideTip();
      explain?.exit();
    }
    if (changed || data.view.revision !== view?.revision) {
      pending = false;
      clearTimeout(pendingTimer);
    }
    signature = next;
    view = data.view;
    render();
  };

  window.showAvalonHeaderActions = visible => {
    if (header) header.style.display = visible ? "flex" : "none";
    if (!visible) clearState();
  };

  function syncRoom(state) {
    if (state?.game_type !== GAME_ID || state.status === "lobby") clearState();
  }

  function initialize() {
    if (typeof socket === "undefined") return;
    socket.on("room:state", syncRoom);
    socket.on("system:error", data => {
      if (!view) return;
      pending = false;
      clearTimeout(pendingTimer);
      render();
      const error = document.getElementById("avalonError");
      if (error) error.textContent = data?.message || data?.error || "Action rejected. Please check your choice.";
    });
    socket.on("disconnect", () => { pending = false; revealed = false; render(); });
    socket.on("connect", () => { if (view) render(); });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === GAME_ID) window.renderAvalonGameState(lastGameStatePayload);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize, {once: true});
  else initialize();
})();
