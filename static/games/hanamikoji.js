(function () {
  "use strict";

  const ACTIONS = ["secret", "tradeoff", "gift", "competition"];
  const ACTION_INFO = {
    secret: { need: 1, en: "Secret" },
    tradeoff: { need: 2, en: "Trade-off" },
    gift: { need: 3, en: "Gift" },
    competition: { need: 4, en: "Competition" }
  };
  const GEISHA_INFO = [
    { id: "flute", charm: 2, color: "#7b5ea7", en: "Flute", zh: "笛" },
    { id: "fan", charm: 2, color: "#c8453c", en: "Fan", zh: "扇子" },
    { id: "scroll", charm: 2, color: "#b8860b", en: "Scroll", zh: "画轴" },
    { id: "strings", charm: 3, color: "#d9772b", en: "Strings", zh: "琴" },
    { id: "umbrella", charm: 3, color: "#3b74b8", en: "Umbrella", zh: "伞" },
    { id: "tea", charm: 4, color: "#4f8a5b", en: "Tea", zh: "茶碗" },
    { id: "flowers", charm: 5, color: "#d0609a", en: "Flowers", zh: "花" }
  ];
  // Original vector drawings keep the seven items readable on every system.
  const ICONS = {
    flute: '<svg viewBox="0 0 48 48"><g transform="rotate(-38 24 24)"><rect x="3" y="20" width="42" height="8" rx="4" fill="currentColor"/><rect x="8" y="20" width="3" height="8" fill="#fff" opacity=".6"/><rect x="37" y="20" width="3" height="8" fill="#fff" opacity=".6"/><circle cx="17" cy="24" r="1.9" fill="#fff"/><circle cx="24" cy="24" r="1.9" fill="#fff"/><circle cx="31" cy="24" r="1.9" fill="#fff"/></g></svg>',
    fan: '<svg viewBox="0 0 48 48"><path d="M24 42 5 20A23 23 0 0 1 43 20Z" fill="currentColor"/><path d="M24 42 13 13M24 42V9M24 42 35 13" stroke="#fff" stroke-width="1.6" opacity=".75" fill="none"/><circle cx="24" cy="42" r="2.8" fill="currentColor"/></svg>',
    scroll: '<svg viewBox="0 0 48 48"><rect x="12" y="8" width="24" height="32" fill="currentColor"/><rect x="7" y="5" width="34" height="6" rx="3" fill="currentColor"/><rect x="7" y="37" width="34" height="6" rx="3" fill="currentColor"/><path d="M17 17h14M17 23h14M17 29h9" stroke="#fff" stroke-width="2" opacity=".85"/></svg>',
    strings: '<svg viewBox="0 0 48 48"><rect x="4" y="17" width="40" height="14" rx="4" fill="currentColor"/><path d="M9 21h30M9 24h30M9 27h30" stroke="#fff" stroke-width="1.1" opacity=".85"/><path d="M14 17v14M34 17v14" stroke="#000" stroke-opacity=".28" stroke-width="2"/></svg>',
    umbrella: '<svg viewBox="0 0 48 48"><path d="M4 25a20 19 0 0 1 40 0z" fill="currentColor"/><path d="M24 6v33a4 4 0 0 1-8 0" stroke="currentColor" stroke-width="3" fill="none"/><path d="M24 25 13 9M24 25l11-16" stroke="#fff" stroke-width="1.4" opacity=".75"/></svg>',
    tea: '<svg viewBox="0 0 48 48"><path d="M7 22h34a17 15 0 0 1-34 0z" fill="currentColor"/><rect x="15" y="37" width="18" height="4" rx="2" fill="currentColor"/><path d="M17 16c-2-3 2-5 0-8M24 16c-2-3 2-5 0-8M31 16c-2-3 2-5 0-8" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg>',
    flowers: '<svg viewBox="0 0 48 48"><g fill="currentColor"><circle cx="24" cy="13" r="8.5"/><circle cx="35" cy="21" r="8.5"/><circle cx="31" cy="34" r="8.5"/><circle cx="17" cy="34" r="8.5"/><circle cx="13" cy="21" r="8.5"/></g><circle cx="24" cy="24" r="5" fill="#fff" opacity=".9"/></svg>'
  };

  function init() {
    const byId = (suffix) => document.getElementById(`hanamikoji${suffix}`);
    const panel = byId("Panel");
    if (!panel || panel.dataset.hmReady) return;
    panel.dataset.hmReady = "true";
    let view = null;
    let activeRoom = null;
    let selected = [];
    let pending = null;
    let pick = null;
    let inFlight = false;
    let flashText = null;
    let lastPhase = null;
    let flashTimer = null;
    let requestTimer = null;
    let tooltipTimer = null;
    let gesture = null;
    let suppressClick = false;
    const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
    const icon = (kind) => `<span class="hm-icon" aria-hidden="true">${ICONS[kind] || ""}</span>`;
    byId("LobbyArt").innerHTML = GEISHA_INFO.map((entry) => `<span class="hm-icon" style="--hm-color:${entry.color}">${ICONS[entry.id]}</span>`).join("");

    const geishaRows = GEISHA_INFO.map((entry) => `<tr><th><span class="hm-cell-name"><span class="hm-icon" style="--hm-color:${entry.color}">${ICONS[entry.id]}</span>${entry.en}（${entry.zh}）</span></th><td>${entry.charm}</td><td>${entry.charm}</td></tr>`).join("");
    const HANAMIKOJI_HELP = {
      gameId: "hanamikoji",
      title: { zh: "花见小路", en: "Hanamikoji" },
      basic: {
        win: {
          zh: "赢得 4 位艺伎的欢心，或累计 11 点以上魅力值，计分时立即获胜。",
          en: "Win the favor of 4 geishas, or reach 11 or more charm points, to win as soon as a round is scored."
        },
        turn: {
          zh: "每回合先抽 1 张牌，再执行一个自己本轮还没用过的行动。",
          en: "Each turn you draw 1 card and then use one action you have not used yet this round."
        },
        key: {
          zh: "你决定摆出哪些牌，但赠礼和竞争里由对手决定拿走哪一份，所以要摆出对手怎么选都对你有利的牌。",
          en: "You decide which cards to offer, but your opponent decides which share to take from a Gift or Competition, so build offers that favor you whichever way they choose."
        }
      },
      sections: [
        {
          id: "round",
          label: { zh: "一轮的流程", en: "A round" },
          html: {
            zh: "<h3>发牌</h3><p>洗匀 21 张道具牌，随机移除 1 张且双方都看不到。每人发 6 张手牌，剩下的 8 张是道具牌堆。</p><h3>行动</h3><p>从起始玩家开始轮流行动，每人 4 个回合。每个回合先从牌堆抽 1 张牌，再执行一个自己本轮还没用过的行动。双方都用完 4 个行动后进入计分。</p><h3>计分与更新</h3><p>双方翻开各自的密谈牌并放到对应艺伎面前。然后逐位比较两侧的道具牌张数，多的一方赢得这位艺伎的欢心，欢心标记移到那一侧。平手或两侧都没有牌时标记不动。</p><p>计分后如果没人达成胜利条件，就收回全部道具牌开始下一轮。欢心标记留在原位，行动标记翻回可用，由另一位玩家先手。</p>",
            en: "<h3>Deal</h3><p>Shuffle the 21 item cards and remove 1 unseen by either player. Deal 6 cards to each player and stack the remaining 8 as the item deck.</p><h3>Actions</h3><p>Starting with the start player, players alternate for four turns each. Every turn begins by drawing 1 card from the deck and continues with one action that has not been used yet this round. Scoring follows once both players have used all four actions.</p><h3>Scoring and update</h3><p>Both players reveal their secret card and place it beside the matching geisha. Then compare the number of item cards on each side of every geisha. The side with more cards wins her favor and the marker moves there. A tie, or no cards on either side, leaves the marker where it is.</p><p>If nobody has reached a winning condition, collect every item card and start the next round. The favor markers stay in place, the action markers flip back and the other player starts.</p>"
          }
        },
        {
          id: "actions",
          label: { zh: "四个行动", en: "The four actions" },
          html: {
            zh: "<table><thead><tr><th>行动</th><th>选几张</th><th>效果</th></tr></thead><tbody><tr><th>密谈 Secret</th><td>1</td><td>面朝下放在密谈标记下，计分时翻开并计入自己这一侧。只有持有者能看。</td></tr><tr><th>交易 Trade-off</th><td>2</td><td>面朝下放在交易标记下，本轮不计分。只有持有者能看。</td></tr><tr><th>赠礼 Gift</th><td>3</td><td>正面朝上展示，对手拿走 1 张放到自己一侧，其余 2 张归你。</td></tr><tr><th>竞争 Competition</th><td>4</td><td>正面朝上分成两组各 2 张，对手拿走一组放到自己一侧，另一组归你。</td></tr></tbody></table><p>四个行动每轮每人各用一次，顺序自选。操作时先点选手牌，再点对应的行动标记，然后在手牌区确认。竞争还要先点两张牌作为第一组。</p>",
            en: "<table><thead><tr><th>Action</th><th>Cards</th><th>Effect</th></tr></thead><tbody><tr><th>Secret</th><td>1</td><td>Place it face down under the Secret marker. It is revealed at scoring and counts for your side. Only its owner may look at it.</td></tr><tr><th>Trade-off</th><td>2</td><td>Place them face down under the Trade-off marker. They score nothing this round. Only their owner may look at them.</td></tr><tr><th>Gift</th><td>3</td><td>Offer them face up. Your opponent takes 1 for their side and you keep the other 2.</td></tr><tr><th>Competition</th><td>4</td><td>Split them face up into two pairs. Your opponent takes one pair for their side and you keep the other.</td></tr></tbody></table><p>Each player uses every action once per round, in any order. To play, tap cards in your hand, tap the matching action marker and confirm in the hand area. Competition also asks you to tap two cards as the first pair.</p>"
          }
        },
        {
          id: "geishas",
          label: { zh: "艺伎与道具", en: "Geishas and items" },
          html: {
            zh: `<p>七位艺伎各有一样擅长的道具和固定的魅力值，牌堆里对应道具的张数正好等于她的魅力值。结算时比较的是两侧的张数，不是牌面数字。</p><table><thead><tr><th>艺伎</th><th>魅力值</th><th>道具牌张数</th></tr></thead><tbody>${geishaRows}</tbody></table><p>桌面从左到右按魅力值从小到大排列。每位艺伎的欢心标记停在上沿、中间或下沿，表示她现在属于对手、无人或你。</p>`,
            en: `<p>Each of the seven geishas has one item and a fixed charm value, and the deck holds exactly as many cards of that item as her charm value. Scoring compares the number of cards on each side, never the numbers printed on them.</p><table><thead><tr><th>Geisha</th><th>Charm</th><th>Item cards</th></tr></thead><tbody>${geishaRows}</tbody></table><p>The row runs from the lowest charm value on the left to the highest on the right. A favor marker sits on the top edge, the middle or the bottom edge to show whether the opponent, nobody or you holds that favor.</p>`
          }
        },
        {
          id: "winning",
          label: { zh: "胜利与终局", en: "Winning" },
          html: {
            zh: "<h3>两种胜利条件</h3><p>赢得 4 位艺伎的欢心，或者累计 11 点以上魅力值。计分时只要有一方达成，游戏立即结束。</p><h3>两方同时达成时</h3><p>一方赢得 4 位艺伎而另一方达到 11 点以上时，11 点的一方获胜。</p><h3>平手保住欢心</h3><p>平手时欢心标记不动，所以已经拿到的欢心只要每轮守住平手就能一直保有。跨轮时这一点比单轮的张数更重要。</p><h3>机器人</h3><p>机器人只使用和真人相同的信息，不会偷看你的手牌、密谈牌或交易牌。它会按当前局面估算每个行动的结果，再决定出牌。</p>",
            en: "<h3>Two ways to win</h3><p>Hold the favor of 4 geishas, or reach 11 or more charm points. The game ends at scoring as soon as either player gets there.</p><h3>When both players get there</h3><p>If one player holds 4 geishas while the other reaches 11 or more charm points, the player with 11 or more charm wins.</p><h3>Ties keep a favor</h3><p>A tie leaves the marker where it is, so a favor you already hold stays yours as long as you keep the count level. Across rounds that matters more than the count in any single round.</p><h3>Bots</h3><p>A bot only uses the same information a human player has and never looks at your hand, secret card or trade-off cards. It estimates the result of each action from the current position before it plays.</p>"
          }
        }
      ]
    };
    // shared_help.js is always loaded first in the app; the guards only keep
    // stub-based load checks from tripping over the shared widgets.
    const help = typeof window.obgCreateHelp === "function" ? window.obgCreateHelp(HANAMIKOJI_HELP) : { open() {}, close() {} };
    const explanations = {
      deck: {
        zh: "道具牌堆里还剩的牌数。每回合开始时当前玩家先抽 1 张，所以轮到你时手牌已经多了一张。",
        en: "Cards left in the item deck. The active player draws 1 at the start of every turn, so your hand already includes it when you act."
      },
      opponent: {
        zh: "对手的名字、手牌数、四个行动标记和暗牌。划掉的行动标记表示本轮已经用过。对手的密谈牌和交易牌你只能看到张数，看不到牌面。",
        en: "Your opponent's name, hand size, four action markers and face-down cards. A struck-through marker has been used this round. You only see how many secret and trade-off cards they hold, never their faces."
      },
      board: {
        zh: "七位艺伎。每列上方是对手摆出的道具牌，下方是你摆出的，中间是艺伎牌。左上角的数字是她的魅力值，标记的位置表示她的欢心现在属于谁。",
        en: "The seven geishas. The top of each column shows the opponent's item cards, the bottom shows yours and the middle is the geisha card. The number in the corner is her charm value and the marker position shows who holds her favor."
      },
      offer: {
        zh: "赠礼或竞争里摆在桌面上的牌。轮到对手时由对手从里面选走一份，剩下的归出牌的人。",
        en: "The cards laid out for a Gift or Competition. The receiving player takes one share and the rest go to the player who offered them."
      },
      hand: {
        zh: "你的手牌只有你能看到。点选牌，再点一个行动标记来出牌，行动标记上的数字是它需要的牌数。刚抽到的牌带有 new 标记。",
        en: "Only you can see this hand. Tap cards, then an action marker to play them. The number on a marker is how many cards that action needs. The card you just drew carries a new badge."
      },
      private: {
        zh: "你的密谈牌和交易牌。密谈牌会在计分时翻开并计入你这一侧，交易牌本轮不计分。对手看不到它们的牌面。",
        en: "Your own secret and trade-off cards. The secret card is revealed at scoring and counts for your side, while trade-off cards score nothing this round. Your opponent cannot see their faces."
      },
      summary: {
        zh: "本轮或终局的结算。每一行是一位艺伎的两侧张数和欢心归属，高亮的行表示欢心刚刚改变。所有人确认后才会继续。",
        en: "The round or final result. Each row is one geisha with both sides' card counts and who holds her favor. A highlighted row changed hands. Nothing continues until everyone confirms."
      },
      next_round: {
        zh: "确认已看过本轮结算。两位玩家都点 Next Round 后才发下一轮，欢心标记留在原位。",
        en: "Confirm that you have read the round result. The next round is dealt only after both players choose Next Round, and the favor markers stay in place."
      },
      confirm: {
        zh: "确认已看过终局结算。两位玩家都确认后才开放 Play Again。",
        en: "Confirm that you have read the final result. Play Again opens only after both players confirm."
      },
      play_again: {
        zh: "所有玩家已确认结果。使用相同玩家重新发牌，欢心标记回到中间。",
        en: "Everyone has confirmed the result. Deal a new game with the same players and every favor marker back in the center."
      },
      take: {
        zh: "拿走你选中的这一份。剩下的牌归出牌的一方。",
        en: "Take the share you selected. The rest goes to the player who offered it."
      },
      cancel: {
        zh: "取消这次选择，牌留在桌面上。",
        en: "Cancel this selection and leave the cards on the table."
      },
      confirm_action: {
        zh: "按当前选择执行这个行动。密谈和交易会把牌面朝下放好，赠礼和竞争会把牌正面朝上交给对手挑选。",
        en: "Play this action with the current selection. Secret and Trade-off place cards face down, while Gift and Competition lay them face up for your opponent to choose from."
      },
      action_secret: {
        zh: "密谈：选 1 张手牌面朝下放好，计分时翻开并计入你这一侧。适合留一张关键牌在最后翻盘。",
        en: "Secret: place 1 hand card face down. It is revealed at scoring and counts for your side, which makes it a good place to hide a card that flips a geisha at the end."
      },
      action_tradeoff: {
        zh: "交易：选 2 张手牌面朝下移出本轮，它们不会给任何人加分。适合丢掉你已经追不上的道具。",
        en: "Trade-off: remove 2 hand cards face down from this round. They score for nobody, which makes it the place for items you can no longer win."
      },
      action_gift: {
        zh: "赠礼：选 3 张手牌正面朝上，对手拿走 1 张，你得到另外 2 张。三张同色时无论对手怎么选你都拿到两张。",
        en: "Gift: offer 3 hand cards face up. Your opponent takes 1 and you keep the other 2. Three cards of one item guarantee you two of them."
      },
      action_competition: {
        zh: "竞争：选 4 张手牌分成两组各 2 张，对手拿走一组，你得到另一组。两组都对你有利时，对手怎么选都伤不到你。",
        en: "Competition: split 4 hand cards into two pairs. Your opponent takes one pair and you keep the other. If both pairs favor you, the choice cannot hurt you."
      },
      back_secret: {
        zh: "对手的密谈牌。计分时翻开并计入对手这一侧，你现在看不到牌面。",
        en: "Your opponent's secret card. It is revealed at scoring and counts for their side. You cannot see its face yet."
      },
      back_tradeoff: {
        zh: "对手的交易牌。这些牌本轮不计分，你看不到牌面。",
        en: "Your opponent's trade-off cards. They score nothing this round and you cannot see their faces."
      }
    };
    const explain = typeof window.obgCreateExplain === "function" ? window.obgCreateExplain({
      gameId: "hanamikoji", attribute: "data-hanamikoji-explain", explanations: explanations,
      button: byId("ExplainBtn"), root: () => panel,
      bypass: ["#hanamikojiHelpBtn", "#hanamikojiExplainBtn", "#hanamikojiHintBtn", ".obg-hint-dialog"]
    }) : { exit() {}, toggle() {}, isActive: () => false, refresh() {} };
    // Shared Hint dialog (shared_help.js): chrome, language switch, Escape,
    // backdrop, focus return, scroll position and aria-expanded belong to the widget.
    const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: "hanamikoji",
      button: byId("HintBtn"),
      className: "hm-hint-dialog",
      onOpen: () => { explain.exit(); help.close(); hideTooltip(); },
      render: (lang) => {
        const advice = window.hanamikojiHintTools.build(view, { selected: selected, inFlight: inFlight }, lang);
        return `<p class="hm-hint-summary">${esc(advice.summary)}</p>`
          + '<ol class="hm-hint-list">' + advice.items.map((suggestion, index) =>
            `<li data-hm-hint-action="${esc(suggestion.action?.type || "wait")}"><h4>${index + 1}. ${esc(suggestion.title)}</h4><p>${esc(suggestion.reason)}</p></li>`).join("") + "</ol>"
          + `<p class="hm-hint-caveat">${esc(advice.caveat)}</p>`;
      }
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    const geisha = (kind) => view.geishas.find((entry) => entry.id === kind);
    const label = (kind) => geisha(kind)?.en || kind;
    const name = (playerId) => view.players.find((player) => player.player_id === playerId)?.name || "Guest";
    const own = () => view.players.find((player) => player.player_id === view.you) || null;
    const bottomPlayer = () => own() || view.players[0];
    const topPlayer = () => view.players.find((player) => player.player_id !== bottomPlayer().player_id);
    const seatOf = (playerId) => {
      const index = view.players.findIndex((player) => player.player_id === playerId);
      return Number.isInteger(view.players[index]?.seat) ? view.players[index].seat : index;
    };
    const markerOf = (playerId) => (seatOf(playerId) % 2 === 0 ? "●" : "◆");
    const colorOf = (playerId) => (seatOf(playerId) % 2 === 0 ? "#2f5d8a" : "#b23a48");
    const can = (type) => Boolean(view?.legal_actions.includes(type) && !inFlight);

    function describe(node, key, text, passive = false) {
      explanations[key] = typeof text === "string" ? { zh: text, en: text } : text;
      node.setAttribute("data-hanamikoji-explain", key);
      if (passive) {
        node.dataset.hmTip = key;
        node.title = explanations[key].en;
        node.tabIndex = 0;
      }
    }
    function hideTooltip() {
      clearTimeout(tooltipTimer);
      byId("Tooltip").classList.add("hidden");
    }
    function showTooltip(node) {
      if (explain.isActive?.()) return;
      const text = explanations[node.dataset.hmTip];
      if (!text) return;
      const tooltip = byId("Tooltip");
      tooltip.textContent = text[typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh"];
      tooltip.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      tooltip.style.left = `${Math.max(10, Math.min(innerWidth - tooltip.offsetWidth - 10, rect.left))}px`;
      tooltip.style.top = `${Math.max(8, Math.min(innerHeight - tooltip.offsetHeight - 10, rect.bottom + 7))}px`;
      clearTimeout(tooltipTimer);
      tooltipTimer = setTimeout(hideTooltip, 3000);
    }
    function flash(text) {
      flashText = text;
      byId("Status").textContent = text;
      byId("Status").classList.add("hm-alert");
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => { flashText = null; if (view) renderStatus(); }, 3200);
    }
    function clearSelection() {
      selected = [];
      pending = null;
      pick = null;
    }
    function send(action) {
      if (!view || inFlight) return;
      inFlight = true;
      hideTooltip();
      socket.emit("game:action", { action: { revision: view.revision, ...action } });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { inFlight = false; render(); }, 5000);
    }
    function button(text, className, onClick, explainKey) {
      const node = document.createElement("button");
      node.type = "button";
      node.className = className;
      node.textContent = text;
      if (explainKey) node.setAttribute("data-hanamikoji-explain", explainKey);
      node.addEventListener("click", onClick);
      return node;
    }
    function cardNode(card, className = "") {
      const entry = geisha(card.kind);
      const node = document.createElement("div");
      node.className = `hm-card ${className}`;
      node.style.setProperty("--hm-color", entry?.color || "#888");
      node.innerHTML = `${icon(card.kind)}<span class="hm-card-name">${esc(entry?.en || card.kind)}</span>`;
      return node;
    }
    function namesOf(ids) {
      return ids.map((id) => label(view.hand.find((card) => card.id === id)?.kind)).join(" + ");
    }
    function winReasonText(reason) {
      return {
        geishas: "Four geishas' favors.",
        charm: "11 or more charm points.",
        both_goals: "Four geishas and 11 or more charm points.",
        charm_over_geishas: "11 or more charm points beats four geishas.",
        round_limit: "Higher charm total after 12 rounds.",
        round_limit_draw: "Tied after 12 rounds."
      }[reason] || "";
    }

    function statusText() {
      if (view.game_over) return "Game over · results below";
      if (view.phase === "final_review") return "Final result · everyone must confirm";
      if (view.phase === "round_end") return "Round scored · waiting for everyone";
      if (view.phase === "choose") {
        const offer = view.pending.type === "gift" ? "Gift" : "Competition";
        if (view.pending.chooser === view.you) {
          return `${name(view.pending.actor)} offers a ${offer} — ${view.pending.type === "gift" ? "take 1 card" : "take 1 pair"}`;
        }
        return `Waiting for ${name(view.pending.chooser)} to choose from your ${offer}`;
      }
      if (view.active_player !== view.you) return `Waiting for ${name(view.active_player)}`;
      if (pending) {
        if (pending.action === "competition" && pending.pair.length < 2) return "Competition — tap 2 cards as the first pair";
        return `${ACTION_INFO[pending.action].en} — confirm below your hand`;
      }
      const matches = view.available_actions.filter((action) => ACTION_INFO[action].need === selected.length);
      if (selected.length && matches.length) {
        return `Tap ${matches.map((action) => ACTION_INFO[action].en).join(" or ")} to play ${selected.length} card${selected.length > 1 ? "s" : ""}`;
      }
      if (selected.length) return `${selected.length} selected — an action needs 1, 2, 3 or 4 cards`;
      return "Your turn — pick cards, then an action";
    }

    function renderStatus() {
      byId("Round").textContent = `Round ${view.round}`;
      const live = view.phase === "action" || view.phase === "choose";
      byId("Turn").textContent = `Turn ${live ? view.turn : view.turns_total}/${view.turns_total}`;
      byId("Deck").textContent = `Deck ${view.deck_count}`;
      describe(byId("Deck"), "deck", {
        zh: `道具牌堆还剩 ${view.deck_count} 张。每回合开始时当前玩家先抽 1 张，所以轮到你时手牌已经多了一张。`,
        en: `The item deck holds ${view.deck_count} cards. The active player draws 1 at the start of every turn, so your hand already includes it when you act.`
      }, true);
      const status = byId("Status");
      status.textContent = flashText || statusText();
      status.classList.toggle("hm-alert", Boolean(flashText));
    }

    function renderOpponent() {
      const node = byId("Opponent");
      const top = topPlayer();
      const used = top.actions_used || {};
      const backs = [];
      if (top.has_secret) backs.push('<span class="hm-back" data-hm-tip="back_secret">?</span>');
      for (let index = 0; index < top.tradeoff_count; index++) backs.push('<span class="hm-back" data-hm-tip="back_tradeoff">?</span>');
      node.innerHTML = `<div class="hm-phead"><span class="hm-marker" style="color:${colorOf(top.player_id)}" aria-hidden="true">${markerOf(top.player_id)}</span><strong class="hm-pname" title="${esc(top.name)}">${esc(top.name)}${top.is_bot ? " · Bot" : ""}</strong><span class="hm-pmeta">${top.hand_count} card${top.hand_count === 1 ? "" : "s"}</span><span class="hm-pscore">${top.geishas} geishas · ${top.charm} charm</span></div><div class="hm-prow"><div class="hm-ptiles">${ACTIONS.map((action) => `<span class="hm-ptile${used[action] ? " hm-used" : ""}">${ACTION_INFO[action].en}</span>`).join("")}</div><div class="hm-pbacks">${backs.join("")}</div></div>`;
      node.querySelectorAll("[data-hm-tip]").forEach((back) => {
        back.title = explanations[back.dataset.hmTip].en;
        back.tabIndex = 0;
      });
    }

    function renderBoard() {
      const board = byId("Board");
      board.replaceChildren();
      const bottom = bottomPlayer();
      const top = topPlayer();
      panel.style.setProperty("--hm-top", colorOf(top.player_id));
      panel.style.setProperty("--hm-bottom", colorOf(bottom.player_id));
      view.geishas.forEach((entry) => {
        const col = document.createElement("div");
        col.className = "hm-col";
        col.style.setProperty("--hm-color", entry.color);
        const holder = view.favor[entry.id];
        const topCount = top.table[entry.id] || 0;
        const bottomCount = bottom.table[entry.id] || 0;
        const side = holder === top.player_id ? "top" : holder === bottom.player_id ? "bottom" : "none";
        col.innerHTML = `<div class="hm-side hm-side-top"><span class="hm-count">${topCount}</span><span class="hm-pips">${"<i></i>".repeat(topCount)}</span></div><div class="hm-geisha hm-favor-${side}" tabindex="0"><span class="hm-charm">${entry.charm}</span>${icon(entry.id)}<span class="hm-geisha-name">${esc(entry.en)}</span><span class="hm-token${holder ? "" : " hm-token-none"}" aria-hidden="true">${holder ? markerOf(holder) : ""}</span></div><div class="hm-side hm-side-bottom"><span class="hm-count">${bottomCount}</span><span class="hm-pips">${"<i></i>".repeat(bottomCount)}</span></div>`;
        const holderText = holder
          ? { zh: `她的欢心现在属于 ${name(holder)}。`, en: `${name(holder)} holds her favor.` }
          : { zh: "还没有人赢得她的欢心。", en: "Nobody holds her favor yet." };
        describe(col.querySelector(".hm-geisha"), `geisha_${entry.id}`, {
          zh: `${entry.zh}艺伎，魅力值 ${entry.charm}，牌堆里共有 ${entry.charm} 张${entry.zh}。${name(top.player_id)} 摆出 ${topCount} 张，${name(bottom.player_id)} 摆出 ${bottomCount} 张。${holderText.zh}`,
          en: `${entry.en} geisha, charm ${entry.charm}, with ${entry.charm} ${entry.en} cards in the deck. ${name(top.player_id)} has played ${topCount} and ${name(bottom.player_id)} has played ${bottomCount}. ${holderText.en}`
        }, true);
        describe(col.querySelector(".hm-side-top"), `side_${entry.id}_top`, {
          zh: `${name(top.player_id)} 在${entry.zh}这一侧摆出的道具牌，共 ${topCount} 张。${topCount > bottomCount ? "目前这一侧领先。" : topCount < bottomCount ? "目前这一侧落后。" : "目前两侧持平。"}`,
          en: `The ${entry.en} cards ${name(top.player_id)} has played on this side, ${topCount} in total. ${topCount > bottomCount ? "This side leads." : topCount < bottomCount ? "This side trails." : "Both sides are level."}`
        }, true);
        describe(col.querySelector(".hm-side-bottom"), `side_${entry.id}_bottom`, {
          zh: `${name(bottom.player_id)} 在${entry.zh}这一侧摆出的道具牌，共 ${bottomCount} 张。${bottomCount > topCount ? "目前这一侧领先。" : bottomCount < topCount ? "目前这一侧落后。" : "目前两侧持平。"}`,
          en: `The ${entry.en} cards ${name(bottom.player_id)} has played on this side, ${bottomCount} in total. ${bottomCount > topCount ? "This side leads." : bottomCount < topCount ? "This side trails." : "Both sides are level."}`
        }, true);
        board.appendChild(col);
      });
    }

    function renderOffer() {
      const section = byId("Offer");
      const offer = view.pending;
      section.classList.toggle("hidden", !offer);
      section.replaceChildren();
      if (!offer) {
        pick = null;
        section.classList.remove("hm-masked");
        return;
      }
      const gift = offer.type === "gift";
      const mine = offer.chooser === view.you;
      const groups = gift ? offer.cards.map((card) => [card]) : offer.groups;
      if (pick !== null && !groups[pick]) pick = null;
      const head = document.createElement("div");
      head.className = "hm-offer-head";
      head.textContent = mine
        ? `${name(offer.actor)} offers a ${gift ? "Gift" : "Competition"} — ${gift ? "take 1 card" : "take 1 pair"}`
        : `${name(offer.chooser)} is choosing from your ${gift ? "Gift" : "Competition"}`;
      const cards = document.createElement("div");
      cards.className = "hm-offer-cards";
      groups.forEach((group, index) => {
        const wrap = document.createElement(mine ? "button" : "div");
        wrap.className = "hm-pair";
        if (mine) {
          wrap.type = "button";
          wrap.disabled = !can("choose");
          wrap.dataset.hmPick = String(index);
          wrap.setAttribute("aria-pressed", String(pick === index));
          wrap.addEventListener("click", () => { pick = pick === index ? null : index; renderOffer(); });
        }
        group.forEach((card) => wrap.appendChild(cardNode(card)));
        cards.appendChild(wrap);
      });
      section.append(head, cards);
      section.classList.toggle("hm-masked", mine && pick !== null);
      if (mine && pick !== null) {
        const chosen = groups[pick];
        const bar = document.createElement("div");
        bar.className = "hm-confirm";
        const text = document.createElement("span");
        text.className = "hm-confirm-text";
        text.textContent = `Take ${chosen.map((card) => label(card.kind)).join(" + ")}?`;
        bar.append(text,
          button("Take", "hm-primary", () => send({ type: "choose", cards: chosen.map((card) => card.id) }), "take"),
          button("Cancel", "", () => { pick = null; renderOffer(); }, "cancel"));
        section.appendChild(bar);
      }
      describe(section, "offer", {
        zh: `${name(offer.actor)} 摆出${gift ? "三张牌（赠礼）" : "两组牌（竞争）"}。${mine ? "你必须拿走 1 " : "对手必须拿走 1 "}${gift ? "张" : "组"}，其余归${name(offer.actor)}。`,
        en: `${name(offer.actor)} laid out ${gift ? "three cards for a Gift" : "two pairs for a Competition"}. ${mine ? "You must take 1 " : "Your opponent must take 1 "}${gift ? "card" : "pair"} and the rest goes to ${name(offer.actor)}.`
      });
    }

    function renderActions() {
      const wrap = byId("Actions");
      wrap.replaceChildren();
      const me = own();
      if (!me) return;
      ACTIONS.forEach((action) => {
        const info = ACTION_INFO[action];
        const used = Boolean(me.actions_used[action]);
        const available = view.available_actions.includes(action);
        const ready = !used && available && selected.length === info.need && can("act") && !pending;
        const node = document.createElement("button");
        node.type = "button";
        node.className = `hm-tile${used ? " hm-used" : ""}${ready ? " hm-ready" : ""}${pending?.action === action ? " hm-pending" : ""}`;
        node.dataset.hmAction = action;
        node.setAttribute("aria-disabled", String(!ready));
        node.setAttribute("aria-pressed", String(pending?.action === action));
        node.innerHTML = `<span class="hm-tile-name">${info.en}</span><span class="hm-tile-need">${used ? "used" : `${info.need} card${info.need > 1 ? "s" : ""}`}</span>`;
        const base = explanations[`action_${action}`];
        describe(node, `action_${action}`, {
          zh: `${base.zh} 它需要 ${info.need} 张牌，你已选 ${selected.length} 张。${used ? "这个行动本轮已经用过。" : ""}`,
          en: `${base.en} It needs ${info.need} card${info.need > 1 ? "s" : ""} and you have selected ${selected.length}.${used ? " It has already been used this round." : ""}`
        });
        node.addEventListener("click", () => {
          if (explain.isActive?.()) return;
          if (!ready) {
            flash(used ? `${info.en} has already been used this round.`
              : !available ? "You can only use an action on your own turn."
              : pending ? "Finish or cancel the current action first."
              : `Select exactly ${info.need} card${info.need > 1 ? "s" : ""} for ${info.en}.`);
            return;
          }
          pending = { action: action, pair: [] };
          render();
        });
        wrap.appendChild(node);
      });
    }

    function toggleCard(id) {
      if (!can("act")) return;
      if (pending && pending.action === "competition") {
        if (!selected.includes(id)) {
          flash("Pair A must use the 4 cards you selected.");
          return;
        }
        const at = pending.pair.indexOf(id);
        if (at >= 0) pending.pair.splice(at, 1);
        else if (pending.pair.length < 2) pending.pair.push(id);
        else {
          flash("Pair A already has 2 cards. Tap one of them to remove it first.");
          return;
        }
        render();
        return;
      }
      if (pending) pending = null;
      const at = selected.indexOf(id);
      if (at >= 0) selected.splice(at, 1);
      else if (selected.length >= 4) {
        flash("An action uses at most 4 cards. Tap a selected card to remove it.");
        return;
      } else selected.push(id);
      render();
    }

    function renderHand() {
      const hand = byId("Hand");
      hand.replaceChildren();
      if (!own()) {
        hand.textContent = "Other players' hands are private.";
        return;
      }
      const interactive = can("act");
      view.hand.forEach((card) => {
        const entry = geisha(card.kind);
        const node = document.createElement("button");
        node.type = "button";
        const isSelected = selected.includes(card.id);
        const inPair = pending?.action === "competition" && pending.pair.includes(card.id);
        node.className = "hm-card hm-hand-card";
        node.style.setProperty("--hm-color", entry.color);
        node.dataset.hmCard = card.id;
        node.setAttribute("aria-pressed", String(isSelected));
        node.setAttribute("aria-label", `${entry.en} card`);
        node.setAttribute("aria-disabled", String(!interactive));
        node.innerHTML = `${icon(card.kind)}<span class="hm-card-name">${esc(entry.en)}</span>${card.id === view.drawn_card_id ? '<span class="hm-card-new">new</span>' : ""}${inPair ? '<span class="hm-card-pair">A</span>' : ""}`;
        const drawn = card.id === view.drawn_card_id;
        describe(node, `hand_${card.id}`, {
          zh: `手牌：${entry.zh}，对应魅力值 ${entry.charm} 的艺伎。${drawn ? "这是你本回合刚抽到的牌。" : ""}${interactive ? "点选后再点行动标记。" : "现在不是你的回合。"}`,
          en: `Hand card: ${entry.en}, for the geisha worth ${entry.charm} charm.${drawn ? " You drew it this turn." : ""}${interactive ? " Tap it, then an action marker." : " It is not your turn."}`
        }, !interactive);
        node.addEventListener("click", () => { if (!explain.isActive?.()) toggleCard(card.id); });
        hand.appendChild(node);
      });
      if (!view.hand.length) hand.textContent = "No cards in hand";
    }

    function confirmPending() {
      const action = pending.action;
      const ids = selected.slice();
      const payload = { type: "act", action: action, cards: ids };
      if (action === "competition") {
        const first = pending.pair.slice();
        payload.groups = [first, ids.filter((id) => !first.includes(id))];
      }
      pending = null;
      selected = [];
      send(payload);
    }

    function renderConfirm() {
      const bar = byId("Confirm");
      const wrap = byId("HandWrap");
      bar.replaceChildren();
      bar.classList.toggle("hidden", !pending);
      wrap.classList.toggle("hm-masked", Boolean(pending));
      if (!pending) return;
      const info = ACTION_INFO[pending.action];
      const pairs = pending.action === "competition";
      const ready = !pairs || pending.pair.length === 2;
      const text = document.createElement("span");
      text.className = "hm-confirm-text";
      if (pairs && !ready) text.textContent = `Tap 2 cards as the first pair (${pending.pair.length}/2)`;
      else if (pairs) text.textContent = `Pair A: ${namesOf(pending.pair)} · Pair B: ${namesOf(selected.filter((id) => !pending.pair.includes(id)))}`;
      else text.textContent = `Play ${info.en} with ${namesOf(selected)}?`;
      const ok = button("Confirm", "hm-primary", () => {
        if (explain.isActive?.()) return;
        if (!ready) {
          flash("Tap 2 cards as the first pair before confirming.");
          return;
        }
        confirmPending();
      }, "confirm_action");
      ok.setAttribute("aria-disabled", String(!ready));
      bar.append(text, ok, button("Cancel", "", () => { pending = null; render(); }, "cancel"));
    }

    function renderPrivate() {
      const node = byId("Private");
      node.replaceChildren();
      if (!own()) return;
      const row = (title, cards, empty) => {
        const line = document.createElement("div");
        line.className = "hm-private-row";
        const titleNode = document.createElement("span");
        titleNode.textContent = title;
        line.appendChild(titleNode);
        if (!cards.length) {
          const none = document.createElement("span");
          none.textContent = empty;
          line.appendChild(none);
        }
        cards.forEach((card) => {
          const chip = document.createElement("span");
          chip.className = "hm-chip";
          chip.style.setProperty("--hm-color", geisha(card.kind)?.color || "#888");
          chip.innerHTML = `${icon(card.kind)}<span>${esc(label(card.kind))}</span>`;
          line.appendChild(chip);
        });
        return line;
      };
      node.append(
        row("Your secret", view.secret ? [view.secret] : [], "none yet"),
        row("Your trade-off", view.tradeoff || [], "none yet")
      );
      const secret = view.secret;
      const tradeoff = view.tradeoff || [];
      describe(node, "private", {
        zh: `你的密谈牌和交易牌。${secret ? `密谈牌是${geisha(secret.kind).zh}，计分时翻开并计入你这一侧。` : "你还没有打出密谈牌。"}${tradeoff.length ? `交易牌是${tradeoff.map((card) => geisha(card.kind).zh).join("、")}，本轮不计分。` : ""}对手看不到它们的牌面。`,
        en: `Your own secret and trade-off cards. ${secret ? `Your secret card is ${label(secret.kind)}, revealed at scoring and counted for your side.` : "You have not played a secret card yet."}${tradeoff.length ? ` Your trade-off cards are ${tradeoff.map((card) => label(card.kind)).join(", ")} and score nothing this round.` : ""} Your opponent cannot see their faces.`
      });
    }

    function renderSummary() {
      const node = byId("Summary");
      const show = ["round_end", "final_review", "game_over"].includes(view.phase);
      node.classList.toggle("hidden", !show);
      node.replaceChildren();
      if (view.phase !== lastPhase) {
        lastPhase = view.phase;
        // The result and its button must be on screen when a round is scored.
        if (show) node.scrollIntoView({ block: "nearest" });
      }
      if (!show || !view.last_result) return;
      const result = view.last_result;
      const bottom = bottomPlayer();
      const top = topPlayer();
      const final = view.phase !== "round_end";
      const heading = document.createElement("h3");
      if (!final) heading.textContent = `Round ${result.round} result`;
      else if (view.winner) heading.textContent = view.winner === view.you ? "You win" : `${name(view.winner)} wins`;
      else heading.textContent = "Draw";
      node.appendChild(heading);
      if (final) {
        const reason = document.createElement("p");
        reason.textContent = winReasonText(view.win_reason);
        node.appendChild(reason);
      }
      const table = document.createElement("table");
      table.className = "hm-table";
      const head = document.createElement("thead");
      head.innerHTML = `<tr><th>Geisha</th><th>${esc(top.name)}</th><th>${esc(bottom.name)}</th><th>Favor</th></tr>`;
      const body = document.createElement("tbody");
      view.geishas.forEach((entry) => {
        const row = document.createElement("tr");
        if (result.changes[entry.id]) row.className = "hm-row-changed";
        const holder = result.favor[entry.id];
        const holderCell = holder
          ? `<span class="hm-marker" style="color:${colorOf(holder)}">${markerOf(holder)}</span> ${esc(name(holder))}`
          : "–";
        row.innerHTML = `<th><span class="hm-cell-name"><span class="hm-icon" style="--hm-color:${entry.color}">${ICONS[entry.id]}</span>${esc(entry.en)} (${entry.charm})</span></th><td>${result.counts[entry.id][top.player_id]}</td><td>${result.counts[entry.id][bottom.player_id]}</td><td>${holderCell}</td>`;
        body.appendChild(row);
      });
      const foot = document.createElement("tfoot");
      const topRow = result.standings[top.player_id];
      const bottomRow = result.standings[bottom.player_id];
      foot.innerHTML = `<tr><th>Geishas</th><td>${topRow.geishas}</td><td>${bottomRow.geishas}</td><td></td></tr><tr><th>Charm</th><td>${topRow.charm}</td><td>${bottomRow.charm}</td><td></td></tr>`;
      table.append(head, body, foot);
      node.appendChild(table);
      const note = document.createElement("p");
      note.textContent = `Secret cards — ${[top, bottom].map((player) => `${player.name}: ${result.revealed[player.player_id] ? label(result.revealed[player.player_id]) : "none"}`).join(" · ")}`;
      node.appendChild(note);
      if (own()) {
        const actions = document.createElement("div");
        actions.className = "hm-summary-actions";
        if (view.phase === "round_end" && can("continue")) {
          actions.appendChild(button("Next Round", "hm-primary", () => send({ type: "continue" }), "next_round"));
        }
        if (view.phase === "final_review" && can("confirm")) {
          actions.appendChild(button("Confirm results", "hm-primary", () => send({ type: "confirm" }), "confirm"));
        }
        if (view.game_over) {
          actions.appendChild(button("Play Again", "hm-primary", () => {
            if (inFlight) return;
            inFlight = true;
            socket.emit("room:start", { config: {} });
            render();
            clearTimeout(requestTimer);
            requestTimer = setTimeout(() => { inFlight = false; render(); }, 5000);
          }, "play_again"));
        }
        if (view.phase !== "game_over") {
          const progress = document.createElement("span");
          progress.className = "hm-muted";
          progress.textContent = `${view.ready.length} / ${view.players.length} confirmed`;
          actions.appendChild(progress);
        }
        node.appendChild(actions);
      }
      const changed = view.geishas.filter((entry) => result.changes[entry.id]).map((entry) => entry.en);
      describe(node, "summary", {
        zh: (final ? "终局结算" : "第 " + result.round + " 轮结算") + "。" + (changed.length ? "这一轮欢心发生变化的是" + changed.join("、") + "。" : "这一轮没有欢心发生变化。") + "高亮的行表示欢心刚刚改变。所有人确认后才会继续。",
        en: (final ? "The final result" : "The result of round " + result.round) + ". " + (changed.length ? "Favors that changed hands this round: " + changed.join(", ") + "." : "No favor changed hands this round.") + " A highlighted row changed hands. Nothing continues until everyone confirms."
      });
    }

    function renderLog() {
      const list = byId("Log");
      list.replaceChildren();
      view.log.slice().reverse().forEach((entry) => {
        const node = document.createElement("li");
        const actor = name(entry.actor);
        if (entry.action === "secret") node.textContent = `R${entry.round} · ${actor} hid 1 secret card.`;
        else if (entry.action === "tradeoff") node.textContent = `R${entry.round} · ${actor} discarded 2 cards face down.`;
        else node.textContent = `R${entry.round} · ${actor} played ${ACTION_INFO[entry.action].en}: ${name(entry.chooser)} took ${entry.chosen.map(label).join(", ")}, ${actor} kept ${entry.kept.map(label).join(", ")}.`;
        if (entry.actor === view.you || entry.chooser === view.you) node.className = "hm-log-mine";
        list.appendChild(node);
      });
    }

    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      const me = own();
      byId("Me").innerHTML = me
        ? `<span class="hm-marker" style="color:${colorOf(me.player_id)}" aria-hidden="true">${markerOf(me.player_id)}</span> ${esc(me.name)}${me.is_bot ? " · Bot" : ""}`
        : "Spectating";
      byId("Score").textContent = me ? `${me.geishas} geishas · ${me.charm} charm` : "";
      renderStatus();
      renderOpponent();
      renderBoard();
      renderOffer();
      // Nothing is left to play once a round is scored, so the empty hand area steps aside.
      const scored = ["round_end", "final_review", "game_over"].includes(view.phase);
      ["Actions", "HandWrap", "Private"].forEach((suffix) => byId(suffix).classList.toggle("hidden", scored));
      renderActions();
      renderHand();
      renderConfirm();
      renderPrivate();
      renderSummary();
      renderLog();
      const needs = Boolean(view.legal_actions.length) && !view.game_over && ["action", "choose"].includes(view.phase);
      document.body.classList.toggle("hm-needs-action", needs);
      hintWidget.refresh();
      explain.refresh?.();
    }

    function renderState(data) {
      if (data?.game_type !== "hanamikoji" || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState?.room_id && currentRoomState.room_id !== data.room_id) return;
      const changed = activeRoom !== data.room_id || view?.you !== data.view.you || view?.revision !== data.view.revision;
      if (activeRoom !== data.room_id || (view && view.you !== data.view.you)) hintWidget.close();
      activeRoom = data.room_id;
      view = data.view;
      inFlight = false;
      flashText = null;
      lastPhase = null;
      clearTimeout(requestTimer);
      clearTimeout(flashTimer);
      hideTooltip();
      if (changed) clearSelection();
      render();
    }

    function reset() {
      hintWidget.close();
      if (view || activeRoom) document.querySelectorAll("dialog.obg-explain-dialog[open]").forEach((dialog) => dialog.close());
      view = null;
      activeRoom = null;
      inFlight = false;
      flashText = null;
      clearTimeout(requestTimer);
      clearTimeout(flashTimer);
      clearSelection();
      hideTooltip();
      help.close();
      explain.exit();
      document.body.classList.remove("hm-needs-action");
      byId("Table").classList.add("hidden");
      byId("Lobby").classList.remove("hidden");
      ["Opponent", "Board", "Offer", "Actions", "Hand", "Confirm", "Private", "Summary", "Log"].forEach((suffix) => byId(suffix).replaceChildren());
    }

    function syncRoom(room) {
      if (!room || room.game_type !== "hanamikoji" || room.status === "lobby" || (activeRoom && activeRoom !== room.room_id)) reset();
    }

    function rerenderSelection() {
      if (!view) return;
      renderActions();
      renderHand();
      renderConfirm();
      renderOffer();
    }

    byId("HintBtn").addEventListener("click", () => hintWidget.open());
    byId("HelpBtn").addEventListener("click", () => { hintWidget.close(); explain.exit(); hideTooltip(); help.open(); });
    byId("ExplainBtn").addEventListener("click", () => { hintWidget.close(); hideTooltip(); explain.toggle(); });
    panel.addEventListener("pointerdown", (event) => {
      gesture = { id: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false, touch: event.pointerType === "touch" };
      suppressClick = false;
    });
    document.addEventListener("pointermove", (event) => {
      if (gesture?.id === event.pointerId && Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) > 9) gesture.moved = true;
    }, true);
    document.addEventListener("pointerup", (event) => {
      if (gesture?.id !== event.pointerId) return;
      suppressClick = gesture.moved;
      if (gesture.touch && !gesture.moved) {
        const node = event.target.closest("[data-hm-tip]");
        if (node && panel.contains(node)) showTooltip(node);
      }
      gesture = null;
    }, true);
    document.addEventListener("pointercancel", () => { suppressClick = Boolean(gesture?.moved); gesture = null; }, true);
    panel.addEventListener("click", (event) => {
      if (event.target.closest("dialog")) return;
      if (suppressClick) {
        suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (!event.target.closest("button, details, [data-hm-tip], .hm-confirm")) {
        clearSelection();
        rerenderSelection();
      }
    }, true);
    panel.addEventListener("pointerover", (event) => {
      if (event.pointerType === "touch") return;
      const node = event.target.closest("[data-hm-tip]");
      if (node) showTooltip(node);
    });
    panel.addEventListener("focusin", (event) => {
      const node = event.target.closest("[data-hm-tip]");
      if (node) showTooltip(node);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || hintWidget.isOpen()) return;
      hideTooltip();
      clearSelection();
      rerenderSelection();
    });
    window.addEventListener("scroll", hideTooltip, true);
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => {
      if (!inFlight) return;
      inFlight = false;
      clearTimeout(requestTimer);
      render();
    });
    window.renderHanamikojiGameState = renderState;
    window.showHanamikojiHeaderActions = (show) => {
      byId("HeaderActions").style.display = show ? "flex" : "none";
      if (!show) reset();
    };
    window.hanamikojiDebug = {
      snapshot: () => ({
        revision: view?.revision ?? 0,
        phase: view?.phase || null,
        round: view?.round || 0,
        turn: view?.turn || 0,
        legal: view?.legal_actions || [],
        available: view?.available_actions || [],
        selected: selected.slice(),
        pending: pending ? { action: pending.action, pair: pending.pair.slice() } : null,
        pick: pick,
        hand: (view?.hand || []).map((card) => card.kind),
        deck: view?.deck_count || 0,
        favor: view?.favor || {},
        winner: view?.winner || null,
        winReason: view?.win_reason || null,
        gameOver: Boolean(view?.game_over),
        ready: view?.ready || [],
        you: view?.you || null,
        players: (view?.players || []).map((player) => ({
          id: player.player_id,
          name: player.name,
          isBot: player.is_bot,
          table: player.table,
          handCount: player.hand_count,
          used: player.actions_used,
          secret: player.has_secret,
          tradeoff: player.tradeoff_count,
          geishas: player.geishas,
          charm: player.charm
        }))
      })
    };
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined"
        && lastGameStatePayload?.room_id === currentRoomState?.room_id && currentRoomState?.status !== "lobby") renderState(lastGameStatePayload);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
