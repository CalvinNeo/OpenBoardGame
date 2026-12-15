(function () {
  "use strict";

  const GAME_ID = "castle_combo";
  const PREFIX = "castleCombo";
  const byId = (suffix) => document.getElementById(PREFIX + suffix);
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
  const placeName = (place) => place === "castle" ? "🏰 Castle" : "🏘️ Village";
  const seatColors = ["#c38c34", "#649aab", "#b2799e", "#8b9a50", "#c97951"];
  const seatShapes = ["◆", "●", "▲", "■", "⬟"];
  const helpMarket = (caption) => `<figure class="cc-help-example">
    <div aria-hidden="true"><div class="cc-help-markets"><span>🏰 Castle</span><span class="cc-help-active">🏘️ Village</span></div><div class="cc-help-market-line">🏘️ Village · 📯 recruit here</div></div>
    <figcaption>${escape(caption)}</figcaption>
  </figure>`;
  const helpPlacement = (caption) => `<figure class="cc-help-example">
    <div aria-hidden="true"><div class="cc-help-frame">Your tableau <span>Frame　← → ↑ ↓</span></div>
      <div class="cc-help-grid"><span>·</span><span>＋</span><span>·</span><span class="cc-help-spot">＋</span><span class="cc-help-active">Vicar</span><span>＋</span><span>·</span><span>＋</span><span>·</span></div>
    </div>
    <figcaption>${escape(caption)}</figcaption>
  </figure>`;
  const HELP = {
    gameId: GAME_ID, compact: true,
    title: { zh: "城堡嘉年华", en: "Castle Combo" },
    basic: {
      win: { zh: "九轮后，把角色得分(⭐)和剩余钥匙(🔑)的分数相加，总分最高的人赢。", en: "After nine rounds, whoever scores the most points (⭐) from characters and leftover keys (🔑) wins." },
      turn: { zh: "每回合从信使(📯)所在的市场拿一张角色放进自己的阵列，你可以花金币(💰)正面招募，也可以免费背面放牌(🂠)。", en: "Each turn, take one card from the messenger's (📯) market and add it to your tableau, either face up for gold (💰) or face down (🂠) for free." },
      key: { zh: "选牌时，既要看它现在能给你什么，也要看放在哪一格能让你的角色多得分(⭐)。", en: "Look for a card that helps you now and a spot where it can earn points (⭐) alongside the characters you already have." }
    },
    sections: [
      { id: "turn", label: { zh: "回合", en: "Turns" }, html: {
        zh: `<p>每人带着 15 枚金币(💰)和 2 把钥匙(🔑)开局，从随机选出的首位玩家开始轮流行动。</p>
          <ol>
            <li><strong>先看信使。</strong>村庄(🏘️)和城堡(🏰)通常各有三张牌。信使(📯)开局在村庄，只有它所在的市场能招募。切换页签只是看牌。招募前可花 1 把钥匙，用 <b>Move</b> 换市场或用 <b>Refresh</b> 换掉当前市场的牌，两者只能选其一。
              ${helpMarket("看到市场行写着「📯 recruit here」，就从那一行选牌。图中可以在村庄招募。")}</li>
            <li><strong>选正面或背面。</strong>正面招募支付牌上显示的金币(💰)并使用牌的能力。免费背面放牌(🂠)会给你 6 枚金币和 2 把钥匙，但这张牌没有能力、盾徽、旗帜、印刷费用或角色分。</li>
            <li><strong>放牌并交给下一位。</strong>先结算正面牌的能力。如果牌上有信使图标(📯)，再把信使移去另一处仍开放的市场，随后补牌。大家各放一张后查看本轮结果，全员按 <b>Next Round</b> 才继续。第九轮改为确认最终分数。</li>
          </ol>
          <p><strong>如果市场补不满：</strong>先把同一市场的公开弃牌洗回牌堆。若仍凑不齐三张，这个市场关闭，剩余牌移出游戏。信使留在另一边，你仍可刷新，但不能换市场。</p>`,
        en: `<p>Everyone starts with 15 gold (💰) and 2 keys (🔑). A random first player starts, and players take turns in order.</p>
          <ol>
            <li><strong>Find the messenger.</strong> The Village (🏘️) and Castle (🏰) usually show three cards each. The messenger (📯) starts in the Village, and you can only recruit where it is. Opening another tab only lets you look. Before recruiting, you can spend one key on <b>Move</b> to switch markets or <b>Refresh</b> to replace the current market's cards, but not both.
              ${helpMarket("Pick a card from the market labeled “📯 recruit here.” In this example, that's the Village.")}</li>
            <li><strong>Pick a side.</strong> Pay the displayed gold (💰) to recruit face up and use the card's ability. Placing a card face down (🂠) for free gives you 6 gold and 2 keys, but that card has no ability, shields, banner, printed cost or character points.</li>
            <li><strong>Place the card and pass the turn.</strong> Resolve its ability first. If the face-up card shows the messenger (📯), move it to the other market if it is still open. Then refill the markets. Once everyone has placed a card, review the round and wait for everyone to press <b>Next Round</b>. In round nine, confirm the final scores instead.</li>
          </ol>
          <p><strong>If a market can't refill:</strong> Shuffle its own public discards back into its deck. If there still aren't three cards, close that market and remove its leftovers. The messenger stays at the other market, which you can still refresh.</p>`
      } },
      { id: "grid", label: { zh: "摆放", en: "Tableau" }, html: {
        zh: `<p>首张牌放进起始格，但它不一定是最终阵列的中心。之后每张新牌都要和至少一张旧牌共用一条边，只碰到角不算。整组牌最多三格宽、三格高，已经放下的牌不能移动。</p>
          <p>选完市场牌和正背面，到自己的阵列点空位(＋)。在同一格用 <b>Recruit</b> 正面招募，或用 <b>Place down</b> 背面放牌。没确认前可按 <b>Cancel</b> 反悔。</p>
          ${helpPlacement("例如，要把新牌接在乡村牧师左边，就点它左侧的空位(＋)。只有斜角相接的格子没有加号。")}
          <p>想往当前窗口外扩展，就用阵列上方的 <b>Frame</b> 箭头(← → ↑ ↓)找空位。箭头只改变你看到的边界，不会挪动已有的牌。比如不断向左接牌，首张牌最后就会在最右列。</p>`,
        en: `<p>The first card goes in the starting space, but it need not end up in the center. Each later card must share an edge with an existing card, not just a corner. The group can be at most three spaces wide and three spaces tall. Cards already placed stay where they are.</p>
          <p>After selecting a market card and choosing its side, tap an open space (＋) in your tableau. Use <b>Recruit</b> or <b>Place down</b> in that same space to confirm, or <b>Cancel</b> to change your mind.</p>
          ${helpPlacement("To place a new card next to the Vicar on the left, tap the plus (＋) immediately to its left. The diagonal spaces have no plus.")}
          <p>Use the <b>Frame</b> arrows (← → ↑ ↓) above the tableau to see spaces beyond the current view. They reveal empty space without moving cards. For example, building to the left can leave your first card in the rightmost column.</p>`
      } },
      { id: "abilities", label: { zh: "能力", en: "Abilities" }, html: {
        zh: `<p>能力在正面牌放好后才生效，所以它可以数到自己。遇到二选一，只选一项结算。</p>
          <ul>
            <li><strong>拿资源。</strong>有些牌按盾徽或旗帜数量给金币(💰)或钥匙(🔑)。一张牌上有两个盾徽，就数两个。写「邻座」时只比较左右邻座，取较高的收益给自己。写「对手」时指其他所有玩家。</li>
            <li><strong>打折(🏷️)。</strong>折扣可叠加，但只用于之后在对应市场买牌，最低买到零元，不给这张牌本身打折。</li>
            <li><strong>弃牌(🗑️)。</strong>从能力指定的市场弃一张，即使信使不在那里也能弃。原价是几，就拿几枚金币(💰)或几把钥匙(🔑)，不看折后价。</li>
            <li><strong>存钱袋(👛)。</strong>能力从供应拿金币放进钱袋，不扣你手头的钱，放满即止，存入后不能取出。管家填满至多两个钱袋，有三个以上没满时由你选择。银行家可选给每个钱袋各加最多 2 枚金币，或直接拿 3 把钥匙。</li>
          </ul>`,
        en: `<p>A face-up card uses its ability after you place it, so it can count itself. If it offers two effects, resolve only the one you choose.</p>
          <ul>
            <li><strong>Gain resources.</strong> Some cards grant gold (💰) or keys (🔑) for shields or banners. A card with two shields supplies both. A neighbor effect compares only the players to your left and right and gives you the bigger reward. “Opponents” means everyone else.</li>
            <li><strong>Discounts (🏷️).</strong> Discounts add together and reduce later purchases at their market, down to zero. A card doesn't discount its own purchase.</li>
            <li><strong>Discard (🗑️).</strong> Discard a card from the named market, even if the messenger is elsewhere. Take its printed cost in gold (💰) or keys (🔑), not its discounted price.</li>
            <li><strong>Fill purses (👛).</strong> Abilities use gold from the supply, not your own money. A purse can only hold up to its capacity, and coins can't come back out. The Steward fills up to two purses and lets you pick if three or more have room. The Banker can add up to 2 gold to every purse or take 3 keys.</li>
          </ul>`
      } },
      { id: "score", label: { zh: "计分", en: "Scoring" }, html: {
        zh: `<p>九轮结束时，先用手里剩下的金币(💰)自动填还有空间的钱袋(👛)，再按每张牌底部的条件算分(⭐)。以下是一个部分阵列的算分例子：</p>
          <table class="cc-help-score"><thead><tr><th scope="col">得分来源</th><th scope="col">例子</th><th scope="col">分数(⭐)</th></tr></thead><tbody>
            <tr><th scope="row">公爵夫人</th><td>她在最上排，条件成立</td><td>8</td></tr>
            <tr><th scope="row">乡村牧师的钱袋(👛)</th><td>存了 3 枚，每枚 2 分</td><td>6</td></tr>
            <tr><th scope="row">剩余钥匙(🔑)</th><td>2 把，每把 1 分</td><td>2</td></tr>
          </tbody><tfoot><tr><th scope="row" colspan="2">这三项合计</th><td>16</td></tr></tfoot></table>
          <ul>
            <li><strong>看清统计范围。</strong>行(↔)或列(↕)只数这张牌所在的行或列。交叉(✚)两边都数，但交点只算一次。有位置条件的牌要看阵列的最终边界，游戏中的预估分还会变。</li>
            <li><strong>每张牌单独算。</strong>每凑一组符合条件的盾徽或旗帜都得分，但在同一张牌的计分中，同一个图标不能被两组重复使用。费用条件只看印刷费用。背面牌(🂠)本身没分，却能满足木匠的条件。</li>
            <li><strong>最后比较总分。</strong>银行家还会额外数一遍所有钱袋里的金币。加上剩余钥匙分后，最高分赢。若同分，手里还没存进钱袋的金币更多的人赢，再相同就共享胜利。看完逐张得分后，全员按 <b>Confirm final scores</b> 才可重玩。</li>
          </ul>`,
        en: `<p>After nine rounds, the game automatically fills empty purse space (👛) with your leftover gold (💰) before scoring the conditions at the bottom of each card. Here is an example using part of a tableau:</p>
          <table class="cc-help-score"><thead><tr><th scope="col">Source</th><th scope="col">Example</th><th scope="col">Points (⭐)</th></tr></thead><tbody>
            <tr><th scope="row">Duchess</th><td>She is in the top row</td><td>8</td></tr>
            <tr><th scope="row">Vicar's purse (👛)</th><td>3 stored gold at 2 each</td><td>6</td></tr>
            <tr><th scope="row">Leftover keys (🔑)</th><td>2 keys at 1 each</td><td>2</td></tr>
          </tbody><tfoot><tr><th scope="row" colspan="2">Subtotal</th><td>16</td></tr></tfoot></table>
          <ul>
            <li><strong>Check where to count.</strong> Row (↔) and column (↕) count only the card's row or column. The cross (✚) counts both lines but counts their intersection once. Position bonuses use the final boundaries, so the live estimate can change.</li>
            <li><strong>Score each card separately.</strong> Every complete shield or banner set scores, but you can't reuse an icon in two sets for the same card. Use printed cost when a card scores by cost. A face-down card (🂠) scores nothing itself but can meet the Carpenter's condition.</li>
            <li><strong>Compare totals.</strong> The Banker also scores each coin across all purses. Add leftover key points, and the highest total wins. Ties go to the player with more gold outside purses. If that is also tied, share the win. Review the card-by-card breakdown and have everyone press <b>Confirm final scores</b> before replaying.</li>
          </ul>`
      } },
      { id: "icons", label: { zh: "读牌", en: "Card symbols" }, html: {
        zh: `<ul>
          <li><strong>上方看价格和来源。</strong>左上是金币(💰)价格，划掉的数字是印刷费用。右上是城堡(🏰)、村庄(🏘️)或信使(📯)图标。即使右上画了信使，这张牌的旗帜仍按它原本的市场来算。</li>
          <li><strong>中间看盾徽和能力。</strong>六种盾徽是贵族(👑)、信仰(⛪)、学识(🎓)、军事(⚔️)、工艺(🔨)和农民(🌾)。带加号的是即时收益，例如加钥匙(🔑)。折扣(🏷️)留给之后的回合。</li>
          <li><strong>底部看计分。</strong>把分数(⭐)乘以条件的数量。「≠」数有几种不同的盾徽，「∅」数缺少的种类或检查指定的盾徽是否缺席。钱袋(👛)写着已存金币和上限。</li>
        </ul>`,
        en: `<ul>
          <li><strong>Top: cost and origin.</strong> The top-left shows the gold (💰) cost. A crossed-out number is the printed price. The top-right shows Castle (🏰), Village (🏘️) or the messenger (📯). A card with the messenger icon still has its original market's banner.</li>
          <li><strong>Middle: shields and ability.</strong> The six shields are Nobility (👑), Faith (⛪), Scholarship (🎓), Military (⚔️), Craftsmanship (🔨) and Peasantry (🌾). A plus means an immediate gain such as extra keys (🔑). Discounts (🏷️) help with later purchases.</li>
          <li><strong>Bottom: scoring.</strong> Multiply the points (⭐) by how many times the condition is met. “≠” counts different shield types. “∅” counts missing types or checks whether a specific shield is absent. A purse (👛) shows its stored gold and capacity.</li>
        </ul>`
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
      root: () => panel, button: byId("ExplainBtn"), bypass: ["#castleComboHintBtn", "#castleComboHelpBtn", "#castleComboExplainBtn", "#castleComboReviewClose", ".obg-hint-dialog"] });
    const me = () => view?.players.find((player) => player.player_id === view.you);
    const member = (playerId) => view?.players.find((player) => player.player_id === playerId);
    const playerName = (playerId) => member(playerId)?.name || "Spectator";
    const can = (kind) => !busy && Boolean(view?.legal_actions.includes(kind));
    const shieldIcon = (key) => view?.shields[key]?.icon || "";
    const tipAttrs = (text) => `data-cc-tip="${escape(text)}" tabindex="0"`;
    const placeIcon = (place) => place === "castle" ? "🏰" : "🏘️";

    function requestHint() {
      clearTimeout(hintTimer);
      hintData = null;
      hintError = false;
      hintRequest = null;
      if (!view) { hintWidget.refresh(); return; }
      if (typeof roomSessionReady !== "undefined" && !roomSessionReady) { hintError = true; hintWidget.refresh(); return; }
      const request = { id: `castle-combo-hint-${++hintSerial}`, step: view.step, room: activeRoom };
      hintRequest = request;
      hintWidget.refresh();
      socket.emit("game:preview", { request_id: request.id, action: { type: "hint", step: request.step } });
      hintTimer = setTimeout(() => {
        if (hintRequest !== request) return;
        hintRequest = null;
        hintError = true;
        hintWidget.refresh();
      }, 8000);
    }

    const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: GAME_ID,
      button: byId("HintBtn"),
      onOpen: () => { help.close(); explain.exit(); hideTip(); requestHint(); },
      render: (lang) => {
        const chinese = lang !== "en";
        const local = (text) => text?.[chinese ? "zh" : "en"] || text?.en || "";
        if (!view) return `<p>${chinese ? "先在 Room Control 准备，再按 Start。" : "Ready up in Room Control, then press Start."}</p>`;
        if (hintRequest) return `<p>${chinese ? "正在查看你现在能做什么…" : "Checking what you can do now…"}</p>`;
        if (hintError || !hintData) return `<p>${chinese ? "暂时拿不到建议，请检查连接后重试。" : "Advice is unavailable. Check your connection and try again."}</p><button type="button" data-cc-hint-retry>Retry</button>`;
        const choices = hintData.items.filter((item) => item.action && item.action.type !== "refresh");
        const other = hintData.items.filter((item) => !choices.includes(item));
        const details = (item) => `<strong>${escape(local(item.title))}</strong>${item.placement ? `<p class="cc-hint-placement">${escape(local(item.placement))}</p>` : ""}${item.reasons.length ? `<p>${item.reasons.map((reason) => escape(local(reason))).join(" ")}</p>` : ""}`;
        const list = choices.length ? `<ol class="cc-hint-list" role="list">${choices.map((item, index) => `<li class="cc-hint-item"><div>${index === 0 ? `<span class="cc-hint-first">${chinese ? "首选" : "First choice"}</span>` : ""}${details(item)}</div></li>`).join("")}</ol>` : "";
        return `<p class="cc-hint-summary">${escape(local(hintData.summary))}</p>${list}${other.map((item) => `<div class="cc-hint-item cc-hint-other">${details(item)}</div>`).join("")}${hintData.notes.map((note) => `<p class="cc-hint-note">${escape(local(note))}</p>`).join("")}`;
      },
      onClick: (event) => { if (event.target.closest("[data-cc-hint-retry]")) requestHint(); },
      onClose: () => { clearTimeout(hintTimer); hintRequest = null; },
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    function closeHint() {
      clearTimeout(hintTimer);
      hintRequest = null;
      hintWidget.close();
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
      if (hintWidget.isOpen() && hintChanged) requestHint();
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
    document.addEventListener("keydown", (event) => { if (event.key === "Escape") { hideTip(); if (hintWidget.isOpen()) return; if (view) { clearSelection(); render(); } } });
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", hideTip);
    byId("Review").addEventListener("cancel", (event) => { event.preventDefault(); dockReview(); });
    byId("ReviewClose").addEventListener("click", dockReview);
    byId("HintBtn").addEventListener("click", () => hintWidget.open());
    byId("HelpBtn").addEventListener("click", () => { closeHint(); help.open(); });
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    window.showCastleComboHeaderActions = (visible) => {
      byId("HeaderActions").style.display = visible ? "flex" : "none";
      if (!visible) { closeHint(); help.close(); explain.exit(); hideTip(); byId("Review").close(); }
    };
    window.clearCastleComboState = resetState;
    window.renderCastleComboGameState = renderState;
    socket.on("room:state", syncRoom);
    socket.on("game:preview", (data) => {
      if (!hintWidget.isOpen() || !hintRequest || data.room_id !== activeRoom || data.request_id !== hintRequest.id) return;
      if (hintRequest.room !== activeRoom || hintRequest.step !== view?.step) return;
      clearTimeout(hintTimer);
      hintRequest = null;
      if (data.preview?.kind !== "hint" || data.preview.stale || data.preview.step !== view.step || data.preview.stage !== view.stage) {
        hintError = true;
      } else {
        hintError = false;
        hintData = data.preview;
      }
      hintWidget.refresh();
    });
    socket.on("system:error", () => { if (busy) { busy = false; clearTimeout(requestTimer); render(); } });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined" && currentRoomState?.status !== "lobby" && lastGameStatePayload?.room_id === currentRoomState?.room_id) renderState(lastGameStatePayload);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
