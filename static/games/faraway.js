(function () {
  "use strict";
  const GAME_ID = "faraway";
  const PREFIX = "faraway";
  const CLASS = GAME_ID;
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: {"zh": "遥远之地", "en": "Faraway"},
    basic: {
      win: { zh: "旅程结束后从右向左结算八张地区及圣所，声望最多者获胜。", en: "After scoring eight regions from right to left and all sanctuaries, most fame wins." },
      turn: { zh: "秘密选一张地区同时公开，按数值从小到大补牌，满足上升条件时选择圣所。", en: "Secretly choose a region, reveal together, recruit in ascending number order and choose a sanctuary when eligible." },
      key: { zh: "前期高分牌需要后期资源支持，地区自身及其右侧和所有圣所才对该牌可见。", en: "Early scoring cards need later support because only the card itself, regions to its right and all sanctuaries are visible when it scores." },
    },
    sections: [
      { id: "flow", label: { zh: "流程", en: "Flow" }, html: { zh: "<p>原版 68 张地区及 45 张圣所，每人初始 3 张。每轮同时出一张地区，然后按数值升序从人数加一张的市场各补一张。第八轮不补牌。新地区数字严格大于前一张时，可以发现圣所，抽取 1 加所有已探索线索数量张，选一张永久保留，其余弃置。</p><p>抽圣所时包括本轮地区上的线索。圣所永远可见。所有人提交前不公开任何地区内容。每轮全员点击 Next Round 后继续。</p>", en: "<p>Use the original 68 regions and 45 sanctuaries. Start with three regions. Reveal one simultaneously, then recruit from a market of player count plus one in ascending played number order. Do not recruit in round eight. Playing a strictly higher number than your previous region earns a sanctuary choice: draw one plus all explored clues, keep one and discard the rest.</p><p>The current region\u2019s clue counts for this draw. Sanctuaries are always visible. Submitted regions stay secret until everyone submits. All players click Next Round to continue after review.</p>" } },
      { id: "symbols", label: { zh: "图标", en: "Symbols" }, html: { zh: "<p>红地(🔴)、蓝地(🔵)、绿地(🟢)、黄地(🟡)用于颜色及整套计分。石头(🪨)、奇兽(🦌)、蓟草(🌿)是任务资源。夜晚(🌙)和线索(🧭)可供计分，线索还增加发现时抽取的圣所数量。牌顶是探索数值，中间是资源，下方单独列出条件及奖励。</p><p>一套资源需要三种资源各一，一套颜色需要四色各一。双色计分将这两色的数量相加。条件不消耗资源。</p>", en: "<p>Red (\ud83d\udd34), Blue (\ud83d\udd35), Green (\ud83d\udfe2) and Yellow (\ud83d\udfe1) support color and set scoring. Stone (\ud83e\udea8), Chimera (\ud83e\udd8c) and Thistle (\ud83c\udf3f) meet quests. Night (\ud83c\udf19) and Clue (\ud83e\udded) support scoring, and clues increase sanctuary draws. Card tops show exploration numbers, the middle shows resources, and the bottom separates requirements from rewards.</p><p>A resource set needs one of each resource. A color set needs one of each color. Two-color scoring adds both color counts. Requirements never consume resources.</p>" } },
      { id: "scoring", label: { zh: "结算", en: "Scoring" }, html: { zh: "<p>从最后一张地区开始向左结算。每张只看自身、右侧地区及全部圣所的资源和符号，满足条件才得分。所有地区结算后，用全旅程资源结算圣所。相同声望时，持有数值最低地区者获胜。结算中逐张显示条件是否达成。</p>", en: "<p>Score the last region first, then work left. Each card sees itself, regions to its right and all sanctuaries. Only met requirements earn rewards. Sanctuaries then score using the entire journey. Tied fame is broken by the lowest numbered explored region. The final breakdown shows every card and whether its conditions were met.</p>" } },
    ]
  };
  const symbols = {red:"🔴",blue:"🔵",green:"🟢",yellow:"🟡",colorless:"◇",stone:"🪨",chimera:"🦌",thistle:"🌿",night:"🌙",clue:"🧭",colorSet:"color set",wonderSet:"resource set"};
  const colors = {red:"#cb6359",blue:"#5b98b5",green:"#729b61",yellow:"#c5a143",colorless:"#a4a4a4"};
  function resources(values) { return Object.entries(values || {}).map(([key,amount]) => `${symbols[key] || key} ×${amount}`).join(" · ") || "None"; }
  function reward(card) {
    if (typeof card.fame === "number") return `${card.fame} fame`;
    if (!card.fame) return "Resources";
    const unit = typeof card.fame.per === "object" ? `${symbols[card.fame.per.region1]} + ${symbols[card.fame.per.region2]}` : symbols[card.fame.per] || card.fame.per;
    return `${card.fame.score} × ${unit}`;
  }

  function init() {
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
    const byId = (suffix) => document.getElementById(PREFIX + suffix);
    const panel = byId("Panel");
    if (!panel || panel.dataset.initialized) return;
    panel.dataset.initialized = "true";
    let view = null;
    let activeRoom = null;
    let selected = [];
    let choice = null;
    let busy = false;
    let requestTimer = null;
    let tooltipTimer = null;
    let press = null;
    let moved = false;
    let boardPlayer = null;
    let preview = null;
    const explanations = {
      commit: "Confirm this selection. It becomes public only when the rules reveal it. You may cancel before confirming.",
      review: "Review the itemized results. Every player, including eliminated players, must acknowledge before continuing.",
      next_round: "Acknowledge this round. The next round starts only after every player confirms.",
      confirm_end: "Confirm the final breakdown. Room Control enables Play Again only after everyone confirms.",
      board: "Place a domino adjacent to the castle or matching existing terrain. The kingdom must fit inside five by five cells.",
      rotate: "Rotate the domino around its geometric center, then snap to the grid. Arrows move it one cell.",
      player: "Full player names identify seats. Public scores and revealed cards are shown here. Hidden hands remain private.",
            explore: "Choose one region from your hand. It stays hidden until everyone chooses, then joins the right end of your journey.",
      recruit: "Take one market region into your hand. Lower played region numbers recruit first.",
      sanctuary: "Keep one sanctuary permanently. It supplies its symbols to every region and scores using your whole journey."

    };
    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({ gameId: GAME_ID, attribute: "data-sg-explain", explanations: explanations,
      root: () => panel, button: byId("ExplainBtn"), bypass: ["#farawayHelpBtn", "#farawayExplainBtn"] });
    const me = () => view?.players.find((member) => member.player_id === view.you);
    const name = (player) => view?.players.find((member) => member.player_id === player)?.name || "Spectator";
    const can = (kind) => !busy && view?.legal_actions?.includes(kind);
    const button = (label, kind, fields = {}, enabled = can(kind)) => `<button type="button" data-sg-action="${escape(JSON.stringify({type:kind,...fields}))}" data-sg-explain="${kind}" ${enabled ? "" : "disabled"}>${escape(label)}</button>`;
    const caption = (title, extra = "") => `<div class="${CLASS}-caption"><h3>${title}</h3><span>${extra}</span></div>`;
    function send(action) {
      if (!can(action.type) || (typeof roomSessionReady !== "undefined" && !roomSessionReady)) return;
      busy = true;
      socket.emit("game:action", { action: { ...action, step: view.step } });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { busy = false; render(); }, 8000);
    }
    function confirmHTML(label = "Confirm", valid = true) {
      return `<div class="${CLASS}-inline" data-sg-confirm><button type="button" class="primary" data-sg-commit data-sg-explain="commit" ${valid && !busy ? "" : "disabled"}>${busy ? "Sending…" : escape(label)}</button><button type="button" data-sg-cancel>Cancel</button></div>`;
    }
    function tip(text) { return `data-sg-tip="${escape(text)}" tabindex="0"`; }
    function cardNode(content, key, id, selectable, color = "") {
      explanations[key] = content.detail;
      const attrs = selectable ? `data-sg-select="${id}" aria-pressed="${selected.includes(id)}"` : tip(content.detail);
      const tag = selectable ? "button" : "div";
      return `<${tag} ${selectable ? 'type="button"' : ''} class="${CLASS}-card" ${attrs} data-sg-explain="${key}" style="--card-color:${color || 'var(--sg-accent)'}">${content.html}</${tag}>`;
    }
    function hideTip() { clearTimeout(tooltipTimer); byId("Tooltip").classList.add("hidden"); }
    function showTip(node) {
      hideTip();
      const target = byId("Tooltip");
      target.textContent = node.dataset.sgTip;
      target.style.left = "12px";
      target.style.top = "12px";
      target.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      const box = target.getBoundingClientRect();
      target.style.left = `${Math.max(12, Math.min(innerWidth-box.width-12,rect.left))}px`;
      target.style.top = `${Math.max(12, Math.min(innerHeight-box.height-12,rect.bottom+6))}px`;
      tooltipTimer = setTimeout(hideTip, 3000);
    }
    function region(card, selectable = false) {
      const number = card.number ?? `S${card.tile}`;
      const detail = `${card.number ? `Region ${card.number}` : `Sanctuary ${card.tile}`}. ${card.biome}. Resources: ${resources(card.wonders)}. ${card.night ? "Night (🌙). " : ""}${card.clue ? "Clue (🧭). " : ""}Requirements: ${resources(card.quest)}. Reward: ${reward(card)}. Regions see themselves, regions to their right and all sanctuaries.`;
      return cardNode({detail,html:`<span class="${CLASS}-card-top"><strong>${escape(number)}</strong><span>${symbols[card.biome]} ${card.night ? "🌙" : ""}${card.clue ? "🧭" : ""}</span></span><small>${escape(resources(card.wonders))}</small><span class="${CLASS}-condition">Need: ${escape(resources(card.quest))}</span><span class="${CLASS}-reward">${escape(reward(card))}</span>`},`region${number}`,card.number ?? card.tile,selectable,colors[card.biome]);
    }
    function renderBoard() {
      const player = me();
      let html = `<div class="${CLASS}-status">${view.stage === "explore" ? player?.submitted ? "Region submitted · waiting for the table" : "Choose a region · reveal together" : view.stage === "recruit" ? `${escape(name(view.active_player))} recruits first available` : view.stage === "sanctuary" ? "Choose one sanctuary to keep" : "Review the journey before continuing"}</div>`;
      if (view.market.length) html += caption("THE CROSSROADS",`${view.market.length} available`)+`<div class="${CLASS}-cards">${view.market.map((card)=>region(card,can("recruit"))).join("")}</div>${can("recruit") && selected.length ? confirmHTML("Recruit this region") : ""}`;
      if (player?.options.length) html += caption("DISCOVERED SANCTUARIES")+`<div class="${CLASS}-cards">${player.options.map((card)=>region(card,can("sanctuary"))).join("")}</div>${selected.length ? confirmHTML("Keep sanctuary") : ""}`;
      if (player?.hand.length) html += caption("YOUR HAND",player.submitted ? "Submitted" : "Choose one")+`<div class="${CLASS}-cards">${player.hand.map((card)=>region(card,can("explore"))).join("")}</div>${can("explore") && selected.length ? confirmHTML("Explore this region") : ""}`;
      return html;
    }
    function renderPlayers() {
      return view.players.map((player,index)=>`<article class="${CLASS}-player"><h4><span>${["🔴","🔵","🟢","🟡","🟣","🟠"][index]}</span><strong>${escape(player.name)}</strong><span>${player.player_id === view.you ? "· You" : ""} ${player.submitted && view.stage === "explore" ? "✓" : ""}</span></h4>${caption("JOURNEY · SCORE RIGHT TO LEFT",`${player.journey.length} / 8`)}<div class="${CLASS}-journey">${player.journey.map((card)=>region(card)).join("")}</div>${player.sanctuaries.length ? caption("SANCTUARIES")+`<div class="${CLASS}-cards">${player.sanctuaries.map((card)=>region(card)).join("")}</div>` : ""}</article>`).join("");
    }
    function reviewDetails() {
      if (!view.summary) return view.players.map((player)=>`<article><strong>${escape(player.name)}</strong> · explored #${player.journey.at(-1)?.number} · ${player.ready ? "✓ Ready" : "Reviewing"}</article>`).join("");
      return view.players.map((player)=>{const result=view.summary[player.player_id];return `<article><strong>${escape(player.name)} · ${result.total} fame</strong><ul>${result.regions.map((row)=>`<li>Region ${row.card.number}: ${row.met ? "✓" : "Unmet"} · ${row.points} points</li>`).join("")}${result.sanctuaries.map((row)=>`<li>Sanctuary ${row.card.tile}: ${row.points} points</li>`).join("")}</ul></article>`;}).join("");
    }
    function commit() { if (selected.length === 1) send({type:view.stage,card:selected[0]}); }
    function handleClick(event) {
      const card=event.target.closest("[data-sg-select]");
      if (!card) return false;
      const id=Number(card.dataset.sgSelect);
      selected=selected.includes(id)?[]:[id];
      render();
      return true;
    }

    function renderReview() {
      if (!["round_over", "final_review", "game_over"].includes(view.stage)) return "";
      const final = view.stage !== "round_over";
      const heading = final ? `${view.winners.map(name).join(" & ")} wins` : `Round ${view.round} complete`;
      const kind = final ? "confirm_end" : "next_round";
      return `<section class="${CLASS}-review" data-sg-explain="review"><h3>${escape(heading)}</h3>${reviewDetails()}<div class="${CLASS}-inline">${view.stage === "game_over" ? '<span>All results confirmed · use Play Again in Room Control.</span>' : button(me()?.ready ? "Waiting for table…" : final ? "Confirm final scores" : "Next Round", kind)}</div></section>`;
    }
    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      const active = view.decision_player || view.active_player;
      byId("Round").textContent = `${view.round !== undefined ? `ROUND ${view.round}` : `TURN ${view.turn}`} · ${view.stage.replaceAll("_", " ").toUpperCase()}`;
      byId("State").textContent = busy ? "Sending…" : view.legal_actions.length ? "Your decision" : active ? `${name(active)} is deciding` : "Waiting for the table";
      byId("Board").innerHTML = renderBoard();
      byId("Results").innerHTML = renderReview();
      byId("Players").innerHTML = renderPlayers();
      byId("History").innerHTML = renderHistory();
      explain.refresh();
    }
    function renderHistory() {
      return view.history.slice(-24).map((entry) => `<p>${escape(typeof entry === "string" ? entry : `Round ${entry.round || ""} reviewed`)}</p>`).join("") || "No completed turns yet.";
    }
    function renderState(data) {
      if (data?.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState?.room_id && currentRoomState.room_id !== data.room_id) return;
      if (!view || data.room_id !== activeRoom || view.step !== data.view.step) { selected = []; choice = null; preview = null; }
      activeRoom = data.room_id;
      view = data.view;
      busy = false;
      clearTimeout(requestTimer);
      hideTip();
      render();
    }
    function syncRoom(room) {
      if (room?.game_type !== GAME_ID || room.status === "lobby" || activeRoom !== room.room_id) {
        view = null;
        selected = [];
        choice = null;
        preview = null;
        boardPlayer = null;
        busy = false;
        clearTimeout(requestTimer);
        hideTip();
        help.close();
        explain.exit();
        byId("Lobby").classList.remove("hidden");
        byId("Table").classList.add("hidden");
      }
      activeRoom = room?.game_type === GAME_ID ? room.room_id : null;
    }
    panel.addEventListener("pointerdown", (event) => { press = {x:event.clientX,y:event.clientY}; moved = false; });
    panel.addEventListener("pointermove", (event) => { if (press && Math.hypot(event.clientX-press.x,event.clientY-press.y)>10) moved = true; });
    panel.addEventListener("pointercancel", () => { moved = true; press = null; });
    panel.addEventListener("click", (event) => {
      if (moved) { moved = false; return; }
      if (event.target.closest("[data-sg-cancel]")) { selected = []; choice = null; preview = null; render(); return; }
      if (event.target.closest("[data-sg-commit]")) { commit(); return; }
      const action = event.target.closest("[data-sg-action]");
      if (action && !action.disabled) { send(JSON.parse(action.dataset.sgAction)); return; }
      if (handleClick(event)) return;
      const node = event.target.closest("[data-sg-tip]");
      if (node && !node.closest("button")) { showTip(node); return; }
      if (!event.target.closest("button,summary,details,[data-sg-confirm]")) { selected = []; choice = null; preview = null; render(); }
    });
    panel.addEventListener("pointerover", (event) => { const node = event.target.closest("[data-sg-tip]"); if (event.pointerType === "mouse" && node && !node.closest("button")) showTip(node); });
    panel.addEventListener("pointerout", (event) => { if (event.target.closest("[data-sg-tip]")) hideTip(); });
    panel.addEventListener("focusin", (event) => { if (event.target.matches("[data-sg-tip]")) showTip(event.target); });
    document.addEventListener("keydown", (event) => { if (event.key === "Escape") { hideTip(); if (selected.length || choice || preview) { selected=[]; choice=null; preview=null; render(); } } });
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", hideTip);
    byId("HelpBtn").addEventListener("click", () => help.open());
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    window.showFarawayHeaderActions = (visible) => { byId("HeaderActions").style.display = visible ? "flex" : "none"; if (!visible) { help.close(); explain.exit(); hideTip(); } };
    window.renderFarawayGameState = renderState;
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => { if (busy) { busy = false; clearTimeout(requestTimer); render(); } });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined" && currentRoomState?.status !== "lobby" && lastGameStatePayload?.room_id === currentRoomState?.room_id) renderState(lastGameStatePayload);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
