(() => {
  "use strict";

  const GAME_ID = "secret_hitler";
  const panel = document.getElementById("secretHitlerPanel");
  const surface = document.getElementById("secretHitlerSurface");
  const header = document.getElementById("secretHitlerHeaderActions");
  const hintButton = document.getElementById("secretHitlerHintBtn");
  const helpButton = document.getElementById("secretHitlerHelpBtn");
  const explainButton = document.getElementById("secretHitlerExplainBtn");
  const tooltip = document.getElementById("secretHitlerTooltip");
  if (!panel || !surface) return;

  const ESCAPES = {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"};
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ESCAPES[ch]);
  const helpLang = () => (typeof window.obgHelpLang === "function" ? window.obgHelpLang() : "zh");
  const tr = (zh, en) => (helpLang() === "en" ? en : zh);
  const logText = entry => (helpLang() === "en" && entry?.en ? entry.en : (entry?.zh || ""));
  const SEAT_HUES = [205, 28, 140, 48, 280, 95, 330, 172, 255, 12];

  /* ------------------------------------------------------------------ *
   * Help
   * ------------------------------------------------------------------ */
  const helpConfig = {
    gameId: GAME_ID,
    title: {zh: "揭秘希特勒 · 真人牌桌", en: "Secret Hitler · Human table"},
    basic: {
      win: {
        zh: "自由派(🕊️)颁布 5 张自由派政策，或者处决(💀)希特勒(🎩)，就获胜。法西斯(🐍)颁布 6 张法西斯政策，或者在场上已有 3 张法西斯政策之后把希特勒(🎩)选成总理(⚖️)，就获胜。",
        en: "Liberals (🕊️) win by enacting five Liberal Policies or by executing (💀) Hitler (🎩). Fascists (🐍) win by enacting six Fascist Policies or by electing Hitler (🎩) Chancellor (⚖️) after three Fascist Policies are already on the board."
      },
      turn: {
        zh: "总统候选人(🏛️)提名一位总理候选人(⚖️)，所有存活玩家同时投赞成(✅)或反对(❌)。严格过半才算通过。政府当选后，总统(🏛️)看 3 张政策并弃掉 1 张，再把剩下 2 张交给总理(⚖️)，总理(⚖️)弃 1 张并颁布另 1 张。",
        en: "The Presidential Candidate (🏛️) nominates a Chancellor Candidate (⚖️) and every living player votes Ja (✅) or Nein (❌) at the same time. A strict majority is needed. Once elected, the President (🏛️) draws three Policies, discards one, and passes two to the Chancellor (⚖️), who discards one and enacts the other."
      },
      key: {
        zh: "牌堆里只有 6 张自由派政策(🕊️)和 11 张法西斯政策(🐍)，所以就算全是好人也会经常颁布法西斯政策(🐍)。你要从票型、弃牌声明和总统权力的用法里判断谁在撒谎。",
        en: "The deck holds only six Liberal Policies (🕊️) against eleven Fascist Policies (🐍), so even honest Liberal governments often enact Fascism. Read the ballots, the discard claims and the use of Presidential Powers to decide who is lying."
      }
    },
    sections: [
      {id: "roles", label: {zh: "身份与夜晚信息", en: "Roles and night info"}, html: {
        zh: "<p>开局时每人拿到一个秘密身份，分为两个阵营。自由派(🕊️)人数占优，但只知道自己。普通法西斯(🐍)互相认识，也认识希特勒(🎩)。</p>"
          + "<table class=\"sh-help-table\"><thead><tr><th>玩家数</th><th>自由派(🕊️)</th><th>普通法西斯(🐍)</th><th>希特勒(🎩)</th><th>希特勒是否认识法西斯</th></tr></thead><tbody>"
          + "<tr><td>5</td><td>3</td><td>1</td><td>1</td><td>是</td></tr><tr><td>6</td><td>4</td><td>1</td><td>1</td><td>是</td></tr>"
          + "<tr><td>7</td><td>4</td><td>2</td><td>1</td><td>否</td></tr><tr><td>8</td><td>5</td><td>2</td><td>1</td><td>否</td></tr>"
          + "<tr><td>9</td><td>5</td><td>3</td><td>1</td><td>否</td></tr><tr><td>10</td><td>6</td><td>3</td><td>1</td><td>否</td></tr></tbody></table>"
          + "<p>身份默认遮盖，点 Reveal 才会显示在你的屏幕上，切换阶段或离开页面后会自动重新遮盖。调查(🔍)只看得到党籍，希特勒(🎩)的党籍也是法西斯(🐍)，所以调查无法区分普通法西斯和希特勒。</p>",
        en: "<p>Everyone receives a secret role on one of two teams. Liberals (🕊️) have the majority but know only their own role. Ordinary Fascists (🐍) know each other and know who Hitler (🎩) is.</p>"
          + "<table class=\"sh-help-table\"><thead><tr><th>Players</th><th>Liberals (🕊️)</th><th>Ordinary Fascists (🐍)</th><th>Hitler (🎩)</th><th>Hitler knows the Fascists</th></tr></thead><tbody>"
          + "<tr><td>5</td><td>3</td><td>1</td><td>1</td><td>Yes</td></tr><tr><td>6</td><td>4</td><td>1</td><td>1</td><td>Yes</td></tr>"
          + "<tr><td>7</td><td>4</td><td>2</td><td>1</td><td>No</td></tr><tr><td>8</td><td>5</td><td>2</td><td>1</td><td>No</td></tr>"
          + "<tr><td>9</td><td>5</td><td>3</td><td>1</td><td>No</td></tr><tr><td>10</td><td>6</td><td>3</td><td>1</td><td>No</td></tr></tbody></table>"
          + "<p>Your role is covered until you press Reveal, and it is covered again on every phase change or when you leave the page. An investigation (🔍) shows only party membership. Hitler (🎩) carries a Fascist (🐍) membership card, so an investigation cannot tell an ordinary Fascist from Hitler.</p>"}},
      {id: "flow", label: {zh: "一轮流程", en: "Round flow"}, html: {
        zh: "<ol><li>提名。总统候选人(🏛️)点选一位任期允许的总理候选人(⚖️)，再在座位上确认。</li>"
          + "<li>投票。所有存活玩家同时投赞成(✅)或反对(❌)，票型在全员提交后一起公开。严格过半才算通过，平票算否决。</li>"
          + "<li>危险区检查。场上已有 3 张以上法西斯政策(🐍)时，新总理(⚖️)必须公开回答自己是不是希特勒(🎩)。是的话法西斯立即获胜，不是的话全场都知道他不是希特勒(🎩)，牌局继续。</li>"
          + "<li>立法。总统(🏛️)看 3 张政策并弃 1 张，总理(⚖️)从剩下 2 张里弃 1 张、颁布 1 张。弃牌永远不公开，两位官员事后可以随意撒谎。</li>"
          + "<li>总统权力。颁布的法西斯政策(🐍)落在带权力的格子上时，当任总统(🏛️)必须立刻使用一次，不能留到以后。</li></ol>"
          + "<p>每个结果都会停在复核画面，所有存活玩家都点 Next Round 之后才继续。被处决(💀)的玩家不能再发言、投票或任职，但仍然跟随自己的阵营分出胜负。</p>",
        en: "<ol><li>Nomination. The Presidential Candidate (🏛️) taps an eligible Chancellor Candidate (⚖️) and confirms on that seat.</li>"
          + "<li>Election. Every living player votes Ja (✅) or Nein (❌) and the ballots are revealed together. A strict majority passes. A tie fails.</li>"
          + "<li>Hitler zone check. Once three or more Fascist Policies (🐍) are enacted, a newly elected Chancellor (⚖️) must say whether they are Hitler (🎩). If so, the Fascists win at once. If not, the table knows for certain that this player is not Hitler (🎩) and play continues.</li>"
          + "<li>Legislation. The President (🏛️) draws three Policies and discards one. The Chancellor (⚖️) discards one of the remaining two and enacts the other. Discards stay hidden and both officeholders may lie afterwards.</li>"
          + "<li>Presidential Power. When an enacted Fascist Policy (🐍) lands on a power space, the sitting President (🏛️) must use that power once, right away.</li></ol>"
          + "<p>Every result pauses on a review screen until all living players press Next Round. Executed (💀) players may no longer speak, vote or hold office, but they still share their team's result.</p>"}},
      {id: "powers", label: {zh: "总统权力", en: "Presidential powers"}, html: {
        zh: "<p>前 5 张法西斯政策(🐍)的格子上印着总统权力，布局只取决于开局人数，与中途减员无关。</p>"
          + "<table class=\"sh-help-table\"><thead><tr><th>法西斯政策序号</th><th>5 到 6 人</th><th>7 到 8 人</th><th>9 到 10 人</th></tr></thead><tbody>"
          + "<tr><td>第 1 张</td><td>无</td><td>无</td><td>调查忠诚(🔍)</td></tr>"
          + "<tr><td>第 2 张</td><td>无</td><td>调查忠诚(🔍)</td><td>调查忠诚(🔍)</td></tr>"
          + "<tr><td>第 3 张</td><td>政策预览(👀)</td><td>特别选举(🗳️)</td><td>特别选举(🗳️)</td></tr>"
          + "<tr><td>第 4 张</td><td>处决(💀)</td><td>处决(💀)</td><td>处决(💀)</td></tr>"
          + "<tr><td>第 5 张</td><td>处决(💀)，并解锁否决(🚫)</td><td>处决(💀)，并解锁否决(🚫)</td><td>处决(💀)，并解锁否决(🚫)</td></tr></tbody></table>"
          + "<ul><li>调查忠诚(🔍)。总统(🏛️)秘密查看一名玩家的党籍。同一个人整局只能被调查一次，结果只有总统(🏛️)能看到。</li>"
          + "<li>特别选举(🗳️)。总统(🏛️)指定另一名存活玩家担任下一轮总统候选人(🏛️)，可以是任期受限的人。特别选举结束后，总统牌子回到发起者左手边的下一位，不会跳过任何人。</li>"
          + "<li>政策预览(👀)。总统(🏛️)秘密查看牌堆顶的 3 张政策，再按原顺序放回。</li>"
          + "<li>处决(💀)。总统(🏛️)移除一名玩家。处决到希特勒(🎩)则自由派立即获胜，否则被处决者的身份不公开。</li></ul>",
        en: "<p>The first five Fascist Policy (🐍) spaces carry Presidential Powers. The layout depends only on the starting player count.</p>"
          + "<table class=\"sh-help-table\"><thead><tr><th>Fascist Policy</th><th>5 to 6 players</th><th>7 to 8 players</th><th>9 to 10 players</th></tr></thead><tbody>"
          + "<tr><td>1st</td><td>None</td><td>None</td><td>Investigate Loyalty (🔍)</td></tr>"
          + "<tr><td>2nd</td><td>None</td><td>Investigate Loyalty (🔍)</td><td>Investigate Loyalty (🔍)</td></tr>"
          + "<tr><td>3rd</td><td>Policy Peek (👀)</td><td>Special Election (🗳️)</td><td>Special Election (🗳️)</td></tr>"
          + "<tr><td>4th</td><td>Execution (💀)</td><td>Execution (💀)</td><td>Execution (💀)</td></tr>"
          + "<tr><td>5th</td><td>Execution (💀) and Veto (🚫) unlocks</td><td>Execution (💀) and Veto (🚫) unlocks</td><td>Execution (💀) and Veto (🚫) unlocks</td></tr></tbody></table>"
          + "<ul><li>Investigate Loyalty (🔍). The President (🏛️) secretly checks one player's party membership. Nobody can be investigated twice and only the President (🏛️) sees the result.</li>"
          + "<li>Special Election (🗳️). The President (🏛️) names any other living player as the next Presidential Candidate (🏛️), even a term-limited one. Afterwards the placard returns to the player to the left of the President who called it, so nobody is skipped.</li>"
          + "<li>Policy Peek (👀). The President (🏛️) secretly looks at the top three Policies and returns them in the same order.</li>"
          + "<li>Execution (💀). The President (🏛️) removes one player. Executing Hitler (🎩) wins immediately for the Liberals. Otherwise the executed player's role stays hidden.</li></ul>"}},
      {id: "limits", label: {zh: "任期限制、否决与混乱", en: "Term limits, veto and chaos"}, html: {
        zh: "<ul><li>任期限制(🔒)。上一届当选政府的总统(🏛️)和总理(⚖️)不能被提名为总理候选人(⚖️)。它只限制总理席位，谁都可以当总统(🏛️)。只剩 5 名存活玩家时，只有上一届总理(⚖️)受限。投票失败的被提名人不会被限制。</li>"
          + "<li>选举计轨(🗳️)。每次政府未通过，计轨前进一格。连续 3 次失败就触发混乱，牌堆顶的政策直接颁布，这张政策不触发总统权力，计轨归零，任期限制(🔒)全部清空。任何政策被颁布时计轨也会归零。</li>"
          + "<li>否决(🚫)。第 5 张法西斯政策(🐍)颁布后解锁。总理(⚖️)拿到 2 张政策后可以请求否决，总统(🏛️)同意则两张都弃掉，计轨前进一格，总统(🏛️)照常轮转。总统(🏛️)拒绝的话，总理(⚖️)必须从两张里颁布一张。</li>"
          + "<li>洗牌。牌堆少于 3 张时，把剩下的牌和弃牌堆混在一起重新洗成新牌堆，顺序完全随机。</li></ul>",
        en: "<ul><li>Term limits (🔒). The President (🏛️) and Chancellor (⚖️) of the last elected government cannot be nominated Chancellor Candidate (⚖️). This blocks only the Chancellor seat, and anyone may still be President (🏛️). When only five players are left, only the last elected Chancellor (⚖️) is blocked. A nominee from a failed vote is never term-limited.</li>"
          + "<li>Election tracker (🗳️). Every failed government advances the tracker by one. Three failures in a row cause chaos, which enacts the top Policy of the deck, ignores its power, resets the tracker and clears all term limits (🔒). The tracker also resets whenever any Policy is enacted.</li>"
          + "<li>Veto (🚫). Unlocks after the fifth Fascist Policy (🐍). The Chancellor (⚖️) may ask to veto the agenda, and if the President (🏛️) agrees both Policies are discarded, the tracker advances by one and the presidency passes on. If the President (🏛️) refuses, the Chancellor (⚖️) must enact one of the two.</li>"
          + "<li>Reshuffle. When fewer than three tiles remain in the draw pile, they are shuffled together with the discard pile into a fresh deck.</li></ul>"}},
      {id: "ui", label: {zh: "界面与隐私", en: "Interface and privacy"}, html: {
        zh: "<figure class=\"sh-help-figure\"><div class=\"sh-fig-board\">"
          + "<div class=\"sh-fig-row\"><b>1</b><span>政策轨与计轨。两条政策轨、选举计轨(🗳️)、牌堆和弃牌堆数量都在顶部。</span></div>"
          + "<div class=\"sh-fig-row\"><b>2</b><span>当前阶段与操作。这里放本阶段要做的事，比如投票按钮、手牌和 Next Round。</span></div>"
          + "<div class=\"sh-fig-row\"><b>3</b><span>座位区。提名和使用总统权力都通过点选座位并在座位上确认来完成。</span></div>"
          + "<div class=\"sh-fig-row\"><b>4</b><span>你的身份。默认遮盖，点 Reveal 才显示身份、队友、调查结果和预览结果。</span></div>"
          + "<div class=\"sh-fig-row\"><b>5</b><span>公开记录。底部可折叠，记录所有公开事件。</span></div>"
          + "</div><figcaption>牌桌从上到下的五个区域。电脑端你的身份会停靠在右侧。</figcaption></figure>"
          + "<p>系统只负责发身份、推进流程和校验规则，不提供发言，也不裁决谁在撒谎。请在线下或用外部语音讨论。</p>"
          + "<p>投票只公开谁已经提交，全员提交后才公开票型。手牌只发给正在立法的总统(🏛️)或总理(⚖️)。调查结果和预览结果只写入本人的私密记录。终局确认后才会公开全部身份。</p>"
          + "<p>机器人只用于补位和调试。它们按阵营目标选择弃牌与颁布，用公开票型和政策记录估计嫌疑，不会发言。</p>",
        en: "<figure class=\"sh-help-figure\"><div class=\"sh-fig-board\">"
          + "<div class=\"sh-fig-row\"><b>1</b><span>Policy tracks and tracker. Both Policy tracks, the election tracker (🗳️) and the draw and discard counts sit at the top.</span></div>"
          + "<div class=\"sh-fig-row\"><b>2</b><span>Current phase and actions. This holds what you do now, such as vote buttons, your hand and Next Round.</span></div>"
          + "<div class=\"sh-fig-row\"><b>3</b><span>Seats. Nominations and Presidential Powers work by tapping a seat and confirming on that seat.</span></div>"
          + "<div class=\"sh-fig-row\"><b>4</b><span>Your role. Covered by default. Reveal shows your role, teammates, investigation results and peeks.</span></div>"
          + "<div class=\"sh-fig-row\"><b>5</b><span>Public log. A collapsible list of every public event at the bottom.</span></div>"
          + "</div><figcaption>The five areas of the table from top to bottom. On desktop your role is docked on the right.</figcaption></figure>"
          + "<p>The system only deals roles, advances the flow and enforces the rules. It never speaks and does not judge who is lying, so talk in person or over external voice chat.</p>"
          + "<p>Voting shows only who has submitted until everyone has voted. A hand is sent only to the acting President (🏛️) or Chancellor (⚖️). Investigation and peek results stay in your private record, and all roles are revealed only at the end.</p>"
          + "<p>Bots are for filling seats and debugging. They pick discards and enactments by team goal and estimate suspicion from public ballots and Policies. They never speak.</p>"}}
    ]
  };
  const help = typeof window.obgCreateHelp === "function" ? window.obgCreateHelp(helpConfig) : null;

  /* ------------------------------------------------------------------ *
   * Explain
   * ------------------------------------------------------------------ */
  const explanations = {
    table: {zh: "真人《揭秘希特勒》牌桌。系统是裁判，负责发身份、推进流程和校验规则，不替玩家发言或判断谁在撒谎。", en: "A human Secret Hitler table. The system is the referee: it deals roles, advances the flow and enforces rules, and never speaks or decides who is lying."},
    phase: {zh: "当前阶段和你现在要做的事。每次阶段切换时，你的私密身份面板会自动重新遮盖。", en: "The current phase and what you do now. Your private role panel is covered again on every phase change."},
    tracks: {zh: "两条政策轨。颁布的政策会填满格子，填满一条轨的一方获胜。", en: "The two Policy tracks. Enacted Policies fill the spaces and filling a track wins the game."},
    tracker: {zh: "选举计轨、牌堆和弃牌堆数量。连续 3 次政府未通过就会从牌堆顶直接颁布一张政策。", en: "The election tracker and the draw and discard counts. Three failed governments in a row enact the top Policy of the deck."},
    seats: {zh: "座位区显示公开信息，例如总统(🏛️)、总理(⚖️)、任期限制(🔒)、已投票和已处决(💀)。身份在终局前不会公开。", en: "Seats show public information such as President (🏛️), Chancellor (⚖️), term limits (🔒), votes cast and executions (💀). Roles stay hidden until the end."},
    seat: {zh: "单个座位。点击可选择的座位会在座位上弹出确认框。", en: "A seat. Tapping a selectable seat opens the confirmation on that seat."},
    identity: {zh: "只在你的屏幕显示身份、队友、调查结果和预览结果。默认遮盖，点 Reveal 才显示，切换阶段时自动重新遮盖。", en: "Your role, teammates, investigation results and peeks, visible only on your screen. Covered by default, shown with Reveal and covered again on every phase change."},
    hand: {zh: "你手里的政策牌。点一张牌会弹出确认框，确认后才会弃掉或颁布。卡牌内容只有你自己能看到。", en: "The Policy tiles in your hand. Tapping a tile opens the confirmation before you discard or enact it. Only you can see them."},
    ballot: {zh: "选举投票是秘密提交，全员提交后票型一起公开。严格过半才算通过，平票算否决。", en: "Ballots are submitted in secret and revealed together once everyone has voted. A strict majority passes and a tie fails."},
    action: {zh: "只提交当前阶段允许的操作。服务器会校验身份、目标、任期限制和过期请求。", en: "Submit only an action allowed in the current phase. The server validates identity, targets, term limits and stale requests."},
    review: {zh: "结果复核。所有存活玩家都点 Next Round 之后才继续，不会跳过离线玩家。终局需要全员确认。", en: "Review the result. Every living player must press Next Round before play continues, and offline players are never skipped. The end needs everyone's confirmation."},
    power: {zh: "总统权力必须立刻使用一次。处决(💀)到希特勒则自由派获胜，否则被处决者的身份不公开。", en: "A Presidential Power must be used once, right away. Executing (💀) Hitler wins for the Liberals, and any other executed player's role stays hidden."},
    veto: {zh: "否决(🚫)权在第 5 张法西斯政策后解锁。总理请求否决，总统同意后两张牌都弃掉，选举计轨前进一格。", en: "Veto (🚫) unlocks after the fifth Fascist Policy. The Chancellor requests it and, if the President agrees, both tiles are discarded and the election tracker advances by one."},
    log: {zh: "公开记录只包含公开事件，例如提名、票型、颁布的政策和总统权力的使用。身份、弃牌和手牌不会出现在这里。", en: "The public log records only public events such as nominations, ballots, enacted Policies and use of Presidential Powers. Roles, discards and hands never appear here."},
    result: {zh: "终局面板公开全部身份，并列出每张已颁布政策是谁的政府颁布的。所有玩家确认后牌局才正式结束。", en: "The final panel reveals every role and lists which government enacted each Policy. The game closes only after every player confirms."}
  };
  const explain = typeof window.obgCreateExplain === "function" ? window.obgCreateExplain({
    gameId: GAME_ID, attribute: "data-sh-explain", root: () => panel, button: explainButton,
    bypass: ["#secretHitlerHintBtn", "#secretHitlerHelpBtn", "#secretHitlerExplainBtn"],
    explanations: explanations
  }) : null;

  /* ------------------------------------------------------------------ *
   * State
   * ------------------------------------------------------------------ */
  let view = null;
  let signature = null;
  let pending = false;
  let pendingTimer = null;
  let revealed = false;
  let targetDraft = null;
  let cardDraft = null;
  let logOpen = false;
  let tipTimer = null;
  let hintWidget = null;

  const can = type => !!view && view.legal_actions.includes(type);
  const player = id => view?.players.find(entry => entry.player_id === id) || null;
  const name = id => player(id)?.name || "—";
  const listText = ids => (ids || []).map(name).join(helpLang() === "en" ? ", " : "、");
  const connected = () => typeof socket === "undefined" || !!socket.connected;
  const enabled = () => !pending && connected();
  const phaseName = () => ({
    night: tr("确认身份", "Role check"),
    nomination: tr("提名总理候选人", "Nomination"),
    election: tr("全体投票", "Election"),
    review: tr("结果复核", "Review"),
    legislative_president: tr("总统弃牌", "President discards"),
    legislative_chancellor: tr("总理颁布", "Chancellor enacts"),
    veto_response: tr("总统回应否决", "Veto response"),
    power_investigate: tr("调查忠诚", "Investigate Loyalty"),
    power_special_election: tr("特别选举", "Special Election"),
    power_execute: tr("处决", "Execution"),
    power_peek: tr("政策预览", "Policy Peek"),
    final_review: tr("终局揭晓", "Final reveal"),
    game_over: tr("牌局结束", "Game over")
  })[view?.phase] || view?.phase || "";
  const roleLabel = role => {
    const info = view?.role_info?.[role];
    return info ? (info.icon + " " + tr(info.name, info.name_en)) : tr("身份保密", "Hidden role");
  };
  const partyLabel = party => {
    const info = view?.party_info?.[party];
    return info ? (info.icon + " " + tr(info.name, info.name_en)) : "";
  };
  const powerLabel = power => {
    const info = view?.power_info?.[power];
    return info ? (info.icon + " " + tr(info.name, info.name_en)) : tr("无", "None");
  };
  const targetMode = () => ["nominate", "investigate", "special_election", "execute"].find(can) || null;
  const targetConfirmLabel = mode => ({
    nominate: tr("Confirm · 提名", "Confirm nomination"),
    investigate: tr("Confirm · 调查", "Confirm investigation"),
    special_election: tr("Confirm · 特别选举", "Confirm special election"),
    execute: tr("Confirm · 处决", "Confirm execution")
  })[mode] || "Confirm";

  function button(text, action, options) {
    const opts = options || {};
    const disabled = !!opts.disabled || (!opts.always && !enabled());
    return '<button type="button" class="sh-btn' + (opts.primary ? " sh-primary" : "") + (opts.danger ? " sh-danger" : "")
      + '" data-sh-action="' + action + '" data-sh-explain="' + (opts.key || "action") + '"' + (disabled ? " disabled" : "") + ">" + esc(text) + "</button>";
  }

  function hideTip() {
    clearTimeout(tipTimer);
    if (tooltip) tooltip.hidden = true;
  }

  function showTipText(text, anchor) {
    if (!tooltip || !text || !anchor) return;
    clearTimeout(tipTimer);
    tooltip.textContent = text;
    tooltip.hidden = false;
    const box = anchor.getBoundingClientRect();
    const width = tooltip.offsetWidth;
    const height = tooltip.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, box.left + box.width / 2 - width / 2));
    let top = box.bottom + 6;
    if (top + height > window.innerHeight - 8) top = Math.max(8, box.top - height - 6);
    tooltip.style.left = left + "px";
    tooltip.style.top = top + "px";
    tipTimer = setTimeout(hideTip, 3000);
  }

  function showTip(event) {
    const target = event.target.closest("[data-sh-tip]");
    if (!target || event.target.closest("button")) return;
    showTipText(target.dataset.shTip, target);
  }

  function clearState() {
    view = null;
    signature = null;
    pending = false;
    revealed = false;
    targetDraft = null;
    cardDraft = null;
    clearTimeout(pendingTimer);
    hideTip();
    explain?.exit();
    document.body.classList.remove("sh-needs-action");
    surface.innerHTML = "<p>Waiting to start</p>";
  }

  function syncExplanations() {
    if (!view) return;
    explanations.tracks = {
      zh: "两条政策轨。自由派(🕊️)当前 " + view.liberal_policies + "/" + view.liberal_target + "，填满即自由派获胜。法西斯(🐍)当前 " + view.fascist_policies + "/" + view.fascist_target + "，填满即法西斯获胜。前 5 个法西斯格子上印着本局人数对应的总统权力，第 5 格同时解锁否决(🚫)。已填满的格子表示这张政策已经颁布。",
      en: "The two Policy tracks. Liberal (🕊️) is at " + view.liberal_policies + "/" + view.liberal_target + " and a full track wins for the Liberals. Fascist (🐍) is at " + view.fascist_policies + "/" + view.fascist_target + " and a full track wins for the Fascists. The first five Fascist spaces show the Presidential Powers for this player count, and the fifth also unlocks Veto (🚫). Filled spaces are enacted Policies."
    };
    explanations.tracker = {
      zh: "选举计轨(🗳️)当前 " + view.election_tracker + "/3。每次政府未通过前进一格，第 3 次失败会从牌堆顶直接颁布一张政策。牌堆还有 " + view.draw_count + " 张，弃牌堆有 " + view.discard_count + " 张。",
      en: "The election tracker (🗳️) is at " + view.election_tracker + "/3. Every failed government advances it, and the third failure enacts the top Policy of the deck. Draw pile: " + view.draw_count + " tiles. Discard pile: " + view.discard_count + " tiles."
    };
    const mode = targetMode();
    explanations.seat = mode ? {
      zh: "可选择的座位带有金色边框。点击后在座位上弹出确认框，确认后才会提交。",
      en: "Selectable seats have a gold border. Tapping one opens the confirmation on that seat before anything is submitted."
    } : {
      zh: "座位显示公开状态，例如总统(🏛️)、总理(⚖️)、任期限制(🔒)、已确认不是希特勒、已调查(🔍)和已处决(💀)。现在没有需要点选座位的操作，点击座位会显示它的状态说明。身份在终局前不会公开。",
      en: "Seats show public status such as President (🏛️), Chancellor (⚖️), term limits (🔒), confirmed not Hitler, investigated (🔍) and executed (💀). Nothing needs a seat tap right now, so tapping a seat shows its status. Roles stay hidden until the end."
    };
    explanations.hand = {
      zh: "你手里的 " + (view.own?.hand?.length || 0) + " 张政策牌。点一张牌会弹出确认框，确认后才会弃掉或颁布。卡牌内容只有你自己能看到，事后可以照实说，也可以撒谎。",
      en: "The " + (view.own?.hand?.length || 0) + " Policy tiles in your hand. Tapping a tile opens the confirmation before you discard or enact it. Only you can see them, and afterwards you may tell the truth or lie."
    };
  }

  /* ------------------------------------------------------------------ *
   * Rendering
   * ------------------------------------------------------------------ */
  function tile(policy, options) {
    const opts = options || {};
    const info = view?.party_info?.[policy] || {icon: policy === "liberal" ? "🕊️" : "🐍", name: policy, name_en: policy};
    const cls = "sh-tile " + (policy === "liberal" ? "sh-tile-l" : "sh-tile-f") + (opts.selected ? " sh-selected" : "");
    const body = '<span class="sh-tile-icon">' + info.icon + '</span><span class="sh-tile-name">' + esc(tr(info.name, info.name_en)) + "</span>";
    if (opts.index === undefined) return '<div class="' + cls + '" data-sh-tip="' + esc(partyLabel(policy)) + '">' + body + "</div>";
    return '<button type="button" class="' + cls + '" data-sh-card="' + opts.index + '" data-sh-explain="hand" aria-pressed="' + !!opts.selected + '"'
      + (opts.disabled ? " disabled" : "") + ">" + body + "</button>";
  }

  function renderSteps() {
    const steps = [["night", tr("身份", "Roles")], ["nomination", tr("提名", "Nominate")], ["election", tr("投票", "Vote")],
      ["legislative", tr("立法", "Legislate")], ["power", tr("权力", "Power")], ["final_review", tr("终局", "Result")]];
    const reviewKind = view.review?.kind;
    const active = ({
      review: reviewKind === "policy" || reviewKind === "chaos" ? "legislative" : (reviewKind === "power" ? "power" : "election"),
      legislative_president: "legislative", legislative_chancellor: "legislative", veto_response: "legislative",
      power_investigate: "power", power_special_election: "power", power_execute: "power", power_peek: "power",
      game_over: "final_review"
    })[view.phase] || view.phase;
    return '<div class="sh-steps" data-sh-explain="phase">' + steps.map(([id, label]) => '<span' + (id === active ? ' class="sh-active"' : "") + ">" + esc(label) + "</span>").join("") + "</div>";
  }

  function renderTracks() {
    const libSlots = [0, 1, 2, 3, 4].map(index => {
      const on = index < view.liberal_policies;
      const tip = tr("第 ", "Liberal Policy ") + (index + 1) + tr(" 张自由派政策", "") + (on ? tr("，已颁布", ", enacted") : tr("，未颁布", ", not enacted"))
        + (index === 4 ? tr("。第 5 张颁布即自由派获胜。", ". The fifth wins the game for the Liberals.") : "");
      return '<div class="sh-slot' + (on ? " sh-slot-on" : "") + '" data-sh-tip="' + esc(tip) + '">' + (on ? "🕊️" : "") + "<small>" + (index + 1) + "</small></div>";
    }).join("");
    const fasSlots = [0, 1, 2, 3, 4, 5].map(index => {
      const on = index < view.fascist_policies;
      const power = index < 5 ? view.powers_layout[index] : null;
      const veto = index === 4;
      const icon = index === 5 ? "🏁" : (power ? view.power_info[power].icon : (on ? "🐍" : "—"));
      const label = (index + 1) + (veto ? " 🚫" : "");
      const tip = tr("第 ", "Fascist Policy ") + (index + 1) + tr(" 张法西斯政策", "") + (on ? tr("，已颁布", ", enacted") : tr("，未颁布", ", not enacted"))
        + (index === 5 ? tr("。第 6 张颁布即法西斯获胜。", ". The sixth wins the game for the Fascists.") : ". " + (power ? powerLabel(power) : tr("无总统权力", "No Presidential Power")))
        + (veto ? tr(" 这一格同时解锁否决(🚫)。", " This space also unlocks Veto (🚫).") : "");
      return '<div class="sh-slot' + (on ? " sh-slot-on" : "") + (index === 5 ? " sh-slot-win" : "") + '" data-sh-tip="' + esc(tip) + '">' + icon + "<small>" + label + "</small></div>";
    }).join("");
    const pips = [0, 1, 2].map(index => '<span class="sh-pip' + (index < view.election_tracker ? " sh-pip-on" : "") + '"></span>').join("");
    return '<section class="sh-tracks" data-sh-explain="tracks">'
      + '<div class="sh-track sh-liberal"><div class="sh-track-head"><span>🕊️ ' + esc(tr("自由派政策", "Liberal Policies")) + '</span><strong>' + view.liberal_policies + " / " + view.liberal_target + '</strong></div><div class="sh-slots sh-slots-5">' + libSlots + "</div></div>"
      + '<div class="sh-track sh-fascist"><div class="sh-track-head"><span>🐍 ' + esc(tr("法西斯政策", "Fascist Policies")) + '</span><strong>' + view.fascist_policies + " / " + view.fascist_target + '</strong></div><div class="sh-slots sh-slots-6">' + fasSlots + "</div></div>"
      + '<div class="sh-meta" data-sh-explain="tracker">'
      + '<span class="sh-meta-item" data-sh-tip="' + esc(tr("连续 3 次政府未通过，就从牌堆顶直接颁布一张政策。", "Three failed governments in a row enact the top Policy of the deck.")) + '">🗳️ ' + esc(tr("选举计轨", "Election tracker")) + " " + pips + " " + view.election_tracker + "/3</span>"
      + '<span class="sh-meta-item" data-sh-tip="' + esc(tr("牌堆里还没抽走的政策牌数量。", "Policy tiles still in the draw pile.")) + '">🃏 ' + esc(tr("牌堆", "Draw pile")) + " " + view.draw_count + "</span>"
      + '<span class="sh-meta-item" data-sh-tip="' + esc(tr("被弃掉的政策牌数量，洗牌时会和牌堆混在一起。", "Discarded Policy tiles. They are shuffled back in when the deck runs low.")) + '">♻️ ' + esc(tr("弃牌堆", "Discard pile")) + " " + view.discard_count + "</span>"
      + (view.veto_unlocked ? '<span class="sh-meta-item sh-alert">🚫 ' + esc(tr("否决权已解锁", "Veto unlocked")) + "</span>" : "")
      + (view.hitler_zone ? '<span class="sh-meta-item sh-alert">⚠️ ' + esc(tr("危险区", "Hitler zone")) + "</span>" : "")
      + "</div></section>";
  }

  function seatBadges(entry) {
    const badges = [];
    if (entry.player_id === view.you) badges.push(["sh-badge sh-badge-gold", tr("你", "You")]);
    if (entry.is_president) badges.push(["sh-badge sh-badge-gold", "🏛️ " + tr("总统", "President")]);
    if (entry.is_chancellor) badges.push(["sh-badge sh-badge-gold", "⚖️ " + tr("总理", "Chancellor")]);
    if (!entry.alive) badges.push(["sh-badge", "💀 " + tr("已处决", "Executed")]);
    if (entry.alive && entry.term_limited) badges.push(["sh-badge", "🔒 " + tr("不可任总理", "Term-limited")]);
    if (entry.not_hitler) badges.push(["sh-badge", "✅ " + tr("非希特勒", "Not Hitler")]);
    if (entry.investigated) badges.push(["sh-badge", "🔍 " + tr("已调查", "Investigated")]);

    return badges;
  }

  function seatStatus(entry) {
    if (view.phase === "final_review" || view.phase === "game_over") {
      return entry.ready ? tr("已确认", "Confirmed") : tr("待确认", "Waiting to confirm");
    }
    if (!entry.alive) return tr("不能投票或任职", "Cannot vote or hold office");
    switch (view.phase) {
      case "night": return entry.ready ? tr("已确认身份", "Role confirmed") : tr("待确认身份", "Confirming role");
      case "nomination":
        if (entry.is_president) return tr("正在提名", "Nominating");
        return entry.eligible ? tr("可被提名", "Eligible") : tr("不可被提名", "Not eligible");
      case "election": return entry.voted ? tr("已投票", "Voted") : tr("待投票", "Waiting to vote");
      case "review": return entry.ready ? tr("已确认", "Confirmed") : tr("待确认", "Waiting");
      case "legislative_president": return entry.is_president ? tr("正在弃牌", "Discarding") : "";
      case "legislative_chancellor": return entry.is_chancellor ? tr("正在颁布", "Enacting") : "";
      case "veto_response":
        if (entry.is_president) return tr("回应否决", "Answering veto");
        return entry.is_chancellor ? tr("请求了否决", "Requested veto") : "";
      default:
        return view.phase.startsWith("power_") && entry.is_president ? tr("正在使用总统权力", "Using a power") : "";
    }
  }

  function seatTipText(entry) {
    const parts = [tr("座位 ", "Seat ") + entry.seat + " · " + entry.name];
    if (entry.is_president) parts.push("🏛️ " + tr("本轮总统候选人或总统", "Presidential Candidate or President this round"));
    if (entry.is_chancellor) parts.push("⚖️ " + tr("本轮总理候选人或总理", "Chancellor Candidate or Chancellor this round"));
    if (!entry.alive) parts.push("💀 " + tr("已被处决，不能发言、投票或任职", "Executed: cannot speak, vote or hold office"));
    if (entry.alive && entry.term_limited) parts.push("🔒 " + tr("任期限制：本轮不能被提名为总理", "Term-limited: cannot be nominated Chancellor this round"));
    if (entry.not_hitler) parts.push("✅ " + tr("已在危险区公开确认不是希特勒", "Publicly confirmed not Hitler in the danger zone"));
    if (entry.investigated) parts.push("🔍 " + tr("本局已被调查过党籍", "Already investigated this game"));
    if (entry.role) parts.push(roleLabel(entry.role));
    return parts.join(" · ");
  }

  function seatSelectable(entry) {
    const mode = targetMode();
    if (!mode || !enabled()) return false;
    return (view.targets?.[mode] || []).includes(entry.player_id);
  }

  function renderSeats() {
    const mode = targetMode();
    const cards = view.players.map((entry, index) => {
      const selectable = seatSelectable(entry);
      const selected = targetDraft === entry.player_id && selectable;
      const badges = seatBadges(entry);
      const cls = "sh-seat" + (entry.is_president ? " sh-president" : "") + (entry.is_chancellor ? " sh-chancellor" : "")
        + (entry.alive ? "" : " sh-dead") + (selectable ? " sh-selectable" : "") + (selected ? " sh-selected" : "");
      const confirm = selected ? '<div class="sh-confirm">' + button(targetConfirmLabel(mode), "confirm-target", {primary: true, key: mode === "nominate" ? "action" : "power"})
        + button("Cancel", "cancel", {always: true}) + "</div>" : "";
      return '<div class="sh-seat-slot"><button type="button" class="' + cls + '" style="--sh-hue:' + SEAT_HUES[index % SEAT_HUES.length] + '" data-sh-player="' + esc(entry.player_id)
        + '" data-sh-explain="seat" aria-pressed="' + selected + '"><span class="sh-seat-top"><span class="sh-seat-no">' + String(entry.seat).padStart(2, "0")
        + '</span><strong>' + esc(entry.name) + "</strong></span>"
        + (badges.length ? '<span class="sh-badges">' + badges.map(([badgeCls, text]) => '<span class="' + badgeCls + '">' + esc(text) + "</span>").join("") + "</span>" : "")
        + (entry.role ? '<span class="sh-role-line">' + esc(roleLabel(entry.role)) + "</span>" : "")
        + '<small class="sh-seat-status">' + esc(seatStatus(entry)) + "</small></button>" + confirm + "</div>";
    }).join("");
    const counts = tr("座位 · " + view.player_count + " 人 · 自由派 " + view.role_counts.liberal + " · 法西斯 " + view.role_counts.fascist + " + 希特勒 1",
      "Seats · " + view.player_count + " players · " + view.role_counts.liberal + " Liberals · " + view.role_counts.fascist + " Fascists + Hitler");
    return '<div class="sh-caption">' + esc(counts) + '</div><div class="sh-seats" data-sh-explain="seats">' + cards + "</div>";
  }

  function prompt() {
    const total = view.players.length;
    switch (view.phase) {
      case "night":
        return can("ready")
          ? tr("点 Reveal 看清自己的身份和队友信息，然后点 Ready。全部确认后开始第 1 轮。", "Press Reveal to check your role and teammates, then press Ready. The first round starts once everyone has confirmed.")
          : tr("等待其他玩家确认身份（", "Waiting for the others to confirm their role (") + view.ready_count + "/" + total + ").";
      case "nomination":
        return can("nominate")
          ? tr("你是本轮总统候选人。点选一位可被提名的座位，再在座位上确认。", "You are the Presidential Candidate. Tap an eligible seat, then confirm on that seat.")
          : tr("等待总统候选人 ", "Waiting for Presidential Candidate ") + name(view.president) + tr(" 提名总理候选人。", " to nominate a Chancellor Candidate.");
      case "election":
        return can("vote")
          ? tr("对 总统 ", "Vote on the government of President ") + name(view.president) + tr(" / 总理 ", " / Chancellor ") + name(view.chancellor) + tr(" 投赞成或反对。票型在全员提交后一起公开。", ". Ballots are revealed together once everyone has voted.")
          : tr("你已投票，等待其他玩家（", "You have voted. Waiting for the others (") + view.submitted.length + "/" + view.alive_count + ").";
      case "review":
        return tr("请大家看清本轮结果。所有存活玩家点 Next Round 后继续（", "Review this result. Play continues once every living player presses Next Round (") + view.ready_count + "/" + view.alive_count + ").";
      case "legislative_president":
        return can("discard")
          ? tr("你抽到 3 张政策。点选一张弃掉，再在卡牌上确认。剩下 2 张会交给总理。", "You drew three Policies. Tap one to discard it, then confirm on the card. The other two go to the Chancellor.")
          : tr("总统 ", "President ") + name(view.president) + tr(" 正在看 3 张政策并弃掉 1 张。", " is looking at three Policies and discarding one.");
      case "legislative_chancellor":
        if (can("enact")) return tr("总统交给你 2 张政策。点选一张颁布，再在卡牌上确认，另一张会被弃掉。", "The President passed you two Policies. Tap one to enact and confirm on the card. The other is discarded.")
          + (can("veto") ? tr(" 否决权已解锁，你也可以请求否决。", " Veto is unlocked, so you may also request a veto.") : "");
        if (can("veto")) return tr("你手里有 2 张政策，可以请求否决这届议程。", "You hold two Policies and may ask to veto this agenda.");
        return tr("总理 ", "Chancellor ") + name(view.chancellor) + tr(" 正在从 2 张政策里颁布 1 张。", " is choosing one of two Policies to enact.");
      case "veto_response":
        return can("veto_response")
          ? tr("总理请求否决这届议程。你同意则两张政策都被弃掉，选举计轨前进一格。拒绝则总理必须颁布一张。", "The Chancellor asked to veto this agenda. Accept to discard both Policies and advance the election tracker, or refuse to force a Policy.")
          : tr("等待总统 ", "Waiting for President ") + name(view.president) + tr(" 回应否决请求。", " to answer the veto request.");
      case "power_investigate":
        return can("investigate")
          ? tr("你是总统。点选一名还没被调查过的玩家，在座位上确认调查。结果只有你能看到。", "You are the President. Tap a player who has not been investigated and confirm on the seat. Only you see the result.")
          : tr("等待总统 ", "Waiting for President ") + name(view.president) + tr(" 调查一名玩家的党籍。", " to investigate a player's party.");
      case "power_special_election":
        return can("special_election")
          ? tr("你是总统。点选另一名玩家担任下一轮总统候选人，在座位上确认。特别选举之后轮转回到你左手边。", "You are the President. Tap another player to be the next Presidential Candidate and confirm on the seat. Rotation resumes to your left afterwards.")
          : tr("等待总统 ", "Waiting for President ") + name(view.president) + tr(" 指定下一轮总统候选人。", " to name the next Presidential Candidate.");
      case "power_execute":
        return can("execute")
          ? tr("你是总统。点选一名玩家并在座位上确认处决。处决到希特勒则自由派获胜，否则身份不公开。", "You are the President. Tap a player and confirm the execution on the seat. Executing Hitler wins for the Liberals. Otherwise the role stays hidden.")
          : tr("等待总统 ", "Waiting for President ") + name(view.president) + tr(" 处决一名玩家。", " to execute a player.");
      case "power_peek":
        return can("acknowledge")
          ? tr("这是牌堆顶的 3 张政策，只有你能看到。记住后点 Done。", "These are the top three Policies of the draw pile. Only you can see them. Press Done once you have memorised them.")
          : tr("等待总统 ", "Waiting for President ") + name(view.president) + tr(" 预览牌堆顶的 3 张政策。", " to peek at the top three Policies.");
      case "final_review":
        return tr("身份已全部公开。请所有人确认终局结果。", "All roles are revealed. Everyone must confirm the final result.");
      case "game_over":
        return tr("牌局已结束。所有人确认后可以在 Room Control 里 Reopen 再开一局。", "The game is over. Once everyone has confirmed, use Reopen in Room Control to play again.");
      default:
        return "";
    }
  }

  function renderReview() {
    const review = view.review;
    if (!review) return "";
    if (review.kind === "election" || review.kind === "election_failed") {
      const record = view.last_vote;
      const votes = view.players.filter(entry => record?.ballots?.[entry.player_id]).map(entry =>
        '<span class="sh-vote">' + (record.ballots[entry.player_id] === "ja" ? "✅" : "❌") + " " + esc(entry.name) + "</span>").join("");
      const head = review.approved
        ? tr("政府当选：", "Government elected: ") + "🏛️ " + esc(name(record.president)) + " / ⚖️ " + esc(name(record.chancellor))
        : tr("政府未通过：", "Government rejected: ") + "🏛️ " + esc(name(record.president)) + " / ⚖️ " + esc(name(record.chancellor));
      const extra = review.approved
        ? (record.hitler_check === "clear" ? tr("总理已公开确认不是希特勒。", "The Chancellor publicly confirmed they are not Hitler.") : "")
        : tr("选举计轨前进到 ", "The election tracker advanced to ") + view.election_tracker + "/3.";
      return '<div class="sh-review"><p><strong>' + head + "</strong></p><p>" + esc(record.ja + tr(" 票赞成，", " Ja, ") + record.nein + tr(" 票反对。", " Nein.")) + (extra ? " " + esc(extra) : "")
        + '</p><div class="sh-votes">' + votes + "</div></div>";
    }
    if (review.kind === "policy") {
      const who = tr("由 总统 ", "Enacted by President ") + name(review.president) + tr(" 和总理 ", " and Chancellor ") + name(review.chancellor) + tr(" 颁布。", ".");
      const power = review.power ? tr(" 接下来由总统使用 ", " The President now uses ") + powerLabel(review.power) + "。" : "";
      return '<div class="sh-review"><div class="sh-review-row"><div style="width:72px;height:92px">' + tile(review.policy) + '</div><div><strong>'
        + esc(partyLabel(review.policy)) + '</strong><p>' + esc(who + power) + "</p></div></div></div>";
    }
    if (review.kind === "chaos") {
      return '<div class="sh-review"><div class="sh-review-row"><div style="width:72px;height:92px">' + tile(review.policy) + '</div><div><strong>'
        + esc(tr("选举混乱", "Election chaos")) + '</strong><p>' + esc(tr("连续 3 次政府未通过，牌堆顶的政策直接颁布，不触发总统权力，任期限制清空。", "Three governments failed in a row, so the top Policy was enacted without a power and all term limits were cleared.")) + "</p></div></div></div>";
    }
    if (review.kind === "veto") {
      return '<div class="sh-review"><p><strong>🚫 ' + esc(tr("否决通过", "Veto accepted")) + '</strong></p><p>'
        + esc(tr("两张政策都被弃掉，没有政策颁布。选举计轨前进到 ", "Both Policies were discarded and nothing was enacted. The election tracker advanced to ") + view.election_tracker + "/3.") + "</p></div>";
    }
    if (review.kind === "power") {
      const text = {
        investigate: tr("总统 ", "President ") + name(review.president) + tr(" 调查了 ", " investigated ") + name(review.target) + tr(" 的党籍。结果只有总统可见。", ". Only the President sees the result."),
        special_election: tr("总统 ", "President ") + name(review.president) + tr(" 召集特别选举，指定 ", " called a Special Election and named ") + name(review.target) + tr(" 为下一轮总统候选人。", " as the next Presidential Candidate."),
        execute: tr("总统 ", "President ") + name(review.president) + tr(" 处决了 ", " executed ") + name(review.target) + tr("。被处决者的身份不公开。", ". Their role stays hidden."),
        peek: tr("总统 ", "President ") + name(review.president) + tr(" 预览了牌堆顶的 3 张政策。", " peeked at the top three Policies.")
      }[review.power] || "";
      return '<div class="sh-review"><p><strong>' + esc(tr("总统权力", "Presidential Power")) + '</strong></p><p>' + esc(text) + "</p>" + renderPrivateResult() + "</div>";
    }
    return "";
  }

  function renderPrivateResult() {
    const own = view.own;
    if (!own) return "";
    const record = (own.investigations || []).find(item => item.round === view.round);
    if (view.phase === "review" && view.review?.kind === "power" && view.review.power === "investigate" && record) {
      return '<p class="sh-alert">🔍 ' + esc(tr("你的调查结果（仅你可见）：", "Your investigation result (only you can see this): ")) + esc(name(record.target)) + " → " + esc(partyLabel(record.party)) + "</p>";
    }
    return "";
  }

  function renderHand() {
    const hand = view.own?.hand || [];
    if (!hand.length) return "";
    const mode = can("discard") ? "discard" : (can("enact") ? "enact" : "view");
    const confirmLabel = mode === "discard" ? tr("Confirm · 弃掉", "Confirm discard") : tr("Confirm · 颁布", "Confirm enact");
    const cards = hand.map((policy, index) => {
      const selected = cardDraft === index && mode !== "view";
      const confirm = selected ? '<div class="sh-confirm">' + button(confirmLabel, "confirm-card", {primary: true, key: "hand"}) + button("Cancel", "cancel", {always: true}) + "</div>" : "";
      return '<div class="sh-card-slot">' + tile(policy, {index: mode === "view" ? undefined : index, selected: selected, disabled: !enabled()}) + confirm + "</div>";
    }).join("");
    return '<div class="sh-hand">' + cards + "</div>";
  }

  function renderPeek() {
    if (view.phase !== "power_peek" || !view.own?.peeks?.length) return "";
    const cards = view.own.peeks[view.own.peeks.length - 1].cards || [];
    return '<div class="sh-hand">' + cards.map(policy => tile(policy)).join("") + "</div>";
  }

  function renderControls() {
    let html = "";
    if (can("ready")) html += button("Ready · " + tr("确认身份", "Confirm role"), "ready", {primary: true});
    if (can("vote")) html += button("✅ Ja! · " + tr("赞成", "Yes"), "ja", {primary: true, key: "ballot"}) + button("❌ Nein! · " + tr("反对", "No"), "nein", {danger: true, key: "ballot"});
    if (can("next_round")) html += button("Next Round · " + view.ready_count + "/" + view.alive_count, "next_round", {primary: true, key: "review"});
    if (can("acknowledge")) html += button("Done · " + tr("记住了", "Got it"), "acknowledge", {primary: true, key: "power"});
    if (can("veto")) html += button("🚫 " + tr("请求否决", "Request veto"), "veto", {key: "veto"});
    if (can("veto_response")) html += button("🚫 " + tr("同意否决", "Accept veto"), "accept-veto", {primary: true, key: "veto"}) + button(tr("拒绝否决", "Refuse veto"), "refuse-veto", {key: "veto"});
    if (can("confirm_end")) html += button("Confirm result · " + view.ready_count + "/" + view.players.length, "confirm_end", {primary: true, key: "review"});
    let extra = "";
    if (view.phase === "review" && !can("next_round") && !view.own?.alive && view.phase !== "final_review") extra = '<p class="sh-note">' + esc(tr("你已被处决，等待其他玩家确认。", "You have been executed. Waiting for the other players.")) + "</p>";
    return (html ? '<div class="sh-controls">' + html + "</div>" : "") + extra + renderHand() + renderPeek();
  }

  function renderBanner() {
    return '<div class="sh-banner" aria-live="polite" data-sh-explain="phase"><strong>' + esc(phaseName()) + '</strong><p class="sh-prompt">'
      + esc(prompt()) + "</p>" + renderReview() + renderControls() + '<p class="sh-error" role="status" id="secretHitlerError"></p></div>';
  }

  function roleGoal(role) {
    return ({
      liberal: tr("与自由派一起颁布 5 张自由派政策，或找出并处决希特勒(🎩)。", "Enact five Liberal Policies with your team, or find and execute Hitler (🎩)."),
      fascist: tr("让 6 张法西斯政策通过，或在 3 张法西斯政策之后把希特勒(🎩)选为总理。", "Enact six Fascist Policies, or elect Hitler (🎩) Chancellor after three Fascist Policies."),
      hitler: tr("先表现得像可靠的自由派。场上有了 3 张法西斯政策后，你被选为总理就获胜。", "Look like a trustworthy Liberal. Once three Fascist Policies are enacted, you win by being elected Chancellor.")
    })[role] || "";
  }

  function renderPrivate() {
    const own = view.own;
    if (!own) return "";
    const head = '<div class="sh-private-head"><span class="sh-caption">' + esc(tr("你的身份 · 仅你可见", "Your role · private")) + '</span>'
      + button(revealed ? "Hide" : "Reveal", "reveal", {always: true, key: "identity"}) + "</div>";
    if (!revealed) {
      return '<aside class="sh-private" data-sh-explain="identity">' + head + '<p class="sh-covered">🔒 '
        + esc(tr("已遮盖。点 Reveal 查看身份、队友、调查结果和预览结果。", "Covered. Press Reveal to see your role, teammates, investigation results and peeks.")) + "</p></aside>";
    }
    const info = view.role_info[own.role] || {icon: "❓", name: "?", name_en: "?"};
    const mates = (own.teammates || []).map(mate => esc(name(mate.player_id)) + "（" + esc(roleLabel(mate.role)) + "）").join("、");
    const investigations = (own.investigations || []).map(record => "<li>" + esc(tr("第 ", "Round ") + record.round + tr(" 轮调查 ", " investigation: ") + name(record.target) + " → " + partyLabel(record.party)) + "</li>").join("");
    const peeks = (own.peeks || []).map(peek => "<li>" + esc(tr("第 ", "Round ") + peek.round + tr(" 轮预览：", " peek: ")) + peek.cards.map(policy => view.party_info[policy].icon).join(" ") + "</li>").join("");
    return '<aside class="sh-private" data-sh-explain="identity">' + head
      + '<div class="sh-role sh-role-' + esc(own.party) + '"><span class="sh-role-icon">' + info.icon + "</span><div><strong>" + esc(tr(info.name, info.name_en)) + "</strong><small>" + esc(partyLabel(own.party)) + "</small></div></div>"
      + "<p>" + esc(roleGoal(own.role)) + "</p>"
      + (mates ? "<p>" + esc(tr("你认出的人：", "You recognise: ")) + mates + "</p>" : "")
      + (own.role === "hitler" && view.player_count >= 7 ? "<p>" + esc(tr("7 人以上时你不认识普通法西斯。", "With seven or more players you do not know the ordinary Fascists.")) + "</p>" : "")
      + (own.alive ? "" : "<p>" + esc(tr("你已被处决，不能再投票或任职，但仍然跟随阵营分出胜负。", "You have been executed. You may no longer vote or hold office, but you still share your team's result.")) + "</p>")
      + (investigations ? "<h4>" + esc(tr("调查记录", "Investigations")) + "</h4><ul>" + investigations + "</ul>" : "")
      + (peeks ? "<h4>" + esc(tr("预览记录（从牌堆顶到底）", "Peeks (top to bottom)")) + "</h4><ul>" + peeks + "</ul>" : "")
      + "</aside>";
  }

  function renderResult() {
    if (!view.winning_team) return "";
    const liberal = view.winning_team === "liberal";
    const reason = ({
      liberal_policies: tr("5 张自由派政策全部颁布。", "Five Liberal Policies were enacted."),
      hitler_executed: tr("希特勒被处决。", "Hitler was executed."),
      fascist_policies: tr("6 张法西斯政策全部颁布。", "Six Fascist Policies were enacted."),
      hitler_elected: tr("已有 3 张以上法西斯政策时，希特勒当选总理。", "Hitler was elected Chancellor after three or more Fascist Policies.")
    })[view.win_reason] || "";
    const seats = view.players.map(entry => '<div class="sh-result-seat">' + esc(String(entry.seat).padStart(2, "0") + " · " + entry.name) + "<br>" + esc(roleLabel(entry.role))
      + (view.winner.includes(entry.player_id) ? " ✔" : "") + "</div>").join("");
    const policies = view.policy_history.map(record => "<li>" + esc(tr("第 ", "Round ") + record.round + tr(" 轮：", ": ")) + esc(partyLabel(record.policy))
      + esc(record.source === "chaos" ? tr("，选举混乱直接颁布", ", enacted by election chaos") : tr("，总统 ", ", President ") + name(record.president) + tr(" / 总理 ", " / Chancellor ") + name(record.chancellor)) + "</li>").join("");
    return '<section class="sh-result ' + (liberal ? "sh-result-liberal" : "sh-result-fascist") + '" data-sh-explain="result"><strong>'
      + (liberal ? "🕊️ " + esc(tr("自由派获胜", "Liberals win")) : "🐍 " + esc(tr("法西斯获胜", "Fascists win"))) + "</strong><p>" + esc(reason) + "</p>"
      + '<div class="sh-result-grid">' + seats + "</div>"
      + (policies ? "<ul class=\"sh-result-list\">" + policies + "</ul>" : "") + "</section>";
  }

  function renderLog() {
    return '<details class="sh-log" data-sh-explain="log"' + (logOpen ? " open" : "") + "><summary>Public Log · "
      + esc(tr("公开记录 ", "")) + view.log.length + "</summary><ol class=\"sh-records\">"
      + view.log.map(entry => "<li>" + esc(logText(entry)) + "</li>").join("") + "</ol></details>";
  }

  function focusKey() {
    const active = document.activeElement;
    if (!active || !surface.contains(active)) return null;
    if (active.dataset.shPlayer) return {player: active.dataset.shPlayer};
    if (active.dataset.shAction) return {action: active.dataset.shAction};
    if (active.dataset.shCard !== undefined) return {card: active.dataset.shCard};
    return null;
  }

  function restoreFocus(key) {
    if (!key) return;
    const selector = key.player ? '[data-sh-player="' + CSS.escape(key.player) + '"]'
      : (key.action ? '[data-sh-action="' + key.action + '"]' : '[data-sh-card="' + key.card + '"]');
    const node = surface.querySelector(selector);
    if (node && !node.disabled) node.focus({preventScroll: true});
  }

  function render() {
    if (!view) return;
    hideTip();
    const key = focusKey();
    const records = surface.querySelector(".sh-records");
    const logScroll = records?.scrollTop || 0;
    syncExplanations();
    const head = '<div class="sh-mast"><div><div class="sh-eyebrow">SECRET HITLER · ' + esc(tr("真人牌桌", "HUMAN TABLE")) + '</div><h3>' + esc(phaseName())
      + (view.round ? " · " + esc(tr("第 ", "Round ") + view.round + tr(" 轮", "")) : "") + '</h3></div><div class="sh-crest" aria-hidden="true">🏛️</div></div>';
    const body = '<div class="sh-layout"><section class="sh-main">' + renderTracks() + renderBanner() + renderSeats() + "</section>" + renderPrivate() + "</div>";
    surface.innerHTML = head + renderSteps() + renderResult() + body + renderLog();
    const nextRecords = surface.querySelector(".sh-records");
    if (nextRecords) nextRecords.scrollTop = logScroll;
    surface.querySelector(".sh-log")?.addEventListener("toggle", event => { logOpen = event.target.open; });
    document.body.classList.toggle("sh-needs-action", view.legal_actions.length > 0 && !pending);
    restoreFocus(key);
    explain?.refresh();
    hintWidget?.refresh();
  }

  /* ------------------------------------------------------------------ *
   * Hint
   * ------------------------------------------------------------------ */
  function hintData(lang) {
    const zh = lang !== "en";
    const items = [];
    if (!view || !view.own) return {summary: zh ? "牌局尚未开始。" : "The game has not started.", items};
    const role = view.own.role;
    const zone = view.hitler_zone;
    const add = (title, reason, next) => items.push({title, reason, next});
    switch (view.phase) {
      case "night":
        add(zh ? "先看身份" : "Check your role", zh ? "点 Reveal 看清自己的身份和队友，再点 Ready。" : "Press Reveal to see your role and teammates, then press Ready.");
        break;
      case "nomination":
        if (can("nominate")) {
          add(zh ? "提名总理候选人" : "Nominate a Chancellor",
            zone ? (zh ? "已经在危险区，优先提名被公开确认不是希特勒(🎩)的人。" : "You are in the danger zone. Prefer someone publicly confirmed not to be Hitler (🎩).")
              : (zh ? "优先提名你信任的人。带任期限制(🔒)的人本轮不能被提名。" : "Prefer someone you trust. Term-limited (🔒) players cannot be nominated this round."),
            zh ? "点选座位后在座位上确认。" : "Tap a seat and confirm on that seat.");
        } else {
          add(zh ? "等总统提名" : "Wait for the nomination", zh ? "现在是 " + name(view.president) + " 在提名。趁机问他打算提名谁、为什么。" : name(view.president) + " is nominating. Ask who they have in mind and why.");
        }
        break;
      case "election":
        if (can("vote")) {
          add(zh ? "给这届政府投票" : "Vote on this government",
            zone ? (zh ? "已有 3 张以上法西斯政策(🐍)。总理如果没有被确认不是希特勒(🎩)，投反对(❌)最安全。" : "Three or more Fascist Policies (🐍) are enacted. Unless the Chancellor is confirmed not Hitler (🎩), Nein (❌) is safest.")
              : (zh ? "看两位候选人是否可信。不确定时投反对(❌)不会立刻输，只会让选举计轨(🗳️)前进。" : "Judge whether both candidates are trustworthy. If unsure, Nein (❌) does not lose immediately but advances the election tracker (🗳️)."));
        } else {
          add(zh ? "等其他人投票" : "Wait for the ballots", zh ? "票型在全员提交后一起公开。" : "Ballots are revealed together once everyone has voted.");
        }
        break;
      case "review":
        add(zh ? "看清结果再继续" : "Read the result before continuing", zh ? "复核阶段会停住，所有存活玩家点 Next Round 才继续。" : "The review pauses until every living player presses Next Round.");
        break;
      case "legislative_president":
        if (can("discard")) {
          add(zh ? "总统弃牌" : "Presidential discard",
            role === "fascist" ? (zh ? "弃掉自由派政策(🕊️)能推进阵营目标，但过早暴露会被针对。" : "Discarding a Liberal Policy (🕊️) advances your team but exposes you early.")
              : (zh ? "弃掉一张法西斯政策(🐍)，尽量给总理留更多选择。" : "Discard a Fascist Policy (🐍) so the Chancellor has more choice."));
        } else {
          add(zh ? "总统在弃牌" : "The President is discarding", zh ? "之后可以要求总统(🏛️)公开说明他看到了什么。" : "Afterwards you can ask the President (🏛️) what they saw.");
        }
        break;
      case "legislative_chancellor":
        if (can("enact")) {
          add(zh ? "总理颁布" : "Chancellor enacts",
            role === "fascist" ? (zh ? "法西斯政策(🐍)已经够多时，颁布法西斯政策能逼出危险区。只有自由派政策时，请求否决(🚫)可以把它们烧掉。" : "With enough Fascist Policies (🐍) enacted, pass another one to force the danger zone. If you hold only Liberal Policies, request a veto (🚫) to burn them.")
              : (zh ? "有自由派政策(🕊️)就颁布它。两张都是法西斯政策(🐍)时，解锁了否决(🚫)就直接请求否决。" : "Enact a Liberal Policy (🕊️) if you hold one. With two Fascist Policies (🐍), request a veto (🚫) when it is unlocked."));
        } else {
          add(zh ? "总理在颁布" : "The Chancellor is enacting", zh ? "结果公布后，对照两位官员的说法找矛盾。" : "Compare the two officeholders' claims once the Policy is revealed.");
        }
        break;
      case "veto_response":
        add(zh ? "回应否决请求" : "Answer the veto",
          role === "fascist" ? (zh ? "两张都是自由派政策(🕊️)就同意否决(🚫)，把它们烧掉。" : "Accept the veto (🚫) if both tiles are Liberal (🕊️) so they are burned.")
            : (zh ? "两张里没有自由派政策(🕊️)就同意否决(🚫)，否则拒绝。" : "Accept the veto (🚫) if neither tile is Liberal (🕊️), otherwise refuse."));
        break;
      case "power_investigate":
        add(zh ? "选择调查对象" : "Choose who to investigate", zh ? "调查(🔍)只显示党籍，分不出普通法西斯和希特勒(🎩)。选最可疑、还没被调查过的人，结果只有你能看到。" : "An investigation (🔍) shows party membership only and cannot separate an ordinary Fascist from Hitler (🎩). Pick the most suspicious player who has not been investigated.");
        break;
      case "power_special_election":
        add(zh ? "指定下一轮总统" : "Name the next President",
          role === "fascist" ? (zh ? "把总统位子(🏛️)交给希特勒(🎩)或其他队友。" : "Hand the presidency (🏛️) to Hitler (🎩) or another teammate.")
            : (zh ? "把总统位子(🏛️)交给你信任的人。特别选举之后轮转回到你左手边。" : "Hand the presidency (🏛️) to someone you trust. Rotation resumes to your left afterwards."));
        break;
      case "power_execute":
        add(zh ? "选择处决对象" : "Choose who to execute",
          role === "fascist" ? (zh ? "处决(💀)一个看起来最像好人的自由派，不要碰队友和希特勒(🎩)。" : "Execute (💀) a Liberal who looks most trustworthy and avoid your teammates and Hitler (🎩).")
            : (zh ? "如果你调查到过法西斯党籍，就处决(💀)那个人，否则处决最可疑的人。" : "If you found a Fascist membership card, execute (💀) that player. Otherwise pick the most suspicious."));
        break;
      case "power_peek":
        add(zh ? "记住牌堆顶 3 张" : "Memorise the top three", zh ? "按顺序记下这 3 张政策。之后可以照实说，也可以撒谎。" : "Note the order of these three Policies. Later you may tell the truth or lie.");
        break;
      case "final_review":
      case "game_over":
        add(zh ? "确认终局" : "Confirm the result", zh ? "所有人点 Confirm result 后牌局才正式结束。" : "The game closes only after everyone presses Confirm result.");
        break;
      default:
        break;
    }
    if (view.election_tracker >= 2 && !view.winning_team) {
      add(zh ? "选举计轨快满了" : "The election tracker is nearly full", zh ? "再否决一次政府就会触发混乱，牌堆顶的政策直接颁布，任期限制(🔒)也会清空。" : "One more failed government causes chaos, which enacts the top Policy and clears all term limits (🔒).");
    }
    if (view.veto_unlocked && !view.winning_team) {
      add(zh ? "否决权已解锁" : "Veto is unlocked", zh ? "总理(⚖️)可以请求否决(🚫)，总统(🏛️)同意后两张都弃掉，选举计轨前进一格。" : "The Chancellor (⚖️) may request a veto (🚫). If the President (🏛️) agrees, both tiles are discarded and the election tracker advances.");
    }
    const summary = ({
      liberal: zh ? "你是自由派(🕊️)。目标是把自由派政策推到 5 张，或者找出并处决(💀)希特勒(🎩)。" : "You are a Liberal (🕊️). Reach five Liberal Policies or find and execute (💀) Hitler (🎩).",
      fascist: zh ? "你是法西斯(🐍)。目标是把法西斯政策推到 6 张，或者在 3 张之后把希特勒(🎩)选为总理(⚖️)。" : "You are a Fascist (🐍). Reach six Fascist Policies or elect Hitler (🎩) Chancellor (⚖️) after three.",
      hitler: zh ? "你是希特勒(🎩)。先装成可靠的自由派，等 3 张法西斯政策后再被选为总理(⚖️)。" : "You are Hitler (🎩). Look like a reliable Liberal and get elected Chancellor (⚖️) after three Fascist Policies."
    })[role] || "";
    return {summary, items, caveat: zh ? "提示只根据公开信息和你的私密信息给出，不替你做决定。" : "Hints use only public information and your own private knowledge. The decision is yours."};
  }

  function renderHint(lang) {
    const data = hintData(lang);
    return (data.summary ? '<p class="sh-hint-summary">' + esc(data.summary) + "</p>" : "")
      + '<ol class="sh-hint-list">' + data.items.map(item => "<li><strong>" + esc(item.title) + "</strong><p>" + esc(item.reason) + "</p>"
        + (item.next ? '<p class="sh-hint-next">' + esc(item.next) + "</p>" : "") + "</li>").join("") + "</ol>"
      + (data.caveat ? '<p class="sh-hint-caveat">' + esc(data.caveat) + "</p>" : "");
  }

  hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
    gameId: GAME_ID, button: hintButton,
    title: {zh: "揭秘希特勒 · 提示", en: "Secret Hitler · Hint"},
    render: renderHint
  }) : null;

  /* ------------------------------------------------------------------ *
   * Interaction
   * ------------------------------------------------------------------ */
  function submit(fields) {
    if (!enabled() || !view || typeof sendAction !== "function") return;
    pending = true;
    clearTimeout(pendingTimer);
    sendAction({...fields, game_token: view.game_token, window_id: view.window_id});
    pendingTimer = setTimeout(() => { pending = false; render(); }, 6000);
    render();
  }

  function handleSeat(playerId) {
    const entry = player(playerId);
    if (!entry || !view) return;
    const mode = targetMode();
    if (mode && enabled() && (view.targets?.[mode] || []).includes(playerId)) {
      targetDraft = targetDraft === playerId ? null : playerId;
      render();
      return;
    }
    const node = surface.querySelector('[data-sh-player="' + CSS.escape(playerId) + '"]');
    showTipText(seatTipText(entry), node);
  }

  surface.addEventListener("click", event => {
    const seat = event.target.closest("[data-sh-player]");
    if (seat) { handleSeat(seat.dataset.shPlayer); return; }
    const card = event.target.closest("[data-sh-card]");
    if (card && !card.disabled) {
      const index = Number.parseInt(card.dataset.shCard, 10);
      cardDraft = cardDraft === index ? null : index;
      render();
      return;
    }
    const action = event.target.closest("[data-sh-action]")?.dataset.shAction;
    if (!action) {
      if (!event.target.closest("button,details,summary,[data-sh-tip]") && (targetDraft !== null || cardDraft !== null)) {
        targetDraft = null;
        cardDraft = null;
        render();
      }
      showTip(event);
      return;
    }
    if (action === "reveal") { revealed = !revealed; render(); return; }
    if (action === "cancel") { targetDraft = null; cardDraft = null; render(); return; }
    if (!enabled()) return;
    if (action === "confirm-target") {
      const mode = targetMode();
      if (mode && targetDraft) submit({type: mode, target: targetDraft});
      return;
    }
    if (action === "confirm-card") {
      if (cardDraft === null) return;
      if (can("discard")) submit({type: "discard", index: cardDraft});
      else if (can("enact")) submit({type: "enact", index: cardDraft});
      return;
    }
    if (action === "ready" || action === "next_round" || action === "confirm_end" || action === "acknowledge" || action === "veto") {
      submit({type: action});
      return;
    }
    if (action === "ja" || action === "nein") { submit({type: "vote", choice: action}); return; }
    if (action === "accept-veto") { submit({type: "veto_response", accept: true}); return; }
    if (action === "refuse-veto") { submit({type: "veto_response", accept: false}); }
  });

  surface.addEventListener("pointerover", event => { if (event.pointerType === "mouse") showTip(event); });
  surface.addEventListener("pointerout", event => {
    if (event.pointerType === "mouse" && !event.relatedTarget?.closest?.("[data-sh-tip]")) hideTip();
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) { revealed = false; hideTip(); render(); } });
  document.addEventListener("obg:help-lang", () => { if (view) render(); });
  helpButton?.addEventListener("click", () => { explain?.exit(); help?.open(); });
  hintButton?.addEventListener("click", () => { explain?.exit(); hintWidget?.open(); });
  explainButton?.addEventListener("click", () => explain?.toggle());

  /* ------------------------------------------------------------------ *
   * Room wiring
   * ------------------------------------------------------------------ */
  window.secretHitlerDebug = {
    snapshot: () => (view ? {
      phase: view.phase, round: view.round, legal: view.legal_actions, window_id: view.window_id,
      revision: view.revision, winning_team: view.winning_team, game_over: view.game_over
    } : null)
  };

  window.renderSecretHitlerGameState = data => {
    if (data?.view?.game_id !== GAME_ID) return;
    if (typeof currentGameType !== "undefined" && currentGameType !== GAME_ID) return;
    if (data.room_id && typeof currentRoomState !== "undefined" && currentRoomState?.room_id !== data.room_id) return;
    const next = data.room_id + ":" + data.view.game_token + ":" + data.view.window_id + ":" + data.view.you;
    const changed = next !== signature;
    if (changed) {
      targetDraft = null;
      cardDraft = null;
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

  window.showSecretHitlerHeaderActions = visible => {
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
      const error = document.getElementById("secretHitlerError");
      if (error) error.textContent = data?.message || data?.error || "Action rejected. Please check your choice.";
    });
    socket.on("disconnect", () => { pending = false; revealed = false; render(); });
    socket.on("connect", () => { if (view) render(); });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === GAME_ID) window.renderSecretHitlerGameState(lastGameStatePayload);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize, {once: true});
  else initialize();
})();
