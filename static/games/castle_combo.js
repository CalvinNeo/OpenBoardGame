(function () {
  "use strict";

  const GAME_ID = "castle_combo";
  const PREFIX = "castleCombo";
  const byId = (suffix) => document.getElementById(PREFIX + suffix);
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
  const placeName = (place) => place === "castle" ? "🏰 Castle" : "🏘️ Village";
  const seatColors = ["#c38c34", "#649aab", "#b2799e", "#8b9a50", "#c97951"];
  const seatShapes = ["◆", "●", "▲", "■", "⬟"];
  const HELP = {
    gameId: GAME_ID, compact: true,
    title: { zh: "城堡嘉年华", en: "Castle Combo" },
    basic: {
      win: { zh: "九轮后将九张角色的条件分和剩余钥匙(🔑)分相加，最高分获胜，同分比较钱袋外的金币(💰)。", en: "After nine rounds, win with the highest total of character scores and remaining keys(🔑), breaking ties with gold(💰) outside purses." },
      turn: { zh: "招募前可花一把钥匙(🔑)移动信使(📯)或刷新其所在地，再拿一张该地角色并相邻放入不超过三乘三的阵列。", en: "Optionally spend one key(🔑) to move the messenger(📯) or refresh its market, then recruit one card there into your connected, at most three-by-three tableau." },
      key: { zh: "兼顾即时收益和行列组合，缺钱时可免费背面放牌(🂠)获得六金币和两钥匙，但放弃该牌能力、盾徽和分数。", en: "Balance immediate income and positional combinations, taking a free face-down card(🂠) for six gold and two keys when needed, but losing its abilities, shields and card points." }
    },
    sections: [
      { id: "turn", label: { zh: "回合", en: "Turns" }, html: {
        zh: "<p>每人从十五金币(💰)和两钥匙(🔑)开始，随机决定首位玩家。信使(📯)从村庄(🏘️)开始，另一个市场是城堡(🏰)。</p><p>每回合招募前最多用一把钥匙，选择移动信使或刷新其当前市场。查看另一市场不会移动信使。随后支付折后费用正面招募，或免费背面放牌(🂠)并得到六金币和两钥匙。</p><p>能力结算后，正面牌的信使图标将信使移到另一地。没有图标或背面牌不移动它，再补满两地市场。所有人各放一张后暂停，所有玩家点击 Next Round 才继续。第九轮后所有玩家确认最终分数才可重玩。</p>",
        en: "<p>Start with fifteen gold(💰) and two keys(🔑), with a random first player. The messenger(📯) starts in the Village(🏘️), below the Castle(🏰) market.</p><p>Before recruiting, spend at most one key to either move the messenger or replace every card in its current market. Viewing another market does not move it. Pay the discounted cost to recruit face up, or take a free face-down card(🂠) for six gold and two keys.</p><p>Resolve the ability. A face-up card with a messenger icon moves it to the other place. Otherwise it stays. Refill both markets. After everyone places one card, review the round and have everyone click Next Round. After round nine, everyone confirms final scores before replay.</p>"
      } },
      { id: "grid", label: { zh: "摆放", en: "Tableau" }, html: {
        zh: "<p>首牌不必位于最终阵列中心。此后每张牌须与已有牌正交相邻，不能只接触角落。阵列横向和纵向跨度都不能超过三格，旧牌不能移动。</p><p>框位箭头(←)(→)(↑)(↓)只调整尚未确定的空白边界，不移动角色、不发送动作、不提前固定阵列。向左查看可向左扩展，使首牌最终成为最右列。所有合法摆法都可通过相应框位访问。</p><p>选市场牌及正面或背面，再点合法空位的加号(＋)，最后在该格 Recruit。Cancel、Escape 或周围空白取消预览，确认前不花资源。位置分直到最终三行三列确定才固定，实时分数仅供预览。</p>",
        en: "<p>The first card need not end up in the center. Each later card must share an edge with an existing card, not just a corner. Width and height stay within three cells, and placed cards never move.</p><p>Frame arrows(←)(→)(↑)(↓) reveal possible empty boundaries without moving cards, sending an action or fixing the final grid. Looking further left allows expansion so the first card can become the right column. Every legal placement remains reachable.</p><p>Select a character, choose face up or down, then a legal plus(＋) before clicking Recruit in that cell. Cancel, Escape or empty space cancels without spending. Position conditions become fixed only as the final rows and columns fill. Live points are provisional.</p>"
      } },
      { id: "abilities", label: { zh: "能力", en: "Abilities" }, html: {
        zh: "<p>新牌计入自己的能力。永久折扣(🏷️)叠加但只影响后续购买，费用最低为零。费用计分和弃牌取资源都按印刷费用，不按折后支付。双盾牌提供两个盾徽。</p><p>二选一必须选一个效果。邻座只比较左右邻座，取较多者为自己获得资源。对手指所有其他人。弃牌能力(🗑️)从指定市场选一张弃掉，获得其印刷费用数量的金币或钥匙，即使该地没有信使也可执行。</p><p>钱袋(👛)能力从供应放金币，不扣自己的金币，不超过容量，不能取出。管家填满至多两个钱袋，候选超过两个时由你选择。银行家可选每钱袋加两金币或得三钥匙，没有合适钱袋时效果可为零。</p>",
        en: "<p>A new card counts for its own ability. Discounts(🏷️) stack but affect only later purchases, never below zero. Cost scoring and discard rewards use printed cost, not discounted payment. Double shields count twice.</p><p>Choose-between cards require one option. Neighbor effects compare only the players immediately left and right and give you the higher reward. Opponent effects affect everyone else. Discard abilities(🗑️) remove a card from the specified market, even without the messenger, and grant its printed cost in gold or keys.</p><p>Purse(👛) abilities add supply gold without spending your stock, respecting capacity. It cannot be withdrawn. The Steward fills up to two purses, with a choice if more than two have space. The Banker offers two gold in every purse or three keys. No suitable purse can mean zero benefit.</p>"
      } },
      { id: "score", label: { zh: "计分", en: "Scoring" }, html: {
        zh: "<p>分数(⭐)按每张角色的终局条件独立累计。行(↔)、列(↕)只统计对应行列，交叉(✚)统计该行或列且交点只算一次。配对、三连同盾和旗帜组可组成多组，同一张牌的组内元素不重复使用。</p><p>终局将剩余金币自动放入有空位的钱袋。基础版所有钱袋都每金币两分，无需手动分配。银行家额外按全部钱袋金币计分。每把剩余钥匙再得一分，钱袋外金币只破平，仍同分则共同获胜。</p><p>背面牌没有盾徽、旗帜、印刷费用、能力、信使图标或牌分，但占位置并满足木匠的背面牌条件。实时分数不预测未来牌，位置分可能随扩展改变。终局逐卡列出分值。</p>",
        en: "<p>Points(⭐) come independently from each character. Row(↔), column(↕), and cross(✚) count the indicated lines, counting the intersection once. Sets can score repeatedly, but an element cannot be reused within one card's set calculation.</p><p>Automatically fill purse capacity from remaining gold at the end. All base purses score two per gold, so allocation cannot change the optimal score. The Banker additionally scores all stored gold. Each key adds one point. Unstored gold only breaks ties, with a shared win if still tied.</p><p>Face-down cards have no shields, banners, printed cost, abilities, messenger icon or card score. They occupy space and satisfy the Carpenter. Live points do not predict future cards and positional points can change. Final scoring lists every card contribution.</p>"
      } },
      { id: "icons", label: { zh: "图标", en: "Icons" }, html: {
        zh: "<p>城堡(🏰)、村庄(🏘️)、金币(💰)、钥匙(🔑)、信使(📯)、分数(⭐)、钱袋(👛)、折扣(🏷️)、弃牌(🗑️)、背面牌(🂠)与空位(＋)。</p><p>六种盾徽是贵族(👑)、信仰(⛪)、学识(🎓)、军事(⚔️)、工艺(🔨)、农民(🌾)。图案和文字同时区别类型，不只依赖颜色。行(↔)、列(↕)、交叉(✚)、不同类型(≠)、缺少类型(∅)表示紧凑条件。</p><p>非交互元素悬停或轻触提示三秒。Explain 后点虚线对象可读具体能力，禁用按钮也有效。Escape 退出解释或关闭弹框。</p>",
        en: "<p>Castle(🏰), Village(🏘️), gold(💰), key(🔑), messenger(📯), points(⭐), purse(👛), discount(🏷️), discard(🗑️), face-down card(🂠), and empty space(＋).</p><p>Shields are Nobility(👑), Faith(⛪), Scholarship(🎓), Military(⚔️), Craftsmanship(🔨), and Peasantry(🌾). Icons and text identify them in addition to color. Compact formulas use row(↔), column(↕), cross(✚), distinct types(≠), and missing types(∅).</p><p>Hover or tap noninteractive elements for a three-second tip. Explain then a dashed target describes its exact ability, including disabled buttons. Escape exits Explain or closes a dialog.</p>"
      } },
      { id: "decks", label: { zh: "牌库", en: "Decks" }, html: {
        zh: "<p>七十八张不同角色，城堡村庄各三十九张，两地通常各展示三张。弃牌公开，未来牌序隐藏。</p><p>牌堆耗尽时洗回同地弃牌。仍无法补足三张就移除该地剩余牌，信使固定于另一地，仍可用一钥匙刷新剩下的市场。</p><p>重连、旁观和存档恢复不重抽牌。机器人只根据公开市场与阵列评估，不看未来牌序。本实现不含扩展。</p>",
        en: "<p>Seventy-eight unique characters, thirty-nine in each place, with three normally visible per market. Discards are public and future deck order is hidden.</p><p>Reshuffle a place's discards when its deck runs out. If it still cannot fill three cards, remove that place's remaining cards and fix the messenger at the other. One key can still refresh the surviving market.</p><p>Reconnecting, spectating and restoring saves never redraw cards. Bots use public markets and tableaus, not future deck order. No expansion cards are included.</p>"
      } }
    ]
  };

  function init() {
    const panel = byId("Panel");
    if (!panel || panel.dataset.initialized) return;
    panel.dataset.initialized = "true";
    let view = null;
    let activeRoom = null;
    let marketTab = "village";
    let boardPlayer = null;
    let frame = null;
    let selectedCard = null;
    let selectedSlot = null;
    let selectedPurses = [];
    let faceDown = false;
    let pendingConfirm = null;
    let busy = false;
    let requestTimer = null;
    let tooltipTimer = null;
    let reviewKey = null;
    let hintData = null;
    let hintRequest = null;
    let hintSerial = 0;
    let hintTimer = null;
    let hintError = false;
    let hintLanguage = typeof window.obgHelpLang === "function" ? window.obgHelpLang() : "zh";
    let press = null;
    let moved = false;
    const explanations = {
      resources: { zh: "金币(💰)用于购买。钥匙(🔑)在招募前至多用一把来移动信使或刷新当前市场，余钥匙每把一分。折扣(🏷️)只影响后续购买。当前分数(⭐)为现有阵列预览，位置条件仍可能改变。", en: "Gold(💰) buys characters. Spend at most one key(🔑) before recruiting to move the messenger or refresh its market. Each leftover key scores one. Discounts(🏷️) affect future purchases. Live points(⭐) are provisional." },
      messenger: { zh: "只能从信使(📯)所在地招募，招募前花一钥匙可移动或刷新，每回合至多一次。正面角色有信使图标则结算后移到另一地。查看市场页签不移动它。", en: "Recruit only where the messenger(📯) stands. One key before recruiting may move it or refresh its market, once per turn. A face-up card's messenger icon moves it to the other place. Viewing tabs does not move it." },
      frame: { zh: "箭头只调整三乘三显示框，不移动角色、不消耗资源。所有已有牌保持可见，移动空白边界可访问每个合法位置。满三格的方向固定，首牌不必居中。", en: "Arrows shift the three-by-three display, never cards or resources. Every placed card stays visible and every legal placement remains reachable. Boundaries lock at three cells. The first card need not be centered." },
      recruit: { zh: "正面支付折后费用，背面免费并得六金币两钥匙。选择相邻空位再原地确认才发送，旧牌不能移动，宽高都不超过三格。", en: "Pay the discounted cost face up, or take it face down for six gold and two keys. Select a neighboring space and confirm there to send. Placed cards never move and the span cannot exceed three by three." },
      move_messenger: { zh: "招募前花一钥匙移动信使到另一地，不能同回合再刷新。只有一个市场时不可移动。", en: "Spend one key before recruiting to move the messenger to the other place. You cannot then refresh this turn. Unavailable if only one market survives." },
      refresh: { zh: "招募前花一钥匙弃掉并补满信使所在地全部市场牌，信使不主动移动。本回合不能再用钥匙。", en: "Spend one key before recruiting to discard and refill every card at the messenger's market without moving it. No further key can be spent this turn." },
      review: { zh: "每位玩家都须确认，包括离线玩家。View board 或 Escape 只收起窗口，不跳过确认。全员确认终局后才能重玩。", en: "Every player must confirm, including disconnected players. View board or Escape docks the dialog without acknowledging. Replay requires everyone to confirm final scores." },
      confirm: { zh: "确认后才支付资源并发送动作，Cancel、Escape 或点周围空白取消选择。", en: "Commit the preview and spend its resources. Cancel, Escape or empty space cancels before sending." },
      face_down: { zh: "背面牌(🂠)免费并得六金币两钥匙，没有能力、信使移动、盾徽、旗帜、费用或牌分，仍占一位置。", en: "A face-down card(🂠) is free and grants six gold and two keys, with no ability, messenger movement, shields, banner, cost or card points. It occupies one space." },
      player: { zh: "查看该玩家公开阵列，不改变行动玩家。颜色形状和真实姓名标识座位，完整姓名可悬停查看。", en: "View this player's public tableau without changing the active player. Color, shape and actual name identify seats, with the full name on hover." }
    };
    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({ gameId: GAME_ID, attribute: "data-cc-explain", explanations: explanations,
      root: () => panel, button: byId("ExplainBtn"), bypass: ["#castleComboHintBtn", "#castleComboHelpBtn", "#castleComboExplainBtn", "#castleComboReviewClose", "#castleComboHint"] });
    const me = () => view?.players.find((player) => player.player_id === view.you);
    const member = (playerId) => view?.players.find((player) => player.player_id === playerId);
    const playerName = (playerId) => member(playerId)?.name || "Spectator";
    const can = (kind) => !busy && Boolean(view?.legal_actions.includes(kind));
    const shieldIcon = (key) => view?.shields[key]?.icon || "";
    const tipAttrs = (text) => `data-cc-tip="${escape(text)}" tabindex="0"`;
    const placeIcon = (place) => place === "castle" ? "🏰" : "🏘️";

    function closeHint() {
      clearTimeout(hintTimer);
      hintRequest = null;
      byId("Hint").close();
    }

    function renderHint() {
      const body = byId("HintBody");
      const chinese = hintLanguage === "zh";
      const local = (text) => text?.[hintLanguage] || text?.en || "";
      byId("Hint").querySelectorAll("[data-cc-hint-lang]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.ccHintLang === hintLanguage)));
      if (!view) {
        body.innerHTML = `<p>${chinese ? "先在 Room Control 准备，至少两人加入后按 Start。开局后这里会按当前局势给出排序建议。" : "Ready up in Room Control and use Start with at least two players. Ranked, position-specific advice appears once the game starts."}</p>`;
        return;
      }
      if (hintRequest) {
        body.innerHTML = `<p>${chinese ? "正在分析当前可见的市场与阵列…" : "Analyzing the visible markets and tableaus…"}</p>`;
        return;
      }
      if (hintError || !hintData) {
        body.innerHTML = `<p>${chinese ? "暂时无法获取当前建议，请确认连接后重试。" : "Current advice is unavailable. Check your connection and retry."}</p><button type="button" data-cc-hint-retry>Retry</button>`;
        return;
      }
      body.innerHTML = `<p class="cc-hint-summary">${escape(local(hintData.summary))}</p><ol class="cc-hint-list">${hintData.items.map((item) => `<li class="cc-hint-item"><strong>${escape(local(item.title))}</strong>${item.reasons.map((reason) => `<p>${escape(local(reason))}</p>`).join("")}</li>`).join("")}</ol>${hintData.notes.map((note) => `<p class="cc-hint-note">${escape(local(note))}</p>`).join("")}`;
    }

    function requestHint() {
      clearTimeout(hintTimer);
      hintData = null;
      hintError = false;
      hintRequest = null;
      if (!view) { renderHint(); return; }
      if (typeof roomSessionReady !== "undefined" && !roomSessionReady) { hintError = true; renderHint(); return; }
      const request = { id: `castle-combo-hint-${++hintSerial}`, step: view.step, room: activeRoom };
      hintRequest = request;
      renderHint();
      socket.emit("game:preview", { request_id: request.id, action: { type: "hint", step: request.step } });
      hintTimer = setTimeout(() => {
        if (hintRequest !== request) return;
        hintRequest = null;
        hintError = true;
        renderHint();
      }, 8000);
    }

    function openHint() {
      help.close();
      explain.exit();
      hideTip();
      const scroll = window.scrollY;
      if (!byId("Hint").open) byId("Hint").showModal();
      window.scrollTo(0, scroll);
      requestHint();
    }

    function conditionFormula(condition) {
      const kind = condition.type;
      const scope = condition.line && condition.column ? "✚" : condition.line ? "↔" : condition.column ? "↕" : "";
      if (kind === "PerShield") return scope + shieldIcon(condition.shield);
      if (kind === "PerDifferentShieldType") return scope + "≠🛡️";
      if (kind === "PerMissingShieldType") return "∅🛡️";
      if (kind === "IfShieldMissing") return "∅" + shieldIcon(condition.shield);
      if (kind === "PerShieldsSet") return condition.shields.map(shieldIcon).join("+");
      if (kind === "PerIdenticalShieldsSet") return `${condition.count}×🛡️`;
      if (kind === "PerBanner") return placeIcon(condition.banner);
      if (kind === "PerBannersSet") return condition.banners.map(placeIcon).join("+");
      if (kind === "PerCardWithShieldCount") return `${condition.count}🛡️/card`;
      if (kind === "PerCardWithCost") return `${condition.or_greater ? "≥" : "="}${condition.cost}💰`;
      if (kind === "PerCardWithDiscount") return "🏷️ card";
      if (kind === "IfCardFlippedDown") return "≥1🂠";
      if (kind === "PerGoldInPurse") return `👛💰 ≤${condition.limit}`;
      if (kind === "PerGoldInAllPurses") return "all 👛💰";
      if (kind === "PerKey") return "🔑";
      if (kind === "PerCardWithPurse") return "👛 card";
      if (kind === "PerFullPosition") return "filled ▣";
      if (kind === "PerEmptyPosition") return "empty □";
      if (kind === "BestNeighbor") return "neighbor " + conditionFormula(condition.condition);
      if (kind === "IfPosition") {
        const position = condition.position.map((row) => row.map((value) => value ? "1" : "0").join("")).join("");
        return ({ "100100100": "left column", "001001001": "right column", "111000000": "top row", "000000111": "bottom row", "010010010": "middle column", "000111000": "middle row", "101000101": "corner", "010101010": "edge, not corner" })[position] || "marked position";
      }
      return "condition";
    }

    function effectFormula(effect) {
      if (effect.type === "Discount") return "🏷️ " + ["castle", "village"].filter((place) => effect[place]).map((place) => `${placeIcon(place)}−${effect[place]}`).join(" ");
      if (["GainGold", "GainKeys"].includes(effect.type)) return `+${effect.gain}${effect.type === "GainGold" ? "💰" : "🔑"}${effect.condition ? " × " + conditionFormula(effect.condition) : ""}${effect.opponents_gain ? ` / others +${effect.opponents_gain}` : ""}`;
      if (effect.type === "PutGoldOnCard") return effect.cards_limit ? `👛 Fill ${effect.cards_limit}` : `👛 +${effect.gold}💰 each`;
      if (effect.type === "DiscardFromRiver") return `🗑️${placeIcon(effect.river)} → ${effect.token === "gold" ? "💰" : "🔑"}`;
      if (effect.type === "ChooseBetween") return `${effectFormula(effect.effect1)} / ${effectFormula(effect.effect2)}`;
      return "";
    }

    function cardDetail(card) {
      return {
        zh: `${card.name_zh}（${card.name}），${placeName(card.place)}，印刷费用 ${card.cost}💰。${card.shields.map((key) => `${view.shields[key].name_zh}(${shieldIcon(key)})`).join("、")}。${card.ability_zh}。${card.scoring_zh}。${card.move_messenger ? "正面招募后信使(📯)移到另一地。" : "不会移动信使(📯)。"}`,
        en: `${card.name}, ${placeName(card.place)}, printed cost ${card.cost}💰. ${card.shields.map((key) => `${view.shields[key].name}(${shieldIcon(key)})`).join(", ")}. ${card.ability}. ${card.scoring_text}. ${card.move_messenger ? "Move the messenger(📯) to the other place after recruitment." : "Does not move the messenger(📯)."}`
      };
    }

    function cardHTML(card, options = {}) {
      const key = `card_${card.id}`;
      explanations[key] = cardDetail(card);
      const clickable = options.market || options.purse;
      const selected = options.market ? selectedCard === card.id : selectedPurses.includes(card.id);
      const attrs = clickable ? `${options.market ? `data-cc-card="${card.id}"` : `data-cc-purse="${card.id}"`} aria-pressed="${selected}"` : tipAttrs(cardDetail(card).en);
      const cost = options.market ? card.price : card.cost;
      const tag = clickable ? "button" : "div";
      return `<${tag} ${clickable ? 'type="button"' : ""} class="cc-card ${options.purse ? "cc-eligible" : ""}" data-place="${card.place}" data-cc-explain="${key}" ${attrs}>
        <span class="cc-card-top"><span class="cc-cost">${cost}💰${cost !== card.cost ? `<del>${card.cost}</del>` : ""}</span><span>${card.move_messenger ? "📯" : placeIcon(card.place)}</span></span>
        <span class="cc-card-name">${escape(card.name_zh)}<small>${escape(card.name)}</small></span>
        <span class="cc-shields">${card.shields.map((shield) => `<span class="cc-shield" style="--cc-shield:${view.shields[shield].color}" aria-label="${escape(view.shields[shield].name)}">${shieldIcon(shield)}</span>`).join("")}</span>
        <span class="cc-ability">${card.effects.map(effectFormula).map(escape).join("<br>")}</span>
        ${options.entry && card.scoring.condition.type === "PerGoldInPurse" ? `<span class="cc-purse">👛 ${options.entry.purse}/${card.scoring.condition.limit}</span>` : ""}
        <span class="cc-scoring">⭐${card.scoring.score} × <span class="cc-formula">${escape(conditionFormula(card.scoring.condition))}</span></span>
      </${tag}>`;
    }

    function clearSelection() {
      selectedCard = null;
      selectedSlot = null;
      selectedPurses = [];
      faceDown = false;
      pendingConfirm = null;
    }

    function send(action) {
      if (!can(action.type) || (typeof roomSessionReady !== "undefined" && !roomSessionReady)) return;
      busy = true;
      hideTip();
      socket.emit("game:action", { action: { ...action, step: view.step } });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { busy = false; render(); }, 8000);
    }

    function confirmHTML(label, enabled = true) {
      return `<div class="cc-confirm" data-cc-confirm><button type="button" class="cc-primary" data-cc-commit data-cc-explain="confirm" ${enabled && !busy ? "" : "disabled"}>${busy ? "Sending…" : escape(label)}</button><button type="button" data-cc-cancel>Cancel</button></div>`;
    }

    function renderResources() {
      const player = me() || member(boardPlayer) || view.players[0];
      const values = [
        [`<span class="cc-resource-name">${escape(player.name)}</span>`, "Public resources and provisional score for " + player.name],
        [`💰 <strong>${player.gold}</strong>`, "Gold(💰): buy at the discounted price. Unstored gold only breaks ties."],
        [`🔑 <strong>${player.keys}</strong>`, "Keys(🔑): spend at most one before recruiting. Each remaining key scores one point."],
        [`⭐ <strong>${player.score.total}</strong>`, "Provisional score(⭐): current card points and keys, before future characters and final purse allocation."],
        [`🏷️ 🏰−${player.discounts.castle} 🏘️−${player.discounts.village}`, "Discounts(🏷️) stack for future face-up purchases, never below zero."]
      ];
      byId("Resources").innerHTML = values.map(([content, text]) => `<span class="cc-resource" ${tipAttrs(text)}>${content}</span>`).join("");
    }

    function renderMarkets() {
      byId("Messenger").innerHTML = `<span ${tipAttrs("Messenger(📯): only recruit from " + placeName(view.messenger) + ". Viewing another tab never moves it.")}>📯 ${escape(placeName(view.messenger))}</span>`;
      byId("MarketTabs").innerHTML = ["castle", "village"].map((place) => `<button type="button" role="tab" data-cc-market="${place}" aria-selected="${marketTab === place}" data-cc-explain="messenger">${placeName(place)} ${view.messenger === place ? "📯" : ""} ${view.closed.includes(place) ? "· closed" : ""}</button>`).join("");
      byId("Markets").innerHTML = ["castle", "village"].map((place) => `<div class="cc-market-row ${marketTab === place ? "cc-market-visible" : ""}" data-cc-location="${place}">
        <div class="cc-market-label"><span>${placeName(place)}${view.messenger === place ? " · 📯 recruit here" : " · view only"}</span><span ${tipAttrs("Undrawn cards in this deck. Discards reshuffle when needed.")}>${view.deck_counts[place]} in deck</span></div>
        <div class="cc-market-cards">${view.markets[place].map((card) => cardHTML(card, { market: true })).join("") || '<span class="cc-muted">This location has closed.</span>'}</div>
      </div>`).join("");
      const card = [...view.markets.castle, ...view.markets.village].find((entry) => entry.id === selectedCard);
      let content = "";
      if (view.stage === "discard") {
        content = `<strong>🗑️ Choose a highlighted ${placeName(view.pending.effect.river)} card</strong><div class="cc-selection-info">${escape(view.pending.text)}</div>`;
        if (selectedCard && can("discard") && view.pending.cards.includes(selectedCard)) content += confirmHTML("Discard " + card.name_zh);
      } else if (card) {
        const activeLocation = card.place === view.messenger;
        content = `<div class="cc-selection-line"><strong>${escape(card.name_zh)} · ${card.price}💰</strong>${can("recruit") && activeLocation ? `<div class="cc-toggle"><button type="button" data-cc-face="up" aria-pressed="${!faceDown}" data-cc-explain="recruit">Face up</button><button type="button" data-cc-face="down" aria-pressed="${faceDown}" data-cc-explain="face_down">🂠 Free</button></div>` : ""}</div>`;
        content += `<div class="cc-selection-info">${activeLocation ? faceDown ? "+6💰 +2🔑 · choose a neighboring space" : can("recruit") ? card.price > me().gold ? "Not enough gold. Take face down or choose another card." : "Choose a neighboring space, then Recruit there." : "Viewing character details." : "Move the Messenger here before recruiting."}</div>`;
        content += `<div class="cc-selection-info">${escape(card.ability_zh)} · ${escape(card.scoring_zh)}</div>`;
      } else {
        content = `<span class="cc-muted">${can("recruit") ? "Select a character, then a neighboring space." : view.stage === "recruit" ? "Watching " + escape(playerName(view.active_player)) + " recruit." : "Your tableau and both markets remain available to inspect."}</span>`;
      }
      content += `<div class="cc-market-tools"><span class="cc-muted">${view.key_used ? "Key used this turn" : "Before recruiting · at most 1🔑"}</span><span><button type="button" class="cc-key-control" data-cc-key="move_messenger" data-cc-explain="move_messenger" ${can("move_messenger") ? "" : "disabled"}>1🔑 Move 📯</button> <button type="button" class="cc-key-control" data-cc-key="refresh" data-cc-explain="refresh" ${can("refresh") ? "" : "disabled"}>1🔑 Refresh</button></span></div>`;
      if (pendingConfirm) content += `<span class="cc-selection-info">${pendingConfirm === "refresh" ? "Replace every card at " + placeName(view.messenger) + "?" : "Move to " + placeName(view.messenger === "castle" ? "village" : "castle") + "?"}</span>${confirmHTML("Spend 1🔑")}`;
      byId("Selection").innerHTML = content;
      if (view.stage === "discard") panel.querySelectorAll("[data-cc-card]").forEach((node) => node.classList.toggle("cc-eligible", view.pending.cards.includes(Number(node.dataset.ccCard))));
    }

    function bounds(board) {
      if (!board.length) return { minX: 0, maxX: 0, minY: 0, maxY: 0 };
      return { minX: Math.min(...board.map((entry) => entry.x)), maxX: Math.max(...board.map((entry) => entry.x)),
        minY: Math.min(...board.map((entry) => entry.y)), maxY: Math.max(...board.map((entry) => entry.y)) };
    }

    function ensureFrame(board) {
      const limits = bounds(board);
      if (!frame) frame = { x: limits.minX - 1, y: limits.minY - 1 };
      frame.x = Math.max(limits.maxX - 2, Math.min(limits.minX, frame.x));
      frame.y = Math.max(limits.maxY - 2, Math.min(limits.minY, frame.y));
      return limits;
    }

    function renderBoard() {
      const player = member(boardPlayer) || me() || view.players[0];
      boardPlayer = player.player_id;
      const own = player.player_id === view.you;
      const limits = ensureFrame(player.board);
      byId("Progress").textContent = `${player.board.length}/9 characters`;
      byId("BoardName").textContent = `${own ? "Your tableau" : player.name} · ${player.score.total}⭐ provisional`;
      byId("Players").innerHTML = view.players.map((entry, index) => `<button type="button" class="cc-player" data-cc-player="${escape(entry.player_id)}" aria-pressed="${entry.player_id === boardPlayer}" title="${escape(entry.name)}" aria-label="View ${escape(entry.name)}'s tableau" data-cc-explain="player"><span class="cc-player-name"><span class="cc-seat" style="--cc-seat:${seatColors[index]}">${seatShapes[index]}</span><span>${escape(entry.name)}</span></span><span class="cc-player-meta">${entry.score.total}⭐ · ${entry.gold}💰 · ${entry.keys}🔑${entry.player_id === view.active_player ? " · turn" : entry.ready ? " · ✓" : ""}</span></button>`).join("");
      const arrows = [{ label: "←", delta: [-1, 0], enabled: frame.x > limits.maxX - 2, title: "View further left" },
        { label: "→", delta: [1, 0], enabled: frame.x < limits.minX, title: "View further right" },
        { label: "↑", delta: [0, -1], enabled: frame.y > limits.maxY - 2, title: "View further up" },
        { label: "↓", delta: [0, 1], enabled: frame.y < limits.minY, title: "View further down" }];
      byId("Frame").innerHTML = `<span>Frame</span>${arrows.map((arrow) => `<button type="button" data-cc-frame="${arrow.delta.join(",")}" aria-label="${arrow.title}" title="${arrow.title}" data-cc-explain="frame" ${arrow.enabled ? "" : "disabled"}>${arrow.label}</button>`).join("")}`;
      let content = "";
      const card = [...view.markets.castle, ...view.markets.village].find((entry) => entry.id === selectedCard);
      for (let row = frame.y; row < frame.y + 3; row += 1) {
        for (let column = frame.x; column < frame.x + 3; column += 1) {
          const entry = player.board.find((item) => item.x === column && item.y === row);
          if (entry) {
            if (entry.face_down) content += `<div class="cc-card cc-back" data-cc-explain="face_down" ${tipAttrs("Face-down card(🂠): no shields, banner, cost, ability or points. Received six gold and two keys when placed.")}><span class="cc-back-mark">▣</span><strong>FACE DOWN</strong><small>0⭐ · no shields</small></div>`;
            else content += cardHTML(entry.card, { entry: entry, purse: own && can("fill_purses") && view.pending.cards.includes(entry.id) });
            continue;
          }
          const legal = own && can("recruit") && view.placements.some((position) => position.x === column && position.y === row);
          const preview = legal && selectedSlot?.x === column && selectedSlot?.y === row && card?.place === view.messenger;
          if (preview) {
            content += `<div class="cc-slot-preview" data-cc-preview><strong>${escape(card.name_zh)}</strong><span>${faceDown ? "🂠 +6💰 +2🔑" : `${card.price}💰`}</span>${confirmHTML(faceDown ? "Place down" : "Recruit", faceDown || card.price <= me().gold)}</div>`;
          } else {
            content += `<button type="button" class="cc-slot" data-cc-slot="${column},${row}" aria-disabled="${!legal}" aria-label="${legal ? "Place" : "Empty"} at column ${column}, row ${row}" data-cc-explain="recruit"><span class="cc-plus">${legal ? "＋" : "·"}</span>${legal && card?.place === view.messenger ? "<small>Place here</small>" : ""}</button>`;
          }
        }
      }
      byId("Board").innerHTML = content;
      let decision = "";
      if (can("choose_effect")) {
        view.pending.choices.forEach((choice, index) => { explanations[`choice_${index}`] = { zh: choice.text_zh, en: choice.text }; });
        decision = `<p><strong>Choose one ability</strong></p><div class="cc-choices">${view.pending.choices.map((choice, index) => `<button type="button" data-cc-choice="${index}" data-cc-explain="choice_${index}">${escape(choice.text_zh)}</button>`).join("")}</div>`;
      } else if (can("fill_purses")) {
        decision = `<p>👛 Choose ${view.pending.count} purses · ${selectedPurses.length} selected</p>${confirmHTML("Fill purses", selectedPurses.length === view.pending.count)}`;
      } else if (["choose_effect", "fill_purses"].includes(view.stage)) {
        decision = `<span class="cc-muted">${escape(playerName(view.active_player))} is resolving a character ability.</span>`;
      }
      byId("Decision").innerHTML = decision;
    }

    function scoreHTML(player) {
      const score = view.summary?.[player.player_id] || player.score;
      const rows = score.cards.map((entry) => {
        const card = player.board.find((item) => item.x === entry.x && item.y === entry.y)?.card;
        return `<div class="cc-score-row"><span>${entry.face_down ? "🂠 Face down" : escape(card.name_zh + " · " + card.name)}${card ? `<small>${escape(card.scoring_zh)}${entry.purse ? ` · 👛${entry.purse}` : ""}</small>` : ""}</span><strong>${entry.count} × ${entry.per} = ${entry.points}⭐</strong></div>`;
      }).join("");
      return `<section class="cc-review-player ${player.player_id === view.you ? "cc-you" : ""}"><h4><span>${escape(player.name)}${player.player_id === view.you ? " · you" : ""}</span><strong>${score.total}⭐</strong></h4><div class="cc-score-rows">${rows}<div class="cc-score-row"><span>🔑 Remaining keys</span><strong>${score.keys}⭐</strong></div><div class="cc-score-row"><span>👛 Stored gold · already included</span><strong>${score.purse_gold}💰</strong></div><div class="cc-score-row"><span>💰 Outside purses · tiebreak only</span><strong>${score.gold}💰</strong></div></div></section>`;
    }

    function dockReview() {
      byId("Review").close();
      panel.querySelector("[data-cc-review-open]")?.focus({ preventScroll: true });
    }

    function openReview() {
      if (!byId("Review").open) {
        closeHint();
        hideTip();
        const scroll = window.scrollY;
        byId("Review").showModal();
        window.scrollTo(0, scroll);
      }
    }

    function renderReview() {
      const review = byId("Review");
      if (!["round_over", "final_review", "game_over"].includes(view.stage)) {
        review.close();
        reviewKey = null;
        byId("ReviewDock").innerHTML = "";
        return;
      }
      const final = view.stage !== "round_over";
      const title = final ? `${view.winners.map(playerName).join(" & ")} wins` : `Round ${view.round} complete`;
      byId("ReviewTitle").textContent = title;
      const body = byId("ReviewBody");
      const scroll = body.scrollTop;
      const waiting = `<p class="cc-waiting">${view.players.map((player) => `${escape(player.name)}: ${player.ready ? "✓ confirmed" : "reviewing"}`).join(" · ")}</p>`;
      const moves = view.round_moves.map((move) => {
        const player = member(move.player_id);
        const card = player.board.find((entry) => entry.x === move.x && entry.y === move.y)?.card;
        return `<section class="cc-review-player ${move.player_id === view.you ? "cc-you" : ""}"><h4>${escape(player.name)}${move.player_id === view.you ? " · you" : ""}</h4><p>${move.face_down ? "🂠 Face down · +6💰 +2🔑" : escape(card.name_zh + " · " + card.name)}</p><span>${move.gold}💰 · ${move.keys}🔑 · ${player.score.total}⭐ provisional</span></section>`;
      }).join("");
      body.innerHTML = waiting + (final ? `<p>Cards + remaining keys = total. Purse gold is included in card points. Outside gold breaks ties.</p>${view.players.map(scoreHTML).join("")}` : moves);
      body.scrollTop = scroll;
      const kind = final ? "confirm_end" : "next_round";
      byId("ReviewActions").innerHTML = `<span>${view.ready.length}/${view.players.length} confirmed</span>${view.stage === "game_over" ? "All confirmed · use Play Again in Room Control." : me() ? `<button type="button" data-cc-review-confirm="${kind}" data-cc-explain="review" ${can(kind) ? "" : "disabled"}>${me().ready ? "Waiting for table…" : busy ? "Sending…" : final ? "Confirm final scores" : "Next Round"}</button>` : "Spectating · waiting for the players"}`;
      byId("ReviewDock").innerHTML = `<span>${escape(title)} · ${view.ready.length}/${view.players.length} confirmed</span><button type="button" data-cc-review-open data-cc-explain="review">Review results</button>`;
      const key = `${activeRoom}:${view.round}:${view.stage}`;
      if (reviewKey !== key) { reviewKey = key; openReview(); }
    }

    function renderExtras() {
      byId("History").innerHTML = view.history.slice(-9).map((round) => `<p><strong>Round ${round.round}</strong> · ${round.moves.map((move) => `${escape(playerName(move.player_id))}: ${move.face_down ? "🂠" : escape(member(move.player_id).board.find((entry) => entry.x === move.x && entry.y === move.y)?.card?.name_zh || "character")}`).join(" / ")}</p>`).join("") || "No completed rounds yet.";
      byId("Discards").innerHTML = ["castle", "village"].map((place) => `<strong>${placeName(place)} · ${view.discards[place].length}</strong><div class="cc-discard-list">${view.discards[place].map((card) => `<span ${tipAttrs(cardDetail(card).en)} data-cc-explain="card_${card.id}">${escape(card.name_zh)} ${card.cost}💰</span>`).join("") || "None"}</div>`).join("");
      for (const cards of Object.values(view.discards)) for (const card of cards) explanations[`card_${card.id}`] = cardDetail(card);
      byId("Scores").innerHTML = view.players.map(scoreHTML).join("");
    }

    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      byId("Round").textContent = `ROUND ${view.round} / 9`;
      byId("Status").textContent = busy ? "Sending…" : view.active_player ? `${view.active_player === view.you ? "Your turn" : playerName(view.active_player) + "'s turn"}${view.stage !== "recruit" ? " · resolve ability" : ""}` : view.stage === "game_over" ? "All scores confirmed" : "Review the results";
      renderResources();
      renderMarkets();
      renderBoard();
      renderExtras();
      renderReview();
      explain.refresh();
    }

    function showTip(node) {
      const tooltip = byId("Tooltip");
      clearTimeout(tooltipTimer);
      tooltip.textContent = node.dataset.ccTip;
      tooltip.classList.remove("hidden");
      const anchor = node.getBoundingClientRect();
      const box = tooltip.getBoundingClientRect();
      tooltip.style.left = `${Math.max(10, Math.min(window.innerWidth - box.width - 10, anchor.left))}px`;
      tooltip.style.top = `${Math.max(10, Math.min(window.innerHeight - box.height - 10, anchor.bottom + 7))}px`;
      tooltipTimer = setTimeout(hideTip, 3000);
    }

    function hideTip() {
      clearTimeout(tooltipTimer);
      byId("Tooltip").classList.add("hidden");
    }

    function renderState(data) {
      if (data?.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState?.room_id && currentRoomState.room_id !== data.room_id) return;
      const different = !view || activeRoom !== data.room_id || view.you !== data.view.you;
      const next = data.view;
      const hintChanged = different || view.step !== next.step || JSON.stringify(view.ready) !== JSON.stringify(next.ready);
      if (different || view.step !== next.step) clearSelection();
      if (different) { frame = null; boardPlayer = next.you; reviewKey = null; }
      if (different || view.messenger !== next.messenger || next.stage === "discard") marketTab = next.pending?.effect?.river || next.messenger;
      activeRoom = data.room_id;
      view = next;
      busy = false;
      clearTimeout(requestTimer);
      hideTip();
      render();
      if (byId("Hint").open && hintChanged) requestHint();
    }

    function resetState() {
      view = null;
      activeRoom = null;
      frame = null;
      boardPlayer = null;
      busy = false;
      reviewKey = null;
      closeHint();
      hintData = null;
      clearSelection();
      clearTimeout(requestTimer);
      hideTip();
      byId("Review").close();
      help.close();
      explain.exit();
      byId("Lobby").classList.remove("hidden");
      byId("Table").classList.add("hidden");
    }

    function syncRoom(room) {
      if (room?.game_type !== GAME_ID || room.status === "lobby" || activeRoom !== room.room_id) resetState();
      activeRoom = room?.game_type === GAME_ID ? room.room_id : null;
    }

    function commit() {
      if (pendingConfirm) { send({ type: pendingConfirm }); return; }
      if (can("discard") && selectedCard && view.pending.cards.includes(selectedCard)) { send({ type: "discard", card: selectedCard }); return; }
      if (can("fill_purses") && selectedPurses.length === view.pending.count) { send({ type: "fill_purses", cards: selectedPurses }); return; }
      if (can("recruit") && selectedCard && selectedSlot) send({ type: "recruit", card: selectedCard, ...selectedSlot, face_down: faceDown });
    }

    panel.addEventListener("pointerdown", (event) => { press = { id: event.pointerId, x: event.clientX, y: event.clientY }; moved = false; });
    document.addEventListener("pointermove", (event) => { if (press?.id === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) moved = true; }, true);
    document.addEventListener("pointerup", (event) => { if (press?.id === event.pointerId) { moved = moved || Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10; press = null; } }, true);
    document.addEventListener("pointercancel", () => { if (press) moved = true; press = null; }, true);
    panel.addEventListener("click", (event) => {
      if (moved) { moved = false; return; }
      if (event.target.closest("[data-cc-review-open]")) { openReview(); return; }
      const reviewConfirm = event.target.closest("[data-cc-review-confirm]");
      if (reviewConfirm && !reviewConfirm.disabled) { send({ type: reviewConfirm.dataset.ccReviewConfirm }); return; }
      if (event.target.closest("[data-cc-cancel]")) { clearSelection(); render(); return; }
      if (event.target.closest("[data-cc-commit]")) { commit(); return; }
      const tab = event.target.closest("[data-cc-market]");
      if (tab) { marketTab = tab.dataset.ccMarket; clearSelection(); render(); return; }
      const player = event.target.closest("[data-cc-player]");
      if (player) { boardPlayer = player.dataset.ccPlayer; frame = null; selectedSlot = null; render(); return; }
      const arrow = event.target.closest("[data-cc-frame]");
      if (arrow && !arrow.disabled) { const [deltaX, deltaY] = arrow.dataset.ccFrame.split(",").map(Number); frame.x += deltaX; frame.y += deltaY; selectedSlot = null; render(); return; }
      const card = event.target.closest("[data-cc-card]");
      if (card) {
        const cardId = Number(card.dataset.ccCard);
        selectedCard = selectedCard === cardId ? null : cardId;
        selectedSlot = null;
        pendingConfirm = null;
        if (can("recruit") && boardPlayer !== view.you) { boardPlayer = view.you; frame = null; }
        hideTip(); render(); return;
      }
      const face = event.target.closest("[data-cc-face]");
      if (face) { faceDown = face.dataset.ccFace === "down"; render(); return; }
      const slot = event.target.closest("[data-cc-slot]");
      if (slot && slot.getAttribute("aria-disabled") === "false" && selectedCard) {
        const [column, row] = slot.dataset.ccSlot.split(",").map(Number);
        selectedSlot = { x: column, y: row }; render(); return;
      }
      const key = event.target.closest("[data-cc-key]");
      if (key && !key.disabled) { clearSelection(); pendingConfirm = key.dataset.ccKey; render(); return; }
      const choice = event.target.closest("[data-cc-choice]");
      if (choice && can("choose_effect")) { send({ type: "choose_effect", choice: Number(choice.dataset.ccChoice) }); return; }
      const purse = event.target.closest("[data-cc-purse]");
      if (purse && can("fill_purses")) {
        const cardId = Number(purse.dataset.ccPurse);
        if (selectedPurses.includes(cardId)) selectedPurses = selectedPurses.filter((value) => value !== cardId);
        else if (selectedPurses.length < view.pending.count) selectedPurses.push(cardId);
        render(); return;
      }
      const tip = event.target.closest("[data-cc-tip]");
      if (tip && !tip.closest("button")) { showTip(tip); return; }
      if (!event.target.closest("button,summary,details,dialog,[data-cc-confirm]")) { clearSelection(); render(); }
    });
    panel.addEventListener("pointerover", (event) => { const node = event.target.closest("[data-cc-tip]"); if (event.pointerType === "mouse" && node && !node.closest("button")) showTip(node); });
    panel.addEventListener("pointerout", (event) => { if (event.target.closest("[data-cc-tip]")) hideTip(); });
    panel.addEventListener("focusin", (event) => { if (event.target.matches("[data-cc-tip]")) showTip(event.target); });
    document.addEventListener("keydown", (event) => { if (event.key === "Escape") { hideTip(); if (byId("Hint").open) return; if (view) { clearSelection(); render(); } } });
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", hideTip);
    byId("Review").addEventListener("cancel", (event) => { event.preventDefault(); dockReview(); });
    byId("ReviewClose").addEventListener("click", dockReview);
    byId("HintBtn").addEventListener("click", openHint);
    byId("HintClose").addEventListener("click", closeHint);
    byId("Hint").addEventListener("cancel", (event) => { event.preventDefault(); closeHint(); });
    byId("Hint").addEventListener("click", (event) => {
      if (event.target === byId("Hint")) { closeHint(); return; }
      const language = event.target.closest("[data-cc-hint-lang]");
      if (language) {
        hintLanguage = language.dataset.ccHintLang;
        if (typeof window.obgHelpSetLang === "function") window.obgHelpSetLang(hintLanguage);
        renderHint(); return;
      }
      if (event.target.closest("[data-cc-hint-retry]")) requestHint();
    });
    byId("HelpBtn").addEventListener("click", () => { closeHint(); help.open(); });
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    window.showCastleComboHeaderActions = (visible) => {
      byId("HeaderActions").style.display = visible ? "flex" : "none";
      if (!visible) { closeHint(); help.close(); explain.exit(); hideTip(); byId("Review").close(); }
    };
    window.clearCastleComboState = resetState;
    window.renderCastleComboGameState = renderState;
    socket.on("room:state", syncRoom);
    document.addEventListener("obg:help-lang", () => {
      hintLanguage = window.obgHelpLang();
      if (byId("Hint").open) renderHint();
    });
    socket.on("game:preview", (data) => {
      if (!byId("Hint").open || !hintRequest || data.room_id !== activeRoom || data.request_id !== hintRequest.id) return;
      if (hintRequest.room !== activeRoom || hintRequest.step !== view?.step) return;
      clearTimeout(hintTimer);
      hintRequest = null;
      if (data.preview?.kind !== "hint" || data.preview.stale || data.preview.step !== view.step || data.preview.stage !== view.stage) {
        hintError = true;
      } else {
        hintError = false;
        hintData = data.preview;
      }
      renderHint();
    });
    socket.on("system:error", () => { if (busy) { busy = false; clearTimeout(requestTimer); render(); } });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined" && currentRoomState?.status !== "lobby" && lastGameStatePayload?.room_id === currentRoomState?.room_id) renderState(lastGameStatePayload);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
