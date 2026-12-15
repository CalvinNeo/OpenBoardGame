(() => {
  "use strict";
  const panel = document.getElementById("burgundyPanel");
  if (!panel) return;
  const content = document.getElementById("burgundyContent");
  const phaseLabel = document.getElementById("burgundyPhase");
  const helpButton = document.getElementById("burgundyHelpBtn");
  const hintButton = document.getElementById("burgundyHintBtn");
  const explainButton = document.getElementById("burgundyExplainBtn");
  const tooltip = document.getElementById("burgundyTooltip");
  const dice = ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
  const colours = ["🟫", "🟥", "🟧", "🟩", "🟦", "🟪"];
  const kinds = {castle: ["🏰", "Castle"], ship: ["⛵", "Ship"], mine: ["⛏️", "Mine"],
    knowledge: ["📜", "Knowledge"], building: ["🏘️", "City"], animal: ["🐑", "Pasture"]};
  const effects = {castle: "🏰 Choose a bonus action on the estate, at a depot or with your goods.",
    city_hall: "🏛️ Place a stored tile without using a die.", warehouse: "🏚️ Choose goods to sell without using a die.",
    workshop: "🪚 Take a building from any numbered depot.", church: "⛪ Take a castle, mine or knowledge tile.",
    market: "🏪 Take a ship or animal tile.", ship: "⛵ Choose a depot, then collect its goods."};
  const helpConfig = {
    gameId: "castles_of_burgundy",
    title: {zh: "勃艮第城堡", en: "The Castles of Burgundy"},
    basic: {
      win: {zh: "五个阶段结束后，总分(⭐)最高者获胜，分数来自建设领地、出售货物和终局奖励。", en: "After five phases, win with the most points (⭐) from estate building, goods sales and end-game bonuses."},
      turn: {zh: "轮到你时，用两颗骰子(🎲)各做一次拿板块、放板块、卖货或取工人的行动，还可额外花两枚银币(🪙)购买一次板块。", en: "On your turn, spend each of your two dice (🎲) to take a tile, place a tile, sell goods or gain workers, and optionally buy one tile for two silverlings (🪙)."},
      key: {zh: "尽早填满同色区域赚取高额阶段奖励，利用工人(👷)调骰和板块奖励，把有限的行动连起来。", en: "Complete colour regions early for larger phase bonuses, using workers (👷) to adjust dice and tile bonuses to chain actions."}
    },
    sections: [
      {id: "controls", label: {zh: "回合与行动", en: "Turns"}, html: {
        zh: `<h3>先认识整局节奏</h3><p>全局分 A–E 五个阶段，每阶段有五轮。每轮投掷所有玩家的两颗骰子(🎲)，玩家按顺序各完成一个回合。轮到你时连续使用自己的两颗骰子，每颗骰子选择下列一项行动。公共白骰只决定新货物进入哪个货站，不是行动骰。</p>
          <table><thead><tr><th>行动</th><th>骰点与结果</th></tr></thead><tbody>
          <tr><td>拿板块</td><td>按骰点从编号货站 Depots 拿一块，放进自己的仓储 Storage，暂不触发效果。</td></tr>
          <tr><td>放板块</td><td>从 Storage 选一块，放到骰点相符的领地 Estate 空格，立即触发板块效果和完成奖励。</td></tr>
          <tr><td>卖货</td><td>按骰点卖掉 Goods 中该类的全部货物，取得分数和银币(🪙)。</td></tr>
          <tr><td>取工人</td><td>消耗任意一颗骰子，取得两名工人(👷)。</td></tr>
          </tbody></table>
          <h3>骰点不合时怎么办？</h3><p>每花一名工人，可把本次行动的骰点调高或调低一点，1 与 6 相邻。例如把 6 调成 1 只需一名工人。取得工人的行动不要求骰点，知识板块还能降低调整费用。</p>
          <h3>回合与轮的结束</h3><p>两颗骰子用完、即时奖励处理完后，仍可进行本回合尚未使用的购买，再点 End Turn。所有人完成回合后，本轮暂停供大家查看结果，全员点 Next Round 才开始下一轮。每阶段第五轮结束时先结算矿山收入，第五阶段结束则直接结算终局。</p>`,
        en: `<h3>The shape of a game</h3><p>Play five phases, A–E, with five rounds in each. At the start of a round, everyone rolls two dice (🎲), then each player takes one turn in order. On your turn, use both of your dice, choosing one action below for each die. The public white die only sends new goods to a depot. It is not an action die.</p>
          <table><thead><tr><th>Action</th><th>Die and result</th></tr></thead><tbody>
          <tr><td>Take a tile</td><td>Take one tile from the numbered depot matching your die into Storage. Its effect does not trigger yet.</td></tr>
          <tr><td>Place a tile</td><td>Move a tile from Storage to a matching-number Estate hex, then resolve its effect and any completion bonuses.</td></tr>
          <tr><td>Sell goods</td><td>Sell all Goods of the type matching your die for points and silverlings (🪙).</td></tr>
          <tr><td>Gain workers</td><td>Spend any die to gain two workers (👷).</td></tr>
          </tbody></table>
          <h3>When a die does not match</h3><p>Each worker changes the die by one step for this action. You may move up or down, with 1 next to 6. Changing 6 to 1 therefore costs one worker. Gaining workers needs no particular die value, and knowledge tiles can reduce adjustment costs.</p>
          <h3>Ending a turn and a round</h3><p>After both dice and all immediate bonuses are resolved, you may still use your remaining purchase before choosing End Turn. Once everyone has taken a turn, review the round's results. The next round begins after everyone chooses Next Round. The fifth round of each phase pays mine income. The fifth phase ends with final scoring instead.</p>`}},
      {id: "estate", label: {zh: "领地与建设", en: "Building"}, html: {
        zh: `<h3>拿到仓储，再建进领地</h3><p>拿取和放置是两次行动，通常各花一颗骰子。Storage 只放三块板块，满仓时拿取或购买必须选一块旧板块丢弃。放置才会产生效果，终局仍在仓储里的板块不计分。</p>
          <ol><li>在 Depots 点选板块并 Confirm，把它拿进 Storage。</li><li>再点选 Storage 中的板块，点击 Estate 上高亮的空格，然后 Confirm 建设。界面会优先保留当前骰子，只有另一颗骰子能放时会自动切换。</li></ol>
          <details class="burgundy-help-example"><summary>查看建设示例：Storage 与 Estate 在哪里？</summary><figure><img src="/static/assets/castles_of_burgundy/help-placement.png?v=1" width="360" height="648" alt="手机建设示例：下方 Storage 选中了船只，上方 Estate 用金色边框标出了可放置的蓝色空格。" loading="lazy"><figcaption>先选下方 Storage 的船只，再点上方 Estate 中带金色边框的蓝色空格。建议中的行数从上往下数，格数在该行从左往右数。</figcaption></figure></details>
          <p>每次放置必须同时满足：</p><ul><li>选一个与板块底色对应的空格。</li><li>空格邻接至少一块已建板块。</li><li>骰点与格子数字相符，或能支付工人调整费用。</li><li>同一城市不能重复同一种建筑，知识 1 例外。</li></ul><p>板块被禁用时，提示会说明缺骰子、缺工人或没有合适空格。确认处显示实际使用的骰子和费用。</p>
          <table><thead><tr><th>底色与类型</th><th>放置后的效果</th></tr></thead><tbody>
          <tr><td>绿色 · 城堡(🏰)</td><td>立即多做一次任意骰值的主行动，不消耗实体骰子。</td></tr>
          <tr><td>蓝色 · 船只(⛵)</td><td>推进船序并从货站取货，详见货物章节。</td></tr>
          <tr><td>灰色 · 矿山(⛏️)</td><td>此后每阶段末取得一枚银币(🪙)，包括本阶段。</td></tr>
          <tr><td>黄色 · 知识(📜)</td><td>取得持续能力或终局计分条件，详见知识表。</td></tr>
          <tr><td>棕色 · 城市(🏘️)</td><td>触发该建筑的即时效果，详见建筑奖励。</td></tr>
          <tr><td>浅绿 · 牧场(🐑)</td><td>得分等于新板块上的动物数，加上同牧场已有同类动物总数。牛(🐄)、羊(🐑)、猪(🐖)、鸡(🐔)分开算。</td></tr>
          </tbody></table><p>相连的同色格子组成一个区域。牧场里原有三只羊，再放两只羊，本次得五分。填满区域后还会另得完成奖励，见计分表。</p>`,
        en: `<h3>First into storage, then onto the estate</h3><p>Taking and placing are separate actions, normally costing one die each. Storage holds three tiles. Taking or buying while full requires discarding one old tile. Effects trigger only when a tile is placed. Tiles left in Storage score nothing at game end.</p>
          <ol><li>Select a tile in Depots and Confirm to take it into Storage.</li><li>Select it in Storage, choose a highlighted Estate hex, and Confirm to build. The current die is kept if legal. If only the other die works, the interface switches to it.</li></ol>
          <details class="burgundy-help-example"><summary>Placement example: where are Storage and Estate?</summary><figure><img src="/static/assets/castles_of_burgundy/help-placement.png?v=1" width="360" height="648" alt="Mobile placement example: a ship is selected in Storage below the Estate, with a gold outline on a legal blue hex above." loading="lazy"><figcaption>Select the ship in Storage below, then a gold-outlined blue hex in the Estate above. Count rows from top to bottom and spaces from left to right within that row.</figcaption></figure></details>
          <p>Every placement must satisfy all of these conditions:</p><ul><li>Use an empty hex matching the tile colour.</li><li>Touch at least one built tile.</li><li>Match the hex number, after any paid worker adjustment.</li><li>Do not repeat a building within one city unless you own knowledge 1.</li></ul><p>Unavailable tiles explain missing dice, workers or suitable spaces. The confirmation shows the actual die and cost.</p>
          <table><thead><tr><th>Colour and type</th><th>Effect when placed</th></tr></thead><tbody>
          <tr><td>Green · Castle (🏰)</td><td>Immediately take one extra main action with any die value, without spending a physical die.</td></tr>
          <tr><td>Blue · Ship (⛵)</td><td>Advance on the ship track and collect depot goods, as explained under Goods.</td></tr>
          <tr><td>Grey · Mine (⛏️)</td><td>Gain one silverling (🪙) at each remaining phase end, including this phase.</td></tr>
          <tr><td>Yellow · Knowledge (📜)</td><td>Gain an ongoing ability or an end-game scoring condition. See the knowledge reference.</td></tr>
          <tr><td>Brown · City (🏘️)</td><td>Resolve the building's immediate effect. See Building bonuses.</td></tr>
          <tr><td>Light green · Pasture (🐑)</td><td>Score the new tile's animals plus all matching animals already in the same pasture. Cows (🐄), sheep (🐑), pigs (🐖) and chickens (🐔) score separately.</td></tr>
          </tbody></table><p>Connected hexes of the same colour form a region. Adding two sheep to a pasture that already has three sheep scores five points. Finishing a region also earns the separate completion bonus in Scoring.</p>`}},
      {id: "tiles", label: {zh: "建筑奖励", en: "Bonuses"}, html: {
        zh: `<p>棕色城市格可以容纳下列八种建筑，同一城市内每种最多一座，知识 1 例外。放下建筑后立即获得奖励。</p>
          <table><thead><tr><th>建筑</th><th>即时奖励</th></tr></thead><tbody>
          <tr><td>仓库(🏚️)</td><td>免费出售一种货物，照常取得售货收益。</td></tr>
          <tr><td>木工坊(🪚)</td><td>从任意编号货站免费拿一块建筑。</td></tr>
          <tr><td>教堂(⛪)</td><td>从任意编号货站免费拿一块城堡、矿山或知识。</td></tr>
          <tr><td>市场(🏪)</td><td>从任意编号货站免费拿一块船只或动物。</td></tr>
          <tr><td>市政厅(🏛️)</td><td>从仓储免费放置另一块板块，忽略骰点，其他放置限制仍适用。</td></tr>
          <tr><td>旅馆(🏡)</td><td>取得四名工人(👷)。</td></tr>
          <tr><td>银行(🏦)</td><td>取得两枚银币(🪙)。</td></tr>
          <tr><td>瞭望塔(🗼)</td><td>立即取得四分(⭐)。</td></tr>
          </tbody></table><p>免费行动不消耗骰子，也不必支付调骰工人，但拿取仍受三格仓储限制，不能从黑市免费拿。市政厅放下的板块还能触发新奖励，连锁必须逐步处理完，再继续普通骰子行动。界面给出 Skip Bonus 时，可以放弃当前奖励。</p>`,
        en: `<p>The brown city hexes accept these eight buildings, with at most one of each in a city unless you own knowledge 1. Resolve a building's bonus as soon as you place it.</p>
          <table><thead><tr><th>Building</th><th>Immediate bonus</th></tr></thead><tbody>
          <tr><td>Warehouse (🏚️)</td><td>Sell one goods type for free and receive the normal sale rewards.</td></tr>
          <tr><td>Workshop (🪚)</td><td>Take one building for free from any numbered depot.</td></tr>
          <tr><td>Church (⛪)</td><td>Take one castle, mine or knowledge tile for free from any numbered depot.</td></tr>
          <tr><td>Market (🏪)</td><td>Take one ship or animal tile for free from any numbered depot.</td></tr>
          <tr><td>City Hall (🏛️)</td><td>Place another stored tile for free, ignoring its number but following all other placement rules.</td></tr>
          <tr><td>Boarding House (🏡)</td><td>Gain four workers (👷).</td></tr>
          <tr><td>Bank (🏦)</td><td>Gain two silverlings (🪙).</td></tr>
          <tr><td>Watchtower (🗼)</td><td>Immediately score four points (⭐).</td></tr>
          </tbody></table><p>Free actions spend neither dice nor adjustment workers, but taking still uses Storage space and cannot use the black depot. A City Hall placement can trigger another bonus. Resolve a chain one step at a time before normal die actions resume. Skip Bonus lets you decline a bonus when offered.</p>`}},
      {id: "goods", label: {zh: "货物与银币", en: "Goods"}, html: {
        zh: `<h3>船只：取货并争取顺序</h3><p>放置船只(⛵)后，从一个编号货站取货。自己最多保留三种货物，同种数量不限。货站中已持有的种类全部取走，再选择能容纳的新种类，同一选中种类不能只取一部分。知识 5 允许从两个相邻货站取货，1 与 6 也相邻。</p><p>每艘船让你在船序前进一格，同格后来者排在前面。下一轮按新船序行动，本轮已经排好的顺序不变。</p>
          <h3>售货：整类卖掉</h3><p>货物颜色(🟫🟥🟧🟩🟦🟪)对应类型 1–6，数字才是售货所需骰点。一次卖掉所选类型的全部货物，每件得等于玩家人数的分数(⭐)，整批另得一枚银币(🪙)。例如三人局卖两件同类货物，得六分和一枚银币。知识 3、4、15、25 可增加售货相关收益，见知识表。</p>
          <h3>购买：每回合多拿一块</h3><p>每回合可花两枚银币，从黑市 Black depot 买一块板块到 Storage，不使用骰子，但仍须另花行动建设。知识 6 也允许购买编号货站的板块，点击货站内 Buy 切换。购买可在回合内任意时刻进行，包括处理奖励时和用完骰子后，但每回合总共只有一次。</p>`,
        en: `<h3>Ships: goods and turn order</h3><p>After placing a ship (⛵), collect goods from one numbered depot. You may hold up to three types, with no limit on the quantity of each. Take all goods of types you already hold, then choose new types that fit. For each selected type, take the whole batch. Knowledge 5 allows two adjacent depots, with 1 and 6 also adjacent.</p><p>Each ship advances you one space on the ship track. The latest arrival wins a tie. This sets next round's turn order without changing the order already set for this round.</p>
          <h3>Sales: one whole type</h3><p>Goods colours (🟫🟥🟧🟩🟦🟪) identify types 1–6. The type number is the required die value. Sell all your goods of one type, scoring points (⭐) per tile equal to the number of players, plus one silverling (🪙) for the entire sale. In a three-player game, selling two tiles gives six points and one silverling. Knowledge 3, 4, 15 and 25 can improve sale rewards, as listed in the reference.</p>
          <h3>Purchases: one more tile per turn</h3><p>Once per turn, pay two silverlings to buy one tile from the Black depot into Storage without a die. Building it still takes a separate action. Knowledge 6 also permits purchases from numbered depots using their Buy toggle. You may purchase at any point in your turn, including during a bonus or after both dice, but only once in total.</p>`}},
      {id: "scoring", label: {zh: "计分", en: "Scoring"}, html: {
        zh: `<h3>建设时立刻计分</h3><p>每填满一个同色区域，获得下列大小分，再加当前阶段奖励。两项相加，不是二选一。例如在阶段 B 填满三格区域，得 6 + 8 = 14 分。</p>
          <table><thead><tr><th>区域格数</th><th>大小分</th></tr></thead><tbody><tr><td>1 / 2 / 3 / 4</td><td>1 / 3 / 6 / 10</td></tr><tr><td>5 / 6 / 7 / 8</td><td>15 / 21 / 28 / 36</td></tr></tbody></table>
          <table><thead><tr><th>阶段</th><th>A</th><th>B</th><th>C</th><th>D</th><th>E</th></tr></thead><tbody><tr><td>额外分</td><td>10</td><td>8</td><td>6</td><td>4</td><td>2</td></tr></tbody></table>
          <p>当你填满领地中某种颜色的所有格子，还可争取整色奖励：首位完成者得玩家人数加三分，第二位得玩家人数分，之后不再发奖。动物和瞭望塔的分数另计。</p>
          <h3>游戏结束再加分</h3><table><thead><tr><th>剩余资源或奖励</th><th>分数</th></tr></thead><tbody>
          <tr><td>未售货物、银币(🪙)</td><td>每件货物、每枚银币各一分。</td></tr><tr><td>工人(👷)</td><td>每两名一分，向下取整。</td></tr><tr><td>知识(📜)</td><td>按 15–26 的条件额外计分，见知识表。</td></tr><tr><td>仓储板块</td><td>零分。</td></tr></tbody></table>
          <p>总分相同时，领地空格更多者胜，再相同则最终行动顺序更靠后者胜。奖杯(🏆)标出胜者，机器人(🤖)表示自动玩家。本实现采用 2011 基础版、2–4 人和标准 1 号领地。参见<a href="https://cdn.1j1ju.com/medias/04/f5/f9-the-castles-of-burgundy-rulebook.pdf" target="_blank" rel="noopener noreferrer">原版规则</a>与<a href="https://www.yucata.de/en/Rules/CastlesOfBurgundy" target="_blank" rel="noopener noreferrer">平局勘误</a>。</p>`,
        en: `<h3>Score while building</h3><p>Completing a colour region earns its size points below plus the current phase bonus. Add both awards. For example, a three-hex region in phase B scores 6 + 8 = 14 points.</p>
          <table><thead><tr><th>Region size</th><th>Size points</th></tr></thead><tbody><tr><td>1 / 2 / 3 / 4</td><td>1 / 3 / 6 / 10</td></tr><tr><td>5 / 6 / 7 / 8</td><td>15 / 21 / 28 / 36</td></tr></tbody></table>
          <table><thead><tr><th>Phase</th><th>A</th><th>B</th><th>C</th><th>D</th><th>E</th></tr></thead><tbody><tr><td>Extra points</td><td>10</td><td>8</td><td>6</td><td>4</td><td>2</td></tr></tbody></table>
          <p>Filling every hex of a colour across your estate also contests its colour award. The first player earns the player count plus three points, and the second earns the player count. Later players receive no colour award. Animal and Watchtower points are additional.</p>
          <h3>Add points at game end</h3><table><thead><tr><th>Resources or bonuses</th><th>Points</th></tr></thead><tbody>
          <tr><td>Unsold goods and silverlings (🪙)</td><td>One point per goods tile or silverling.</td></tr><tr><td>Workers (👷)</td><td>One point per pair, rounded down.</td></tr><tr><td>Knowledge (📜)</td><td>Score conditions 15–26 from the reference.</td></tr><tr><td>Stored tiles</td><td>No points.</td></tr></tbody></table>
          <p>Ties favour more empty estate hexes, then the player later in the final turn order. A trophy (🏆) marks a winner, and a robot (🤖) marks a bot. This implementation uses the 2011 base game for 2–4 players on estate 1. See the <a href="https://cdn.1j1ju.com/medias/04/f5/f9-the-castles-of-burgundy-rulebook.pdf" target="_blank" rel="noopener noreferrer">original rules</a> and <a href="https://www.yucata.de/en/Rules/CastlesOfBurgundy" target="_blank" rel="noopener noreferrer">tie-break correction</a>.</p>`}},
      {id: "knowledge", label: {zh: "知识表", en: "Knowledge"}, html: {zh: "", en: ""}}
    ]
  };
  const explanations = {
    hint: "Hint ranks currently legal actions using the public position, explaining benefits, costs and trade-offs without playing for you.",
    phase: "Five phases A–E, each with five rounds. Completing a region earlier earns a larger phase bonus.",
    estate: "Estate 1: match the tile colour and hex number, adjacent to a built tile. The complete estate automatically fits the available width."
  };
  let view = null;
  let ui = {};
  let explanationIndex = 0;
  let tooltipTimer = null;
  let gesture = null;
  let suppressClickUntil = 0;
  const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[character]));
  const attr = (key, value) => ` data-${key}="${esc(value)}"`;
  const player = id => view?.players.find(entry => entry.player_id === id);
  const self = () => player(view?.you);
  const name = id => player(id)?.name || "Spectator";
  const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
  const active = () => view?.current_turn === view?.you && !!self() && view.phase !== "round_end" && !view.game_over;
  const help = window.obgCreateHelp(helpConfig);
  const explain = window.obgCreateExplain({
    gameId: "castles_of_burgundy", attribute: "data-burgundy-explain", explanations: explanations,
    root: () => panel, button: explainButton,
    bypass: ["#burgundyHintBtn", ".obg-hint-dialog", "#burgundyHelpBtn", "#burgundyExplainBtn", ".obg-help-dialog"]
  });
  const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
    gameId: "castles_of_burgundy",
    title: "💡 Hint",
    button: hintButton,
    className: "burgundy-hint-dialog",
    onOpen: () => { explain.exit(); help.close(); hideTip(); },
    render: (language) => hintMarkup(language),
  }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };
  function tip(label, description, className = "") {
    return `<span class="${className}" data-burgundy-tip="${esc(description)}" tabindex="0">${label}</span>`;
  }
  function button(label, command, description, className = "", disabled = false, attributes = "") {
    const key = `control-${++explanationIndex}`;
    explanations[key] = description;
    const pressed = ["die", "player", "tab", "buy-mode", "ship-good", "ship-depot"].includes(command)
      ? ` aria-pressed="${className.includes("is-selected")}"` : "";
    return `<button type="button" data-burgundy="${command}" data-focus-key="${esc(command + attributes)}" data-burgundy-explain="${key}" class="${className}"${disabled ? ` disabled data-burgundy-tip="${esc(description)}"` : ""}${pressed}${attributes}>${label}</button>`;
  }
  function resetSelection() {
    Object.assign(ui, {tile: null, cell: null, goods: null, depot: null, discard: null, shipDepots: [], shipGoods: []});
    hideTip();
  }
  function options(type) {
    return (view?.options || []).filter(option => option.action.type === type &&
      (!Object.hasOwn(option.action, "die") || option.action.die === ui.die));
  }
  function placementOptions(tileId) {
    return (view?.options || []).filter(option => option.action.type === "place" && option.action.tile === tileId);
  }
  function storageStatus(owner, tile) {
    const placements = placementOptions(tile.id);
    if (owner.player_id !== view.you) return {label: "Other estate", description: "You can only place tiles from your own storage."};
    if (view.game_over) return {label: "Game complete", description: "The game has ended. Stored tiles cannot be placed or scored."};
    if (view.phase === "round_end") return {label: "Round review", description: "Review this round and wait for everyone to choose Next Round before placing tiles."};
    if (!active()) return {label: "Wait for turn", description: "Place stored tiles during your own turn."};
    if (placements.length) {
      const currentDie = placements.some(option => !Object.hasOwn(option.action, "die") || option.action.die === ui.die);
      const alternate = placements.slice().sort((left, right) => left.workers - right.workers)[0];
      return {label: currentDie ? "" : `Die ${alternate.action.die + 1} ${dice[owner.dice[alternate.action.die] - 1]}`,
        description: currentDie ? "Select to place on a highlighted estate hex." : "Select to use another available die and highlight its legal estate hexes."};
    }
    if (view.pending) return {label: "Resolve bonus", description: `Resolve the current bonus first. ${effects[view.pending.kind] || ""}`};
    if (owner.used.every(Boolean)) return {label: "No dice left", description: "Taking and placing a tile are separate actions. Both dice are used, so wait until your next turn to place this tile."};
    const empty = owner.estate.filter(cell => cell.kind === tile.kind && !cell.tile);
    if (!empty.length) return {label: "Colour complete", description: "There are no empty estate hexes of this tile's colour."};
    const adjacent = empty.filter(cell => cell.neighbors.some(index => owner.estate[index].tile));
    if (!adjacent.length) return {label: "No adjacent hex", description: "This tile needs an empty hex of the same colour next to an already built tile. Expand your estate toward that colour first."};
    if (tile.kind === "building" && !owner.knowledge.includes(1) && adjacent.every(cell => owner.estate.some(existing =>
      existing.region === cell.region && existing.tile?.building === tile.building))) {
      return {label: "Duplicate building", description: "Every adjacent city already contains this building. Each city may contain only one of each building unless you have knowledge 1."};
    }
    return {label: "Need workers", description: "No unused die can reach a legal hex with your current workers. Match the hex's die value or gain workers to adjust a die."};
  }
  function selectionOptions() {
    if (view.pending?.kind === "ship") return options("ship_goods").filter(option => same(option.action.depots, ui.shipDepots) && same(option.action.goods, ui.shipGoods));
    return options(ui.mode).filter(({action}) =>
      (ui.mode === "sell" ? action.goods === ui.goods : action.tile === ui.tile) &&
      (ui.mode !== "place" || action.cell === ui.cell) &&
      (!Object.hasOwn(action, "discard") || action.discard === ui.discard));
  }
  function findTile(id) {
    return [...view.depots.flatMap(depot => depot.tiles), ...view.players.flatMap(entry => entry.storage)].find(tile => tile.id === id);
  }
  function tileMarkup(tile) {
    return `<span class="burgundy-tile-icon" aria-hidden="true">${esc(tile.emoji)}</span><span class="burgundy-tile-name">${esc(tile.name)}</span>`;
  }
  function goodsMarkup(goods) {
    return goods.map((count, index) => count ? tip(`${colours[index]} ${index + 1}<strong>×${count}</strong>`, `Goods type ${index + 1}: ${count} tiles.`, "burgundy-good") : "").join("") || '<span class="burgundy-muted">No goods</span>';
  }
  function renderPlayers() {
    return `<div class="burgundy-players">${view.turn_order.map(id => {
      const entry = player(id);
      return button(`<span class="burgundy-player-name">${entry.is_bot ? "🤖 " : ""}${esc(entry.name)}${id === view.you ? " · You" : ""}</span><strong>⭐ ${entry.score}</strong><small>🪙 ${entry.silver} · 👷 ${entry.workers} · ⛵ ${entry.ships}</small>`,
        "player", `${entry.name}: ${entry.score} points, ${entry.silver} silverlings, ${entry.workers} workers, ${entry.ships} ships. Inspect this estate.`,
        `burgundy-player ${id === view.current_turn ? "is-turn" : ""} ${id === ui.viewed ? "is-selected" : ""}`, false, attr("player", id));
    }).join("")}</div>`;
  }
  function renderConfirmation() {
    const selected = selectionOptions()[0];
    const tile = findTile(ui.tile);
    let text = tile ? `${tile.emoji} ${tile.name}` : "";
    const placementDie = ui.mode === "place" && !view.pending ? ` · Die ${ui.die + 1} ${dice[self().dice[ui.die] - 1]}` : "";
    if (ui.mode === "place" && tile && ui.cell === null) return `<p class="burgundy-selection-hint" role="status">${esc(text + placementDie)} · choose a highlighted hex</p>`;
    if (ui.mode === "sell") text = `${colours[ui.goods - 1]} Sell all type ${ui.goods} goods`;
    if (view.pending?.kind === "ship") text = `⛵ Collect from depot ${ui.shipDepots.join(" + ")}`;
    if (selected) text += selected.action.type === "buy" ? " · 2 🪙" : ` · ${selected.workers || 0} 👷`;
    if (selected?.action.type === "place") text += `${placementDie} · hex ${selected.action.cell + 1}`;
    const replacement = ["take", "buy"].includes(ui.mode) && tile && self()?.storage.length === 3
      ? `<div class="burgundy-replacement"><span>Storage full · replace one tile:</span><div class="burgundy-inline">${self().storage.map(stored => button(`${stored.emoji} ${esc(stored.name)}`, "discard", `Discard ${stored.name} to make room. This cannot be undone.`, ui.discard === stored.id ? "is-selected" : "", false, attr("tile", stored.id))).join("")}</div></div>` : "";
    return `<div class="burgundy-confirm" role="region" aria-label="Confirm selection"><p role="status">${esc(text)}</p>${tile ? `<small>${esc(tile.description)}</small>` : ""}${replacement}<div class="burgundy-inline">${button("Confirm", "confirm", "Submit this selection and pay the displayed cost.", "burgundy-primary", !selected)}${button("Cancel", "cancel", "Cancel this unsubmitted selection.")}</div></div>`;
  }
  function renderEstate() {
    const owner = player(ui.viewed) || self() || view.players[0];
    const ownEstate = owner.player_id === view.you;
    const available = ownEstate ? options("place").filter(option => option.action.tile === ui.tile) : [];
    const cells = owner.estate.map(cell => {
      const legal = available.some(option => option.action.cell === cell.id);
      const description = `Hex ${cell.id + 1} · ${kinds[cell.kind].join(" ")} · die ${cell.number}. ${cell.tile ? `${cell.tile.name}: ${cell.tile.description}` : "Place a matching tile adjacent to your built estate."}`;
      const label = cell.tile ? `<span>${esc(cell.tile.emoji)}</span><small>${cell.tile.kind === "animal" ? "×" + cell.tile.count : cell.tile.kind === "knowledge" ? "#" + cell.tile.number : "✓"}</small>` : `<span class="burgundy-hex-number">${dice[cell.number - 1]}</span>`;
      return `<div class="burgundy-hex-slot" style="left:${50 + (cell.q + cell.r / 2) * 13.75}%;top:${50 + cell.r * 12.5}%"${!legal ? ` data-burgundy-tip="${esc(description)}"` : ""}>${button(label, "cell", description,
        `burgundy-hex burgundy-${cell.kind} ${cell.tile ? "is-built" : ""} ${legal ? "is-legal" : ""} ${ui.cell === cell.id ? "is-selected" : ""}`, !legal, `${attr("cell", cell.id)} aria-label="${esc(description)}"`)}</div>`;
    }).join("");
    return `<section class="burgundy-estate-section"><div class="burgundy-section-heading"><h3>🏰 ${esc(owner.name)}’s estate</h3>${tip(`${owner.estate.filter(cell => cell.tile).length} / 37`, "Built hexes out of the 37 spaces on estate 1.")}</div>
      <div class="burgundy-map" data-burgundy-explain="estate" aria-label="Complete estate map"><div class="burgundy-estate">${cells}</div></div>
      ${active() && ownEstate && ui.mode === "place" && ui.tile ? renderConfirmation() : ""}
      <div class="burgundy-legend">${Object.entries(kinds).map(([kind, [icon, label]]) => tip(`${icon} ${label}`, `${label} (${icon}): this legend colour matches the estate hexes for this tile type.`, `burgundy-${kind}`)).join("")}</div>
      <div class="burgundy-supplies"><section><div class="burgundy-section-heading"><h3>Storage</h3><small>${owner.storage.length} / 3</small></div><div class="burgundy-storage">${[0, 1, 2].map(index => {
        const tile = owner.storage[index];
        if (!tile) return '<div class="burgundy-empty-slot">Empty</div>';
        const status = storageStatus(owner, tile);
        return button(`${tileMarkup(tile)}${status.label ? `<small class="burgundy-storage-status">${esc(status.label)}</small>` : ""}`, "storage", `${tile.name} (${tile.emoji}): ${tile.description} ${status.description}`, `burgundy-tile burgundy-${tile.kind} ${ui.tile === tile.id ? "is-selected" : ""}`, !ownEstate || !placementOptions(tile.id).length, attr("tile", tile.id));
      }).join("")}</div></section><section><div class="burgundy-section-heading"><h3>Goods</h3>${tip("3 types max", "Store up to three different goods types. Each type can hold any number of tiles.")}</div><div class="burgundy-goods">${ownEstate && active() ? owner.goods.map((count, index) => count ? button(`${colours[index]} ${index + 1} <b>×${count}</b>`, "sell", `Sell all ${count} type ${index + 1} goods. Normally gain 1 silverling and ${view.players.length * count} points. Knowledge may add bonuses.`, ui.mode === "sell" && ui.goods === index + 1 ? "is-selected" : "", !options("sell").some(option => option.action.goods === index + 1), attr("goods", index + 1)) : "").join("") || '<span class="burgundy-muted">No goods</span>' : goodsMarkup(owner.goods)}</div>${active() && ownEstate && ui.mode === "sell" && ui.goods ? renderConfirmation() : ""}</section></div>
      <details class="burgundy-details" data-detail="knowledge"><summary>📜 Knowledge (${owner.knowledge.length}) & progress</summary>${owner.knowledge.map(number => `<p><b>#${number}</b> ${esc(view.knowledge[number])}</p>`).join("") || '<p>No knowledge tiles yet.</p>'}<p>Sold: ${goodsMarkup(owner.sold)}</p><p>Colour bonuses: ${owner.bonus_tiles.map(bonus => `${kinds[bonus.kind][0]} +${bonus.points}`).join(" · ") || "None"}</p><p>Next order: ${view.next_order.map(id => esc(name(id))).join(" → ")}</p></details></section>`;
  }
  function renderShipGoods() {
    const available = [...new Set(ui.shipDepots.flatMap(id => view.depots[id].goods))].sort();
    return `<div class="burgundy-ship-choice"><p class="burgundy-hint">${self().knowledge.includes(5) ? "Choose one depot or two adjacent depots." : "Choose one depot."} Select goods to keep:</p><div class="burgundy-inline">${available.map(number => button(`${colours[number - 1]} ${number}`, "ship-good", `Collect every type ${number} goods tile from the selected depots. Keep at most three goods types.`, ui.shipGoods.includes(number) ? "is-selected" : "", false, attr("goods", number))).join("") || '<span class="burgundy-muted">No goods in this depot</span>'}</div>${renderConfirmation()}</div>`;
  }
  function renderDepots() {
    const ship = view.pending?.kind === "ship" && active();
    return `<section class="burgundy-market-section"><div class="burgundy-section-heading"><h3>Trading depots</h3>${tip(`White die ${dice[view.white_die - 1]}`, `The white die sends this round's arriving goods to depot ${view.white_die}. It is not an action die.`)}${self()?.knowledge.includes(6) && active() && !view.pending ? button("Buy · 2 🪙", "buy-mode", "Knowledge 6: toggle buying from numbered depots instead of using a die to take a tile.", ui.buyMode ? "is-selected" : "", !options("buy").length) : ""}</div>
      <div class="burgundy-depots">${[...view.depots.slice(1), view.depots[0]].map(depot => {
        const header = depot.id ? `${dice[depot.id - 1]} Depot ${depot.id}` : "🪙 Black depot · 2 🪙";
        const selected = ui.depot === depot.id && ui.tile && ["take", "buy"].includes(ui.mode);
        return `<section class="burgundy-depot ${depot.id === 0 ? "burgundy-black-depot" : ""} ${ui.shipDepots.includes(depot.id) ? "is-selected" : ""}"><div class="burgundy-depot-heading">${ship && depot.id ? button(header, "ship-depot", "Choose this depot's goods. Knowledge 5 permits two adjacent depots, including 1 and 6.", ui.shipDepots.includes(depot.id) ? "is-selected" : "", false, attr("depot", depot.id)) : `<h4>${header}</h4>`}</div>
        <div class="burgundy-depot-tiles">${depot.tiles.map(tile => {
          const type = depot.id === 0 || ui.buyMode ? "buy" : "take";
          const legal = !ship && options(type).some(option => option.action.tile === tile.id);
          return button(tileMarkup(tile), "tile", `${tile.name} (${tile.emoji}): ${tile.description} ${type === "buy" ? "Buy once per turn for 2 silverlings." : `Take using a die matching depot ${depot.id}, adjusted with workers if needed.`}`, `burgundy-tile burgundy-${tile.kind} ${ui.tile === tile.id ? "is-selected" : ""}`, !legal, `${attr("tile", tile.id)}${attr("depot", depot.id)}${attr("mode", type)}`);
        }).join("") || '<span class="burgundy-muted">Empty</span>'}</div>${selected ? renderConfirmation() : ""}${depot.id ? `<div class="burgundy-depot-goods">${depot.goods.map(number => tip(`${colours[number - 1]}<b>${number}</b>`, `Goods type ${number}. Collect using a ship.`, "burgundy-good")).join("") || '<small>No goods</small>'}</div>` : ""}${ship && ui.shipDepots.at(-1) === depot.id ? renderShipGoods() : ""}</section>`;
      }).join("")}</div></section>`;
  }
  function renderTurn() {
    const owner = self();
    if (!active()) return `<div class="burgundy-turn-bar"><strong>${view.game_over ? "🏆 Game complete" : view.phase === "round_end" ? "Round complete · review below" : `${owner ? "Waiting for" : "Spectating"} ${esc(name(view.current_turn))}`}</strong>${!view.game_over && view.phase !== "round_end" ? `<span class="burgundy-other-dice">${player(view.current_turn)?.dice.map((number, index) => tip(dice[number - 1], `Action die ${index + 1}: ${number}${player(view.current_turn).used[index] ? ", already used" : ", available"}.`, player(view.current_turn).used[index] ? "is-used" : "")).join(" ") || ""}</span>` : ""}</div>`;
    return `<div class="burgundy-turn-bar"><div class="burgundy-dice"><strong>Your turn</strong>${owner.dice.map((number, index) => button(dice[number - 1], "die", `Die ${index + 1}: ${number}. Workers adjust its value, with 1 adjacent to 6.`, `${ui.die === index ? "is-selected" : ""} ${owner.used[index] ? "is-used" : ""}`, owner.used[index] || !!view.pending, `${attr("die", index)} aria-label="Die ${index + 1}: ${number}"`)).join("")}</div><div class="burgundy-inline burgundy-turn-buttons">${button(`+${owner.knowledge.includes(14) ? 4 : 2} 👷`, "workers", "Workers (👷): spend the selected die to gain 2 workers, or 4 with knowledge 14. Knowledge 13 adds a silverling.", "", !options("workers").length)}${options("skip_bonus").length ? button("Skip Bonus", "skip", "Decline this optional building effect and resume your turn.") : ""}${button("End Turn", "end", "Finish after using both dice and resolving bonuses. You can buy a tile before ending.", "", !options("end_turn").length)}</div></div>${view.pending ? `<p class="burgundy-bonus" role="status">${esc(effects[view.pending.kind])}</p>` : ""}`;
  }
  function renderReview() {
    if (view.game_over) return `<section class="burgundy-review-section"><h3>🏆 ${view.winner.map(id => esc(name(id))).join(", ")}</h3>${Object.entries(view.final_scores).map(([id, score]) => `<div class="burgundy-final"><strong>${esc(name(id))} · ⭐ ${score.total}</strong><p>Play ${score.during_game} · Goods ${score.goods} · 🪙 ${score.silver} · 👷 ${score.workers} · 📜 ${score.knowledge}</p>${Object.keys(score.knowledge_details).length ? `<small>${Object.entries(score.knowledge_details).map(([number, points]) => `#${number}: ${points}`).join(" · ")}</small>` : ""}</div>`).join("")}</section>`;
    if (view.phase !== "round_end") return "";
    return `<section class="burgundy-review-section"><div class="burgundy-section-heading"><h3>Round complete</h3><span>${view.ready.length} / ${view.players.length} ready</span></div>${view.players.map(owner => `<div class="burgundy-review ${owner.player_id === view.you ? "is-you" : ""}"><span>${esc(owner.name)}${owner.player_id === view.you ? " · You" : ""} ${view.ready.includes(owner.player_id) ? "✓" : ""}</span><b>⭐ +${view.review.delta[owner.player_id].score}</b>${view.review.income[owner.player_id] ? `<small>Income: 🪙 +${view.review.income[owner.player_id].silver} · 👷 +${view.review.income[owner.player_id].workers}</small>` : ""}</div>`).join("")}${button("Next Round", "next", "Continue only after every player has reviewed this round and confirmed readiness.", "burgundy-primary", !options("next_round").length)}</section>`;
  }
  function render() {
    if (!view) return;
    const focused = document.activeElement?.dataset.focusKey;
    const opened = [...content.querySelectorAll("details[open]")].map(details => details.dataset.detail);
    const logScroll = content.querySelector(".burgundy-log")?.scrollTop || 0;
    Object.keys(explanations).filter(key => key.startsWith("control-")).forEach(key => delete explanations[key]);
    explanationIndex = 0;
    phaseLabel.innerHTML = `<strong>Phase ${"ABCDE"[view.stage - 1]} <span>· Round ${view.round} / 5</span></strong>${tip(`Region bonus +${12 - view.stage * 2} ⭐`, "Extra points for completing a region in this phase, in addition to its size bonus.")}`;
    content.innerHTML = `${renderPlayers()}${renderTurn()}<nav class="burgundy-mobile-tabs" aria-label="Game panels">${button("🏰 Estate", "tab", "Show the selected estate, storage and goods.", ui.tab !== "depots" ? "is-selected" : "", false, attr("tab", "estate"))}${button("⛵ Depots", "tab", "Show shared tile and goods depots.", ui.tab === "depots" ? "is-selected" : "", false, attr("tab", "depots"))}</nav>${renderReview()}<div class="burgundy-layout">${renderEstate()}${renderDepots()}</div><footer class="burgundy-footer"><div class="burgundy-bonuses">${Object.entries(view.bonuses).map(([kind, ids]) => tip(`${kinds[kind][0]} ${ids.length}/2`, `${kinds[kind][1]} colour bonus: ${ids.length} of two claims taken.`)).join("")}${tip(`Next goods: ${view.round_goods.map(number => `${colours[number - 1]}${number}`).join(" ") || "Phase end"}`, "Remaining public goods arriving in this phase.", "burgundy-next-goods")}</div><details class="burgundy-details" data-detail="log"><summary>Log · recent actions</summary><div class="burgundy-log">${view.log.slice().reverse().map(text => `<p>${esc(text)}</p>`).join("")}</div></details></footer>`;
    panel.dataset.mobileTab = ui.tab || "estate";
    opened.forEach(key => content.querySelector(`details[data-detail="${key}"]`)?.setAttribute("open", ""));
    const log = content.querySelector(".burgundy-log");
    if (log) log.scrollTop = logScroll;
    if (focused) [...content.querySelectorAll("[data-focus-key]")].find(element => element.dataset.focusKey === focused)?.focus({preventScroll: true});
    explain.refresh();
    hintWidget.refresh();
  }
  function hintMarkup(language) {
    const hints = window.getBurgundyHints(view, language);
    const text = (zh, en) => language === "zh" ? zh : en;
    const priorities = [text("优先考虑", "First choice"), text("其次考虑", "Next choice"), text("备选行动", "Alternative")];
    return `<p class="burgundy-hint-summary" role="status">${esc(hints.summary)}</p>${hints.available.length ? `<p class="burgundy-hint-available"><strong>${text("现在可以", "Available now")}</strong> · ${hints.available.map(esc).join(" · ")}</p>` : ""}<ol class="burgundy-hint-list">${hints.items.map((item, index) => `<li><span class="burgundy-hint-priority">${index + 1} · ${priorities[Math.min(index, 2)]}</span><h3>${esc(item.title)}</h3><p class="burgundy-hint-reason">${esc(item.reason)}</p>${item.cost ? `<p class="burgundy-hint-cost">${esc(item.cost)}</p>` : ""}${item.warnings.map(warning => `<p class="burgundy-hint-warning">${esc(warning)}</p>`).join("")}</li>`).join("")}</ol>`;
  }
  hintButton.addEventListener("click", () => hintWidget.open());
  function submit(option) {
    if (!option) return;
    sendAction(option.action);
    resetSelection();
  }
  helpButton.addEventListener("click", () => {
    explain.exit(); hintWidget.close(); hideTip();
    const knowledgeTable = language => {
      const text = (zh, en) => language === "zh" ? zh : en;
      const entries = Object.entries(window.getBurgundyKnowledge(language));
      return `<p>${text("知识(📜)放进领地后生效。1–14 改变行动或收入，15–26 在终局额外加分，可以同时拥有多个奖励。", "Knowledge (📜) takes effect when placed on your estate. Tiles 1–14 change actions or income, while 15–26 add end-game points. Different bonuses can apply together.")}</p>${[[1, 14, text("能力与收入", "Abilities and income")], [15, 26, text("终局奖励", "End-game bonuses")]].map(([first, last, label]) => `<h3>${label}</h3><table><thead><tr><th>${text("板块", "Tile")}</th><th>${text("效果", "Effect")}</th></tr></thead><tbody>${entries.filter(([number]) => Number(number) >= first && Number(number) <= last).map(([number, description]) => `<tr><th scope="row">${text("知识", "Knowledge")} ${number}</th><td>${esc(description)}</td></tr>`).join("")}</tbody></table>`).join("")}`;
    };
    helpConfig.sections.find(section => section.id === "knowledge").html = {
      zh: knowledgeTable("zh"), en: knowledgeTable("en")
    };
    help.open();
  });
  explainButton.addEventListener("click", () => { hideTip(); explain.toggle(); });
  panel.addEventListener("click", event => {
    if (event.target.closest(".obg-hint-dialog")) return;
    if (performance.now() < suppressClickUntil) { event.preventDefault(); return; }
    const target = event.target.closest("button[data-burgundy]");
    if (!target) {
      if (!event.target.closest("button, summary, details, [data-burgundy-tip]")) { resetSelection(); render(); }
      return;
    }
    if (target.disabled) return;
    const command = target.dataset.burgundy;
    if (command === "player") { resetSelection(); ui.viewed = target.dataset.player; ui.tab = "estate"; }
    else if (command === "tab") ui.tab = target.dataset.tab;
    else if (command === "die") { resetSelection(); ui.die = Number(target.dataset.die); }
    else if (command === "buy-mode") { resetSelection(); ui.buyMode = !ui.buyMode; }
    else if (command === "tile") { resetSelection(); Object.assign(ui, {tile: target.dataset.tile, depot: Number(target.dataset.depot), mode: target.dataset.mode}); }
    else if (command === "storage") {
      const placements = placementOptions(target.dataset.tile);
      const selected = placements.find(option => !Object.hasOwn(option.action, "die") || option.action.die === ui.die) ||
        placements.slice().sort((left, right) => left.workers - right.workers)[0];
      if (!selected) return;
      resetSelection();
      Object.assign(ui, {tile: target.dataset.tile, mode: "place", viewed: view.you, tab: "estate"});
      if (Object.hasOwn(selected.action, "die")) ui.die = selected.action.die;
    }
    else if (command === "cell") ui.cell = Number(target.dataset.cell);
    else if (command === "discard") ui.discard = target.dataset.tile;
    else if (command === "sell") { resetSelection(); ui.mode = "sell"; ui.goods = Number(target.dataset.goods); }
    else if (command === "cancel") resetSelection();
    else if (command === "ship-depot") {
      const depot = Number(target.dataset.depot);
      if (ui.shipDepots.includes(depot)) ui.shipDepots = ui.shipDepots.filter(id => id !== depot);
      else if (self().knowledge.includes(5) && ui.shipDepots.length === 1 && [1, 5].includes(Math.abs(depot - ui.shipDepots[0]))) ui.shipDepots.push(depot);
      else ui.shipDepots = [depot];
      ui.shipDepots.sort((left, right) => left - right);
      const possible = options("ship_goods").filter(option => same(option.action.depots, ui.shipDepots));
      ui.shipGoods = possible.length === 1 ? possible[0].action.goods.slice() : [...new Set(ui.shipDepots.flatMap(id => view.depots[id].goods))].filter(number => self().goods[number - 1]).sort();
    } else if (command === "ship-good") {
      const number = Number(target.dataset.goods);
      if (!self().goods[number - 1]) ui.shipGoods = ui.shipGoods.includes(number) ? ui.shipGoods.filter(good => good !== number) : [...ui.shipGoods, number].sort();
    } else if (command === "confirm") { submit(selectionOptions()[0]); return; }
    else if (["workers", "end", "skip", "next"].includes(command)) { submit(options({workers: "workers", end: "end_turn", skip: "skip_bonus", next: "next_round"}[command])[0]); return; }
    hideTip(); render();
  });
  function hideTip() { clearTimeout(tooltipTimer); tooltip.hidden = true; }
  function showTip(target) {
    if (explain.isActive() || !target || target.closest("button:not(:disabled)")) return;
    clearTimeout(tooltipTimer);
    tooltip.textContent = target.dataset.burgundyTip;
    tooltip.hidden = false;
    const bounds = target.getBoundingClientRect();
    const box = tooltip.getBoundingClientRect();
    tooltip.style.left = `${Math.max(8, Math.min(innerWidth - box.width - 8, bounds.left + bounds.width / 2 - box.width / 2))}px`;
    tooltip.style.top = `${Math.max(8, Math.min(innerHeight - box.height - 8, bounds.bottom + 8))}px`;
    tooltipTimer = setTimeout(hideTip, 3000);
  }
  panel.addEventListener("pointerover", event => { if (event.pointerType === "mouse") showTip(event.target.closest("[data-burgundy-tip]")); });
  panel.addEventListener("pointerout", hideTip);
  panel.addEventListener("focusin", event => showTip(event.target.closest("[data-burgundy-tip]")));
  panel.addEventListener("focusout", hideTip);
  panel.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0 || explain.isActive()) return;
    gesture = {id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, tip: event.target.closest("[data-burgundy-tip]")};
  });
  document.addEventListener("pointermove", event => {
    if (!gesture || gesture.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 9) { gesture.moved = true; hideTip(); }
  });
  function endGesture(event) {
    if (!gesture || gesture.id !== event.pointerId) return;
    const previous = gesture;
    gesture = null;
    if (previous.moved || event.type !== "pointerup") { suppressClickUntil = performance.now() + 400; return; }
    if (event.pointerType !== "mouse") showTip(previous.tip);
  }
  document.addEventListener("pointerup", endGesture);
  document.addEventListener("pointercancel", endGesture);
  document.addEventListener("keydown", event => {
    if (panel.classList.contains("hidden")) return;
    if (event.key === "Escape") { hideTip(); if (!document.querySelector("dialog[open]")) { explain.exit(); resetSelection(); render(); } }
  });
  window.addEventListener("resize", hideTip);
  window.renderBurgundyGameState = payload => {
    const oldStored = self()?.storage.length || 0;
    view = payload.view || payload.state || payload;
    resetSelection();
    const owner = self();
    ui.die = owner ? owner.used.findIndex(used => !used) : null;
    if (!player(ui.viewed)) ui.viewed = view.you || view.players[0].player_id;
    ui.mode = "take";
    ui.buyMode = false;
    if (owner && owner.storage.length > oldStored) { ui.tab = "estate"; ui.viewed = view.you; }
    if (view.pending && active()) {
      ui.tab = ["ship", "workshop", "church", "market"].includes(view.pending.kind) ? "depots" : "estate";
      ui.viewed = view.you;
    }
    render();
  };
  window.showBurgundyHeaderActions = visible => {
    document.getElementById("burgundyHeaderActions").style.display = visible ? "flex" : "none";
    if (!visible) { explain.exit(); help.close(); hintWidget.close(); hideTip(); }
  };
  window.clearBurgundyState = () => { view = null; ui = {}; explain.exit(); help.close(); hintWidget.close(); hideTip(); content.replaceChildren(); phaseLabel.replaceChildren(); };
  if (typeof currentRoomState !== "undefined" && currentRoomState?.game_type === "castles_of_burgundy" && typeof lastGameStatePayload !== "undefined" && lastGameStatePayload) window.renderBurgundyGameState(lastGameStatePayload);
})();
