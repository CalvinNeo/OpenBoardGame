(function () {
  "use strict";
  const GAME_ID = "sea_salt_paper";
  const PREFIX = "seaSaltPaper";
  const CLASS = GAME_ID;
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: {"zh": "海盐折纸", "en": "Sea Salt & Paper"},
    basic: {
      win: { zh: "累积得分最高者获胜，2、3、4 人目标分别为 40、35、30 分。", en: "Most total points wins when someone reaches 40, 35 or 30 points with two, three or four players." },
      turn: { zh: "从牌库抽两张留一张弃一张，或拿一张弃牌，然后打出对子并结束回合。", en: "Draw two and keep one, discarding the other, or take a discard, then optionally play duos and end your turn." },
      key: { zh: "至少 7 分时选择直接结束或最后机会，在抢先收分与让对手多行动一次之间权衡。", en: "At seven points choose Stop or Last Chance, balancing a safe score against giving opponents one final turn." },
    },
    sections: [
      { id: "your_cards", label: { zh: "我的牌与得分", en: "Your cards & score" }, html: {
        zh: "<p>YOUR HAND 始终展示自己的手牌，不受当前行动玩家影响。新拿到的牌标为 NEW。YOUR PLAYED DUOS 展示已打出的对子，这些牌仍属于你，仍计入颜色、美人鱼和倍增牌，但不能再次发动。</p><p>Round points 是本轮实时牌分，由手牌及已打对子共同组成。Banked total 只统计已经结算的轮次。Color bonus 是同色牌的最大数量，只有最后机会结算才会单独用到，不重复加入普通牌分。展开 Score breakdown 可看每类得分与颜色数量。最后机会或牌库耗尽可能使实际入账分数与实时牌分不同。</p>",
        en: "<p>YOUR HAND always shows your cards, even during another player's turn. Newly received cards are marked NEW. YOUR PLAYED DUOS shows cards you have already played. They still belong to you and count for colors, mermaids and multipliers, but cannot be activated again.</p><p>Round points is your live card score from your hand and played duos. Banked total includes only settled rounds. Color bonus is your largest color count and is used separately only for Last Chance, not added again to normal card points. Open Score breakdown for individual scoring families and color counts. Last Chance or deck exhaustion can make the awarded score differ from your live card score.</p>"
      } },
      { id: "effect_icons", label: { zh: "效果图标", en: "Effect icons" }, html: {
        zh: "<p>牌名旁的小图标表示能力，与牌种本身的图案分开。回收弃牌(♻️)表示螃蟹对子从任一弃牌堆任选一张。再次抽取(🔁)表示小船对子再进行一次抽取阶段。抽一张(🎴)表示鱼对子从牌库抽一张。随机偷牌(🖐️)表示鲨鱼和游泳者组成对子后，从指定对手手中随机拿一张，不能挑牌。</p><p>颜色计分(🎨)表示美人鱼按一个不同颜色的牌数计分，不是能代替其他牌的百搭牌。额外加分(➕)表示灯塔、鱼群、群落或船长按牌面指定的种类与数量增加分数。图标只是帮助识别，发动条件、每张分数和四张美人鱼立即获胜仍以牌面短文字及牌效说明为准。</p>",
        en: "<p>The small symbol beside a card's name identifies its ability, separately from its card-kind picture. Recover discard (♻️) lets a crab duo take any card from either discard pile. Draw again (🔁) gives a boat duo another draw phase. Draw one (🎴) gives a fish duo one card from the deck. Random steal (🖐️) lets a shark and swimmer duo take a random hidden card from a chosen opponent, not a card of your choice.</p><p>Color scoring (🎨) marks a mermaid's different-color scoring, not a wildcard that replaces another card. Bonus points (➕) marks a lighthouse, shoal, colony or captain's bonus for the kind and amount shown on the card. Symbols help recognition but do not replace the printed conditions, scoring amounts or the four-mermaid instant win.</p>"
      } },
      { id: "flow", label: { zh: "流程", en: "Flow" }, html: { zh: "<p>弃牌分两堆。抽两张时选择留下的牌，再选择另一张进入哪堆，必须先填空堆。也可直接拿任一弃牌堆顶。然后任意打出合法对子。每组只得 1 分，手中未打出的对子也计分。回合结束才检查牌库耗尽，耗尽时本轮无人得分。</p><p>轮末全员点击 Next Round 后继续。目标被达到后，先比较总分，再比较最后一轮得分，仍平分则共享胜利。持有四张美人鱼立即赢得整局。</p>", en: "<p>There are two discard piles. Draw two, choose one to keep and choose a pile for the other, filling an empty pile first. Alternatively take either discard top. You may then play any valid duos. Each duo is worth one point, including unplayed duos in hand. An exhausted deck at turn end cancels the round unless Last Chance is underway.</p><p>Every player reviews before Next Round. At the target compare total score, then last-round score, then share victory. Collecting four mermaids wins the whole game immediately.</p>" } },
      { id: "cards", label: { zh: "牌效", en: "Cards" }, html: { zh: "<p>螃蟹(🦀)对子从弃牌中任选一张。小船(⛵)对子再进行一次抽取阶段。鱼(🐟)对子从牌库抽一张。鲨鱼(🦈)与游泳者(🏊)组成对子，从一名对手手中随机偷一张。</p><p>贝壳(🐚)按数量得 0/2/4/6/8/10 分。章鱼(🐙)得 0/3/6/9/12 分。企鹅(🐧)得 1/3/5 分。水手(⚓)一张零分，两张 5 分。灯塔(🔦)每船加 1，鱼群(🌊)每鱼加 1，群落(🐣)每企鹅加 2，船长(🧭)每水手加 3。所有已打对子仍计入数量及颜色。</p><p>每张美人鱼(🧜)选择一个不同颜色，得该色牌数，因此依次取数量最多的不同颜色。</p>", en: "<p>Crabs (\ud83e\udd80) recover any discard. Boats (\u26f5) grant another draw phase. Fish (\ud83d\udc1f) draw one deck card. A shark (\ud83e\udd88) and swimmer (\ud83c\udfca) steal one random card from an opponent.</p><p>Shells (\ud83d\udc1a) score 0/2/4/6/8/10 for one through six. Octopuses (\ud83d\udc19) score 0/3/6/9/12. Penguins (\ud83d\udc27) score 1/3/5. Sailors (\u2693) score zero for one and five for two. Lighthouse (\ud83d\udd26) adds one per boat, Shoal (\ud83c\udf0a) one per fish, Colony (\ud83d\udc23) two per penguin and Captain (\ud83e\udded) three per sailor. Played duos still count for collections and colors.</p><p>Each mermaid (\ud83e\udddc) scores a different color, taking the largest remaining color count.</p>" } },
      { id: "calling", label: { zh: "叫停", en: "Calling" }, html: { zh: "<p>至少 7 分才可 Stop 或 Last Chance。Stop 立即结束，所有人拿正常牌分。Last Chance 公开叫牌者手牌，其他人各再一回合且随后亮牌。无人严格超过叫牌者时，叫牌者得正常牌分加最多颜色数量，其他人只得最多颜色数量。否则叫牌者只得最多颜色数量，其他人拿正常牌分。</p>", en: "<p>Stop and Last Chance require seven points. Stop settles everyone normally. Last Chance reveals the caller and gives each opponent one final turn, revealing their hand afterward. If nobody strictly beats the caller, the caller gets normal points plus their largest color count and opponents get only their largest color count. Otherwise the caller gets only that color bonus and opponents get normal points.</p>" } },
    ]
  };
  const kinds = {mermaid:["🧜","Mermaid","Score one different color count per mermaid. Four mermaids win immediately."],crab:["🦀","Crab","Play two crabs: score one duo point and recover any discard."],boat:["⛵","Boat","Play two boats: score one duo point and take another draw phase."],fish:["🐟","Fish","Play two fish: score one duo point and draw one card from the deck."],swimmer:["🏊","Swimmer","Pair with a shark to score one and steal one random opponent card."],shark:["🦈","Shark","Pair with a swimmer to score one and steal one random opponent card."],shell:["🐚","Shell","One through six score 0 / 2 / 4 / 6 / 8 / 10."],octopus:["🐙","Octopus","One through five score 0 / 3 / 6 / 9 / 12."],penguin:["🐧","Penguin","One through three score 1 / 3 / 5."],sailor:["⚓","Sailor","One scores zero. Two score five."],lighthouse:["🔦","Lighthouse","Add one point per boat, including played duos."],shoal:["🌊","Shoal","Add one point per fish, including played duos."],colony:["🐣","Colony","Add two points per penguin."],captain:["🧭","Captain","Add three points per sailor."]};
  const colors={white:"#c1cbd0",navy:"#334b7b",blue:"#5bace0",black:"#45454d",yellow:"#d9b744",green:"#6caa7a",grey:"#939b9f",peach:"#dca785",purple:"#a582c4",pink:"#d886ac",orange:"#db924b"};
  const cardEffects = {
    mermaid: ["1 different color", "1 pt/card · 4 win"],
    crab: ["Pair · 1 pt", "Recover discard"],
    boat: ["Pair · 1 pt", "Draw again"],
    fish: ["Pair · 1 pt", "Draw 1"],
    swimmer: ["+ 🦈 Shark · 1 pt", "Steal 1 randomly"],
    shark: ["+ 🏊 Swimmer · 1 pt", "Steal 1 randomly"],
    lighthouse: ["Each ⛵ Boat", "+1 point"],
    shoal: ["Each 🐟 Fish", "+1 point"],
    colony: ["Each 🐧 Penguin", "+2 points"],
    captain: ["Each ⚓ Sailor", "+3 points"],
  };
  const cardScales = {shell:[0,2,4,6,8,10],octopus:[0,3,6,9,12],penguin:[1,3,5],sailor:[0,5]};
  const abilityIcons = {
    crab: ["♻️", "Recover discard"],
    boat: ["🔁", "Draw again"],
    fish: ["🎴", "Draw one from the deck"],
    swimmer: ["🖐️", "Steal one random opponent card"],
    shark: ["🖐️", "Steal one random opponent card"],
    mermaid: ["🎨", "Color scoring, not a wildcard"],
    lighthouse: ["➕", "Bonus per boat"],
    shoal: ["➕", "Bonus per fish"],
    colony: ["➕", "Bonus per penguin"],
    captain: ["➕", "Bonus per sailor"],
  };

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
    let recentCards = [];
    let scoreDetailsOpen = false;
    const explanations = {
      commit: "Confirm this selection. It becomes public only when the rules reveal it. You may cancel before confirming.",
      review: "Review the itemized results. Every player, including eliminated players, must acknowledge before continuing.",
      next_round: "Acknowledge this round. The next round starts only after every player confirms.",
      confirm_end: "Confirm the final breakdown. Room Control enables Play Again only after everyone confirms.",
      player: "Full player names identify seats. Public scores and revealed cards are shown here. Hidden hands remain private.",
      round_score: "Your live card score for this round includes your hand and played duos. It updates after drawing, keeping, recovering, stealing or playing cards. Last Chance and deck exhaustion can change the points actually awarded.",
      banked_score: "Your banked total includes only settled rounds. Your live round points are not added until this round ends.",
      color_bonus: "The largest color count among your hand and played duos. This is scored separately only under Last Chance and is not included in normal round points.",
      score_details: "Duos, collections, multipliers and mermaids add up to your live round points. Played cards still count for colors and multiplier targets. Open this breakdown for counts and individual scoring families.",
      played_cards: "These are your played duos, not discarded cards. Each duo scores one point, and every card still counts toward colors, mermaids and multipliers. A played duo cannot be used again.",
      draw: "Draw two face-down cards, keep one and discard the other into a chosen pile. Fill an empty pile first.",
      take: "Take the top visible card of this discard pile instead of drawing two.",
      keep: "Keep this card. Choose a discard pile for the other offered card, filling an empty pile first.",
      duo: "Play two matching crabs, boats or fish, or one shark and swimmer. Score one point and use their effect.",
      recover: "Crab duo: recover any card from either discard pile, not only the top.",
      steal: "Shark and swimmer: choose an opponent. The server takes one random hidden card from their hand.",
      end_turn: "End your turn. Unplayed duos still score. If no Last Chance is underway and the deck is exhausted, this round scores zero.",
      stop: "At seven points, stop immediately. Everyone receives their normal card score.",
      last_chance: "At seven points, reveal your hand and grant each opponent one final turn. If nobody beats you, add your largest color count and opponents score only their color bonus. Otherwise you score only your color bonus."

    };
    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({ gameId: GAME_ID, attribute: "data-sg-explain", explanations: explanations,
      root: () => panel, button: byId("ExplainBtn"), bypass: ["#seaSaltPaperHelpBtn", "#seaSaltPaperExplainBtn"] });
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
      return `<${tag} ${selectable ? 'type="button"' : ''} class="${CLASS}-card${content.recent ? ' is-recent' : ''}" data-sea-card-id="${id}" ${attrs} data-sg-explain="${key}" style="--card-color:${color || 'var(--sg-accent)'}">${content.html}</${tag}>`;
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
    function cardEffect(kind) {
      const scale=cardScales[kind];
      if(scale) return `<span class="${CLASS}-card-effect" data-sea-effect="${kind}"><span>1–${scale.length} cards → pts</span><span class="${CLASS}-score-scale" style="--sea-score-count:${scale.length}">${scale.map((points,index)=>`<span aria-label="${index+1} ${index?"cards":"card"}: ${points} points">${points}</span>`).join("")}</span></span>`;
      return `<span class="${CLASS}-card-effect" data-sea-effect="${kind}">${cardEffects[kind].map((line)=>`<span>${escape(line)}</span>`).join("")}</span>`;
    }
    function cardFace(card, recent=false) {
      const kind=kinds[card.kind];
      const ability=abilityIcons[card.kind];
      return `<span class="${CLASS}-card-top"><span>${escape(card.color)}</span><span>#${card.id}</span></span><span class="${CLASS}-card-face"><span class="${CLASS}-icon">${kind[0]}</span>${recent?`<span class="${CLASS}-new">NEW</span>`:""}</span><strong class="${CLASS}-card-title"><span>${kind[1]}</span>${ability?`<span class="${CLASS}-ability-icon" data-sea-ability="${card.kind}" role="img" aria-label="${escape(`${ability[1]} (${ability[0]})`)}">${ability[0]}</span>`:""}</strong>${cardEffect(card.kind)}`;
    }
    function abilityDetail(kind) {
      const ability=abilityIcons[kind];
      return ability?` ${ability[1]} (${ability[0]}).`:"";
    }
    function seaCard(card,selectable=false,highlight=false) {
      const kind=kinds[card.kind];
      const recent=highlight&&recentCards.includes(card.id);
      return cardNode({recent,detail:`${kind[1]} (${kind[0]}) · ${card.color}. ${kind[2]}${abilityDetail(card.kind)} Color counts include cards in hand and played duos.`,html:cardFace(card,recent)},`card${card.id}`,card.id,selectable,colors[card.color]);
    }
    function renderPersonal() {
      const player=me();
      if(!player) return "";
      const score=player.breakdown;
      const allCards=[...player.hand,...player.played.flat()];
      const sum=(values)=>Object.values(values||{}).reduce((total,value)=>total+value,0);
      const newNames=player.hand.filter((card)=>recentCards.includes(card.id)).map((card)=>`${kinds[card.kind][0]} ${kinds[card.kind][1]} · ${card.color}`);
      let html="";
      if(score) {
        const metrics=[["round_score","Round points",score.total],["banked_score","Banked total",player.score],["color_bonus","Color bonus",score.color_bonus]];
        html+=`<div class="${CLASS}-scores" aria-label="Live score" aria-live="polite">${metrics.map(([key,label,value])=>`<div class="${CLASS}-metric" data-sg-explain="${key}" ${tip(explanations[key])}><span>${label}</span><div><strong data-sea-score="${key}">${value}</strong>${key==="banked_score"?`<small> / ${view.target}</small>`:""}</div></div>`).join("")}</div>`;
        const components=[["Duos",score.pairs],["Collections",sum(score.collections)],["Multipliers",sum(score.multipliers)],["Mermaids",score.mermaids]];
        const parts=`<div class="${CLASS}-score-parts" data-sg-explain="score_details">${components.map(([label,value])=>`<span ${tip(`${label}: ${value} points. ${explanations.score_details}`)}>${label} <strong>${value}</strong></span>`).join("")}</div>`;
        const counts={};
        const colorCounts={};
        allCards.forEach((card)=>{counts[card.kind]=(counts[card.kind]||0)+1;colorCounts[card.color]=(colorCounts[card.color]||0)+1;});
        const rows=[...Object.entries(score.collections||{}),...Object.entries(score.multipliers||{})].filter(([kind])=>counts[kind]);
        html+=`<details class="${CLASS}-score-details" data-sea-score-details ${scoreDetailsOpen?"open":""}><summary data-sg-explain="score_details">Score breakdown · ${allCards.length} collected cards</summary><div>${parts}<p>Duos ${score.pairs} + collections ${sum(score.collections)} + multipliers ${sum(score.multipliers)} + mermaids ${score.mermaids} = <strong>${score.total}</strong></p>${rows.map(([kind,value])=>`<p>${kinds[kind][0]} ${kinds[kind][1]} ×${counts[kind]} <strong>${value} points</strong></p>`).join("")}<div class="${CLASS}-color-counts">${Object.entries(colorCounts).map(([color,count])=>`<span style="--card-color:${colors[color]}" ${tip(`${color}: ${count} cards, including played duos. Mermaids use different colors. The largest count is the Last Chance color bonus.`)}>${escape(color)} ×${count}</span>`).join("")}</div></div></details>`;
      }
      html+=caption("YOUR HAND",`${player.hand_count} cards`)+`<div class="${CLASS}-received" role="status">${newNames.length?`Just received: ${escape(newNames.join(" · "))}`:""}</div><div class="${CLASS}-cards" data-sea-hand>${player.hand.map((card)=>seaCard(card,can("duo"),true)).join("")||`<p class="${CLASS}-empty">No cards in hand yet.</p>`}</div>${can("duo")&&selected.length?confirmHTML("Play duo",validPair()):""}`;
      if(view.stage==="play") html+=`<div class="${CLASS}-inline">${button("End turn","end_turn")}${button("Stop · 7+","stop")}${button("Last Chance · 7+","last_chance")}</div>`;
      if(player.played.length) html+=caption("YOUR PLAYED DUOS",`${player.played.length} played`)+`<div class="${CLASS}-played" data-sg-explain="played_cards">${player.played.map((pair,index)=>`<div class="${CLASS}-duo"><span class="${CLASS}-duo-label" ${tip(explanations.played_cards)}>Duo ${index+1} · 1 point</span><div class="${CLASS}-duo-cards">${pair.map((card)=>seaCard(card)).join("")}</div></div>`).join("")}</div>`;
      return html;
    }
    function validPair() {
      const cards=(me()?.hand||[]).filter((card)=>selected.includes(card.id));
      return cards.length===2 && (cards[0].kind===cards[1].kind && ["crab","boat","fish"].includes(cards[0].kind) || cards.some((card)=>card.kind==="shark") && cards.some((card)=>card.kind==="swimmer"));
    }
    function renderBoard() {
      let html=view.caller?`<div class="${CLASS}-status">Last Chance · ${escape(name(view.caller))} called</div>`:"";
      html+=caption("THE TIDE",`${view.deck_count} cards in deck`)+`<div class="${CLASS}-spread"><button type="button" class="${CLASS}-deck" data-sg-action='{"type":"draw"}' data-sg-explain="draw" ${can("draw")?"":"disabled"}><strong>≈</strong><span>Draw two</span><small>${view.deck_count} left</small></button>${view.piles.map((pile,index)=>`<div class="${CLASS}-pile">${pile.length ? `<button type="button" class="${CLASS}-card" style="--card-color:${colors[pile.at(-1).color]}" data-sea-pile="${index}" data-sg-explain="card${pile.at(-1).id}" ${can("take")?"":"disabled"}>${cardFace(pile.at(-1))}</button>` : `<div class="${CLASS}-card">Empty pile</div>`}<small>Pile ${index+1} · ${pile.length} cards</small>${choice?.type==="take" && choice.pile===index?confirmHTML("Take top card"):""}</div>`).join("")}</div>`;
      view.piles.filter((pile)=>pile.length).forEach((pile)=>{
        const card=pile.at(-1);
        const kind=kinds[card.kind];
        explanations[`card${card.id}`]=`${explanations.take} ${kind[1]} (${kind[0]}) · ${card.color}. ${kind[2]}${abilityDetail(card.kind)}`;
      });
      if(view.offered.length) html+=caption("KEEP ONE", "Discard the other")+`<div class="${CLASS}-cards">${view.offered.map((card)=>seaCard(card,can("keep"))).join("")}</div>${selected.length?`<div class="${CLASS}-inline">Discard other to ${view.piles.map((pile,index)=>button(`Pile ${index+1}`,"keep",{card:selected[0],pile:index},can("keep")&&(!view.piles.some((entry)=>!entry.length)||!pile.length))).join("")}</div>`:""}`;
      if(view.stage==="recover") html+=view.piles.map((pile,index)=>caption(`RECOVER · PILE ${index+1}`)+`<div class="${CLASS}-cards">${pile.map((card)=>`<div>${seaCard(card,can("recover"))}${selected.includes(card.id)?`<div class="${CLASS}-inline">${button("Recover card","recover",{card:card.id,pile:index})}</div>`:""}</div>`).join("")}</div>`).join("");
      if(view.stage==="steal") html+=caption("STEAL ONE RANDOM CARD")+`<div class="${CLASS}-inline">${view.players.filter((player)=>player.player_id!==view.you&&player.hand_count).map((player)=>`<button type="button" data-sea-target="${escape(player.player_id)}" ${can("steal")?"":"disabled"}>${escape(player.name)} · ${player.hand_count} cards</button>`).join("")}</div>${choice?.type==="steal"?confirmHTML(`Steal from ${name(choice.target)}`):""}`;
      return html;
    }
    function renderPlayers() {
      return view.players.map((player,index)=>`<article class="${CLASS}-player"><h4><span>${["🔴","🔵","🟢","🟡"][index]}</span><strong>${escape(player.name)}</strong><span>${player.player_id===view.you?"· You":""}</span></h4><p ${tip(`Total score: ${player.score}. ${player.hand_count} cards in hand. Played duos remain visible and still count for colors and collections.`)}>${player.score} banked · ${player.hand_count} in hand</p><div class="${CLASS}-mini">${(player.player_id===view.you?[]:player.played).map((pair)=>`<span ${tip(pair.map((card)=>`${kinds[card.kind][1]} · ${card.color}`).join(" + "))}>${pair.map((card)=>kinds[card.kind][0]).join(" ")}</span>`).join("")}</div>${player.player_id!==view.you&&player.hand.length?`<details><summary>Revealed hand</summary><div class="${CLASS}-cards">${player.hand.map((card)=>seaCard(card)).join("")}</div></details>`:""}</article>`).join("");
    }
    function reviewDetails() {
      if(!view.summary) return "";
      return `<p>${escape(view.summary.reason.replaceAll("_"," "))}${view.summary.caller?` · ${escape(name(view.summary.caller))}: ${view.summary.success?"successful":"beaten"}`:""}</p>`+view.summary.rows.map((row)=>{const score=row.breakdown;return `<article><strong>${escape(name(row.player_id))} · +${row.awarded} → ${row.total}</strong><p>Duos ${score.pairs} · Collections ${Object.values(score.collections).reduce((total,value)=>total+value,0)} · Multipliers ${Object.values(score.multipliers).reduce((total,value)=>total+value,0)} · Mermaids ${score.mermaids} · Color bonus ${score.color_bonus}</p><details><summary>Collection breakdown</summary><ul>${Object.entries(score.collections).map(([kind,value])=>`<li>${kinds[kind][1]}: ${value}</li>`).join("")}${Object.entries(score.multipliers).map(([kind,value])=>`<li>${kinds[kind][1]}: ${value}</li>`).join("")}</ul></details></article>`;}).join("");
    }
    function commit() { if(choice) send(choice); else if(validPair()) send({type:"duo",cards:selected.slice()}); }
    function handleClick(event) {
      const pile=event.target.closest("[data-sea-pile]");
      if(pile&&!pile.disabled) {choice={type:"take",pile:Number(pile.dataset.seaPile)};selected=[];render();return true;}
      const target=event.target.closest("[data-sea-target]");
      if(target&&!target.disabled) {choice={type:"steal",target:target.dataset.seaTarget};render();return true;}
      const card=event.target.closest("[data-sg-select]");
      if(!card) return false;
      const id=Number(card.dataset.sgSelect);choice=null;
      if(view.stage==="play") selected=selected.includes(id)?selected.filter((entry)=>entry!==id):selected.length<2?[...selected,id]:[id];
      else selected=selected.includes(id)?[]:[id];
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
      byId("Personal").innerHTML = renderPersonal();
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
      const sameRound=view&&data.room_id===activeRoom&&view.round===data.view.round&&view.you===data.view.you;
      if(sameRound) scoreDetailsOpen=Boolean(byId("Personal").querySelector("[data-sea-score-details]")?.open);
      const previousHand=sameRound?me()?.hand||[]:null;
      const nextHand=data.view.players.find((player)=>player.player_id===data.view.you)?.hand||[];
      if(!sameRound) {recentCards=[];scoreDetailsOpen=false;}
      else if(view.step!==data.view.step) {
        const gained=nextHand.filter((card)=>!previousHand.some((entry)=>entry.id===card.id)).map((card)=>card.id);
        recentCards=gained.length?gained:recentCards.filter((cardId)=>nextHand.some((card)=>card.id===cardId));
      }
      if (!view || data.room_id !== activeRoom || view.step !== data.view.step) { selected = []; choice = null; }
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
        recentCards = [];
        scoreDetailsOpen = false;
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
    panel.addEventListener("toggle", (event) => { if(event.target.isConnected&&event.target.matches("[data-sea-score-details]")) scoreDetailsOpen=event.target.open; }, true);
    panel.addEventListener("pointermove", (event) => { if (press && Math.hypot(event.clientX-press.x,event.clientY-press.y)>10) moved = true; });
    panel.addEventListener("pointercancel", () => { moved = true; press = null; });
    panel.addEventListener("click", (event) => {
      if (moved) { moved = false; return; }
      if (event.target.closest("[data-sg-cancel]")) { selected = []; choice = null; render(); return; }
      if (event.target.closest("[data-sg-commit]")) { commit(); return; }
      const action = event.target.closest("[data-sg-action]");
      if (action && !action.disabled) { send(JSON.parse(action.dataset.sgAction)); return; }
      if (handleClick(event)) return;
      const node = event.target.closest("[data-sg-tip]");
      if (node && !node.closest("button")) { showTip(node); return; }
      if (!event.target.closest("button,summary,details,[data-sg-confirm]")) { selected = []; choice = null; render(); }
    });
    panel.addEventListener("pointerover", (event) => { const node = event.target.closest("[data-sg-tip]"); if (event.pointerType === "mouse" && node && !node.closest("button")) showTip(node); });
    panel.addEventListener("pointerout", (event) => { if (event.target.closest("[data-sg-tip]")) hideTip(); });
    panel.addEventListener("focusin", (event) => { if (event.target.matches("[data-sg-tip]")) showTip(event.target); });
    document.addEventListener("keydown", (event) => { if (event.key === "Escape") { hideTip(); if (selected.length || choice) { selected=[]; choice=null; render(); } } });
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", hideTip);
    byId("HelpBtn").addEventListener("click", () => help.open());
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    window.showSeaSaltPaperHeaderActions = (visible) => { byId("HeaderActions").style.display = visible ? "flex" : "none"; if (!visible) { help.close(); explain.exit(); hideTip(); } };
    window.renderSeaSaltPaperGameState = renderState;
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => { if (busy) { busy = false; clearTimeout(requestTimer); render(); } });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined" && currentRoomState?.status !== "lobby" && lastGameStatePayload?.room_id === currentRoomState?.room_id) renderState(lastGameStatePayload);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
