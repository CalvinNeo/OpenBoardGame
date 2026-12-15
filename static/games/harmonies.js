(function () {
  "use strict";

  const GAME_ID = "harmonies";
  const ATTRIBUTE = "data-harmonies-explain";
  const MARKERS = [["●", "#5a8260"], ["◆", "#b77e44"], ["▲", "#537c9b"], ["■", "#a86f84"]];
  const DIRECTIONS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
  const STACKS = {
    W: ["💧", "Water", "水域", "blue"], F: ["🌾", "Field", "田野", "yellow"],
    L1: ["🟤", "Trunk 1", "一层树干", "brown"], L2: ["🟤", "Trunk 2", "两层树干", "brown"],
    T1: ["🌿", "Tree 1", "一层树木", "green"], T2: ["🌿", "Tree 2", "两层树木", "green"], T3: ["🌿", "Tree 3", "三层树木", "green"],
    M1: ["⛰️", "Mountain 1", "一层山峰", "gray"], M2: ["⛰️", "Mountain 2", "两层山峰", "gray"], M3: ["⛰️", "Mountain 3", "三层山峰", "gray"],
    R: ["🏠", "Unfinished building", "未完成建筑", "red"], B: ["🏠", "Building 2", "完整建筑", "red"],
  };
  const HELP = {
    gameId: GAME_ID, compact: true, title: { zh: "自然和弦 · 基础版", en: "Harmonies · Base game" },
    basic: {
      win: { zh: "用板块建造地形、安置动物，游戏结束时总分最高的人获胜。", en: "Build landscapes and settle animals to finish with the most points." },
      turn: { zh: "每回合拿一整组三枚板块并全部放到自己的地图，还可以领一张动物卡、安置任意次动物。", en: "Each turn, take one group of three tokens and place them all, with the option to take one Animal card and settle any number of animals." },
      key: { zh: "尽量让一片地形同时得分、满足多个动物图案，放动物前先确定落点不需要再加高。", en: "Make the same terrain score points and serve several animals, but finish building up a space before an animal locks it." },
    },
    sections: [
      { id: "turn", label: { zh: "回合", en: "Turns" }, html: {
        zh: '<p>每回合必须完成下面三步。三枚板块的摆放顺序由你决定。</p>'
          + '<ol class="harmonies-help-steps"><li>在地图下方的 <strong>Meadow market</strong> 选择一整组，确认 Take 后把三枚一起拿到手中，不能混拿不同组。</li><li>在 <strong>In hand</strong> 选择一枚板块，点自己地图上的格子，看到预览后确认 Place token。按任意顺序放完三枚。</li><li>放完后可以选择 <strong>End turn</strong>，这时才会补齐市场的板块和动物卡。</li></ol>'
          + '<figure class="harmonies-help-figure"><img src="/static/assets/harmonies/help-market.png?v=1" width="368" height="271" alt="手机版市场示例，上方每个框是一整组三枚板块，下方 Animal trail 是可领取的动物卡。"><figcaption>从 Meadow market 拿板块，从 Animal trail 领动物卡，两者不是二选一。</figcaption></figure>'
          + '<p><strong>还可以做：</strong>每回合最多领一张动物卡，也能安置任意次符合图案的动物。这些动作可以放在取板块之前、两次放置之间，或三枚放完之后。动物卡的四格上限和摆法见“动物图案”。</p>'
          + '<p>手机上已领的卡收在地图右侧的 Habitats 中。选卡后卡牌区会收起，再在地图预览、确认安置。尚未确认时，点空白或按 Escape 可取消，已经确认的行动不能撤回。</p>',
        en: '<p>Every turn includes these three steps. You choose the order in which to place the tokens.</p>'
          + '<ol class="harmonies-help-steps"><li>Below the landscape, choose one whole group in <strong>Meadow market</strong> and confirm Take. Take all three tokens together, never a mix from different groups.</li><li>Choose a token in <strong>In hand</strong>, select a space on your landscape and confirm Place token after checking the preview. Place all three in any order.</li><li>Once all three are placed, you may choose <strong>End turn</strong>. Only then are empty market groups and card slots refilled.</li></ol>'
          + '<figure class="harmonies-help-figure"><img src="/static/assets/harmonies/help-market.png?v=1" width="368" height="271" alt="Phone market example. Each box at the top is a group of three tokens. Animal trail below holds the available Animal cards."><figcaption>Take tokens from Meadow market and a card from Animal trail. You may do both in the same turn.</figcaption></figure>'
          + '<p><strong>Optional actions:</strong> take at most one Animal card and settle any number of animals whose patterns match. You may do either before taking tokens, between placements or afterwards. See Habitats for the four-card limit and placement rules.</p>'
          + '<p>On phones, your owned cards are in Habitats beside the landscape. Selecting a card folds the dock away so you can preview and settle it on the map. Click empty space or press Escape to cancel a preview. Confirmed actions cannot be undone.</p>' } },
      { id: "stack", label: { zh: "堆叠", en: "Stacking" }, html: {
        zh: '<p>六种板块都能放进空格。格子非空时，只能按下表继续往上放，不能把新板块塞到下面，也不能移动或拆掉原有板块。</p>'
          + '<table class="harmonies-help-table"><caption>什么能叠在一起</caption><thead><tr><th scope="col">板块</th><th scope="col">允许的摆法</th></tr></thead><tbody>'
          + '<tr><th scope="row">水域(💧)<br>田野(🌾)</th><td>只能放在空格，不能加高。</td></tr><tr><th scope="row">树干(🟤)</th><td>一枚或两枚树干上下叠放，还没加树冠时不算树木。</td></tr><tr><th scope="row">树冠(🌿)</th><td>单独放地面，或盖在一、两枚树干上，形成一、二、三层树木。树冠上不能再放板块。</td></tr><tr><th scope="row">岩石(⛰️)</th><td>一至三枚岩石上下叠放，形成对应高度的山峰。</td></tr><tr><th scope="row">建筑(🏠)</th><td>单枚红色板块还没完成。在单枚树干、岩石或红色板块上放一枚红色板块，才是两层完整建筑。</td></tr></tbody></table>'
          + '<p><strong>高度数的是整叠板块。</strong>例如，两枚树干加一枚树冠是一棵三层树木。已有动物或自然之灵方块的格子永远不能再加板块。</p>',
        en: '<p>Any of the six tokens fits an empty space. Once occupied, a space can only grow in the ways below. Never insert a token underneath, move a token or dismantle a stack.</p>'
          + '<table class="harmonies-help-table"><caption>Allowed stacks</caption><thead><tr><th scope="col">Token</th><th scope="col">How to place it</th></tr></thead><tbody>'
          + '<tr><th scope="row">Water (💧)<br>Field (🌾)</th><td>Empty spaces only. Nothing may go on top.</td></tr><tr><th scope="row">Wood (🟤)</th><td>Stack one or two wood tokens. Bare wood is not a tree.</td></tr><tr><th scope="row">Foliage (🌿)</th><td>Place on the ground or on one or two wood tokens to make a tree of height 1, 2 or 3. Nothing may go on foliage.</td></tr><tr><th scope="row">Rock (⛰️)</th><td>Stack one to three rocks to make a mountain of that height.</td></tr><tr><th scope="row">Building (🏠)</th><td>A lone red token is unfinished. Put red on a single wood, rock or red token to make a complete height-2 building.</td></tr></tbody></table>'
          + '<p><strong>Height counts every token in the stack.</strong> Two wood tokens topped with foliage make a height-3 tree. A space holding an animal or Spirit cube can never take another token.</p>' } },
      { id: "score", label: { zh: "地形得分", en: "Scoring" }, html: {
        zh: '<p>地形不需要动物也能得分。结算时按地图最终的样子计算，下面的“一片”都指沿六角格边相连的区域。</p>'
          + '<table class="harmonies-help-table"><caption>地形怎样得分</caption><thead><tr><th scope="col">地形</th><th scope="col">得分条件</th></tr></thead><tbody>'
          + '<tr><th scope="row">树木(🌿)</th><td>一、二、三层分别得 1、3、7 分。没有树冠的纯树干得 0 分。</td></tr><tr><th scope="row">山峰(⛰️)</th><td>一、二、三层分别得 1、3、7 分，但必须紧邻至少另一座山峰。孤立山峰得 0 分。</td></tr><tr><th scope="row">田野(🌾)</th><td>每片至少两格的田野得 5 分。一格不得分，四格连成一片也只得 5 分。连接两片已得分田野，可能从 10 分变成 5 分。</td></tr><tr><th scope="row">建筑(🏠)</th><td>完整的两层建筑，邻格最上面板块至少有三种颜色时得 5 分。空格不算颜色，红色也算一种。</td></tr></tbody></table>'
          + '<h3>A 面：只算最好的一条河流</h3><p>在每两个水格之间先找最短路线，再选其中经过格子最多的一条。只算这一条，支流不额外加分，也不能绕圈增加长度。</p>'
          + '<table class="harmonies-help-table"><caption>水域(💧)路线长度与分数</caption><thead><tr><th scope="col">经过的格数</th><th scope="col">分数</th></tr></thead><tbody><tr><td>1 / 2 / 3</td><td>0 / 2 / 5</td></tr><tr><td>4 / 5 / 6</td><td>8 / 11 / 15</td></tr><tr><td>7 格及以上</td><td>从 15 分起，每多一格加 4 分。</td></tr></tbody></table>'
          + '<h3>B 面：每座岛得 5 分</h3><p>水域隔开的每片非水域格就是一座岛。树木、山峰、田野、建筑、树干和空格都算陆地。没有水时也是一座岛，得 5 分。</p>',
        en: '<p>Terrain scores even without animals. Score the final landscape. A group means hexes connected along their edges.</p>'
          + '<table class="harmonies-help-table"><caption>Landscape points</caption><thead><tr><th scope="col">Terrain</th><th scope="col">Scoring condition</th></tr></thead><tbody>'
          + '<tr><th scope="row">Trees (🌿)</th><td>Heights 1, 2 and 3 score 1, 3 and 7 points. Wood without foliage scores 0.</td></tr><tr><th scope="row">Mountains (⛰️)</th><td>Heights 1, 2 and 3 score 1, 3 and 7, but only beside another mountain. An isolated mountain scores 0.</td></tr><tr><th scope="row">Fields (🌾)</th><td>Each group of at least two fields scores 5. One field scores 0, and four joined fields still score only 5. Joining two scoring groups can reduce 10 points to 5.</td></tr><tr><th scope="row">Buildings (🏠)</th><td>A complete height-2 building scores 5 if its neighbors show at least three different top-token colors. Empty spaces have no color. Red counts too.</td></tr></tbody></table>'
          + '<h3>Side A: score just your best river</h3><p>Find the shortest water path between each pair of water spaces, then use the one that visits the most spaces. Score only that path. Branches add nothing on their own, and loops cannot make a path longer.</p>'
          + '<table class="harmonies-help-table"><caption>Water (💧) path length and points</caption><thead><tr><th scope="col">Spaces visited</th><th scope="col">Points</th></tr></thead><tbody><tr><td>1 / 2 / 3</td><td>0 / 2 / 5</td></tr><tr><td>4 / 5 / 6</td><td>8 / 11 / 15</td></tr><tr><td>7 or more</td><td>Start at 15, then add 4 per space beyond six.</td></tr></tbody></table>'
          + '<h3>Side B: score 5 for every island</h3><p>Each connected non-water area is an island. Trees, mountains, fields, buildings, wood and empty spaces all count as land. With no water there is still one island, worth 5 points.</p>' } },
      { id: "animals", label: { zh: "动物图案", en: "Habitats" }, html: {
        zh: '<p>从 Animal trail 领取动物卡，每回合最多一张。你最多同时持有四张未完成卡，已领取的不能弃掉。完成卡不占位，移到 Completed habitats 后仍保留得分。</p>'
          + '<figure class="harmonies-help-figure harmonies-help-card"><img src="/static/assets/harmonies/help-card.png?v=1" width="156" height="140" alt="狐獴卡示例，金色小方块标出动物落点，图案每格的数字表示所需高度，下方 2、5、9、14 是累计得分。"><figcaption>图案告诉你怎么摆地形，金色小方块告诉你动物放在哪格，下方数字是累计分数。</figcaption></figure>'
          + '<ol class="harmonies-help-steps"><li>先把地图建成卡上的图案，所有格子的地形、层数和相对位置都要一样。图案能旋转六个方向，不能翻面镜像。</li><li>选自己的动物(🐾)卡，再点地图落点。用 Rotate 调方向，箭头移到邻格，预览符合条件后确认 Settle。</li><li>新动物只放在金色小方块对应的那一格，这格必须没有方块，以后也不能再加高。图案的其他格可以共用，甚至可以已有别的动物。</li></ol>'
          + '<p>放下一只动物后，就算以后图案的辅助格改变，这只也保留。下一次安置同种动物时，仍要重新满足完整图案。完整建筑的底层可以是树干、岩石或红色板块。</p>'
          + '<p><strong>得分轨不是相加。</strong>例如狐獴(🐾)的轨道是 2、5、9、14，安置第二只后这张卡总共得 5 分，不是 2 + 5。最后一只放下会完成卡、空出一个名额。没有放动物得 0 分，没完成也不扣分，方块数量不限。</p>',
        en: '<p>Take at most one card from Animal trail each turn. Keep no more than four unfinished cards, and never discard one you took. Finished cards move to Completed habitats, keep scoring and no longer use a slot.</p>'
          + '<figure class="harmonies-help-figure harmonies-help-card"><img src="/static/assets/harmonies/help-card.png?v=1" width="156" height="140" alt="Meerkat card example. The golden cube marks the animal space, each hex number is a required height, and 2, 5, 9, 14 is the cumulative score track."><figcaption>The pattern shows the terrain, the gold cube marks the animal space, and the bottom row shows cumulative points.</figcaption></figure>'
          + '<ol class="harmonies-help-steps"><li>Build the card pattern on your landscape, matching every terrain, height and relative position. You may rotate it in six directions, never mirror it.</li><li>Select your animal (🐾) card and a map space. Use Rotate for direction and the arrows for neighboring spaces, then confirm Settle once the preview fits.</li><li>Place the animal only on the hex marked by the gold cube. That hex must have no cube and can never grow taller afterwards. Other pattern hexes may be shared, even if they already hold animals.</li></ol>'
          + '<p>Once placed, an animal stays even if supporting terrain changes. Each new placement must match the whole pattern again. A complete building accepts wood, rock or red as its bottom token.</p>'
          + '<p><strong>Do not add the track numbers.</strong> Meerkat (🐾) scores 2, 5, 9, 14. Its second animal makes the card worth 5 total, not 2 + 5. The last animal completes the card and frees a slot. No animals means 0 points, and unfinished cards carry no penalty. Cubes do not run out.</p>' } },
      { id: "spirits", label: { zh: "自然之灵", en: "Spirits" }, html: {
        zh: '<p>这是基础盒内默认关闭的可选规则，不是 DLC。若在 Room Control 开启，你会私下拿到两张自然之灵，在自己的第一回合先选一张。它占一个未完成卡位，但不占本回合领动物卡的机会。</p><p>像安置动物一样，拼好图案并放下它的方块就完成、空出卡位。<strong>没放方块就没有加分。</strong>激活后按终局地图额外计分，不把激活瞬间的分数锁定。</p>'
          + '<table class="harmonies-help-table"><caption>激活后的额外得分</caption><thead><tr><th scope="col">自然之灵</th><th scope="col">终局加分</th></tr></thead><tbody>'
          + '<tr><th scope="row">狮子(🦁)</th><td>每片 1 或 2 格田野加 2 分，至少 3 格加 10 分。</td></tr><tr><th scope="row">蝴蝶(🦋)</th><td>每片田野加 5 分，单格也算。</td></tr><tr><th scope="row">麋鹿(🦌)</th><td>每棵二、三层树木加 4 分。</td></tr><tr><th scope="row">猫头鹰(🦉)</th><td>一、二、三层树木分别加 3、3、1 分。</td></tr><tr><th scope="row">猫(🐈)</th><td>每片完整建筑群加 4 分，单栋也算。</td></tr><tr><th scope="row">鹳鸟(🐦)</th><td>每片至少两栋的完整建筑群加 6 分。</td></tr><tr><th scope="row">公羊(🐏)</th><td>每座二、三层山峰加 4 分。</td></tr><tr><th scope="row">河狸(🦫)</th><td>一、二、三层山峰分别加 3、3、1 分。</td></tr><tr><th scope="row">蜻蜓(🐾)</th><td>每片至少两格水域加 7 分。</td></tr><tr><th scope="row">陆龟(🐢)</th><td>每格水域加 2 分。</td></tr></tbody></table><p>相连的同类格子算一片。公羊和河狸的额外分也计算孤立山峰，不受山峰基础得分条件限制。</p>',
        en: '<p>This optional base-box rule is off by default, not DLC. If enabled in Room Control, receive two private Spirits and choose one at the start of your first turn. It uses an unfinished-card slot but not your Animal card allowance.</p><p>Match its pattern and place its cube to complete it and free the slot. <strong>No cube means no bonus.</strong> Once activated, its bonus follows your final landscape, not the landscape at activation.</p>'
          + '<table class="harmonies-help-table"><caption>Bonuses after activation</caption><thead><tr><th scope="col">Spirit</th><th scope="col">Final bonus</th></tr></thead><tbody>'
          + '<tr><th scope="row">Lion (🦁)</th><td>2 per field group of size 1 or 2, or 10 per group of at least 3.</td></tr><tr><th scope="row">Butterfly (🦋)</th><td>5 per field group, including a lone field.</td></tr><tr><th scope="row">Elk (🦌)</th><td>4 per height-2 or height-3 tree.</td></tr><tr><th scope="row">Owl (🦉)</th><td>3, 3 or 1 per tree of height 1, 2 or 3.</td></tr><tr><th scope="row">Cat (🐈)</th><td>4 per group of complete buildings, including a lone building.</td></tr><tr><th scope="row">Stork (🐦)</th><td>6 per group of at least two complete buildings.</td></tr><tr><th scope="row">Ram (🐏)</th><td>4 per height-2 or height-3 mountain.</td></tr><tr><th scope="row">Beaver (🦫)</th><td>3, 3 or 1 per mountain of height 1, 2 or 3.</td></tr><tr><th scope="row">Dragonfly (🐾)</th><td>7 per water group of at least two.</td></tr><tr><th scope="row">Tortoise (🐢)</th><td>2 per water space.</td></tr></tbody></table><p>A group connects along hex edges. Ram and Beaver also reward isolated mountains, regardless of normal mountain scoring.</p>' } },
      { id: "end", label: { zh: "结束", en: "Ending" }, html: {
        zh: '<p>出现下面任一情况，就打完当前这一轮，让每个人的回合数相同后结束。</p><ul><li>有人结束回合时，地图只剩两个或更少空格。</li><li>回合结束需要补板块，但袋子里的数量不够。</li></ul><p>动物牌库用完不会结束游戏。每轮结束会先显示本轮结果，所有人按 Next Round 后才继续。</p><p><strong>终局总分 = 地形分 + 每张动物卡的累计分 + 已激活自然之灵的额外分。</strong>总分相同，已放动物方块更多的人获胜，自然之灵方块不算。再相同就共享胜利。</p><p>终局可以逐项核对每个人的分数，所有人 Confirm results 后，Room Control 才能 Play Again。本实现只有 2024 基础盒，不含 Pulse、Crescendo、促销卡或其他 DLC。</p>',
        en: '<p>Either event below ends the game after the current round, so everyone receives the same number of turns.</p><ul><li>A player ends a turn with two or fewer empty spaces.</li><li>The bag cannot supply enough tokens to refill the market at turn end.</li></ul><p>An empty Animal deck does not end the game. Each round pauses at its results until everyone chooses Next Round.</p><p><strong>Final total = landscape points + each Animal card score + activated Spirit bonuses.</strong> Break tied totals by animal cubes placed, excluding Spirit cubes. If still tied, share the victory.</p><p>Check the itemized results, then choose Confirm results. Everyone must confirm before Room Control offers Play Again. Only the 2024 base box is included, with no Pulse, Crescendo, promos or other DLC.</p>' } },
      { id: "solo", label: { zh: "单人", en: "Solo" }, html: {
        zh: '<p>单人市场是三组板块、三张动物卡。每回合结束，把没选的六枚板块移出游戏，再从袋中拿九枚重新组成三组，所以不能把这一轮的好组留到下轮。</p><p>若本回合还没领动物卡，放完三枚板块后可以选择市场卡上的 Cycle，弃掉这张、翻一张新的。每回合最多一次，轮换后本回合不能再领卡。仍然可以安置已有的动物。</p>'
          + '<table class="harmonies-help-table"><caption>达到分数，获得对应的基础太阳(☀️)</caption><thead><tr><th scope="col">分数门槛</th><th scope="col">基础太阳数</th></tr></thead><tbody><tr><td>40 / 70 / 90 / 110</td><td>1 / 2 / 3 / 4</td></tr><tr><td>130 / 140 / 150 / 160</td><td>5 / 6 / 7 / 8</td></tr></tbody></table>'
          + '<p>取达到的最高门槛对应太阳数，再加以下修正。</p><ul><li>使用 A 面加 1 颗，B 面不加。</li><li>没启用自然之灵加 2 颗。</li><li>启用狮子、蝴蝶、猫、鹳鸟或蜻蜓加 1 颗，它们按群组计分。其他自然之灵不加。</li></ul>',
        en: '<p>Solo uses three token groups and three Animal cards. At turn end, remove all six unchosen tokens from the game and draw nine new ones to form three groups. A good group cannot be saved for your next turn.</p><p>If you took no Animal card this turn, you may choose Cycle on a market card after placing all three tokens. Discard it and reveal a replacement, once per turn. You cannot take a card afterwards that turn, but may still settle animals you already own.</p>'
          + '<table class="harmonies-help-table"><caption>Reach a score threshold to earn base suns (☀️)</caption><thead><tr><th scope="col">Score threshold</th><th scope="col">Base suns</th></tr></thead><tbody><tr><td>40 / 70 / 90 / 110</td><td>1 / 2 / 3 / 4</td></tr><tr><td>130 / 140 / 150 / 160</td><td>5 / 6 / 7 / 8</td></tr></tbody></table>'
          + '<p>Take only the highest threshold reached, then apply these bonuses.</p><ul><li>Add 1 sun for side A, none for side B.</li><li>Add 2 suns if Spirits are disabled.</li><li>Add 1 for Lion, Butterfly, Cat, Stork or Dragonfly, which score groups. Other Spirits add no suns.</li></ul>' } },
    ],
  };

  function init() {
    const byId = (suffix) => document.getElementById("harmonies" + suffix);
    const panel = byId("Panel");
    if (!panel || panel.dataset.initialized) return;
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
    panel.dataset.initialized = "true";
    const local = (zh, en) => window.obgHelpLang?.() === "en" ? en : zh;
    const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
    let view = null;
    let activeRoom = null;
    let boardPlayer = null;
    let selected = null;
    let chosen = null;
    let rotation = 0;
    let rotationCenter = null;
    let offer = null;
    let inFlight = false;
    let requestTimer = null;
    let tooltipTimer = null;
    let gesture = null;
    let suppressClick = false;
    let signature = null;
    const explanations = {
      supply: { zh: "剩余板块数量和动物牌库张数。只显示数量，不公开袋内或牌库的未来顺序。市场在回合结束补充。", en: "Counts of tokens in the bag and Animal cards in the deck, never their future order. Refill the market at turn end." },
      landscape: { zh: "地图的空格能放任意颜色。树木和山峰最多三层，建筑恰好两层。动物或自然之灵方块会永久锁住落点。A 面计最佳河流，B 面计所有岛。", en: "Any color fits an empty space. Trees and mountains reach three tokens, buildings exactly two. Animal or Spirit cubes permanently block stacking. Side A scores the best river, side B all islands." },
      capacity: { zh: "最多同时持有四张未完成卡，包括未完成的自然之灵。完成一张就释放一个名额。手机点击 Habitats 查看浮动卡牌，选择卡牌后浮窗收起，不遮挡摆放。", en: "Keep at most four unfinished cards, including your unfinished Spirit. Completion frees a slot. On phones, Habitats opens a floating card dock. Selecting a card closes it for placement." },
      market: { zh: "每回合必须选取一整组三枚板块，不能混选不同组。然后按任意顺序逐枚放到自己的地图，期间可以完成动物。", en: "Once per turn, take all three tokens from a single group, never mixing groups. Place them in any order, optionally settling animals in between." },
      take_card: { zh: "每回合最多领取一张动物卡，未完成卡最多四张。可在取板块前或摆放之间领取。市场空位只在回合结束时补充。", en: "Take at most one Animal card each turn, keeping at most four unfinished cards. Take it before or between token placements. Refill the slot only at turn end." },
      end_turn: { zh: "先取并放完三枚板块才能结束。结束前可以继续领取本回合唯一一张动物卡或放置更多动物。市场会补满，若触发终局则完成这一轮。", en: "Take and place all three tokens before ending. You may still take your one Animal card or settle more animals first. Refill the market, finishing the current round if the end was triggered." },
      confirm: { zh: "确认当前预览后立即执行，不能撤回。点空白、Cancel 或 Escape 取消尚未执行的选择。", en: "Commit this preview immediately. Committed moves cannot be undone. Click empty space, Cancel or Escape to cancel an uncommitted choice." },
      rotate: { zh: "栖息地图案围绕几何中心旋转六十度，并吸附到最近的六角格。金色方块标记动物落点，每格地形与层数都必须精确匹配。单格板块不需要旋转。", en: "Rotate the habitat 60 degrees around its geometric center, snapping to the nearest hex. The golden cube marks the animal's anchor. Match every terrain and height exactly. Single tokens need no rotation." },
      move: { zh: "沿六角地图把当前预览移动到相邻格。只有所有条件满足才允许确认。", en: "Move the current preview to a neighboring hex. Confirmation is enabled only when every placement condition is satisfied." },
      review: { zh: "检查本轮每位玩家得分和变化。所有人确认后才继续，终局则需要所有人确认详细分数后才能 Play Again。", en: "Inspect each player's score and change this round. Everyone must acknowledge to continue, or confirm the final breakdown before Play Again." },
      cycle: { zh: "单人模式在放完三枚板块且本回合没有领动物卡时，可换掉一张市场卡。该动作每回合最多一次，之后不能再领取动物卡。", en: "In solo, after placing all three tokens without taking an Animal card, replace one market card once. You cannot take a card afterwards this turn." },
    };
    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({ gameId: GAME_ID, attribute: "data-harmonies-explain", explanations: explanations,
      root: () => panel, button: byId("ExplainBtn"), bypass: ["#harmoniesHintBtn", ".obg-hint-dialog", "#harmoniesHelpBtn", "#harmoniesExplainBtn", "#harmoniesHabitatDockClose"] });
    const can = (kind) => Boolean(view?.legal_actions.includes(kind) && !inFlight);
    const cardName = (card) => local(card.zh, card.name);
    const playerById = (identity) => view?.players.find((player) => player.player_id === identity);
    const inspected = () => playerById(boardPlayer) || playerById(view?.you) || view?.players[0];

    const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: GAME_ID,
      button: byId("HintBtn"),
      className: "harmonies-hint-dialog",
      onOpen: () => { explain.exit(); help.close(); hideTip(); },
      render: (language) => {
        const english = language === "en";
        const hintModel = window.getHarmoniesHints(view, language);
        const paragraph = (content, className = "") => {
          const node = document.createElement("p");
          node.className = className;
          node.textContent = content;
          return node;
        };
        const container = document.createElement("div");
        container.append(paragraph(hintModel.summary, "harmonies-hint-summary"));
        if (!socket.connected || inFlight) container.append(paragraph(english
          ? (!socket.connected ? "Disconnected. Advice uses the last received state. Reconnect before acting." : "Your action is being confirmed. Advice refreshes when the new state arrives.")
          : (!socket.connected ? "连接已断开，建议基于最后收到的状态，请重连后再行动。" : "行动正在确认，收到最新状态后会自动更新建议。"), "harmonies-hint-notice"));
        if (hintModel.situation) {
          const situation = document.createElement("p");
          situation.className = "harmonies-hint-situation";
          situation.innerHTML = escape(hintModel.situation).replace(/\n/g, "<br>");
          container.append(situation);
        }
        if (hintModel.available.length) container.append(paragraph((english ? "Available now: " : "现在可以做：") + hintModel.available.join(" · "), "harmonies-hint-available"));
        if (hintModel.items.length) {
          const heading = document.createElement("h3");
          heading.textContent = english ? "What to do now" : "现在该做什么";
          container.append(heading);
          const list = document.createElement("ol");
          list.className = "harmonies-hint-list";
          for (const item of hintModel.items) {
            const row = document.createElement("li");
            row.dataset.harmoniesHintType = item.action.type;
            const title = document.createElement("h4");
            title.textContent = item.title;
            if (item.priority === 1) row.append(paragraph(english ? "Start here" : "优先考虑", "harmonies-hint-priority"));
            row.append(title, ...item.reasons.map(reason => paragraph(reason)));
            if (Number.isInteger(item.action.cell)) {
              if (item.priority === 1) row.append(hintMap(item.action, language));
              else {
                const details = document.createElement("details");
                const summary = document.createElement("summary");
                summary.textContent = english ? "Show this position" : "查看这个落点";
                details.append(summary, hintMap(item.action, language));
                row.append(details);
              }
            }
            list.append(row);
          }
          container.append(list);
        }
        container.append(...hintModel.notes.map(note => paragraph(note, "harmonies-hint-note")));
        return container.innerHTML;
      },
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    function describe(node, key, text, tip = false) {
      if (text) explanations[key] = text;
      node.setAttribute(ATTRIBUTE, key);
      if (tip) {
        node.dataset.harmoniesTip = key;
        node.tabIndex = 0;
      }
      return node;
    }
    function button(text, callback, key = "confirm") {
      const node = document.createElement("button");
      node.type = "button";
      node.textContent = text;
      node.disabled = inFlight;
      describe(node, key);
      node.addEventListener("click", callback);
      return node;
    }
    function hideTip() {
      clearTimeout(tooltipTimer);
      byId("Tooltip").classList.add("hidden");
    }
    function clearSelection() {
      selected = null;
      chosen = null;
      offer = null;
      rotation = 0;
      rotationCenter = null;
    }
    function dock(open) {
      panel.querySelector(".harmonies-habitats").classList.toggle("is-docked", open);
      byId("HabitatDockBtn").setAttribute("aria-expanded", String(open));
    }
    function send(action) {
      if (!can(action.type)) return;
      inFlight = true;
      hideTip();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { inFlight = false; render(); }, 8000);
      const payload = { room_id: activeRoom, action: { ...action, step: view.step } };
      if (typeof attachSkipValidation === "function") attachSkipValidation(payload);
      if (typeof recordActionLog === "function") recordActionLog(payload);
      socket.emit("game:action", payload);
      render();
    }
    function profile(stack) {
      const top = stack.at(-1);
      if (!top) return null;
      if (top === "green") return "T" + stack.length;
      if (top === "gray") return "M" + stack.length;
      if (top === "brown") return "L" + stack.length;
      if (top === "red") return stack.length === 2 ? "B" : "R";
      return top === "blue" ? "W" : "F";
    }
    function terrainText(kind) {
      const entry = STACKS[kind];
      return entry ? local(entry[2], entry[1]) + " (" + entry[0] + ")" : local("空格", "Empty space");
    }
    function colorFor(kind) {
      return view.catalog.tokens[STACKS[kind][3]].color;
    }
    function tokenNode(token, interactive = false) {
      const entry = view.catalog.tokens[token];
      const node = document.createElement(interactive ? "button" : "span");
      node.className = "harmonies-token";
      node.style.setProperty("--token-color", entry.color);
      node.textContent = entry.icon;
      node.setAttribute("aria-label", entry.name);
      describe(node, "token-" + token, { zh: entry.zh + " (" + entry.icon + ")。选择手中板块后点击地图上标记的合法格，再确认放置。", en: entry.name + " (" + entry.icon + "). Select a token in hand, choose a highlighted legal space and confirm." }, !interactive);
      if (interactive) {
        node.type = "button";
        node.disabled = !can("place_token") || !view.token_targets[token]?.length;
        node.setAttribute("aria-pressed", String(selected?.token === token));
        node.addEventListener("click", () => {
          boardPlayer = view.you;
          selected = selected?.token === token ? null : { token };
          chosen = null;
          offer = null;
          render();
        });
      }
      return node;
    }

    function patternSvg(card) {
      const sideB = view.config.side === "B";
      const points = card.pattern.map(([column, row, kind], index) => ({
        x: sideB ? 31.18 * (row + column / 2) : 27 * column,
        y: sideB ? 27 * column : 31.18 * (row + column / 2), kind, index }));
      const minX = Math.min(...points.map((point) => point.x)) - 20;
      const minY = Math.min(...points.map((point) => point.y)) - 20;
      const width = Math.max(...points.map((point) => point.x)) - minX + 20;
      const height = Math.max(...points.map((point) => point.y)) - minY + 20;
      return `<svg class="harmonies-pattern" viewBox="${minX} ${minY} ${width} ${height}" role="img" aria-label="${escape(card.pattern.map((entry) => terrainText(entry[2])).join(", "))}">${points.map(({ x: column, y: row, kind, index }) => {
        const entry = STACKS[kind];
        const hex = Array.from({ length: 6 }, (unused, corner) => {
          const angle = corner * Math.PI / 3 + (sideB ? Math.PI / 6 : 0);
          return `${column + 17 * Math.cos(angle)},${row + 17 * Math.sin(angle)}`;
        }).join(" ");
        const heightLabel = kind === "B" ? "2" : /[123]$/.test(kind) ? kind.at(-1) : "1";
        return `<polygon points="${hex}" fill="${colorFor(kind)}" fill-opacity=".24" stroke="${colorFor(kind)}" stroke-width="1.1"/><text x="${column}" y="${row - 1}" text-anchor="middle" font-size="13">${escape(entry[0])}</text><text x="${column}" y="${row + 11}" text-anchor="middle" fill="#294b40" font-size="8">${heightLabel}</text>${index === 0 ? `<rect x="${column + 7}" y="${row - 14}" width="8" height="8" rx="1.5" fill="#e5bd69" stroke="#8d672e" stroke-width="1.1"/>` : ""}`;
      }).join("")}</svg>`;
    }
    function cardDescription(card) {
      const habitat = card.pattern.map((entry, index) => (index === 0 ? local("动物落点：", "Cube anchor: ") : "") + terrainText(entry[2])).join(" → ");
      const rewards = card.spirit ? local(card.text_zh, card.en) : local("累计得分：", "Cumulative scores: ") + card.scores.join(" / ");
      return cardName(card) + " (" + card.icon + "). " + habitat + ". " + rewards + " " + local("图案可旋转六个方向，层数必须精确，金色方块标记落点。", "Rotate in six directions, match heights exactly. The golden cube marks the anchor.");
    }
    function cardNode(cardId, owned, callback, disabled = false) {
      const card = view.catalog.cards[cardId];
      const node = callback ? button("", callback, "card-" + cardId) : document.createElement("div");
      node.className = "harmonies-card";
      node.style.setProperty("--card-accent", colorFor(card.pattern[0][2]));
      const progress = owned?.placed || 0;
      const scores = card.spirit ? ["✧"] : card.scores;
      node.innerHTML = `<span class="harmonies-card-head"><span>${escape(cardName(card))}</span><span class="harmonies-card-animal" aria-hidden="true">${escape(card.icon)}</span></span>${patternSvg(card)}<span class="harmonies-card-track">${scores.map((score, index) => `<span class="${index < progress ? "is-scored" : ""}">${score}</span>`).join("")}</span><span class="harmonies-card-note">${card.spirit ? escape(local(card.text_zh, card.en)) : progress ? `${progress} / ${scores.length} · ${card.scores[progress - 1]} pts` : local("金色方块为动物落点", "Golden cube = anchor")}</span>`;
      describe(node, "card-" + cardId, cardDescription(card), !callback);
      if (callback) {
        node.disabled = disabled || inFlight;
        node.setAttribute("aria-pressed", String(selected?.card === cardId || offer?.card === cardId));
      }
      return node;
    }

    function boardGeometry() {
      const sideB = view.config.side === "B";
      const centers = view.coordinates.map(([column, row]) => sideB
        ? [Math.sqrt(3) * (row + column / 2), 1.5 * column]
        : [1.5 * column, Math.sqrt(3) * (row + column / 2)]);
      const radiusX = sideB ? Math.sqrt(3) / 2 : 1;
      const radiusY = sideB ? 1 : Math.sqrt(3) / 2;
      const left = Math.min(...centers.map((point) => point[0])) - radiusX - .07;
      const top = Math.min(...centers.map((point) => point[1])) - radiusY - .07;
      const width = Math.max(...centers.map((point) => point[0])) + radiusX + .07 - left;
      const height = Math.max(...centers.map((point) => point[1])) + radiusY + .07 - top;
      return { centers, radiusX, radiusY, left, top, width, height };
    }
    function hintMap(action, language) {
      const owner = playerById(view.you);
      const geometry = boardGeometry();
      const english = language === "en";
      const supports = new Set();
      if (action.type === "place_animal") {
        const [anchorColumn, anchorRow] = view.coordinates[action.cell];
        for (const [offsetColumn, offsetRow] of view.catalog.cards[action.card].pattern) {
          let column = offsetColumn;
          let row = offsetRow;
          for (let turn = 0; turn < action.rotation; turn += 1) [column, row] = [-row, column + row];
          supports.add(view.coordinates.findIndex(coordinate => coordinate[0] === anchorColumn + column && coordinate[1] === anchorRow + row));
        }
      }
      const figure = document.createElement("figure");
      figure.className = "harmonies-hint-map";
      const label = english ? `Your landscape. Suggested space ${action.cell + 1} has a gold outline.` : `你的地图。金边标出建议落点：第 ${action.cell + 1} 格。`;
      figure.innerHTML = `<svg viewBox="${geometry.left} ${geometry.top} ${geometry.width} ${geometry.height}" role="img" aria-label="${escape(label)}">${geometry.centers.map(([column, row], cell) => {
        const selectedTarget = cell === action.cell;
        const stack = owner.board[cell].stack;
        const kind = profile(stack);
        const polygon = Array.from({ length: 6 }, (unused, corner) => {
          const angle = corner * Math.PI / 3 + (view.config.side === "B" ? Math.PI / 6 : 0);
          return `${column + .91 * Math.cos(angle)},${row + .91 * Math.sin(angle)}`;
        }).join(" ");
        const top = stack.at(-1);
        const fill = top ? view.catalog.tokens[top].color : "#e5eadf";
        const number = selectedTarget ? action.cell + 1 : "";
        return `<g data-harmonies-hint-cell="${cell}"${selectedTarget ? ' data-harmonies-hint-target="true"' : ""}><polygon points="${polygon}" fill="${fill}" stroke="${selectedTarget || supports.has(cell) ? "#ffd17c" : "#74856c"}" stroke-width="${selectedTarget ? .13 : .04}"${supports.has(cell) && !selectedTarget ? ' stroke-dasharray=".1 .08"' : ""}/><text x="${column}" y="${row + .03}" text-anchor="middle" font-size=".52">${selectedTarget ? "" : escape(kind ? STACKS[kind][0] : "")}</text>${number ? `<circle cx="${column}" cy="${row}" r=".42" fill="#192b24"/><text x="${column}" y="${row + .15}" text-anchor="middle" fill="#fff4d8" font-size=".44" font-weight="700">${number}</text>` : ""}${stack.length ? `<text x="${column}" y="${row + .55}" text-anchor="middle" fill="#172c23" font-size=".3">${stack.length}</text>` : ""}${owner.board[cell].animal != null ? `<rect x="${column + .37}" y="${row - .57}" width=".24" height=".24" rx=".04" fill="#ffe0a3" stroke="#604921" stroke-width=".04"/>` : ""}</g>`;
      }).join("")}</svg><figcaption>${escape(label)} ${english ? "Numbers under terrain show height. Small squares are existing cubes." : "地形下方数字是层数，小方块表示已有动物。"}${action.type === "place_animal" ? (english ? " Gold dashes mark the rest of this habitat." : " 金色虚线圈出图案的其他格。") : ""}</figcaption>`;
      return figure;
    }
    function chosenHabitat() {
      if (!selected?.card || chosen === null) return null;
      return view.habitats[selected.card]?.find((move) => move.cell === chosen && move.rotation === rotation) || null;
    }
    function previewPattern() {
      if (!selected?.card || chosen === null) return [];
      const [column, row] = view.coordinates[chosen];
      return view.catalog.cards[selected.card].pattern.map(([offsetColumn, offsetRow, kind]) => {
        let rotatedColumn = offsetColumn;
        let rotatedRow = offsetRow;
        for (let turn = 0; turn < rotation; turn += 1) [rotatedColumn, rotatedRow] = [-rotatedRow, rotatedColumn + rotatedRow];
        const cell = view.coordinates.findIndex((coordinate) => coordinate[0] === column + rotatedColumn && coordinate[1] === row + rotatedRow);
        return { cell, kind };
      });
    }
    function rotateHabitat(direction) {
      if (!selected?.card || chosen === null) return;
      const pattern = view.catalog.cards[selected.card].pattern;
      const offsets = (angle) => pattern.map(([column, row]) => {
        for (let turn = 0; turn < angle; turn += 1) [column, row] = [-row, column + row];
        return [column, row];
      });
      const centerOf = (points) => [0, 1].map((axis) => points.reduce((total, point) => total + point[axis], 0) / points.length);
      if (!rotationCenter) {
        const current = centerOf(offsets(rotation));
        rotationCenter = view.coordinates[chosen].map((coordinate, axis) => coordinate + current[axis]);
      }
      rotation = (rotation + direction + 6) % 6;
      const center = centerOf(offsets(rotation));
      const target = rotationCenter.map((coordinate, axis) => coordinate - center[axis]);
      let distance = Infinity;
      view.coordinates.forEach(([column, row], index) => {
        const deltaColumn = column - target[0];
        const deltaRow = row - target[1];
        const candidate = deltaColumn * deltaColumn + deltaRow * deltaRow + deltaColumn * deltaRow;
        if (candidate < distance - 0.000001) {
          distance = candidate;
          chosen = index;
        }
      });
      renderBoard();
      renderPlacement();
    }
    function validChoice() {
      if (chosen === null || !selected) return false;
      return selected.token ? view.token_targets[selected.token]?.includes(chosen) : Boolean(chosenHabitat());
    }
    function selectCell(cell) {
      if (!selected || inFlight || inspected()?.player_id !== view.you) return;
      chosen = cell;
      rotationCenter = null;
      if (selected.card) {
        const choices = view.habitats[selected.card]?.filter((move) => move.cell === cell) || [];
        if (!choices.some((move) => move.rotation === rotation) && choices.length) rotation = choices[0].rotation;
      }
      renderBoard();
      renderPlacement();
    }
    function renderBoard() {
      const owner = inspected();
      if (!owner) return;
      const board = byId("Board");
      const geometry = boardGeometry();
      board.classList.toggle("side-b", view.config.side === "B");
      board.style.aspectRatio = `${geometry.width} / ${geometry.height}`;
      byId("BoardTitle").textContent = owner.player_id === view.you ? "Your landscape" : owner.name + " · landscape";
      byId("BoardInfo").textContent = `Side ${view.config.side} · ${owner.empty} empty`;
      const own = owner.player_id === view.you;
      const targets = new Set(own && selected?.token ? view.token_targets[selected.token] || [] : own && selected?.card ? (view.habitats[selected.card] || []).map((move) => move.cell) : []);
      const pattern = new Map(previewPattern().map((entry) => [entry.cell, entry.kind]));
      board.replaceChildren(...owner.board.map((cell, index) => {
        const interactive = Boolean(selected && own);
        const node = interactive ? button("", () => selectCell(index), "cell-" + index) : document.createElement("div");
        node.className = "harmonies-cell";
        node.dataset.harmoniesCell = index;
        node.style.left = `${100 * (geometry.centers[index][0] - geometry.radiusX - geometry.left) / geometry.width}%`;
        node.style.top = `${100 * (geometry.centers[index][1] - geometry.radiusY - geometry.top) / geometry.height}%`;
        node.style.width = `${200 * geometry.radiusX / geometry.width}%`;
        node.style.height = `${200 * geometry.radiusY / geometry.height}%`;
        const ghost = own && selected?.token && chosen === index && targets.has(index);
        const shownStack = ghost ? [...cell.stack, selected.token] : cell.stack;
        const kind = profile(shownStack);
        node.classList.toggle("is-empty", !kind);
        node.classList.toggle("is-target", targets.has(index));
        node.classList.toggle("is-chosen", own && chosen === index);
        node.classList.toggle("is-pattern", own && pattern.has(index));
        node.classList.toggle("is-invalid", own && pattern.has(index) && profile(cell.stack) !== pattern.get(index));
        node.classList.toggle("is-ghost", Boolean(ghost));
        node.classList.toggle("is-recent", view.last_move?.player_id === owner.player_id && view.last_move.cell === index);
        if (kind) node.style.setProperty("--cell-color", colorFor(kind) + "4a");
        const animal = cell.animal ? view.catalog.cards[cell.animal] : null;
        const tip = terrainText(kind) + (animal ? " · " + cardName(animal) + local("。已有方块，不能再叠放。", ". Cube present: no further stacking.") : "");
        describe(node, "cell-" + index, tip, !selected || !own);
        node.setAttribute("aria-label", `Space ${index + 1}: ${tip}${targets.has(index) ? ", legal target" : ""}`);
        node.innerHTML = `<span class="harmonies-hex"></span>${kind ? `<span class="harmonies-cell-content">${animal ? `<span class="harmonies-cube">${escape(animal.icon)}</span>` : `<span class="harmonies-stack-symbol">${escape(STACKS[kind][0])}</span>`}<span class="harmonies-stack-levels">${shownStack.map((token) => `<span style="--level-color:${view.catalog.tokens[token].color}"></span>`).join("")}</span></span>` : ""}`;
        return node;
      }));
      byId("Score").replaceChildren(...[["🌿", "trees", "Trees"], ["⛰️", "mountains", "Mountains"], ["🌾", "fields", "Fields"], ["🏠", "buildings", "Buildings"], ["💧", "water", view.config.side === "A" ? "River" : "Islands"], ["🐾", "animals", "Animals"]].map(([icon, key, title]) => {
        const node = document.createElement("div");
        node.className = "harmonies-scoreitem";
        node.innerHTML = `<span>${icon}</span><strong>${owner.score[key]}</strong>`;
        const rules = {
          trees: { zh: "一、二、三层树木分别得 1、3、7 分。纯树干不得分。", en: "Trees of heights 1, 2 and 3 score 1, 3 and 7 points. Bare wood scores zero." },
          mountains: { zh: "一、二、三层山峰分别得 1、3、7 分，但必须相邻另一座山峰，孤立山峰零分。", en: "Mountains of heights 1, 2 and 3 score 1, 3 and 7, but only beside another mountain. Isolated mountains score zero." },
          fields: { zh: "每片至少两格相邻田野得 5 分，不按格数重复计算。", en: "Each connected field group of at least two tokens scores 5, regardless of size." },
          buildings: { zh: "完整的两层建筑相邻格顶层至少有三种颜色才得 5 分，红色也算。", en: "A complete two-token building scores 5 only beside at least three different top-token colors, including red." },
          water: view.config.side === "A"
            ? { zh: "只计最佳河流。沿两点间最短路计算长度，长度 1–6 得 0、2、5、8、11、15 分，之后每格加 4 分。当前长度：" + owner.score.river_length, en: "Score only the best river, using the longest shortest water path. Lengths 1–6 score 0, 2, 5, 8, 11 and 15, then 4 per extra space. Current length: " + owner.score.river_length }
            : { zh: "每座被水域分隔的岛得 5 分，空格也属于岛。当前岛数：" + owner.score.islands, en: "Each non-water island scores 5, including empty spaces. Current islands: " + owner.score.islands },
          animals: { zh: "每张动物卡按已放方块数取累计分，不累加分数轨。未放方块的卡零分，不含自然之灵。", en: "Each Animal card scores its current cumulative track value, not the sum of all values. Untouched cards score zero. Spirits are separate." },
        };
        describe(node, "score-" + key, `${title} (${icon}): ${owner.score[key]} points. ` + local(rules[key].zh, rules[key].en), true);
        return node;
      }));
    }

    function renderPlacement() {
      const container = byId("Placement");
      container.replaceChildren();
      container.classList.toggle("hidden", !selected);
      if (!selected) return;
      const label = document.createElement("span");
      label.textContent = (selected.token ? view.catalog.tokens[selected.token].name : cardName(view.catalog.cards[selected.card]))
        + (chosen === null ? " · Choose a highlighted space" : ` · Space ${chosen + 1} · ${validChoice() ? "Ready" : "No matching habitat here"}`);
      container.append(label);
      if (chosen !== null) {
        const arrows = view.config.side === "B" ? ["↘", "↙", "←", "↖", "↗", "→"] : ["↘", "↗", "↑", "↖", "↙", "↓"];
        DIRECTIONS.forEach(([deltaColumn, deltaRow], index) => {
          const [column, row] = view.coordinates[chosen];
          const target = view.coordinates.findIndex((coordinate) => coordinate[0] === column + deltaColumn && coordinate[1] === row + deltaRow);
          const move = button(arrows[index], () => selectCell(target), "move");
          move.setAttribute("aria-label", "Move " + arrows[index]);
          move.disabled = target < 0 || inFlight;
          container.append(move);
        });
        if (selected.card) container.append(button("↺ Rotate", () => rotateHabitat(-1), "rotate"), button("↻ Rotate", () => rotateHabitat(1), "rotate"));
      }
      const commit = button(selected.token ? "Place token" : "Settle animal", () => {
        if (!validChoice()) return;
        send(selected.token ? { type: "place_token", token: selected.token, cell: chosen }
          : { type: "place_animal", card: selected.card, cell: chosen, rotation });
      });
      commit.className = "harmonies-primary";
      commit.disabled = !validChoice() || inFlight;
      container.append(commit, button("Cancel", () => { clearSelection(); render(); }));
      explain.refresh();
    }
    function renderHand() {
      const hand = byId("Hand");
      const ownTurn = view.current_turn === view.you;
      byId("HandLabel").textContent = ownTurn ? "In hand" : "Current hand";
      hand.replaceChildren(...view.turn.hand.map((token) => tokenNode(token, ownTurn)));
      if (!view.turn.hand.length) {
        const text = document.createElement("span");
        text.className = "harmonies-hand-empty";
        text.textContent = view.turn.tokens_taken ? "All tokens placed" : "Choose a market group";
        hand.append(text);
      }
    }
    function renderPlayers() {
      byId("Players").replaceChildren(...view.players.map((player) => {
        const marker = MARKERS[player.marker % MARKERS.length];
        const node = button("", () => { boardPlayer = player.player_id; clearSelection(); render(); }, "player-" + player.player_id);
        node.className = "harmonies-player";
        node.setAttribute("aria-pressed", String(inspected()?.player_id === player.player_id));
        node.innerHTML = `<span class="harmonies-marker" style="--marker-color:${marker[1]}">${marker[0]}</span><span class="harmonies-player-name">${escape(player.name)}${player.player_id === view.you ? " · you" : ""}</span><span class="harmonies-player-score">${player.score.total}</span>${player.player_id === view.current_turn ? "<span aria-label=\"Current turn\">•</span>" : ""}`;
        node.title = player.name;
        describe(node, "player-" + player.player_id, `${player.name}. ${player.score.total} points, ${player.score.animal_count} animals, ${player.empty} empty spaces. Select to inspect this public landscape.`);
        return node;
      }));
    }
    function renderOwned() {
      const owner = inspected();
      const active = [], completed = [];
      for (const owned of owner.cards) {
        const card = view.catalog.cards[owned.id];
        const complete = owned.placed >= (card.spirit ? 1 : card.scores.length);
        const callback = complete ? null : () => {
          if (owner.player_id !== view.you || !can("place_animal")) return;
          selected = selected?.card === owned.id ? null : { card: owned.id };
          chosen = null;
          offer = null;
          rotation = 0;
          rotationCenter = null;
          dock(false);
          render();
          byId("Board").scrollIntoView({ block: "nearest", behavior: "auto" });
        };
        const node = cardNode(owned.id, owned, callback, owner.player_id !== view.you || !can("place_animal") || !view.habitats[owned.id]?.length);
        (complete ? completed : active).push(node);
      }
      byId("Owned").replaceChildren(...active);
      byId("CompletedCards").replaceChildren(...completed);
      byId("CompletedCount").textContent = completed.length;
      byId("Completed").classList.toggle("hidden", !completed.length);
      byId("Capacity").textContent = `${owner.active_cards} / 4`;
      byId("HabitatDockBtn").textContent = `Habitats ${owner.active_cards}/4`;
      byId("HabitatTitle").textContent = owner.player_id === view.you ? "Your habitats" : owner.name + " · habitats";
      if (!active.length) byId("Owned").innerHTML = '<div class="harmonies-empty-note">A place for life.<br>Take an Animal card from the trail.</div>';
    }

    function confirmOverlay(container, confirmText, callback, key = "confirm") {
      const overlay = document.createElement("div");
      overlay.className = "harmonies-confirm-inline";
      overlay.append(button(confirmText, callback, key), button("Cancel", () => { offer = null; render(); }));
      container.append(overlay);
    }
    function renderMarkets() {
      const market = byId("Market");
      market.style.gridTemplateColumns = `repeat(${view.market.length},minmax(0,1fr))`;
      market.replaceChildren(...view.market.map((group, slot) => {
        const container = document.createElement("div");
        container.className = "harmonies-card-slot";
        const node = button("", () => { clearSelection(); offer = { type: "tokens", slot }; renderMarkets(); renderPlacement(); renderBoard(); }, "market-" + slot);
        node.className = "harmonies-group";
        node.style.width = "100%";
        node.disabled = !can("take_tokens") || group.length !== 3;
        node.setAttribute("aria-label", `Token group ${slot + 1}: ${group.map((token) => view.catalog.tokens[token].name).join(", ") || "Taken"}`);
        node.setAttribute("aria-pressed", String(offer?.type === "tokens" && offer.slot === slot));
        if (group.length) node.append(...group.map((token) => {
          const visual = tokenNode(token);
          visual.removeAttribute(ATTRIBUTE);
          visual.removeAttribute("data-harmonies-tip");
          visual.removeAttribute("tabindex");
          return visual;
        }));
        else node.textContent = "—";
        describe(node, "market-" + slot, group.length ? local("整组取得：", "Take this entire group: ") + group.map((token) => view.catalog.tokens[token].name + " (" + view.catalog.tokens[token].icon + ")").join(", ") + local("。随后三枚都必须放完。", ". All three must then be placed.") : local("已被取走，回合结束时补充。", "Already taken. Refilled at turn end."));
        container.append(node);
        if (offer?.type === "tokens" && offer.slot === slot) confirmOverlay(container, "Take", () => send({ type: "take_tokens", slot }));
        return container;
      }));
      const cards = byId("CardMarket");
      if (view.card_market.length === 3) cards.style.gridTemplateColumns = "repeat(3,minmax(0,1fr))";
      else cards.style.removeProperty("grid-template-columns");
      cards.replaceChildren(...view.card_market.map((cardId, slot) => {
        const container = document.createElement("div");
        container.className = "harmonies-card-slot";
        if (!cardId) {
          container.innerHTML = '<div class="harmonies-empty-note">Taken</div>';
          return container;
        }
        const node = cardNode(cardId, null, () => {
          clearSelection();
          offer = { type: "card", card: cardId, slot };
          renderMarkets();
          renderPlacement();
          renderBoard();
        }, !can("take_card") && !can("cycle_card"));
        container.append(node);
        if (offer?.type === "card" && offer.slot === slot) {
          const overlay = document.createElement("div");
          overlay.className = "harmonies-confirm-inline";
          if (can("take_card")) overlay.append(button("Take card", () => send({ type: "take_card", slot })));
          if (can("cycle_card")) overlay.append(button("Cycle", () => send({ type: "cycle_card", slot }), "cycle"));
          overlay.append(button("Cancel", () => { offer = null; renderMarkets(); }));
          container.append(overlay);
        }
        return container;
      }));
      explain.refresh();
    }
    function renderSpiritChoice() {
      byId("SpiritChoice").classList.toggle("hidden", !view.spirit_choices.length || !can("choose_spirit"));
      byId("SpiritOffers").replaceChildren(...view.spirit_choices.map((cardId) => {
        const container = document.createElement("div");
        container.className = "harmonies-card-slot";
        container.append(cardNode(cardId, null, () => { offer = { type: "spirit", card: cardId }; renderSpiritChoice(); }, !can("choose_spirit")));
        if (offer?.type === "spirit" && offer.card === cardId) confirmOverlay(container, "Choose", () => send({ type: "choose_spirit", card: cardId }));
        return container;
      }));
    }
    function renderReview() {
      const review = byId("Review");
      const final = ["final_review", "game_over"].includes(view.stage);
      const visible = final || view.stage === "round_review";
      review.classList.toggle("hidden", !visible);
      if (!visible) return;
      review.replaceChildren();
      const title = document.createElement("h3");
      title.textContent = final ? "A world in harmony" : `Round ${view.round} · a moment to look back`;
      review.append(title);
      if (final) {
        const winner = document.createElement("p");
        winner.textContent = (view.players.length > 1 ? "Winner: " : "Landscape complete: ") + view.winner.map((identity) => playerById(identity)?.name).join(" & ");
        review.append(winner);
        if (view.solo) {
          const suns = document.createElement("p");
          suns.textContent = `☀️ ${view.solo.suns} suns · ${view.solo.base_suns} from score + ${view.solo.modifier} configuration bonus`;
          describe(suns, "solo", { zh: "太阳(☀️)门槛为 40、70、90、110、130、140、150、160 分。A 面加一，无自然之灵加二，群组计分自然之灵加一。", en: "Sun (☀️) thresholds are 40, 70, 90, 110, 130, 140, 150 and 160 points. Add one for side A, two without Spirits, or one with a group-scoring Spirit." }, true);
          review.append(suns);
        }
      }
      const controls = document.createElement("div");
      controls.className = "harmonies-review-controls";
      const next = button(final ? "Confirm results" : "Next Round", () => send({ type: final ? "confirm_end" : "next_round" }), "review");
      next.disabled = !can(final ? "confirm_end" : "next_round");
      if (view.game_over) next.textContent = "Results confirmed";
      else if (view.review_ready.includes(view.you)) next.textContent = "Waiting for others";
      const count = document.createElement("span");
      count.textContent = `${view.review_ready.length} / ${view.players.length} confirmed`;
      controls.append(next, count);
      review.append(controls);
      const results = document.createElement("div");
      results.className = "harmonies-results";
      for (const player of view.players) {
        const score = view.scores?.[player.player_id] || player.score;
        const article = document.createElement("article");
        article.className = "harmonies-result";
        const summary = view.round_summary.find((entry) => entry.player_id === player.player_id);
        article.innerHTML = `<h4><span>${escape(MARKERS[player.marker][0] + " " + player.name)}</span><strong>${score.total} pts${!final && summary ? ` (${summary.delta >= 0 ? "+" : ""}${summary.delta})` : ""}</strong></h4><dl>${[["Trees 🌿", score.trees], ["Mountains ⛰️", score.mountains], ["Fields 🌾", score.fields], ["Buildings 🏠", score.buildings], [view.config.side === "A" ? `River 💧 · length ${score.river_length}` : `Islands 💧 · ${score.islands}`, score.water], ["Animals 🐾", score.animals], ["Nature's Spirit", score.spirits], ["Animal cubes placed", score.animal_count]].map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`).join("")}</dl>`;
        if (final) {
          const details = document.createElement("details");
          const lines = [];
          for (const [category, entries] of Object.entries(score.details)) {
            for (const entry of entries) lines.push(`${category}: ${entry.cell !== undefined ? `space ${entry.cell + 1}` : entry.cells ? `spaces ${entry.cells.map((cell) => cell + 1).join(", ")}` : `length ${entry.length}`} · ${entry.points} pts`);
          }
          for (const entry of [...score.animal_cards, ...score.spirit_cards]) lines.push(`${cardName(view.catalog.cards[entry.id])} · ${entry.placed} placed · ${entry.points} pts`);
          details.innerHTML = `<summary>Every scoring item</summary><ul>${lines.map((line) => `<li>${escape(line)}</li>`).join("")}</ul>`;
          article.append(details);
        }
        results.append(article);
      }
      review.append(results);
    }
    function renderLog() {
      byId("Log").replaceChildren(...view.history.slice(-60).map((entry) => {
        const node = document.createElement("li");
        const name = playerById(entry.player_id)?.name || "Player";
        const card = entry.card && view.catalog.cards[entry.card];
        const extra = card ? ` · ${cardName(card)}` : entry.token ? ` · ${view.catalog.tokens[entry.token].name}` : "";
        node.textContent = `${name}: ${entry.type.replaceAll("_", " ")}${extra}${entry.cell !== undefined ? ` · space ${entry.cell + 1}` : ""}`;
        return node;
      }));
    }
    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      byId("Round").textContent = `Round ${view.round} · ${view.players.length === 1 ? "Solo" : view.players.length + " players"}`;
      byId("Supply").textContent = `${view.bag_count} tokens · ${view.deck_count} cards`;
      const actor = playerById(view.current_turn);
      byId("Status").textContent = view.stage === "playing"
        ? (actor?.player_id === view.you ? "Your turn" : `${actor?.name || "Player"}'s turn`)
          + (view.spirit_choices.length && actor?.player_id === view.you ? " · Choose a Spirit" : ` · ${view.turn.hand.length ? "Place " + view.turn.hand.length + " tokens" : view.turn.tokens_taken ? "Settle animals or end turn" : "Take a group of three"}`)
        : view.stage === "round_review" ? "Round complete · review together" : view.game_over ? "Results confirmed · Play Again in Room Control" : "Final results · everyone must confirm";
      if (view.end_trigger && view.stage === "playing") byId("Status").textContent += " · Final round";
      document.body.classList.toggle("harmonies-turn-attention", Boolean(view.legal_actions.length && !view.game_over));
      byId("EndTurnBtn").disabled = !can("end_turn");
      renderPlayers();
      renderBoard();
      renderPlacement();
      renderHand();
      renderOwned();
      renderMarkets();
      renderSpiritChoice();
      renderReview();
      renderLog();
      byId("Legend").replaceChildren(...Object.entries(view.catalog.tokens).map(([token, entry]) => {
        const node = document.createElement("span");
        node.textContent = `${entry.icon} ${entry.name}`;
        return describe(node, "legend-" + token, { zh: entry.zh + " (" + entry.icon + ")。完整堆叠和计分规则见 Help。", en: entry.name + " (" + entry.icon + "). See Help for stacking and scoring." }, true);
      }));
      if (typeof updateRoomControlsTurnIndicator === "function") updateRoomControlsTurnIndicator();
      explain.refresh();
      hintWidget.refresh();
    }

    function renderState(data) {
      if (data?.game_type !== GAME_ID || !data.view || data.room_id !== currentRoomState?.room_id || currentRoomState.game_type !== GAME_ID) return;
      const nextSignature = JSON.stringify([data.room_id, data.view.you, data.view.step, data.view.review_ready]);
      if (nextSignature !== signature) {
        clearSelection();
        hideTip();
      }
      signature = nextSignature;
      activeRoom = data.room_id;
      view = data.view;
      if (!playerById(boardPlayer)) boardPlayer = view.you || view.players[0]?.player_id;
      inFlight = false;
      clearTimeout(requestTimer);
      byId("ConfigBox").classList.add("hidden");
      byId("ConfigBox").setAttribute("aria-hidden", "true");
      byId("Side").value = view.config.side;
      byId("Spirits").checked = view.config.nature_spirits;
      render();
    }
    function syncRoom(room) {
      const active = room?.game_type === GAME_ID;
      const lobby = active && room.status === "lobby";
      byId("ConfigBox").classList.toggle("hidden", !lobby);
      byId("ConfigBox").setAttribute("aria-hidden", String(!lobby));
      byId("Side").disabled = !lobby;
      byId("Spirits").disabled = !lobby;
      if (!active || activeRoom !== room.room_id || lobby) {
        if (active && activeRoom !== room.room_id) {
          byId("Side").value = room.game_config?.side || "A";
          byId("Spirits").checked = Boolean(room.game_config?.nature_spirits);
        }
        activeRoom = active ? room.room_id : null;
        view = null;
        boardPlayer = null;
        signature = null;
        inFlight = false;
        clearTimeout(requestTimer);
        clearSelection();
        hideTip();
        dock(false);
        help.close();
        explain.exit();
        hintWidget.close();
        document.body.classList.remove("harmonies-turn-attention");
        byId("Lobby").classList.remove("hidden");
        byId("Table").classList.add("hidden");
      }
    }
    function showTip(node) {
      if (!node || explain.isActive() || node.closest("button")) return;
      const entry = explanations[node.dataset.harmoniesTip];
      if (!entry) return;
      const tip = byId("Tooltip");
      tip.textContent = typeof entry === "string" ? entry : local(entry.zh, entry.en);
      tip.classList.remove("hidden");
      const box = node.getBoundingClientRect();
      const bounds = tip.getBoundingClientRect();
      tip.style.left = `${Math.max(10, Math.min(window.innerWidth - bounds.width - 10, box.left + box.width / 2 - bounds.width / 2))}px`;
      tip.style.top = `${Math.max(10, Math.min(window.innerHeight - bounds.height - 10, box.bottom + 6))}px`;
      clearTimeout(tooltipTimer);
      tooltipTimer = setTimeout(hideTip, 3000);
    }
    byId("HintBtn").addEventListener("click", () => hintWidget.open());
    byId("HelpBtn").addEventListener("click", () => { hintWidget.close(); explain.exit(); hideTip(); help.open(); });
    byId("ExplainBtn").addEventListener("click", () => { hideTip(); explain.toggle(); });
    byId("EndTurnBtn").addEventListener("click", () => send({ type: "end_turn" }));
    byId("HabitatDockBtn").addEventListener("click", () => dock(!panel.querySelector(".harmonies-habitats").classList.contains("is-docked")));
    byId("HabitatDockClose").addEventListener("click", () => dock(false));
    panel.addEventListener("pointerover", (event) => { if (event.pointerType === "mouse") showTip(event.target.closest("[data-harmonies-tip]")); });
    panel.addEventListener("pointerout", () => hideTip());
    panel.addEventListener("focusin", (event) => showTip(event.target.closest("[data-harmonies-tip]")));
    document.addEventListener("pointerdown", (event) => {
      if (!panel.contains(event.target)) return;
      suppressClick = false;
      gesture = { id: event.pointerId, column: event.clientX, row: event.clientY, touch: event.pointerType === "touch", moved: false };
    }, true);
    document.addEventListener("pointermove", (event) => {
      if (gesture?.id === event.pointerId && Math.hypot(event.clientX - gesture.column, event.clientY - gesture.row) > 10) gesture.moved = true;
    }, true);
    document.addEventListener("pointerup", (event) => {
      if (!gesture || event.pointerId !== gesture.id) return;
      suppressClick = gesture.moved;
      if (!gesture.moved && gesture.touch) showTip(event.target.closest("[data-harmonies-tip]"));
      gesture = null;
    }, true);
    document.addEventListener("pointercancel", () => { suppressClick = true; gesture = null; }, true);
    panel.addEventListener("click", (event) => {
      if (suppressClick) {
        suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (explain.isActive() || event.target.closest("button, summary, details, [data-harmonies-tip], .harmonies-placement, .harmonies-confirm-inline")) return;
      if (selected || offer) { clearSelection(); render(); }
    }, true);
    document.addEventListener("keydown", (event) => {
      if (currentGameType !== GAME_ID) return;
      if (hintWidget.isOpen()) return;
      if (event.key === "Escape") { clearSelection(); hideTip(); dock(false); if (view) render(); }
      if (event.target.closest?.("input, select, textarea, dialog") || explain.isActive()) return;
      if (event.key.toLowerCase() === "r" && selected?.card) {
        event.preventDefault();
        rotateHabitat(event.shiftKey ? -1 : 1);
      }
    });
    document.addEventListener("obg:help-lang", () => { if (view) render(); });
    window.addEventListener("scroll", hideTip, true);
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => { if (inFlight) { inFlight = false; clearTimeout(requestTimer); render(); } });
    socket.on("disconnect", () => { inFlight = false; clearTimeout(requestTimer); clearSelection(); hideTip(); if (view) render(); });
    window.getHarmoniesConfig = () => ({ side: byId("Side").value, nature_spirits: byId("Spirits").checked });
    window.renderHarmoniesGameState = renderState;
    window.showHarmoniesHeaderActions = (show) => {
      byId("HeaderActions").style.display = show ? "flex" : "none";
      if (!show) {
        byId("ConfigBox").classList.add("hidden");
        byId("ConfigBox").setAttribute("aria-hidden", "true");
        hideTip();
        dock(false);
        help.close();
        explain.exit();
        hintWidget.close();
        document.body.classList.remove("harmonies-turn-attention");
      }
    };
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && currentRoomState?.game_type === GAME_ID && currentRoomState.status !== "lobby") renderState(lastGameStatePayload);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
