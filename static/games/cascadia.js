(function () {
  "use strict";

  const GAME_ID = "cascadia";
  const ATTRIBUTE = "data-cascadia-explain";
  const RADIUS = 40;
  const SQ3 = Math.sqrt(3);
  const INNER = 0.58;
  const DIRECTIONS = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
  const ARROWS = ["↘", "↓", "↙", "↖", "↑", "↗"];
  const MARKERS = [["●", "#2f7d4f"], ["◆", "#b5532a"], ["▲", "#2f6ea5"], ["■", "#7a4a8c"]];
  const NATURE = "🍃";
  const TABS = ["market", "cards", "scores", "log"];

  const HELP = {
    gameId: GAME_ID, compact: true,
    title: { zh: "卡斯卡迪亚 · 基础版", en: "Cascadia · Base game" },
    basic: {
      win: { zh: "20 回合后总分最高的人获胜。总分来自动物计分卡、栖息地廊道、多数奖励和剩下的自然标记(🍃)。", en: "After 20 turns the highest total wins. Points come from wildlife scoring cards, habitat corridors, majority bonuses and leftover Nature Tokens (🍃)." },
      turn: { zh: "每回合从市场拿一个板块和一个动物标记，把板块接到版图边缘，再把标记放到支持它的板块上。", en: "Each turn draft one tile and one wildlife token, attach the tile to your environment, then place the token on a tile that accepts it." },
      key: { zh: "让同一种栖息地沿公共边连成大片的廊道，同时按计分卡摆好动物。相邻两格的公共边地形相同才算连通。", en: "Grow large corridors of one habitat through matching edges while arranging wildlife for the scoring cards." },
    },
    sections: [
      { id: "turn", label: { zh: "回合", en: "Turns" }, html: {
        zh: '<p>每回合按顺序做下面三件事。市场里的 4 组各是一个板块配一个动物标记。</p>'
          + '<p>先认一下界面。下面是手机版的实拍图，编号对应下面的说明。电脑版把 Market、Cards、Scores、Log 四栏并排显示在右边，内容一样。</p>'
          + '<figure class="cascadia-help-figure"><img src="/static/assets/cascadia/help_mobile.png?v=1" alt="手机版牌桌界面" loading="lazy"></figure>'
          + '<ol class="cascadia-help-legend">'
          + '<li><b>状态栏</b>：现在轮到谁、进行到哪一步。</li>'
          + '<li><b>玩家</b>：点名字可以查看别人的版图，数字是实时总分。</li>'
          + '<li><b>版图</b>：六角格版图，上方有缩小、放大、Fit、1:1 四个按钮。</li>'
          + '<li><b>Draft</b>：这一回合拿到的板块和标记，点哪个就先放哪个。</li>'
          + '<li><b>标签页</b>：Market、Cards、Scores、Log 四栏，手机上一次显示一栏。</li>'
          + '<li><b>Market</b>：四组「板块 + 动物标记」，轮到你时在这里选。</li></ol>'
          + '<h3>第一步：选一组</h3>'
          + '<p>在 Market 里点一个板块和一个标记，再按 Take。同一组里的一对免费，跨组拼要花 1 个自然标记(🍃)。</p>'
          + '<figure class="cascadia-help-figure"><img src="/static/assets/cascadia/help_draft.png?v=1" alt="选组时的确认条" loading="lazy"></figure>'
          + '<ol class="cascadia-help-legend">'
          + '<li><b>选中的板块</b>：带绿色边框。点板块会自动带选同组的标记。</li>'
          + '<li><b>选中的标记</b>：想换别组的标记就点它。</li>'
          + '<li><b>确认条</b>：说明这一手是免费还是要花自然标记。</li>'
          + '<li><b>Take</b>：确认拿取。</li>'
          + '<li><b>取消</b>：放弃这次选择，也可以直接点空白处。</li></ol>'
          + '<h3>第二步：放板块</h3>'
          + '<p>点版图边缘的虚线空位，出现预览后可以旋转方向，再按放板块。板块必须贴着已有板块，不能叠放。</p>'
          + '<figure class="cascadia-help-figure"><img src="/static/assets/cascadia/help_place_tile.png?v=1" alt="放板块时的预览和按钮" loading="lazy"></figure>'
          + '<ol class="cascadia-help-legend">'
          + '<li><b>虚线空位</b>：板块只能放在这些位置，点一下选中。</li>'
          + '<li><b>板块预览</b>：半透明的板块就是准备放下的样子。</li>'
          + '<li><b>箭头</b>：把预览挪到相邻的空位。</li>'
          + '<li><b>旋转</b>：每次转 60 度，也可以按键盘 R 键。</li>'
          + '<li><b>放板块</b>：确认放下。</li>'
          + '<li><b>取消</b>：换个位置重新选。</li>'
          + '<li><b>Draft</b>：高亮的一项是现在正在放的东西。想先放标记就点「放标记」。</li></ol>'
          + '<h3>第三步：放标记</h3>'
          + '<p>点带高亮圈的板块，再按放。没有地方能放或者不想放，就按不放标记，标记回到布袋。</p>'
          + '<figure class="cascadia-help-figure"><img src="/static/assets/cascadia/help_place_token.png?v=1" alt="放动物标记时的界面" loading="lazy"></figure>'
          + '<ol class="cascadia-help-legend">'
          + '<li><b>高亮的板块</b>：只有列着这只动物、且还没有标记的板块会亮起来。</li>'
          + '<li><b>放</b>：确认把标记放上去。</li>'
          + '<li><b>取消</b>：换一个板块。</li>'
          + '<li><b>Draft 里的标记</b>：现在正在处理的这一项。</li>'
          + '<li><b>不放标记</b>：放不了或不想放时点它，再点一次确认。</li></ol>'
          + '<p>板块和标记的先后可以自己决定，在 Draft 里点哪一个就先放哪一个。两样都处理完，回合自动结束，市场只补空位。</p>'
          + '<p><strong>过度繁殖：</strong>4 个标记全一样时会自动重抽。恰好 3 个一样时，当前玩家每回合可以免费重抽这 3 个一次，按 Market 右上角的 Wipe 即可。</p>',
        en: '<p>Every turn follows these three steps. The four market slots each hold one tile paired with one wildlife token.</p>'
          + '<p>First, find your way around. The photo below is the phone layout and the numbers match the list. On a desktop the Market, Cards, Scores and Log panels sit side by side on the right.</p>'
          + '<figure class="cascadia-help-figure"><img src="/static/assets/cascadia/help_mobile.png?v=1" alt="The table on a phone" loading="lazy"></figure>'
          + '<ol class="cascadia-help-legend">'
          + '<li><b>Status line</b>: whose turn it is and what they are doing.</li>'
          + '<li><b>Players</b>: tap a name to inspect another environment. The number is a live total.</li>'
          + '<li><b>Environment</b>: the hex board, with zoom out, zoom in, Fit and 1:1 buttons above it.</li>'
          + '<li><b>Draft</b>: the tile and token you took this turn. Select one to place it first.</li>'
          + '<li><b>Tabs</b>: Market, Cards, Scores and Log. A phone shows one tab at a time.</li>'
          + '<li><b>Market</b>: four tile-and-token pairs to draft from on your turn.</li></ol>'
          + '<h3>Step 1: draft a pair</h3>'
          + '<p>Select a tile and a token in the Market, then press Take. A pair from the same slot is free. Mixing slots costs 1 Nature Token (🍃).</p>'
          + '<figure class="cascadia-help-figure"><img src="/static/assets/cascadia/help_draft.png?v=1" alt="Confirming a drafted pair" loading="lazy"></figure>'
          + '<ol class="cascadia-help-legend">'
          + '<li><b>Selected tile</b>: it has a green frame. Picking a tile also picks the token in its slot.</li>'
          + '<li><b>Selected token</b>: tap a token in another slot if you want a different one.</li>'
          + '<li><b>Confirmation bar</b>: says whether the pick is free or costs a Nature Token.</li>'
          + '<li><b>Take</b>: confirms the pick.</li>'
          + '<li><b>Cancel</b>: drops the selection. Tapping empty space works too.</li></ol>'
          + '<h3>Step 2: place the tile</h3>'
          + '<p>Click a dashed space beside your environment, rotate the preview if you like, then press Place tile. Tiles must touch an existing tile and never overlap.</p>'
          + '<figure class="cascadia-help-figure"><img src="/static/assets/cascadia/help_place_tile.png?v=1" alt="Placing a tile" loading="lazy"></figure>'
          + '<ol class="cascadia-help-legend">'
          + '<li><b>Dashed space</b>: tiles can only go here. Tap one to select it.</li>'
          + '<li><b>Tile preview</b>: the pale tile shows what will be placed.</li>'
          + '<li><b>Arrows</b>: move the preview to a neighboring space.</li>'
          + '<li><b>Rotate</b>: turns 60 degrees. The R key rotates too.</li>'
          + '<li><b>Place tile</b>: confirms the placement.</li>'
          + '<li><b>Cancel</b>: pick a different space.</li>'
          + '<li><b>Draft</b>: the highlighted item is the one you are placing. Tap Place token to place the token first.</li></ol>'
          + '<h3>Step 3: place the token</h3>'
          + '<p>Click a highlighted tile, then press Place. If no tile accepts it or you prefer not to place it, press Skip token and it returns to the bag.</p>'
          + '<figure class="cascadia-help-figure"><img src="/static/assets/cascadia/help_place_token.png?v=1" alt="Placing a wildlife token" loading="lazy"></figure>'
          + '<ol class="cascadia-help-legend">'
          + '<li><b>Highlighted tile</b>: only tiles that list this animal and hold no token light up.</li>'
          + '<li><b>Place</b>: confirms the token.</li>'
          + '<li><b>Cancel</b>: choose another tile.</li>'
          + '<li><b>Draft token</b>: the item being resolved right now.</li>'
          + '<li><b>Skip token</b>: tap it, then tap again to confirm.</li></ol>'
          + '<p>You may place the tile and the token in either order. Select one in Draft to place it first. The turn ends automatically once both are resolved, and only empty market slots refill.</p>'
          + '<p><strong>Overpopulation:</strong> four identical tokens are wiped automatically. With exactly three identical tokens the active player may wipe those three once per turn for free with the Wipe button.</p>' } },
      { id: "nature", label: { zh: "自然标记", en: "Nature tokens" }, html: {
        zh: '<p>把动物标记放到关键板块上，立刻拿 1 个自然标记(🍃)。关键板块只有一种栖息地，在版图上内圈有金色描边。</p>'
          + '<p>轮到你时，在选板块之前可以花 1 个自然标记做下面任意一件事，每回合花几次都可以。</p>'
          + '<ul><li>任选一个板块，配任选一个标记。</li><li>按 Wipe 后选中任意数量的标记，把它们重抽。</li></ul>'
          + '<p>没花掉的自然标记在终局每个算 1 分。</p>',
        en: '<p>Place a wildlife token on a keystone tile to gain 1 Nature Token (🍃). Keystone tiles show a single habitat and have a gold inner rim.</p>'
          + '<p>On your turn, before drafting, you may spend 1 Nature Token to do either of these. There is no limit per turn.</p>'
          + '<ul><li>Take any one tile together with any one token.</li><li>Press Wipe, select any number of tokens and redraw them.</li></ul>'
          + '<p>Every unspent Nature Token is worth 1 point at the end of the game.</p>' } },
      { id: "score", label: { zh: "计分", en: "Scoring" }, html: {
        zh: '<p>对局中随时可以看比分。Cards、Scores、Log 三栏长这样。</p>'
          + '<figure class="cascadia-help-figure"><img src="/static/assets/cascadia/help_scores_log.png?v=1" alt="计分卡、比分和日志" loading="lazy"></figure>'
          + '<ol class="cascadia-help-legend">'
          + '<li><b>动物计分卡</b>：本局用的五张卡，右边的数字是你现在得的分数。</li>'
          + '<li><b>Scores</b>：每个人的实时总分。动物小标是计分卡得分，栖息地小标是最大廊道的格数，括号里是多数奖励。</li>'
          + '<li><b>Game log</b>：每一步操作的记录。</li></ol>'
          + '<p>终局把下面四项相加。</p>'
          + '<table class="cascadia-help-table"><caption>得分来源</caption><thead><tr><th scope="col">来源</th><th scope="col">算法</th></tr></thead><tbody>'
          + '<tr><th scope="row">动物计分卡</th><td>五种动物各一张卡，按卡面图案算分。</td></tr>'
          + '<tr><th scope="row">栖息地廊道</th><td>五种栖息地各取最大的一片连通区域，片里有几格就得几分。相邻两块在公共边上地形相同才算连通。</td></tr>'
          + '<tr><th scope="row">多数奖励</th><td>每种栖息地比较所有人的最大廊道，见下表。</td></tr>'
          + '<tr><th scope="row">自然标记</th><td>每个没花掉的自然标记(🍃) 1 分。</td></tr></tbody></table>'
          + '<table class="cascadia-help-table"><caption>多数奖励</caption><thead><tr><th scope="col">人数</th><th scope="col">奖励</th></tr></thead><tbody>'
          + '<tr><th scope="row">单人</th><td>廊道达到 7 格得 2 分。</td></tr>'
          + '<tr><th scope="row">2 人</th><td>最大者得 2 分，平局各得 1 分，没有第二名奖励。</td></tr>'
          + '<tr><th scope="row">3 或 4 人</th><td>最大者 3 分，第二名 1 分。两人并列最大各 2 分并且没有第二名。三人以上并列最大各 1 分。第二名并列不得分。</td></tr></tbody></table>'
          + '<p>总分相同就比剩下的自然标记，再相同就共享胜利。</p>',
        en: '<p>You can check the scores at any time. This is what the Cards, Scores and Log panels look like.</p>'
          + '<figure class="cascadia-help-figure"><img src="/static/assets/cascadia/help_scores_log.png?v=1" alt="Scoring cards, scores and log" loading="lazy"></figure>'
          + '<ol class="cascadia-help-legend">'
          + '<li><b>Wildlife scoring cards</b>: the five cards for this game. The number on the right is what you score on that card right now.</li>'
          + '<li><b>Scores</b>: each player\'s live total. Animal chips are card points and habitat chips are largest corridor sizes with the majority bonus in brackets.</li>'
          + '<li><b>Game log</b>: a record of every action.</li></ol>'
          + '<p>Your final score is the sum of these four parts.</p>'
          + '<table class="cascadia-help-table"><caption>Where points come from</caption><thead><tr><th scope="col">Source</th><th scope="col">How it scores</th></tr></thead><tbody>'
          + '<tr><th scope="row">Wildlife cards</th><td>One card per species, scored by the pattern printed on it.</td></tr>'
          + '<tr><th scope="row">Habitat corridors</th><td>For each of the five habitats, your largest connected group scores 1 point per tile. Neighbors connect only through a shared edge of the same habitat.</td></tr>'
          + '<tr><th scope="row">Majority bonus</th><td>Compare the largest corridor of each habitat across players, as shown below.</td></tr>'
          + '<tr><th scope="row">Nature Tokens</th><td>1 point for every unspent Nature Token (🍃).</td></tr></tbody></table>'
          + '<table class="cascadia-help-table"><caption>Majority bonus</caption><thead><tr><th scope="col">Players</th><th scope="col">Bonus</th></tr></thead><tbody>'
          + '<tr><th scope="row">Solo</th><td>2 points for a corridor of 7 or more tiles.</td></tr>'
          + '<tr><th scope="row">2 players</th><td>2 points for the largest corridor. If tied, 1 point each. No bonus for second place.</td></tr>'
          + '<tr><th scope="row">3 or 4 players</th><td>3 points for the largest and 1 for second. Two tied for largest get 2 each and there is no second place. Three or more tied for largest get 1 each. A tie for second scores nothing.</td></tr></tbody></table>'
          + '<p>Break a tied total by leftover Nature Tokens. If still tied, share the victory.</p>' } },
      { id: "cards", label: { zh: "动物计分卡", en: "Wildlife cards" }, html: {
        zh: '<p>开局时每种动物随机选一张卡，下面是全部 A 到 D 四种。</p>'
          + '<table class="cascadia-help-table"><caption>五种动物的计分卡</caption><thead><tr><th scope="col">动物</th><th scope="col">A</th><th scope="col">B</th><th scope="col">C</th><th scope="col">D</th></tr></thead><tbody>'
          + '<tr><th scope="row">熊(🐻)</th><td>成对。1、2、3、4 对得 4、11、19、27 分</td><td>每组正好 3 只得 10 分</td><td>1、2、3 只得 2、5、8 分，三种大小都有再奖 3 分</td><td>2、3、4 只得 5、8、13 分</td></tr>'
          + '<tr><th scope="row">麋鹿(🦌)</th><td>直线 1 到 4 只得 2、5、9、13 分</td><td>队形。单只、两只、三角、菱形得 2、5、9、13 分</td><td>连通群 1 到 7 只得 2、4、7、10、14、18、23 分，8 只以上 28 分</td><td>绕一格的圆弧 1 到 6 只得 2、5、8、12、16、21 分</td></tr>'
          + '<tr><th scope="row">鲑鱼(🐟)</th><td>游程 1 到 6 条得 2、5、8、12、16、20 分，7 条以上 25 分</td><td>游程 1 到 4 条得 2、4、9、11 分，5 条以上 17 分</td><td>游程 3、4、5 条以上得 10、12、15 分</td><td>3 条以上的游程，每条 1 分，游程旁每个动物再得 1 分</td></tr>'
          + '<tr><th scope="row">鹰(🦅)</th><td>身边没有其他鹰。1 到 7 只得 2、5、8、11、14、18、22 分，8 只以上 26 分</td><td>身边没有其他鹰并且能直线看到另一只鹰。2 到 7 只得 5、9、12、16、20、24 分，8 只以上 28 分</td><td>每条直线视线 3 分</td><td>有视线的鹰对，中间有 1、2、3 种以上动物得 4、7、9 分</td></tr>'
          + '<tr><th scope="row">狐狸(🦊)</th><td>每只按相邻动物种类数得 1 到 5 分</td><td>相邻成双的动物种类有 1、2、3 类得 3、5、7 分</td><td>相邻数量最多的那种动物有几只就得几分</td><td>每对相邻狐狸，周围 8 格成双的种类有 1 到 4 类得 5、7、9、11 分</td></tr></tbody></table>'
          + '<p>补充说明。熊群大小必须正好符合卡面，相邻的熊算同一群。鲑鱼游程里每条鲑鱼最多有 2 个鲑鱼邻居。鹰的视线只会被其他鹰挡住。麋鹿和狐狸 D 卡里每只动物只能算一次，卡面分法有多种时取最高的一种。</p>',
        en: '<p>One card per species is chosen at setup. All four variants are listed below.</p>'
          + '<table class="cascadia-help-table"><caption>Wildlife scoring cards</caption><thead><tr><th scope="col">Animal</th><th scope="col">A</th><th scope="col">B</th><th scope="col">C</th><th scope="col">D</th></tr></thead><tbody>'
          + '<tr><th scope="row">Bear (🐻)</th><td>Pairs. 1, 2, 3, 4 pairs score 4, 11, 19, 27</td><td>10 points per group of exactly 3</td><td>Groups of 1, 2, 3 score 2, 5, 8, plus 3 for having all three sizes</td><td>Groups of 2, 3, 4 score 5, 8, 13</td></tr>'
          + '<tr><th scope="row">Elk (🦌)</th><td>Straight lines of 1 to 4 score 2, 5, 9, 13</td><td>Formations. Single, pair, triangle, diamond score 2, 5, 9, 13</td><td>Connected herds of 1 to 7 score 2, 4, 7, 10, 14, 18, 23, and 8 or more scores 28</td><td>Arcs of 1 to 6 around one hex score 2, 5, 8, 12, 16, 21</td></tr>'
          + '<tr><th scope="row">Salmon (🐟)</th><td>Runs of 1 to 6 score 2, 5, 8, 12, 16, 20, and 7 or more scores 25</td><td>Runs of 1 to 4 score 2, 4, 9, 11, and 5 or more scores 17</td><td>Runs of 3, 4, 5 or more score 10, 12, 15</td><td>Runs of 3 or more score 1 per salmon plus 1 per animal beside the run</td></tr>'
          + '<tr><th scope="row">Hawk (🦅)</th><td>Hawks with no adjacent hawk. 1 to 7 score 2, 5, 8, 11, 14, 18, 22, and 8 or more scores 26</td><td>No adjacent hawk and a line of sight to another hawk. 2 to 7 score 5, 9, 12, 16, 20, 24, and 8 or more scores 28</td><td>3 points for every line of sight</td><td>Each pair with line of sight scores 4, 7, 9 for 1, 2, 3 or more animal types between them</td></tr>'
          + '<tr><th scope="row">Fox (🦊)</th><td>Each fox scores 1 to 5 by the number of adjacent animal types</td><td>1, 2, 3 adjacent animal pairs score 3, 5, 7</td><td>Each fox scores the size of its most common adjacent animal type</td><td>Each adjacent fox pair scores 5, 7, 9, 11 for 1 to 4 paired types in the 8 surrounding spaces</td></tr></tbody></table>'
          + '<p>Details. Bear groups must match the exact size on the card and touching bears form one group. In a salmon run each salmon touches at most two other salmon. A hawk line of sight is blocked only by another hawk. On elk cards and fox card D each animal scores once, taking the highest scoring reading when several readings are possible.</p>' } },
      { id: "end", label: { zh: "结束与单人", en: "Ending and solo" }, html: {
        zh: '<p>回合结束时需要补板块而牌堆已经空了，游戏立即结束，每人正好 20 回合。</p>'
          + '<p>每一轮结束都会暂停并显示所有人的比分。所有人都按 Next Round 之后才进入下一轮。</p>'
          + '<figure class="cascadia-help-figure"><img src="/static/assets/cascadia/help_round_review.png?v=1" alt="一轮结束时的回顾卡" loading="lazy"></figure>'
          + '<ol class="cascadia-help-legend">'
          + '<li><b>轮次标题</b>：第几轮结束。</li>'
          + '<li><b>Next Round</b>：你确认后按钮变灰，等所有人确认才进入下一轮。</li>'
          + '<li><b>确认进度</b>：已经确认的人数。</li>'
          + '<li><b>得分明细</b>：每个人的五种动物、五种栖息地、多数奖励和自然标记各得多少分，括号里是这一轮涨的分。</li>'
          + '<li><b>实时比分</b>：和 Scores 一栏相同，方便对照。</li></ol>'
          + '<p>终局会列出每个人的得分明细。所有人按 Confirm results 之后，Room Control 里的 Reopen(↩️) 才会亮起来，点它可以再来一局。</p>'
          + '<h3>单人</h3><p>单人沿用 2 人设置（43 块板块）。每回合拿 1 组后，把离牌堆最远的一组弃掉并移出游戏，剩下两组滑向牌堆，再补 2 组。多数奖励改成每种达到 7 格的廊道得 2 分。</p>'
          + '<table class="cascadia-help-table"><caption>单人分数评价</caption><thead><tr><th scope="col">分数</th><th scope="col">评价</th></tr></thead><tbody>'
          + '<tr><td>60</td><td>不错的开始</td></tr><tr><td>70</td><td>上手了</td></tr><tr><td>80</td><td>很好</td></tr>'
          + '<tr><td>90</td><td>出色</td></tr><tr><td>100</td><td>精英</td></tr><tr><td>110</td><td>登峰造极</td></tr></tbody></table>',
        en: '<p>The game ends immediately when a turn ends and the stack cannot replace the tile that was taken. Everyone plays exactly 20 turns.</p>'
          + '<p>Every round pauses and shows all scores. The next round starts only after everyone presses Next Round.</p>'
          + '<figure class="cascadia-help-figure"><img src="/static/assets/cascadia/help_round_review.png?v=1" alt="The round review card" loading="lazy"></figure>'
          + '<ol class="cascadia-help-legend">'
          + '<li><b>Round heading</b>: which round just ended.</li>'
          + '<li><b>Next Round</b>: once you confirm, the button greys out until everyone has confirmed.</li>'
          + '<li><b>Confirmation count</b>: how many players have confirmed.</li>'
          + '<li><b>Score breakdown</b>: each player\'s five animals, five habitats, majority bonus and Nature Tokens, with the round\'s gain in brackets.</li>'
          + '<li><b>Live scores</b>: the same rows as the Scores panel.</li></ol>'
          + '<p>The final sheet itemizes every score. Room Control enables Reopen (↩️) only after everyone presses Confirm results.</p>'
          + '<h3>Solo</h3><p>Solo uses the 2-player setup with 43 tiles. After you draft, the pair furthest from the stack is discarded from the game, the remaining two pairs slide over, and two new pairs refill the display. The majority bonus becomes 2 points for each corridor of 7 or more tiles.</p>'
          + '<table class="cascadia-help-table"><caption>Solo rating</caption><thead><tr><th scope="col">Score</th><th scope="col">Rating</th></tr></thead><tbody>'
          + '<tr><td>60</td><td>A good start!</td></tr><tr><td>70</td><td>You are getting it!</td></tr><tr><td>80</td><td>Very good!</td></tr>'
          + '<tr><td>90</td><td>Excellent!</td></tr><tr><td>100</td><td>Elite!</td></tr><tr><td>110</td><td>Ascended!!</td></tr></tbody></table>' } },
    ],
  };

  function init() {
    const byId = (suffix) => document.getElementById("cascadia" + suffix);
    const panel = byId("Panel");
    if (!panel || panel.dataset.initialized) return;
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
    panel.dataset.initialized = "true";
    const local = (zh, en) => window.obgHelpLang?.() === "en" ? en : zh;
    const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
    const cellKey = (q, r) => q + "," + r;
    let view = null;
    let activeRoom = null;
    let inFlight = false;
    let requestTimer = null;
    let tooltipTimer = null;
    let signature = null;
    let lastStage = null;
    let suppressClick = false;
    let gesture = null;
    const ui = {
      boardPlayer: null, tab: "market", pick: { tile: null, wildlife: null }, wipeMode: false, wipeSlots: [],
      ghost: null, tokenChoice: null, skipArmed: false, active: "tile",
      camera: { mode: "fit", scale: 0, center: [0, 0], fitScale: 1, viewBox: null },
    };
    const explanations = {
      supply: { zh: "牌堆里剩下的板块数、布袋里剩下的动物标记数和公共区的自然标记数。只显示数量，不公开顺序。", en: "Tiles left in the stack, wildlife tokens left in the bag, and Nature Tokens in the supply. Counts only, never the order." },
      status: { zh: "现在轮到谁、进行到哪一步。其他玩家回合时也会显示他们正在做什么。", en: "Whose turn it is and what they are doing right now." },
      board: { zh: "每位玩家的版图都是公开的。六角格外圈的颜色表示这一侧的栖息地，相邻两格的公共边颜色相同就连成廊道。内圈金色描边是关键板块，上面放标记会得到自然标记(🍃)。", en: "Every environment is public. The outer rim shows the habitat on each edge, and matching shared edges connect a corridor. A gold inner rim marks a keystone tile that grants a Nature Token (🍃)." },
      zoom: { zh: "地图可以放大缩小。Fit 会放下整张版图，1:1 按原始大小显示。整张版图都看得见时，在地图上拖动是滚动页面。", en: "Zoom the map. Fit shows the whole environment and 1:1 shows natural size. While everything fits, dragging the map scrolls the page." },
      players: { zh: "点玩家可以查看他的公开版图。高亮的是当前回合的玩家，数字是实时总分。", en: "Select a player to inspect their public environment. The highlighted chip is the current player and the number is their live total." },
      draft: { zh: "你这一回合拿到的板块和动物标记。点其中一个切换先放谁。板块必须贴在已有板块旁边，标记只能放在列有这种动物且还没有标记的板块上。", en: "The tile and token you drafted. Select one to place it first. Tiles must touch an existing tile. Tokens need a tile that lists the animal and is still empty." },
      market: { zh: "四组「板块 + 动物标记」。同一组里的一对免费，跨组任选一个板块和任选一个标记要花 1 个自然标记(🍃)。回合结束时只补空位。", en: "Four tile-and-token pairs. A pair from one slot is free. Mixing a tile and a token from different slots costs 1 Nature Token (🍃). Empty spots refill at turn end." },
      pick: { zh: "点一个板块和一个标记，再按 Take 确认。点空白处取消。", en: "Pick one tile and one token, then confirm with Take. Click empty space to cancel." },
      wipe: { zh: "过度繁殖：4 个标记一样会自动重抽。恰好 3 个一样时，当前玩家每回合可以免费重抽这 3 个一次。也可以花 1 个自然标记(🍃)重抽任意数量的标记。", en: "Overpopulation: four identical tokens wipe automatically. With exactly three identical tokens the active player may wipe them once per turn for free. Spending 1 Nature Token (🍃) wipes any number of tokens." },
      cards: { zh: "本局使用的五张动物计分卡，每种动物一张，开局时确定。右侧数字是当前查看玩家的得分。", en: "The five wildlife scoring cards for this game, one per species, fixed at setup. The number on the right is the inspected player's points." },
      score: { zh: "实时比分。动物栏是计分卡得分，栖息地栏是最大廊道的格数，括号里是多数奖励。", en: "Live scores. Animal chips are card points and habitat chips are largest corridor sizes with the majority bonus in brackets." },
      corridors: { zh: "每种栖息地只算最大的一片连通廊道，每格 1 分。公共边两侧栖息地相同才算连通。", en: "Only your largest connected corridor of each habitat scores, 1 point per tile. Neighbors connect only through matching edges." },
      review: { zh: "每轮结束会暂停，所有人按 Next Round 才继续。终局列出每个人的得分明细，所有人按 Confirm results 后才能在 Room Control 里 Reopen(↩️)。", en: "Each round pauses until everyone chooses Next Round. The final sheet itemizes every score and everyone must confirm before Reopen (↩️) opens in Room Control." },
      place_tile: { zh: "板块必须放在虚线空位上，与至少一块已有板块相邻，不能重叠。旋转只改变各边栖息地的朝向。", en: "Place the tile on a dashed space touching at least one existing tile. Rotation changes which habitat faces which neighbor." },
      place_token: { zh: "动物标记只能放在列有这种动物、且还没有标记的板块上。放在关键板块上立刻得到 1 个自然标记(🍃)。", en: "Tokens go on a tile that lists the animal and has no token yet. A keystone tile grants 1 Nature Token (🍃)." },
      rotate: { zh: "每次旋转 60 度，也可以按键盘 R 键。", en: "Rotate 60 degrees per step. The R key rotates too." },
      solo: { zh: "单人沿用 2 人设置，每回合还会弃掉离牌堆最远的一组。达到 60、70、80、90、100、110 分会得到对应评价。", en: "Solo uses the 2-player setup and discards the pair furthest from the stack each turn. Scores of 60, 70, 80, 90, 100 and 110 earn ratings." },
      confirm: { zh: "确认后立即执行，不能撤回。按 Cancel、点空白处或按 Escape 可以取消。", en: "Confirming commits immediately and cannot be undone. Cancel, click empty space or press Escape to back out." },
    };
    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({
      gameId: GAME_ID, attribute: ATTRIBUTE, explanations: explanations, root: () => panel, button: byId("ExplainBtn"),
      bypass: ["#cascadiaHintBtn", ".obg-hint-dialog", "#cascadiaHelpBtn", "#cascadiaExplainBtn", "#cascadiaPopover"],
    });
    const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: GAME_ID, button: byId("HintBtn"), className: "cascadia-hint-dialog",
      onOpen: () => { explain.exit(); help.close(); hideTip(); },
      render: (language) => hintHtml(language),
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    const can = (kind) => Boolean(view?.legal_actions.includes(kind) && !inFlight);
    const defaultActive = () => (can("place_tile") ? "tile" : can("place_token") ? "token" : ui.active);
    const playerById = (identity) => view?.players.find((player) => player.player_id === identity);
    const mine = () => playerById(view?.you);
    const inspected = () => playerById(ui.boardPlayer) || mine() || view?.players[0];
    const habitat = (id) => view.catalog.habitats[id];
    const animal = (id) => view.catalog.wildlife[id];
    const habitatColor = (id) => habitat(id)?.color || "#cccccc";

    function describe(node, key, text, tip) {
      if (text) explanations[key] = text;
      node.setAttribute(ATTRIBUTE, key);
      if (tip) { node.dataset.cascadiaTip = key; node.tabIndex = 0; }
      return node;
    }
    function hideTip() {
      clearTimeout(tooltipTimer);
      byId("Tooltip").classList.add("hidden");
    }
    function showTip(node) {
      if (!node || explain.isActive() || node.closest("button")) return;
      const entry = explanations[node.dataset.cascadiaTip];
      if (!entry) return;
      const tip = byId("Tooltip");
      tip.textContent = typeof entry === "string" ? entry : local(entry.zh, entry.en);
      tip.classList.remove("hidden");
      const box = node.getBoundingClientRect();
      const bounds = tip.getBoundingClientRect();
      tip.style.left = Math.max(10, Math.min(window.innerWidth - bounds.width - 10, box.left + box.width / 2 - bounds.width / 2)) + "px";
      tip.style.top = Math.max(10, Math.min(window.innerHeight - bounds.height - 10, box.bottom + 6)) + "px";
      clearTimeout(tooltipTimer);
      tooltipTimer = setTimeout(hideTip, 3000);
    }
    function clearSelection() {
      ui.pick = { tile: null, wildlife: null };
      ui.wipeMode = false;
      ui.wipeSlots = [];
      ui.ghost = null;
      ui.tokenChoice = null;
      ui.skipArmed = false;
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

    // ------------------------------------------------------------ geometry --
    function centerOf(q, r) { return [1.5 * RADIUS * q, SQ3 * RADIUS * (r + q / 2)]; }
    function vertex(cx, cy, radius, corner, scale) {
      const angle = corner * Math.PI / 3;
      return [cx + radius * scale * Math.cos(angle), cy + radius * scale * Math.sin(angle)];
    }
    function pointList(list) { return list.map((pair) => pair[0].toFixed(1) + "," + pair[1].toFixed(1)).join(" "); }
    function hexPoints(cx, cy, radius, scale) {
      return pointList(Array.from({ length: 6 }, (unused, corner) => vertex(cx, cy, radius, corner, scale ?? 1)));
    }
    function rotateEdges(edges, rot) { return Array.from({ length: 6 }, (unused, d) => edges[(d - rot + 6) % 6]); }
    function tileSvg(cell, cx, cy, radius, className) {
      const edges = cell.edges || [];
      const bands = edges.map((habitatId, d) => {
        const points = pointList([
          vertex(cx, cy, radius, d, 1), vertex(cx, cy, radius, (d + 1) % 6, 1),
          vertex(cx, cy, radius, (d + 1) % 6, INNER), vertex(cx, cy, radius, d, INNER),
        ]);
        return `<polygon points="${points}" fill="${habitatColor(habitatId)}"/>`;
      }).join("");
      const face = `<polygon points="${hexPoints(cx, cy, radius, INNER)}" fill="#fbf7ee" stroke="${cell.keystone ? "#c79a2b" : "#d8cfb8"}" stroke-width="${cell.keystone ? 2.4 : 1}"/>`;
      let content = "";
      if (cell.token) {
        const token = animal(cell.token);
        content = `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(radius * 0.4).toFixed(1)}" fill="#fffdf7" stroke="${token.color}" stroke-width="2"/>`
          + `<text x="${cx.toFixed(1)}" y="${(cy + radius * 0.16).toFixed(1)}" text-anchor="middle" font-size="${(radius * 0.5).toFixed(1)}">${token.emoji}</text>`;
      } else {
        const options = cell.wildlife || [];
        const size = radius * 0.3;
        content = options.map((animalId, index) => `<text x="${(cx + (index - (options.length - 1) / 2) * size * 1.08).toFixed(1)}" y="${(cy + size * 0.36).toFixed(1)}" text-anchor="middle" font-size="${size.toFixed(1)}">${animal(animalId).emoji}</text>`).join("");
      }
      return `<g${className ? ` class="${className}"` : ""}><polygon points="${hexPoints(cx, cy, radius)}" fill="#f6f1e4" stroke="#6b5a3a" stroke-width="1.4"/>${bands}${face}${content}</g>`;
    }
    function miniTile(tile, rot) {
      return `<svg viewBox="-46 -46 92 92" aria-hidden="true">${tileSvg({ ...tile, edges: rotateEdges(tile.edges, rot || 0) }, 0, 0, 40)}</svg>`;
    }
    function tokenChip(animalId) {
      const token = animal(animalId);
      return `<span class="cascadia-token" style="--token-color:${token.color}" aria-hidden="true">${token.emoji}</span>`;
    }
    function tileLabel(tile) {
      const names = tile.habitats.map((id) => local(habitat(id).name_zh, habitat(id).name)).join(" / ");
      return names + (tile.keystone ? local("（关键）", " (keystone)") : "");
    }
    function animalName(animalId) {
      const token = animal(animalId);
      return local(token.name_zh, token.name) + " " + token.emoji;
    }
    function boardBounds(owner, frontier) {
      const centers = owner.cells.map((cell) => centerOf(cell.q, cell.r)).concat(frontier.map((spot) => centerOf(spot.q, spot.r)));
      const xs = centers.map((point) => point[0]), ys = centers.map((point) => point[1]);
      return { minX: Math.min(...xs) - RADIUS, maxX: Math.max(...xs) + RADIUS, minY: Math.min(...ys) - RADIUS * SQ3 / 2, maxY: Math.max(...ys) + RADIUS * SQ3 / 2 };
    }
    function applyCamera(bounds) {
      const viewport = byId("Viewport");
      const width = viewport.clientWidth || 320, height = viewport.clientHeight || 320;
      const pad = RADIUS * 0.35;
      const bw = bounds.maxX - bounds.minX + pad * 2, bh = bounds.maxY - bounds.minY + pad * 2;
      const fitScale = Math.min(width / bw, height / bh);
      if (!ui.camera.scale || ui.camera.mode === "fit") {
        ui.camera.scale = fitScale;
        ui.camera.center = [(bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2];
      }
      const scale = ui.camera.scale;
      const vw = width / scale, vh = height / scale;
      const midX = (bounds.minX + bounds.maxX) / 2, midY = (bounds.minY + bounds.maxY) / 2;
      const cx = vw >= bw ? midX : Math.max(bounds.minX, Math.min(bounds.maxX, ui.camera.center[0]));
      const cy = vh >= bh ? midY : Math.max(bounds.minY, Math.min(bounds.maxY, ui.camera.center[1]));
      ui.camera.viewBox = [cx - vw / 2, cy - vh / 2, vw, vh];
      ui.camera.fitScale = fitScale;
      byId("Board").setAttribute("viewBox", ui.camera.viewBox.join(" "));
      viewport.classList.toggle("is-pannable", scale > fitScale * 1.02);
    }
    function zoomBy(factor) {
      ui.camera.mode = "free";
      ui.camera.scale = Math.max(ui.camera.fitScale || 0.2, Math.min(3, (ui.camera.scale || ui.camera.fitScale || 1) * factor));
      renderBoard();
    }

    // -------------------------------------------------------------- board --
    function renderBoard() {
      const owner = inspected();
      if (!owner) return;
      const own = owner.player_id === view.you;
      const tileTargets = own && can("place_tile") && ui.active === "tile" ? view.frontier : [];
      const tokenTargets = new Set(own && can("place_token") && ui.active === "token" ? view.token_targets : []);
      byId("BoardTitle").textContent = own ? local("你的版图", "Your environment") : owner.name + local(" 的版图", " · environment");
      byId("BoardInfo").textContent = `${owner.cells.length} ${local("格", "tiles")} · ${NATURE} ${owner.nature} · ${owner.total} ${local("分", "pts")}`;
      const frontierKeys = new Set(tileTargets.map((spot) => cellKey(spot.q, spot.r)));
      let markup = "";
      for (const spot of tileTargets) {
        const [cx, cy] = centerOf(spot.q, spot.r);
        const chosen = Boolean(ui.ghost && ui.ghost.q === spot.q && ui.ghost.r === spot.r);
        markup += `<g class="cascadia-frontier" data-cascadia-frontier="1" data-q="${spot.q}" data-r="${spot.r}">`
          + `<polygon points="${hexPoints(cx, cy, RADIUS, 0.94)}" fill="${chosen ? "rgba(47,125,79,0.14)" : "rgba(47,125,79,0.05)"}" stroke="#2f7d4f" stroke-width="1.6" stroke-dasharray="5 4"/>`
          + (chosen ? "" : `<text x="${cx}" y="${cy + 6}" text-anchor="middle" font-size="18" fill="#2f7d4f">+</text>`) + "</g>";
        if (chosen) markup += tileSvg({ ...view.turn.tile_data, edges: rotateEdges(view.turn.tile_data.edges, ui.ghost.rot) }, cx, cy, RADIUS, "cascadia-ghost-tile");
      }
      const recent = view.last_move && view.last_move.player_id === owner.player_id && view.last_move.type === "place_tile" ? cellKey(view.last_move.q, view.last_move.r) : null;
      for (const cell of owner.cells) {
        const [cx, cy] = centerOf(cell.q, cell.r);
        const key = cellKey(cell.q, cell.r);
        const target = tokenTargets.has(key);
        const chosen = ui.tokenChoice === key;
        markup += `<g class="cascadia-cell${target ? " is-token-target" : ""}" data-cascadia-cell="1" data-key="${key}">`
          + tileSvg(cell, cx, cy, RADIUS)
          + (key === recent ? `<polygon points="${hexPoints(cx, cy, RADIUS, 0.97)}" fill="none" stroke="#b5532a" stroke-width="2.5"/>` : "")
          + (target ? `<polygon points="${hexPoints(cx, cy, RADIUS, 0.9)}" fill="none" stroke="${animal(view.turn.draft.wildlife).color}" stroke-width="${chosen ? 4 : 2.4}"${chosen ? "" : ' stroke-dasharray="6 4"'}/>` : "")
          + "</g>";
      }
      byId("Board").innerHTML = markup;
      applyCamera(boardBounds(owner, tileTargets));
      renderPopover(frontierKeys);
    }
    function renderPopover(frontierKeys) {
      const popover = byId("Popover");
      const viewport = byId("Viewport");
      let target = null;
      if (ui.active === "tile" && ui.ghost && can("place_tile") && view.turn.tile_data) {
        target = centerOf(ui.ghost.q, ui.ghost.r);
        const moves = [3, 4, 5, 2, 1, 0].map((dir) => {
          const [dq, dr] = DIRECTIONS[dir];
          const legal = frontierKeys.has(cellKey(ui.ghost.q + dq, ui.ghost.r + dr));
          return `<button type="button" data-cascadia-act="move" data-dir="${dir}" aria-label="Move ${ARROWS[dir]}"${legal ? "" : " disabled"}>${ARROWS[dir]}</button>`;
        }).join("");
        popover.innerHTML = `<div class="cascadia-popover-row">${moves}</div>`
          + `<div class="cascadia-popover-row"><button type="button" data-cascadia-act="rotate" data-step="-1" aria-label="Rotate left">⟲</button><button type="button" data-cascadia-act="rotate" data-step="1" aria-label="Rotate right">⟳</button><button type="button" class="is-primary" data-cascadia-act="place-tile">${local("放板块", "Place tile")}</button><button type="button" data-cascadia-act="cancel">${local("取消", "Cancel")}</button></div>`;
      } else if (ui.active === "token" && ui.tokenChoice && can("place_token")) {
        const [q, r] = ui.tokenChoice.split(",").map(Number);
        target = centerOf(q, r);
        const token = animal(view.turn.draft.wildlife);
        popover.innerHTML = `<div class="cascadia-popover-row"><button type="button" class="is-primary" data-cascadia-act="place-token">${local("放", "Place")} ${token.emoji}</button><button type="button" data-cascadia-act="cancel">${local("取消", "Cancel")}</button></div>`;
      }
      if (!target) { popover.classList.add("hidden"); popover.replaceChildren(); return; }
      popover.querySelectorAll("button").forEach((button) => {
        const act = button.dataset.cascadiaAct;
        describe(button, act === "rotate" ? "rotate" : act === "place-tile" ? "place_tile" : act === "place-token" ? "place_token" : "confirm");
      });
      popover.classList.remove("hidden");
      const [vx, vy, vw, vh] = ui.camera.viewBox;
      const width = viewport.clientWidth || 320, height = viewport.clientHeight || 320;
      const px = (target[0] - vx) / vw * width, py = (target[1] - vy) / vh * height;
      const box = popover.getBoundingClientRect();
      const hexPx = RADIUS * width / vw;
      let left = px + hexPx + 8;
      if (left + box.width > width - 6) left = px - hexPx - box.width - 8;
      left = Math.max(6, Math.min(width - box.width - 6, left));
      const top = Math.max(6, Math.min(height - box.height - 6, py - box.height / 2));
      popover.style.left = left + "px";
      popover.style.top = top + "px";
    }

    // ------------------------------------------------------- market & hand --
    function togglePick(kind, index) {
      if (ui.wipeMode) {
        if (kind !== "wildlife") return;
        const at = ui.wipeSlots.indexOf(index);
        if (at >= 0) ui.wipeSlots.splice(at, 1); else ui.wipeSlots.push(index);
        render();
        return;
      }
      if (ui.pick[kind] === index) ui.pick[kind] = null;
      else {
        ui.pick[kind] = index;
        const other = kind === "tile" ? "wildlife" : "tile";
        if (ui.pick[other] === null) ui.pick[other] = index;
      }
      render();
    }
    function renderMarket() {
      const selecting = can("select") && !ui.wipeMode;
      byId("Market").replaceChildren(...view.market.map((slot, index) => {
        const wrap = document.createElement("div");
        wrap.className = "cascadia-slot";
        const tileButton = document.createElement("button");
        tileButton.type = "button";
        tileButton.className = "cascadia-tile-btn";
        tileButton.disabled = !selecting || !slot.tile;
        tileButton.setAttribute("aria-pressed", String(!ui.wipeMode && ui.pick.tile === index));
        tileButton.setAttribute("aria-label", slot.tile ? local(`板块 ${index + 1}`, `Tile ${index + 1}`) + ": " + tileLabel(slot.tile) : local("已被取走", "Taken"));
        tileButton.innerHTML = slot.tile ? miniTile(slot.tile) : '<span class="cascadia-slot-empty">—</span>';
        tileButton.addEventListener("click", () => togglePick("tile", index));
        const tokenButton = document.createElement("button");
        tokenButton.type = "button";
        tokenButton.className = "cascadia-token-btn";
        tokenButton.disabled = !slot.wildlife || !(selecting || (ui.wipeMode && can("wipe")));
        tokenButton.setAttribute("aria-pressed", String(ui.wipeMode ? ui.wipeSlots.includes(index) : ui.pick.wildlife === index));
        tokenButton.setAttribute("aria-label", slot.wildlife ? animalName(slot.wildlife) : local("已被取走", "Taken"));
        tokenButton.innerHTML = slot.wildlife ? tokenChip(slot.wildlife) : '<span class="cascadia-slot-empty">—</span>';
        tokenButton.addEventListener("click", () => togglePick("wildlife", index));
        describe(tileButton, "market-slot", { zh: (slot.tile ? tileLabel(slot.tile) : "空位") + "。点选板块，再点选动物标记，然后按 Take 确认。", en: (slot.tile ? tileLabel(slot.tile) : "Empty") + ". Pick a tile and a token, then confirm with Take." });
        describe(tokenButton, ui.wipeMode ? "wipe" : "pick", { zh: slot.wildlife ? animalName(slot.wildlife) + "。可以和其他槽位的板块组合，但要花 1 个自然标记(🍃)。" : "已被取走。", en: slot.wildlife ? animalName(slot.wildlife) + ". Combine it with a tile from another slot for 1 Nature Token (🍃)." : "Taken." });
        wrap.append(tileButton, tokenButton);
        return wrap;
      }));
      const wipe = byId("WipeBtn");
      wipe.classList.toggle("hidden", !(view.legal_actions.includes("wipe") || ui.wipeMode));
      wipe.disabled = !can("wipe") && !ui.wipeMode;
      wipe.setAttribute("aria-pressed", String(ui.wipeMode));
      wipe.textContent = ui.wipeMode ? local("取消重抽", "Cancel wipe") : view.free_wipe ? local("重抽 3 个（免费）", "Wipe 3 (free)") : local("重抽标记", "Wipe tokens");
      byId("MarketHint").textContent = ui.wipeMode ? local("选择要重抽的标记", "Select tokens to redraw") : local("点一个板块和一个标记", "Pick one tile and one token");
      renderConfirm();
    }
    function renderConfirm() {
      const bar = byId("Confirm");
      bar.replaceChildren();
      let text = "", primary = "", action = null, disabled = false;
      if (ui.wipeMode) {
        if (!ui.wipeSlots.length) { bar.classList.add("hidden"); return; }
        const free = Boolean(view.free_wipe && view.free_wipe.slots.length === ui.wipeSlots.length && view.free_wipe.slots.every((slot) => ui.wipeSlots.includes(slot)));
        text = free ? local(`重抽这 ${ui.wipeSlots.length} 个标记（免费）`, `Wipe these ${ui.wipeSlots.length} tokens (free)`) : local(`重抽这 ${ui.wipeSlots.length} 个标记，花 1 个自然标记`, `Wipe these ${ui.wipeSlots.length} tokens for 1 Nature Token`);
        primary = local("重抽", "Wipe");
        action = { type: "wipe", slots: [...ui.wipeSlots].sort((a, b) => a - b) };
        disabled = !can("wipe") || (!free && (mine()?.nature || 0) < 1);
      } else if (ui.pick.tile !== null && ui.pick.wildlife !== null) {
        const cross = ui.pick.tile !== ui.pick.wildlife;
        text = cross ? local(`板块 ${ui.pick.tile + 1} + 标记 ${ui.pick.wildlife + 1}，花 1 个自然标记`, `Tile ${ui.pick.tile + 1} + token ${ui.pick.wildlife + 1} for 1 Nature Token`) : local(`拿第 ${ui.pick.tile + 1} 组（免费）`, `Take pair ${ui.pick.tile + 1} (free)`);
        primary = "Take";
        action = { type: "select", tile: ui.pick.tile, wildlife: ui.pick.wildlife };
        disabled = !can("select") || (cross && (mine()?.nature || 0) < 1);
      } else { bar.classList.add("hidden"); return; }
      const label = document.createElement("span");
      label.textContent = text;
      const commit = document.createElement("button");
      commit.type = "button";
      commit.className = "is-primary";
      commit.textContent = primary;
      commit.disabled = disabled;
      commit.addEventListener("click", () => send(action));
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.textContent = local("取消", "Cancel");
      cancel.addEventListener("click", () => { clearSelection(); render(); });
      bar.append(label, commit, cancel);
      bar.classList.remove("hidden");
    }
    function renderDraft() {
      const box = byId("Draft");
      box.replaceChildren();
      const turn = view.turn;
      if (view.stage !== "playing") {
        const note = document.createElement("span");
        note.className = "cascadia-draft-note";
        note.textContent = view.stage === "round_review"
          ? local("本轮已结束，等所有人确认后继续。", "This round is complete. Waiting for everyone to confirm.")
          : local("本局已结束，确认结果后可以再来一局。", "The game is complete. Confirm the results to play again.");
        box.append(note);
        return;
      }
      if (!turn.draft) {
        const note = document.createElement("span");
        note.className = "cascadia-draft-note";
        note.textContent = view.current_turn === view.you && view.phase === "select" ? local("在 Market 里选一组板块和动物标记。", "Draft a tile and a wildlife token in the Market.") : local("等待其他玩家行动。", "Waiting for the active player.");
        box.append(note);
        return;
      }
      const tileButton = document.createElement("button");
      tileButton.type = "button";
      tileButton.className = "cascadia-draft-item" + (turn.tile_placed ? " is-done" : "");
      tileButton.disabled = !can("place_tile");
      tileButton.setAttribute("aria-pressed", String(ui.active === "tile" && can("place_tile")));
      tileButton.innerHTML = `<svg viewBox="-46 -46 92 92" width="34" height="34" aria-hidden="true">${tileSvg({ ...turn.tile_data, edges: rotateEdges(turn.tile_data.edges, ui.ghost?.rot || 0) }, 0, 0, 40)}</svg><span>${turn.tile_placed ? local("板块已放", "Tile placed") : local("放板块", "Place tile")}</span>`;
      tileButton.addEventListener("click", () => { ui.active = "tile"; ui.tokenChoice = null; render(); });
      const tokenButton = document.createElement("button");
      tokenButton.type = "button";
      tokenButton.className = "cascadia-draft-item" + (turn.token_done ? " is-done" : "");
      tokenButton.disabled = !can("place_token") && !can("skip_token");
      tokenButton.setAttribute("aria-pressed", String(ui.active === "token" && !turn.token_done));
      tokenButton.innerHTML = `${tokenChip(turn.draft.wildlife)}<span>${turn.token_done ? local("标记已处理", "Token resolved") : local("放标记", "Place token")}</span>`;
      tokenButton.addEventListener("click", () => { ui.active = "token"; ui.ghost = null; render(); });
      describe(tileButton, "place_tile");
      describe(tokenButton, "place_token");
      box.append(tileButton, tokenButton);
      if (can("skip_token")) {
        const skip = document.createElement("button");
        skip.type = "button";
        skip.className = "cascadia-mini-btn" + (ui.skipArmed ? " is-danger" : "");
        skip.textContent = ui.skipArmed ? local("确认不放", "Confirm skip") : local("不放标记", "Skip token");
        skip.addEventListener("click", () => { if (!ui.skipArmed) { ui.skipArmed = true; renderDraft(); } else send({ type: "skip_token" }); });
        describe(skip, "confirm", { zh: "把标记放回布袋。不想放或者没有地方能放时使用。", en: "Return the token to the bag. Use this when no tile accepts it or you prefer not to place it." });
        box.append(skip);
        if (ui.skipArmed) {
          const cancel = document.createElement("button");
          cancel.type = "button";
          cancel.className = "cascadia-mini-btn";
          cancel.textContent = local("取消", "Cancel");
          cancel.addEventListener("click", () => { ui.skipArmed = false; renderDraft(); });
          box.append(cancel);
        }
      }
      const note = document.createElement("span");
      note.className = "cascadia-draft-note";
      note.textContent = ui.active === "tile" && can("place_tile") ? local("点版图边缘的虚线空位。", "Click a dashed space on the board.")
        : can("place_token") ? local("点带高亮圈的板块。", "Click a highlighted tile.")
        : !turn.token_done ? local("没有能放的位置，可以不放标记。", "No legal tile. You can skip the token.") : "";
      box.append(note);
    }

    // ------------------------------------------------------ cards & scores --
    function renderCards() {
      const owner = inspected();
      const score = view.scores[owner.player_id];
      byId("CardsHint").textContent = owner.player_id === view.you ? local("右侧是你的得分", "Points on the right are yours") : owner.name;
      byId("CardsList").replaceChildren(...Object.entries(view.cards).map(([animalId, card]) => {
        const node = document.createElement("article");
        node.className = "cascadia-card";
        const points = score.wildlife[animalId]?.points || 0;
        node.innerHTML = `<span class="cascadia-card-icon" aria-hidden="true">${animal(animalId).emoji}</span><div class="cascadia-card-body"><strong>${escape(local(card.title.zh, card.title.en))} · ${escape(card.variant)}</strong><p>${escape(local(card.text.zh, card.text.en))}</p></div><span class="cascadia-card-points">${points}</span>`;
        describe(node, "card-" + animalId, { zh: `${card.title.zh}（${animal(animalId).name_zh} ${animal(animalId).emoji}）。${card.text.zh} ${owner.name}当前得 ${points} 分。`, en: `${card.title.en} (${animal(animalId).name} ${animal(animalId).emoji}). ${card.text.en} ${owner.name} currently scores ${points}.` }, true);
        return node;
      }));
    }
    function renderScores() {
      byId("ScoresHint").textContent = local("栖息地数字是最大廊道格数，括号里是多数奖励", "Habitat numbers are largest corridors, bonus in brackets");
      byId("Scores").replaceChildren(...view.players.map((player) => {
        const score = view.scores[player.player_id];
        const marker = MARKERS[player.marker % MARKERS.length];
        const row = document.createElement("div");
        row.className = "cascadia-score-row";
        const chips = Object.keys(view.cards).map((animalId) => `<span class="cascadia-chip">${animal(animalId).emoji}${score.wildlife[animalId].points}</span>`).join("")
          + Object.keys(view.catalog.habitats).map((habitatId) => {
            const entry = score.corridors[habitatId];
            return `<span class="cascadia-chip">${habitat(habitatId).emoji}${entry.largest}${entry.bonus ? ` (+${entry.bonus})` : ""}</span>`;
          }).join("")
          + `<span class="cascadia-chip">${NATURE}${score.nature}</span>`;
        row.innerHTML = `<div class="cascadia-score-head"><span class="cascadia-marker" style="--marker-color:${marker[1]}">${marker[0]}</span><strong>${escape(player.name)}</strong>${player.player_id === view.you ? local(" · 你", " · you") : ""}<span class="cascadia-score-total">${score.total}</span></div><div class="cascadia-chips">${chips}</div>`;
        describe(row, "score-row-" + player.player_id, { zh: `${player.name} 当前 ${score.total} 分。动物 ${score.wildlife_points}，廊道 ${score.corridor_points}，多数奖励 ${score.bonus_points}，自然标记 ${score.nature_points}。`, en: `${player.name} has ${score.total} points. Wildlife ${score.wildlife_points}, corridors ${score.corridor_points}, majority ${score.bonus_points}, Nature Tokens ${score.nature_points}.` }, true);
        return row;
      }));
    }
    function detailLine(detail) {
      const bits = [];
      if (detail.size !== undefined) bits.push(local(`${detail.size} 个`, `size ${detail.size}`));
      if (detail.count !== undefined) bits.push(`${detail.count}`);
      return (bits.length ? bits.join(" · ") + " · " : "") + `${detail.points} ${local("分", "pts")}`;
    }
    function resultNode(player, final) {
      const score = view.scores[player.player_id];
      const marker = MARKERS[player.marker % MARKERS.length];
      const article = document.createElement("article");
      article.className = "cascadia-result";
      const summary = view.round_summary.find((entry) => entry.player_id === player.player_id);
      const delta = !final && summary ? ` (${summary.delta >= 0 ? "+" : ""}${summary.delta})` : "";
      const rows = [];
      for (const [animalId, card] of Object.entries(view.cards)) rows.push([`${animal(animalId).emoji} ${local(card.title.zh, card.title.en)}`, `${score.wildlife[animalId].tokens} · ${score.wildlife[animalId].points}`]);
      for (const [habitatId, entry] of Object.entries(score.corridors)) rows.push([`${habitat(habitatId).emoji} ${local(habitat(habitatId).name_zh, habitat(habitatId).name)}`, `${entry.largest}${entry.bonus ? ` +${entry.bonus}` : ""}`]);
      rows.push([`${NATURE} ${local("自然标记", "Nature tokens")}`, `${score.nature}`]);
      article.innerHTML = `<h5><span class="cascadia-marker" style="--marker-color:${marker[1]}">${marker[0]}</span><span>${escape(player.name)}</span><strong>${score.total}${delta}</strong></h5>`
        + `<dl>${rows.map(([label, value]) => `<dt>${escape(label)}</dt><dd>${escape(value)}</dd>`).join("")}</dl>`;
      if (final) {
        const details = document.createElement("details");
        const lines = [];
        for (const [animalId, entry] of Object.entries(score.wildlife)) for (const detail of entry.details || []) lines.push(`${animal(animalId).emoji} ${detailLine(detail)}`);
        details.innerHTML = `<summary>${local("每个得分组", "Every scoring group")}</summary><ul>${lines.map((line) => `<li>${escape(line)}</li>`).join("")}</ul>`;
        article.append(details);
      }
      return article;
    }
    function renderReview() {
      const box = byId("Review");
      const final = view.stage === "final_review" || view.stage === "game_over";
      const visible = final || view.stage === "round_review";
      box.classList.toggle("hidden", !visible);
      box.replaceChildren();
      if (!visible) return;
      const title = document.createElement("h4");
      title.textContent = final ? local("终局结果", "Final results") : local(`第 ${view.round} 轮结束`, `Round ${view.round} complete`);
      box.append(title);
      if (final) {
        const names = view.winner.map((identity) => playerById(identity)?.name || "").join(" & ");
        const winner = document.createElement("p");
        winner.textContent = view.players.length > 1 ? local("获胜：", "Winner: ") + names : local("单人得分：", "Solo score: ") + names;
        box.append(winner);
        if (view.solo) {
          const rating = document.createElement("p");
          rating.textContent = view.solo.rating ? `${view.solo.total} · ${local(view.solo.rating.zh, view.solo.rating.en)}` : `${view.solo.total} · ${local("还没到 60 分", "Below 60")}`;
          describe(rating, "solo", explanations.solo, true);
          box.append(rating);
        }
      }
      const controls = document.createElement("div");
      controls.className = "cascadia-review-controls";
      const next = document.createElement("button");
      next.type = "button";
      next.textContent = view.game_over ? local("已确认结果", "Results confirmed")
        : view.review_ready.includes(view.you) ? local("等待其他玩家", "Waiting for others")
        : final ? local("确认结果", "Confirm results") : "Next Round";
      next.disabled = !can(final ? "confirm_end" : "next_round");
      next.addEventListener("click", () => send({ type: final ? "confirm_end" : "next_round" }));
      describe(next, "review");
      const count = document.createElement("span");
      count.textContent = local(`${view.review_ready.length} / ${view.players.length} 已确认`, `${view.review_ready.length} / ${view.players.length} confirmed`);
      controls.append(next, count);
      box.append(controls);
      for (const player of view.players) box.append(resultNode(player, final));
    }
    function logLine(entry) {
      const name = playerById(entry.player_id)?.name || local("玩家", "Player");
      const labels = {
        select: local("拿了一组", "drafted a pair"), place_tile: local("放了一块板块", "placed a tile"),
        place_token: local("放了一只动物标记", "placed a wildlife token"), skip_token: local("没有放标记", "skipped the token"),
        wipe: local("重抽了标记", "wiped tokens"), next_round: local("确认进入下一轮", "confirmed the next round"),
        confirm_end: local("确认了终局结果", "confirmed the final results"),
      };
      let line = `${name}: ${labels[entry.type] || entry.type.replaceAll("_", " ")}`;
      if (entry.wildlife_kind) line += " · " + animal(entry.wildlife_kind).emoji;
      return line;
    }
    function renderLog() {
      byId("Log").replaceChildren(...view.history.slice(-60).map((entry) => {
        const node = document.createElement("li");
        node.textContent = logLine(entry);
        return node;
      }));
    }
    function renderPlayers() {
      byId("Players").replaceChildren(...view.players.map((player) => {
        const marker = MARKERS[player.marker % MARKERS.length];
        const node = document.createElement("button");
        node.type = "button";
        node.className = "cascadia-player" + (player.player_id === view.current_turn ? " is-turn" : "");
        node.setAttribute("aria-pressed", String(inspected()?.player_id === player.player_id));
        node.innerHTML = `<span class="cascadia-marker" style="--marker-color:${marker[1]}">${marker[0]}</span><span>${escape(player.name)}${player.player_id === view.you ? local(" · 你", " · you") : ""}</span><span>${NATURE}${player.nature}</span><span class="cascadia-player-score">${player.total}</span>`;
        node.addEventListener("click", () => { ui.boardPlayer = player.player_id; ui.ghost = null; ui.tokenChoice = null; render(); });
        describe(node, "player-" + player.player_id, { zh: `${player.name}，${player.total} 分，${player.nature} 个自然标记(🍃)。点一下查看他的版图。`, en: `${player.name}, ${player.total} points, ${player.nature} Nature Tokens (🍃). Select to inspect this environment.` });
        return node;
      }));
    }
    function renderTabs() {
      if ((view.stage === "round_review" || view.stage === "final_review") && ui.tab !== "scores") ui.tab = "scores";
      panel.querySelectorAll("[data-cascadia-tab]").forEach((button) => button.setAttribute("aria-selected", String(button.dataset.cascadiaTab === ui.tab)));
      panel.querySelectorAll("[data-cascadia-tab-panel]").forEach((section) => section.classList.toggle("is-active", section.dataset.cascadiaTabPanel === ui.tab));
    }
    function statusText() {
      if (view.stage === "round_review") return local(`第 ${view.round} 轮结束 · 所有人按 Next Round 继续`, `Round ${view.round} complete · everyone presses Next Round`);
      if (view.stage === "final_review") return local("终局结果 · 所有人确认后才能 Reopen", "Final results · everyone must confirm before Reopen");
      if (view.stage === "game_over") return local("结果已确认 · 在 Room Control 里点 Reopen(↩️)", "Results confirmed · press Reopen (↩️) in Room Control");
      const actor = playerById(view.current_turn);
      if (actor?.player_id !== view.you) return (actor?.name || local("玩家", "Player")) + " · " + (view.phase === "select" ? local("正在选板块和标记", "drafting a tile and token") : local("正在放置", "placing"));
      const who = local("轮到你", "Your turn");
      if (view.phase === "select") return who + " · " + local("在 Market 里选一组板块和动物标记", "draft one tile and one token in the Market");
      if (!view.turn.tile_placed && !view.turn.token_done) return who + " · " + local("放板块并放动物标记", "place the tile and the token");
      if (!view.turn.tile_placed) return who + " · " + local("把板块放到版图边缘", "place the tile on your environment");
      return who + " · " + local("把动物标记放到合适的板块上，或者不放", "place the token or skip it");
    }

    // ---------------------------------------------------------------- hints --
    function frontierOf(cells) {
      const map = new Map(cells.map((cell) => [cellKey(cell.q, cell.r), cell]));
      const found = new Map();
      for (const cell of cells) for (const [dq, dr] of DIRECTIONS) {
        const q = cell.q + dq, r = cell.r + dr;
        if (!map.has(cellKey(q, r))) found.set(cellKey(q, r), { q, r });
      }
      return [...found.values()];
    }
    function edgeFit(map, tile, q, r, rot) {
      const edges = rotateEdges(tile.edges, rot);
      let matches = 0, occupied = 0;
      DIRECTIONS.forEach(([dq, dr], d) => {
        const neighbor = map.get(cellKey(q + dq, r + dr));
        if (!neighbor) return;
        occupied += 1;
        if (neighbor.edges[(d + 3) % 6] === edges[d]) matches += 1;
      });
      return { matches, occupied };
    }
    function bestPlacement(cells, tile) {
      const map = new Map(cells.map((cell) => [cellKey(cell.q, cell.r), cell]));
      let best = { value: -1, matches: 0, q: 0, r: 0, rot: 0 };
      for (const spot of frontierOf(cells)) for (let rot = 0; rot < 6; rot += 1) {
        const fit = edgeFit(map, tile, spot.q, spot.r, rot);
        const value = fit.matches * 1.4 + fit.occupied * 0.2;
        if (value > best.value) best = { value, matches: fit.matches, q: spot.q, r: spot.r, rot };
      }
      return best;
    }
    function buildHints(language) {
      const en = language === "en";
      const items = [], notes = [];
      const me = mine();
      if (!view || !me) return { summary: en ? "Take a seat to get advice." : "入座后这里会给出建议。", items, notes };
      if (view.stage === "round_review" || view.stage === "final_review") {
        const final = view.stage === "final_review";
        items.push({
          title: final ? (en ? "Confirm the final results" : "确认终局结果") : (en ? "Start the next round" : "进入下一轮"),
          reasons: [final
            ? (en ? "Check each itemized score, then confirm. Reopen (↩️) opens in Room Control after everyone confirms." : "先核对每个人的得分明细再确认。所有人都确认后 Room Control 才会开放 Reopen(↩️)。")
            : (en ? "See how the scores moved before the next round starts." : "继续前先看看这一轮比分的变化。")],
        });
        return { summary: en ? "The round is paused for review." : "本轮暂停，等待确认。", items, notes };
      }
      if (view.current_turn !== view.you) {
        const actor = playerById(view.current_turn);
        return { summary: en ? (actor?.name || "Another player") + " is acting. Tap any player chip to inspect their environment while you wait." : (actor?.name || "其他玩家") + "正在行动。等待时可以点玩家名字查看任何人的版图。", items, notes };
      }
      notes.push(en ? "Each unspent Nature Token is worth 1 point at the end." : "没用掉的自然标记终局每个 1 分。");
      const legal = (kind) => view.legal_actions.includes(kind);
      if (view.phase === "select") {
        const ranked = view.market.map((slot, index) => {
          if (!slot.tile || !slot.wildlife) return null;
          const placement = bestPlacement(me.cells, slot.tile);
          const targets = me.cells.filter((cell) => !cell.token && cell.wildlife.includes(slot.wildlife)).length;
          const accepts = slot.tile.wildlife.includes(slot.wildlife);
          const value = placement.value + Math.min(targets, 3) * 0.8 + (accepts ? 1.5 : 0) + (slot.tile.keystone && accepts ? 0.8 : 0);
          return { index, slot, placement, targets, accepts, value };
        }).filter(Boolean).sort((a, b) => b.value - a.value);
        ranked.slice(0, 2).forEach((entry, position) => {
          const token = animal(entry.slot.wildlife);
          const reasons = [];
          reasons.push(en ? `The tile joins ${entry.placement.matches} matching habitat edge${entry.placement.matches === 1 ? "" : "s"}.` : `板块能接上 ${entry.placement.matches} 条同色边。`);
          reasons.push(entry.accepts ? (en ? "The tile itself accepts this token." : "这块板块自己就能放这只动物。")
            : entry.targets ? (en ? `${entry.targets} open tile${entry.targets === 1 ? "" : "s"} accept this token.` : `版图上有 ${entry.targets} 块空板块能放这只动物。`)
            : (en ? "No open tile accepts this token right now." : "现在没有空板块能放这只动物。"));
          if (entry.slot.tile.keystone && entry.accepts) reasons.push(en ? "A keystone tile grants a Nature Token when you place the token on it." : "放在关键板块上还能拿 1 个自然标记。");
          items.push({ title: (position === 0 ? (en ? "Best pick: slot " : "首选：第 ") : (en ? "Alternative: slot " : "备选：第 ")) + (entry.index + 1) + (en ? "" : " 组") + " " + token.emoji, reasons });
        });
        if (!items.length) notes.push(en ? "No pair is available right now." : "现在没有可选的组合。");
        if (view.free_wipe) {
          const kind = animal(view.free_wipe.kind);
          notes.push(en ? `Overpopulation: you may wipe the three ${kind.name} tokens once for free if none of the pairs fits your plan.` : `过度繁殖：四组都不合适时，可以免费重抽 3 个${kind.name_zh}标记。`);
        }
        if (me.nature > 0) notes.push(en ? `You hold ${me.nature} Nature Token${me.nature === 1 ? "" : "s"}. Mix a tile and a token from different slots if that is clearly better.` : `你有 ${me.nature} 个自然标记。跨组拼明显更好时可以花 1 个。`);
        return { summary: en ? "Draft one tile and one wildlife token." : "选一个板块和一个动物标记。", items, notes };
      }
      if (legal("place_tile")) {
        const placement = bestPlacement(me.cells, view.turn.tile_data);
        const reasons = [en ? `It matches ${placement.matches} neighboring habitat edge${placement.matches === 1 ? "" : "s"}.` : `能和邻居接上 ${placement.matches} 条同色边。`];
        if (view.turn.tile_data.wildlife.includes(view.turn.draft.wildlife)) reasons.push(en ? "This tile also accepts your drafted token." : "这块板块还能放下你拿到的动物标记。");
        items.push({ title: en ? "Place the tile where it matches the most edges" : "把板块放到同色边最多的空位", reasons });
      }
      if (legal("place_token")) {
        const map = new Map(me.cells.map((cell) => [cellKey(cell.q, cell.r), cell]));
        let best = null;
        for (const key of view.token_targets) {
          const cell = map.get(key);
          let same = 0;
          for (const [dq, dr] of DIRECTIONS) if (map.get(cellKey(cell.q + dq, cell.r + dr))?.token === view.turn.draft.wildlife) same += 1;
          const value = (cell.keystone ? 2 : 0) + same;
          if (!best || value > best.value) best = { cell, same, value };
        }
        const token = animal(view.turn.draft.wildlife);
        const reasons = [];
        if (best.cell.keystone) reasons.push(en ? "A keystone tile grants 1 Nature Token." : "关键板块放上去能拿 1 个自然标记。");
        reasons.push(best.same ? (en ? `It touches ${best.same} token${best.same === 1 ? "" : "s"} of the same species.` : `旁边已有 ${best.same} 只同类动物。`)
          : (en ? "No same-species neighbor yet, but a legal tile keeps the token in play." : "旁边还没有同类，但放在合法板块上比放回布袋好。"));
        items.push({ title: en ? `Place the ${token.name} token${best.cell.keystone ? " on a keystone tile" : ""}` : `把${token.name_zh}标记放到${best.cell.keystone ? "关键板块" : "合法板块"}上`, reasons });
      } else if (legal("skip_token")) {
        items.push({ title: en ? "Skip the token" : "不放这个标记", reasons: [en ? "No open tile lists this animal, so the token goes back to the bag." : "没有空板块支持这只动物，只能放回布袋。"] });
      }
      return { summary: en ? "Place the tile, then the token." : "先放板块，再放动物标记。", items, notes };
    }
    function hintHtml(language) {
      const en = language === "en";
      const model = buildHints(language);
      const parts = [`<p class="cascadia-hint-summary">${escape(model.summary)}</p>`];
      if (typeof socket !== "undefined" && !socket.connected) parts.push(`<p class="cascadia-hint-note">${en ? "Connection lost. Advice uses the last state you received." : "连接已断开，建议基于最后收到的状态。"}</p>`);
      if (model.items.length) {
        parts.push(`<h3>${en ? "What to do now" : "现在该做什么"}</h3><ol>`);
        for (const item of model.items) parts.push(`<li><strong>${escape(item.title)}</strong>${item.reasons.map((reason) => `<p>${escape(reason)}</p>`).join("")}</li>`);
        parts.push("</ol>");
      }
      for (const note of model.notes) parts.push(`<p class="cascadia-hint-note">${escape(note)}</p>`);
      return parts.join("");
    }

    // --------------------------------------------------------------- render --
    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      byId("Round").textContent = local(`第 ${view.round} / ${view.turns_per_player} 轮`, `Round ${view.round} / ${view.turns_per_player}`) + " · " + (view.players.length === 1 ? local("单人", "Solo") : `${view.players.length} ${local("人", "players")}`);
      byId("Supply").textContent = `🧩 ${view.deck_count} · 🎒 ${view.bag_count} · ${NATURE} ${view.nature_supply}`;
      byId("Status").textContent = statusText();
      document.body.classList.toggle("cascadia-turn-attention", Boolean(view.legal_actions.length && !view.game_over));
      const tileLegal = can("place_tile"), tokenLegal = can("place_token");
      if (ui.active === "tile" && !tileLegal && tokenLegal) ui.active = "token";
      else if (ui.active === "token" && !tokenLegal && tileLegal) ui.active = "tile";
      if (!tileLegal) ui.ghost = null;
      if (!tokenLegal) ui.tokenChoice = null;
      if (view.stage !== "playing") clearSelection();
      renderPlayers();
      renderBoard();
      renderDraft();
      renderMarket();
      renderCards();
      renderScores();
      renderReview();
      renderLog();
      renderTabs();
      if (typeof updateRoomControlsTurnIndicator === "function") updateRoomControlsTurnIndicator();
      explain.refresh();
      hintWidget.refresh();
    }
    function renderState(data) {
      if (data?.game_type !== GAME_ID || !data.view || data.room_id !== currentRoomState?.room_id || currentRoomState.game_type !== GAME_ID) return;
      const nextSignature = JSON.stringify([data.room_id, data.view.you, data.view.step, data.view.review_ready]);
      const changed = nextSignature !== signature;
      signature = nextSignature;
      activeRoom = data.room_id;
      view = data.view;
      inFlight = false;
      clearTimeout(requestTimer);
      if (!playerById(ui.boardPlayer)) ui.boardPlayer = view.you || view.players[0]?.player_id;
      // Every new server state restarts placement: tile first, token once the tile is down.
      if (changed) { clearSelection(); ui.active = defaultActive(); hideTip(); }
      // The review screen forces the Scores tab; go back to the Market when play resumes.
      if (lastStage && lastStage !== view.stage && view.stage === "playing") ui.tab = "market";
      lastStage = view.stage;
      byId("ConfigBox").classList.add("hidden");
      byId("ConfigBox").setAttribute("aria-hidden", "true");
      byId("CardSet").value = view.config.cards || "A";
      render();
    }
    function resetAll() {
      view = null;
      ui.boardPlayer = null;
      signature = null;
      lastStage = null;
      inFlight = false;
      clearTimeout(requestTimer);
      clearSelection();
      ui.active = "tile";
      hideTip();
      help.close();
      explain.exit();
      hintWidget.close();
      document.body.classList.remove("cascadia-turn-attention");
      byId("Lobby").classList.remove("hidden");
      byId("Table").classList.add("hidden");
      ui.camera = { mode: "fit", scale: 0, center: [0, 0], fitScale: 1, viewBox: null };
    }
    function syncRoom(room) {
      const active = room?.game_type === GAME_ID;
      const lobby = active && room.status === "lobby";
      byId("ConfigBox").classList.toggle("hidden", !lobby);
      byId("ConfigBox").setAttribute("aria-hidden", String(!lobby));
      byId("CardSet").disabled = !lobby;
      if (!active || activeRoom !== room.room_id || lobby) {
        if (active && activeRoom !== room.room_id) byId("CardSet").value = room.game_config?.cards || "A";
        activeRoom = active ? room.room_id : null;
        resetAll();
      }
    }

    // --------------------------------------------------------------- events --
    byId("HintBtn").addEventListener("click", () => hintWidget.open());
    byId("HelpBtn").addEventListener("click", () => { hintWidget.close(); explain.exit(); hideTip(); help.open(); });
    byId("ExplainBtn").addEventListener("click", () => { hideTip(); explain.toggle(); });
    byId("ZoomIn").addEventListener("click", () => zoomBy(1.3));
    byId("ZoomOut").addEventListener("click", () => zoomBy(1 / 1.3));
    byId("FitBtn").addEventListener("click", () => { ui.camera.mode = "fit"; ui.camera.scale = 0; renderBoard(); });
    byId("OriginBtn").addEventListener("click", () => { ui.camera.mode = "origin"; ui.camera.scale = 1; renderBoard(); });
    byId("WipeBtn").addEventListener("click", () => {
      if (ui.wipeMode) { ui.wipeMode = false; ui.wipeSlots = []; }
      else { clearSelection(); ui.wipeMode = true; if (view.free_wipe) ui.wipeSlots = [...view.free_wipe.slots]; }
      render();
    });
    panel.querySelector(".cascadia-tabs").addEventListener("click", (event) => {
      const button = event.target.closest("[data-cascadia-tab]");
      if (!button || !TABS.includes(button.dataset.cascadiaTab)) return;
      ui.tab = button.dataset.cascadiaTab;
      renderTabs();
    });
    byId("Board").addEventListener("click", (event) => {
      if (suppressClick) { suppressClick = false; return; }
      const frontier = event.target.closest("[data-cascadia-frontier]");
      if (frontier && can("place_tile")) {
        event.stopPropagation();
        ui.active = "tile";
        ui.tokenChoice = null;
        ui.ghost = { q: Number(frontier.dataset.q), r: Number(frontier.dataset.r), rot: ui.ghost?.rot || 0 };
        render();
        return;
      }
      const cell = event.target.closest("[data-cascadia-cell]");
      if (cell && can("place_token") && view.token_targets.includes(cell.dataset.key)) {
        event.stopPropagation();
        ui.active = "token";
        ui.ghost = null;
        ui.tokenChoice = cell.dataset.key;
        render();
      }
    });
    byId("Popover").addEventListener("click", (event) => {
      const button = event.target.closest("button[data-cascadia-act]");
      if (!button || button.disabled) return;
      // Every popover action re-renders the popover, which detaches the clicked
      // button. Keep the click from reaching the viewport's empty-space cancel.
      event.stopPropagation();
      const act = button.dataset.cascadiaAct;
      if (act === "cancel") { ui.ghost = null; ui.tokenChoice = null; render(); }
      else if (act === "rotate" && ui.ghost) { ui.ghost.rot = (ui.ghost.rot + Number(button.dataset.step) + 6) % 6; render(); }
      else if (act === "move" && ui.ghost) {
        const [dq, dr] = DIRECTIONS[Number(button.dataset.dir)];
        const q = ui.ghost.q + dq, r = ui.ghost.r + dr;
        if (view.frontier.some((spot) => spot.q === q && spot.r === r)) { ui.ghost = { q, r, rot: ui.ghost.rot }; render(); }
      } else if (act === "place-tile" && ui.ghost) send({ type: "place_tile", q: ui.ghost.q, r: ui.ghost.r, rot: ui.ghost.rot });
      else if (act === "place-token" && ui.tokenChoice) { const [q, r] = ui.tokenChoice.split(",").map(Number); send({ type: "place_token", q, r }); }
    });
    const viewport = byId("Viewport");
    viewport.addEventListener("pointerdown", (event) => {
      if (!viewport.classList.contains("is-pannable") || event.target.closest(".cascadia-popover")) return;
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, center: [...ui.camera.center], moved: false };
      viewport.setPointerCapture?.(event.pointerId);
    });
    viewport.addEventListener("pointermove", (event) => {
      if (!gesture || event.pointerId !== gesture.id) return;
      const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
      if (!gesture.moved && Math.hypot(dx, dy) < 8) return;
      gesture.moved = true;
      viewport.classList.add("is-dragging");
      ui.camera.mode = "free";
      ui.camera.center = [gesture.center[0] - dx / ui.camera.scale, gesture.center[1] - dy / ui.camera.scale];
      const owner = inspected();
      if (owner) applyCamera(boardBounds(owner, ui.active === "tile" && can("place_tile") ? view.frontier : []));
    });
    const endGesture = (event) => {
      if (!gesture || event.pointerId !== gesture.id) return;
      if (gesture.moved) suppressClick = true;
      viewport.classList.remove("is-dragging");
      gesture = null;
    };
    viewport.addEventListener("pointerup", endGesture);
    viewport.addEventListener("pointercancel", endGesture);
    viewport.addEventListener("click", (event) => {
      if (suppressClick) { suppressClick = false; return; }
      if (event.target.closest(".cascadia-popover, [data-cascadia-frontier], [data-cascadia-cell]")) return;
      if (ui.ghost || ui.tokenChoice) { ui.ghost = null; ui.tokenChoice = null; render(); }
    });
    panel.addEventListener("click", (event) => {
      if (suppressClick) { suppressClick = false; event.preventDefault(); event.stopImmediatePropagation(); return; }
      if (explain.isActive()) return;
      if (event.target.closest("button, summary, details, [data-cascadia-tip], .cascadia-popover, .cascadia-confirm, .cascadia-viewport, .cascadia-draft")) return;
      if (ui.ghost || ui.tokenChoice || ui.wipeMode || ui.pick.tile !== null || ui.pick.wildlife !== null) { clearSelection(); render(); }
    }, true);
    panel.addEventListener("pointerover", (event) => { if (event.pointerType === "mouse") showTip(event.target.closest("[data-cascadia-tip]")); });
    panel.addEventListener("pointerout", () => hideTip());
    panel.addEventListener("focusin", (event) => showTip(event.target.closest("[data-cascadia-tip]")));
    let touchStart = null;
    panel.addEventListener("pointerdown", (event) => { touchStart = event.pointerType === "touch" ? { x: event.clientX, y: event.clientY } : null; }, true);
    panel.addEventListener("pointerup", (event) => {
      if (!touchStart || event.pointerType !== "touch") return;
      const still = Math.hypot(event.clientX - touchStart.x, event.clientY - touchStart.y) < 10;
      touchStart = null;
      if (still) showTip(event.target.closest("[data-cascadia-tip]"));
    }, true);
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", () => { if (view) renderBoard(); });
    document.addEventListener("obg:help-lang", () => { if (view) render(); });
    document.addEventListener("keydown", (event) => {
      if (typeof currentGameType !== "undefined" && currentGameType !== GAME_ID) return;
      if (hintWidget.isOpen()) return;
      if (event.key === "Escape") { if (ui.ghost || ui.tokenChoice || ui.wipeMode || ui.pick.tile !== null || ui.pick.wildlife !== null) { clearSelection(); if (view) render(); } hideTip(); return; }
      if (event.target.closest?.("input, select, textarea, dialog") || explain.isActive()) return;
      if (event.key.toLowerCase() === "r" && ui.ghost && can("place_tile")) {
        event.preventDefault();
        ui.ghost.rot = (ui.ghost.rot + (event.shiftKey ? 5 : 1)) % 6;
        render();
      }
    });
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => { if (inFlight) { inFlight = false; clearTimeout(requestTimer); render(); } });
    socket.on("disconnect", () => { inFlight = false; clearTimeout(requestTimer); clearSelection(); hideTip(); if (view) render(); });
    window.getCascadiaConfig = () => ({ cards: byId("CardSet")?.value === "random" ? "random" : "A" });
    window.renderCascadiaGameState = renderState;
    window.clearCascadiaState = () => { activeRoom = null; resetAll(); };
    window.showCascadiaHeaderActions = (show) => {
      byId("HeaderActions").style.display = show ? "flex" : "none";
      if (!show) {
        byId("ConfigBox").classList.add("hidden");
        byId("ConfigBox").setAttribute("aria-hidden", "true");
        hideTip();
        help.close();
        explain.exit();
        hintWidget.close();
        document.body.classList.remove("cascadia-turn-attention");
      }
    };
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && currentRoomState?.game_type === GAME_ID && currentRoomState.status !== "lobby") renderState(lastGameStatePayload);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
