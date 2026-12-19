(function () {
  "use strict";

  function init() {
    const byId = suffix => document.getElementById(`modernArt${suffix}`);
    const panel = byId("Panel");
    if (!panel || panel.dataset.maReady) return;
    panel.dataset.maReady = "true";
    const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
    const kinds = { open: "Open", once: "Once around", sealed: "Sealed", fixed: "Fixed price", double: "Double" };
    let view = null;
    let activeRoom = null;
    let selection = [];
    let pending = false;
    let pendingTimer = null;
    let tooltipTimer = null;
    let gesture = null;
    let suppressClickUntil = 0;
    let market = {};
    const auctionRules = {
      open: { zh: "任何人都能加价。有人加价后，之前点过 Pass 的玩家可以重新竞价。", en: "Anyone can raise. If someone raises, players who passed can bid again." },
      once: { zh: "从拍卖师下一位开始，每人只有一次加价或放弃的机会，拍卖师最后决定。", en: "Starting after the auctioneer, each player gets one chance to raise or pass. The auctioneer goes last." },
      sealed: { zh: "每人提交一次暗标。等全部提交后才公布金额。拍卖师若并列最高则获胜，否则从拍卖师下一位顺时针数，先遇到的最高出价者获胜。", en: "Everyone submits one private bid and all bids are revealed together. The auctioneer wins if tied for highest. Otherwise, the first tied bidder clockwise from the auctioneer wins." },
      fixed: { zh: "拍卖师先定价，其他人按座次决定买或放弃。若无人买，拍卖师按标价向银行买下。", en: "The auctioneer sets a price and the other players decide in order. If they all decline, the auctioneer must pay that price to the bank." },
      double: { zh: "可配一张同艺术家的非双拍牌，第二张决定拍卖方式。若由别人补牌，补牌者主持并独得卖画收入。", en: "Pair it with a non-Double by the same artist. The second card sets the auction type. A player who adds the second painting runs the auction and keeps any proceeds." }
    };
    const explanations = {
      cash: { zh: "现金(💰)以千元 K 计。买画或给自己的拍品定价时，都不能超过手头现金。余额在终局前不公开。", en: "Cash (💰) is shown in thousands, or K. It limits what you can bid and what price you can set. Balances stay private until the final ledger." },
      market: { zh: "上排是各历史轮次的加值，下排是本轮已展示的画作数和银行单价。单价为 0K 时，灰色的历史加值不计入本轮。第五幅会立刻结束本轮。同样热门时，市场里靠左的艺术家排在前面。", en: "The top line lists bonuses from earlier seasons. The bottom line shows how many paintings have been revealed and the current bank price per painting. When the price is 0K, the gray bonuses do not count this season. A fifth painting ends the season. Ties in popularity go to the artist farther left." },
      auction: { zh: "这里的画作作为一组成交。报价或标价是整组总价，买下后放入你的画廊。", en: "These paintings sell as one lot. Your bid or the asking price covers the entire lot, which goes into the buyer's gallery." },
      galleries: { zh: "画廊公开显示已买入的画，每轮结算时全部卖给银行。手牌只公开张数，不公开内容。", en: "Galleries show the paintings each player has bought. The bank takes them at the end of the season. Only hand sizes, not their contents, are public." },
      hand: { zh: "只有你能看到自己的手牌。选牌后在该行下方确认。牌上的金额是按当前人气估算的银行单价，不是竞拍起价。", en: "Only you can see your hand. Select a card and confirm just below its row. Values on these cards are current bank estimates, not starting bids." },
      bid: { zh: "报价以现金(💰)计，单位是千元 K。填写整组总价，不是要追加的金额。", en: "Enter the lot's total price in cash (💰), in whole thousands (K), not the amount you want to add." },
      confirm: { zh: "确认将所选画作公开上拍，或把配牌加入当前双拍。选择两张时第一张必须为双拍，第二张必须同艺术家且不是双拍。第五幅一经展示立即结束本轮，不再拍卖。", en: "Confirm the selected public lot or add a companion to a Double. Two-card lots must start with a Double and end with a matching non-Double. Revealing the fifth painting immediately ends the season without an auction." },
      pass_open: { zh: "这次不加价。若其他人也都放弃，当前最高价成交。若有人加价，你仍可重新出价。", en: "Decline to raise. If everyone else also passes, the high bid wins. If someone raises, you can bid again." },
      pass_once: { zh: "把报价机会让给下一位，这次拍卖不能再出价。当前最高价保持不变。", en: "Give up your only bid in this auction. The current high bid stands as play moves on." },
      pass_fixed: { zh: "不按当前标价买。下一位可以决定是否买下，若所有人都放弃，拍卖师必须按这个价向银行买下。", en: "Decline the asking price. The next player can buy instead. If everyone declines, the auctioneer must pay the bank." },
      pass_double: { zh: "不拿手牌补双拍，把机会让给下一位。若没人补牌，原卖家免费收下第一幅。", en: "Keep your cards and let the next player add a companion. If nobody adds one, the original seller keeps the first painting for free." },
      next: { zh: "确认你已看过这次成交或轮末结算，所有人都确认后才继续。最终轮也先展示每人的完整收支明细，全部确认后才结束游戏并允许 Play Again，不会再弹出一次确认。", en: "Confirm that you have reviewed this sale or season result. Play waits for everyone. The final season shows a complete income and spending ledger before all players confirm and Play Again becomes available. There is no extra confirmation dialog." },
      results: { zh: "结算显示本轮人气、累计单价和每人的售画收入。终局额外公开起始现金、四轮售画、拍卖收入、买画支出与最终财富。同财富并列获胜，所有玩家确认后才结束。", en: "Settlement shows popularity, accumulated per-painting prices and each player's bank income. The final ledger reveals starting cash, four season incomes, auction receipts, purchase spending and final wealth. Wealth ties share victory. Everyone confirms before the game ends." },
      play_again: { zh: "所有人确认终局结果后，才可用相同玩家开始一局全新的游戏。重新洗牌、发牌并恢复每人 100K，不保留本局财富。", en: "After everyone confirms the final ledger, start a fresh game with the same players, a reshuffled deck and 100K each. Wealth does not carry over." },
      cancel: { zh: "取消尚未提交的手牌选择，不会影响其他玩家。", en: "Cancel the unsubmitted hand selection without changing the game." }
    };
    const help = window.obgCreateHelp({
      gameId: "modern_art", title: { zh: "现代艺术", en: "Modern Art" }, tabs: true,
      basic: {
        win: { zh: "游戏最多进行四轮，最终现金(💰)最多的人获胜，平手则并列。", en: "After at most four seasons, the player with the most cash (💰) wins, or shares the win if tied." },
        turn: { zh: "轮到你主持拍卖时，从手牌选画上拍，然后大家按牌上的方式竞买。", en: "When it is your turn to sell, offer a painting from your hand and run the auction shown on the card." },
        key: { zh: "买画时给利润留空间，因为只有本轮最热门的三位艺术家能让你从银行拿到钱。", en: "Leave room for profit when you bid: the bank pays only for paintings by this season's three most popular artists." }
      },
      sections: [
        { id: "play", label: { zh: "流程", en: "Play" }, html: {
          zh: `<p>这款游戏支持 3–5 人。每人从 100K 现金(💰)开始，K 表示千元。每轮每人发牌如下，第四轮不发新牌。</p>
            <table class="ma-help-table"><thead><tr><th scope="col">人数</th><th scope="col">第 1 轮</th><th scope="col">第 2 轮</th><th scope="col">第 3 轮</th></tr></thead><tbody><tr><th scope="row">3</th><td>10</td><td>6</td><td>6</td></tr><tr><th scope="row">4</th><td>9</td><td>4</td><td>4</td></tr><tr><th scope="row">5</th><td>8</td><td>3</td><td>3</td></tr></tbody></table>
            <h3>一次拍卖怎么进行？</h3><ol>
            <li><strong>上拍：</strong>首位玩家先主持，之后顺时针轮流。轮到你时，从 Your hand 选画，点所选行下面的 Offer lot。没有手牌的人跳过主持，但仍能买画。</li>
            <li><strong>竞买：</strong>在 Auction 按画上写的拍卖方式出价或放弃。填写整组拍品的总价，须为整数，不能借钱出价。</li>
            <li><strong>成交：</strong>买到的画进入公开画廊，不能再拿出来上拍。大家看完成交结果并点 Continue 后，从拍卖师的下一位开始。</li></ol>
            <p>未上拍的手牌和余额在游戏中是私密的，其他人只能看到你的手牌张数和画廊里的藏品。</p>`,
          en: `<p>In a 3–5 player game, everyone starts with 100K in cash (💰). K means thousands. Deal this many cards per player, with no new cards in season four.</p>
            <table class="ma-help-table"><thead><tr><th scope="col">Players</th><th scope="col">Season 1</th><th scope="col">Season 2</th><th scope="col">Season 3</th></tr></thead><tbody><tr><th scope="row">3</th><td>10</td><td>6</td><td>6</td></tr><tr><th scope="row">4</th><td>9</td><td>4</td><td>4</td></tr><tr><th scope="row">5</th><td>8</td><td>3</td><td>3</td></tr></tbody></table>
            <h3>How a sale works</h3><ol>
            <li><strong>Offer:</strong> Start with the first seat and take turns clockwise. On your turn choose a card in Your hand and press Offer lot below its row. Players out of cards skip selling but can still buy.</li>
            <li><strong>Bid:</strong> Use the controls in Auction to bid or pass as the card allows. Enter the whole price for the lot in integer K. You cannot borrow cash to bid.</li>
            <li><strong>Collect:</strong> The purchased paintings go into the buyer's public gallery and cannot be auctioned again. After everyone reviews the sale and presses Continue, the player after the auctioneer takes the next turn.</li></ol>
            <p>Your balance and unplayed cards are private during play. Your hand size and the paintings in your gallery are public.</p>`
        } },
        { id: "auctions", label: { zh: "拍卖", en: "Auctions" }, html: {
          zh: `<p>看画作下方的拍卖方式。除定价拍外，拍卖师也能出价。</p><ul>
            <li><strong>公开拍（Open）：</strong>人人都能随时加到比当前最高价更高。最高出价者以外的人全部点 Pass 才成交。有人加价时，之前放弃的人可以重新出价。</li>
            <li><strong>一圈拍（Once around）：</strong>从拍卖师下一位开始，依次加价或放弃，每人仅有一次机会。拍卖师最后行动，最高价成交。</li>
            <li><strong>暗拍（Sealed）：</strong>每人秘密提交一次报价，可以报 0K，提交后不能改。等所有人提交后，同时揭晓，最高价成交。拍卖师若并列最高则获胜，否则从拍卖师下一位顺时针数，先遇到的最高出价者获胜。</li>
            <li><strong>定价拍（Fixed price）：</strong>拍卖师设一个自己付得起的价格，其他人依次决定是否按这个价买下。若都放弃，拍卖师必须按标价向银行买下。</li></ul>
            <h3>钱付给谁？</h3><p>买家付给拍卖师。如果拍卖师自己买下，钱付给银行。公开拍或一圈拍无人出价时，拍卖师免费收下画。</p>`,
          en: `<p>The auction type is printed below each painting. The auctioneer can bid, except in a fixed-price sale.</p><ul>
            <li><strong>Open:</strong> Anyone can raise the highest bid at any time. The auction ends once everyone except the leader passes. A raise lets players who passed bid again.</li>
            <li><strong>Once around:</strong> Starting after the auctioneer, each player gets one chance to raise or pass. The auctioneer goes last, and the highest bid wins.</li>
            <li><strong>Sealed:</strong> Each player bids once in private and may bid 0K. Bids are final and revealed together. The highest bid wins. If the auctioneer ties for highest, they win. Otherwise, the first tied bidder clockwise from the auctioneer wins.</li>
            <li><strong>Fixed price:</strong> The auctioneer sets a price they can afford. The others get a chance in order to buy at that price. If all decline, the auctioneer must pay that price to the bank and keep the lot.</li></ul>
            <h3>Who gets paid?</h3><p>The buyer pays the auctioneer. When the auctioneer buys their own lot, they pay the bank instead. If nobody bids in an open or once-around auction, the auctioneer keeps the lot for free.</p>`
        } },
        { id: "double", label: { zh: "双拍", en: "Double" }, html: {
          zh: `<p>双拍（Double）把同一位艺术家的两幅画当作一组卖。第二张必须不是双拍，它决定整组的拍卖方式。</p><ul>
            <li><strong>自己配牌：</strong>先点选双拍，再选一张符合条件的画，然后点 Offer lot。两幅一起上拍，由你主持。</li>
            <li><strong>请别人补牌：</strong>也可以只上拍双拍。其他玩家顺时针轮流，可以从手牌选一幅符合条件的画，再点 Add painting，也可以点 Pass。补牌者主持拍卖并独得卖画收入，若自己买下则照常付给银行。拍卖结束后从补牌者的下一位继续。</li>
            <li><strong>无人补牌：</strong>最初上拍的人免费收下第一幅画。</li></ul>
            <p>如果双拍中的任一幅成了该艺术家本轮的第五幅，就立刻结算。已展示的两张或一张都不成交，来不及展示的配牌留在手里。</p>`,
          en: `<p>A Double sells two paintings by one artist as a single lot. Its companion cannot be another Double, and the companion sets the auction type.</p><ul>
            <li><strong>Pair your own cards:</strong> Select the Double first, then a matching companion, and press Offer lot. You auction both together.</li>
            <li><strong>Invite a companion:</strong> Offer the Double alone and give the others a turn in clockwise order. They can choose a matching card from their hand and press Add painting, or press Pass. The contributor runs the auction and keeps all proceeds if someone else buys. If they buy it themselves, they pay the bank as usual. The next turn starts after the contributor.</li>
            <li><strong>No companion:</strong> If everyone passes, the original seller keeps the first painting for free.</li></ul>
            <p>If either painting is that artist's fifth of the season, settle immediately. Neither revealed painting is sold, and a companion that was not revealed stays in hand.</p>`
        } },
        { id: "settlement", label: { zh: "结算", en: "Scoring" }, html: {
          zh: `<h3>什么时候结算？</h3><p>任一艺术家的第五幅画一展示，本轮立刻结束。收官的拍品不成交，但已展示的每幅画都计入人气。如果所有人手牌都用完，就这样做最后一次结算，不再拍最后一组。</p>
            <h3>银行怎么收画？</h3><ol><li>按本轮上拍张数排人气，同数时按市场从左到右的顺序：Lite Metal（●）、Yoko（◆）、Christin P.（▲）、Karl Gitter（■）、Krypto（✦）。</li><li>上过拍的艺术家中，前三位分别给自己的累计价值加 30K、20K、10K。</li><li>把画廊里的画全部卖给银行。只有本轮进前三的艺术家按累计价值付钱，其他画一律卖 0K。</li></ol>
            <p>市场上排按轮次列出历轮加值（单位 K），下排显示按当前排名估算的银行单价。单价是 0K 时，灰色的历轮加值不计入本轮。手牌也显示这个单价。</p>
            <p class="ma-help-example"><strong>举例：</strong>如果 Yoko（◆）此前累计 10K，这轮又排第二，每幅就卖 30K，画廊里的两幅合计得 60K。如果这轮没进前三，这两幅都卖 0K。</p>
            <h3>结算之后</h3><p>画廊清空，未上拍的手牌保留。如果还有下一轮，所有人点 Next Round 后，从结束本轮的玩家下一位开始。</p><p>终局时，最终现金(💰)等于起始 100K 加上银行收画与拍卖收入，再减去所有买画支出。未上拍的手牌不计分。所有人点 Confirm results 后才可重开。</p>`,
          en: `<h3>When does the season end?</h3><p>As soon as any artist's fifth painting is revealed, the season ends. The closing lot is not auctioned, but every revealed painting counts toward popularity. If all hands run out, settle the final season the same way without auctioning the closing lot.</p>
            <h3>What does the bank pay?</h3><ol><li>Rank artists by how many paintings they offered this season. Ties follow the left-to-right market order: Lite Metal (●), Yoko (◆), Christin P. (▲), Karl Gitter (■), Krypto (✦).</li><li>Among artists shown this season, add 30K, 20K and 10K to the lifetime values of first, second and third place.</li><li>Sell every gallery painting to the bank. The bank pays the artist's lifetime value only if they placed in the top three this season. Other paintings fetch nothing.</li></ol>
            <p>The market lists past bonuses in season order on the top line, in K. The bottom line and hand cards show the estimated bank price using the current ranking. When that price is 0K, the past bonuses are gray because they do not count this season.</p>
            <p class="ma-help-example"><strong>Example:</strong> If Yoko (◆) had earned 10K in earlier seasons and comes second this time, each painting sells for 30K, so two pay 60K. Outside the top three this season, those same two paintings pay nothing.</p>
            <h3>After settlement</h3><p>Clear galleries but keep unplayed cards. If another season remains, everyone presses Next Round, and play starts with the player clockwise from the one who ended the season.</p><p>The final cash (💰) balance is 100K plus bank sales and auction receipts, minus purchases. Unplayed cards are worth nothing. Everyone must press Confirm results before a new game can begin.</p>`
        } }
      ]
    });
    const explain = window.obgCreateExplain({
      gameId: "modern_art", root: () => document, attribute: "data-ma-explain", explanations: explanations,
      bypass: ["#modernArtHintBtn", "#modernArtHelpBtn", "#modernArtExplainBtn", ".obg-help-dialog"],
      onChange: active => byId("ExplainBtn").setAttribute("aria-pressed", String(active))
    });
    const name = playerId => view?.players.find(player => player.player_id === playerId)?.name || "Spectator";
    const artist = artistId => view.artists.find(entry => entry.id === artistId);
    const allowed = action => !pending && view?.legal_actions.includes(action);
    const isSettled = () => view.phase === "round_end" || view.game_over;
    const isCompanion = (cardId, firstId) => {
      const card = view.card_catalog[cardId];
      return card.artist === view.card_catalog[firstId].artist && card.kind !== "double";
    };
    const canSelect = cardId => allowed("offer") || (allowed("add") && isCompanion(cardId, view.auction.cards[0]));
    const hint = window.obgCreateHint({
      gameId: "modern_art", button: byId("HintBtn"), title: "Hint", render: renderHint,
      onOpen: () => { hideTip(); help.close(); explain.exit(); }
    });

    function projectMarket(counts) {
      const rank = [...view.artists].sort((first, second) => counts[second.id] - counts[first.id]);
      return Object.fromEntries(rank.map((painter, index) => {
        const history = view.values[painter.id].reduce((total, value) => total + value, 0);
        const bonus = counts[painter.id] > 0 ? [30, 20, 10][index] || 0 : 0;
        return [painter.id, { count: counts[painter.id], value: bonus ? history + bonus : 0 }];
      }));
    }

    function lotValue() {
      return view.auction.cards.reduce((total, cardId) => total + market[view.card_catalog[cardId].artist].value, 0);
    }

    function closesSeason(artistId, count) {
      return view.counts[artistId] + count >= 5 || view.players.every(player => player.player_id === view.you
        ? player.hand_count === count : player.hand_count === 0);
    }

    function offerHint() {
      const own = view.players.findIndex(player => player.player_id === view.you);
      const pick = view.hand.map(cardId => {
        const card = view.card_catalog[cardId];
        const count = view.counts[card.artist] + 1;
        const closes = closesSeason(card.artist, 1);
        const projected = projectMarket({ ...view.counts, [card.artist]: count });
        const gains = view.players.map(player => player.gallery.reduce((total, holdingId) => {
          const holding = view.card_catalog[holdingId].artist;
          return total + projected[holding].value - (closes ? 0 : market[holding].value);
        }, 0));
        const advantage = gains[own] - Math.max(...gains.filter((_, index) => index !== own));
        const value = projected[card.artist].value;
        const score = closes ? advantage : value + advantage - (card.kind === "double" ? 10 : 0);
        return { card, count, closes, value, score };
      }).sort((first, second) => second.score - first.score)[0];
      const painter = artist(pick.card.artist);
      return { ...pick, label: `${painter.name} (${painter.symbol}) · ${kinds[pick.card.kind]}` };
    }

    function renderHint(language) {
      const text = (zh, en) => esc(language === "zh" ? zh : en);
      const show = (zh, en) => `<p>${text(zh, en)}</p>`;
      const viewer = view?.players.find(player => player.player_id === view.you);
      if (!view) return show("开局后，这里会根据你的手牌和市场给建议。", "Start the game to get advice based on your hand and the market.");
      if (!viewer) return show("你正在观战，没有要做的决定。", "You are watching. There is no decision to make.");
      if (pending) return show("等服务器确认刚才的操作。", "Wait for your last move to be confirmed.");
      if (view.game_over) return show("看看终局账目，比较大家从卖画赚了多少。", "Compare the bank and auction income in the final ledger.");
      if (allowed("next_round")) {
        if (view.phase === "auction_end") return show(`看完 ${view.auction.paid}K 的成交结果，再点 Continue。`, `Review the ${view.auction.paid}K sale, then press Continue.`);
        if (view.final_results.length) return show("核对终局的收入和支出，再点 Confirm results。", "Check the final receipts and spending, then press Confirm results.");
        return show("看完本轮的银行收入，再点 Next Round。", "Review your bank proceeds, then press Next Round.");
      }
      if (allowed("offer")) {
        const pick = offerHint();
        if (pick.closes) return show(`可以用 ${pick.label} 结束本轮。它不会成交，先看当前藏品的结算价值。`, `Consider closing the season with ${pick.label}. It will not sell, so check the value of the paintings already in the galleries.`);
        if (pick.card.kind === "double") return show(`可以先选 ${pick.label}。手里若有同艺术家的普通拍卖牌，可以配成一组自己主持。`, `Consider selecting ${pick.label}. If you have a matching non-Double, pair them to run the sale yourself.`);
        return show(`可以先上拍 ${pick.label}。这会把该艺术家的本轮张数推到 ${pick.count}，按新排名估值为每幅 ${pick.value}K。`, `Consider offering ${pick.label}. It brings that artist to ${pick.count} this season and ${pick.value}K per painting at the resulting ranking.`);
      }
      if (view.phase === "double" && allowed("pass")) {
        if (!allowed("add")) return show("点 Pass。你没有可加入这次双拍的画。", "Pass. You have no matching painting to add to this Double.");
        const first = view.card_catalog[view.auction.cards[0]];
        const nextCount = view.counts[first.artist] + 1;
        if (closesSeason(first.artist, 1)) return show("如果此时结算对你有利，可以补牌结束本轮。否则点 Pass，别替对手锁定收益。", "Consider adding only if settling now helps you. Otherwise pass rather than locking in your rivals' proceeds.");
        const painter = artist(first.artist);
        const value = projectMarket({ ...view.counts, [first.artist]: nextCount })[first.artist].value;
        return show(`可以补一幅 ${painter.name} (${painter.symbol})。两幅合计暂估 ${2 * value}K，你会主持这次拍卖。`, `Consider adding a ${painter.name} (${painter.symbol}). The pair would currently be worth ${2 * value}K at the bank, and you would run the auction.`);
      }
      if (allowed("set_price")) {
        const value = lotValue();
        const price = Math.min(view.cash, Math.floor(value / 2));
        return show(`可以从 ${price}K 定价。整组当前估值 ${value}K，若无人买，你得付自己定的价格。`, `Consider asking ${price}K. The lot is currently worth ${value}K at the bank, and you must pay your own asking price if nobody buys.`);
      }
      if (allowed("bid") || allowed("buy") || allowed("pass")) {
        const value = lotValue();
        const bidLimit = Math.min(view.cash, Math.floor(value * (view.auction.auctioneer === view.you ? 0.4 : 0.7)));
        const cost = view.phase === "fixed" ? view.auction.price : view.auction.high_bid + 1;
        if (view.phase === "sealed") {
          return bidLimit > 0
            ? show(`暗拍可以考虑报 ${bidLimit}K 或更低。整组暂估 ${value}K，给自己留点利润。`, `Consider a sealed bid of ${bidLimit}K or less. The lot is currently worth ${value}K, so leave room for profit.`)
            : view.cash === 0 ? show("报 0K。你没有可用现金。", "Bid 0K. You have no cash to bid with.")
            : show("可以报 0K。按现在的排名，这组画还不值得花钱抢。", "Consider bidding 0K. On the current ranking this lot is not worth paying to chase.");
        }
        if (cost > view.cash && allowed("pass")) return show(`点 Pass。需要 ${cost}K，你只有 ${view.cash}K。`, `Pass. This costs ${cost}K and you only have ${view.cash}K.`);
        if ((allowed("buy") || allowed("bid")) && cost <= bidLimit) {
          return view.phase === "fixed"
            ? show(`可优先考虑以 ${cost}K 买入。当前银行估值是 ${value}K，但后面的人气还会变。`, `Consider buying at ${cost}K. The current bank estimate is ${value}K, but popularity can still change.`)
            : show(`可以先报 ${cost}K。整组暂估 ${value}K，让别人先决定要不要再加。`, `Consider bidding ${cost}K. The lot is currently worth ${value}K, so let someone else make the next raise.`);
        }
        return allowed("pass")
          ? show(`优先考虑 Pass。整组暂估 ${value}K，出到 ${cost}K 会压缩利润。`, `Consider passing. The lot is currently worth ${value}K and paying ${cost}K leaves less room for profit.`)
          : show(`先别加价。整组暂估 ${value}K，当前价格不值得追。`, `Hold off on raising. The lot is currently worth ${value}K and the price is not worth chasing.`);
      }
      if (view.phase === "sealed" && view.your_bid != null) return show(`你的 ${view.your_bid}K 暗标已锁定，等其他人提交。`, `Your ${view.your_bid}K bid is locked. Wait for the other bids.`);
      if (view.next_ready.includes(view.you)) return show("你已经确认，等其他人看完结果。", "You have confirmed. Wait for the other players to finish reviewing.");
      return view.current_turn
        ? show(`先等 ${name(view.current_turn)} 行动。`, `Wait for ${name(view.current_turn)} to act.`)
        : show("先等其他玩家完成拍卖。", "Wait for the other players to finish the auction.");
    }

    function describe(node, key, passive = false) {
      node.setAttribute("data-ma-explain", key);
      if (passive) {
        node.dataset.maTip = key;
        node.tabIndex = 0;
      }
      return node;
    }

    function artwork(cardId) {
      const card = view.card_catalog[cardId];
      const painter = artist(card.artist);
      const position = view.artists.indexOf(painter);
      const offset = Number(cardId.split("-").at(-1)) * 9;
      const motifs = [
        `<circle cx="${34 + offset}" cy="38" r="24" fill="${painter.color}"/><path d="M0 84 60 40 120 94v26H0Z" fill="#36565a"/>`,
        `<path d="M0 15h120v15H0Zm0 42h120v15H0Zm0 42h120v15H0Z" fill="${painter.color}"/><circle cx="${64 + offset}" cy="60" r="33" fill="#252f46" opacity=".8"/>`,
        `<path d="m${30 + offset} 8 70 95H4Z" fill="${painter.color}"/><path d="m80 5 37 65H42Z" fill="#263f51"/><circle cx="87" cy="94" r="18" fill="#c6a75f"/>`,
        `<path d="M0 30h120M0 60h120M0 90h120M30 0v120M60 0v120M90 0v120" stroke="#355246" stroke-width="3"/><path d="M${offset + 5} 32h52v52H5Z" fill="${painter.color}"/><path d="M63 63h50v50H63Z" fill="#d4af61"/>`,
        `<ellipse cx="${42 + offset}" cy="62" rx="32" ry="47" fill="${painter.color}"/><path d="M0 92 120 22v30L0 120Z" fill="#3a4b66"/><circle cx="88" cy="27" r="14" fill="#dbaf61"/>`
      ];
      return `<svg class="ma-artwork" viewBox="0 0 120 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="120" height="120" fill="#dfd1b4"/>${motifs[position]}</svg>`;
    }

    function paintingExplanation(cardId) {
      const card = view.card_catalog[cardId];
      const painter = artist(card.artist);
      const { count, value } = market[card.artist];
      const key = `painting-${cardId}`;
      const nameAndMark = `${painter.name} (${painter.symbol})`;
      explanations[key] = {
        zh: `${nameAndMark}。${isSettled() ? "这是没上拍的手牌，不参与结算。" : `本轮已展示 ${count} 幅，按当前排名每幅暂估 ${value}K。`}${kinds[card.kind]}：${auctionRules[card.kind].zh}`,
        en: `${nameAndMark}. ${isSettled() ? "This unplayed card did not sell to the bank." : `${count} shown this season, at ${value}K per painting if settled now.`} ${kinds[card.kind]}: ${auctionRules[card.kind].en}`
      };
      return key;
    }

    function painting(cardId, interactive = false) {
      const card = view.card_catalog[cardId];
      const painter = artist(card.artist);
      const node = document.createElement(interactive ? "button" : "div");
      node.className = `ma-painting${selection.includes(cardId) ? " ma-selected" : ""}`;
      node.innerHTML = `${artwork(cardId)}<span class="ma-painting-name">${esc(painter.symbol)} ${esc(painter.name)}</span><span class="ma-painting-kind">${esc(kinds[card.kind])}</span><strong class="ma-painting-value"></strong>`;
      if (interactive) {
        node.type = "button";
        node.dataset.maCard = cardId;
        node.addEventListener("click", () => selectCard(cardId));
        describe(node, `painting-${cardId}`);
      } else describe(node, paintingExplanation(cardId), true);
      updatePaintingValue(node, cardId);
      return node;
    }

    function updatePaintingValue(node, cardId) {
      const card = view.card_catalog[cardId];
      const value = market[card.artist].value;
      const badge = node.querySelector(".ma-painting-value");
      badge.hidden = isSettled();
      badge.textContent = badge.hidden ? "" : `${value}K`;
      node.setAttribute("aria-label", `${artist(card.artist).name}, ${kinds[card.kind]}${badge.hidden ? "" : `, estimated bank value ${value}K`}`);
    }

    function button(label, action, key, fields = {}) {
      const node = document.createElement("button");
      node.type = "button";
      node.textContent = label;
      node.disabled = !allowed(action);
      describe(node, key);
      node.addEventListener("click", () => send(action, fields));
      return node;
    }

    function send(type, fields = {}) {
      if (!allowed(type) || !view || explain.isActive()) return;
      pending = true;
      sendAction({ type, game_token: view.game_token, round: view.round, step: view.step, ...fields });
      clearTimeout(pendingTimer);
      pendingTimer = setTimeout(() => { pending = false; render(); }, 5000);
      render();
    }

    function selectCard(cardId) {
      if (Date.now() < suppressClickUntil || !canSelect(cardId) || explain.isActive()) return;
      if (selection.includes(cardId)) selection = [];
      else if (allowed("offer") && selection.length === 1 && view.card_catalog[selection[0]].kind === "double"
               && isCompanion(cardId, selection[0])) selection.push(cardId);
      else selection = [cardId];
      renderHand();
      explain.refresh();
    }

    function cancelSelection(restoreFocus = false) {
      if (!selection.length) return;
      const cardId = selection.at(-1);
      selection = [];
      renderHand();
      if (restoreFocus) byId("Hand").querySelector(`[data-ma-card="${CSS.escape(cardId)}"]`)?.focus({ preventScroll: true });
      explain.refresh();
    }

    function renderHand() {
      const hand = byId("Hand");
      const controls = byId("Selection");
      let cards = [...hand.querySelectorAll("[data-ma-card]")];
      const anchor = cards.find(card => {
        const bounds = card.getBoundingClientRect();
        return bounds.bottom > 0 && bounds.top < window.innerHeight;
      });
      const anchorTop = anchor?.getBoundingClientRect().top;
      const focusedId = controls.contains(document.activeElement) ? document.activeElement.id : null;
      if (cards.length !== view.hand.length || cards.some((card, index) => card.dataset.maCard !== view.hand[index])) {
        cards = view.hand.map(cardId => painting(cardId, true));
        hand.replaceChildren(...cards, controls);
      }
      const doubleId = selection.length === 1 && view.card_catalog[selection[0]].kind === "double" ? selection[0] : null;
      for (const card of cards) {
        const cardId = card.dataset.maCard;
        paintingExplanation(cardId);
        updatePaintingValue(card, cardId);
        const selected = selection.includes(cardId);
        card.classList.toggle("ma-selected", selected);
        card.classList.toggle("ma-companion", Boolean(doubleId && isCompanion(cardId, doubleId)));
        card.setAttribute("aria-pressed", String(selected));
        card.disabled = !canSelect(cardId);
      }
      byId("HandSection").classList.toggle("hidden", view.cash === null);
      byId("HandCount").textContent = `${view.hand.length} ${view.hand.length === 1 ? "painting" : "paintings"} · Private`;
      const note = byId("HandNote");
      note.textContent = view.final_results.length ? "Unplayed paintings do not count toward your total."
        : !view.hand.length ? "No paintings left in hand."
        : view.phase === "double" && allowed("add") ? "Choose a matching painting to add."
        : allowed("offer") ? "Choose a painting to auction." : "";
      controls.replaceChildren();
      controls.classList.toggle("hidden", !selection.length);
      if (selection.length) {
        const label = document.createElement("span");
        const add = view.phase === "double";
        let detail = "";
        if (closesSeason(view.card_catalog[selection[0]].artist, selection.length)) detail = " · Ends the season without a sale";
        else if (doubleId) detail = cards.some(card => card.classList.contains("ma-companion")) ? " · Pair a marked card or offer alone" : " · Offer alone to invite a companion";
        label.textContent = `${selection.length} selected${detail}`;
        const confirm = button(add ? "Add painting" : "Offer lot", add ? "add" : "offer", "confirm",
          add ? { card: selection[0] } : { cards: [...selection] });
        confirm.id = "modernArtConfirmBtn";
        confirm.classList.add("ma-primary");
        const cancel = document.createElement("button");
        cancel.id = "modernArtCancelBtn";
        cancel.type = "button";
        cancel.textContent = "Cancel";
        describe(cancel, "cancel");
        cancel.addEventListener("click", () => cancelSelection(true));
        controls.append(label, confirm, cancel);
        const columns = getComputedStyle(hand).gridTemplateColumns.split(" ").length;
        const selectedIndex = view.hand.indexOf(selection[selection.length - 1]);
        const rowEnd = Math.min(cards.length - 1, Math.floor(selectedIndex / columns) * columns + columns - 1);
        hand.insertBefore(controls, cards[rowEnd].nextSibling);
      }
      if (focusedId) document.getElementById(focusedId)?.focus({ preventScroll: true });
      if (anchor?.isConnected) window.scrollBy(0, anchor.getBoundingClientRect().top - anchorTop);
    }

    function renderMarket() {
      const settled = isSettled();
      byId("MarketCaption").textContent = settled ? "Past bonuses · Bank price (K)" : "Past bonuses · Est. price (K)";
      byId("Market").replaceChildren(...view.artists.map(painter => {
        const node = document.createElement("div");
        const { count, value } = market[painter.id];
        const canClose = count === 4 && !settled;
        node.className = `ma-artist${canClose ? " ma-closing" : ""}`;
        node.style.setProperty("--artist", painter.color);
        const history = view.values[painter.id].slice(0, view.round - 1);
        const pastBonuses = (history.length ? history : ["—"]).map(bonus => `<span>${bonus}</span>`).join("");
        node.innerHTML = `<span class="ma-artist-name"><span class="ma-artist-mark">${esc(painter.symbol)}</span> ${esc(painter.name)}</span>
          <div class="ma-market-stat">
            <div class="ma-market-history${value === 0 ? " ma-inactive" : ""}">${pastBonuses}</div>
            <div class="ma-market-current"><span>${count}/5</span><strong>${value}K</strong></div>
          </div>
          <div class="ma-popularity" aria-hidden="true">${Array.from({ length: 5 }, (_, index) => `<span class="${index < count ? "ma-filled" : ""}"></span>`).join("")}</div>`;
        const key = `artist-${painter.id}`;
        const nameAndMark = `${painter.name} (${painter.symbol})`;
        const earned = history.map(bonus => `${bonus}K`).join(" / ");
        node.setAttribute("role", "group");
        node.setAttribute("aria-label", `${nameAndMark}, ${earned ? `past bonuses: ${earned}` : "no past bonuses"}, ${count} offered, ${value}K per painting`);
        explanations[key] = {
          zh: `${nameAndMark} 本轮已展示 ${count} 幅，单幅${settled ? "结算" : "暂估"} ${value}K。${earned ? `历轮加值：${earned}。` : "尚无历史加值。"}${value === 0 && earned ? "本轮不计入这些加值。" : ""}${canClose ? "下一幅会结束本轮。" : ""}`,
          en: `${nameAndMark} has ${count} paintings shown at ${value}K each ${settled ? "at settlement" : "if settled now"}. ${earned ? `Earlier season bonuses: ${earned}.` : "No earlier bonuses yet."}${value === 0 && earned ? " These bonuses do not count this season." : ""}${canClose ? " The next painting ends the season." : ""}`
        };
        return describe(node, key, true);
      }));
    }

    function renderPlayers() {
      byId("Players").replaceChildren(...view.players.map((player, index) => {
        const node = document.createElement("div");
        node.className = `ma-player${player.player_id === view.you ? " ma-you" : ""}`;
        const status = view.next_ready.includes(player.player_id) ? "Reviewed"
          : view.phase === "sealed" && view.auction.submitted.includes(player.player_id) ? "Bid sealed"
          : !view.game_over && view.current_turn === player.player_id ? "To act" : "";
        const holdings = view.artists.map(painter => ({ painter, count: player.gallery.filter(cardId => view.card_catalog[cardId].artist === painter.id).length })).filter(entry => entry.count);
        const chips = holdings.map(({ painter, count }) => `<span class="ma-gallery-count" aria-label="${esc(painter.name)}: ${count}" style="--artist:${painter.color}">${esc(painter.symbol)} ${count}</span>`).join("");
        node.style.setProperty("--collector", ["#efca8b", "#8ac6da", "#e9a4a0", "#a9cfaa", "#c2aaf1"][index]);
        node.innerHTML = `<div class="ma-player-top"><span class="ma-player-name">${esc(player.name)}${player.player_id === view.you ? " · You" : ""}</span><span class="ma-player-meta">${player.hand_count} in hand</span></div><div class="ma-player-gallery">${chips || '<span class="ma-muted">No paintings</span>'}${status ? `<span class="ma-player-status">${status}</span>` : ""}</div>`;
        const key = `gallery-${player.player_id}`;
        const collection = holdings.map(({ painter, count }) => `${painter.name} (${painter.symbol}) × ${count}`).join(", ");
        explanations[key] = {
          zh: `${player.name} 有 ${player.hand_count} 张手牌。${collection ? `已买下 ${collection}。` : "还没有买画。"}${explanations.galleries.zh}`,
          en: `${player.name} has ${player.hand_count} cards in hand. ${collection ? `Their gallery holds ${collection}.` : "They have not bought any paintings."} ${explanations.galleries.en}`
        };
        return describe(node, key, true);
      }));
    }

    function renderAuction() {
      const auction = view.auction;
      const active = Boolean(auction && !isSettled());
      byId("Auction").classList.toggle("hidden", !active);
      const lot = byId("Lot");
      const revealed = byId("RevealedBids");
      const actions = byId("AuctionButtons");
      lot.replaceChildren();
      revealed.replaceChildren();
      actions.replaceChildren();
      if (!active) return;
      const sold = view.phase === "auction_end";
      byId("AuctionKind").textContent = sold ? `${kinds[auction.kind]} · Sale complete`
        : view.phase === "double" ? "Double · Awaiting companion" : `${kinds[auction.kind]} · Lot est. ${lotValue()}K`;
      lot.append(...auction.cards.map(cardId => painting(cardId)));
      let text = "";
      if (sold) {
        text = `${name(auction.buyer)} bought the lot for ${auction.paid}K.`;
        if (auction.paid) text += ` Paid to ${auction.auctioneer === auction.buyer ? "the bank" : name(auction.auctioneer)}.`;
      } else if (view.phase === "double") text = `${name(auction.origin)} offered a Double. ${name(view.current_turn)} may add a matching painting.`;
      else if (view.phase === "price") text = `${name(auction.auctioneer)} sets the asking price.`;
      else if (view.phase === "fixed") text = `${name(auction.auctioneer)} asks ${auction.price}K. ${name(view.current_turn)} may buy or pass.`;
      else if (view.phase === "sealed") text = `${auction.submitted.length} of ${view.players.length} bids sealed.${view.your_bid != null ? ` Your bid: ${view.your_bid}K.` : ` Auctioneer: ${name(auction.auctioneer)}.`}`;
      else text = `${auction.high_bid ? `High bid: ${auction.high_bid}K by ${name(auction.high_bidder)}.` : `No bids yet. ${name(auction.auctioneer)} is selling.`}${auction.passed.length ? ` Passed: ${auction.passed.map(name).join(", ")}.` : ""}`;
      byId("AuctionInfo").textContent = text;
      if (auction.kind === "sealed" && sold) {
        view.players.forEach(player => {
          const bid = document.createElement("span");
          bid.className = player.player_id === view.you ? "ma-you" : "";
          bid.textContent = `${player.name}${player.player_id === view.you ? " · You" : ""}: ${auction.bids[player.player_id]}K`;
          revealed.append(bid);
        });
      }
      const pricing = view.legal_actions.includes("set_price");
      const bidding = view.legal_actions.includes("bid");
      byId("BidForm").classList.toggle("hidden", !bidding && !pricing);
      const amount = byId("Amount");
      if (bidding || pricing) {
        const minimum = pricing || view.phase === "sealed" ? 0 : auction.high_bid + 1;
        amount.min = String(minimum);
        amount.max = String(view.cash);
        amount.disabled = pending;
        if (!amount.value || Number(amount.value) < minimum || Number(amount.value) > view.cash) amount.value = String(minimum);
      }
      byId("BidBtn").textContent = pricing ? "Set price" : view.phase === "sealed" ? "Seal bid" : auction.high_bid ? "Raise bid" : "Bid";
      byId("BidBtn").disabled = pending || (!bidding && !pricing);
      const type = auction.kind;
      if (auctionRules[type]) {
        explanations.bid_action = {
          zh: `${explanations.bid.zh}${auctionRules[type].zh}`,
          en: `${explanations.bid.en} ${auctionRules[type].en}`
        };
      }
      describe(amount, "bid_action");
      describe(byId("BidBtn"), "bid_action");
      if (view.legal_actions.includes("buy")) {
        explanations.buy = {
          zh: `支付 ${auction.price}K 买下整组，放入你的画廊。按目前排名，银行暂估整组 ${lotValue()}K，但最终以结算时排名为准。`,
          en: `Pay ${auction.price}K to add the whole lot to your gallery. The bank estimate is ${lotValue()}K right now, but the payout depends on the final ranking.`
        };
        const buy = button(`Buy · ${auction.price}K`, "buy", "buy");
        buy.classList.add("ma-primary");
        actions.append(buy);
      }
      if (view.legal_actions.includes("pass")) actions.append(button("Pass", "pass", `pass_${view.phase}`));
      if (sold && view.legal_actions.includes("next_round")) actions.append(nextButton("Continue"));
    }

    function nextButton(label) {
      const next = button(label, "next_round", "next");
      next.id = "modernArtNextBtn";
      next.classList.add("ma-primary");
      return next;
    }

    function renderResults() {
      const result = byId("Results");
      result.replaceChildren();
      const summary = view.round_summary;
      result.classList.toggle("hidden", !summary);
      if (!summary) return;
      const heading = document.createElement("h3");
      heading.className = "ma-caption";
      const final = view.final_results.length > 0;
      heading.textContent = final ? "Final ledger" : `Season ${view.round} · Bank sales`;
      result.append(heading);
      if (view.auction?.cards.length) {
        const last = view.card_catalog[view.auction.cards.at(-1)];
        const painter = artist(last.artist);
        const closing = document.createElement("p");
        closing.className = "ma-context";
        closing.textContent = summary.counts[last.artist] === 5 ? `${painter.name} (${painter.symbol}) reached five. The closing lot is not sold.` : "All players ran out of cards. The closing lot is not sold.";
        result.append(closing);
      }
      const rows = final ? [...view.final_results].sort((first, second) => second.total - first.total) : summary.rows;
      rows.forEach(row => {
        const node = document.createElement("div");
        node.className = `ma-result-row${row.player_id === view.you ? " ma-you" : ""}`;
        const label = `${esc(name(row.player_id))}${row.player_id === view.you ? " · You" : ""}${view.winner.includes(row.player_id) ? " · Winner" : ""}`;
        const payout = final ? `${row.total}K` : `+${row.income}K`;
        const details = final ? `<div class="ma-ledger"><span>Start <b>${row.initial}K</b></span><span>Bank <b>+${row.income}K</b></span><span>Auctions <b>+${row.sales}K</b></span><span>Purchases <b>−${row.spent}K</b></span></div><span class="ma-muted">Bank by season: ${row.round_income.map(income => `${income}K`).join(" / ")}</span>`
          : `<span class="ma-muted">${row.cards.length ? view.artists.map(painter => {
            const count = row.cards.filter(cardId => view.card_catalog[cardId].artist === painter.id).length;
            return count ? `${esc(painter.name)}: ${count} × ${summary.values[painter.id]}K` : "";
          }).filter(Boolean).join(" · ") : "No paintings to sell"}</span>`;
        node.innerHTML = `<div class="ma-result-total"><strong>${label}</strong><strong>${payout}</strong></div>${details}`;
        result.append(node);
      });
      if (view.legal_actions.includes("next_round")) {
        const actions = document.createElement("div");
        actions.className = "ma-buttons ma-result-actions";
        actions.append(nextButton(final ? "Confirm results" : "Next Round"));
        result.append(actions);
      }
      if (view.game_over && view.players.some(player => player.player_id === view.you)) {
        const again = document.createElement("button");
        again.type = "button";
        again.id = "modernArtPlayAgainBtn";
        again.textContent = "Play Again";
        again.className = "ma-primary";
        again.disabled = pending;
        describe(again, "play_again");
        again.addEventListener("click", () => {
          if (pending || !view.game_over || explain.isActive()) return;
          pending = true;
          socket.emit("room:start", { config: {} });
          clearTimeout(pendingTimer);
          pendingTimer = setTimeout(() => { pending = false; render(); }, 5000);
          render();
        });
        result.append(again);
      }
    }

    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      byId("Season").textContent = `SEASON ${view.round} / 4`;
      byId("Cash").textContent = view.cash === null ? "Spectator" : `💰 ${view.cash}K`;
      if (view.cash !== null) describe(byId("Cash"), "cash", true);
      else {
        byId("Cash").removeAttribute("data-ma-tip");
        byId("Cash").removeAttribute("data-ma-explain");
        byId("Cash").removeAttribute("tabindex");
      }
      const status = byId("Status");
      status.classList.toggle("ma-active", !pending && view.legal_actions.length > 0);
      status.textContent = view.game_over ? "Game over" : pending ? "Sending…"
        : allowed("offer") ? "Your turn to sell" : allowed("next_round") ? "Your review"
        : view.legal_actions.length ? "Your decision" : view.next_ready.includes(view.you) ? "Reviewed · Waiting for others"
        : view.phase === "sealed" && view.your_bid != null ? "Bid sealed · Waiting for others"
        : view.current_turn ? `Waiting for ${name(view.current_turn)}` : "Waiting for others";
      market = isSettled()
        ? Object.fromEntries(view.artists.map(painter => [painter.id, { count: view.counts[painter.id], value: view.round_summary.values[painter.id] }]))
        : projectMarket(view.counts);
      renderMarket();
      renderPlayers();
      renderAuction();
      renderResults();
      renderHand();
      byId("Log").replaceChildren(...view.log.slice(-70).reverse().map(entry => {
        const node = document.createElement("li");
        node.textContent = `Season ${entry.round} · ${entry.text}`;
        return node;
      }));
      explain.refresh();
      hint.refresh();
    }

    function hideTip() {
      clearTimeout(tooltipTimer);
      byId("Tooltip").classList.add("hidden");
    }

    function showTip(node, transient) {
      if (explain.isActive() || help.isOpen() || hint.isOpen()) return;
      const entry = explanations[node.dataset.maTip];
      if (!entry) return;
      hideTip();
      const tip = byId("Tooltip");
      tip.textContent = entry[window.obgHelpLang()] || entry.en;
      tip.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      const bounds = tip.getBoundingClientRect();
      tip.style.left = `${Math.max(10, Math.min(innerWidth - bounds.width - 10, rect.left))}px`;
      tip.style.top = `${Math.max(10, Math.min(innerHeight - bounds.height - 10, rect.bottom + 6))}px`;
      if (transient) tooltipTimer = setTimeout(hideTip, 3000);
    }

    function reset() {
      view = null;
      activeRoom = null;
      selection = [];
      pending = false;
      clearTimeout(pendingTimer);
      help.close();
      hint.close();
      explain.exit();
      hideTip();
      byId("Lobby").classList.remove("hidden");
      byId("Table").classList.add("hidden");
    }

    function renderState(data) {
      if (data?.game_type !== "modern_art" || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState?.room_id && currentRoomState.room_id !== data.room_id) return;
      const changed = activeRoom !== data.room_id || view?.you !== data.view.you || view?.game_token !== data.view.game_token || view?.step !== data.view.step;
      activeRoom = data.room_id;
      view = data.view;
      pending = false;
      clearTimeout(pendingTimer);
      if (changed) { selection = []; byId("Amount").value = ""; }
      hideTip();
      render();
    }

    function syncRoom(room) {
      if (!room || room.game_type !== "modern_art" || room.status === "lobby" || (activeRoom && room.room_id !== activeRoom)) reset();
    }

    byId("HelpBtn").addEventListener("click", () => { hideTip(); explain.exit(); hint.close(); help.open(); });
    byId("HintBtn").addEventListener("click", () => hint.open());
    byId("ExplainBtn").addEventListener("click", () => { hideTip(); explain.toggle(); });
    byId("BidForm").addEventListener("submit", event => {
      event.preventDefault();
      if (explain.isActive()) return;
      const amount = Number(byId("Amount").value);
      if (byId("Amount").value.trim() && Number.isSafeInteger(amount) && amount >= 0) send(allowed("set_price") ? "set_price" : "bid", { amount });
    });
    panel.addEventListener("pointerdown", event => {
      if (gesture) return;
      suppressClickUntil = 0;
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    });
    window.addEventListener("pointermove", event => {
      if (gesture?.id === event.pointerId && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 8) gesture.moved = true;
    });
    for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, event => {
      if (gesture?.id !== event.pointerId) return;
      if (gesture.moved || type === "pointercancel") suppressClickUntil = Date.now() + 400;
      gesture = null;
    });
    panel.addEventListener("click", event => {
      if (Date.now() >= suppressClickUntil) return;
      event.preventDefault();
      event.stopPropagation();
    }, true);
    panel.addEventListener("click", event => {
      const passive = event.target.closest("[data-ma-tip]");
      if (passive && !event.target.closest("button,input,select")) { showTip(passive, true); return; }
      if (!event.target.closest("button,input,select,label,summary,.ma-selection")) cancelSelection();
    });
    panel.addEventListener("pointerover", event => {
      const node = event.target.closest("[data-ma-tip]");
      if (event.pointerType === "mouse" && node && !node.contains(event.relatedTarget)) showTip(node, false);
    });
    panel.addEventListener("pointerout", event => {
      const node = event.target.closest("[data-ma-tip]");
      if (event.pointerType === "mouse" && node && !node.contains(event.relatedTarget)) hideTip();
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !event.defaultPrevented) { hideTip(); cancelSelection(true); }
    });
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", () => {
      hideTip();
      if (selection.length) { renderHand(); explain.refresh(); }
    });
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => { if (pending) { pending = false; clearTimeout(pendingTimer); render(); } });
    window.renderModernArtGameState = renderState;
    window.showModernArtHeaderActions = visible => { byId("HeaderActions").style.display = visible ? "flex" : "none"; if (!visible) reset(); };
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined"
        && lastGameStatePayload?.room_id === currentRoomState?.room_id && currentRoomState?.status !== "lobby") renderState(lastGameStatePayload);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
