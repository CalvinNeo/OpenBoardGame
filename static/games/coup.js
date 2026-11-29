(function () {
  "use strict";
  const GAME_ID = "coup";
  const PREFIX = "coup";
  const CLASS = GAME_ID;
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: {"zh": "政变", "en": "Coup"},
    basic: {
      win: { zh: "成为最后仍有未公开影响力的玩家。", en: "Be the last player with unrevealed influence." },
      turn: { zh: "每回合选一个赚钱、交换、偷取、刺杀或政变行动，其他人可以质疑声称或阻挡。", en: "Choose one income, exchange, steal, assassination or coup action, allowing challenges and blocks." },
      key: { zh: "你可以声称并不持有的角色，但被成功质疑会失去一张影响力。", en: "You may claim a role you do not hold, but a successful challenge costs you influence." },
    },
    sections: [
      { id: "flow", label: { zh: "流程", en: "Flow" }, html: { zh: "<p>每人两张秘密角色牌和 2 金币，双人时首家只拿 1 金币。收入拿 1 金币且不能阻挡。外援拿 2 金币，可被任何人的公爵阻挡。政变花 7 金币令目标失去一张影响力，不可质疑或阻挡。持有至少 10 金币时必须政变。</p><p>响应按座次依次进行，而非限时抢答。任何存活玩家均可质疑角色声称。所有人接受之后才进入阻挡窗口，阻挡又可以被质疑。死亡玩家仍参与最终结果确认。</p>", en: "<p>Start with two secret roles and two coins, except the first player in a two-player game starts with one. Income gains one and cannot be blocked. Foreign Aid gains two and anyone may block as Duke. Coup costs seven to remove one influence and cannot be challenged or blocked. At ten coins you must Coup.</p><p>Responses proceed in seat order instead of a timed race. Every living opponent may challenge a role claim. After acceptance comes a block window, and blocks may themselves be challenged. Eliminated players still confirm the final result.</p>" } },
      { id: "roles", label: { zh: "角色", en: "Roles" }, html: { zh: "<p>公爵(👑)收税拿 3，并阻挡外援。刺客(🗡️)花 3 刺杀令目标失去影响力。船长(⚓)偷最多 2，并阻挡偷取。大使(🕊️)从牌库抽 2，与未公开牌一起任选保留原影响力数量，再将余牌洗回，也可阻挡偷取。女伯爵(🌹)阻挡刺杀。每角色三张。</p><p>只有目标能阻挡偷取或刺杀。行动不要求真实持有声称角色。刺杀费用声明时支付，即使遭阻挡或被揭穿也不退还。</p>", en: "<p>Duke (\ud83d\udc51) taxes three and blocks Foreign Aid. Assassin (\ud83d\udde1\ufe0f) pays three to remove influence. Captain (\u2693) steals up to two and blocks stealing. Ambassador (\ud83d\udd4a\ufe0f) draws two, keeps the original number of living influence, shuffles the rest back and can block stealing. Contessa (\ud83c\udf39) blocks assassination. There are three of each role.</p><p>Only the target may block stealing or assassination. You need not actually hold a claimed role. Assassination costs are paid on declaration and never refunded.</p>" } },
      { id: "challenges", label: { zh: "质疑", en: "Challenges" }, html: { zh: "<p>被质疑者持有该角色时必须展示，然后将该牌洗回并秘密补一张，质疑者失去一张牌。没有该角色则声称者失去一张牌，行动取消，虚假阻挡则让原行动继续。失去的牌永久公开且不能再使用。刺杀目标质疑失败后如仍存活，刺杀仍会继续，可能合计损失两张。</p>", en: "<p>A truthful claimant proves the role, shuffles it into the court and secretly draws a replacement. The challenger loses influence. A bluffing claimant loses influence and their action is cancelled, or a false block lets the action continue. Lost influence stays face up and unusable. A failed assassination challenge can cost the target one influence for the challenge and another for the assassination.</p>" } },
    ]
  };
  const roles = {duke:["👑","Duke","Tax +3 · blocks Foreign Aid"],assassin:["🗡️","Assassin","Pay 3 · remove one influence"],captain:["⚓","Captain","Steal up to 2 · blocks stealing"],ambassador:["🕊️","Ambassador","Draw 2 and exchange · blocks stealing"],contessa:["🌹","Contessa","Blocks assassination"]};
  const actionText = {income:"Income · +1",aid:"Foreign Aid · +2",tax:"Tax · +3",steal:"Steal · up to 2",exchange:"Exchange · draw 2",assassinate:"Assassinate · pay 3",coup:"Coup · pay 7"};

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
            income: "Take one coin (💰). Cannot be challenged or blocked.",
      aid: "Take two coins (💰). Any living opponent may claim Duke to block.",
      tax: "Claim Duke (👑) to gain three coins. Any opponent may challenge.",
      steal: "Claim Captain (⚓) to take up to two coins from one opponent. The target may block as Captain or Ambassador.",
      exchange: "Claim Ambassador (🕊️). Draw two from the court and keep your original number of living influence. Shuffle the rest back.",
      assassinate: "Pay three coins now and claim Assassin (🗡️) to remove one influence. The target may claim Contessa (🌹) to block. No refund.",
      coup: "Pay seven coins to remove one target influence. Cannot be challenged or blocked. Mandatory at ten coins.",
      accept: "Decline your current opportunity to challenge or block. Other eligible seats still get their response.",
      challenge: "Challenge the claimed role. A truthful claimant proves and replaces their role, costing you one influence. A bluff costs them one influence.",
      block: "Claim an eligible blocking role. This does not require actually holding it, but others may challenge.",
      lose: "Reveal this influence permanently. It can never be used again.",
      keep: "Keep exactly your original number of living influence from the exchange. The rest return to a shuffled court."

    };
    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({ gameId: GAME_ID, attribute: "data-sg-explain", explanations: explanations,
      root: () => panel, button: byId("ExplainBtn"), bypass: ["#coupHelpBtn", "#coupExplainBtn"] });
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
    function influence(card,selectable=false) {
      const role=roles[card.role];
      return cardNode({detail:`${role[1]} (${role[0]}): ${role[2]}. Three copies exist. A claim may be a bluff.`,html:`<span class="${CLASS}-icon">${role[0]}</span><strong class="${CLASS}-card-title">${role[1]}</strong><small>${role[2]}</small>`},`role${card.role}`,card.id,selectable);
    }
    function renderBoard() {
      const pending=view.pending;
      let html=`<div class="${CLASS}-status">${pending ? `${escape(name(pending.actor))} claims ${escape(pending.kind)}${pending.target ? ` → ${escape(name(pending.target))}` : ""}${pending.blocker ? ` · ${escape(name(pending.blocker))} blocks as ${escape(pending.block_role)}` : ""}` : "Choose a claim. Truth is optional."}</div>`;
      if (view.stage === "turn" && me()?.influence) {
        html+=caption("YOUR CLAIM",`💰 ${me().coins}`)+`<div class="${CLASS}-claims">${Object.entries(actionText).map(([kind,label])=>`<button type="button" data-coup-claim="${kind}" data-sg-explain="${kind}" ${can(kind)?"":"disabled"}>${label}</button>`).join("")}</div>`;
        if (choice) {
          const targeted=["steal","assassinate","coup"].includes(choice.type);
          html+=`<div class="${CLASS}-inline"><strong>${escape(actionText[choice.type])}</strong>${targeted ? view.players.filter((player)=>player.player_id!==view.you && player.influence).map((player)=>`<button type="button" data-coup-target="${escape(player.player_id)}" aria-pressed="${choice.target===player.player_id}">${escape(player.name)}</button>`).join("") : ""}</div>${confirmHTML(targeted ? `Confirm ${choice.target?name(choice.target):"target"}`:"Confirm claim",!targeted||!!choice.target)}`;
        }
      }
      if (["challenge_action","challenge_block","block_window"].includes(view.stage)) {
        html+=caption("RESPONSE",escape(name(view.decision_player)))+`<div class="${CLASS}-inline">${button("Accept", "accept")}${view.stage!=="block_window"?button("Challenge","challenge"):""}`;
        if(view.stage==="block_window") {
          const blocks={aid:["duke"],steal:["captain","ambassador"],assassinate:["contessa"]}[pending.kind]||[];
          html+=blocks.map((role)=>button(`Block · ${roles[role][1]}`,"block",{role})).join("");
        }
        html+="</div>";
      }
      const player=me();
      const cards=view.stage==="exchange" && view.exchange.length?view.exchange:player?.hand||[];
      if(cards.length) html+=caption(view.stage==="exchange"?`KEEP ${player.influence} INFLUENCE`:"YOUR INFLUENCE")+`<div class="${CLASS}-cards">${cards.map((card)=>influence(card,can("lose")||can("keep"))).join("")}</div>${selected.length?confirmHTML(view.stage==="lose"?"Reveal influence":"Keep selected influence",view.stage==="lose"?selected.length===1:selected.length===player.influence):""}`;
      html+=`<details class="${CLASS}-journal"><summary>Role reference · 3 of each</summary><div class="${CLASS}-roles">${Object.keys(roles).map((role,index)=>influence({id:-index-1,role})).join("")}</div></details>`;
      return html;
    }
    function renderPlayers() {
      return view.players.map((player,index)=>`<article class="${CLASS}-player"><h4><span>${["🔴","🔵","🟢","🟡","🟣","🟠"][index]}</span><strong>${escape(player.name)}</strong><span>${player.player_id===view.you?"· You":""}</span></h4><p ${tip(`Coins (💰): ${player.coins}. Influence (◆): ${player.influence}. At ten coins a Coup is mandatory.`)}>💰 ${player.coins} · ${"◆".repeat(player.influence)||"Eliminated"}</p><div class="${CLASS}-mini">${player.revealed.map((card)=>`<span ${tip(`${roles[card.role][1]} (${roles[card.role][0]}) · permanently lost influence`)}>${roles[card.role][0]} ${roles[card.role][1]} · lost</span>`).join("")}</div></article>`).join("");
    }
    function reviewDetails() { return view.players.map((player)=>`<article><strong>${escape(player.name)}</strong> · ${player.influence} influence · 💰 ${player.coins}<div class="${CLASS}-mini">${player.hand.map((card)=>`<span>${roles[card.role][0]} ${roles[card.role][1]}</span>`).join("")}</div></article>`).join(""); }
    function commit() {
      if(choice) send(choice);
      else if(view.stage==="lose" && selected.length===1) send({type:"lose",card:selected[0]});
      else if(view.stage==="exchange" && selected.length===me().influence) send({type:"keep",cards:selected.slice()});
    }
    function handleClick(event) {
      const claim=event.target.closest("[data-coup-claim]");
      if(claim && !claim.disabled) {choice={type:claim.dataset.coupClaim};selected=[];render();return true;}
      const target=event.target.closest("[data-coup-target]");
      if(target && choice) {choice.target=target.dataset.coupTarget;render();return true;}
      const card=event.target.closest("[data-sg-select]");
      if(!card) return false;
      const id=Number(card.dataset.sgSelect);
      if(selected.includes(id)) selected=selected.filter((entry)=>entry!==id);
      else if(view.stage==="lose") selected=[id];
      else if(selected.length<me().influence) selected.push(id);
      render();return true;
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
    window.showCoupHeaderActions = (visible) => { byId("HeaderActions").style.display = visible ? "flex" : "none"; if (!visible) { help.close(); explain.exit(); hideTip(); } };
    window.renderCoupGameState = renderState;
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => { if (busy) { busy = false; clearTimeout(requestTimer); render(); } });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined" && currentRoomState?.status !== "lobby" && lastGameStatePayload?.room_id === currentRoomState?.room_id) renderState(lastGameStatePayload);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
