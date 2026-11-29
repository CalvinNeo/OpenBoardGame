(() => {
  "use strict";
  const element = suffix => document.getElementById(`codenames${suffix}`);
  const panel = element("Panel");
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"})[character]);
  const teamName = team => team === "red" ? "◆ Red" : "● Blue";
  const identityName = identity => ({red: "◆ Red agent", blue: "● Blue agent", neutral: "○ Bystander", assassin: "✕ Assassin"})[identity] || "Unidentified";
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
  let inspected = null;
  const pictures = () => view?.edition === "pictures";
  const totalAgents = team => view.agent_totals?.[team] ?? ((pictures() ? 8 : 9) - Number(team !== view.starting_team));
  const pictureUrl = card => `/static/codenames/pictures/${/^p\d{3}$/.test(card.picture_id) ? card.picture_id : "p001"}.svg?v=2`;
  const connected = () => socket.connected && roomSessionReady;
  const can = kind => Boolean(view && view.legal_actions.includes(kind) && connected() && !pending);
  const helpConfig = {
    gameId: "codenames",
    title: {zh: "行动代号 · Codenames", en: "Codenames"},
    basic: {
      win: {zh: "先找出己方全部特工的一队获胜，碰到刺客的一队立即失败。", en: "Find every agent of your team first to win, but contacting the assassin immediately loses the game."},
      turn: {zh: "情报员给出一个词和一个数字，队员讨论后逐个确认猜测词卡或图片，也可以在至少猜一次之后结束回合。", en: "Your spymaster gives one word and a number, then operatives discuss and confirm word or picture guesses one at a time, stopping after at least one guess if they wish."},
      key: {zh: "把一个线索关联到多个己方词语或图片，同时避开对手、路人和刺客，是获胜的关键。", en: "Connect several friendly words or pictures with one clue while avoiding opponents, bystanders, and the assassin."}
    },
    sections: [
      {id: "pictures", label: {zh: "黑白图形版", en: "Pictures edition"}, html: {
        zh: "<p>房主在独立设置页选择 Pictures 即可使用图形版，任务开始后不可更换。图形版使用 5×4 的 20 张图，先手 8 位特工，后手 7 位特工，另有 4 位路人和 1 位刺客。文字版仍使用 25 张词卡和 9/8/7/1 的身份分布。</p><p>40 张原创黑白组合图把不同事物融合，让形状、动作、功能和意境都可以成为联想方向。它们不是原版卡面的复制，也没有唯一正确名称。卡片只标序号，不显示预设答案，图片里的物体名称可以直接作线索，不能利用序号、坐标、隐藏身份或现实中的暗示。</p><p>所有人都能点击图片打开大图，Previous 和 Next 只在本地浏览。Back to board 关闭大图并保留当前选择，Esc 或点遮罩关闭并取消选择。只有当前队员的 Confirm guess 才会真正揭晓。图片加载失败时可点 Retry image 重试。中英文选择控制练习机器人的线索语言，不会改变卡面。</p>",
        en: "<p>The host selects Pictures on the separate setup screen, before the mission begins. Pictures uses a 5×4 grid of 20 cards, with 8 starting agents, 7 opposing agents, 4 bystanders, and 1 assassin. Words keeps 25 cards and the 9/8/7/1 distribution.</p><p>Forty original black-and-white composite drawings combine objects into visual associations through shapes, actions, functions, and atmosphere. They are not copies of commercial cards and have no single correct name. Only card numbers are shown, never preset answers. You may name depicted objects in a clue, but not use card numbers, coordinates, secret identities, or gestures.</p><p>Anyone can tap a picture to enlarge it. Previous and Next only browse locally. Back to board keeps the current selection, while Esc or the backdrop closes and cancels it. Only an active operative's Confirm guess reveals a card. If an image fails to load, tap Retry image. The Chinese or English setting controls practice bots' clue language, not the artwork.</p>"}},
      {id: "teams", label: {zh: "组队与身份", en: "Teams and identities"}, html: {
        zh: "<p>两种版本均支持 4–8 人。Start 后进入独立设置页，每队至少两人且恰有一位情报员，房主选择版本及语言后点击 Begin mission。相邻座位默认分到不同队。</p><p>只有两位情报员能看到未揭晓卡片的身份。红方特工(◆)与蓝方特工(●)分别属于两队，路人(○)会结束回合，刺客(✕)会导致立即失败。先手随机决定。文字版先手有 9 位特工、后手 8 位，另有 7 位路人和 1 位刺客。图形版分别为 8、7、4 和 1 位。</p>",
        en: "<p>Both editions support 4–8 players. Start opens a separate setup screen. Each team needs at least two people and exactly one spymaster. The host chooses the edition and language, then clicks Begin mission. Consecutive seats default to opposite teams.</p><p>Only the two spymasters see unrevealed identities. Red agents (◆) and Blue agents (●) belong to the two teams, a Bystander (○) ends the turn, and the Assassin (✕) loses the game immediately. Starting teams are random. Words has 9 starting agents, 8 opposing agents, 7 bystanders, and 1 assassin. Pictures has 8, 7, 4, and 1 respectively.</p>"}},
      {id: "clues", label: {zh: "合法线索", en: "Giving clues"}, html: {
        zh: "<p>线索必须是一个连续的词，只能含文字，不含空格、数字或标点。数字说明关联了多少张卡片。线索必须与词义或画面内容有关，不能利用卡片位置、身份颜色、拼写、字母数量、谐音、翻译或表情暗示。情报员给出线索后不能再补充暗示。</p><p>文字版任何未揭晓词卡的完整词或其中一部分都不能作为线索，反过来包含词卡的线索也不合法。已揭晓的词不再限制线索。图形版允许使用画中物体的名称，不存在唯一标准答案。服务器检查文字版的字面重合，词义、词形变化、专有名词等边界由玩家共同裁定。</p><p>普通数字为 1–9，最多猜数字加一次。数字零表示线索不关联任何己方卡片，仍可不限次数猜测。无限(∞)表示不告知关联数量，也不限次数。两者都必须至少猜一次，猜错仍会结束回合。</p>",
        en: "<p>A clue is one continuous word containing letters only, with no spaces, numbers, or punctuation. Its number indicates how many cards it connects. Clues must refer to meaning or artwork, not position, identity color, spelling, letter count, soundalikes, translations, or gestures. The spymaster stays silent afterwards.</p><p>In Words, you cannot use an unrevealed word, part of it, or a clue containing it. Revealed words no longer restrict clues. Pictures allows depicted object names and has no single correct answer. The server checks literal overlaps in Words. Players adjudicate meaning, related word forms, and proper names together.</p><p>Normal counts are 1–9 and allow at most that many guesses plus one. Zero means no friendly cards relate to the clue and allows unlimited guesses. Unlimited (∞) hides the intended count and also allows unlimited guesses. Both still require at least one guess, and a wrong guess still ends the turn.</p>"}},
      {id: "resolution", label: {zh: "猜词与结算", en: "Guessing and results"}, html: {
        zh: "<p>队员先点击词卡，再在棋盘下方原地确认。点空白处、Cancel 或 Esc 可取消，滑动不会选中卡片。任何一位己方队员确认即可代表全队提交。猜中己方特工可以继续，猜中对方特工会帮助对方并结束回合，路人也会结束回合。</p><p>任意一队最后一位特工被揭晓时，该队立即获胜，即使是被对手猜出的。刺客优先判负。回合结束后保留棋盘和线索，所有人点击 Next Round 后才切换队伍。终局公开全部身份，并显示双方已找到及剩余人数与胜负原因，所有人 Confirm result 后 Room Control 才开放 Play Again。</p><p>练习机器人使用本地原创词库的语义标签选择线索和猜词，不依赖模型服务。队员机器人只能读取自己的公开视角，不能偷看身份。它不能理解任意真人线索，必要时会盲猜，请优先与真人一起体验。</p>",
        en: "<p>Tap a word, then confirm just below the grid. Blank space, Cancel, or Esc cancels selection, and scrolling never selects a card. Any friendly operative may submit the team's choice. A friendly agent lets you continue, an opponent agent helps the other team and ends your turn, and a bystander also ends it.</p><p>A team wins immediately when its last agent is revealed, even by an opponent. The assassin takes priority and loses the game. At turn end the board and clue stay visible until everyone clicks Next Round. The final result reveals the full key, both teams' found and remaining counts, and the reason for victory. Everyone must Confirm result before Room Control offers Play Again.</p><p>Practice bots use semantic tags from this original local word deck, without a model service. Operative bots only use their public view, never secret identities. They cannot understand arbitrary human clues and may guess blindly, so human teams are recommended.</p>"}}
    ]
  };
  const explanations = {
    edition: {zh: "文字版是 25 张词卡。图形版是 20 张原创黑白组合图，身份为先手 8、后手 7、路人 4、刺客 1，图案没有预设答案。只能由房主在任务开始前选择。", en: "Words uses 25 word cards. Pictures uses 20 original monochrome composite drawings with 8 starting agents, 7 opposing agents, 4 bystanders, and 1 assassin. Pictures have no preset answer. Only the host can choose before the mission."},
    roles: {zh: "选择红方(◆)或蓝方(●)的身份。情报员能看全部身份，只能给线索。队员看不到未揭晓身份，负责猜词。每队需要一位情报员和至少一位队员。", en: "Choose Red (◆) or Blue (●), as spymaster or operative. Spymasters see the key and give clues. Operatives cannot see hidden identities and make guesses. Each team needs one spymaster and at least one operative."},
    language: {zh: "文字版选择中文或英文词库，图形版选择练习机器人出线索的语言，卡面没有文字或标准答案。只能在独立开局设置页更改。", en: "Words selects the Chinese or English word deck. Pictures selects practice bots' clue language, without adding labels or answers to the artwork. This setting is only available before the mission."},
    begin: {zh: "每队一位情报员和至少一位队员后，房主开始任务。文字版发 25 张词卡，先手 9 位特工、后手 8 位。图形版发 20 张图片，先手 8 位、后手 7 位，先手均随机。", en: "The host starts once each team has one spymaster and at least one operative. Words deals 25 cards with 9 starting agents and 8 opposing agents. Pictures deals 20 images with 8 and 7 agents. Starting teams are random."},
    scores: {zh: "红方(◆)和蓝方(●)的大数字表示尚未找出的己方特工人数。先降到零的一队获胜。", en: "The large Red (◆) and Blue (●) numbers show agents still to find. The first team to reach zero wins."},
    clue: {zh: "情报员给一个与内容相关的词和一个数字。文字版禁止与未揭晓词卡字面重合。图形版可以描述图中物体，但不能利用序号、坐标或身份暗示。之后情报员保持沉默。", en: "Give one content-based word and a number. Words forbids overlap with unrevealed words. Pictures allows depicted object names but forbids card numbers, coordinates, or identity hints. The spymaster stays silent afterwards."},
    number: {zh: "数字 1–9 允许最多数字加一次猜测。零和无限(∞)没有次数上限。至少猜一次才可主动结束回合。", en: "A count of 1–9 permits that many guesses plus one. Zero and Unlimited (∞) remove the cap. You must guess at least once before ending your turn."},
    key: {zh: "情报员看到私密身份板，队员与旁观者只看已揭晓身份。终局才公开全部身份。实色表示所属身份，虚线及删除线表示已揭晓。", en: "Spymasters see the secret key. Operatives and spectators see only revealed identities until the result. Color indicates identity, while dashed borders and struck words mark revealed cards."},
    card: {zh: "身份包括红方特工(◆)、蓝方特工(●)、路人(○)和刺客(✕)。己方允许继续，对方与路人结束回合，刺客判负。图片可点击放大，每张都是无标准答案的黑白组合图，只有 Confirm guess 才揭晓。", en: "Identities are Red agent (◆), Blue agent (●), Bystander (○), and Assassin (✕). Friendly agents allow another guess, opponents and bystanders end the turn, and the assassin loses. Pictures enlarge on tap and have no preset answer. Only Confirm guess reveals them."},
    guess: {zh: "确认选中词，代表全队正式接触该身份。所有玩家会同时看到结果。情报员不能猜词，其他队伍不能代猜。", en: "Commit the selected word for your whole team. Everyone sees the identity together. Spymasters and the opposing team cannot guess for you."},
    end: {zh: "至少猜一次后，队员可以放弃剩余次数。保留当前线索和揭晓结果，所有人确认后才换对手回合。", en: "After at least one guess, operatives may forfeit remaining guesses. The clue and reveals stay visible until everyone confirms the turn end."},
    next: {zh: "Next Round 确认看过本回合结果，所有人确认后才切换队伍。Confirm result 确认终局结算，全部确认后才可 Play Again，不再弹出额外确认框。", en: "Next Round acknowledges this turn's reveals. Everyone must confirm before teams switch. Confirm result acknowledges final scoring. Play Again becomes available only after everyone confirms, without another confirmation dialog."},
    result: {zh: "终局显示胜方、原因、两队找到和剩余的特工人数，并公开所有身份。找到最后一位特工立即获胜，碰到刺客立即失败。", en: "The result shows the winning team, reason, agents found and remaining for both teams, and the complete key. Finding the last agent wins immediately. Contacting the assassin loses immediately."},
    history: {zh: "可折叠并滚动的公开记录，只包含已经公布的线索与已经揭晓的词卡。不会显示隐藏身份或机器人思考。", en: "This collapsible, scrollable public log contains announced clues and revealed words only. It never includes hidden identities or bot reasoning."}
  };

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
    if (!target?.dataset.cnTip) return;
    const tooltip = element("Tooltip");
    tooltip.textContent = target.dataset.cnTip;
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
    socket.emit("game:action", {action: {type, game_token: view.game_token, revision: view.revision, ...fields}});
    renderControls();
    pendingTimer = setTimeout(() => { clearPending(); setError("No response yet. Reconnect before retrying if the connection was lost."); renderControls(); }, 8000);
  }
  function renderSelection() {
    element("Selection").hidden = selected === null || !can("guess");
    element("SelectedWord").textContent = selected === null ? "" : view.board[selected].word;
    panel.querySelectorAll("[data-cn-index]").forEach(card => {
      const active = Number(card.dataset.cnIndex) === selected;
      card.classList.toggle("cn-selected", active);
      card.setAttribute("aria-pressed", String(active));
    });
  }
  function renderControls() {
    if (!view) return;
    element("Language").disabled = !can("language");
    element("Edition").disabled = !can("edition");
    element("Begin").disabled = !can("begin") || !view.teams_valid;
    element("ClueWord").disabled = !can("clue");
    element("ClueNumber").disabled = !can("clue");
    element("SendClue").disabled = !can("clue");
    element("EndTurn").hidden = !view.legal_actions.includes("guess");
    element("EndTurn").disabled = !can("end_turn");
    const reviewing = ["turn_end", "result", "game_over"].includes(view.phase);
    element("Next").hidden = !reviewing;
    const confirmed = view.confirmations.includes(view.you);
    element("Next").textContent = confirmed ? "Confirmed ✓" : view.phase === "turn_end" ? "Next Round" : "Confirm result";
    element("Next").disabled = !can(view.phase === "turn_end" ? "next_round" : "confirm_result");
    panel.querySelectorAll("[data-cn-team]").forEach(button => { button.disabled = !can("choose_role") || button.dataset.cnOccupied === "true"; });
    panel.querySelectorAll("[data-cn-index]").forEach(button => {
      if (pictures()) button.removeAttribute("aria-disabled");
      else button.setAttribute("aria-disabled", String(!can("guess") || view.board[Number(button.dataset.cnIndex)].revealed));
    });
    document.body.classList.toggle("cn-needs-action", connected() && view.phase !== "setup" && view.legal_actions.length > 0);
    renderSelection();
    renderPictureDialog();
  }
  function renderPictureDialog() {
    if (inspected === null || !view || !pictures()) return;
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
    element("PictureIdentity").textContent = `${identityName(card.identity)}${card.revealed ? " · Revealed" : ""}`;
    element("PictureGuess").hidden = !can("guess") || card.revealed;
    element("PictureGuess").disabled = pending;
  }
  function closePicture(cancel = false) {
    inspected = null;
    element("PictureDialog").close();
    element("PictureLarge").removeAttribute("src");
    element("PictureLarge").alt = "";
    element("PictureIdentity").textContent = "";
    element("PictureTitle").textContent = "Image";
    delete element("PictureLarge").dataset.pictureId;
    element("PictureLarge").hidden = false;
    element("PictureFailure").hidden = true;
    if (cancel) selected = null;
    if (view) renderSelection();
  }
  function inspectPicture(index) {
    inspected = (index + view.board.length) % view.board.length;
    if (can("guess") && !view.board[inspected].revealed) selected = inspected;
    else selected = null;
    hideTip();
    renderSelection();
    renderPictureDialog();
    if (!element("PictureDialog").open) element("PictureDialog").showModal();
  }
  function cardMarkup(card, index) {
    const tip = !pictures() && (!view.legal_actions.includes("guess") || card.revealed)
      ? ` data-cn-tip="${identityName(card.identity)}${card.revealed ? " · Already revealed" : card.identity ? " · Not yet revealed" : " · Only spymasters see the key"}"` : "";
    const content = pictures()
      ? `<img class="cn-card-picture" src="${pictureUrl(card)}" alt="Original black-and-white drawing, ${escapeHtml(card.word)}" draggable="false" /><span class="cn-image-error" hidden>Retry image</span>`
      : `<span class="cn-card-word">${escapeHtml(card.word)}</span>`;
    return `<button type="button" class="cn-card${pictures() ? " cn-picture-card" : ""}${card.revealed ? " cn-revealed" : ""}" data-cn-index="${index}" data-cn-explain="card" data-identity="${card.identity || "hidden"}"${tip} aria-label="${escapeHtml(card.word)} · ${identityName(card.identity)}${card.revealed ? " · Revealed" : ""}${pictures() ? " · Enlarge image" : ""}">${content}<span class="cn-card-label">${pictures() ? `${String(index + 1).padStart(2, "0")} · ` : ""}${card.revealed ? "✓ " : ""}${card.identity ? identityName(card.identity).replace(" agent", "") : pictures() ? "Inspect" : String(index + 1).padStart(2, "0")}</span></button>`;
  }
  function render() {
    if (!view) return;
    const setup = view.phase === "setup";
    const finished = ["result", "game_over"].includes(view.phase);
    const own = view.players.find(member => member.player_id === view.you);
    panel.classList.toggle("cn-pictures", pictures());
    element("Eyebrow").textContent = setup ? "FIELD OPERATIONS / MISSION SETUP" : pictures() ? "VISUAL INTELLIGENCE / 20 PICTURES" : "FIELD OPERATIONS / 25 CODENAMES";
    element("Waiting").hidden = true;
    element("Content").hidden = false;
    element("Setup").hidden = !setup;
    element("Mission").hidden = setup;
    element("Turn").textContent = setup ? "PRE-FLIGHT" : `TURN ${String(view.turn).padStart(2, "0")}`;
    element("Headline").textContent = setup ? "Build your intelligence team." : finished ? "Mission debrief." : `${view.active_team === "red" ? "Red" : "Blue"} team, make contact.`;
    element("Teams").innerHTML = ["red", "blue"].map(team => `<section class="cn-team cn-${team}"><h4>${teamName(team)}</h4>${view.players.filter(member => member.team === team).map(member => `<p title="${escapeHtml(member.name)}">${escapeHtml(member.name)}${member.player_id === view.you ? " · You" : ""}<br><small>${member.role === "spymaster" ? "Spymaster" : "Operative"}${member.is_bot ? " · Bot" : ""}</small></p>`).join("")}</section>`).join("");
    if (setup) {
      element("Board").replaceChildren();
      element("ResultTeams").replaceChildren();
      element("ClueDisplay").textContent = "";
      element("Language").value = view.language;
      element("Edition").value = view.edition || "words";
      element("LanguageLabel").textContent = pictures() ? "Bot clue language" : "Word deck";
      element("RoleChoices").innerHTML = ["red", "blue"].map(team => `<div class="cn-role-team" data-team="${team}">${["spymaster", "operative"].map(role => {
        const occupied = role === "spymaster" && view.players.some(member => member.team === team && member.role === role && member.player_id !== view.you);
        return `<button type="button" data-cn-team="${team}" data-cn-role="${role}" data-cn-occupied="${occupied}" aria-pressed="${own?.team === team && own?.role === role}">${teamName(team)} · ${role === "spymaster" ? "Spymaster" : "Operative"}${occupied ? " · Taken" : ""}</button>`;
      }).join("")}</div>`).join("");
      const host = view.players.find(member => member.player_id === view.host);
      element("SetupStatus").textContent = view.teams_valid ? `Teams ready. ${host.name} can begin the mission.` : "Each team needs one spymaster and at least one operative.";
    } else {
      element("Scores").innerHTML = ["red", "blue"].map(team => `<div class="cn-score cn-${team}${view.active_team === team ? " cn-active" : ""}" data-cn-tip="Agents still to find. Reach zero to win." tabindex="0"><span>${teamName(team)}<small>${view.starting_team === team ? "Starting team · " : ""}${totalAgents(team)} agents</small></span><strong>${view.remaining[team]}</strong></div>`).join("");
      element("Role").textContent = own ? `${teamName(own.team)} · ${own.role === "spymaster" ? "Spymaster" : "Operative"}` : "Spectator";
      element("Phase").textContent = ({clue: "Awaiting clue", guess: "Make contact", turn_end: "Turn complete", result: "Confirm debrief", game_over: "Mission complete"})[view.phase];
      element("ClueForm").hidden = !view.legal_actions.includes("clue");
      element("ClueDisplay").hidden = view.phase === "clue" && own?.role === "spymaster" && own.team === view.active_team;
      element("ClueDisplay").innerHTML = view.clue ? `${escapeHtml(view.clue.word)} <b>${view.clue.number === "unlimited" ? "∞" : view.clue.number}</b>` : "Waiting for your next lead…";
      element("KeyLabel").textContent = finished ? "Full key revealed" : own?.role === "spymaster" ? "Private spymaster key" : "Identities hidden";
      element("KeyLabel").dataset.cnTip = "Only spymasters see unrevealed identities. Dashed cards are already revealed.";
      element("Board").innerHTML = view.board.map(cardMarkup).join("");
      element("Status").textContent = !connected() ? "Disconnected. Use Reconnect." : ["turn_end", "result", "game_over"].includes(view.phase) ? `${view.confirmations.length} / ${view.players.length} confirmed` : view.phase === "guess" ? `${view.guesses} guessed · ${view.guess_limit === null ? "No guess limit" : `${Math.max(0, view.guess_limit - view.guesses)} guesses left`}` : "Spymaster is preparing a clue.";
      element("Result").hidden = !finished;
      if (finished) {
        element("ResultTitle").textContent = `${teamName(view.winning_team)} wins`;
        element("ResultReason").textContent = view.end_reason === "assassin" ? `${teamName(view.active_team)} contacted the assassin (✕).` : "All winning team's agents have been found.";
        element("ResultTeams").innerHTML = ["red", "blue"].map(team => {
          const total = totalAgents(team);
          return `<p class="cn-${team}"><strong>${teamName(team)}</strong> · ${total - view.remaining[team]} / ${total} found · ${view.remaining[team]} remaining<br>${view.players.filter(member => member.team === team).map(member => escapeHtml(member.name)).join(", ")}</p>`;
        }).join("");
      }
    }
    const historyScroll = element("HistoryRows").scrollTop;
    element("HistoryRows").innerHTML = [...view.history].reverse().map(entry => `<li><span class="cn-${entry.team}">T${entry.turn} ${teamName(entry.team)}</span> · ${entry.type === "clue" ? `Clue: <strong>${escapeHtml(entry.word)}</strong> / ${entry.number === "unlimited" ? "∞" : entry.number}` : entry.type === "guess" ? `${escapeHtml(entry.word)} → ${identityName(entry.identity)}` : "Ended turn"}</li>`).join("");
    element("HistoryRows").scrollTop = historyScroll;
    renderControls();
  }
  function clearState() {
    closePicture(true);
    clearPending();
    hideTip();
    explain?.exit();
    view = null;
    roomKey = null;
    selected = null;
    gesture = null;
    element("Board").replaceChildren();
    element("RoleChoices").replaceChildren();
    element("ResultTeams").replaceChildren();
    element("ClueDisplay").textContent = "";
    element("Teams").replaceChildren();
    element("HistoryRows").replaceChildren();
    element("Content").hidden = true;
    element("Waiting").hidden = false;
    element("ClueWord").value = "";
    setError();
    document.body.classList.remove("cn-needs-action");
  }
  window.renderCodenamesGameState = data => {
    if (data.game_type !== "codenames" || currentGameType !== "codenames" || data.room_id !== roomId || !data.view) return;
    if (view && roomKey === data.room_id && view.game_token === data.view.game_token && data.view.revision < view.revision) return;
    const changed = !view || view.game_token !== data.view.game_token || view.revision !== data.view.revision;
    if (changed) { closePicture(true); selected = null; clearPending(); hideTip(); setError(); }
    if (!view || view.game_token !== data.view.game_token || view.turn !== data.view.turn) element("ClueWord").value = "";
    roomKey = data.room_id;
    view = data.view;
    render();
  };
  window.showCodenamesHeaderActions = visible => {
    element("HeaderActions").style.display = visible ? "flex" : "none";
    if (!visible) clearState();
  };
  function initialize() {
    if (typeof window.obgCreateHelp === "function" && typeof window.obgCreateExplain === "function") {
      const help = window.obgCreateHelp(helpConfig);
      explain = window.obgCreateExplain({gameId: "codenames", attribute: "data-cn-explain", explanations: explanations,
        button: element("ExplainBtn"), root: () => panel, bypass: ["#codenamesHelpBtn", "#codenamesExplainBtn", "#codenamesPictureClose"]});
      element("HelpBtn").addEventListener("click", () => { explain.exit(); help.open(); });
      element("ExplainBtn").addEventListener("click", () => { selected = null; renderSelection(); explain.toggle(); });
    }
    document.addEventListener("pointerdown", event => {
      if (!panel.contains(event.target)) return;
      gesture = {id: event.pointerId, x: event.clientX, y: event.clientY, moved: false,
        touch: event.pointerType !== "mouse", tip: event.target.closest?.("[data-cn-tip]")};
      suppressClick = false;
    }, true);
    document.addEventListener("pointermove", event => { if (gesture && gesture.id === event.pointerId && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 8) gesture.moved = true; }, true);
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
    panel.addEventListener("pointerover", event => { if (event.pointerType === "mouse") showTip(event.target.closest?.("[data-cn-tip]")); });
    panel.addEventListener("pointerout", hideTip);
    panel.addEventListener("focusin", event => showTip(event.target.closest?.("[data-cn-tip]")));
    panel.addEventListener("focusout", hideTip);
    panel.addEventListener("click", event => {
      if (suppressClick && event.detail) { event.preventDefault(); event.stopImmediatePropagation(); suppressClick = false; }
    }, true);
    panel.addEventListener("click", event => {
      const card = event.target.closest("[data-cn-index]");
      if (card && pictures()) {
        const image = card.querySelector("img");
        if (image && card.classList.contains("cn-image-failed")) {
          card.classList.remove("cn-image-failed");
          image.src = `${pictureUrl(view.board[Number(card.dataset.cnIndex)])}&retry=${Date.now()}`;
        }
        inspectPicture(Number(card.dataset.cnIndex));
        return;
      }
      if (card && can("guess") && !view.board[Number(card.dataset.cnIndex)].revealed) {
        selected = selected === Number(card.dataset.cnIndex) ? null : Number(card.dataset.cnIndex);
        renderSelection();
      }
      const role = event.target.closest("[data-cn-team]");
      if (role && !role.disabled) submit("choose_role", {team: role.dataset.cnTeam, role: role.dataset.cnRole});
    });
    document.addEventListener("click", event => {
      if (selected !== null && !event.target.closest("#codenamesBoard, #codenamesSelection, #codenamesPictureDialog")) { selected = null; renderSelection(); }
    });
    document.addEventListener("keydown", event => { if (event.key === "Escape") { closePicture(true); selected = null; if (view) renderSelection(); hideTip(); } });
    panel.addEventListener("error", event => {
      if (event.target.matches?.(".cn-card-picture")) event.target.closest(".cn-card").classList.add("cn-image-failed");
      if (event.target === element("PictureLarge") && inspected !== null) {
        event.target.hidden = true;
        element("PictureFailure").hidden = false;
      }
    }, true);
    panel.addEventListener("load", event => {
      if (event.target.matches?.(".cn-card-picture")) event.target.closest(".cn-card").classList.remove("cn-image-failed");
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
    element("PicturePrevious").addEventListener("click", () => inspectPicture(inspected - 1));
    element("PictureNext").addEventListener("click", () => inspectPicture(inspected + 1));
    element("PictureGuess").addEventListener("click", () => {
      if (inspected !== null && selected === inspected && can("guess") && !view.board[inspected].revealed) submit("guess", {index: inspected});
    });
    element("ClueWord").addEventListener("compositionstart", () => { composing = true; });
    element("ClueWord").addEventListener("compositionend", () => { composing = false; });
    element("ClueForm").addEventListener("submit", event => {
      event.preventDefault();
      if (composing) return;
      const word = element("ClueWord").value.normalize("NFKC").trim();
      if (!/^\p{L}+$/u.test(word) || Array.from(word).length > 32) { setError("Use one word, with letters or Chinese characters only."); return; }
      const raw = element("ClueNumber").value;
      submit("clue", {word, number: raw === "unlimited" ? raw : Number(raw)});
    });
    element("Language").addEventListener("change", () => submit("language", {language: element("Language").value}));
    element("Edition").addEventListener("change", () => submit("edition", {edition: element("Edition").value}));
    element("Begin").addEventListener("click", () => submit("begin"));
    element("EndTurn").addEventListener("click", () => submit("end_turn"));
    element("Next").addEventListener("click", () => submit(view.phase === "turn_end" ? "next_round" : "confirm_result"));
    element("ConfirmGuess").addEventListener("click", () => { if (selected !== null) submit("guess", {index: selected}); });
    element("CancelGuess").addEventListener("click", () => { selected = null; renderSelection(); });
    const syncRoom = state => { if (state?.game_type !== "codenames" || state.status === "lobby" || roomKey && roomKey !== state.room_id) clearState(); };
    socket.on("room:state", syncRoom);
    socket.on("system:error", data => { if (view && currentGameType === "codenames") { clearPending(); setError(data.message || "Action rejected."); renderControls(); } });
    socket.on("disconnect", () => { closePicture(true); clearPending(); selected = null; hideTip(); if (view) render(); });
    socket.on("connect", () => { if (view) render(); });
    socket.on("system:info", () => { if (view) render(); });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === "codenames") window.renderCodenamesGameState(lastGameStatePayload);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize, {once: true});
  else initialize();
})();
