let currentTucanoView = null;
let tucanoExplainMode = false;
let tucanoSelection = null;
let tucanoToucanSelection = null;
let tucanoDraftSelection = null;
let tucanoExplainClickPending = false;
let tucanoModalTrigger = null;
let tucanoPointerStart = null;
let tucanoTooltipTimer = null;
const tucanoOpenScores = new Set();

const tucanoPhaseLabel = document.getElementById("tucanoPhase");
const tucanoRoot = document.getElementById("tucanoPanel");
const tucanoTurnLabel = document.getElementById("tucanoTurn");
const tucanoDeckLabel = document.getElementById("tucanoDeck");
const tucanoWinnerLabel = document.getElementById("tucanoWinner");
const tucanoNotice = document.getElementById("tucanoNotice");
const tucanoNoticeTitle = document.getElementById("tucanoNoticeTitle");
const tucanoNoticeBody = document.getElementById("tucanoNoticeBody");
const tucanoToucanChoices = document.getElementById("tucanoToucanChoices");
const tucanoColumns = document.getElementById("tucanoColumns");
const tucanoMarket = document.querySelector("#tucanoPanel .tucano-market");
const tucanoPlayers = document.getElementById("tucanoPlayers");
const tucanoActions = document.getElementById("tucanoActions");
const tucanoSelectionLabel = document.getElementById("tucanoSelection");
const tucanoFlipBtn = document.getElementById("tucanoFlipBtn");
const tucanoSkipBtn = document.getElementById("tucanoSkipBtn");
const tucanoHelpBtn = document.getElementById("tucanoHelpBtn");
const tucanoExplainBtn = document.getElementById("tucanoExplainBtn");
const tucanoHeaderActions = document.getElementById("tucanoHeaderActions");
const tucanoHelpModal = document.getElementById("tucanoHelpModal");
const tucanoHelpModalCloseBtn = document.getElementById("tucanoHelpModalCloseBtn");
const tucanoHelpContent = document.getElementById("tucanoHelpContent");
const tucanoExplainModal = document.getElementById("tucanoExplainModal");
const tucanoExplainModalCloseBtn = document.getElementById("tucanoExplainModalCloseBtn");
const tucanoExplainContent = document.getElementById("tucanoExplainContent");
const tucanoTooltip = document.getElementById("tucanoTooltip");

const TUCANO_TOUCAN_LABELS = {
  give: "🎁 Give",
  steal: "🪶 Steal",
  flip: "🛡️ Flip",
};

const TUCANO_EXPLAIN = {
  tucanoColumns: "Choose one non-empty pile on your draft turn. Tap it to open the Take/Cancel confirmation, then use the arrows beside it to inspect more cards.",
  tucanoPlayers: "Face-up fruit can be given or stolen. Protected face-down cards are counted but cannot be targeted.",
  tucanoScores: "Expand Scores to inspect each fruit set. During play, only face-up fruit is scored here; protected fruit and jokers are included in the final score. Majority fruit is settled at the end.",
  tucanoFlipBtn: "Resolve a Flip toucan by moving all of your face-up fruit into protected face-down storage.",
  tucanoSkipBtn: "Skip is available only when the active Give or Steal toucan has no legal target.",
  tucanoToucanChoices: "When you take multiple toucans, choose which one to resolve next. You may change the order after each effect.",
};

const TUCANO_HELP_HTML = `
  <div class="tucano-help">
    <p><strong>Goal.</strong> Collect fruit for the best final score. Bad sets can be handed to opponents with toucans.</p>
    <p><strong>Turn.</strong> Take one full column, immediately resolve any toucan cards you took, then each column receives one new card while the deck has cards. If you take multiple toucans, choose their resolution order.</p>
    <p><strong>Toucans.</strong> 🎁 Give one of your face-up fruit to another player. 🪶 Steal one face-up fruit from another player. 🛡️ Flip protects all your face-up fruit face down.</p>
    <p><strong>End.</strong> When the deck is empty and only one column remains, the game ends and the final column is discarded. Jokers are assigned automatically to the highest scoring fruit for their owner.</p>
    <p><strong>Reading cards.</strong> Cards in the piles and Collections show their scoring effects. The numbers below each fruit are the total points for collecting 1, 2, 3… cards of that fruit. Red text marks negative points and penalties. Use Explain to inspect a card or fruit stack, including unavailable actions.</p>
    <p><strong>Controls.</strong> Tap a pile and confirm to take it. Use the arrows at the sides of a pile to inspect more cards. For Give, tap your fruit and then a recipient. Tap the selected fruit again or empty space to cancel. Press Esc or tap outside a dialog to close it.</p>
    <p><strong>Scoring variant.</strong> This game uses a simplified fruit distribution and scoring table. The values shown on the cards are the rules used for this game.</p>
  </div>
`;

function tucanoFruitLabel(view, fruit) {
  if (fruit === "joker") {
    return "🌈 Joker";
  }
  const spec = view && view.fruit_defs ? view.fruit_defs[fruit] : null;
  if (!spec) {
    return fruit || "-";
  }
  return `${spec.emoji || ""} ${spec.name || fruit}`;
}

function tucanoCardText(view, card) {
  if (!card) {
    return "-";
  }
  if (card.type === "toucan") {
    return TUCANO_TOUCAN_LABELS[card.toucan] || `🪶 ${card.toucan}`;
  }
  return tucanoFruitLabel(view, card.fruit);
}

function tucanoScoreEffect(spec) {
  if (!spec) {
    return "";
  }
  if (spec.majority) {
    return `Most +${spec.majority.win}/card · else -${spec.majority.lose}/card`;
  }
  if (spec.score) {
    const keys = Object.keys(spec.score)
      .map((key) => Number.parseInt(key, 10))
      .filter((key) => Number.isInteger(key))
      .sort((first, second) => first - second);
    const values = keys.map((key) => spec.score[key]);
    const range = keys.length ? `${keys[0]}-${keys[keys.length - 1]}` : "Score";
    return `${range}: ${values.join("/")}`;
  }
  return "";
}

function tucanoCardInfo(view, card) {
  if (!card) {
    return { icon: "?", title: "-", effect: "" };
  }
  if (card.type === "toucan") {
    if (card.toucan === "give") {
      return { icon: "🎁", title: "Give", effect: "Give 1 fruit" };
    }
    if (card.toucan === "steal") {
      return { icon: "🪶", title: "Steal", effect: "Take 1 fruit" };
    }
    if (card.toucan === "flip") {
      return { icon: "🛡️", title: "Flip", effect: "Protect yours" };
    }
    return { icon: "🪶", title: "Toucan", effect: "Resolve now" };
  }
  if (card.type === "joker") {
    return { icon: "🌈", title: "Joker", effect: "Wild at end" };
  }
  const spec = view && view.fruit_defs ? view.fruit_defs[card.fruit] : null;
  return {
    icon: spec && spec.emoji ? spec.emoji : "🍈",
    title: spec && spec.name ? spec.name : card.fruit || "Fruit",
    effect: tucanoScoreEffect(spec),
  };
}

function renderTucanoCardEffect(spec, effectText) {
  const effect = document.createElement("div");
  effect.className = "tucano-card-effect";
  if (spec && spec.majority) {
    const majority = document.createElement("div");
    majority.textContent = `Most +${spec.majority.win}/card`;
    const penalty = document.createElement("div");
    penalty.className = "is-negative";
    penalty.textContent = `Else -${spec.majority.lose}/card`;
    effect.append(majority, penalty);
  } else if (spec && spec.score) {
    const entries = Object.entries(spec.score).sort(([first], [second]) => Number(first) - Number(second));
    const range = document.createElement("div");
    range.textContent = `${entries[0][0]}–${entries[entries.length - 1][0]} cards`;
    const scale = document.createElement("div");
    scale.className = "tucano-score-scale";
    scale.style.setProperty("--tucano-score-count", entries.length);
    entries.forEach(([count, points]) => {
      const value = document.createElement("span");
      value.textContent = points;
      value.title = `${count} cards: ${points} points`;
      value.setAttribute("aria-label", `${count} cards: ${points} points`);
      value.classList.toggle("is-negative", points < 0);
      scale.appendChild(value);
    });
    effect.append(range, scale);
  } else {
    effect.textContent = effectText;
  }
  return effect;
}

function renderTucanoCardFace(view, card) {
  const info = tucanoCardInfo(view, card);
  const cardEl = document.createElement("div");
  cardEl.className = `tucano-card tucano-card-${card.type} has-explanation`;
  cardEl.setAttribute("role", "img");
  cardEl.setAttribute("aria-label", `${info.title}: ${info.effect || "Resolve this card"}`);
  cardEl.dataset.explainTitle = `${info.icon} ${info.title}`;
  cardEl.dataset.explainText = `${info.icon} ${info.title}: ${info.effect}. ${card.type === "fruit" ? "Scores are totals for the number of cards in your set." : "Resolve toucans immediately; jokers score at the end."}`;
  cardEl.dataset.tucanoTip = cardEl.dataset.explainText;

  const icon = document.createElement("div");
  icon.className = "tucano-card-icon";
  icon.textContent = info.icon;
  icon.setAttribute("aria-hidden", "true");

  const title = document.createElement("div");
  title.className = "tucano-card-name";
  title.textContent = info.title;

  const effect = renderTucanoCardEffect(view.fruit_defs && view.fruit_defs[card.fruit], info.effect);

  cardEl.append(icon, title, effect);
  return cardEl;
}

function isTucanoActionAvailable(actionType) {
  return !!(
    currentTucanoView &&
    Array.isArray(currentTucanoView.legal_actions) &&
    currentTucanoView.legal_actions.includes(actionType)
  );
}

function getTucanoToucanChoices(view) {
  if (!view) {
    return [];
  }
  if (Array.isArray(view.toucan_choices)) {
    return view.toucan_choices;
  }
  return (view.pending_toucans || []).map((toucan, index) => ({
    index,
    toucan,
    can_resolve: true,
  }));
}

function getTucanoSelectedToucan(view) {
  const choices = getTucanoToucanChoices(view);
  if (!choices.length) {
    return null;
  }
  const selected = choices.find((choice) => choice.index === tucanoToucanSelection);
  if (selected) {
    return selected;
  }
  return choices.length === 1 ? choices[0] : null;
}

function clearTucanoSelection() {
  tucanoSelection = null;
  updateTucanoSelectionLabel();
}

function updateTucanoSelectionLabel() {
  if (!tucanoSelectionLabel) {
    return;
  }
  if (!tucanoSelection || !currentTucanoView) {
    tucanoSelectionLabel.textContent = "";
    tucanoSelectionLabel.classList.add("hidden");
    return;
  }
  const fruit = tucanoFruitLabel(currentTucanoView, tucanoSelection.fruit);
  tucanoSelectionLabel.classList.remove("hidden");
  tucanoSelectionLabel.textContent = `${fruit} selected → choose a recipient below.`;
}

function clearTucanoState() {
  currentTucanoView = null;
  tucanoToucanSelection = null;
  tucanoDraftSelection = null;
  tucanoExplainMode = false;
  tucanoExplainClickPending = false;
  tucanoOpenScores.clear();
  hideTucanoTooltip();
  if (tucanoRoot) {
    delete tucanoRoot.dataset.phase;
  }
  clearTucanoSelection();
  document.body.classList.remove("tucano-explain-mode");
  if (tucanoExplainBtn) {
    tucanoExplainBtn.classList.remove("active");
    tucanoExplainBtn.setAttribute("aria-pressed", "false");
  }
  [tucanoPhaseLabel, tucanoTurnLabel, tucanoDeckLabel, tucanoWinnerLabel].forEach((el) => {
    if (el) {
      el.textContent = "-";
    }
  });
  if (tucanoColumns) {
    tucanoColumns.innerHTML = "";
  }
  if (tucanoMarket) {
    tucanoMarket.classList.remove("hidden");
  }
  if (tucanoPlayers) {
    tucanoPlayers.innerHTML = "";
  }
  if (tucanoNotice) {
    tucanoNotice.classList.add("hidden");
    tucanoNotice.setAttribute("aria-hidden", "true");
  }
  if (tucanoWinnerLabel) {
    tucanoWinnerLabel.classList.add("hidden");
  }
  closeTucanoModal(tucanoHelpModal);
  closeTucanoModal(tucanoExplainModal);
  updateTucanoActionButtons();
}

function showTucanoHeaderActions(show) {
  const gameShell = tucanoRoot ? tucanoRoot.closest(".game-panel") : null;
  if (show && gameShell) {
    gameShell.classList.add("tucano-game-shell");
  } else if (!show && gameShell) {
    gameShell.classList.remove("tucano-game-shell");
  }
  if (tucanoHeaderActions) {
    tucanoHeaderActions.style.display = show ? "flex" : "none";
    tucanoHeaderActions.setAttribute("aria-hidden", String(!show));
  }
  if (!show) {
    hideTucanoTooltip();
    exitTucanoExplainMode();
    closeTucanoModal(tucanoHelpModal);
    closeTucanoModal(tucanoExplainModal);
  }
  if (tucanoHelpBtn) {
    tucanoHelpBtn.classList.toggle("hidden", !show);
  }
  if (tucanoExplainBtn) {
    tucanoExplainBtn.classList.toggle("hidden", !show);
  }
}

function updateTucanoActionButtons() {
  const activeChoice = getTucanoSelectedToucan(currentTucanoView);
  const activeToucan = activeChoice ? activeChoice.toucan : null;
  const toucanIndex = activeChoice ? activeChoice.index : null;
  const yourTurn = currentTucanoView && currentTucanoView.current_turn === currentTucanoView.you && !currentTucanoView.game_over;
  if (tucanoFlipBtn) {
    tucanoFlipBtn.disabled = !(currentGameType === "tucano" && yourTurn && activeToucan === "flip" && toucanIndex !== null && isTucanoActionAvailable("resolve_toucan"));
    tucanoFlipBtn.classList.toggle("action-allowed", !tucanoFlipBtn.disabled);
    tucanoFlipBtn.classList.toggle("hidden", activeToucan !== "flip");
  }
  if (tucanoSkipBtn) {
    const selectedCannotResolve = activeChoice && activeChoice.can_resolve === false;
    tucanoSkipBtn.disabled = !(currentGameType === "tucano" && yourTurn && toucanIndex !== null && selectedCannotResolve && (isTucanoActionAvailable("skip_toucan") || isTucanoActionAvailable("resolve_toucan")));
    tucanoSkipBtn.classList.toggle("action-allowed", !tucanoSkipBtn.disabled);
    tucanoSkipBtn.classList.toggle("hidden", tucanoSkipBtn.disabled);
  }
  if (tucanoActions) {
    tucanoActions.classList.toggle("hidden", !(tucanoFlipBtn && !tucanoFlipBtn.disabled) && !(tucanoSkipBtn && !tucanoSkipBtn.disabled));
  }
}

function renderTucanoToucanChoices(view) {
  if (!tucanoToucanChoices) {
    return;
  }
  tucanoToucanChoices.replaceChildren();
  const choices = getTucanoToucanChoices(view);
  const yourTurn = view.current_turn === view.you && !view.game_over;
  if (view.phase !== "toucan" || !choices.length || !yourTurn) {
    tucanoToucanChoices.classList.add("hidden");
    return;
  }
  if (choices.length < 2) {
    tucanoToucanChoices.classList.add("hidden");
    return;
  }
  tucanoToucanChoices.classList.remove("hidden");
  choices.forEach((choice) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tucano-toucan-choice has-explanation";
    button.dataset.explainId = "tucanoToucanChoices";
    const selected = tucanoToucanSelection === choice.index;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
    button.textContent = `${TUCANO_TOUCAN_LABELS[choice.toucan] || choice.toucan}${choice.can_resolve === false ? " · no target" : ""}`;
    button.disabled = false;
    button.addEventListener("click", () => {
      tucanoToucanSelection = choice.index;
      clearTucanoSelection();
      renderTucanoNotice(view);
      renderTucanoPlayers(view);
      updateTucanoActionButtons();
    });
    tucanoToucanChoices.appendChild(button);
  });
}

function renderTucanoNotice(view) {
  if (!tucanoNotice || !tucanoNoticeTitle || !tucanoNoticeBody) {
    return;
  }
  const yourTurn = view.current_turn === view.you && !view.game_over;
  tucanoNotice.classList.remove("hidden");
  tucanoNotice.setAttribute("aria-hidden", "false");
  tucanoNotice.classList.toggle("is-your-turn", yourTurn);
  tucanoNotice.classList.toggle("is-toucan", view.phase === "toucan");
  if (view.game_over) {
    if (tucanoToucanChoices) {
      tucanoToucanChoices.classList.add("hidden");
      tucanoToucanChoices.replaceChildren();
    }
    tucanoNoticeTitle.textContent = "Game Over";
    tucanoNoticeBody.textContent = "Final scores are shown on each player board.";
    return;
  }
  if (view.phase !== "toucan" || !view.active_toucan) {
    if (tucanoToucanChoices) {
      tucanoToucanChoices.classList.add("hidden");
      tucanoToucanChoices.replaceChildren();
    }
    tucanoNoticeTitle.textContent = yourTurn ? "Your turn" : "Waiting";
    tucanoNoticeBody.textContent = yourTurn ? "Choose a pile, then Take." : `${findPlayerName(view, view.current_turn)} is choosing a pile.`;
    return;
  }
  renderTucanoToucanChoices(view);
  const selectedChoice = getTucanoSelectedToucan(view);
  const active = selectedChoice ? selectedChoice.toucan : view.active_toucan;
  tucanoNotice.classList.remove("hidden");
  tucanoNotice.setAttribute("aria-hidden", "false");
  tucanoNoticeTitle.textContent = TUCANO_TOUCAN_LABELS[active] || "Toucan";
  if (!yourTurn) {
    tucanoNoticeBody.textContent = `${findPlayerName(view, view.current_turn)} is resolving this toucan.`;
    return;
  }
  if (yourTurn && !selectedChoice && getTucanoToucanChoices(view).length > 1) {
    tucanoNoticeTitle.textContent = "Choose Toucan";
    tucanoNoticeBody.textContent = "Choose which toucan to resolve next.";
    return;
  }
  if (selectedChoice && selectedChoice.can_resolve === false) {
    tucanoNoticeBody.textContent = "This toucan has no legal target. Choose another toucan or skip it.";
    return;
  }
  if (active === "give") {
    tucanoNoticeBody.textContent = "Choose one of your face-up fruit, then choose a different player.";
  } else if (active === "steal") {
    tucanoNoticeBody.textContent = "Choose another player's face-up fruit to take it.";
  } else {
    tucanoNoticeBody.textContent = "Protect all of your face-up fruit.";
  }
}

function syncTucanoPileScrollButtons(cardScroller) {
  const cards = cardScroller.querySelector(".tucano-card-list");
  const leftArrow = cardScroller.querySelector(".tucano-pile-scroll-left");
  const rightArrow = cardScroller.querySelector(".tucano-pile-scroll-right");
  const overflow = window.matchMedia("(max-width: 600px)").matches && cards.scrollWidth > cardScroller.clientWidth + 1;
  cardScroller.classList.toggle("is-scrollable", overflow);
  leftArrow.disabled = !overflow || cards.scrollLeft <= 1;
  rightArrow.disabled = !overflow || cards.scrollLeft + cards.clientWidth >= cards.scrollWidth - 1;
}

function renderTucanoColumns(view) {
  if (!tucanoColumns) {
    return;
  }
  const scrollPositions = Array.from(tucanoColumns.querySelectorAll(".tucano-card-list"), (cards) => ({ left: cards.scrollLeft, top: cards.scrollTop }));
  tucanoColumns.innerHTML = "";
  tucanoColumns.classList.add("has-explanation");
  tucanoColumns.dataset.explainId = "tucanoColumns";
  (view.columns || []).forEach((column, index) => {
    const columnEl = document.createElement("div");
    columnEl.className = "tucano-column";
    const available = view.phase === "draft" && isTucanoActionAvailable("draft_column") && column.length;
    const selected = available && tucanoDraftSelection === index;
    columnEl.classList.toggle("is-available", available);
    columnEl.classList.toggle("is-selected", selected);
    columnEl.classList.add("has-explanation");
    columnEl.dataset.explainId = "tucanoColumns";
    columnEl.dataset.explainText = available ? `Choose pile ${index + 1}, then confirm to take its cards.` : "This pile cannot be taken right now.";
    columnEl.setAttribute("aria-label", `Pile ${index + 1}, ${column.length} ${column.length === 1 ? "card" : "cards"}`);
    if (available) {
      columnEl.setAttribute("role", "group");
      columnEl.tabIndex = 0;
    }
    const title = document.createElement("h4");
    title.className = "tucano-column-title";
    const number = document.createElement("span");
    number.textContent = `Pile ${index + 1}`;
    const count = document.createElement("span");
    count.className = "tucano-column-count";
    count.textContent = `${column.length} ${column.length === 1 ? "card" : "cards"}`;
    title.append(number, count);
    const cards = document.createElement("div");
    cards.className = "tucano-card-list";
    cards.tabIndex = 0;
    cards.setAttribute("role", "region");
    cards.setAttribute("aria-label", `Column ${index + 1} cards, scroll to inspect`);
    if (!column.length) {
      const empty = document.createElement("div");
      empty.className = "tucano-empty";
      empty.textContent = "No cards";
      cards.appendChild(empty);
    } else {
      column.forEach((card) => {
        cards.appendChild(renderTucanoCardFace(view, card));
      });
    }

    const cardScroller = document.createElement("div");
    cardScroller.className = "tucano-pile-card-scroller";
    const leftArrow = document.createElement("button");
    leftArrow.type = "button";
    leftArrow.className = "tucano-pile-scroll tucano-pile-scroll-left";
    leftArrow.dataset.tucanoControl = "scroll";
    leftArrow.textContent = "‹";
    leftArrow.setAttribute("aria-label", `Scroll pile ${index + 1} left`);
    const rightArrow = document.createElement("button");
    rightArrow.type = "button";
    rightArrow.className = "tucano-pile-scroll tucano-pile-scroll-right";
    rightArrow.dataset.tucanoControl = "scroll";
    rightArrow.textContent = "›";
    rightArrow.setAttribute("aria-label", `Scroll pile ${index + 1} right`);
    const syncScrollButtons = () => syncTucanoPileScrollButtons(cardScroller);
    const scrollPile = (direction) => {
      cards.scrollBy({ left: direction * Math.max(120, Math.floor(cards.clientWidth * 0.8)), behavior: "smooth" });
    };
    leftArrow.addEventListener("click", (event) => {
      event.stopPropagation();
      scrollPile(-1);
    });
    rightArrow.addEventListener("click", (event) => {
      event.stopPropagation();
      scrollPile(1);
    });
    cards.addEventListener("scroll", syncScrollButtons, { passive: true });
    cardScroller.append(leftArrow, cards, rightArrow);

    columnEl.append(title, cardScroller);
    if (selected) {
      const confirmation = document.createElement("div");
      confirmation.className = "tucano-column-confirm";
      confirmation.dataset.tucanoControl = "confirm";
      const prompt = document.createElement("span");
      prompt.textContent = "Take this pile?";
      const confirm = document.createElement("button");
      confirm.type = "button";
      confirm.className = "tucano-column-confirm-btn action-allowed";
      confirm.textContent = "Take";
      confirm.setAttribute("aria-label", `Confirm taking pile ${index + 1}`);
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "tucano-column-cancel-btn";
      cancel.textContent = "Cancel";
      cancel.setAttribute("aria-label", `Cancel taking pile ${index + 1}`);
      confirm.addEventListener("click", (event) => {
        event.stopPropagation();
        confirm.disabled = true;
        cancel.disabled = true;
        sendAction({ type: "draft_column", column: index });
      });
      cancel.addEventListener("click", (event) => {
        event.stopPropagation();
        tucanoDraftSelection = null;
        renderTucanoColumns(view);
      });
      confirmation.append(prompt, confirm, cancel);
      columnEl.appendChild(confirmation);
    }
    const chooseColumn = () => {
      if (!available || tucanoDraftSelection === index) {
        return;
      }
      tucanoDraftSelection = index;
      renderTucanoColumns(view);
    };
    columnEl.addEventListener("click", (event) => {
      if (event.target.closest("button, a, input, select, summary")) {
        return;
      }
      chooseColumn();
    });
    columnEl.addEventListener("keydown", (event) => {
      if ((event.key === "Enter" || event.key === " ") && !event.target.closest("button, a, input, select, summary")) {
        event.preventDefault();
        chooseColumn();
      }
    });
    tucanoColumns.appendChild(columnEl);
    syncScrollButtons();
    const scrollPosition = scrollPositions[index];
    if (scrollPosition) {
      cards.scrollLeft = scrollPosition.left;
      cards.scrollTop = scrollPosition.top;
      syncScrollButtons();
    }
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(syncScrollButtons);
    }
  });
}

function renderTucanoFruitStack(view, player, fruit, count) {
  const activeChoice = getTucanoSelectedToucan(view);
  const activeToucan = activeChoice ? activeChoice.toucan : null;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "tucano-fruit-card tucano-fruit-chip has-explanation";
  const info = tucanoCardInfo(view, { type: "fruit", fruit });
  const icon = document.createElement("span");
  icon.className = "tucano-fruit-icon";
  icon.textContent = info.icon;
  icon.setAttribute("aria-hidden", "true");
  const name = document.createElement("span");
  name.className = "tucano-fruit-card-name";
  name.textContent = info.title;
  const quantity = document.createElement("strong");
  quantity.className = "tucano-fruit-card-count";
  quantity.textContent = `×${count}`;
  const effect = renderTucanoCardEffect(view.fruit_defs && view.fruit_defs[fruit], info.effect);
  effect.classList.add("tucano-fruit-card-effect");
  button.append(icon, name, quantity, effect);
  const description = `${info.icon} ${info.title} ×${count}: ${info.effect || "Wild at end"}`;
  button.setAttribute("aria-label", description);
  button.dataset.explainTitle = description;
  button.dataset.explainText = `${description}. Face-up fruit can be given or stolen; protected fruit cannot.`;
  button.dataset.tucanoTip = button.dataset.explainText;
  const isSelf = player.player_id === view.you;
  let selectable = false;
  if (view.phase === "toucan" && activeChoice && activeChoice.can_resolve !== false && activeToucan === "give" && isSelf && isTucanoActionAvailable("resolve_toucan")) {
    selectable = true;
  }
  if (view.phase === "toucan" && activeChoice && activeChoice.can_resolve !== false && activeToucan === "steal" && !isSelf && isTucanoActionAvailable("resolve_toucan")) {
    selectable = true;
  }
  button.disabled = !selectable;
  if (selectable) {
    button.classList.add("action-allowed");
  }
  const selected = !!(tucanoSelection && tucanoSelection.fruit === fruit && isSelf);
  button.setAttribute("aria-pressed", String(selected));
  if (selected) {
    button.classList.add("selected");
  }
  button.addEventListener("click", () => {
    if (button.disabled) {
      return;
    }
    if (activeToucan === "give") {
      tucanoSelection = selected ? null : { fruit };
      updateTucanoSelectionLabel();
      renderTucanoPlayers(view);
      return;
    }
    sendAction({ type: "resolve_toucan", toucan_index: activeChoice.index, fruit, target_player: player.player_id });
  });
  return button;
}

function tucanoScoreRowText(view, fruit, count, row) {
  const spec = view && view.fruit_defs ? view.fruit_defs[fruit] : null;
  const label = tucanoFruitLabel(view, fruit);
  if (row) {
    return `${label} ×${row.count}: ${row.points}`;
  }
  if (!spec) {
    return `${label} ×${count}: ?`;
  }
  if (spec.majority) {
    return `${label} ×${count}: majority`;
  }
  const table = spec.score || {};
  const keys = Object.keys(table).map((key) => Number.parseInt(key, 10)).filter((key) => Number.isInteger(key));
  const capped = Math.min(count, Math.max(...keys));
  const points = table[capped];
  return `${label} ×${count}: ${points}`;
}

function renderTucanoScoreBreakdown(view, player) {
  const details = document.createElement("details");
  details.className = "tucano-score-details";
  details.open = view.game_over || tucanoOpenScores.has(player.player_id);
  details.addEventListener("toggle", () => {
    if (!details.isConnected) {
      return;
    }
    if (details.open) {
      tucanoOpenScores.add(player.player_id);
    } else {
      tucanoOpenScores.delete(player.player_id);
    }
  });
  const breakdown = document.createElement("div");
  breakdown.className = "tucano-score-breakdown";

  const title = document.createElement("summary");
  title.className = "has-explanation";
  title.dataset.explainId = "tucanoScores";
  title.textContent = player.score == null ? "Scores" : `Scores · ${player.score} pts`;
  details.append(title, breakdown);

  const rows = player.score_breakdown || null;
  const counts = player.score_counts || player.face_up || {};
  const entries = Object.entries(rows || counts).filter(([, value]) => {
    if (rows) {
      return value && (value.count || value.points);
    }
    return Number(value) > 0;
  });

  if (!entries.length) {
    const empty = document.createElement("div");
    empty.className = "tucano-empty";
    empty.textContent = player.score == null ? "No visible scoring fruit." : "No scoring fruit.";
    breakdown.appendChild(empty);
  } else {
    entries.forEach(([fruit, value]) => {
      const item = document.createElement("div");
      item.className = "tucano-score-row";
      item.textContent = rows ? tucanoScoreRowText(view, fruit, value.count || 0, value) : tucanoScoreRowText(view, fruit, Number(value), null);
      breakdown.appendChild(item);
    });
  }

  if (player.protected_count && player.score == null) {
    const protectedRow = document.createElement("div");
    protectedRow.className = "tucano-score-row";
    protectedRow.textContent = `🛡️ ${player.protected_count}: hidden until final`;
    breakdown.appendChild(protectedRow);
  }

  const jokerAssignment = Object.entries(player.joker_assignment || {})
    .map(([fruit, count]) => `${tucanoFruitLabel(view, fruit)} ×${count}`)
    .join(", ");
  if (jokerAssignment) {
    const joker = document.createElement("div");
    joker.className = "tucano-score-row";
    joker.textContent = `🌈 ${jokerAssignment}`;
    breakdown.appendChild(joker);
  } else if (player.jokers && player.score == null) {
    const joker = document.createElement("div");
    joker.className = "tucano-score-row";
    joker.textContent = `🌈 ${player.jokers}: wild at end`;
    breakdown.appendChild(joker);
  }

  return details;
}

function renderTucanoPlayers(view) {
  if (!tucanoPlayers) {
    return;
  }
  const scrollPositions = new Map(Array.from(tucanoPlayers.children, (card) => [card.dataset.playerId, card.querySelector(".tucano-fruit-grid").scrollLeft]));
  tucanoPlayers.innerHTML = "";
  tucanoPlayers.classList.add("has-explanation");
  tucanoPlayers.dataset.explainId = "tucanoPlayers";
  const players = [...(view.players || [])].sort((first, second) => Number(second.player_id === view.you) - Number(first.player_id === view.you));
  players.forEach((player) => {
    const card = document.createElement("div");
    card.className = "tucano-player-card";
    card.dataset.playerId = player.player_id;
    if (player.player_id === view.you) {
      card.classList.add("self");
    }
    if (player.player_id === view.current_turn) {
      card.classList.add("current");
    }

    const header = document.createElement("div");
    header.className = "tucano-player-header";
    const name = document.createElement("div");
    name.className = "tucano-player-heading";
    const nameText = document.createElement("strong");
    nameText.className = "tucano-player-name";
    nameText.textContent = player.name || player.player_id || "-";
    const badges = document.createElement("div");
    badges.className = "tucano-player-badges";
    if (player.player_id === view.you) {
      const badge = document.createElement("span");
      badge.textContent = "You";
      badge.className = "has-explanation";
      badge.dataset.tucanoTip = "You: this is your fruit collection.";
      badge.dataset.explainText = badge.dataset.tucanoTip;
      badges.appendChild(badge);
    }
    if (player.player_id === view.current_turn && !view.game_over) {
      const badge = document.createElement("span");
      badge.textContent = "Turn";
      badge.className = "has-explanation";
      badge.dataset.tucanoTip = "Turn: this player is acting now.";
      badge.dataset.explainText = badge.dataset.tucanoTip;
      badges.appendChild(badge);
    }
    name.append(nameText, badges);
    const meta = document.createElement("div");
    meta.className = "tucano-player-meta";
    [
      [`🌈 ${player.jokers || 0} wild`, "Jokers (🌈) become the highest-scoring fruit at the end."],
      [`🛡️ ${player.protected_count || 0} protected`, "Protected fruit (🛡️) scores at the end and cannot be given or stolen."],
    ].forEach(([label, description]) => {
      const stat = document.createElement("span");
      stat.className = "has-explanation";
      stat.textContent = label;
      stat.dataset.tucanoTip = description;
      stat.dataset.explainText = description;
      meta.appendChild(stat);
    });
    header.append(name, meta);

    const fruits = document.createElement("div");
    fruits.className = "tucano-fruit-grid";
    const entries = Object.entries(player.face_up || {}).filter(([, count]) => count > 0);
    if (!entries.length) {
      const empty = document.createElement("div");
      empty.className = "tucano-empty";
      empty.textContent = "No face-up fruit.";
      fruits.appendChild(empty);
    } else {
      entries.forEach(([fruit, count]) => {
        fruits.appendChild(renderTucanoFruitStack(view, player, fruit, count));
      });
    }

    const activeChoice = getTucanoSelectedToucan(view);
    if (view.phase === "toucan" && activeChoice && activeChoice.toucan === "give" && isTucanoActionAvailable("resolve_toucan") && player.player_id !== view.you && tucanoSelection && tucanoSelection.fruit) {
      const giveTarget = document.createElement("button");
      giveTarget.type = "button";
      giveTarget.className = "tucano-target-btn action-allowed has-explanation";
      giveTarget.dataset.explainText = "Give one card of your selected fruit to this player.";
      giveTarget.textContent = `🎁 Give ${tucanoFruitLabel(view, tucanoSelection.fruit)} to ${player.name || player.player_id}`;
      giveTarget.addEventListener("click", () => {
        sendAction({ type: "resolve_toucan", toucan_index: activeChoice.index, fruit: tucanoSelection.fruit, target_player: player.player_id });
      });
      card.append(header, fruits, giveTarget);
    } else {
      card.append(header, fruits);
    }

    card.appendChild(renderTucanoScoreBreakdown(view, player));

    tucanoPlayers.appendChild(card);
    fruits.scrollLeft = scrollPositions.get(player.player_id) || 0;
  });
}

function formatTucanoWinner(view) {
  const winners = Array.isArray(view.winner) ? view.winner : view.winner ? [view.winner] : [];
  if (!winners.length) {
    return "-";
  }
  return winners.map((pid) => findPlayerName(view, pid)).join(", ");
}

function renderTucanoGameState(data) {
  const view = data.view;
  hideTucanoTooltip();
  clearTucanoSelection();
  currentTucanoView = view;
  tucanoDraftSelection = null;
  // A server update follows every resolved effect, so the next effect must be
  // selected afresh. A single remaining toucan is selected implicitly.
  const choices = getTucanoToucanChoices(view);
  tucanoToucanSelection = choices.length === 1 ? choices[0].index : null;
  if (tucanoRoot) {
    tucanoRoot.dataset.phase = view.phase || "draft";
  }
  if (currentGameType !== "tucano") {
    currentGameType = "tucano";
    setGamePanelVisibility("tucano");
  }
  if (tucanoPhaseLabel) {
    tucanoPhaseLabel.textContent = view.game_over ? "Finished" : view.phase === "toucan" ? "🪶 Toucan" : "🍃 Draft";
  }
  if (tucanoTurnLabel) {
    tucanoTurnLabel.textContent = view.game_over ? "—" : view.current_turn === view.you ? "You" : findPlayerName(view, view.current_turn) || "-";
    tucanoTurnLabel.parentElement.dataset.tucanoTip = `Turn: ${tucanoTurnLabel.textContent}`;
  }
  if (tucanoDeckLabel) {
    tucanoDeckLabel.textContent = view.deck_count ?? "-";
  }
  if (tucanoWinnerLabel) {
    tucanoWinnerLabel.textContent = `🏆 Winner: ${formatTucanoWinner(view)}`;
    tucanoWinnerLabel.classList.toggle("hidden", !view.game_over);
  }
  if (tucanoMarket) {
    tucanoMarket.classList.toggle("hidden", view.game_over);
  }
  renderTucanoNotice(view);
  renderTucanoColumns(view);
  renderTucanoPlayers(view);
  logGameEvents(data);
  updateTucanoSelectionLabel();
  updateTucanoActionButtons();
}

function hideTucanoTooltip() {
  window.clearTimeout(tucanoTooltipTimer);
  if (!tucanoTooltip) {
    return;
  }
  if (typeof tucanoTooltip.hidePopover === "function" && tucanoTooltip.matches(":popover-open")) {
    tucanoTooltip.hidePopover();
  }
  tucanoTooltip.classList.add("hidden");
}

function showTucanoTooltip(element) {
  if (!tucanoTooltip || !element.dataset.tucanoTip) {
    return;
  }
  hideTucanoTooltip();
  tucanoTooltip.textContent = element.dataset.tucanoTip;
  tucanoTooltip.classList.remove("hidden");
  if (typeof tucanoTooltip.showPopover === "function") {
    tucanoTooltip.showPopover();
  }
  const anchor = element.getBoundingClientRect();
  const tooltip = tucanoTooltip.getBoundingClientRect();
  const left = Math.max(12, Math.min(anchor.left, window.innerWidth - tooltip.width - 12));
  const top = anchor.top - tooltip.height - 6;
  tucanoTooltip.style.left = `${left}px`;
  tucanoTooltip.style.top = `${Math.max(12, Math.min(top >= 12 ? top : anchor.bottom + 6, window.innerHeight - tooltip.height - 12))}px`;
  tucanoTooltipTimer = window.setTimeout(hideTucanoTooltip, 3000);
}

function getTucanoTooltipTarget(target) {
  if (tucanoExplainMode || target.closest(".modal, summary, button:not(:disabled), .tucano-column.is-available")) {
    return null;
  }
  return target.closest("#tucanoPanel [data-tucano-tip]");
}

function showTucanoHelp() {
  if (!tucanoHelpModal || !tucanoHelpContent) {
    return;
  }
  tucanoHelpContent.innerHTML = TUCANO_HELP_HTML;
  const reference = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "Fruit scoring reference";
  const fruits = document.createElement("div");
  fruits.className = "tucano-help-fruits";
  Object.entries(currentTucanoView ? currentTucanoView.fruit_defs || {} : {}).forEach(([fruit, spec]) => {
    const row = document.createElement("p");
    row.textContent = `${tucanoFruitLabel(currentTucanoView, fruit)} — ${tucanoScoreEffect(spec)}`;
    fruits.appendChild(row);
  });
  reference.append(summary, fruits);
  tucanoHelpContent.appendChild(reference);
  const chineseReference = reference.cloneNode(true);
  chineseReference.querySelector("summary").textContent = "水果完整计分表";
  chineseReference.querySelectorAll(".tucano-help-fruits p").forEach((row) => {
    row.textContent = row.textContent.replace("Most +", "独占最多时每张 +").replace("/card · else -", " 分，否则每张 −").replace("/card", " 分");
  });
  const chineseHeading = document.createElement("h3");
  chineseHeading.textContent = "本局水果参考";
  exitTucanoExplainMode();
  hideTucanoTooltip();
  window.obgOpenGameHelp("tucano", {
    en: tucanoHelpContent.innerHTML,
    references: { zh: chineseHeading.outerHTML + chineseReference.outerHTML }
  });
}

function openTucanoModal(modal) {
  hideTucanoTooltip();
  tucanoModalTrigger = document.activeElement;
  setModalVisible(modal, true);
  const closeButton = modal.querySelector("button");
  if (closeButton) {
    closeButton.focus({ preventScroll: true });
  }
}

function closeTucanoModal(modal) {
  if (!modal || modal.classList.contains("hidden")) {
    return;
  }
  setModalVisible(modal, false);
  if (tucanoModalTrigger && tucanoModalTrigger.isConnected) {
    tucanoModalTrigger.focus({ preventScroll: true });
  }
  tucanoModalTrigger = null;
}

function exitTucanoExplainMode() {
  tucanoExplainMode = false;
  document.body.classList.remove("tucano-explain-mode");
  if (tucanoExplainBtn) {
    tucanoExplainBtn.classList.remove("active");
    tucanoExplainBtn.setAttribute("aria-pressed", "false");
  }
}

function showTucanoExplanation(element) {
  if (!tucanoExplainModal || !tucanoExplainContent) {
    return;
  }
  const explainId = element.dataset.explainId || element.id;
  const title = document.getElementById("tucanoExplainTitle");
  if (title) {
    title.textContent = element.dataset.explainTitle || "Tucano Explain";
  }
  const paragraph = document.createElement("p");
  paragraph.textContent = element.dataset.explainText || TUCANO_EXPLAIN[explainId] || "No explanation available.";
  tucanoExplainContent.replaceChildren(paragraph);
  openTucanoModal(tucanoExplainModal);
}

if (tucanoFlipBtn) {
  tucanoFlipBtn.classList.add("has-explanation");
  tucanoFlipBtn.dataset.explainId = "tucanoFlipBtn";
  tucanoFlipBtn.addEventListener("click", () => {
    const choice = getTucanoSelectedToucan(currentTucanoView);
    if (choice && isTucanoActionAvailable("resolve_toucan") && choice.toucan === "flip") {
      sendAction({ type: "resolve_toucan", toucan_index: choice.index });
    }
  });
}

if (tucanoSkipBtn) {
  tucanoSkipBtn.classList.add("has-explanation");
  tucanoSkipBtn.dataset.explainId = "tucanoSkipBtn";
  tucanoSkipBtn.addEventListener("click", () => {
    const choice = getTucanoSelectedToucan(currentTucanoView);
    if (choice && (isTucanoActionAvailable("skip_toucan") || isTucanoActionAvailable("resolve_toucan")) && choice.can_resolve === false) {
      sendAction({ type: "skip_toucan", toucan_index: choice.index });
    }
  });
}

if (tucanoHelpBtn) {
  tucanoHelpBtn.addEventListener("click", showTucanoHelp);
}

if (tucanoHelpModalCloseBtn) {
  tucanoHelpModalCloseBtn.addEventListener("click", () => closeTucanoModal(tucanoHelpModal));
}

if (tucanoExplainBtn) {
  tucanoExplainBtn.addEventListener("click", () => {
    tucanoExplainMode = !tucanoExplainMode;
    document.body.classList.toggle("tucano-explain-mode", tucanoExplainMode);
    tucanoExplainBtn.classList.toggle("active", tucanoExplainMode);
    tucanoExplainBtn.setAttribute("aria-pressed", String(tucanoExplainMode));
  });
}

if (tucanoExplainModalCloseBtn) {
  tucanoExplainModalCloseBtn.addEventListener("click", () => closeTucanoModal(tucanoExplainModal));
}

[tucanoHelpModal, tucanoExplainModal].forEach((modal) => {
  if (modal) {
    modal.addEventListener("click", (event) => {
      if (event.target === modal) {
        closeTucanoModal(modal);
      }
    });
  }
});

function isTucanoExplainControl(target) {
  return !!target.closest("#tucanoHelpBtn, #tucanoExplainBtn, .modal");
}

// Capture pointer events so disabled buttons can be inspected too. The following
// click is swallowed even after opening the explanation exits Explain mode.
document.addEventListener("pointerdown", (event) => {
  tucanoExplainClickPending = false;
  if (currentGameType !== "tucano") {
    return;
  }
  tucanoPointerStart = event.target.closest("#tucanoPanel") ? { pointerId: event.pointerId, x: event.clientX, y: event.clientY, moved: false, explainTarget: null } : null;
  hideTucanoTooltip();
  if (!tucanoExplainMode || isTucanoExplainControl(event.target)) {
    return;
  }
  const explainable = document.elementsFromPoint(event.clientX, event.clientY)
    .map((element) => element.closest("#tucanoPanel .has-explanation"))
    .find(Boolean);
  if (!explainable && !event.target.closest("button, summary, a, input, select")) {
    return;
  }
  if (event.pointerType !== "mouse") {
    if (tucanoPointerStart) {
      tucanoPointerStart.explainTarget = explainable;
    }
    return;
  }
  event.preventDefault();
  event.stopImmediatePropagation();
  tucanoExplainClickPending = true;
  if (explainable) {
    showTucanoExplanation(explainable);
    exitTucanoExplainMode();
  }
}, true);

document.addEventListener("click", (event) => {
  if (currentGameType !== "tucano") {
    return;
  }
  if (tucanoPointerStart && tucanoPointerStart.moved && event.detail !== 0 && event.target.closest("#tucanoPanel")) {
    tucanoPointerStart = null;
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  if (tucanoExplainClickPending) {
    tucanoExplainClickPending = false;
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  if (!tucanoExplainMode || isTucanoExplainControl(event.target)) {
    return;
  }
  event.preventDefault();
  event.stopImmediatePropagation();
  const explainable = event.target.closest("#tucanoPanel .has-explanation");
  if (explainable) {
    showTucanoExplanation(explainable);
    exitTucanoExplainMode();
  }
}, true);

document.addEventListener("click", (event) => {
  if (currentGameType !== "tucano" || tucanoExplainMode) {
    return;
  }
  const insideTucano = event.target.closest("#tucanoPanel");
  const onSelectable = event.target.closest("button, summary, .modal");
  if (insideTucano && !onSelectable && !event.target.closest(".tucano-column") && tucanoDraftSelection !== null) {
    tucanoDraftSelection = null;
    renderTucanoColumns(currentTucanoView);
  }
  if (insideTucano && !onSelectable && tucanoSelection) {
    clearTucanoSelection();
    if (currentTucanoView) {
      renderTucanoPlayers(currentTucanoView);
    }
  }
});

document.addEventListener("keydown", (event) => {
  if (currentGameType !== "tucano") {
    return;
  }
  const modal = [tucanoHelpModal, tucanoExplainModal].find((element) => element && !element.classList.contains("hidden"));
  if (modal && event.key === "Tab") {
    const controls = Array.from(modal.querySelectorAll("button, summary, a[href], [tabindex='0']"));
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
  if (event.key !== "Escape") {
    return;
  }
  tucanoExplainClickPending = false;
  if (modal) {
    closeTucanoModal(modal);
    return;
  }
  if (tucanoExplainMode) {
    exitTucanoExplainMode();
  }
  if (tucanoSelection) {
    clearTucanoSelection();
    if (currentTucanoView) {
      renderTucanoPlayers(currentTucanoView);
    }
  }
  if (tucanoDraftSelection !== null) {
    tucanoDraftSelection = null;
    renderTucanoColumns(currentTucanoView);
  }
  hideTucanoTooltip();
});

if (tucanoRoot) {
  document.addEventListener("pointermove", (event) => {
    if (tucanoPointerStart && tucanoPointerStart.pointerId === event.pointerId && Math.hypot(event.clientX - tucanoPointerStart.x, event.clientY - tucanoPointerStart.y) > 8) {
      tucanoPointerStart.moved = true;
    }
  }, { passive: true });
  document.addEventListener("pointercancel", (event) => {
    if (tucanoPointerStart && tucanoPointerStart.pointerId === event.pointerId) {
      tucanoPointerStart.moved = true;
    }
  }, { passive: true });
  tucanoRoot.addEventListener("click", (event) => {
    tucanoPointerStart = null;
    const target = getTucanoTooltipTarget(event.target);
    if (target) {
      showTucanoTooltip(target);
    }
  }, true);
  tucanoRoot.addEventListener("pointerover", (event) => {
    if (event.pointerType === "mouse") {
      const target = getTucanoTooltipTarget(event.target);
      if (target) {
        showTucanoTooltip(target);
      }
    }
  });
  tucanoRoot.addEventListener("pointerout", (event) => {
    const target = event.target.closest("[data-tucano-tip]");
    if (event.pointerType === "mouse" && target && !target.contains(event.relatedTarget)) {
      hideTucanoTooltip();
    }
  });
  document.addEventListener("pointerup", (event) => {
    if (currentGameType !== "tucano" || event.pointerType === "mouse" || (tucanoPointerStart && tucanoPointerStart.moved)) {
      return;
    }
    if (tucanoExplainMode) {
      if (tucanoPointerStart && tucanoPointerStart.pointerId === event.pointerId && tucanoPointerStart.explainTarget) {
        event.preventDefault();
        event.stopImmediatePropagation();
        tucanoExplainClickPending = true;
        showTucanoExplanation(tucanoPointerStart.explainTarget);
        exitTucanoExplainMode();
      }
      return;
    }
    const target = getTucanoTooltipTarget(event.target);
    if (target && target.closest("button:disabled")) {
      showTucanoTooltip(target);
    }
  }, true);
  document.addEventListener("scroll", hideTucanoTooltip, { capture: true, passive: true });
  window.addEventListener("resize", () => {
    hideTucanoTooltip();
    tucanoRoot.querySelectorAll(".tucano-pile-card-scroller").forEach(syncTucanoPileScrollButtons);
  });
}
