(() => {
  const root = document.getElementById("acquirePanel");
  const byId = (suffix) => document.getElementById(`acquire${suffix}`);
  const text = (suffix, value) => { byId(suffix).textContent = value; };
  const money = (value) => `$${Number(value || 0).toLocaleString("en-US")}`;
  const theme = {
    worldwide: { bg: "#dbeafe", fg: "#1d4ed8", short: "WOR" },
    sackson: { bg: "#dcfce7", fg: "#15803d", short: "SAX" },
    festival: { bg: "#fef3c7", fg: "#92400e", short: "FES" },
    imperial: { bg: "#fee2e2", fg: "#b91c1c", short: "IMP" },
    american: { bg: "#ede9fe", fg: "#6d28d9", short: "AME" },
    continental: { bg: "#e0f2fe", fg: "#0369a1", short: "CON" },
    tower: { bg: "#fce7f3", fg: "#be185d", short: "TOW" }
  };
  let view = null;
  let roomId = null;
  let selectedRoom = false;
  let buyQueue = [];
  let selectedTile = null;
  let decisionKey = null;
  let disposal = null;
  let submitting = false;
  let submitTimer = null;
  let tipTimer = null;
  let gesture = null;
  let suppressClickUntil = 0;
  let helpWidget = null;
  let explainWidget = null;
  let ownedExplainDialog = null;
  let hintModel = null;
  let hintView = null;
  let hintRequest = null;
  let hintSequence = 0;
  let hintTimer = null;
  let hintError = null;
  let hintReturnFocus = null;

  const self = () => view?.players?.find((player) => player.player_id === view.you);
  const chain = (chainId) => view?.chains?.find((entry) => entry.chain_id === chainId);
  const chainName = (chainId) => chain(chainId)?.name || chainId || "—";
  const playerName = (playerId) => view?.players?.find((player) => player.player_id === playerId)?.name || playerId || "—";
  const active = () => typeof currentGameType !== "undefined" && currentGameType === "acquire";
  const connected = () => typeof socket === "undefined" || socket.connected;
  const canTurn = () => active() && connected() && !submitting && !!view && !view.game_over && view.you === view.current_turn;
  const canBuy = () => canTurn() && view.turn_stage === "buy" && !view.pending;
  const canPlace = () => canTurn() && view.turn_stage === "play_tile" && !view.pending;
  const queued = (chainId) => buyQueue.filter((entry) => entry === chainId).length;
  const buyCost = () => buyQueue.reduce((total, chainId) => total + (chain(chainId)?.price || 0), 0);
  const canDispose = () => active() && connected() && !submitting && !!view?.pending?.current_defunct && !view.game_over && view.pending.current_player === view.you;

  const ACQUIRE_HELP_CONFIG = {
    gameId: "acquire",
    compact: true,
    title: { zh: "并购 · Acquire", en: "Acquire" },
    basic: {
      win: {
        zh: "终局发放股东奖金并卖出活跃公司的股票后，现金(💵)最多的玩家获胜，同额共享胜利。",
        en: "Win with the most Cash (💵) after final shareholder bonuses and active-chain stock sales, with ties sharing victory."
      },
      turn: {
        zh: "每回合放一块手牌并完成创立或并购，然后购买合计零至三股，点击 End turn 后自动补牌。",
        en: "Place one tile, resolve any founding or merger, then buy zero to three shares in total and end your turn to refill your hand."
      },
      key: {
        zh: "争取公司的大股东和二股东奖金，利用并购把持股变成现金或强势公司的股份，并留足买股资金。",
        en: "Compete for majority and minority bonuses, turn mergers into cash or stronger holdings, and keep enough cash to invest."
      }
    },
    sections: [
      {
        id: "board", label: { zh: "落子", en: "Tiles" },
        html: {
          zh: "<h3>选位置，再原地确认</h3><p>棋盘为 12 列、9 行。绿色描边标出你的合法手牌位置，点击棋盘或手牌后，点击手牌区的 Place 确认。点击空白处、Cancel 或 Escape 取消，不会自动落子。</p><p>不知道下一步做什么时，点击问号左边的 Hint。它根据当前局面和你的手牌给出最多三个按优先级排列的独立方案，并解释收益、资金与风险，不会替你落子、买股或修改并购分配。并购窗口里也有 Hint。</p><ul><li>只接触空格会形成灰色的独立板块。</li><li>仅接触独立板块时，从未启用的公司中选择一家创立，银行有库存时免费得到一股。</li><li>接触一家公司会扩张它，接触多家公司会触发并购，只有上下左右相连才算接触。</li></ul><p>安全公司(🔒)的规模至少为 11，不能被并购。连接两家安全公司的板块是死牌，在所有公司已启用时会要求创立新公司的板块也不能打出。死牌会在正常回合交接补牌时自动替换。没有合法手牌时直接进入买股。</p>",
          en: "<h3>Select a position, then confirm in place</h3><p>The board has 12 columns and 9 rows. Green outlines mark your legal hand tiles. Select one on the board or rack, then use Place in the rack to confirm. Blank space, Cancel or Escape cancels without playing.</p><p>Unsure what to do next? Hint, to the left of the question mark, ranks up to three independent alternatives for the current position and your rack, explaining returns, cash and risks. It never places tiles, buys stock or changes your allocation. The merger dialog also has Hint.</p><ul><li>A tile touching nothing becomes a gray independent tile.</li><li>Touching only independent tiles founds an inactive chain of your choice and awards one free share if available.</li><li>Touching one chain expands it, while touching multiple chains triggers a merger. Only orthogonal neighbors count.</li></ul><p>A Safe chain (🔒) has at least 11 tiles and cannot be acquired. A tile connecting two safe chains is dead, as is a tile that would found a chain when all seven are active. Dead tiles are automatically replaced during normal turn handoff. With no legal tiles, go directly to buying.</p>"
        }
      },
      {
        id: "stocks", label: { zh: "买股", en: "Stocks" },
        html: {
          zh: "<p>每家公司共有 25 股。行情按公司颜色和缩写对应棋盘，规模决定股价，Bank 是银行库存，You 是你的持股，安全公司(🔒)不能被并购。悬停或轻点公司可查看全名、当前股东排名和奖金归属。</p><p>买股阶段在公司行用 + 和 − 调整数量，最多合计三股，不能超出现金(💵)或库存。底部显示总价和买后现金。Buy · End turn 才会实际购买，Skip buying · End turn 表示一股不买。</p><p>Portfolios 展示所有玩家的公开现金和股份，可以折叠。公司即使暂时未启用，之前保留的股票仍属于原持有人。</p>",
          en: "<p>Each chain has 25 shares. Company colors and abbreviations match the board. Size determines price, Bank is the remaining supply, You is your holding, and a Safe chain (🔒) cannot be acquired. Hover or tap a company for its full name, current shareholder standings and bonus ownership.</p><p>During buying, use + and − in company rows to choose up to three shares in total, within your Cash (💵) and bank supply. The footer previews total cost and remaining cash. Buy · End turn commits the purchase. Skip buying · End turn buys nothing.</p><p>Collapsible Portfolios show every player's public cash and shares. Stock retained in an inactive chain still belongs to its holder.</p>"
        }
      },
      {
        id: "mergers", label: { zh: "并购", en: "Mergers" },
        html: {
          zh: "<ol><li><strong>确定存续公司。</strong>规模最大的公司存续，最大规模并列时由触发并购的玩家选择。多家公司消失时先处理最小的，同规模的处理次序仍由触发者选择。</li><li><strong>先发奖金。</strong>被并购公司的股东奖金自动到账，再轮流处理该公司的股票，从触发者开始按座位顺序跳过无持股者，此时不一定是原回合玩家行动。</li><li><strong>分配你的股份。</strong>Exchange 的数量是送出的旧股，每按一次 + 送出两股并获得一股存续公司股票。Sell 是卖出的旧股，Keep 自动保留剩余旧股，三项加起来始终等于你的原持股。</li><li><strong>检查再确认。</strong>结果预览列出卖股现金、换入的新股以及保留的旧股。Sell all、Keep all、Max exchange 只是填入方案，Confirm allocation 才会提交。</li></ol><p>例如持有 7 股旧股，Exchange 4、Sell 2、Keep 1 会得到 2 股新股和两股的卖出现金，并保留 1 股旧股。换入数量受存续公司银行库存限制，卖价按被并购公司合并前规模锁定。保留的旧股可在公司重新创立后恢复价值。</p><p>窗口顶部标明谁正在决策以及下一位股东。View board 或 Escape 临时收起窗口，方案不会丢失，点主板的 Review 可继续。全部股票处理完毕后才更新棋盘，原玩家接着买股。</p>",
          en: "<ol><li><strong>Choose the survivor.</strong> The largest chain survives. The triggering player breaks a tie for largest. Multiple acquired chains are resolved smallest first, with the trigger choosing the order of equal sizes.</li><li><strong>Pay bonuses first.</strong> Bonuses for the acquired chain arrive automatically before its stock decisions. Shareholders act in seat order starting with the trigger, skipping non-holders, so the acting shareholder may not own the original turn.</li><li><strong>Allocate your old shares.</strong> Exchange counts old shares given up. Each + uses two old shares to receive one survivor share. Sell counts old shares sold. Keep automatically receives the remainder, so all three always sum to your holding.</li><li><strong>Review and confirm.</strong> Preview sale proceeds, new shares received and old shares retained. Sell all, Keep all and Max exchange only fill a plan. Confirm allocation submits it.</li></ol><p>With 7 old shares, Exchange 4, Sell 2 and Keep 1 gives 2 survivor shares, cash for 2 sold shares and 1 retained old share. Exchanges are limited by survivor bank supply. The sale price is locked to the acquired chain's pre-merger size. Kept shares can regain value if the chain is founded again.</p><p>The dialog names the current shareholder and who acts next. View board or Escape temporarily docks it without losing your allocation. Review resumes it. The board updates after all acquired stock is resolved, then the original player buys shares.</p>"
        }
      },
      {
        id: "bonuses", label: { zh: "奖金与股价", en: "Bonuses" },
        html: {
          zh: "<h3>大股东与二股东</h3><p>公司并购或终局时，大股东奖金为股价的 10 倍，二股东为 5 倍。只有一名股东时独享两份。多人并列第一时平分两份奖金，不另发第二名奖金。第一名唯一而第二名并列时，只有第二名奖金被平分。分配结果向下取整到百元。</p><h3>股价随规模上涨</h3><p>规模 2 时，Worldwide 和 Sackson 为 $200，Festival、Imperial 和 American 为 $300，Continental 和 Tower 为 $400。规模为 3、4、5、6–10、11–20、21–30、31–40、41+ 时，分别在起价上增加 $100、$200、$300、$400、$500、$600、$700、$800。行情区始终显示当前准确价格。</p>",
          en: "<h3>Majority and minority</h3><p>On acquisition or final scoring, the majority bonus is 10 times the share price and the minority bonus is 5 times. A sole shareholder gets both. Tied leaders split both pools with no separate minority award. With one leader and tied runners-up, only the minority pool is split. Split payments are rounded down to $100.</p><h3>Price grows with size</h3><p>At size 2, Worldwide and Sackson cost $200, Festival, Imperial and American cost $300, and Continental and Tower cost $400. Sizes 3, 4, 5, 6–10, 11–20, 21–30, 31–40 and 41+ add $100, $200, $300, $400, $500, $600, $700 and $800 respectively. The market always shows the exact current price.</p>"
        }
      },
      {
        id: "ending", label: { zh: "终局", en: "Ending" },
        html: {
          zh: "<p>任意公司规模达到 41，或者所有活跃公司都已安全时，当前玩家可在买股阶段选择 End & score，也可以继续游戏。若已选择买股，会先购买再结算。</p><p>所有活跃公司先发大股东和二股东奖金，再按当前价格卖出股票，现金(💵)最多者获胜。未启用的公司不发奖金，其保留股票没有终局价值。当牌堆耗尽且所有玩家都无合法手牌时自动执行同样的结算。</p>",
          en: "<p>When any chain reaches size 41, or every active chain is safe, the current player may choose End & score during buying or keep playing. Selected purchases are processed before scoring.</p><p>Every active chain pays majority and minority bonuses, then shares sell at current prices. Most Cash (💵) wins. Inactive chains pay no bonus and their retained stock has no final value. If the tile pool is empty and nobody has a legal tile, the same settlement happens automatically.</p>"
        }
      }
    ]
  };

  const ACQUIRE_EXPLANATIONS = {
    board: { zh: "棋盘为 12×9，绿色描边是你能打出的手牌位置，红色斜线是死牌。颜色和 WOR 等缩写表示所属公司，灰色表示独立板块。点绿色格子后在手牌区确认，只有上下左右接触会扩张或并购。", en: "The 12×9 board marks your legal hand positions in green and dead tiles with red hatching. Colors and abbreviations such as WOR identify companies, while gray tiles are independent. Select a green cell and confirm in the rack. Only orthogonal neighbors connect." },
    hand: { zh: "只有你能看到这些手牌。点合法板块后点 Place 确认，点击空白处或 Cancel 撤销。死牌不能打出，正常回合交接时会自动替换。", en: "Only you see these tiles. Select a legal tile and confirm with Place. Blank space or Cancel cancels. Dead tiles cannot be played and are replaced during normal turn handoff." },
    cash: { zh: "现金(💵)可用于买股，也是最终胜负标准。买股预览会扣除本次计划花费，但只有结束回合时才真正扣款。", en: "Cash (💵) pays for stock and determines the winner. Purchase previews show the planned cost, but money is only spent when you end the turn." },
    lastTile: { zh: "最近打出的板块在棋盘上用深色边框标出，帮助跟踪其他玩家的扩张、创立和并购。", en: "The most recently played tile has a dark inset outline on the board, helping you follow expansion, founding and mergers." },
    market: { zh: "行情列出公司规模、股价、银行库存和你的持股。颜色与缩写对应棋盘。安全公司(🔒)至少有 11 块，不能被收购。买股阶段在每行加减，最多合计 3 股。", en: "The market shows company size, share price, bank supply and your holding. Colors and abbreviations match the board. Safe chains (🔒) have at least 11 tiles and cannot be acquired. During buying, choose up to 3 shares in total using the row controls." },
    portfolios: { zh: "所有玩家的现金(💵)与持股公开，名字旁的形状和颜色用于识别玩家。高亮边框标出当前决策者，并购时可能不是原回合玩家。", en: "Every player's Cash (💵) and stock holdings are public. A colored shape identifies each player. The highlighted row marks the current decision-maker, who may differ from the original turn owner during a merger." },
    basket: { zh: "本次计划购买的总股数、总价和买后现金。公司行可逐股减去，不需要清空后重选。这里的计划还没有发送给服务器。", en: "Preview the selected share count, total cost and remaining cash. Remove individual shares in company rows without clearing your whole plan. Nothing is sent until you finish the turn." },
    finish: { zh: "以当前股价购买所选的零至三股，然后结束回合并自动补牌。零股时表示跳过买股。只有当前玩家的买股阶段可用。", en: "Buy your selected zero to three shares at current prices, then end the turn and refill your hand. An empty selection skips buying. Available only to the current player during buying." },
    endGame: { zh: "先购买本次所选股票，再结束游戏并发放所有活跃公司的股东奖金及卖股收入。仅在有公司达到 41 块或所有活跃公司都安全时可用，可以不结束而继续玩。", en: "Process selected purchases, then end the game with shareholder bonuses and stock sales for active chains. Available when a chain reaches size 41 or all active chains are safe. Ending is optional." },
    place: { zh: "确认把选中的手牌放入对应格子，可能创立公司、扩张或触发并购。确认后不能撤销，Explain 不会实际落子。", en: "Commit the selected tile at its coordinate, possibly founding, expanding or merging companies. Placement cannot be undone. Explain never places it." },
    cancel: { zh: "取消选中的板块，不打出手牌也不消耗回合。", en: "Cancel the selected tile without playing it or spending your turn." },
    decision: { zh: "重新打开当前创立或并购的处理窗口，继续查看公司、股东顺序和你的分配方案。查看主板不会跳过待处理决策。", en: "Reopen the current founding or merger to review companies, shareholder order and your allocation. Viewing the board does not skip the pending decision." },
    dock: { zh: "临时收起决策窗口以查看棋盘和行情，保留当前分配方案。点击主板提示条中的 Review 可继续，Escape 也可收起窗口。", en: "Temporarily dock this decision to inspect the board and market without losing your allocation. Review resumes it. Escape also docks the dialog." }
  };

  function element(tag, className, content) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  }

  function explain(node, key, zh, en) {
    node.dataset.acquireExplain = key;
    if (zh && en) ACQUIRE_EXPLANATIONS[key] = { zh, en };
    return node;
  }

  function tip(node, content) {
    node.dataset.acquireTip = content;
    if (!node.matches("button, input")) node.tabIndex = 0;
    return node;
  }

  function companyBadge(chainId, label) {
    const badge = element("span", "acquire-company-badge", label || chainName(chainId));
    const colors = theme[chainId];
    if (colors) {
      badge.style.setProperty("--acquire-chain-bg", colors.bg);
      badge.style.setProperty("--acquire-chain-fg", colors.fg);
    }
    return badge;
  }

  function initializeHelp() {
    if (helpWidget || typeof window.obgCreateHelp !== "function") return;
    helpWidget = window.obgCreateHelp(ACQUIRE_HELP_CONFIG);
    explainWidget = window.obgCreateExplain({
      gameId: "acquire",
      attribute: "data-acquire-explain",
      explanations: ACQUIRE_EXPLANATIONS,
      button: byId("ExplainBtn"),
      root: () => root,
      bypass: ["#acquireHelpBtn", "#acquireExplainBtn", "#acquireDecisionExplainBtn", "#acquireHintBtn", "#acquireDecisionHintBtn", "#acquireHintDialog", ".obg-help-dialog"],
      onChange: (enabled) => {
        hideTip();
        byId("ExplainBtn").classList.toggle("active", enabled);
        byId("DecisionExplainBtn").setAttribute("aria-pressed", String(enabled));
        if (!enabled) Promise.resolve().then(() => {
          if (!active()) return;
          const dialog = document.querySelector(".obg-explain-dialog[open]");
          if (!dialog) return;
          ownedExplainDialog = dialog;
          dialog.querySelector(".obg-help-title").textContent = "Explain";
          dialog.querySelector(".obg-help-close").textContent = "Close";
        });
      }
    });
    byId("HelpBtn").addEventListener("click", () => {
      closeHint();
      explainWidget.exit();
      hideTip();
      helpWidget.open();
    });
    byId("ExplainBtn").addEventListener("click", () => { closeHint(); explainWidget.toggle(); });
    byId("DecisionExplainBtn").addEventListener("click", () => { closeHint(); explainWidget.toggle(); });
  }

  function clearHintRequest() {
    clearTimeout(hintTimer);
    hintRequest = null;
  }

  function closeHint() {
    const wasOpen = byId("HintDialog").open;
    clearHintRequest();
    if (wasOpen) byId("HintDialog").close();
    ["HintBtn", "DecisionHintBtn"].forEach((suffix) => byId(suffix).setAttribute("aria-expanded", "false"));
    if (wasOpen && hintReturnFocus?.isConnected && active()) hintReturnFocus.focus({ preventScroll: true });
  }

  function renderHint() {
    const language = window.obgHelpLang?.() || "zh";
    const localized = (value) => typeof value === "string" ? value : value?.[language] || value?.en || "";
    const say = (zh, en) => language === "en" ? en : zh;
    const body = byId("HintBody");
    const scroll = body.scrollTop;
    body.replaceChildren();
    if (!view) body.appendChild(element("p", "acquire-hint-summary", say("等待开局。游戏开始后，这里会根据你的手牌、持股与当前阶段列出优先建议。", "Waiting to start. Once play begins, advice ranks options for your own tiles, stock and current phase.")));
    else if (hintError) {
      body.appendChild(element("p", "acquire-hint-summary", hintError));
      const retry = element("button", "", "Retry");
      retry.id = "acquireHintRetryBtn";
      retry.type = "button";
      retry.disabled = !connected();
      retry.addEventListener("click", () => { hintError = null; requestHint(); });
      body.appendChild(retry);
    } else if (!hintModel || hintView !== view) body.appendChild(element("p", "acquire-hint-summary", say("正在评估当前局势与合法选择…", "Evaluating the current position and legal options…")));
    else {
      body.appendChild(element("p", "acquire-hint-summary", localized(hintModel.summary)));
      const list = element("ol", "acquire-hint-list");
      (hintModel.items || []).forEach((item) => {
        const row = element("li", "acquire-hint-item");
        row.dataset.hintType = item.action?.type || "observe";
        row.appendChild(element("span", "acquire-hint-priority", String(item.priority)));
        const content = element("div", "acquire-hint-content");
        content.appendChild(element("h3", "", localized(item.title)));
        item.reasons.forEach((reason) => content.appendChild(element("p", "", localized(reason))));
        row.appendChild(content);
        list.appendChild(row);
      });
      body.appendChild(list);
      (hintModel.notes || []).forEach((note) => body.appendChild(element("p", "acquire-hint-note", localized(note))));
    }
    if (!connected() || submitting) body.prepend(element("p", "acquire-hint-notice", say(!connected() ? "连接已断开，以下内容可能已过期，请重连后再行动。" : "行动正在确认，收到新局面后建议会自动更新。", !connected() ? "Disconnected. Advice may be out of date. Reconnect before acting." : "Your action is being confirmed. Advice refreshes when the next state arrives.")));
    byId("HintDialog").querySelectorAll("[data-acquire-hint-lang]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.acquireHintLang === language)));
    body.scrollTop = scroll;
  }

  function requestHint() {
    if (!byId("HintDialog").open) return;
    if (!view || !connected()) { renderHint(); return; }
    if (hintView === view && hintModel) { renderHint(); return; }
    if (hintRequest?.view === view) return;
    clearHintRequest();
    const targetRoom = roomId || (typeof currentRoomState !== "undefined" ? currentRoomState?.room_id : null);
    if (!targetRoom) {
      hintError = "No active room. Reconnect, then retry Hint.";
      renderHint();
      return;
    }
    const requestId = `acquire-hint-${++hintSequence}`;
    hintError = null;
    hintRequest = { id: requestId, room: targetRoom, view };
    renderHint();
    hintTimer = setTimeout(() => {
      if (hintRequest?.id !== requestId) return;
      hintRequest = null;
      hintError = "Hint timed out. Retry after reconnecting. If the server was not restarted after this update, restart it to enable Acquire hints.";
      renderHint();
    }, 8000);
    socket.emit("game:preview", { room_id: targetRoom, request_id: requestId, action: { type: "hint" } });
  }

  function receiveHint(data) {
    if (!active() || !byId("HintDialog").open || !hintRequest || data?.room_id !== hintRequest.room || data.request_id !== hintRequest.id || hintRequest.view !== view) return;
    const requestedView = hintRequest.view;
    clearHintRequest();
    if (data.preview?.ok && data.preview.kind === "hint") {
      hintModel = data.preview;
      hintView = requestedView;
      hintError = null;
    } else hintError = data.preview?.error || "Hint is unavailable. Please retry.";
    renderHint();
  }

  function openHint(event) {
    hintReturnFocus = event?.currentTarget || byId("HintBtn");
    explainWidget?.exit();
    helpWidget?.close();
    ownedExplainDialog?.close();
    hideTip();
    hintError = null;
    if (!byId("HintDialog").open) byId("HintDialog").showModal();
    ["HintBtn", "DecisionHintBtn"].forEach((suffix) => byId(suffix).setAttribute("aria-expanded", "true"));
    requestHint();
    byId("HintBody").scrollTop = 0;
  }

  function send(action) {
    if (submitting || !connected() || !active() || view?.game_over) return;
    submitting = true;
    hideTip();
    updateControls();
    clearTimeout(submitTimer);
    submitTimer = setTimeout(() => {
      submitting = false;
      render();
    }, 6000);
    sendAction(action);
  }

  function selectTile(tile) {
    if (!canPlace() || !self()?.hand_status?.some((entry) => entry.tile === tile && entry.status === "legal")) return;
    selectedTile = selectedTile === tile ? null : tile;
    updateSelection();
  }

  function updateSelection() {
    root.querySelectorAll("[data-acquire-tile]").forEach((node) => {
      const selected = node.dataset.acquireTile === selectedTile;
      node.classList.toggle("is-selected", selected);
      if (node.matches("button")) node.setAttribute("aria-pressed", String(selected));
    });
    byId("TileConfirm").classList.toggle("hidden", !selectedTile);
    text("TilePreview", selectedTile ? `Place ${selectedTile}?` : "");
    byId("PlayTileBtn").disabled = !canPlace() || !selectedTile;
  }

  function renderBoard() {
    const board = byId("Board");
    board.replaceChildren();
    const statuses = new Map((self()?.hand_status || []).map((entry) => [entry.tile, entry.status]));
    (view?.board_rows || []).flat().forEach((cell) => {
      const status = statuses.get(cell.tile);
      const playable = !cell.owner && status === "legal";
      const node = element(playable ? "button" : "div", "acquire-cell");
      if (playable) {
        node.type = "button";
        node.disabled = !canPlace();
        node.addEventListener("click", () => selectTile(cell.tile));
      }
      node.dataset.acquireTile = cell.tile;
      node.dataset.owner = cell.owner || "empty";
      node.classList.toggle("acquire-hand-target-legal", playable);
      node.classList.toggle("acquire-hand-target-dead", !cell.owner && status === "dead");
      node.classList.toggle("acquire-last-tile", cell.tile === view.last_played_tile);
      node.appendChild(element("span", "acquire-cell-coord", cell.tile));
      let description = `${cell.tile} · Empty position.`;
      if (cell.owner === "orphan") description = `${cell.tile} · Independent tile, not yet part of a chain.`;
      else if (cell.owner) {
        const colors = theme[cell.owner];
        node.classList.add("acquire-chain-cell");
        if (colors) {
          node.style.background = colors.bg;
          node.style.color = colors.fg;
          node.style.borderColor = colors.fg;
        }
        node.appendChild(element("span", "acquire-cell-chain", colors?.short || cell.owner));
        description = `${cell.tile} · ${chainName(cell.owner)} (${colors?.short || cell.owner}), size ${chain(cell.owner)?.size || 0}${chain(cell.owner)?.safe ? ", Safe (🔒): cannot be acquired" : ""}.`;
      } else if (playable) description = `${cell.tile} · Your legal tile. ${canPlace() ? "Select it, then confirm with Place in your rack." : "Wait for your tile-placement step."}`;
      else if (status === "dead") description = `${cell.tile} · Dead tile: it would connect two safe chains or found a chain when none is available. It cannot be played.`;
      node.setAttribute("aria-label", description);
      explain(node, `tile_${cell.tile}`, `${cell.tile}：${cell.owner ? (cell.owner === "orphan" ? "尚未加入公司的独立板块。" : `属于 ${chainName(cell.owner)}（${theme[cell.owner]?.short || ""}），规模 ${chain(cell.owner)?.size || 0}。`) : status === "dead" ? "死牌，连接两家安全公司或没有公司可创立，不能放置。" : playable ? "你的合法手牌，选择后在手牌区确认落子。" : "空位置，需要持有同坐标手牌才能放置。"}`, description);
      if (cell.owner || status === "dead") node.dataset.acquireTip = description;
      board.appendChild(node);
    });
  }

  function renderHand() {
    const hand = byId("Hand");
    hand.replaceChildren();
    (self()?.hand_status || []).forEach((entry) => {
      const button = element("button", "acquire-hand-tile", entry.tile);
      button.type = "button";
      button.dataset.acquireTile = entry.tile;
      button.dataset.status = entry.status;
      button.disabled = !canPlace() || entry.status !== "legal";
      button.setAttribute("aria-label", `${entry.tile}${entry.status === "dead" ? ", dead tile" : ", select tile"}`);
      explain(button, `tile_${entry.tile}`);
      button.addEventListener("click", () => selectTile(entry.tile));
      hand.appendChild(button);
    });
    text("HandHint", !self() ? "Spectating" : canPlace() ? "Select a tile, then Place" : view?.game_over ? "Game over" : "Your private tiles");
    updateSelection();
  }

  function renderMarket() {
    const market = byId("Chains");
    market.replaceChildren();
    const header = element("div", "acquire-market-row acquire-market-labels");
    ["Chain / size", "Price", "Bank", "You", "Buy"].forEach((label) => header.appendChild(element("span", "", label)));
    market.appendChild(header);
    (view?.chains || []).forEach((entry) => {
      const row = element("div", "acquire-market-row");
      row.dataset.chainId = entry.chain_id;
      explain(row, `chain_${entry.chain_id}`);
      row.classList.toggle("is-inactive", !entry.active);
      const identity = element("div", "acquire-chain-identity");
      const badge = companyBadge(entry.chain_id, theme[entry.chain_id]?.short || entry.name);
      identity.append(badge, element("span", "acquire-chain-name", entry.name));
      const size = element("span", "acquire-chain-size", entry.active ? `${entry.size}${entry.safe ? " 🔒" : ""}` : "Off");
      identity.appendChild(size);
      const holdings = self()?.stocks?.[entry.chain_id] || 0;
      const leaders = shareholderStandings(entry.chain_id);
      const chainDescription = `${entry.name} (${theme[entry.chain_id]?.short}), tier ${entry.tier}. ${entry.active ? `Size ${entry.size}${entry.safe ? ", Safe (🔒): cannot be acquired" : ""}. Share price ${money(entry.price)}.` : "Inactive: cannot buy until founded."} Bank ${entry.available_shares} shares. You own ${holdings}. ${leaders.en}`;
      explain(identity, `chain_${entry.chain_id}`, `${entry.name}（${theme[entry.chain_id]?.short}），第 ${entry.tier} 价位。${entry.active ? `规模 ${entry.size}${entry.safe ? "，安全公司(🔒)，不能被收购" : ""}，每股 ${money(entry.price)}。` : "未启用，需要先创立才能购买。"}银行 ${entry.available_shares} 股，你持有 ${holdings} 股。${leaders.zh}`, chainDescription);
      tip(identity, chainDescription);
      row.append(identity, tip(element("span", "acquire-price", entry.active ? money(entry.price) : "—"), `${entry.name} share price. Price increases with chain size.`), tip(element("span", "", String(entry.available_shares)), `${entry.name} shares remaining in the bank.`), tip(element("strong", "", String(holdings)), `Your ${entry.name} shares.`));
      const controls = element("div", "acquire-stock-stepper");
      const minus = element("button", "", "−");
      minus.type = "button";
      minus.dataset.acquireBuy = "minus";
      minus.setAttribute("aria-label", `Remove one ${entry.name} share`);
      minus.disabled = !canBuy() || !queued(entry.chain_id);
      explain(minus, `remove_${entry.chain_id}`, `从本次计划中减去一股 ${entry.name}，不卖出已持有的股票。`, `Remove one ${entry.name} share from this turn's purchase plan. This does not sell a share you already own.`);
      minus.addEventListener("click", () => {
        const index = buyQueue.lastIndexOf(entry.chain_id);
        if (!canBuy() || index < 0) return;
        buyQueue.splice(index, 1);
        refreshBuying();
      });
      const count = element("span", "acquire-queued-count", String(queued(entry.chain_id)));
      const plus = element("button", "", "+");
      plus.type = "button";
      plus.dataset.acquireBuy = "plus";
      plus.setAttribute("aria-label", `Add one ${entry.name} share`);
      const reason = !entry.active ? "The chain must be founded first." : !canBuy() ? "Wait for your buy step." : buyQueue.length >= 3 ? "The three-share limit is reached." : entry.available_shares <= queued(entry.chain_id) ? "No more shares are available in the bank." : buyCost() + entry.price > (self()?.money || 0) ? "Not enough cash for this share." : "";
      plus.disabled = !!reason;
      explain(plus, `buy_${entry.chain_id}`, `计划以 ${money(entry.price)} 买入一股 ${entry.name}。总计最多 3 股，只能购买活跃公司且不能超过现金或库存。${reason ? `当前不可用：${reason}` : "结束回合时才会购买。"}`, `Plan one ${entry.name} share for ${money(entry.price)}. Buy up to 3 total, within cash and active-chain bank supply. ${reason || "The purchase is committed only when ending the turn."}`);
      plus.addEventListener("click", () => {
        if (plus.disabled || !canBuy()) return;
        buyQueue.push(entry.chain_id);
        refreshBuying();
      });
      controls.append(minus, count, plus);
      row.appendChild(controls);
      market.appendChild(row);
    });
  }

  function shareholderStandings(chainId) {
    const holders = (view?.players || []).filter((player) => player.stocks?.[chainId] > 0).sort((first, second) => second.stocks[chainId] - first.stocks[chainId]);
    if (!holders.length) return { zh: "当前没有股东。", en: "No shareholders." };
    const describe = (players) => players.map((player) => `${player.name} ${player.stocks[chainId]}`).join(", ");
    if (holders.length === 1) return { zh: `唯一股东 ${describe(holders)}，独享两份奖金。`, en: `Sole holder ${describe(holders)} receives both bonuses.` };
    const majority = holders.filter((player) => player.stocks[chainId] === holders[0].stocks[chainId]);
    if (majority.length > 1) return { zh: `并列大股东 ${describe(majority)}，平分两份奖金。`, en: `Tied leaders ${describe(majority)} split both bonus pools.` };
    const minority = holders.filter((player) => player.stocks[chainId] === holders[1].stocks[chainId]);
    return { zh: `大股东 ${describe(majority)}。二股东 ${describe(minority)}${minority.length > 1 ? "，平分二股东奖金" : ""}。`, en: `Majority ${describe(majority)}. Minority ${describe(minority)}${minority.length > 1 ? " split the minority bonus" : ""}.` };
  }

  function refreshBuying() {
    const focus = document.activeElement;
    const focusChain = focus?.closest("[data-chain-id]")?.dataset.chainId;
    const focusControl = focus?.dataset.acquireBuy;
    renderMarket();
    updateControls();
    if (focusChain && focusControl) byId("Chains").querySelector(`[data-chain-id="${focusChain}"] [data-acquire-buy="${focusControl}"]`)?.focus({ preventScroll: true });
    explainWidget?.refresh();
  }

  function actingPlayer() {
    return view?.pending?.current_player || view?.pending?.triggering_player_id || view?.current_turn;
  }

  function renderPlayers() {
    const players = byId("Players");
    players.replaceChildren();
    text("PlayerCount", view?.players?.length ? `· ${view.players.length}` : "");
    (view?.players || []).forEach((player, index) => {
      const row = element("div", "acquire-player-row");
      row.classList.toggle("is-acting", player.player_id === actingPlayer());
      row.classList.toggle("is-winner", !!view.winner?.includes(player.player_id));
      const shapes = ["●", "◆", "■", "▲", "⬟", "✚"];
      const colors = ["#1d4ed8", "#b91c1c", "#15803d", "#7e22ce", "#a16207", "#0369a1"];
      const identity = element("div", "acquire-player-identity");
      const marker = element("span", "acquire-player-marker", shapes[index % shapes.length]);
      marker.style.color = colors[index % colors.length];
      identity.append(marker, element("strong", "acquire-player-name", `${player.name}${player.player_id === view.you ? " (You)" : ""}`));
      tip(identity, `${player.name}${player.player_id === view.you ? " (You)" : ""}${player.start_tile ? ` · Starting tile ${player.start_tile}` : ""}`);
      const cash = tip(element("span", "acquire-player-cash", `💵 ${money(player.money)}`), `${player.name}'s Cash (💵).`);
      const stocks = element("div", "acquire-player-stocks");
      (view.chains || []).forEach((entry) => {
        const count = player.stocks?.[entry.chain_id] || 0;
        if (!count) return;
        stocks.appendChild(tip(companyBadge(entry.chain_id, `${theme[entry.chain_id]?.short} ${count}`), `${player.name} owns ${count} ${entry.name} shares.`));
      });
      if (!stocks.childElementCount) stocks.appendChild(element("span", "acquire-muted", "No shares"));
      explain(row, `player_${player.player_id}`, `${player.name}，现金(💵) ${money(player.money)}。${(view.chains || []).filter((entry) => player.stocks?.[entry.chain_id]).map((entry) => `${entry.name} ${player.stocks[entry.chain_id]} 股`).join("，") || "尚无持股"}。`, `${player.name} has Cash (💵) ${money(player.money)}. ${(view.chains || []).filter((entry) => player.stocks?.[entry.chain_id]).map((entry) => `${entry.name} ${player.stocks[entry.chain_id]}`).join(", ") || "No stock holdings"}.`);
      row.append(identity, cash, stocks);
      players.appendChild(row);
    });
  }

  function pendingKey() {
    const pending = view?.pending;
    if (!pending || view.game_over) return null;
    return JSON.stringify([pending.type, pending.tile, pending.choice, pending.current_defunct, pending.current_player, pending.options, pending.dispose_index]);
  }

  function dockDecision() {
    explainWidget?.exit();
    ownedExplainDialog?.close();
    byId("DecisionDialog").close();
    hideTip();
    byId("ReviewBtn").focus({ preventScroll: true });
  }

  function openDecision() {
    if (!view?.pending || view.game_over) return;
    hideTip();
    if (!byId("DecisionDialog").open) byId("DecisionDialog").showModal();
  }

  function decisionLead(title, description) {
    text("DecisionTitle", title);
    const body = byId("DecisionBody");
    body.replaceChildren();
    byId("DecisionFooter").replaceChildren();
    body.appendChild(element("p", "acquire-decision-lead", description));
    return body;
  }

  function renderChoices(pending) {
    const founding = pending.type === "founding";
    const survivor = pending.choice === "acquirer";
    const actorId = pending.triggering_player_id || view.current_turn;
    const actor = actorId === view.you;
    const label = founding ? "Found a chain" : survivor ? "1 · Choose the survivor" : "2 · Choose the next acquisition";
    const body = decisionLead(label, founding ? `${playerName(actorId)} chooses an inactive chain and receives one free share if available.` : survivor ? `Largest chains are tied. ${playerName(actorId)} chooses which one survives.` : `The smallest acquired chains are tied. ${playerName(actorId)} chooses which one to settle first.`);
    if (!founding) renderMergeFlow(body, pending);
    const choices = element("div", "acquire-choice-grid");
    (pending.options || []).forEach((chainId) => {
      const button = element("button", "acquire-choice-btn");
      button.type = "button";
      button.dataset.chainId = chainId;
      button.disabled = !actor || !canTurn();
      const size = pending.chain_sizes?.[chainId] ?? chain(chainId)?.size;
      button.append(companyBadge(chainId), element("span", "", founding ? `Tier ${chain(chainId)?.tier} · Bank ${chain(chainId)?.available_shares}` : `${size} tiles`));
      const description = founding ? `Found ${chainName(chainId)} and receive one free share if the bank has any.` : survivor ? `Choose ${chainName(chainId)} as the surviving company. The other connected chains will be acquired.` : `Resolve ${chainName(chainId)} next: pay its bonuses, then its shareholders sell, exchange or keep their shares.`;
      explain(button, `choice_${chainId}`, `${chainName(chainId)}：${founding ? "创立该公司，银行有库存时获得一股免费股票。" : survivor ? "选择其作为存续公司，其他相连公司将被收购。" : "优先结算这家被收购公司的奖金和股票。"}只有触发者 ${playerName(actorId)} 可以决定。`, `${description} Only ${playerName(actorId)} can choose.`);
      button.addEventListener("click", () => {
        if (canTurn() && actor) send({ type: "choose_chain", chain_id: chainId });
      });
      choices.appendChild(button);
    });
    body.appendChild(choices);
    byId("DecisionFooter").appendChild(element("span", "acquire-muted", actor ? "Choose a company to continue." : `Waiting for ${playerName(actorId)}.`));
  }

  function renderMergeFlow(body, pending) {
    const flow = element("div", "acquire-merge-flow");
    (pending.chains || []).forEach((chainId) => {
      const item = element("div", "acquire-merge-company");
      const role = chainId === pending.acquirer ? "Survives" : chainId === pending.current_defunct ? "Acquired now" : pending.acquirer ? (pending.defunct_remaining || []).includes(chainId) ? "Queued" : "Resolved" : "Connected";
      item.append(companyBadge(chainId), element("small", "", `${pending.chain_sizes?.[chainId] ?? chain(chainId)?.size} tiles · ${role}`));
      explain(item, `merge_${chainId}`, `${chainName(chainId)} 的并购前规模为 ${pending.chain_sizes?.[chainId] ?? chain(chainId)?.size}。${chainId === pending.acquirer ? "它是存续公司，其他公司的股东可以用两股旧股换入它的一股。" : "它的股价和股东奖金按并购前规模计算。"}`, `${chainName(chainId)} had ${pending.chain_sizes?.[chainId] ?? chain(chainId)?.size} tiles before the merger. ${role}. Pre-merger size sets the acquired chain's sale price and bonuses.`);
      flow.appendChild(item);
    });
    body.appendChild(flow);
  }

  function disposalLimits(pending) {
    const holding = self()?.stocks?.[pending.current_defunct] || 0;
    const supply = chain(pending.acquirer)?.available_shares || 0;
    return { holding, supply, exchange: Math.min(Math.floor(holding / 2), supply) * 2, price: chain(pending.current_defunct)?.price || 0 };
  }

  function allocationRow(kind, label, detail, step) {
    const row = element("div", "acquire-allocation-row");
    const copy = element("div", "acquire-allocation-label");
    copy.append(element("strong", "", label), element("small", "", detail));
    const controls = element("div", "acquire-allocation-stepper");
    const minus = element("button", "", "−");
    const plus = element("button", "", "+");
    const input = element("input", "");
    input.id = `acquire${kind === "exchange" ? "Exchange" : "Sell"}Input`;
    input.type = "number";
    input.inputMode = "numeric";
    input.min = "0";
    input.step = String(step);
    input.setAttribute("aria-label", `${label}: old shares`);
    minus.type = plus.type = "button";
    minus.dataset.allocationKind = plus.dataset.allocationKind = kind;
    minus.dataset.direction = "minus";
    plus.dataset.direction = "plus";
    minus.setAttribute("aria-label", `Decrease ${label.toLowerCase()}`);
    plus.setAttribute("aria-label", `Increase ${label.toLowerCase()}`);
    const zh = kind === "exchange" ? "Exchange 是送出的旧股数，以两股为一步。每送出两股旧股，获得一股存续公司股票，受银行库存限制。剩余未卖旧股自动保留。" : "Sell 是卖给银行的旧股数，按被收购公司并购前股价获得现金(💵)。不能超过扣除换股后剩余的旧股，其他自动保留。";
    const en = kind === "exchange" ? "Exchange counts old shares given up in steps of two. Every two old shares receive one survivor share, limited by bank supply. Unsold remaining shares are automatically kept." : "Sell counts old shares sold to the bank for Cash (💵) at the acquired chain's pre-merger price. It cannot exceed the shares left after exchanging. Other shares are kept automatically.";
    [minus, input, plus].forEach((node) => explain(node, `allocate_${kind}`, zh, en));
    const change = (value) => {
      if (!canDispose()) return;
      const limits = disposalLimits(view.pending);
      if (kind === "exchange") {
        disposal.exchange = Math.max(0, Math.min(limits.exchange, Math.floor((Number(value) || 0) / 2) * 2));
        disposal.sell = Math.min(disposal.sell, limits.holding - disposal.exchange);
      } else disposal.sell = Math.max(0, Math.min(limits.holding - disposal.exchange, Math.floor(Number(value) || 0)));
      updateAllocation();
    };
    minus.addEventListener("click", () => change(disposal[kind] - step));
    plus.addEventListener("click", () => change(disposal[kind] + step));
    input.addEventListener("input", () => change(input.value));
    copy.querySelector("strong").id = `${input.id}Label`;
    input.setAttribute("aria-labelledby", `${input.id}Label`);
    controls.append(minus, input, plus);
    row.append(copy, controls);
    return row;
  }

  function renderDisposal(pending) {
    const defunctName = chainName(pending.current_defunct);
    const survivorName = chainName(pending.acquirer);
    const actorName = playerName(pending.current_player);
    const mine = pending.current_player === view.you;
    const body = decisionLead("3 · Allocate acquired shares", `${actorName}${mine ? " (You)" : ""} · ${defunctName} → ${survivorName}`);
    renderMergeFlow(body, pending);
    const progress = element("ol", "acquire-merger-steps");
    ["Survivor chosen", "Bonuses paid", "Allocate shares"].forEach((label, index) => progress.appendChild(element("li", index < 2 ? "is-done" : "is-current", label)));
    body.appendChild(progress);
    const order = pending.dispose_order || [];
    const orderText = order.slice(pending.dispose_index || 0).map((playerId) => playerName(playerId)).join(" → ");
    body.appendChild(element("p", "acquire-decision-order", `Shareholders: ${orderText || actorName}`));
    const limits = disposalLimits(pending);
    const holder = view.players.find((player) => player.player_id === pending.current_player);
    const summary = element("div", "acquire-disposal-facts");
    summary.append(
      element("strong", "", `${mine ? "You own" : `${actorName} owns`} ${holder?.stocks?.[pending.current_defunct] || 0} ${defunctName} shares`),
      element("span", "", `Sell ${money(limits.price)} / old share · ${survivorName} bank ${limits.supply}`),
      element("span", "", `Bonus pools already paid: ${money(limits.price * 10)} majority + ${money(limits.price * 5)} minority`)
    );
    body.appendChild(summary);
    if (!mine) {
      body.appendChild(element("p", "acquire-waiting", `Waiting for ${actorName} to sell, exchange or keep their shares. Your controls stay unavailable until it is your decision.`));
      byId("DecisionFooter").appendChild(element("span", "acquire-muted", `Original turn: ${playerName(view.current_turn)} · Buying resumes after the merger.`));
      return;
    }
    if (!disposal) disposal = { exchange: 0, sell: 0 };
    const presets = element("div", "acquire-disposal-presets");
    [["sell", "Sell all"], ["keep", "Keep all"], ["exchange", "Max exchange"]].forEach(([kind, label]) => {
      const button = element("button", "", label);
      button.type = "button";
      button.dataset.allocationPreset = kind;
      const en = kind === "sell" ? `Preview selling all ${limits.holding} old shares for ${money(limits.holding * limits.price)}.` : kind === "keep" ? `Preview keeping all ${limits.holding} ${defunctName} shares for possible re-founding.` : `Preview giving ${limits.exchange} old shares for ${limits.exchange / 2} ${survivorName} shares and keeping the remainder.`;
      explain(button, `preset_${kind}`, `填入${label === "Sell all" ? "全部卖出" : label === "Keep all" ? "全部保留" : "尽量换股"}方案，不会立即提交。只有 Confirm allocation 才会执行。`, `${en} This only fills a plan. Confirm allocation commits it.`);
      button.addEventListener("click", () => {
        if (!canDispose()) return;
        disposal = { exchange: kind === "exchange" ? limits.exchange : 0, sell: kind === "sell" ? limits.holding : 0 };
        updateAllocation();
      });
      presets.appendChild(button);
    });
    body.append(presets, allocationRow("exchange", "Exchange", "Old shares out · 2 old → 1 new", 2), allocationRow("sell", "Sell", `${money(limits.price)} cash per old share`, 1));
    const keep = element("div", "acquire-allocation-row acquire-keep-row");
    const keepLabel = element("div", "acquire-allocation-label");
    keepLabel.append(element("strong", "", "Keep"), element("small", "", `Remaining ${defunctName} shares · automatic`));
    keep.append(keepLabel, element("strong", "acquire-keep-count"));
    explain(keep, "keep", `Keep 自动保留未分配给换股和卖出的 ${defunctName} 股票。公司消失后仍保留所有权，再次创立时可恢复价值，未启用公司在终局没有价值。`, `Keep automatically retains the ${defunctName} shares not exchanged or sold. They may regain value if this chain is founded again, but inactive-chain stock has no final value.`);
    body.appendChild(keep);
    const preview = element("div", "acquire-allocation-preview");
    preview.id = "acquireAllocationPreview";
    preview.setAttribute("aria-live", "polite");
    body.appendChild(preview);
    const confirm = element("button", "acquire-primary", "Confirm allocation");
    confirm.type = "button";
    confirm.id = "acquireConfirmAllocationBtn";
    confirm.addEventListener("click", () => {
      if (!canDispose()) return;
      const hold = limits.holding - disposal.exchange - disposal.sell;
      send({ type: "dispose_stock", trade: disposal.exchange / 2, sell: disposal.sell, hold });
    });
    byId("DecisionFooter").appendChild(confirm);
    updateAllocation();
  }

  function updateAllocation() {
    const pending = view?.pending;
    if (!pending?.current_defunct || !disposal || pending.current_player !== view.you || !byId("ExchangeInput")) return;
    const limits = disposalLimits(pending);
    disposal.exchange = Math.max(0, Math.min(limits.exchange, Math.floor(disposal.exchange / 2) * 2));
    disposal.sell = Math.max(0, Math.min(limits.holding - disposal.exchange, disposal.sell));
    const hold = limits.holding - disposal.exchange - disposal.sell;
    byId("ExchangeInput").value = String(disposal.exchange);
    byId("ExchangeInput").max = String(limits.exchange);
    byId("SellInput").value = String(disposal.sell);
    byId("SellInput").max = String(limits.holding - disposal.exchange);
    byId("DecisionBody").querySelector(".acquire-keep-count").textContent = String(hold);
    byId("DecisionBody").querySelectorAll("[data-allocation-kind]").forEach((button) => {
      const kind = button.dataset.allocationKind;
      const maximum = kind === "exchange" ? limits.exchange : limits.holding - disposal.exchange;
      button.disabled = !canDispose() || (button.dataset.direction === "minus" ? disposal[kind] <= 0 : disposal[kind] >= maximum);
    });
    byId("ExchangeInput").disabled = byId("SellInput").disabled = !canDispose();
    byId("DecisionBody").querySelectorAll("[data-allocation-preset]").forEach((button) => { button.disabled = !canDispose() || (button.dataset.allocationPreset === "exchange" && limits.exchange === 0); });
    const preview = byId("AllocationPreview");
    preview.replaceChildren();
    preview.append(
      element("strong", "", `${disposal.exchange} exchange + ${disposal.sell} sell + ${hold} keep = ${limits.holding} old shares`),
      element("span", "", `Receive ${money(disposal.sell * limits.price)} cash + ${disposal.exchange / 2} ${chainName(pending.acquirer)} shares`),
      element("span", "", `Retain ${hold} ${chainName(pending.current_defunct)} · Cash after ${money((self()?.money || 0) + disposal.sell * limits.price)}`)
    );
    const description = `Confirm ${disposal.exchange} old ${chainName(pending.current_defunct)} shares exchanged for ${disposal.exchange / 2} ${chainName(pending.acquirer)}, ${disposal.sell} sold for ${money(disposal.sell * limits.price)}, and ${hold} kept. Bonuses are already included in your current cash.`;
    explain(byId("ConfirmAllocationBtn"), "confirmAllocation", `确认分配 ${limits.holding} 股旧股：送出 ${disposal.exchange} 股换入 ${disposal.exchange / 2} 股 ${chainName(pending.acquirer)}，卖出 ${disposal.sell} 股得 ${money(disposal.sell * limits.price)}，保留 ${hold} 股。奖金已经计入当前现金，不会重复发放。`, description);
    explain(preview, "allocationPreview", `送出 ${disposal.exchange} 股旧股、卖出 ${disposal.sell} 股、保留 ${hold} 股，共 ${limits.holding} 股。收到的现金和新股是不同收益，奖金已先行到账。`, description);
    byId("ConfirmAllocationBtn").disabled = !canDispose();
    explainWidget?.refresh();
  }

  function renderPending() {
    const pending = view?.pending;
    const key = pendingKey();
    const changed = key !== decisionKey;
    if (changed) {
      decisionKey = key;
      disposal = null;
      explainWidget?.exit();
    }
    byId("Pending").classList.toggle("hidden", !key);
    if (!key) {
      byId("DecisionDialog").close();
      return;
    }
    const actorId = actingPlayer();
    text("PendingTitle", pending.type === "founding" ? "Found a chain" : pending.current_defunct ? `${chainName(pending.current_defunct)} → ${chainName(pending.acquirer)}` : "Merger decision");
    text("PendingActor", `${actorId === view.you ? "Your decision" : `Waiting for ${playerName(actorId)}`}${pending.tile ? ` · Tile ${pending.tile}` : ""}`);
    text("ReviewBtn", actorId === view.you ? "Continue" : "Review");
    if (pending.current_defunct) renderDisposal(pending);
    else renderChoices(pending);
    if (changed && actorId === view.you && !byId("HintDialog").open) openDecision();
  }

  function updateControls() {
    const buying = !!view && !view.game_over && view.you === view.current_turn && view.turn_stage === "buy" && !view.pending;
    root.classList.toggle("acquire-is-buying", buying);
    byId("BuyControls").classList.toggle("hidden", !buying);
    text("BuyQueue", `${buyQueue.length}/3 shares · ${money(buyCost())} total · ${money((self()?.money || 0) - buyCost())} left`);
    text("SubmitBuyBtn", submitting ? "Submitting…" : buyQueue.length ? `Buy ${buyQueue.length} · ${money(buyCost())} · End turn` : "Skip buying · End turn");
    byId("SubmitBuyBtn").disabled = !canBuy();
    byId("EndGameBtn").classList.toggle("hidden", !buying || !view.can_end_game);
    byId("EndGameBtn").disabled = !canBuy();
    byId("PlayTileBtn").disabled = !canPlace() || !selectedTile;
    root.querySelectorAll(".acquire-cell button, button.acquire-cell, .acquire-hand-tile").forEach((button) => { button.disabled = !canPlace() || button.dataset.status === "dead"; });
    if (submitting) root.querySelectorAll("#acquireChains button, .acquire-choice-btn").forEach((button) => { button.disabled = true; });
    updateAllocation();
    if (byId("HintDialog").open) renderHint();
  }

  function render() {
    const actorId = actingPlayer();
    const actor = actorId === view?.you ? "Your turn" : `${playerName(actorId)}'s turn`;
    const phase = view?.pending ? "Resolve merger" : view?.turn_stage === "buy" ? "Buy 0–3 shares" : "Place a tile";
    text("Status", !view ? "Waiting to start" : view.game_over ? `Winner${view.winner?.length > 1 ? "s" : ""}: ${(view.winner || []).map(playerName).join(", ")}` : `${actor} · ${view.pending?.type === "founding" ? "Found a chain" : phase}`);
    text("Cash", self() ? `💵 ${money(self().money)}` : "Spectating");
    byId("Cash").dataset.acquireTip = self() ? `Your Cash (💵): ${money(self().money)}. Purchase plans are not spent yet.` : "Spectators can inspect public companies and portfolios but cannot act.";
    text("LastTile", `Last tile ${view?.last_played_tile || "—"}`);
    byId("LastTile").dataset.acquireTip = view?.last_played_tile ? `${view.last_played_tile} was played most recently and has a dark outline.` : "No tile has been played yet.";
    text("MarketHint", view?.turn_stage === "buy" && !view.pending ? view.you === view.current_turn ? "Choose 0–3 shares" : `${playerName(view.current_turn)} is buying` : "Up to 3 shares per turn");
    renderBoard();
    renderHand();
    renderMarket();
    renderPlayers();
    renderPending();
    updateControls();
    explainWidget?.refresh();
    if (byId("HintDialog").open) requestHint();
  }

  function hideTip() {
    clearTimeout(tipTimer);
    const tooltip = byId("Tooltip");
    if (tooltip.matches(":popover-open")) tooltip.hidePopover();
    tooltip.classList.add("hidden");
  }

  function showTip(target) {
    if (explainWidget?.isActive() || !target?.dataset.acquireTip) return;
    hideTip();
    const tooltip = byId("Tooltip");
    tooltip.textContent = target.dataset.acquireTip;
    tooltip.classList.remove("hidden");
    if (tooltip.showPopover) tooltip.showPopover();
    const anchor = target.getBoundingClientRect();
    const bounds = tooltip.getBoundingClientRect();
    tooltip.style.left = `${Math.max(8, Math.min(anchor.left, innerWidth - bounds.width - 8))}px`;
    tooltip.style.top = `${Math.max(8, Math.min(anchor.bottom + bounds.height + 10 < innerHeight ? anchor.bottom + 6 : anchor.top - bounds.height - 6, innerHeight - bounds.height - 8))}px`;
    tipTimer = setTimeout(hideTip, 3000);
  }

  function clearState() {
    closeHint();
    hintModel = null;
    hintView = null;
    hintError = null;
    view = null;
    buyQueue = [];
    selectedTile = null;
    disposal = null;
    decisionKey = null;
    submitting = false;
    clearTimeout(submitTimer);
    helpWidget?.close();
    explainWidget?.exit();
    ownedExplainDialog?.close();
    byId("DecisionDialog").close();
    byId("Portfolios").open = innerWidth > 900;
    hideTip();
    render();
  }

  window.clearAcquireState = clearState;
  window.renderAcquireGameState = (data) => {
    if (data?.room_id && typeof currentRoomState !== "undefined" && currentRoomState?.room_id && data.room_id !== currentRoomState.room_id) return;
    const next = data?.view;
    if (!next) { clearState(); return; }
    const sameTurn = view?.current_turn === next.current_turn && view?.you === next.you && view?.turn_stage === "buy" && next.turn_stage === "buy";
    if (!sameTurn) buyQueue = [];
    if (view?.turn_stage !== next.turn_stage || view?.current_turn !== next.current_turn || next.pending || next.game_over) selectedTile = null;
    view = next;
    clearHintRequest();
    hintModel = null;
    hintError = null;
    if (view.game_over) byId("Portfolios").open = true;
    if (!self()?.hand_status?.some((entry) => entry.tile === selectedTile && entry.status === "legal")) selectedTile = null;
    submitting = false;
    clearTimeout(submitTimer);
    hideTip();
    render();
  };
  window.showAcquireHeaderActions = (show) => {
    byId("HeaderActions").style.display = show ? "flex" : "none";
    if (!show) {
      closeHint();
      helpWidget?.close();
      explainWidget?.exit();
      ownedExplainDialog?.close();
      byId("DecisionDialog").close();
      hideTip();
    }
  };

  byId("PlayTileBtn").addEventListener("click", () => {
    if (canPlace() && selectedTile) send({ type: "play_tile", tile: selectedTile });
  });
  byId("HintBtn").addEventListener("click", openHint);
  byId("DecisionHintBtn").addEventListener("click", openHint);
  byId("HintCloseBtn").addEventListener("click", closeHint);
  byId("HintDialog").addEventListener("cancel", (event) => { event.preventDefault(); closeHint(); });
  byId("HintDialog").addEventListener("close", () => {
    if (!byId("HintDialog").open) {
      clearHintRequest();
      ["HintBtn", "DecisionHintBtn"].forEach((suffix) => byId(suffix).setAttribute("aria-expanded", "false"));
    }
  });
  byId("HintDialog").addEventListener("click", (event) => {
    const language = event.target.closest("[data-acquire-hint-lang]")?.dataset.acquireHintLang;
    if (language) { window.obgHelpSetLang?.(language); renderHint(); }
    if (event.target !== byId("HintDialog")) return;
    const bounds = event.target.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closeHint();
  });
  document.addEventListener("obg:help-lang", () => { if (byId("HintDialog").open) renderHint(); });
  byId("CancelTileBtn").addEventListener("click", () => { selectedTile = null; updateSelection(); });
  byId("SubmitBuyBtn").addEventListener("click", () => {
    if (canBuy()) send({ type: "buy_stocks", chain_ids: [...buyQueue], declare_end: false });
  });
  byId("EndGameBtn").addEventListener("click", () => {
    if (canBuy() && view.can_end_game) send({ type: "buy_stocks", chain_ids: [...buyQueue], declare_end: true });
  });
  byId("ReviewBtn").addEventListener("click", openDecision);
  byId("DockBtn").addEventListener("click", dockDecision);
  byId("DecisionDialog").addEventListener("cancel", (event) => { event.preventDefault(); dockDecision(); });
  byId("DecisionDialog").addEventListener("click", (event) => {
    if (event.target !== byId("DecisionDialog")) return;
    const bounds = event.target.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dockDecision();
  });
  root.addEventListener("pointerover", (event) => {
    if (event.pointerType === "touch") return;
    const target = event.target.closest("[data-acquire-tip]");
    if (target && !target.matches("button, input") && !target.closest("button")) showTip(target);
  });
  root.addEventListener("pointerout", (event) => {
    const target = event.target.closest("[data-acquire-tip]");
    if (target && !target.contains(event.relatedTarget)) hideTip();
  });
  root.addEventListener("focusin", (event) => {
    if (event.target.dataset.acquireTip) showTip(event.target);
  });
  root.addEventListener("focusout", hideTip);
  document.addEventListener("pointerdown", (event) => {
    if (!active()) return;
    suppressClickUntil = 0;
    gesture = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false };
  }, true);
  document.addEventListener("pointermove", (event) => {
    if (gesture?.pointerId === event.pointerId && Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) > 10) gesture.moved = true;
  }, { capture: true, passive: true });
  document.addEventListener("pointercancel", () => { gesture = null; suppressClickUntil = performance.now() + 400; }, true);
  document.addEventListener("pointerup", (event) => {
    if (!active() || gesture?.pointerId !== event.pointerId) return;
    if (gesture.moved) suppressClickUntil = performance.now() + 400;
    gesture = null;
  }, true);
  document.addEventListener("click", (event) => {
    if (!active()) return;
    if (performance.now() < suppressClickUntil && event.detail !== 0) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (explainWidget?.isActive()) return;
    const target = event.target;
    const tooltipTarget = target.closest("[data-acquire-tip]");
    if (tooltipTarget && !target.closest("button, input, summary") && !tooltipTarget.closest("button")) showTip(tooltipTarget);
    if (selectedTile && !target.closest("[data-acquire-tile], #acquireTileConfirm, dialog, #acquireHelpBtn, #acquireExplainBtn, #acquireHintBtn")) {
      selectedTile = null;
      updateSelection();
    }
  }, true);
  document.addEventListener("keydown", (event) => {
    if (!active() || event.key !== "Escape") return;
    hideTip();
    if (byId("HintDialog").open) return;
    if (explainWidget?.isActive()) return;
    selectedTile = null;
    updateSelection();
  });
  window.addEventListener("scroll", hideTip, { capture: true, passive: true });
  window.addEventListener("resize", hideTip);

  function syncRoom(state) {
    const changedRoom = roomId !== state?.room_id;
    const wasSelected = selectedRoom;
    roomId = state?.room_id || null;
    selectedRoom = state?.game_type === "acquire";
    if (selectedRoom ? changedRoom || state?.status === "lobby" : wasSelected) clearState();
  }

  function initialize() {
    initializeHelp();
    if (typeof socket !== "undefined") {
      socket.on("room:state", syncRoom);
      socket.on("game:preview", receiveHint);
      socket.on("system:error", () => { submitting = false; clearTimeout(submitTimer); if (active()) render(); });
      socket.on("disconnect", () => { submitting = false; clearTimeout(submitTimer); clearHintRequest(); if (active()) { hideTip(); render(); } });
      socket.on("connect", () => { if (active()) render(); });
    }
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === "acquire") window.renderAcquireGameState(lastGameStatePayload);
  }

  render();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize, { once: true });
  else initialize();
})();
