(function () {
  "use strict";

  function init() {
    const GAME_ID = "machi_koro";
    const byId = (suffix) => document.getElementById(`machiKoro${suffix}`);
    const panel = byId("Panel");
    if (!panel || panel.dataset.mkReady) return;
    panel.dataset.mkReady = "true";
    const icons = { grain: "🌾", animal: "🐄", shop: "🍞", restaurant: "☕", resource: "⚙", factory: "🏭", market: "🍎", boat: "⚓", company: "▤", major: "🏢" };
    const landmarkIcons = { train_station: "🚂", shopping_mall: "🛍", amusement_park: "🎡", radio_tower: "📡", harbor: "⚓", airport: "✈" };
    const dieFaces = ["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
    const payouts = {
      wheat_field: "+1", ranch: "+1", bakery: "+1", cafe: "Take 1", convenience_store: "+3", forest: "+1", mine: "+5",
      family_restaurant: "Take 2", apple_orchard: "+3", stadium: "Take 2 / rival", tv_station: "Take 5", business_center: "Exchange",
      cheese_factory: "3 × 🐄", furniture_factory: "3 × ⚙", produce_market: "2 × 🌾", sushi_bar: "Take 3 · ⚓",
      flower_garden: "+1", flower_shop: "1 × garden", pizza_joint: "Take 1", hamburger_stand: "Take 1", mackerel_boat: "+3 · ⚓",
      tuna_boat: "+2 dice · ⚓", food_warehouse: "2 × ☕", publisher: "🍞 + ☕ tax", tax_office: "Half tax",
      corn_field: "+1 early", general_store: "+2 early", vineyard: "+3", demolition_company: "Demolish +8", loan_office: "Pay 2",
      moving_company: "Gift +4", winery: "6 × vineyard", soda_bottling_plant: "All ☕", french_restaurant: "Take 5 late",
      private_club: "Take all late", exhibit_hall: "Activate", park: "Equal shares", renovation_company: "Close + tax", tech_startup: "Invest / tax"
    };
    let view = null;
    let activeRoom = null;
    let selected = null;
    let filter = "all";
    let cityOwner = null;
    let inFlight = false;
    let requestTimer = null;
    let tooltipTimer = null;
    let gesture = null;
    let suppressClick = false;
    let lobbyRoom = null;
    const explanations = {
      settings: { zh: "可选择原版、港口、豪华街，或同时加入两套扩展。可变市场保持十种设施，抽到重复类型时叠放。全设施市场是另一种可选设置。", en: "Choose Base, Harbor, Millionaire's Row, or both expansions. The variable market draws until ten different establishment types are available, stacking duplicates. The full market is an alternative setup." },
      dice: { zh: "骰子(🎲)的合计点数决定设施触发。蓝色在任何人的回合触发，绿色和紫色仅在自己的回合触发，红色仅在对手回合收费。港口可能使触发总和增加二，但不会改变骰子本身或对子。", en: "Dice (🎲) determine activation. Blue works on anyone's turn, green and purple on your turn, and red on opponents' turns. Harbor can add two to the activation total, but never changes the dice or doubles." },
      landmarks: { zh: "地标(★)不限建造顺序。率先完成全部地标立即获胜。含港口扩展需要六座，否则需要四座。市政厅不是地标，不计入玉米田、杂货店或餐厅的门槛。", en: "Landmarks (★) may be built in any order. Complete all of them to win immediately: six with Harbor, otherwise four. City Hall is not a landmark and never counts toward establishment thresholds." },
      market: { zh: "每回合可以购买一张设施或建造一座地标，也可跳过。金币(💰)支付费用。紫色重要设施每种每人限一张。贷款公司价格为负五，建造时反而获得五金币。", en: "Each turn, buy one establishment or build one landmark, or pass. Pay its price in coins (💰). Each city may own only one purple Major of each type. Loan Office costs minus five, so building it earns five coins." },
      roll: { zh: "掷一颗骰子(🎲)。已建火车站时也可以选择掷两颗，点数相加。", en: "Roll one die (🎲), or choose two dice if you have built your Train Station. Add their values together." },
      reroll: { zh: "广播塔可以重掷全部骰子一次。最终骰点用于触发及判定游乐园的对子额外回合。", en: "Radio Tower rerolls all dice once. The final dice determine income and any doubles extra turn from Amusement Park." },
      keep: { zh: "保留当前骰点，继续处理港口和设施收益。", en: "Keep these dice and continue to Harbor and income resolution." },
      harbor: { zh: "骰点总和至少十且已建港口时，可以选择将触发总和加二，或保留原点数。", en: "With a Harbor and a dice total of at least ten, choose whether to add two to the activation total." },
      pass: { zh: "本回合不建造，直接结束建造步骤。若已建机场，获得十金币，然后仍可投资科技公司。", en: "Build nothing this turn. A built Airport pays ten coins. You may still invest in Tech Startup afterward." },
      invest: { zh: "可以向科技公司投资一金币，或不投资。累计投资不可用于建造，科技公司触发时向每位对手收取等额金币。", en: "Invest exactly one coin in Tech Startup or skip. Invested coins cannot buy anything. When the Startup activates, take your invested amount from every opponent." },
      next: { zh: "一轮所有玩家及其额外回合结束后暂停展示结算，所有玩家点击 Next Round 后继续。", en: "After all players and their extra turns finish, the game pauses for a round review. Continue only after everyone selects Next Round." },
      city: { zh: "查看这座城市的金币(💰)、已建地标(★)和设施。投资(↗)为科技公司累积的不可花费金币。条纹设施正在装修，下次符合触发条件时只移除装修标记而不产生效果。点击玩家可查看其城市。", en: "Inspect this city's coins (💰), built landmarks (★), and establishments. Investment (↗) is the Tech Startup's unspendable capital. Striped cards are closed for renovation. Their next activation reopens them without an effect. Select a player to inspect their city." },
      activate: { zh: "同阶段的多张设施可以选择结算顺序。先结算红色收费，再处理蓝色和绿色，最后紫色。已结算的卡不会因为后来交换到新主人而再次触发。", en: "Choose the order of simultaneous effects within a stage. Red charges first, then blue and green, then purple. A card never activates again just because its owner changes." },
      choose: { zh: "在卡牌附近选择目标并确认。此处只列出服务器允许的选项。装修状态随交换或赠送的设施一起转移。", en: "Choose an allowed target and confirm here. Options come from the server. Renovation tokens travel with exchanged or gifted establishments." }
    };
    const MACHI_KORO_HELP = {
      gameId: GAME_ID,
      compact: true,
      title: { zh: "骰子街 · 原版与扩展", en: "Machi Koro · Base & Expansions" },
      basic: {
        win: { zh: "率先建成全部地标(★)获胜，港口版需要六座，其他版本需要四座。", en: "Win by completing all landmarks (★), six with Harbor or four without it." },
        turn: { zh: "每回合掷骰子(🎲)、按点数结算设施收益，再用金币(💰)购买一张设施或建造一座地标，也可以不建造。", en: "Each turn roll dice (🎲), resolve establishments, then spend coins (💰) to buy one establishment or build one landmark, or build nothing." },
        key: { zh: "围绕常见骰点与连锁收益发展城市，同时留意餐厅收费和地标竞速。", en: "Build a reliable income engine around likely dice totals while watching restaurant fees and the landmark race." }
      },
      sections: [
        { id: "flow", label: { zh: "一回合", en: "Your turn" }, html: {
          zh: `<p>每人从三金币、一张麦田和一张面包店开始，按座位顺序轮流行动。你的回合分为以下几步。</p>
            <ol><li><strong>掷骰：</strong>默认掷一颗骰子，建成火车站后也可掷两颗并相加。若有广播塔，先决定是否重掷，再决定是否使用港口加二。</li><li><strong>结算：</strong>所有人检查设施上的触发点数，按下表顺序收钱或付钱。同阶段有多张可结算牌时，你可以选择先后顺序。</li><li><strong>建造：</strong>用结算后的金币购买一张设施或一座地标，也可以什么都不建。建成最后一座地标立即获胜。</li><li><strong>结束：</strong>若有科技公司，可再决定是否投资。若游乐园满足条件，自己再行动一回合，否则轮到下家。</li></ol>
            <table><caption>设施颜色决定何时生效</caption><thead><tr><th>颜色</th><th>谁的回合</th><th>结算位置</th></tr></thead><tbody><tr><td>红色餐饮</td><td>对手回合</td><td>最先向当前玩家收费</td></tr><tr><td>蓝色产业</td><td>任何人回合</td><td>红色之后，从银行收钱</td></tr><tr><td>绿色设施</td><td>自己回合</td><td>与自己的蓝色设施一起处理</td></tr><tr><td>紫色重要设施</td><td>自己回合</td><td>蓝绿之后，执行卡牌效果</td></tr></tbody></table>
            <p>红色收费从当前玩家右手边开始，按逆时针依次支付。钱不够就付清现有金币，不欠债，也不用后来的收入补付。例如你只有一金币，却要付两金币，就先付一金币，再领取麦田等设施的收入。</p><p>一轮要等每个人及其额外回合都结束，才展示本轮金币变化和建造项目。所有人点 Next Round 后进入下一轮。</p>`,
          en: `<p>Each player starts with three coins, a Wheat Field and a Bakery. Take turns in seat order, following these steps.</p>
            <ol><li><strong>Roll:</strong> Roll one die, or choose two and add them if you have Train Station. With Radio Tower, decide whether to reroll before deciding on Harbor's +2.</li><li><strong>Resolve:</strong> Check the activation totals on everyone's establishments, following the color order below. When several of your cards can resolve together, you may choose their order.</li><li><strong>Build:</strong> Spend the coins you now hold on one establishment or one landmark, or build nothing. Your last landmark wins immediately.</li><li><strong>Finish:</strong> If you own Tech Startup, decide whether to invest. Take an extra turn if Amusement Park qualifies, otherwise play passes to the next player.</li></ol>
            <table><caption>Color determines when an establishment works</caption><thead><tr><th>Color</th><th>Whose turn?</th><th>Resolution</th></tr></thead><tbody><tr><td>Red restaurants</td><td>An opponent's</td><td>Charge the active player first</td></tr><tr><td>Blue industries</td><td>Anyone's</td><td>Collect from the bank after red</td></tr><tr><td>Green businesses</td><td>Your own</td><td>Resolve with your own blue cards</td></tr><tr><td>Purple Majors</td><td>Your own</td><td>Use their effects after blue and green</td></tr></tbody></table>
            <p>Pay red owners counter-clockwise, starting with the player to your right. If you cannot afford a charge, pay only what you hold. You never owe the rest or pay it from later income. For example, with one coin and a two-coin fee, pay one first, then collect any Wheat Field income.</p><p>A round ends after everyone and all extra turns finish. Review coin changes and new buildings, then everyone selects Next Round to continue.</p>`
        } },
        { id: "market", label: { zh: "建造与组合", en: "Build & combine" }, html: {
          zh: `<h3>每回合只能建一个</h3><p>在 Town market 买设施，在 Landmarks 建地标。支付标价后，新建筑立刻归你，但不会补领本次已结算过的设施收入。紫色重要设施每种最多拥有一张，其他设施可以重复购买。</p><ul><li><strong>全设施市场：</strong>所有启用的设施类型都在市场上，买完的牌堆不再补充。</li><li><strong>可变市场：</strong>从混合牌库翻出十种不同设施，重复类型叠放。某一堆买空后继续翻牌，补足十种，牌库用完后就不再补充。</li></ul>
            <h3>先看你已有的组合</h3><ul><li><strong>奶酪工厂：</strong>每张自有畜牧设施带来三金币，例如两张牧场让每张奶酪工厂在七点时收六金币。</li><li><strong>家具工厂：</strong>每张自有资源设施带来三金币。森林和矿山都算资源。</li><li><strong>果蔬市场：</strong>每张自有农作物带来两金币。扩展中的花店、食品仓库和汽水工厂也按指定类别或设施数量获利。</li></ul><p>选择骰数也要配合城市：一骰覆盖一至六点，两骰覆盖二至十二点，其中七点最常见。不要只看单张牌收入高，还要看你能否掷到它，以及对手会不会先收走你的钱。</p>
            <h3>原版紫色设施</h3><ul><li><strong>体育场：</strong>向每位对手收两金币。</li><li><strong>电视台：</strong>选一名对手收五金币。</li><li><strong>商务中心：</strong>可用一张自有非紫色设施换对手一张非紫色设施，也可不换。对手余额不足时，收费设施只能收到对方现有的钱。</li></ul>`,
          en: `<h3>One build per turn</h3><p>Buy establishments in Town market and landmarks in Landmarks. Pay the listed cost to own the building immediately, but do not repeat income already resolved this turn. You may own at most one of each purple Major. Other establishments can be bought repeatedly.</p><ul><li><strong>Full market:</strong> All enabled types are available. An exhausted stack is not refilled.</li><li><strong>Variable market:</strong> Reveal cards from a mixed deck until ten different types are available, stacking duplicates. When a stack empties, reveal more cards to restore ten types, until the deck runs out.</li></ul>
            <h3>Build on what you own</h3><ul><li><strong>Cheese Factory:</strong> Earn three coins per animal establishment you own. With two Ranches, each Cheese Factory pays six on a seven.</li><li><strong>Furniture Factory:</strong> Earn three per resource establishment you own. Both Forest and Mine count.</li><li><strong>Produce Market:</strong> Earn two per grain establishment you own. Expansion cards such as Flower Shop, Food Warehouse and Soda Bottling Plant also depend on particular types or categories.</li></ul><p>Match your dice to your city. One die covers one to six. Two dice cover two to twelve, with seven most likely. A large printed payout is not enough if you cannot roll its total or opponents collect your cash first.</p>
            <h3>Base-game Majors</h3><ul><li><strong>Stadium:</strong> Take two coins from each opponent.</li><li><strong>TV Station:</strong> Choose one opponent and take five coins.</li><li><strong>Business Center:</strong> You may swap one of your non-Majors for an opponent's non-Major, or decline. Whenever charging opponents, take only what they can currently pay.</li></ul>`
        } },
        { id: "landmarks", label: { zh: "基础地标", en: "Landmarks" }, html: {
          zh: `<p>地标(★)就是胜利目标，可以任意顺序建造，效果从建成时起生效。只玩原版或豪华街时，先完成下列四座就获胜。加入港口时，还要完成港口和机场。</p><table><caption>四座基础地标</caption><thead><tr><th>地标</th><th>费用</th><th>效果</th></tr></thead><tbody><tr><td>火车站(🚂)</td><td>4</td><td>每次掷骰可选一骰或两骰</td></tr><tr><td>购物中心(🛍)</td><td>10</td><td>每张产生收入的商店或餐饮多收一金币</td></tr><tr><td>游乐园(🎡)</td><td>16</td><td>最终两骰相同，本回合后再行动一次</td></tr><tr><td>广播塔(📡)</td><td>22</td><td>每回合可重掷全部骰子一次</td></tr></tbody></table><p>广播塔不能只重掷其中一颗。有火车站时，重掷可以改用一骰或两骰。游乐园看最终骰面，所以重掷可能失去或得到额外回合。若本回合刚建成游乐园，最终骰子又恰好是对子，也能得到额外回合。</p><p>购物中心按每张符合条件的设施加钱，不是每次结算只加一次。例如两张面包店各收一金币，有购物中心时就各收两金币，共四金币。</p>`,
          en: `<p>Landmarks (★) are your victory goal. Build them in any order and use their effects immediately. With Base or Millionaire's Row, finish these four to win. With Harbor, also complete Harbor and Airport.</p><table><caption>The four base landmarks</caption><thead><tr><th>Landmark</th><th>Cost</th><th>Effect</th></tr></thead><tbody><tr><td>Train Station (🚂)</td><td>4</td><td>Choose one or two dice each time you roll</td></tr><tr><td>Shopping Mall (🛍)</td><td>10</td><td>Each paying shop or restaurant earns one extra coin</td></tr><tr><td>Amusement Park (🎡)</td><td>16</td><td>Final doubles grant another turn after this one</td></tr><tr><td>Radio Tower (📡)</td><td>22</td><td>Reroll all dice once per turn</td></tr></tbody></table><p>Radio Tower cannot reroll just one die. With Train Station you may change the number of dice when rerolling. Amusement Park checks the final faces, so a reroll can gain or lose an extra turn. Building Amusement Park this turn also qualifies if your final dice were doubles.</p><p>Shopping Mall adds income to each qualifying card, not just once per activation total. For example, two Bakeries normally pay one each. With Shopping Mall they pay two each, for four in total.</p>`
        } },
        { id: "harbor", label: { zh: "港口扩展", en: "Harbor" }, html: {
          zh: `<h3>新增地标与市政厅</h3><ul><li><strong>港口(⚓)，两金币：</strong>骰点至少十时，可以让触发总和加二。加二替换原总和，不会同时触发两组设施，也不改变对子。</li><li><strong>机场(✈)，三十金币：</strong>本回合不建造就拿十金币，不能拿完再建造。</li><li><strong>市政厅：</strong>从开局生效，收益结算完若当前玩家仍是零金币，补一金币。它不是地标，不计入胜利或地标数量门槛。</li></ul>
            <h3>船、花店和收费设施</h3><ul><li><strong>寿司店、鲭鱼船、金枪鱼船：</strong>所有者要有港口才生效。金枪鱼船额外掷两骰，同次触发的所有金枪鱼船共用该点数，每张分别收钱。额外骰不触发其他设施、广播塔、港口或游乐园。</li><li><strong>花店：</strong>按自有花田张数收钱，每张一金币。有购物中心时变成每张两金币。</li><li><strong>食品仓库：</strong>每张自有餐饮设施带来两金币。</li><li><strong>出版社：</strong>向每名对手收取其商店与餐饮设施总张数的金币。</li><li><strong>税务局：</strong>只向至少十金币的对手收费，各取一半并向下取整。每次按当时余额判断。</li></ul><p>例如你最终掷到十点，有港口就能选择按十点或十二点结算。先比较自有设施和对手餐饮，再决定是否加二。骰面没有变，游乐园仍按原来的两颗骰子判断。</p>`,
          en: `<h3>New landmarks and City Hall</h3><ul><li><strong>Harbor (⚓), two coins:</strong> On a roll of ten or more, you may add two to the activation total. This replaces the original total rather than activating both, and does not change doubles.</li><li><strong>Airport (✈), thirty coins:</strong> Build nothing to receive ten coins. You cannot then spend that reward on a build this turn.</li><li><strong>City Hall:</strong> Active from setup. If the active player still has zero coins after all income, give them one. It is not a landmark and does not count toward victory or landmark thresholds.</li></ul>
            <h3>Boats, flowers and taxes</h3><ul><li><strong>Sushi Bar, Mackerel Boat and Tuna Boat:</strong> Their owner needs Harbor. All Tuna Boats activated together share one separate two-dice roll, and each pays its owner that total. These extra dice never activate other establishments, Radio Tower, Harbor or Amusement Park.</li><li><strong>Flower Shop:</strong> Earn one coin per Flower Garden you own, or two per garden with Shopping Mall.</li><li><strong>Food Warehouse:</strong> Earn two coins per restaurant you own.</li><li><strong>Publisher:</strong> Charge each opponent for their total number of shops and restaurants.</li><li><strong>Tax Office:</strong> Take half, rounded down, from each opponent who currently holds at least ten coins. Check their balance when this effect resolves.</li></ul><p>For example, after rolling ten with Harbor, choose whether to activate ten or twelve. Compare your establishments and opponents' restaurants before adding two. The faces stay the same, so Amusement Park still checks the original two dice.</p>`
        } },
        { id: "millionaires", label: { zh: "豪华街", en: "Millionaire's Row" }, html: {
          zh: `<h3>装修、交换与赠送</h3><p>条纹牌正在装修，下次符合触发条件时只复业，不产生效果。它仍计入组合所需的类别和张数，交换或赠送时装修标记跟牌走。</p><ul><li><strong>酿酒厂：</strong>每张自有葡萄园给六金币，然后酿酒厂停业。即使没有葡萄园，它也会停业。</li><li><strong>装修公司：</strong>选一种非紫色设施，所有人该类牌都停业，包括你自己的。每使对手一张牌新停业，向其收一金币。已停业的不重复收费。</li><li><strong>搬家公司：</strong>拿四金币，并必须给对手一张非紫色设施，可以送它自身。有多张搬家公司触发时逐次选赠送对象，奖励在进入赠送选择前已发放。</li><li><strong>展览馆：</strong>可退回市场，改为额外触发自己一张非紫色设施，也可不使用。目标若在装修，只会复业。红色餐饮在自己回合不会向别人收费。</li></ul>
            <h3>地标数量与现金</h3><ul><li><strong>玉米田、杂货店：</strong>自己少于两座已建地标才有收入。</li><li><strong>法国餐厅、私人俱乐部：</strong>检查付款的当前玩家，分别至少有两座、三座地标才收费。</li><li><strong>拆迁公司：</strong>有地标时必须拆一座并拿八金币，没有就不生效。先拆迁，再用剩余地标判断后续牌效。</li><li><strong>贷款公司：</strong>购买时拿五金币，仍占用本回合建造机会。以后触发时付两金币，钱不足就付清现有余额。</li><li><strong>公园：</strong>把所有人现金合起来平均分，每人向上取整，差额由银行补。例如三人共十金币，最后各得四金币。</li><li><strong>科技公司：</strong>回合结束可投资恰好一金币，不能取回或用来建造。触发时向每位对手收取累计投资额。公园不分配投资。</li></ul><h3>其他组合</h3><p>葡萄园在七点产生蓝色收入，也是酿酒厂的配套。汽水工厂按全体玩家的餐饮设施总张数收钱，每张一金币。</p>`,
          en: `<h3>Renovation, swaps and gifts</h3><p>Striped cards are closed for renovation. Their next qualifying activation only reopens them. They still count toward combinations, and renovation markers stay with cards when swapped or gifted.</p><ul><li><strong>Winery:</strong> Earn six per Vineyard you own, then close this Winery. It closes even with no Vineyards.</li><li><strong>Renovation Company:</strong> Choose a non-Major type and close everyone's cards of that type, including your own. Take one coin per opposing card newly closed. Already closed cards do not pay again.</li><li><strong>Moving Company:</strong> Gain four coins and give an opponent one non-Major. You may give away Moving Company itself. Multiple activations require successive gifts, with the reward already paid before choosing gifts.</li><li><strong>Exhibit Hall:</strong> You may return it to the market to activate one of your non-Majors, or decline. A closed target only reopens. A red restaurant cannot charge opponents during your own turn.</li></ul>
            <h3>Landmark thresholds and cash</h3><ul><li><strong>Corn Field and General Store:</strong> Pay only while you have fewer than two built landmarks.</li><li><strong>French Restaurant and Private Club:</strong> Check the active payer, who needs at least two or three landmarks respectively before being charged.</li><li><strong>Demolition Company:</strong> With a built landmark, you must demolish one and gain eight coins. Without one, nothing happens. Demolition resolves first, so later effects use the landmarks you still have.</li><li><strong>Loan Office:</strong> Receive five coins when buying it, using your build for the turn. Later activations cost two coins, or your remaining balance if lower.</li><li><strong>Park:</strong> Pool everyone's cash and divide equally, rounding each share up with bank coins. For example, three players with ten coins combined receive four each.</li><li><strong>Tech Startup:</strong> At turn end you may invest exactly one coin. It cannot be withdrawn or spent. On activation, take your total investment from each opponent. Park does not redistribute investments.</li></ul><h3>Other combinations</h3><p>Vineyard earns blue income on seven and supplies Winery's combination. Soda Bottling Plant pays one coin per restaurant owned by all players combined.</p>`
        } },
        { id: "icons", label: { zh: "图标", en: "Symbols" }, html: {
          zh: `<p>金币(💰)用来支付建造和收费，地标(★)记录胜利进度，投资(↗)是科技公司不能花费的累积投入。骰子(🎲)决定触发总和，设施顶部的数字就是它需要的点数。</p><p>牌上的类别用于组合计数，不代表结算顺序。结算时机由蓝、绿、红、紫四种颜色决定。</p><ul><li>农作物(🌾)、畜牧(🐄)、资源(⚙)：分别配合果蔬市场、奶酪工厂、家具工厂。</li><li>商店(🍞)、餐饮(☕)：受购物中心加成，餐饮也供食品仓库等计数。</li><li>工厂(🏭)、市场(🍎)、船只(⚓)、公司(▤)、重要设施(🏢)：区分其他设施类别，具体收入看卡牌效果。</li></ul>`,
          en: `<p>Coins (💰) pay for buildings and charges. Landmarks (★) track victory progress. Investment (↗) is Tech Startup's accumulated, unspendable capital. Dice (🎲) determine the activation total, shown at the top of each establishment.</p><p>A card's category is used for combinations, not resolution order. Blue, green, red and purple determine when it works.</p><ul><li>Grain (🌾), animal (🐄) and resource (⚙) feed Produce Market, Cheese Factory and Furniture Factory respectively.</li><li>Shop (🍞) and restaurant (☕) receive Shopping Mall bonuses. Restaurants also supply Food Warehouse and similar combinations.</li><li>Factory (🏭), market (🍎), boat (⚓), company (▤) and Major (🏢) identify the remaining categories. Check each card's effect for its income.</li></ul>`
        } }
      ]
    };
    const help = typeof window.obgCreateHelp === "function" ? window.obgCreateHelp(MACHI_KORO_HELP) : { open() {}, close() {} };
    const explain = typeof window.obgCreateExplain === "function" ? window.obgCreateExplain({ gameId: GAME_ID, attribute: "data-machi-koro-explain", explanations: explanations,
      root: () => panel, button: byId("ExplainBtn"), bypass: ["#machiKoroHintBtn", ".obg-hint-dialog", "#machiKoroHelpBtn", "#machiKoroExplainBtn"] }) : { exit() {}, toggle() {}, refresh() {}, isActive: () => false };
    const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
    const own = () => view?.players.find((player) => player.player_id === view.you);
    const can = (type) => Boolean(view?.legal_actions.includes(type) && !inFlight);
    const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: GAME_ID,
      button: byId("HintBtn"),
      onOpen: () => { explain.exit(); help.close(); hideTooltip(); },
      render: (language) => {
        const english = language === "en";
        const hint = window.getMachiKoroHints(view, english ? "en" : "zh");
        const item = advice => `<li value="${advice.priority}" data-mk-hint-action="${escapeHtml(advice.action.type)}"><h3>${escapeHtml(advice.title)}</h3>${advice.reasons.map(reason => `<p>${escapeHtml(reason)}</p>`).join("")}</li>`;
        return `<p class="mk-hint-summary">${escapeHtml(hint.summary)}</p>${hint.situation ? `<p class="mk-hint-situation">${escapeHtml(hint.situation)}</p>` : ""}${inFlight ? `<p class="mk-hint-note">${english ? "Waiting for the server. Advice refreshes when the new state arrives." : "正在等待服务器确认，新状态到达后建议会更新。"}</p>` : ""}<ol class="mk-hint-list">${hint.items.slice(0, 3).map(item).join("")}</ol>${hint.items.length > 3 ? `<details class="mk-hint-more"><summary>${english ? "Other legal choices" : "其他合法选择"} (${hint.items.length - 3})</summary><ol class="mk-hint-list">${hint.items.slice(3).map(item).join("")}</ol></details>` : ""}${hint.notes.map(note => `<p class="mk-hint-note">${escapeHtml(note)}</p>`).join("")}`;
      },
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };
    const playerName = (playerId) => view?.players.find((player) => player.player_id === playerId)?.name || "Spectator";
    const describeCard = (cardId) => {
      const card = view.catalog[cardId];
      const key = `card-${cardId}`;
      explanations[key] = { zh: `${card.name_zh} · ${card.rolls.join('/')} · 💰 ${card.cost}。${card.effect_zh}`, en: `${card.name} · ${card.rolls.join('/')} · 💰 ${card.cost}. ${card.effect}` };
      return key;
    };
    function hideTooltip() {
      clearTimeout(tooltipTimer);
      byId("Tooltip").classList.add("hidden");
    }
    function showTooltip(node) {
      if (!node || explain.isActive() || node.closest("button, select, label")) return;
      const description = explanations[node.dataset.mkTip];
      if (!description) return;
      const tooltip = byId("Tooltip");
      tooltip.textContent = description[window.obgHelpLang() === "zh" ? "zh" : "en"];
      tooltip.classList.remove("hidden");
      const bounds = node.getBoundingClientRect();
      tooltip.style.left = `${Math.max(12, Math.min(innerWidth - tooltip.offsetWidth - 12, bounds.left))}px`;
      tooltip.style.top = `${Math.max(12, Math.min(innerHeight - tooltip.offsetHeight - 12, bounds.bottom + 6))}px`;
      clearTimeout(tooltipTimer);
      tooltipTimer = setTimeout(hideTooltip, 3000);
    }
    function send(type, fields = {}) {
      if (!can(type)) return;
      inFlight = true;
      selected = null;
      hideTooltip();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { inFlight = false; render(); }, 6000);
      sendAction({ type, ...fields });
      render();
    }
    function button(text, type, fields = {}, key = type) {
      const node = document.createElement("button");
      node.type = "button";
      node.textContent = text;
      node.dataset.machiKoroExplain = key;
      node.disabled = !can(type);
      node.addEventListener("click", () => send(type, fields));
      return node;
    }
    function confirmation(container, title, type, fields) {
      const overlay = document.createElement("div");
      overlay.className = "mk-confirm";
      const name = document.createElement("strong");
      name.textContent = title;
      overlay.append(name, button("Buy", type, fields, type === "buy" ? "market" : "landmarks"));
      overlay.querySelector("button").className = "mk-primary";
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.textContent = "Cancel";
      cancel.addEventListener("click", () => { selected = null; renderCards(); renderLandmarks(); });
      overlay.append(cancel);
      container.append(overlay);
    }
    function renderPlayers() {
      byId("Players").replaceChildren();
      view.players.forEach((player) => {
        const node = document.createElement("button");
        node.type = "button";
        node.className = `mk-player${player.player_id === view.current_turn ? " is-current" : ""}${player.player_id === cityOwner ? " is-viewed" : ""}`;
        node.dataset.machiKoroExplain = "city";
        node.innerHTML = `<strong>${escapeHtml(player.name)}${player.player_id === view.you ? " · you" : ""}</strong><span class="mk-player-stats"><span>💰 ${player.coins}</span><span>★ ${player.landmarks.length}/${view.landmark_ids.length}</span>${player.investment ? `<span>↗ ${player.investment}</span>` : ""}</span>`;
        node.addEventListener("click", () => { cityOwner = player.player_id; byId("City").open = true; renderPlayers(); renderCity(); });
        byId("Players").append(node);
      });
    }
    function renderLandmarks() {
      const player = own() || view.players[0];
      byId("Landmarks").replaceChildren();
      byId("Goal").textContent = `${player.landmarks.length} / ${view.landmark_ids.length} built`;
      view.landmark_ids.forEach((landmarkId) => {
        const landmark = view.landmarks[landmarkId];
        const built = player.landmarks.includes(landmarkId);
        const key = `landmark-${landmarkId}`;
        explanations[key] = { zh: `${landmark.name_zh} · 💰 ${landmark.cost}。${landmark.effect_zh}`, en: `${landmark.name} · 💰 ${landmark.cost}. ${landmark.effect}` };
        const node = document.createElement("div");
        node.className = `mk-landmark${built ? " is-built" : ""}`;
        const action = document.createElement("button");
        action.type = "button";
        action.dataset.machiKoroExplain = key;
        action.dataset.mkLandmark = landmarkId;
        action.disabled = built || !can("build") || player.coins < landmark.cost;
        action.innerHTML = `<span class="mk-landmark-symbol" aria-hidden="true">${landmarkIcons[landmarkId]}</span><span class="mk-landmark-name">${escapeHtml(landmark.name_zh)}</span><span class="mk-landmark-cost">${built ? "✓ Built" : `💰 ${landmark.cost}`}</span>`;
        action.addEventListener("click", () => { selected = { type: "build", id: landmarkId }; renderLandmarks(); renderCards(); });
        node.append(action);
        if (selected?.type === "build" && selected.id === landmarkId) confirmation(node, landmark.name_zh, "build", { landmark: landmarkId });
        byId("Landmarks").append(node);
      });
    }
    function renderCards() {
      const grid = byId("MarketGrid");
      const scrollTop = window.scrollY;
      const marketScroll = grid.scrollTop;
      grid.replaceChildren();
      const player = own();
      Object.keys(view.supply).sort((first, second) => view.catalog[first].rolls[0] - view.catalog[second].rolls[0] || first.localeCompare(second)).forEach((cardId) => {
        const card = view.catalog[cardId];
        if (filter !== "all" && (filter === "affordable" ? !player || card.cost > player.coins : card.color !== filter)) return;
        const node = document.createElement("div");
        node.className = "mk-card";
        node.dataset.color = card.color;
        const action = document.createElement("button");
        action.type = "button";
        action.dataset.machiKoroExplain = describeCard(cardId);
        action.dataset.mkCard = cardId;
        action.disabled = !can("buy") || !player || card.cost > player.coins || (card.color === "purple" && player.cards.some((owned) => owned.id === cardId));
        action.innerHTML = `<span class="mk-card-head"><span>${card.rolls.join(" · ")}</span><span>${card.color[0].toUpperCase()}${card.color.slice(1)}</span></span><span class="mk-card-main"><span class="mk-card-icon" aria-hidden="true">${icons[card.category]}</span><span class="mk-card-name">${escapeHtml(card.name_zh)}<span class="mk-card-en">${escapeHtml(card.name)}</span></span></span><span class="mk-card-footer"><span>💰 ${card.cost}</span><span>${escapeHtml(payouts[cardId])}</span></span>`;
        action.setAttribute("aria-label", `${card.name}, rolls ${card.rolls.join(" or ")}, cost ${card.cost}, ${card.effect}, ${view.supply[cardId]} remaining`);
        action.addEventListener("click", () => { selected = { type: "buy", id: cardId }; renderCards(); renderLandmarks(); });
        action.querySelector(".mk-card-en").append(` · ×${view.supply[cardId]}`);
        node.append(action);
        if (selected?.type === "buy" && selected.id === cardId) confirmation(node, `${card.name_zh} · 💰 ${card.cost}`, "buy", { card: cardId });
        grid.append(node);
      });
      if (!grid.childElementCount) grid.textContent = "No establishments match this filter.";
      grid.scrollTop = marketScroll;
      if (Math.abs(window.scrollY - scrollTop) > 1) window.scrollTo(0, scrollTop);
    }
    function instanceLabel(uid, ownerId) {
      for (const player of view.players) {
        if (ownerId && player.player_id !== ownerId) continue;
        const card = player.cards.find((item) => item.uid === uid);
        if (card) return `${view.catalog[card.id].name_zh} · ${view.catalog[card.id].name}${card.closed ? " · Closed" : ""} #${uid}`;
      }
      return "";
    }
    function renderChoices() {
      const choiceBox = byId("Choice");
      const host = byId("ChoiceContent");
      host.replaceChildren();
      choiceBox.classList.toggle("hidden", !["income", "choose"].includes(view.phase));
      if (view.phase === "income") {
        byId("ChoiceTitle").textContent = "Resolve income · choose order";
        const row = document.createElement("div");
        row.className = "mk-choice-buttons";
        view.income_choices.forEach((uid) => {
          const card = view.players.find((player) => player.player_id === view.current_turn).cards.find((item) => item.uid === uid);
          row.append(button(instanceLabel(uid), "activate", { uid }, describeCard(card.id)));
        });
        host.append(row);
      } else if (view.phase === "choose" && view.pending) {
        const kind = view.pending.kind;
        byId("ChoiceTitle").textContent = view.catalog[kind].name;
        const info = document.createElement("p");
        info.className = "mk-choice-info";
        info.textContent = view.catalog[kind].effect;
        host.append(info);
        const choices = view.pending.choices;
        const fields = ({ tv_station: ["target"], demolition_company: ["landmark"], moving_company: ["give", "target"], business_center: ["give", "target", "take"], renovation_company: ["card"], exhibit_hall: ["uid"] })[kind];
        const values = {};
        const labels = { target: "Opponent", give: "Give", take: "Receive", landmark: "Demolish", card: "Close type", uid: "Activate" };
        const controls = document.createElement("div");
        const confirm = button("Confirm", "choose", { choice: 0 }, "choose");
        confirm.className = "mk-primary";
        function updateSelects() {
          controls.replaceChildren();
          let candidates = choices.map((choice, index) => ({ choice, index })).filter((entry) => !entry.choice.skip);
          fields.forEach((field) => {
            const options = [...new Set(candidates.map((entry) => entry.choice[field]))];
            if (!options.includes(values[field])) values[field] = options[0];
            const label = document.createElement("label");
            label.textContent = labels[field];
            const select = document.createElement("select");
            select.disabled = !can("choose");
            options.forEach((value) => {
              const option = document.createElement("option");
              option.value = String(value);
              option.textContent = field === "target" ? playerName(value) : field === "landmark" ? view.landmarks[value].name : field === "card" ? view.catalog[value].name : instanceLabel(value);
              option.selected = values[field] === value;
              select.append(option);
            });
            select.addEventListener("change", () => { values[field] = ["give", "take", "uid"].includes(field) ? Number(select.value) : select.value; updateSelects(); });
            label.append(select);
            controls.append(label);
            candidates = candidates.filter((entry) => entry.choice[field] === values[field]);
          });
          confirm.disabled = !can("choose") || !candidates.length;
          confirm.onclick = () => { if (candidates.length) send("choose", { choice: candidates[0].index }); };
        }
        updateSelects();
        host.append(controls, confirm);
        const skip = choices.findIndex((choice) => choice.skip);
        if (skip >= 0) host.append(button("Skip effect", "choose", { choice: skip }, "choose"));
      }
    }
    function renderCity() {
      const player = view.players.find((person) => person.player_id === cityOwner) || own() || view.players[0];
      byId("CityTitle").textContent = `${player.name}'s city · ${player.cards.length} establishments${player.investment ? ` · ↗ ${player.investment} invested` : ""}`;
      byId("CityCards").replaceChildren();
      const groups = new Map();
      player.cards.forEach((card) => {
        const key = `${card.id}-${card.closed}`;
        if (!groups.has(key)) groups.set(key, { ...card, count: 0 });
        groups.get(key).count += 1;
      });
      groups.forEach((card) => {
        const node = document.createElement("span");
        node.className = `mk-city-card${card.closed ? " is-closed" : ""}`;
        node.tabIndex = 0;
        node.dataset.machiKoroExplain = describeCard(card.id);
        node.dataset.mkTip = describeCard(card.id);
        node.textContent = `${icons[view.catalog[card.id].category]} ${view.catalog[card.id].name_zh} ×${card.count}${card.closed ? " · Closed" : ""}`;
        byId("CityCards").append(node);
      });
      const built = document.createElement("span");
      built.className = "mk-city-card";
      built.dataset.machiKoroExplain = "city";
      built.dataset.mkTip = "city";
      built.tabIndex = 0;
      built.textContent = `★ ${player.landmarks.map((landmark) => view.landmarks[landmark].name_zh).join(" · ") || "No landmarks built"}`;
      byId("CityCards").append(built);
    }
    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      byId("Turn").textContent = view.game_over ? `${view.winner.map(playerName).join(" & ")} wins!` : `${playerName(view.current_turn)}${view.current_turn === view.you ? " · your turn" : "'s turn"}`;
      byId("Round").textContent = `Round ${view.round_number} · ${view.config.edition === "all" ? "Both expansions" : view.config.edition}`;
      renderPlayers();
      byId("Dice").classList.toggle("hidden", !view.dice.length);
      byId("Dice").innerHTML = `${view.dice.map((die) => `<span class="mk-die">${dieFaces[die]}</span>`).join("")}<span class="mk-total">${view.total === null ? "" : `= ${view.total}`}</span>`;
      byId("Message").textContent = view.game_over ? "All landmarks complete. A city worth celebrating." : ({ roll: "Choose your dice.", reroll: "Keep this roll or use Radio Tower.", harbor: "Use your Harbor bonus?", income: "Resolve your establishments.", choose: "Choose a target for this effect.", build: "Build one establishment or landmark.", invest: "Invest in your Tech Startup?", round_summary: "Round complete. Review everyone's cities." })[view.phase];
      if (!view.game_over && !view.legal_actions.length && view.phase !== "round_summary") byId("Message").textContent = `Waiting for ${playerName(view.current_turn)} · ${view.phase}.`;
      byId("Message").classList.toggle("mk-visually-hidden", Boolean(view.legal_actions.length && ["roll", "reroll", "harbor", "invest"].includes(view.phase)));
      const controls = byId("TurnButtons");
      const headerRoll = view.phase === "roll" && view.legal_actions.includes("roll");
      byId(headerRoll ? "RollSlot" : "TurnControls").append(controls);
      byId("RollSlot").classList.toggle("hidden", !headerRoll);
      byId("DiceRow").classList.toggle("hidden", headerRoll);
      controls.classList.toggle("hidden", !view.legal_actions.length);
      controls.replaceChildren();
      if (["roll", "reroll"].includes(view.phase)) {
        const type = view.phase;
        controls.append(button(type === "roll" ? "🎲 Roll 1" : "Reroll 1", type, { dice: 1 }));
        if (view.players.find((player) => player.player_id === view.current_turn).landmarks.includes("train_station")) controls.append(button(type === "roll" ? "🎲 Roll 2" : "Reroll 2", type, { dice: 2 }));
        if (type === "reroll") controls.append(button("Keep roll", "keep"));
      }
      if (view.phase === "harbor") controls.append(button(`⚓ Add 2 → ${view.total + 2}`, "harbor", { add: true }), button(`Keep ${view.total}`, "harbor", { add: false }));
      if (view.phase === "build") controls.append(button(own()?.landmarks.includes("airport") ? "Build nothing · +10 💰" : "Build nothing", "pass"));
      if (view.phase === "invest") controls.append(button("Invest 1 💰", "invest", { invest: true }), button("Skip investment", "invest", { invest: false }));
      const summary = byId("Summary");
      summary.classList.toggle("hidden", view.phase !== "round_summary");
      summary.replaceChildren();
      if (view.phase === "round_summary") {
        view.round_summary.forEach((entry) => {
          const line = document.createElement("p");
          line.textContent = `${playerName(entry.player_id)}${entry.player_id === view.you ? " · you" : ""}: 💰 ${entry.coins} (${entry.change >= 0 ? "+" : ""}${entry.change}) · ★ ${entry.landmarks} · ${(entry.builds || []).join(", ")}`;
          if (entry.player_id === view.you) line.style.fontWeight = "700";
          summary.append(line);
        });
        summary.append(button(`Next Round · ${view.ready.length}/${view.players.length} ready`, "next_round", {}, "next"));
      }
      byId("MarketCount").textContent = `${Object.keys(view.supply).length} types · ${view.deck_count} in deck`;
      renderLandmarks(); renderCards(); renderChoices(); renderCity();
      byId("Log").innerHTML = [...view.history].reverse().map((entry) => `<li>Turn ${entry.turn} · ${escapeHtml(entry.message)}</li>`).join("");
      explain.refresh();
      hintWidget.refresh();
    }
    const filterOptions = [["all", "All"], ["affordable", "Affordable"], ["blue", "Blue"], ["green", "Green"], ["red", "Red"], ["purple", "Purple"]];
    filterOptions.forEach(([value, label]) => {
      const node = document.createElement("button");
      node.type = "button";
      node.textContent = label;
      node.setAttribute("aria-pressed", String(value === filter));
      node.addEventListener("click", () => {
        filter = value; selected = null;
        byId("Filters").querySelectorAll("button").forEach((item) => item.setAttribute("aria-pressed", String(item === node)));
        if (view) { renderCards(); renderLandmarks(); }
      });
      byId("Filters").append(node);
    });
    byId("HintBtn").addEventListener("click", () => hintWidget.open());
    byId("HelpBtn").addEventListener("click", () => { hintWidget.close(); explain.exit(); hideTooltip(); help.open(); });
    byId("ExplainBtn").addEventListener("click", () => { hintWidget.close(); hideTooltip(); explain.toggle(); });
    panel.addEventListener("pointerdown", (event) => { gesture = { id: event.pointerId, x: event.clientX, y: event.clientY }; suppressClick = false; });
    panel.addEventListener("pointermove", (event) => { if (gesture?.id === event.pointerId && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 10) suppressClick = true; });
    document.addEventListener("pointerup", () => { gesture = null; });
    document.addEventListener("pointercancel", () => { gesture = null; suppressClick = true; });
    panel.addEventListener("click", (event) => {
      if (event.target.closest(".obg-hint-dialog")) return;
      if (suppressClick) { event.preventDefault(); event.stopImmediatePropagation(); suppressClick = false; return; }
      if (explain.isActive()) return;
      const passive = event.target.closest("[data-mk-tip]");
      if (passive) showTooltip(passive);
      if (selected && !event.target.closest("button, .mk-confirm, select, label")) { selected = null; renderCards(); renderLandmarks(); }
    }, true);
    panel.addEventListener("pointerover", (event) => { if (event.pointerType === "mouse") showTooltip(event.target.closest("[data-mk-tip]")); });
    panel.addEventListener("pointerout", hideTooltip);
    panel.addEventListener("focusin", (event) => showTooltip(event.target.closest("[data-mk-tip]")));
    window.addEventListener("scroll", hideTooltip, true);
    document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !hintWidget.isOpen()) { selected = null; hideTooltip(); if (view) { renderCards(); renderLandmarks(); } } });
    function syncRoom(room) {
      const lobby = room?.game_type === GAME_ID && room.status === "lobby";
      byId("ConfigBox").classList.toggle("hidden", !lobby);
      byId("ConfigBox").setAttribute("aria-hidden", String(!lobby));
      if (room?.game_type !== GAME_ID) { view = null; hintWidget.close(); explain.exit(); help.close(); hideTooltip(); return; }
      if (activeRoom !== room.room_id) { view = null; hintWidget.close(); }
      if (lobby) {
        activeRoom = room.room_id;
        view = null; selected = null; inFlight = false;
        hintWidget.refresh();
        clearTimeout(requestTimer);
        byId("Lobby").classList.remove("hidden");
        byId("Table").classList.add("hidden");
        if (lobbyRoom !== room.room_id) {
          lobbyRoom = room.room_id;
          byId("Edition").value = room.game_config?.edition || "all";
          byId("Market").value = room.game_config?.market || "variable";
        }
      }
      const host = room.players?.[0];
      const locked = !lobby || Boolean(host && host.player_id !== (typeof playerId !== "undefined" ? playerId : null));
      byId("Edition").disabled = locked;
      byId("Market").disabled = locked;
    }
    byId("Edition").addEventListener("change", () => { byId("Market").value = byId("Edition").value === "base" ? "all" : "variable"; });
    window.getMachiKoroConfig = () => ({ edition: byId("Edition").value, market: byId("Market").value });
    window.renderMachiKoroGameState = (data) => {
      if (data?.game_type !== GAME_ID || !data.view || (typeof currentRoomState !== "undefined" && currentRoomState?.room_id && currentRoomState.room_id !== data.room_id)) return;
      if (activeRoom !== data.room_id) hintWidget.close();
      activeRoom = data.room_id;
      byId("ConfigBox").classList.add("hidden");
      byId("ConfigBox").setAttribute("aria-hidden", "true");
      clearTimeout(requestTimer);
      inFlight = false; selected = null;
      view = data.view;
      byId("Edition").value = view.config.edition;
      byId("Market").value = view.config.market;
      if (!view.players.some((player) => player.player_id === cityOwner)) cityOwner = view.you;
      hideTooltip(); render();
    };
    window.showMachiKoroHeaderActions = (show) => {
      byId("HeaderActions").style.display = show ? "flex" : "none";
      if (!show) { view = null; hintWidget.close(); byId("ConfigBox").classList.add("hidden"); byId("ConfigBox").setAttribute("aria-hidden", "true"); explain.exit(); help.close(); hideTooltip(); }
    };
    socket.on("room:state", syncRoom);
    socket.on("system:info", (data) => {
      if (data.player_id && data.room_id === currentRoomState?.room_id) syncRoom(currentRoomState);
    });
    socket.on("system:error", () => { if (inFlight) { clearTimeout(requestTimer); inFlight = false; if (view) render(); } });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === GAME_ID && lastGameStatePayload.room_id === activeRoom && currentRoomState?.status !== "lobby") window.renderMachiKoroGameState(lastGameStatePayload);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
