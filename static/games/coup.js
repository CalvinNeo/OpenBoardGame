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
      { id: "first_turn", label: { zh: "快速上手", en: "First turn" }, html: {
        zh: "<p>影响力(◆)就是你还未翻开的角色牌，也相当于生命。每人通常有两张，全部失去就出局，最后仍有影响力的人获胜。金币(💰)用来支付行动，不是胜利分数。</p><p>轮到自己时只选一个行动。最稳妥的是收入 Income(💰)，直接拿 1 金币。外援 Foreign Aid(🤝)拿 2 金币，但能被公爵阻挡。收税 Tax 声称自己有公爵(👑)，无人成功质疑就拿 3 金币。行动和阻挡都可以虚张声势，不要求你真的有那张牌。不要把自己的手牌当成唯一可用行动。</p><p>先点行动，涉及攻击时再选目标，最后在同一区域确认。7 金币可以买不可阻挡的政变 Coup(💥)，3 金币可以声称刺客(🗡️)发动刺杀，但刺杀可能被女伯爵(🌹)阻挡。拥有 10 金币时必须政变。</p><p>别人行动时，看顶部的当前决定者。轮到你响应才需要点按钮，不是抢答。允许声称 Allow claim 只放弃这次质疑，不等于放弃之后可能出现的阻挡机会。</p>",
        en: "<p>Influence (◆) means your unrevealed role cards, effectively your lives. You usually have two. Lose both and you are out. The last player with influence wins. Coins (💰) pay for actions and are not victory points.</p><p>On your turn choose just one action. Income (💰) safely takes one coin. Foreign Aid (🤝) takes two but a Duke may block it. Tax claims Duke (👑) and takes three coins if nobody successfully challenges. Claims and blocks may be bluffs, so your hand does not limit the roles you may claim.</p><p>Select an action, choose a target if needed, then confirm nearby. Seven coins buy an unblockable Coup (💥). Three coins let you claim Assassin (🗡️), but a Contessa (🌹) may block the assassination. At ten coins you must Coup.</p><p>During another player's action, watch who is deciding at the top. Respond only when it is your turn, not in a race. Allow claim passes this challenge opportunity, not a later block opportunity you may have.</p>"
      } },
      { id: "responses", label: { zh: "我该怎么响应", en: "Responding" }, html: {
        zh: "<p>质疑 Challenge(❓)是在说“我不信你有这个角色”。对方有牌时会展示并换回一张新的秘密牌，你反而失去 1 影响力(◆)。对方没有时由对方失去 1 影响力，虚假行动被取消，虚假阻挡则让原行动继续。</p><p>阻挡 Block(🛡️)是声称自己有阻挡角色，不是在质疑别人。公爵(👑)可阻挡外援，船长(⚓)或大使(🕊️)可阻挡偷取，女伯爵(🌹)可阻挡刺杀。阻挡也能虚张声势，也能被质疑。只有被偷或被刺杀的目标能阻挡该攻击。</p><p>Allow claim 表示不质疑当前角色声称。Allow action 表示不阻挡本次行动。Allow block 表示不质疑当前阻挡，其他人都接受后原行动取消。这三个按钮不是同一种后果，请看按钮下方的简短说明。</p><p>要求失去影响力时，点选自己的一张秘密牌并确认 Reveal，它会永久翻开。换牌时按 Keep 的数量选择保留牌，再点确认，剩余牌洗回牌库。被刺杀者如果质疑刺客失败，可能先因质疑失去一张，再因刺杀失去另一张。</p>",
        en: "<p>Challenge (❓) means you doubt a claimed role. If the claimant has it, they prove and replace it secretly and you lose one influence (◆). If they do not, they lose influence. A false action stops, while a false block lets the action continue.</p><p>Block (🛡️) is your own role claim, not a challenge. Duke (👑) blocks Foreign Aid. Captain (⚓) or Ambassador (🕊️) blocks stealing. Contessa (🌹) blocks assassination. A block may be a bluff and may itself be challenged. Only the target may block stealing or assassination.</p><p>Allow claim passes this challenge. Allow action passes this block opportunity. Allow block passes the chance to challenge a block, so the original action stops once everyone accepts. Read the short consequence below each button.</p><p>When losing influence, select one secret card and confirm Reveal to lose it permanently. When exchanging, select exactly the requested Keep count and confirm. The rest return to a shuffled court. A failed challenge against an assassination can cost the target one influence for the challenge and another for the attack.</p>"
      } },
      { id: "flow", label: { zh: "流程", en: "Flow" }, html: { zh: "<p>每人两张秘密角色牌和 2 金币，双人时首家只拿 1 金币。收入拿 1 金币且不能阻挡。外援拿 2 金币，可被任何人的公爵阻挡。政变花 7 金币令目标失去一张影响力，不可质疑或阻挡。持有至少 10 金币时必须政变。</p><p>响应按座次依次进行，而非限时抢答。任何存活玩家均可质疑角色声称。所有人接受之后才进入阻挡窗口，阻挡又可以被质疑。死亡玩家仍参与最终结果确认。</p>", en: "<p>Start with two secret roles and two coins, except the first player in a two-player game starts with one. Income gains one and cannot be blocked. Foreign Aid gains two and anyone may block as Duke. Coup costs seven to remove one influence and cannot be challenged or blocked. At ten coins you must Coup.</p><p>Responses proceed in seat order instead of a timed race. Every living opponent may challenge a role claim. After acceptance comes a block window, and blocks may themselves be challenged. Eliminated players still confirm the final result.</p>" } },
      { id: "roles", label: { zh: "角色", en: "Roles" }, html: { zh: "<p>公爵(👑)收税拿 3，并阻挡外援。刺客(🗡️)花 3 刺杀令目标失去影响力。船长(⚓)偷最多 2，并阻挡偷取。大使(🕊️)从牌库抽 2，与未公开牌一起任选保留原影响力数量，再将余牌洗回，也可阻挡偷取。女伯爵(🌹)阻挡刺杀。每角色三张。</p><p>只有目标能阻挡偷取或刺杀。行动不要求真实持有声称角色。刺杀费用声明时支付，即使遭阻挡或被揭穿也不退还。</p>", en: "<p>Duke (\ud83d\udc51) taxes three and blocks Foreign Aid. Assassin (\ud83d\udde1\ufe0f) pays three to remove influence. Captain (\u2693) steals up to two and blocks stealing. Ambassador (\ud83d\udd4a\ufe0f) draws two, keeps the original number of living influence, shuffles the rest back and can block stealing. Contessa (\ud83c\udf39) blocks assassination. There are three of each role.</p><p>Only the target may block stealing or assassination. You need not actually hold a claimed role. Assassination costs are paid on declaration and never refunded.</p>" } },
      { id: "challenges", label: { zh: "质疑", en: "Challenges" }, html: { zh: "<p>被质疑者持有该角色时必须展示，然后将该牌洗回并秘密补一张，质疑者失去一张牌。没有该角色则声称者失去一张牌，行动取消，虚假阻挡则让原行动继续。失去的牌永久公开且不能再使用。刺杀目标质疑失败后如仍存活，刺杀仍会继续，可能合计损失两张。</p>", en: "<p>A truthful claimant proves the role, shuffles it into the court and secretly draws a replacement. The challenger loses influence. A bluffing claimant loses influence and their action is cancelled, or a false block lets the action continue. Lost influence stays face up and unusable. A failed assassination challenge can cost the target one influence for the challenge and another for the assassination.</p>" } },
    ]
  };
  const roles = {duke:["👑","Duke","Tax +3 · blocks Foreign Aid"],assassin:["🗡️","Assassin","Pay 3 · remove one influence"],captain:["⚓","Captain","Steal up to 2 · blocks stealing"],ambassador:["🕊️","Ambassador","Draw 2 and exchange · blocks stealing"],contessa:["🌹","Contessa","Blocks assassination"]};
  const actionInfo = {
    income: {icon:"💰",name:"Income",amount:"+1 coin",note:"Safe · no role needed"},
    aid: {icon:"🤝",name:"Foreign Aid",amount:"+2 coins",note:"Duke can block"},
    tax: {icon:"👑",name:"Tax",amount:"+3 coins",note:"Claim Duke",role:"duke"},
    steal: {icon:"⚓",name:"Steal",amount:"Take up to 2",note:"Claim Captain",role:"captain"},
    exchange: {icon:"🕊️",name:"Exchange",amount:"Draw 2",note:"Claim Ambassador",role:"ambassador"},
    assassinate: {icon:"🗡️",name:"Assassinate",amount:"Pay 3 coins",note:"Claim Assassin · target −1 ◆",role:"assassin",cost:3},
    coup: {icon:"💥",name:"Coup",amount:"Pay 7 coins",note:"No block / challenge",cost:7},
  };
  const blockingRoles = {aid:["duke"],steal:["captain","ambassador"],assassinate:["contessa"]};
  const playerMarks = ["🔴","🔵","🟢","🟡","🟣","🟠"];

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
      influence: "Influence (◆) is your remaining secret role cards, effectively your lives. Lose all of them and you are eliminated. The last player with influence wins. You may claim roles not in your hand, but a successful challenge costs you influence.",
      player: "Coins (💰) pay for actions, not victory points. Influence (◆) is remaining lives. Lost roles stay public and are no longer usable. Colored markers and full names identify players. The highlighted seat is deciding now.",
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
    function markedName(playerId) {
      const index=view.players.findIndex((player)=>player.player_id===playerId);
      return `${playerMarks[index]||"◇"} ${name(playerId)}`;
    }
    function decisionHint() {
      const own=view.legal_actions.length>0;
      const player=me();
      const pending=view.pending;
      if(view.stage==="game_over") return ["Result confirmed", "Use Play Again in Room Control for a new game."];
      if(view.stage==="final_review") return [player?.ready?"You confirmed · waiting for the table":"Review the final result", "Every player, including eliminated players, must confirm."];
      if(view.stage==="lose"&&own) return ["Lose 1 influence (◆)", "Choose one secret role to reveal permanently, then confirm."];
      if(view.stage==="exchange"&&own) return [`Keep ${player.influence} role${player.influence===1?"":"s"}`, `Select ${player.influence} of ${view.exchange.length}. The rest return to a shuffled court.`];
      if(view.stage==="turn"&&own) return player.coins>=10?["10+ coins · Coup required", "Choose a living opponent. No one can block or challenge a Coup."]:["Choose one action", "You may bluff a role you do not hold. Income is the safe option."];
      if(view.stage==="challenge_action"&&own) return [`Allow or challenge ${roles[actionInfo[pending.kind].role][1]}?`, pending.kind==="assassinate"&&pending.target===view.you?"A failed challenge can cost 1 ◆ now and another from the assassination.":"A wrong challenge costs you 1 ◆. Allowing the claim may still leave a later block."];
      if(view.stage==="block_window"&&own) return [`Block or allow ${actionInfo[pending.kind].name}?`, "A block is your role claim. You may bluff, but others may challenge it."];
      if(view.stage==="challenge_block"&&own) return ["Allow or challenge the block?", "If everyone allows this block, the original action is cancelled."];
      if(player&&!player.influence) return ["You are out · spectating", `${markedName(view.decision_player||view.active_player)} is deciding. You will still confirm the final result.`];
      const actor=markedName(view.decision_player||view.active_player);
      if(view.stage==="lose") return [`${actor} must reveal a role`, "Wait for their choice. Revealed influence is permanently lost."];
      if(view.stage==="exchange") return [`${actor} is exchanging`, "Their choice stays secret. Your own roles remain visible below."];
      return [`Waiting for ${actor}`, view.stage==="turn"?"They choose one action. You may respond if a claim or block needs you.":"Responses proceed in seat order. No click is needed until your response is due."];
    }
    function actionAvailability(kind) {
      const player=me();
      if(player?.coins>=10&&kind!=="coup") return "10+ coins · Coup required";
      const cost=actionInfo[kind].cost;
      if(cost&&player?.coins<cost) return `Need ${cost} 💰 · you have ${player.coins}`;
      return "";
    }
    function pendingText() {
      const pending=view.pending;
      if(!pending) return "";
      const info=actionInfo[pending.kind];
      const claim=info.role?`claims ${roles[info.role][1]} (${roles[info.role][0]}) · ${info.name}`:`${info.name} · ${info.amount}`;
      const block=pending.blocker?` · ${markedName(pending.blocker)} blocks as ${roles[pending.block_role][1]} (${roles[pending.block_role][0]})`:"";
      return `${markedName(pending.actor)} ${claim}${pending.target?` → ${markedName(pending.target)}`:""}${block}`;
    }
    function renderClaims() {
      if(view.stage!=="turn"||view.active_player!==view.you||!me()?.influence) return "";
      const actions=Object.entries(actionInfo).filter(([kind])=>me().coins<10||kind==="coup");
      let html=caption("CHOOSE ONE ACTION",`💰 ${me().coins}`)+`<div class="${CLASS}-claims">${actions.map(([kind,info])=>{
        const unavailable=actionAvailability(kind);
        explanations[`claim_${kind}`]=`${explanations[kind]}${unavailable?` Unavailable: ${unavailable}.`:" Select this action, then confirm. Role claims may be bluffs."}`;
        return `<button type="button" data-coup-claim="${kind}" data-sg-explain="claim_${kind}" aria-pressed="${choice?.type===kind}" ${can(kind)?"":"disabled"}><span class="${CLASS}-claim-name">${info.icon} ${info.name}</span><strong>${info.amount}</strong><small>${unavailable||info.note}</small></button>`;
      }).join("")}</div>`;
      if(choice) {
        const targeted=["steal","assassinate","coup"].includes(choice.type);
        const info=actionInfo[choice.type];
        const summary=choice.target?`${info.name} → ${name(choice.target)}`:targeted?`${info.name} · choose a target`:info.name;
        html+=`<div class="${CLASS}-selection" data-coup-selection><strong>${escape(summary)}</strong><p>${escape(explanations[choice.type])}</p>${targeted?`<div class="${CLASS}-targets">${view.players.filter((player)=>player.player_id!==view.you&&player.influence).map((player)=>`<button type="button" data-coup-target="${escape(player.player_id)}" data-sg-explain="target_${player.player_id}" aria-pressed="${choice.target===player.player_id}" ${busy?"disabled":""}>${escape(markedName(player.player_id))}<small>💰 ${player.coins} · ${player.influence} ◆</small></button>`).join("")}</div>`:""}${confirmHTML(targeted?(choice.target?`Confirm ${info.name}`:"Choose a target first"):`Confirm ${info.name}`,!targeted||!!choice.target)}</div>`;
      }
      return html;
    }
    function responseButton(label,detail,kind,fields={}) {
      const direct=kind==="accept";
      const payload=escape(JSON.stringify({type:kind,...fields}));
      return `<button type="button" ${direct?"data-sg-action":"data-coup-response"}="${payload}" data-sg-explain="${kind}" ${can(kind)?"":"disabled"}><strong>${escape(label)}</strong><small>${escape(detail)}</small></button>`;
    }
    function renderResponses() {
      if(!["challenge_action","challenge_block","block_window"].includes(view.stage)||view.decision_player!==view.you) return "";
      const blocking=view.stage==="block_window";
      const label=blocking?"Allow action":view.stage==="challenge_block"?"Allow block":"Allow claim";
      const detail=blocking?"Pass this block opportunity":view.stage==="challenge_block"?"Do not challenge this block":"Do not challenge this role";
      explanations.accept=`${label}: ${detail}. ${blocking?"The action resolves if nobody blocks.":view.stage==="challenge_block"?"The original action stops after everyone accepts the block.":"A later block opportunity is separate, if you are eligible."}`;
      let html=caption("YOUR RESPONSE")+`<div class="${CLASS}-responses">${responseButton(label,detail,"accept")}`;
      if(blocking) html+=(blockingRoles[view.pending.kind]||[]).map((role)=>responseButton(`🛡️ Block · ${roles[role][1]}`,`Claim ${roles[role][1]} ${roles[role][0]}`,"block",{role})).join("");
      else html+=responseButton("❓ Challenge","Wrong call: lose 1 ◆","challenge");
      html+="</div>";
      if(choice) {
        const title=choice.type==="block"?`Claim ${roles[choice.role][1]} to block?`:"Challenge this role claim?";
        html+=`<div class="${CLASS}-selection" data-coup-selection><strong>${title}</strong><p>${escape(explanations[choice.type])}</p>${confirmHTML(choice.type==="block"?"Confirm block":"Confirm challenge")}</div>`;
      }
      return html;
    }
    function renderBoard() {
      const player=me();
      const cards=view.stage==="exchange" && view.exchange.length?view.exchange:player?.hand||[];
      const [heading,detail]=decisionHint();
      explanations.phase=`${heading}. ${detail} ${pendingText()}`;
      const pending=pendingText();
      let personal="";
      if(cards.length) {
        const selecting=view.legal_actions.includes("lose")||view.legal_actions.includes("keep");
        const title=view.stage==="exchange"&&view.exchange.length?`KEEP ${player.influence} · ${selected.length} SELECTED`:"YOUR SECRET ROLES";
        personal=`<section class="${CLASS}-personal">${caption(title,`💰 ${player.coins} · ${player.influence} lives ◆`)}<div class="${CLASS}-cards" data-coup-hand data-sg-explain="influence">${cards.map((card)=>influence(card,selecting&&!busy)).join("")}</div>${selecting?`<div class="${CLASS}-selection-count" aria-live="polite">${view.stage==="lose"?`${selected.length}/1 selected · this role is lost permanently`:`${selected.length}/${player.influence} selected to keep`}</div>${selected.length?confirmHTML(view.stage==="lose"?"Reveal influence":"Keep selected roles",view.stage==="lose"?selected.length===1:selected.length===player.influence):""}`:""}</section>`;
      }
      view.players.forEach((member)=>{explanations[`target_${member.player_id}`]=`Choose ${member.name} as the target. They have ${member.influence} influence (◆) and ${member.coins} coins (💰). ${choice?explanations[choice.type]||"":""}`;});
      const latest=view.stage==="lose"&&view.history.length?`<small class="${CLASS}-latest">Last event: ${escape(view.history.at(-1))}</small>`:"";
      return `<div class="${CLASS}-status" role="status" data-sg-explain="phase"><strong>${escape(heading)}</strong><span>${escape(detail)}</span>${pending?`<div class="${CLASS}-pending" data-sg-explain="phase" ${tip(pending)}>${escape(pending)}</div>`:""}${latest}</div><div class="${CLASS}-layout">${personal}<section class="${CLASS}-decision">${renderClaims()}${renderResponses()}</section></div>`;
    }
    function renderPlayers() {
      return view.players.map((player,index)=>{
        const deciding=!["final_review","game_over"].includes(view.stage)&&player.player_id===view.decision_player;
        const lost=player.revealed.map((card)=>`${roles[card.role][1]} (${roles[card.role][0]})`).join(", ");
        const detail=`${player.name}${player.player_id===view.you?" · You":""}. Coins (💰): ${player.coins}. Influence (◆): ${player.influence} lives.${lost?` Permanently lost: ${lost}.`:""}${deciding?" Deciding now.":""}`;
        return `<article class="${CLASS}-player ${deciding?"is-deciding":""} ${player.influence?"":"is-out"}" data-coup-player="${escape(player.player_id)}" data-sg-explain="player" ${tip(detail)}><h4><span>${playerMarks[index]}</span><strong>${escape(player.name)}</strong>${player.player_id===view.you?"<small>You</small>":""}</h4><div class="${CLASS}-player-stats"><span>💰 ${player.coins}</span><span>${"◆".repeat(player.influence)||"Out"}</span>${deciding?"<b>Deciding</b>":""}</div>${player.revealed.length?`<div class="${CLASS}-lost">Lost: ${player.revealed.map((card)=>roles[card.role][0]).join(" ")}</div>`:""}</article>`;
      }).join("");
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
      if(target && !target.disabled && choice) {choice.target=target.dataset.coupTarget;render();return true;}
      const response=event.target.closest("[data-coup-response]");
      if(response&&!response.disabled) {choice=JSON.parse(response.dataset.coupResponse);selected=[];render();return true;}
      const card=event.target.closest("[data-sg-select]");
      if(!card) return false;
      if(!can("lose")&&!can("keep")) return false;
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
      const stages={turn:"Choose action",challenge_action:"Role claim",block_window:"Block window",challenge_block:"Block claim",lose:"Reveal a role",exchange:"Keep roles",final_review:"Final result",game_over:"Game over"};
      byId("Round").textContent = `TURN ${view.turn} · ${stages[view.stage]||view.stage}`;
      byId("State").textContent = busy ? "Sending…" : view.legal_actions.length ? "Your decision" : ["final_review","game_over"].includes(view.stage) ? "Table review" : `Waiting · ${name(active)}`;
      byId("Board").innerHTML = renderBoard();
      byId("Results").innerHTML = renderReview();
      byId("Players").innerHTML = renderPlayers();
      if(!byId("Roles").childElementCount) byId("Roles").innerHTML=Object.keys(roles).map((role,index)=>influence({id:-index-1,role})).join("");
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
