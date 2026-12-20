(function () {
  'use strict';

  const GAME_ID = 'pergola';
  const ATTRIBUTE = 'data-pergola-explain';
  const INSECTS = ['bee', 'ladybug', 'butterfly'];
  const LANTERNS = ['water', 'insect', 'action', 'frog'];
  const HOLLIES = ['yellow', 'red', 'blue'];
  const INSECT_ICON = { bee: '🐝', ladybug: '🐞', butterfly: '🦋' };
  const LANTERN_BADGE = { water: '💧', insect: '🦋', action: '⚡', frog: '🐸' };
  const ACTION_ICON = { flutter: '🦋', bird: '🐦', water: '💧', frog: '🐸' };
  const PLAYER_COLORS = ['#2f7fb8', '#c9504d', '#5aa469', '#a67835'];
  const LEAF_COLORS = { red: '#d9534f', orange: '#f0933a', magenta: '#c9509b', green: '#5aa469', yellow: '#e8c53a' };
  const CATEGORIES = [
    ['hollyhocks', '蜀葵', 'Hollyhocks'],
    ['butterflies', '蝴蝶', 'Butterflies'],
    ['magnolia', '木兰', 'Magnolia'],
    ['ladybugs', '瓢虫', 'Ladybugs'],
    ['buttercups', '毛茛', 'Buttercups'],
    ['bees', '蜜蜂', 'Bees'],
    ['lavender', '薰衣草', 'Lavender'],
    ['dragonflies', '蜻蜓', 'Dragonflies'],
    ['honey_pots', '蜜罐', 'Honey pots'],
    ['cascade', '瀑布加成', 'Cascade bonuses'],
    ['leaves', '叶片颜色', 'Leaf colors'],
    ['total', '总分', 'Total'],
  ];
  const CHALLENGES = [
    { id: 1, zh: '每层木兰都有瓢虫', en: 'A ladybug on each magnolia level', przemek: 102, golab: 100 },
    { id: 2, zh: '使用 4 盏灯笼', en: 'Use 4 lanterns', przemek: 99, golab: 103 },
    { id: 3, zh: '三种昆虫各 4 只', en: '4 of each insect', przemek: 102, golab: 102 },
    { id: 4, zh: '瀑布加成 5 分', en: '5 points from a cascade bonus', przemek: 104, golab: 105 },
    { id: 5, zh: '一个蜜罐 5 分', en: '5 points for one honey pot', przemek: 106, golab: 102 },
    { id: 6, zh: '4 朵花满员', en: '4 flowers full of bees', przemek: 107, golab: 103 },
    { id: 7, zh: '2 只 3 分蝴蝶', en: '2 butterflies worth 3 points', przemek: 105, golab: 106 },
    { id: 8, zh: '5 色叶片各 1 片', en: 'All 5 leaf colors', przemek: 98, golab: 101 },
    { id: 9, zh: '4 只蜻蜓', en: '4 dragonflies', przemek: 101, golab: 101 },
    { id: 10, zh: '自由局', en: 'Free game', przemek: 105, golab: 104 },
  ];

  const svg = (body) => `<svg class='pergola-svg' viewBox='0 0 40 40' aria-hidden='true' focusable='false'>${body}</svg>`;

  function petals(color, center, count, ring) {
    let out = '';
    for (let i = 0; i < count; i += 1) {
      out += `<ellipse cx='20' cy='10.5' rx='6' ry='8.5' fill='${color}' transform='rotate(${(360 / count) * i} 20 20)'/>`;
    }
    if (ring) out += `<circle cx='20' cy='20' r='5.2' fill='none' stroke='${ring}' stroke-width='1'/>`;
    return `${out}<circle cx='20' cy='20' r='5.2' fill='${center}'/>`;
  }

  const PLANT_SVG = {
    holly_yellow: () => svg(petals('#f4c542', '#9c6b16', 5)),
    holly_red: () => svg(petals('#e0564e', '#7c1d18', 5)),
    holly_blue: () => svg(petals('#5c90da', '#223f7c', 5)),
    mag_single: () => svg(petals('#fff1f4', '#e2b04a', 6, '#d99aa8')),
    mag_double: () => svg(petals('#ffe3ea', '#e2b04a', 8)),
    bc_small: () => svg(petals('#9c6ad8', '#f3d46b', 5)),
    bc_large: () => svg(petals('#4a86c8', '#f3d46b', 6)),
    lav_leaf: () => svg('<path d=\'M20 4c8 6 9 20 0 32-9-12-8-26 0-32z\' fill=\'#6aa86b\' stroke=\'#3f7a48\' stroke-width=\'1.4\'/><path d=\'M20 9v24\' stroke=\'#3f7a48\' stroke-width=\'1.2\'/>'),
    lavender_flower: () => svg(`<path d='M20 38V12' stroke='#4f8a57' stroke-width='2.2' stroke-linecap='round'/>${[10, 16, 22, 28].map((y) => `<ellipse cx='20' cy='${y}' rx='6' ry='4' fill='#8a63d2'/>`).join('')}`),
  };

  const TOOL_SVG = {
    shovel: svg('<rect x=\'18\' y=\'3\' width=\'4\' height=\'19\' rx=\'2\' fill=\'#a8743f\'/><path d=\'M12 21h16v8a8 8 0 0 1-16 0z\' fill=\'#aab6c2\' stroke=\'#5d6b78\' stroke-width=\'1.4\'/>'),
    rake: svg('<rect x=\'18\' y=\'3\' width=\'4\' height=\'21\' rx=\'2\' fill=\'#a8743f\'/><rect x=\'8\' y=\'23\' width=\'24\' height=\'4\' rx=\'1.5\' fill=\'#aab6c2\'/><path d=\'M10 27v9M16 27v9M24 27v9M30 27v9\' stroke=\'#5d6b78\' stroke-width=\'2.2\' stroke-linecap=\'round\'/>'),
    trowel: svg('<rect x=\'18\' y=\'4\' width=\'4\' height=\'11\' rx=\'2\' fill=\'#a8743f\'/><path d=\'M20 15c7 2 9 10 0 21-9-11-7-19 0-21z\' fill=\'#aab6c2\' stroke=\'#5d6b78\' stroke-width=\'1.4\'/>'),
    hoe: svg('<rect x=\'18\' y=\'3\' width=\'4\' height=\'26\' rx=\'2\' fill=\'#a8743f\'/><path d=\'M21 25h13v6H21z\' fill=\'#aab6c2\' stroke=\'#5d6b78\' stroke-width=\'1.4\'/>'),
  };

  function dragonflySvg(size) {
    const scale = { small: 0.6, medium: 0.8, large: 1 }[size] || 1;
    return svg(`<g transform='translate(20 20) scale(${scale}) translate(-20 -20)'>`
      + '<ellipse cx=\'20\' cy=\'23\' rx=\'2.6\' ry=\'13\' fill=\'#2f7fb8\'/><circle cx=\'20\' cy=\'9\' r=\'3.4\' fill=\'#1f5f8b\'/>'
      + '<ellipse cx=\'9\' cy=\'15\' rx=\'10\' ry=\'3.6\' fill=\'#bfe6ff\' stroke=\'#6fb1de\' stroke-width=\'0.8\' transform=\'rotate(-18 9 15)\'/>'
      + '<ellipse cx=\'31\' cy=\'15\' rx=\'10\' ry=\'3.6\' fill=\'#bfe6ff\' stroke=\'#6fb1de\' stroke-width=\'0.8\' transform=\'rotate(18 31 15)\'/>'
      + '<ellipse cx=\'10\' cy=\'23\' rx=\'8\' ry=\'3\' fill=\'#d9f1ff\' stroke=\'#6fb1de\' stroke-width=\'0.8\' transform=\'rotate(14 10 23)\'/>'
      + '<ellipse cx=\'30\' cy=\'23\' rx=\'8\' ry=\'3\' fill=\'#d9f1ff\' stroke=\'#6fb1de\' stroke-width=\'0.8\' transform=\'rotate(-14 30 23)\'/>'
      + '</g>');
  }

  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: '闲庭花语', en: 'Pergola' },
    basic: {
      win: {
        zh: '15 轮后花园得分最高的人获胜，同分共享胜利。',
        en: 'After 15 rounds the richest garden wins. Tied players share the win.',
      },
      turn: {
        zh: '拿一把工具，把上面的两件东西放进花园，再执行这一格对应的行动。',
        en: 'Take a tool, place its two components in your garden, then perform the action shown above that tool.',
      },
      key: {
        zh: '植物越多，昆虫能停的位置越多。先想好昆虫停在哪里，再决定拿哪把工具。',
        en: 'More plants mean more landing spots. Decide where insects should sit before you pick a tool.',
      },
    },
    sections: [
      { id: 'turn', label: { zh: '回合', en: 'Turn' }, html: {
        zh: `<p>游戏共 15 轮，每轮每位玩家各行动一次。轮到你时按下面四步做。</p>
<ol class='pergola-help-steps'>
<li>在行动板上拿一把工具。四格从左到右对应昆虫飞舞 (🦋)、飞鸟 (🐦)、水滴 (💧)、青蛙跳 (🐸)。拿走后左边的工具向右补位，新工具出现在最左边。</li>
<li>把工具上的两件东西放进花园。植物直接种下，灯笼 (🏮) 收起来以后用，昆虫放到对应植物上，没地方就放进飞舞区。</li>
<li>执行这一格对应的行动，做完点 End Action。飞舞行动可以只挪 0、1 或 2 只昆虫。</li>
<li>回合结束前可以点灯笼、填蜜罐 (🍯)，然后点 End Turn。</li>
</ol>
<figure class='pergola-help-figure'><img src='/static/games/pergola_help_turn.png?v=2' alt='Turn flow on a phone' loading='lazy'><figcaption>1 在行动板上拿一把工具 2 两件组件进入待放置 3 选好落点放下去</figcaption></figure>
<figure class='pergola-help-figure'><img src='/static/games/pergola_help_action.png?v=2' alt='Action step on a phone' loading='lazy'><figcaption>1 执行这一格对应的行动 2 做完点 End Action 3 回合结束前点灯笼、填蜜罐</figcaption></figure>
<p>每轮结束后游戏会暂停，所有人按 Next Round 才继续。终局会列出每个人的分项，所有人确认后才能 Play Again。</p>`,
        en: `<p>The game lasts 15 rounds and everyone takes one turn per round. On your turn follow these four steps.</p>
<ol class='pergola-help-steps'>
<li>Take one tool from the action board. From left to right the four spaces show insect flutter (🦋), bird flight (🐦), water drip (💧) and frog jump (🐸). Tools to the left slide right to close the gap, and a new tool appears on the far left.</li>
<li>Place the tool's two components in your garden. Plants go straight in, lanterns (🏮) are kept for later, and insects land on matching plants or wait in the flying area.</li>
<li>Perform the action above that space, then press End Action. A flutter may move 0, 1 or 2 insects.</li>
<li>Before you finish you may light lanterns and fill honey pots (🍯), then press End Turn.</li>
</ol>
<figure class='pergola-help-figure'><img src='/static/games/pergola_help_turn.png?v=2' alt='Turn flow on a phone' loading='lazy'><figcaption>1 Take a tool from the action board 2 Its two components wait in To place 3 Pick a spot for each</figcaption></figure>
<figure class='pergola-help-figure'><img src='/static/games/pergola_help_action.png?v=2' alt='Action step on a phone' loading='lazy'><figcaption>1 Perform the action of that space 2 Press End Action when done 3 Light lanterns and fill pots before the turn ends</figcaption></figure>
<p>Play pauses after every round until everyone presses Next Round. The final screen lists every score line and everyone must confirm before Play Again.</p>`,
      } },
      { id: 'plants', label: { zh: '植物', en: 'Plants' }, html: {
        zh: `<p>四种植物各有自己的得分方式。种得越多，后面的昆虫越值钱。</p>
<table class='pergola-help-table'><caption>植物与得分</caption><thead><tr><th scope='col'>植物</th><th scope='col'>怎么得分</th></tr></thead><tbody>
<tr><th scope='row'>蜀葵</th><td>黄、红、蓝三列分开种。把三列数量从多到少排好，三种颜色都有的那几朵每朵 6 分，只在两种颜色里成对的那几朵每朵 3 分，多出来落单的每朵 1 分。三列越接近，总分越高。</td></tr>
<tr><th scope='row'>木兰</th><td>第一棵从地面长出，之后的种在花苞上，一层比一层高。高度 1 到 3 层每棵 1 分，第 4 层 2 分，第 5 层及以上 3 分。</td></tr>
<tr><th scope='row'>毛茛</th><td>小毛茛（紫）和大毛茛（蓝）分开种。每配成一小一大的一对得 3 分。</td></tr>
<tr><th scope='row'>薰衣草</th><td>每片叶子 2 分。每凑满两片叶子，就选一朵薰衣草花或一只小蜻蜓。</td></tr>
</tbody></table>
<figure class='pergola-help-figure'><img src='/static/games/pergola_help_garden.png?v=2' alt='Garden overview on a phone' loading='lazy'><figcaption>1 蜀葵 2 木兰 3 毛茛 4 薰衣草 5 飞舞区 6 瀑布</figcaption></figure>`,
        en: `<p>Each of the four plants scores in its own way. More plants make later insects worth more.</p>
<table class='pergola-help-table'><caption>Plants and points</caption><thead><tr><th scope='col'>Plant</th><th scope='col'>How it scores</th></tr></thead><tbody>
<tr><th scope='row'>Hollyhock</th><td>Grow yellow, red and blue columns. Sort the three counts from high to low. Flowers matched in all three colors score 6 each, the group matched in only two colors scores 3 each, and unmatched extras score 1 each. The closer the columns, the higher the score.</td></tr>
<tr><th scope='row'>Magnolia</th><td>The first piece grows from the ground and later pieces sit on buds, each one level higher. Levels 1 to 3 score 1, level 4 scores 2, level 5 and above score 3.</td></tr>
<tr><th scope='row'>Buttercup</th><td>Small (purple) and large (blue) buttercups grow in separate rows. Every small-plus-large pair scores 3.</td></tr>
<tr><th scope='row'>Lavender</th><td>Each leaf scores 2. Every two leaves bring either a lavender flower or a small dragonfly.</td></tr>
</tbody></table>
<figure class='pergola-help-figure'><img src='/static/games/pergola_help_garden.png?v=2' alt='Garden overview on a phone' loading='lazy'><figcaption>1 Hollyhocks 2 Magnolia 3 Buttercups 4 Lavender 5 Flying area 6 Cascade</figcaption></figure>`,
      } },
      { id: 'insects', label: { zh: '昆虫', en: 'Insects' }, html: {
        zh: `<p>蝴蝶 (🦋) 停在蜀葵上，瓢虫 (🐞) 停在木兰上，蜜蜂 (🐝) 停在毛茛和薰衣草花上。没地方停的昆虫先放进飞舞区，以后用飞舞行动挪上去。</p>
<table class='pergola-help-table'><caption>昆虫与得分</caption><thead><tr><th scope='col'>昆虫</th><th scope='col'>怎么得分</th></tr></thead><tbody>
<tr><th scope='row'>蝴蝶</th><td>按所在蜀葵的高度算。第 1 层 1 分，第 2、3 层 2 分，第 4 层及以上 3 分。</td></tr>
<tr><th scope='row'>瓢虫</th><td>按同一层木兰上的瓢虫总数算。1 只每只 1 分，2 只每只 2 分，3 只及以上每只 3 分。</td></tr>
<tr><th scope='row'>蜜蜂</th><td>只给满员的花计分。小毛茛 1 只蜂得 2 分，大毛茛 2 只蜂得 4 分，薰衣草花 3 只蜂得 8 分。</td></tr>
<tr><th scope='row'>蜻蜓</th><td>小蜻蜓 1 分，中蜻蜓 3 分，大蜻蜓 5 分。蜻蜓不能被飞舞行动移动。</td></tr>
</tbody></table>`,
        en: `<p>Butterflies (🦋) sit on hollyhocks, ladybugs (🐞) on magnolias, bees (🐝) on buttercups and lavender flowers. An insect with no free spot waits in the flying area until a flutter moves it.</p>
<table class='pergola-help-table'><caption>Insects and points</caption><thead><tr><th scope='col'>Insect</th><th scope='col'>How it scores</th></tr></thead><tbody>
<tr><th scope='row'>Butterfly</th><td>Scored by the height of its hollyhock. Level 1 scores 1, levels 2 and 3 score 2, level 4 and above score 3.</td></tr>
<tr><th scope='row'>Ladybug</th><td>Scored by how many ladybugs share its magnolia level. One scores 1, two score 2 each, three or more score 3 each.</td></tr>
<tr><th scope='row'>Bee</th><td>Only full flowers score. A small buttercup with 1 bee scores 2, a large buttercup with 2 bees scores 4, a lavender flower with 3 bees scores 8.</td></tr>
<tr><th scope='row'>Dragonfly</th><td>Small scores 1, medium 3, large 5. Dragonflies cannot be moved by a flutter.</td></tr>
</tbody></table>`,
      } },
      { id: 'actions', label: { zh: '行动', en: 'Actions' }, html: {
        zh: `<p>每把工具上方的格子决定你这回合要做哪个行动。</p>
<ul>
<li><strong>昆虫飞舞</strong>：把最多 2 只昆虫从植物或飞舞区挪到有空位的同类植物上。可以只挪 1 只或不动。</li>
<li><strong>飞鸟</strong>：从三堆叶片的任意一堆抽 1 片，立刻拿到叶片上的昆虫。带飞舞标记的叶片还能再挪 1 只昆虫。叶片每种颜色 1 分。</li>
<li><strong>水滴</strong>：在瀑布上把一滴水往下移一格，拿到落点的昆虫。到底部时任选 1 只昆虫，再挑 1 块加成板。加成板每人最多 2 块且不能重复。</li>
<li><strong>青蛙跳</strong>：跳到相邻的睡莲。昆虫睡莲给对应的昆虫。蜻蜓睡莲要求花园里至少有 4 株对应植物（蜀葵、木兰、毛茛按株数算，薰衣草按叶子数算），满足后从堆顶拿 1 只蜻蜓。同一种要求整局只能用一次。</li>
</ul>
<p><strong>四种灯笼 (🏮)</strong>：行动灯笼 (⚡) 让你在拿工具时改做另一个行动。水滴灯笼 (💧) 和青蛙灯笼 (🐸) 在对应行动结束后再执行一次。昆虫灯笼 (🦋) 在你拿到昆虫时再拿 1 只同类。</p>`,
        en: `<p>The space above your tool decides which action you perform this turn.</p>
<ul>
<li><strong>Insect flutter</strong>: move up to 2 insects from plants or the flying area onto matching plants with a free spot. You may move one or none.</li>
<li><strong>Bird flight</strong>: draw 1 leaf from any of the three piles and take its insect at once. A leaf with the flutter mark also lets you move 1 insect. Each leaf color scores 1.</li>
<li><strong>Water drip</strong>: move one drop one step down the cascade and take the insect on that spot. At the bottom you choose any insect and one bonus tile. Each player may hold at most 2 different bonus tiles.</li>
<li><strong>Frog jump</strong>: hop to an adjacent lily. Insect lilies give that insect. Dragonfly lilies need at least 4 matching plants (lavender counts leaves), then give the top dragonfly of the stack. Each requirement works only once per game.</li>
</ul>
<p><strong>The four lanterns (🏮)</strong>: an action lantern (⚡) lets you perform a different action when you take a tool. Water (💧) and frog (🐸) lanterns repeat those actions after they finish. An insect lantern (🦋) gives one more insect of the same kind when you gain one.</p>`,
      } },
      { id: 'score', label: { zh: '计分', en: 'Scoring' }, html: {
        zh: `<p>总分由植物分、昆虫分和下面几项相加。飞舞区里的昆虫不算植物分，但算进蜜罐和瀑布加成。</p>
<table class='pergola-help-table'><caption>蜜罐、加成和叶片</caption><thead><tr><th scope='col'>项目</th><th scope='col'>怎么得分</th></tr></thead><tbody>
<tr><th scope='row'>蜜罐</th><td>毛茛上的蜜蜂达到 4、7、9 只时可以依次填 1 个蜜罐 (🍯)，最多 3 个。蝴蝶罐每只蝴蝶 1 分，瓢虫罐每只瓢虫 1 分，叶片罐每 2 片叶 1 分，灯笼罐每盏灯笼 1 分（用过的也算）。</td></tr>
<tr><th scope='row'>瀑布加成</th><td>昆虫组按三种昆虫里最少的数量计分，每只 1 分。蜻蜓加成每只蜻蜓 1 分。蜜罐加成每个已填的蜜罐 2 分。</td></tr>
<tr><th scope='row'>叶片</th><td>每收集到一种颜色的叶片得 1 分，共 5 种颜色。</td></tr>
</tbody></table>
<figure class='pergola-help-figure'><img src='/static/games/pergola_help_end.png?v=2' alt='Final scoring panel on a phone' loading='lazy'><figcaption>1 逐项总分表 2 每个人的明细 3 所有人确认后出现 Play Again</figcaption></figure>
<p>平局时共享胜利。终局面板会逐项列出每个人的得分。</p>`,
        en: `<p>Your total adds plant points, insect points and the items below. Insects in the flying area score no plant points, but they count for honey pots and cascade bonuses.</p>
<table class='pergola-help-table'><caption>Pots, bonuses and leaves</caption><thead><tr><th scope='col'>Item</th><th scope='col'>How it scores</th></tr></thead><tbody>
<tr><th scope='row'>Honey pots</th><td>With 4, 7 and 9 bees on your buttercups you may fill one honey pot (🍯) each time, up to 3 pots. The butterfly pot scores 1 per butterfly, the ladybug pot 1 per ladybug, the leaves pot 1 per 2 leaves, the lantern pot 1 per lantern (used ones count).</td></tr>
<tr><th scope='row'>Cascade bonuses</th><td>Insect sets score 1 for each insect in your smallest insect group. Dragonflies score 1 per dragonfly. Honey pots score 2 per filled pot.</td></tr>
<tr><th scope='row'>Leaves</th><td>Each leaf color you own scores 1, out of 5 colors.</td></tr>
</tbody></table>
<figure class='pergola-help-figure'><img src='/static/games/pergola_help_end.png?v=2' alt='Final scoring panel on a phone' loading='lazy'><figcaption>1 Itemized score table 2 Per-player breakdown 3 Play Again appears after everyone confirms</figcaption></figure>
<p>Tied players share the win. The final panel lists every score line for each player.</p>`,
      } },
      { id: 'solo', label: { zh: '单人', en: 'Solo' }, html: {
        zh: `<p>单人时使用官方单人规则。你每回合结束后，邻居会从你所用工具同一半区的另一把工具里弃掉 1 把，再补 2 把新工具。</p>
<p>开局前可以在 Room Control 选 10 张挑战卡之一。结算时会显示挑战是否完成，以及规则书里的两个参考分。</p>`,
        en: `<p>Solo play uses the official solo rules. After each of your turns the neighbour discards one tool from the same half of the board as the tool you took, then two new tools are added.</p>
<p>Before starting you can pick one of 10 challenge cards in Room Control. The results screen shows whether you met it and the two reference scores from the rulebook.</p>`,
      } },
    ],
  };

  const EXPLANATIONS = {
    round: { zh: '当前是第几轮，共 15 轮。下面的名字是座位和实时总分，点名字可以查看那个人的花园。', en: 'The current round out of 15. The chips show seats and live totals. Tap a name to inspect that garden.' },
    score: { zh: '按当前花园算出的实时总分。终局以第 15 轮后的结算为准。', en: 'Live total from the garden as it stands now. Final scoring happens after round 15.' },
    solo: { zh: '单人模式：每回合结束后，邻居会从你所用工具同一半区弃掉 1 把工具，再补 2 把。', en: 'Solo mode: after each turn the neighbour discards one tool from the same half of the board, then two new tools are added.' },
    actions: { zh: '行动板有四格。拿走某一格上方的工具会得到它的两件组件，并执行这一格对应的行动。', en: 'The action board has four spaces. Taking the tool above a space gives you its two components and the action shown on that space.' },
    tool: { zh: '行动属于格子，和上面放的是哪种工具无关。工具上的两件组件在拿走后进入待放置区。', en: 'The action belongs to the space, not to the tool. The tool components move to the To place tray when you take it.' },
    slot_empty: { zh: '这一格暂时没有工具。工具从左边开始补位，最后一轮不再补充。', en: 'No tool on this space right now. Tools refill from the left, and none are added after the final round.' },
    action_lantern: { zh: '你有没用过的行动灯笼。点下面的小按钮，可以拿这把工具但改做另一个行动。', en: 'You hold an unused action lantern. Use the small buttons to take this tool but perform a different action.' },
    pending: { zh: '工具带来的组件还没放完。植物直接种下，昆虫要选落点或飞舞区，木兰要选花苞，薰衣草凑满一对时要选花或小蜻蜓。', en: 'Components from the tool still to place. Plants go straight in. Insects need a spot or the flying area, magnolias need a bud, and a completed lavender pair needs a flower or small dragonfly.' },
    place_option: { zh: '给这件组件选一个落点。花园里虚线框标出的植物是同样的目标，可以直接点。', en: 'Choose a spot for this component. Dashed tokens in the garden are the same targets.' },
    flying: { zh: '飞舞区里的昆虫不参与植物计分，但算进蜜罐和瀑布加成，也可以用飞舞行动挪到植物上。', en: 'Insects in the flying area score no plant points, but they count for honey pots and cascade bonuses and can flutter onto plants later.' },
    flutter: { zh: '昆虫飞舞：把最多 2 只昆虫挪到有空位的同类植物上。可以只挪 1 只或直接结束。', en: 'Insect flutter: move up to 2 insects onto matching plants with a free spot. You may move one or none.' },
    bird: { zh: '飞鸟：从三堆叶片的任意一堆抽 1 片，立刻拿到叶片上的昆虫。带飞舞标记的叶片还能再挪 1 只昆虫。', en: 'Bird flight: draw 1 leaf from any of the three piles and take its insect. A leaf with the flutter mark lets you move 1 insect.' },
    water: { zh: '水滴：选一滴水，在瀑布上往下移一格并拿到落点的昆虫。到底部时任选 1 只昆虫，再挑 1 块加成板。', en: 'Water drip: move one drop one step down the cascade and take the insect on that spot. At the bottom you choose any insect and one bonus tile.' },
    frog: { zh: '青蛙跳：跳到相邻的睡莲。昆虫睡莲给对应昆虫，蜻蜓睡莲要先满足植物数量要求。', en: 'Frog jump: hop to an adjacent lily. Insect lilies give that insect, dragonfly lilies need the plant requirement first.' },
    end_action: { zh: '结束当前行动。没拿的昆虫和没用的飞舞次数会作废。', en: 'Finish the current action. Unused flutters or insects are lost.' },
    end_turn: { zh: '结束回合。结束前可以先点灯笼或填蜜罐。之后工具补位，轮到下一位玩家。', en: 'End your turn. You may light lanterns or fill pots first. Tools then refill and the next player goes.' },
    lantern: { zh: '灯笼来自工具。行动灯笼改做别的行动，水滴和青蛙灯笼重复对应行动，昆虫灯笼多拿 1 只同类昆虫。', en: 'Lanterns come from tools. Action lanterns change your action, water and frog lanterns repeat those actions, insect lanterns give one more insect of the same kind.' },
    honey_pot: { zh: '蜜罐：毛茛上的蜜蜂达到 4、7、9 时可以依次填 1 个，最多 3 个。填好的蜜罐按罐上的图标计分。', en: 'Honey pots: with 4, 7 or 9 bees on your buttercups you may fill one pot each time, up to 3 pots. Filled pots score by their icon.' },
    garden: { zh: '花园分四个区域：蜀葵、木兰、毛茛、薰衣草。植物越多，昆虫能停的位置越多。', en: 'The garden has four beds: hollyhocks, magnolia, buttercups and lavender. More plants mean more insect spots.' },
    hollyhock: { zh: '蜀葵分黄、红、蓝三列。花朵越多蝴蝶位置越多，蝴蝶按所在高度得 1、2、3 分。', en: 'Hollyhocks grow in yellow, red and blue columns. Butterflies score 1, 2 or 3 by the height of their flower.' },
    magnolia: { zh: '木兰按层生长。新木兰要种在有空的花苞上，层数越高分越高。同层的瓢虫越多，每只越值钱。', en: 'Magnolias grow in levels. A new piece needs a free bud, and higher levels score more. More ladybugs on one level are worth more each.' },
    buttercup: { zh: '毛茛分小（紫）和大（蓝）两种，每配成一对得 3 分。小毛茛停 1 只蜂，大毛茛停 2 只蜂。', en: 'Buttercups come in small (purple) and large (blue). Each small-large pair scores 3. Small ones hold 1 bee, large ones hold 2.' },
    lavender: { zh: '薰衣草每片叶子 2 分。每两片叶子换一朵花或一只小蜻蜓。花上能停 3 只蜂，满员得 8 分。', en: 'Each lavender leaf scores 2. Every two leaves bring a flower or a small dragonfly. A flower holds 3 bees and scores 8 when full.' },
    dragonfly: { zh: '蜻蜓小 1 分、中 3 分、大 5 分。小蜻蜓来自薰衣草，中蜻蜓和大蜻蜓来自池塘的蜻蜓睡莲。', en: 'Dragonflies score 1, 3 and 5 for small, medium and large. Small ones come from lavender, medium and large from pond lilies.' },
    leaves: { zh: '叶片来自飞鸟行动。每种颜色 1 分，也能填叶片蜜罐。', en: 'Leaves come from bird flight. Each color scores 1 and they also fill the leaves pot.' },
    shared: { zh: '公共区域：池塘、瀑布、三堆叶片和剩余组件数量。牌堆顺序不公开。', en: 'Shared area: the pond, the cascade, the three leaf piles and remaining component counts. Pile order stays hidden.' },
    pond: { zh: '池塘里的睡莲是青蛙的落点。青蛙只能跳到相邻的睡莲。', en: 'Lily pads are frog landing spots. The frog can only hop to an adjacent lily.' },
    lily_dragonfly: { zh: '蜻蜓睡莲：花园里对应植物至少 4 株才能跳（蜀葵、木兰、毛茛按株数，薰衣草按叶子数）。同一种要求整局只能用一次，跳上去拿堆顶那只蜻蜓。', en: 'Dragonfly lily: you need at least 4 matching plants (lavender counts leaves). Each requirement works once per game. You take the top dragonfly of the stack.' },
    lily_insect: { zh: '昆虫睡莲：跳上去直接拿 1 只对应的昆虫。', en: 'Insect lily: hop here to take 1 insect of the shown kind.' },
    cascade: { zh: '瀑布：把水滴一格一格往下移，每到一格拿上面的昆虫。两滴水不能停在同一格。', en: 'Cascade: move a drop one step at a time and take the insect on each spot. Two drops cannot share a spot.' },
    cascade_bonus: { zh: '到底部时拿 1 块加成板：昆虫组、蜻蜓或蜜罐。每人最多 2 块且不能重复。', en: 'At the bottom take 1 bonus tile: insect sets, dragonflies or honey pots. Each player may hold at most 2 different tiles.' },
    leaf_pile: { zh: '三堆叶片的牌背朝上，只能看到张数。飞鸟行动时任选一堆抽 1 张。', en: 'Three face-down leaf piles show only their size. Bird flight draws 1 leaf from any pile.' },
    supply: { zh: '剩余组件数量。数量为 0 的组件不会再出现。', en: 'Remaining component counts. A component at 0 will not appear again.' },
    review: { zh: '每轮结束后在这里核对每个人的分数变化。所有人按 Next Round 后才继续。', en: 'After each round, check everyone score change here. Play continues only when everyone presses Next Round.' },
    next_round: { zh: '确认本轮结果并进入下一轮。其他人还没确认时会显示等待。', en: 'Acknowledge this round and continue. The button waits until everyone has pressed it.' },
    final: { zh: '终局逐项计分。每只昆虫、每朵花、每个蜜罐都算在内，核对无误后确认。', en: 'Final itemized scoring. Every insect, flower and honey pot is counted. Confirm when it looks right.' },
    confirm: { zh: '确认终局分数。所有人都确认后，这里会出现 Play Again。', en: 'Confirm the final scores. Play Again appears here once everyone has confirmed.' },
    play_again: { zh: '所有人已确认结果。用同样的玩家和设置开始新的一局。', en: 'Everyone has confirmed. Start a fresh game with the same players and settings.' },
    log: { zh: '对局记录：最近的动作按时间倒序排列。', en: 'Game log: recent actions, newest first.' },
    challenge: { zh: '单人挑战卡。结算时会显示是否完成，以及规则书里的两个参考分。', en: 'Solo challenge card. The results screen shows whether you met it and the two reference scores from the rulebook.' },
  };

  function init() {
    const byId = (suffix) => document.getElementById('pergola' + suffix);
    const panel = byId('Panel');
    if (!panel || panel.dataset.initialized) return;
    if (typeof window.obgCreateHelp !== 'function' || typeof window.obgCreateExplain !== 'function') return;
    panel.dataset.initialized = 'true';

    const local = (zh, en) => (window.obgHelpLang?.() === 'en' ? en : zh);
    const esc = (value) => String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

    let view = null;
    let activeRoom = null;
    let inspectedId = null;
    let selectedComponent = null;
    let selectedSource = null;
    let selectedDrop = 0;
    let waterChoice = { insect: null, bonus: null };
    let inFlight = false;
    let requestTimer = null;
    let gesture = null;
    let suppressClick = false;
    let signature = null;
    let maps = {};

    // Floating description for non-interactive icons. Desktop hover uses the native
    // title; a tap shows the same text for 3 seconds and the newest tap replaces it.
    const tip = document.createElement('div');
    tip.id = 'pergolaTip';
    tip.className = 'pergola-tip';
    tip.setAttribute('role', 'status');
    tip.setAttribute('aria-live', 'polite');
    tip.hidden = true;
    document.body.appendChild(tip);
    let tipTimer = null;
    function hideTip() {
      clearTimeout(tipTimer);
      tip.hidden = true;
    }
    function showTip(text, anchor) {
      if (!text) return;
      tip.textContent = text;
      tip.style.left = '0px';
      tip.style.top = '0px';
      tip.hidden = false;
      const rect = anchor.getBoundingClientRect();
      const size = tip.getBoundingClientRect();
      const left = Math.max(8, Math.min(window.innerWidth - size.width - 8, rect.left + rect.width / 2 - size.width / 2));
      const above = rect.top - size.height - 8;
      const top = above >= 8 ? above : Math.min(window.innerHeight - size.height - 8, rect.bottom + 8);
      tip.style.left = left + 'px';
      tip.style.top = top + 'px';
      clearTimeout(tipTimer);
      tipTimer = setTimeout(() => { tip.hidden = true; }, 3000);
    }

    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-pergola-explain",
      explanations: EXPLANATIONS,
      root: () => panel,
      button: byId('ExplainBtn'),
      bypass: ['#pergolaHintBtn', '.obg-hint-dialog', '#pergolaHelpBtn', '#pergolaExplainBtn'],
    });
    const hintWidget = typeof window.obgCreateHint === 'function' ? window.obgCreateHint({
      gameId: GAME_ID,
      button: byId('HintBtn'),
      className: 'pergola-hint-dialog',
      title: { zh: '提示', en: 'Hint' },
      onOpen: () => { explain.exit(); help.close(); },
      render: (language) => hintHtml(language),
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    function indexCatalog(catalog) {
      maps = {
        component: catalog.components,
        tool: Object.fromEntries(catalog.tools.map((tool) => [tool.id, tool])),
        leaf: Object.fromEntries(catalog.leaves.map((leaf) => [leaf.id, leaf])),
        lily: Object.fromEntries(catalog.pond.lilies.map((lily) => [lily.id, lily])),
        cascade: Object.fromEntries([catalog.cascade.start, ...catalog.cascade.nodes, catalog.cascade.end].map((node) => [node.id, node])),
      };
    }

    const playerById = (id) => view?.players.find((player) => player.player_id === id);
    const me = () => playerById(view?.you);
    const inspected = () => playerById(inspectedId) || me() || view?.players[0];
    const current = () => playerById(view?.current_turn);
    const myTurn = () => Boolean(view && view.stage === 'playing' && view.current_turn === view.you);
    const can = (kind) => Boolean(view?.legal_actions?.includes(kind) && !inFlight);
    const nameOf = (info, fallback) => (info ? local(info.zh, info.en) : fallback);
    const componentName = (id) => nameOf(maps.component?.[id], id);
    const insectName = (id) => nameOf(maps.component?.[id], id);
    const actionLabel = (action) => nameOf(view?.data?.action_names?.[action], action);
    const toolTypeName = (type) => nameOf(view?.data?.tool_type_names?.[type], type);
    const potName = (id) => nameOf(view?.data?.honey_pots?.types?.find((entry) => entry.id === id), id);
    const bonusName = (id) => nameOf(view?.data?.cascade?.bonuses?.find((entry) => entry.id === id), id);
    const lanternName = (effect) => ({
      water: local('水滴灯笼', 'Water lantern'),
      insect: local('昆虫灯笼', 'Insect lantern'),
      action: local('行动灯笼', 'Action lantern'),
      frog: local('青蛙灯笼', 'Frog lantern'),
    }[effect] || effect);
    const hollyName = (color) => ({
      yellow: local('黄蜀葵', 'Yellow'),
      red: local('红蜀葵', 'Red'),
      blue: local('蓝蜀葵', 'Blue'),
    }[color] || color);
    const requirementName = (req) => ({
      magnolia: local('木兰', 'magnolia'),
      hollyhock: local('蜀葵', 'hollyhock'),
      buttercup: local('毛茛', 'buttercup'),
      lavender: local('薰衣草叶', 'lavender leaves'),
    }[req] || req);
    const dragonflySize = (size) => ({ small: 'S', medium: 'M', large: 'L' }[size] || 'S');

    function componentIcon(id) {
      if (PLANT_SVG[id]) return PLANT_SVG[id]();
      const info = maps.component?.[id];
      if (!info) return '';
      if (info.kind === 'insect') return `<span class='pergola-emoji' aria-hidden='true'>${INSECT_ICON[info.insect]}</span>`;
      if (info.kind === 'lantern') return `<span class='pergola-lantern' aria-hidden='true'><span>🏮</span><small>${LANTERN_BADGE[info.effect]}</small></span>`;
      if (info.kind === 'dragonfly') return dragonflySvg(info.size);
      return '';
    }

    function buttercupBees(player) {
      return ['small', 'large'].reduce((sum, size) => sum + player.garden.buttercups[size].reduce((n, flower) => n + flower.bees, 0), 0);
    }

    function spotLabel(loc) {
      if (loc === 'flying') return local('飞舞区', 'Flying area');
      const parts = String(loc).split(':');
      if (parts[0] === 'flying') return `${local('飞舞区', 'Flying area')} · ${insectName(parts[1])}`;
      if (parts[0] === 'hollyhock') return `${hollyName(parts[1])} · ${local('第 ' + (Number(parts[2]) + 1) + ' 层', 'level ' + (Number(parts[2]) + 1))}`;
      if (parts[0] === 'magnolia') {
        const piece = me()?.garden.magnolia[Number(parts[1])];
        const level = piece ? piece.level : Number(parts[1]) + 1;
        return `${local('木兰', 'Magnolia')} · ${local('第 ' + level + ' 层', 'level ' + level)}`;
      }
      if (parts[0] === 'buttercup') {
        const size = parts[1] === 'small' ? local('小毛茛', 'Small buttercup') : local('大毛茛', 'Large buttercup');
        return `${size} #${Number(parts[2]) + 1}`;
      }
      return `${local('薰衣草花', 'Lavender flower')} #${Number(parts[1]) + 1}`;
    }

    function nodeLabel(nodeId) {
      if (nodeId === 'start') return local('起点', 'Start');
      if (nodeId === 'end') return local('池底', 'Bottom');
      const node = maps.cascade?.[nodeId];
      return node?.insect ? `${INSECT_ICON[node.insect]} ${insectName(node.insect)}` : nodeId;
    }

    function lilyLabel(id) {
      const lily = maps.lily?.[id];
      if (!lily) return id;
      if (lily.kind === 'insect') return `${INSECT_ICON[lily.insect]} ${insectName(lily.insect)}`;
      return `${requirementName(lily.requirement)} ×${view.data.pond.requirement_min}`;
    }

    function send(action) {
      if (!view || inFlight) return;
      inFlight = true;
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { inFlight = false; render(); }, 5000);
      const payload = { room_id: roomId, action: { ...action, step: view.step } };
      if (typeof attachSkipValidation === 'function') attachSkipValidation(payload);
      if (typeof recordActionLog === 'function') recordActionLog(payload);
      socket.emit('game:action', payload);
      render();
    }

    function hintHtml(language) {
      const english = language === 'en';
      const model = typeof window.getPergolaHints === 'function' ? window.getPergolaHints(view, language) : null;
      if (!model) return '';
      const parts = [`<p class='pergola-hint-summary'>${esc(model.summary)}</p>`];
      if (typeof socket !== 'undefined' && !socket.connected) {
        parts.push(`<p class='pergola-hint-notice'>${esc(english ? 'Disconnected. Advice uses the last received state.' : '连接已断开，建议基于最后收到的状态。')}</p>`);
      } else if (inFlight) {
        parts.push(`<p class='pergola-hint-notice'>${esc(english ? 'Your action is being confirmed. Advice refreshes when the new state arrives.' : '行动正在确认，收到最新状态后建议会自动更新。')}</p>`);
      }
      if (model.situation) parts.push(`<p class='pergola-hint-situation'>${esc(model.situation)}</p>`);
      if (model.available?.length) parts.push(`<p class='pergola-hint-available'>${esc((english ? 'Available now: ' : '现在可以做：') + model.available.join(' · '))}</p>`);
      if (model.items?.length) {
        parts.push(`<h3>${english ? 'What to do now' : '现在该做什么'}</h3><ol class='pergola-hint-list'>`);
        model.items.forEach((item) => {
          parts.push('<li>'
            + (item.priority === 1 ? `<p class='pergola-hint-priority'>${english ? 'Start here' : '优先考虑'}</p>` : '')
            + `<h4>${esc(item.title)}</h4>`
            + (item.reasons || []).map((reason) => `<p>${esc(reason)}</p>`).join('')
            + '</li>');
        });
        parts.push('</ol>');
      }
      (model.notes || []).forEach((note) => parts.push(`<p class='pergola-hint-note'>${esc(note)}</p>`));
      return parts.join('');
    }

    function stepHint() {
      const turn = view.turn;
      if (turn.phase === 'choose_tool') return local('从行动板拿一把工具。', 'Take a tool from the action board.');
      if (turn.pending.length) return local('放置组件，还剩 ' + turn.pending.length + ' 件。', 'Place components, ' + turn.pending.length + ' left.');
      const step = turn.queue[0];
      if (step) {
        if (step.type === 'flutter') return local('昆虫飞舞：还能移动 ' + step.left + ' 只。', 'Insect flutter: ' + step.left + ' move(s) left.');
        if (step.type === 'bird') return step.taken
          ? local('飞鸟：叶片已拿，可以再飞舞或结束行动。', 'Bird flight: leaf taken. Flutter or end the action.')
          : local('飞鸟：从三堆叶片里抽 1 片。', 'Bird flight: draw 1 leaf.');
        if (step.type === 'water') return local('水滴：把一滴水往下移一格。', 'Water drip: move one drop one step down.');
        return local('青蛙跳：跳到相邻的睡莲。', 'Frog jump: hop to an adjacent lily.');
      }
      return local('收尾：点灯笼、填蜜罐，然后结束回合。', 'Finish up: light lanterns, fill pots, then end the turn.');
    }

    function statusText() {
      if (view.stage === 'game_over') return local('结果已确认，点 Play Again 再来一局。', 'Results confirmed. Press Play Again for a new game.');
      if (view.stage === 'final_review') return local('终局计分，请核对下面的分项后确认。', 'Final scoring. Check the breakdown below and confirm.');
      if (view.stage === 'round_review') return local('本轮结束，所有人按 Next Round 后继续。', 'Round complete. Everyone must press Next Round.');
      const actor = current();
      if (!actor) return '';
      const who = actor.player_id === view.you ? local('轮到你', 'Your turn') : local(actor.name + ' 的回合', actor.name + ' turn');
      return `${who} · ${stepHint()}`;
    }

    function renderTopbar() {
      const chips = view.players.map((player) => {
        const selected = player.player_id === inspected().player_id;
        const turn = player.player_id === view.current_turn && view.stage === 'playing';
        return `<button type='button' class='pergola-chip${turn ? ' is-turn' : ''}${selected ? ' is-selected' : ''}' data-pergola-act='inspect' data-player='${player.player_id}' aria-pressed='${selected}'>`
          + `<span class='pergola-dot' style='background:${PLAYER_COLORS[player.marker % PLAYER_COLORS.length]}'></span>`
          + `<span class='pergola-chip-name'>${esc(player.name)}${player.player_id === view.you ? ' · You' : ''}</span>`
          + `<span class='pergola-chip-score' ${ATTRIBUTE}='score'>${player.score.total}</span></button>`;
      }).join('');
      byId('Topbar').innerHTML = `<span class='pergola-round'>Round ${view.round} / ${view.max_rounds}</span>${chips}`
        + (view.solo ? `<span class='pergola-solo-flag' ${ATTRIBUTE}='solo'>Solo</span>` : '');
    }

    function renderStatus() {
      byId('Status').textContent = statusText();
      const buttons = [];
      if (myTurn() && can('end_action')) buttons.push(primaryButton('end_action', 'End Action', 'end_action', false));
      if (myTurn() && can('end_turn')) buttons.push(primaryButton('end_turn', 'End Turn', 'end_turn', false));
      byId('Primary').innerHTML = buttons.join('');
      byId('Table').classList.toggle('is-your-turn', myTurn());
      byId('Table').classList.toggle('is-review', view.stage !== 'playing');
    }

    function primaryButton(act, label, explainKey, disabled) {
      return `<button type='button' class='pergola-btn pergola-btn-primary' data-pergola-act='${act}' ${ATTRIBUTE}='${explainKey}'${disabled ? ' disabled' : ''}>${label}</button>`;
    }

    function toolCardHtml(toolId, slot) {
      const action = view.data.actions[slot];
      const currentSlot = view.stage === 'playing' && view.turn.slot === slot;
      let html = `<div class='pergola-tool${toolId ? '' : ' is-empty'}${currentSlot ? ' is-current' : ''}'>`;
      html += `<div class='pergola-tool-action' ${ATTRIBUTE}='tool'>${ACTION_ICON[action]} ${esc(actionLabel(action))}</div>`;
      if (!toolId) return `${html}<div class='pergola-tool-empty' ${ATTRIBUTE}='slot_empty'>${local('空格', 'Empty')}</div></div>`;
      const tool = maps.tool[toolId];
      html += `<div class='pergola-tool-body'>${TOOL_SVG[tool.type]}<span class='pergola-tool-name'>${esc(toolTypeName(tool.type))}</span></div>`;
      html += `<div class='pergola-tool-comps'>${tool.components.map((id) => `<span class='pergola-tool-comp' title='${esc(componentName(id))}'>${componentIcon(id)}<small>${esc(componentName(id))}</small></span>`).join('')}</div>`;
      if (can('choose_tool')) {
        html += `<button type='button' class='pergola-btn pergola-btn-primary' data-pergola-act='tool' data-slot='${slot}'>${local('拿这把', 'Take')}</button>`;
        if ((me()?.lanterns.action || 0) > 0) {
          html += `<div class='pergola-tool-override' ${ATTRIBUTE}='action_lantern'><span>${local('行动灯笼改做', 'Action lantern: do instead')}</span>`;
          view.data.actions.forEach((alt) => {
            if (alt !== action) html += `<button type='button' class='pergola-btn pergola-btn-ghost' data-pergola-act='tool_override' data-slot='${slot}' data-action='${alt}'>${ACTION_ICON[alt]} ${esc(actionLabel(alt))}</button>`;
          });
          html += '</div>';
        }
      }
      return `${html}</div>`;
    }

    function placeOptionsHtml() {
      const component = selectedComponent;
      const options = view.targets?.place?.[component] || [];
      if (!options.length || (options.length === 1 && Object.keys(options[0]).length === 0)) return '';
      const buttons = options.map((option) => {
        if (option.choice) {
          const flower = option.choice === 'flower';
          return `<button type='button' class='pergola-btn' data-pergola-act='place_choice' data-component='${component}' data-choice='${option.choice}'>`
            + `${flower ? componentIcon('lavender_flower') : componentIcon('dragonfly_small')}${esc(flower ? local('薰衣草花', 'Lavender flower') : local('小蜻蜓', 'Small dragonfly'))}</button>`;
        }
        return `<button type='button' class='pergola-btn' data-pergola-act='place_spot' data-component='${component}' data-target='${option.target}'>${esc(spotLabel(option.target))}</button>`;
      }).join('');
      return `<div class='pergola-options' ${ATTRIBUTE}='place_option'>${buttons}</div>`;
    }

    function pendingCardHtml() {
      const pending = view.turn.pending;
      if (!selectedComponent || !pending.includes(selectedComponent)) selectedComponent = pending[0];
      const mine = myTurn();
      const chips = pending.map((id) => {
        const options = view.targets?.place?.[id] || [];
        const direct = mine && options.length === 1 && Object.keys(options[0]).length === 0;
        return `<button type='button' class='pergola-comp${id === selectedComponent ? ' is-selected' : ''}' data-pergola-act='${direct ? 'place_direct' : 'select_component'}' data-component='${id}' ${ATTRIBUTE}='pending'${mine ? '' : ' disabled'}>`
          + `${componentIcon(id)}<span>${esc(componentName(id))}</span></button>`;
      }).join('');
      return `<div class='pergola-card'><h3 class='pergola-card-title'>${local('待放置', 'To place')} · ${pending.length}</h3>`
        + `<div class='pergola-comps'>${chips}</div>${mine ? placeOptionsHtml() : ''}</div>`;
    }

    function freeInsectHtml(note) {
      return `<p class='pergola-note'>${note}</p><div class='pergola-options'>`
        + INSECTS.map((insect) => `<button type='button' class='pergola-btn' data-pergola-act='free_insect' data-insect='${insect}'${(view.supply[insect] || 0) > 0 ? '' : ' disabled'}>${INSECT_ICON[insect]} ${esc(insectName(insect))}</button>`).join('')
        + '</div>';
    }

    function flutterHtml(left, mine) {
      if (!mine) return `<p class='pergola-note'>${local('等待当前玩家行动。', 'Waiting for the acting player.')}</p>`;
      const flutter = view.targets?.flutter || {};
      const sources = [];
      INSECTS.forEach((insect) => (flutter[insect]?.sources || []).forEach((source) => sources.push({ insect, source })));
      if (!sources.length) return `<p class='pergola-note'>${local('现在没有能移动的昆虫。', 'No insect can move right now.')}</p>`;
      const active = sources.find((entry) => entry.source === selectedSource);
      const targets = active ? (flutter[active.insect]?.targets || []).filter((target) => target !== active.source) : [];
      let html = `<p class='pergola-note'>${local('还能移动 ' + left + ' 只。先选昆虫，再选落点。', left + ' move(s) left. Pick an insect, then a free spot.')}</p>`;
      html += `<div class='pergola-options'>${sources.map((entry) => `<button type='button' class='pergola-btn${entry.source === selectedSource ? ' is-selected' : ''}' data-pergola-act='flutter_source' data-source='${entry.source}'>${INSECT_ICON[entry.insect]} ${esc(spotLabel(entry.source))}</button>`).join('')}</div>`;
      if (active) {
        html += `<div class='pergola-subhead'>${local('落点', 'Move to')}</div><div class='pergola-options'>`
          + (targets.length ? targets.map((target) => `<button type='button' class='pergola-btn' data-pergola-act='flutter_target' data-target='${target}'>${esc(spotLabel(target))}</button>`).join('') : `<span class='pergola-muted'>${local('没有空位', 'No free spot')}</span>`)
          + '</div>';
      }
      return html;
    }

    function birdHtml(step, mine) {
      if (!mine) return `<p class='pergola-note'>${local('等待当前玩家行动。', 'Waiting for the acting player.')}</p>`;
      if (!step.taken) {
        if (can('take_leaf')) {
          const piles = view.targets?.leaf_piles || [];
          return `<p class='pergola-note'>${local('从任意一堆抽 1 片叶片。', 'Draw 1 leaf from any pile.')}</p><div class='pergola-options'>`
            + view.leaf_piles.map((count, index) => `<button type='button' class='pergola-btn' data-pergola-act='leaf' data-pile='${index}'${piles.includes(index) ? '' : ' disabled'}>🍃 ${local('第 ' + (index + 1) + ' 堆', 'Pile ' + (index + 1))} · ${count}</button>`).join('')
            + '</div>';
        }
        if (can('take_insect')) return freeInsectHtml(local('叶片堆已空，任选 1 只昆虫。', 'No leaves left. Take any 1 insect.'));
      }
      let html = `<p class='pergola-note'>${local('叶片已拿。', 'Leaf taken.')}</p>`;
      if (step.flutter > 0 && can('flutter_move')) html += flutterHtml(step.flutter, mine);
      return html;
    }

    function waterHtml(mine) {
      if (!mine) return `<p class='pergola-note'>${local('等待当前玩家行动。', 'Waiting for the acting player.')}</p>`;
      const options = view.targets?.water || [];
      if (!options.length) return freeInsectHtml(local('水滴无处可走，任选 1 只昆虫。', 'No drop can move. Take any 1 insect.'));
      const player = me();
      const dropButtons = [0, 1].map((drop) => `<button type='button' class='pergola-btn${drop === selectedDrop ? ' is-selected' : ''}' data-pergola-act='pick_drop' data-drop='${drop}'>💧 ${drop + 1} · ${esc(nodeLabel(player.cascade.drops[drop]))}</button>`).join('');
      const forDrop = options.filter((option) => option.drop === selectedDrop);
      const moves = forDrop.filter((option) => !option.bottom).map((option) => `<button type='button' class='pergola-btn' data-pergola-act='drop_move' data-drop='${option.drop}' data-to='${option.to}'>${esc(nodeLabel(option.to))}</button>`).join('');
      let html = `<p class='pergola-note'>${local('选一滴水，再选下一格。', 'Pick a drop, then its next spot.')}</p><div class='pergola-options'>${dropButtons}</div>`;
      html += `<div class='pergola-options'>${moves || `<span class='pergola-muted'>${forDrop.length ? local('这一滴只能到底部', 'This drop can only reach the bottom') : local('这一滴已经到底', 'This drop is already at the bottom')}</span>`}</div>`;
      if (forDrop.some((option) => option.bottom)) {
        const ready = Boolean(waterChoice.insect && waterChoice.bonus);
        html += `<div class='pergola-subhead'>${local('到底部：任选 1 只昆虫 + 1 块加成', 'Bottom: choose 1 insect + 1 bonus')}</div>`;
        html += `<div class='pergola-options'>${INSECTS.map((insect) => `<button type='button' class='pergola-btn${waterChoice.insect === insect ? ' is-selected' : ''}' data-pergola-act='water_insect' data-insect='${insect}'${(view.supply[insect] || 0) > 0 ? '' : ' disabled'}>${INSECT_ICON[insect]} ${esc(insectName(insect))}</button>`).join('')}</div>`;
        html += `<div class='pergola-options'>${(view.bonuses_available || []).map((bonus) => `<button type='button' class='pergola-btn${waterChoice.bonus === bonus ? ' is-selected' : ''}' data-pergola-act='water_bonus' data-bonus='${bonus}'>${esc(bonusName(bonus))}</button>`).join('')}</div>`;
        html += `<div class='pergola-options'><button type='button' class='pergola-btn pergola-btn-primary' data-pergola-act='drop_bottom' data-drop='${selectedDrop}'${ready ? '' : ' disabled'}>${local('移到池底', 'Move to the bottom')}</button></div>`;
      }
      return html;
    }

    function frogHtml(mine) {
      if (!mine) return `<p class='pergola-note'>${local('等待当前玩家行动。', 'Waiting for the acting player.')}</p>`;
      const targets = view.targets?.frog || [];
      if (!targets.length) return `<p class='pergola-note'>${local('没有能跳的睡莲。', 'No reachable lily.')}</p>`;
      return `<p class='pergola-note'>${local('选一片相邻的睡莲。', 'Pick an adjacent lily.')}</p><div class='pergola-options'>`
        + targets.map((id) => `<button type='button' class='pergola-btn' data-pergola-act='jump' data-lily='${id}'>${esc(lilyLabel(id))}</button>`).join('')
        + '</div>';
    }

    function stepCardHtml() {
      const step = view.turn.queue[0];
      const mine = myTurn();
      let body = '';
      if (step.type === 'flutter') body = flutterHtml(step.left, mine);
      else if (step.type === 'bird') body = birdHtml(step, mine);
      else if (step.type === 'water') body = waterHtml(mine);
      else body = frogHtml(mine);
      return `<div class='pergola-card' ${ATTRIBUTE}='${step.type}'><h3 class='pergola-card-title'>${ACTION_ICON[step.type]} ${esc(actionLabel(step.type))}</h3>${body}</div>`;
    }

    function lanternPotCardHtml() {
      const player = me();
      if (!player) return '';
      const lanterns = (view.targets?.lanterns || []).map((lantern) => `<button type='button' class='pergola-btn' data-pergola-act='lantern' data-lantern='${lantern}'>🏮 ${esc(lanternName(lantern))}</button>`).join('');
      const pots = (view.targets?.pots || []).map((pot) => `<button type='button' class='pergola-btn' data-pergola-act='pot' data-pot='${pot}'>🍯 ${esc(potName(pot))}</button>`).join('');
      const filled = Object.values(player.honey_pots).filter(Boolean).length;
      const next = view.data.honey_pots.thresholds[filled];
      const progress = next == null
        ? local('3 个蜜罐都已填满', 'All 3 pots filled')
        : local('毛茛上的蜜蜂 ' + buttercupBees(player) + ' / ' + next, 'Bees on buttercups ' + buttercupBees(player) + ' / ' + next);
      let html = `<div class='pergola-card' ${ATTRIBUTE}='lantern'><h3 class='pergola-card-title'>${local('灯笼与蜜罐', 'Lanterns and honey pots')}</h3>`;
      html += `<p class='pergola-note' ${ATTRIBUTE}='honey_pot'>${progress}</p>`;
      if (myTurn() && (lanterns || pots)) html += `<div class='pergola-options'>${lanterns}${pots}</div>`;
      return `${html}</div>`;
    }

    function challengeCardHtml() {
      if (!view.solo || !view.challenge) return '';
      const challenge = view.challenge;
      return `<div class='pergola-card' ${ATTRIBUTE}='challenge'><h3 class='pergola-card-title'>${local('单人挑战', 'Solo challenge')} · ${challenge.id}</h3>`
        + `<p class='pergola-note'>${esc(local(challenge.zh, challenge.en))}</p>`
        + `<p class='pergola-note'>${esc(local(challenge.rule_zh, challenge.rule_en))}</p>`
        + `<p class='pergola-note'>${local('参考分', 'Reference scores')} ${challenge.przemek} / ${challenge.golab}${challenge.done ? ' · ' + local('当前已达成', 'currently met') : ''}</p></div>`;
    }

    function renderActions() {
      const cards = [`<div class='pergola-card'><h3 class='pergola-card-title'>${local('行动板', 'Action board')}</h3><div class='pergola-tools'>`
        + view.board.slots.map((toolId, slot) => toolCardHtml(toolId, slot)).join('') + '</div></div>'];
      if (view.turn.pending.length) cards.push(pendingCardHtml());
      if (view.stage === 'playing' && view.turn.queue.length) cards.push(stepCardHtml());
      cards.push(lanternPotCardHtml());
      cards.push(challengeCardHtml());
      byId('Actions').innerHTML = cards.join('');
    }

    function interaction(player) {
      const ctx = { place: new Set(), fsrc: new Set(), ftgt: new Set(), placeFlying: false };
      if (!myTurn() || player.player_id !== view.you) return ctx;
      if (can('place') && selectedComponent) {
        (view.targets?.place?.[selectedComponent] || []).forEach((option) => {
          if (!option.target) return;
          if (option.target === 'flying') ctx.placeFlying = true;
          else ctx.place.add(option.target);
        });
      }
      if (can('flutter_move')) {
        const flutter = view.targets?.flutter || {};
        INSECTS.forEach((insect) => (flutter[insect]?.sources || []).forEach((source) => ctx.fsrc.add(source)));
        if (selectedSource) {
          const entry = INSECTS.map((insect) => flutter[insect]).find((item) => item && (item.sources || []).includes(selectedSource));
          if (entry) (entry.targets || []).forEach((target) => { if (target !== selectedSource) ctx.ftgt.add(target); });
        }
      }
      return ctx;
    }

    function tokenHtml(token) {
      const { loc, icon, badge, level, extra, ctx } = token;
      const target = ctx.ftgt.has(loc) || ctx.place.has(loc);
      const source = !target && ctx.fsrc.has(loc);
      const label = spotLabel(loc);
      const classes = ['pergola-token'];
      if (target) classes.push('is-target');
      if (source) classes.push('is-source');
      if (loc === selectedSource) classes.push('is-selected');
      let tag = 'div';
      let attrs = ` data-pergola-loc='${loc}'`;
      if (ctx.ftgt.has(loc)) { tag = 'button'; attrs += ` type='button' data-pergola-act='flutter_target' data-target='${loc}'`; }
      else if (ctx.place.has(loc)) { tag = 'button'; attrs += ` type='button' data-pergola-act='place_spot' data-target='${loc}'`; }
      else if (source) { tag = 'button'; attrs += ` type='button' data-pergola-act='flutter_source' data-source='${loc}'`; }
      return `<${tag} class='${classes.join(' ')}'${attrs} title='${esc(label)}' aria-label='${esc(label)}'>${icon}`
        + (level != null ? `<span class='pergola-level'>${level}</span>` : '')
        + (badge ? `<span class='pergola-badge'>${badge}</span>` : '')
        + (extra || '') + `</${tag}>`;
    }

    function zoneHtml(title, hint, body, key) {
      return `<div class='pergola-zone' ${ATTRIBUTE}='${key}'><h4 class='pergola-zone-title'><span>${title}</span><small>${hint}</small></h4>${body}</div>`;
    }

    function columnHtml(label, count, tokens, key) {
      return `<div class='pergola-column'><div class='pergola-column-head'><span>${label}</span><b>${count}</b></div>`
        + `<div class='pergola-column-body'${key ? ` ${ATTRIBUTE}='${key}'` : ''}>${tokens || '<span class=\'pergola-muted\'>—</span>'}</div></div>`;
    }

    function hollyZoneHtml(player, ctx) {
      const columns = HOLLIES.map((color) => {
        const list = player.garden.hollyhocks[color];
        const tokens = list.map((flower, index) => tokenHtml({
          loc: `hollyhock:${color}:${index}`,
          icon: componentIcon('holly_' + color),
          level: index + 1,
          badge: flower.butterfly ? INSECT_ICON.butterfly : '',
          ctx,
        })).join('');
        return columnHtml(hollyName(color), list.length, tokens, '');
      }).join('');
      return zoneHtml(local('蜀葵', 'Hollyhocks'), local('蝴蝶按高度得分', 'Butterflies score by height'), `<div class='pergola-columns'>${columns}</div>`, 'hollyhock');
    }

    function magnoliaZoneHtml(player, ctx) {
      const tokens = player.garden.magnolia.map((piece, index) => {
        const buds = piece.kind === 'single' ? 1 : 2;
        let extra = '';
        for (let bud = 0; bud < buds; bud += 1) extra += `<span class='pergola-bud b${bud}${bud < piece.children.length ? ' is-filled' : ''}'></span>`;
        return tokenHtml({
          loc: `magnolia:${index}`,
          icon: componentIcon('mag_' + piece.kind),
          level: piece.level,
          badge: piece.ladybug ? INSECT_ICON.ladybug : '',
          extra,
          ctx,
        });
      }).join('');
      return zoneHtml(local('木兰', 'Magnolia'), local('层数越高分越高', 'Higher levels score more'), `<div class='pergola-flow'>${tokens || '<span class=\'pergola-muted\'>—</span>'}</div>`, 'magnolia');
    }

    function buttercupZoneHtml(player, ctx) {
      const column = (size) => {
        const list = player.garden.buttercups[size];
        const tokens = list.map((flower, index) => tokenHtml({
          loc: `buttercup:${size}:${index}`,
          icon: componentIcon(size === 'small' ? 'bc_small' : 'bc_large'),
          badge: flower.bees ? (flower.bees > 1 ? INSECT_ICON.bee + '×' + flower.bees : INSECT_ICON.bee) : '',
          ctx,
        })).join('');
        return columnHtml(size === 'small' ? local('小（紫）', 'Small (purple)') : local('大（蓝）', 'Large (blue)'), list.length, tokens, '');
      };
      return zoneHtml(local('毛茛', 'Buttercups'), local('一大一小配对 3 分', 'Each small-large pair scores 3'), `<div class='pergola-columns two'>${column('small')}${column('large')}</div>`, 'buttercup');
    }

    function lavenderZoneHtml(player, ctx) {
      const leaves = player.garden.lavender.leaves;
      const leafIcons = Array.from({ length: Math.min(leaves, 10) }, () => componentIcon('lav_leaf')).join('');
      const more = leaves > 10 ? `<span class='pergola-muted'>+${leaves - 10}</span>` : '';
      const clusters = player.garden.lavender.clusters.map((cluster, index) => tokenHtml({
        loc: `lavender:${index}`,
        icon: cluster.type === 'flower' ? componentIcon('lavender_flower') : componentIcon('dragonfly_small'),
        badge: cluster.type === 'flower' && cluster.bees ? (cluster.bees > 1 ? INSECT_ICON.bee + '×' + cluster.bees : INSECT_ICON.bee) : '',
        ctx,
      })).join('');
      const body = `<div class='pergola-flow'>${leafIcons}${more}<span class='pergola-pill'>×${leaves}</span></div>`
        + `<div class='pergola-flow'>${clusters || '<span class=\'pergola-muted\'>—</span>'}</div>`;
      return zoneHtml(local('薰衣草', 'Lavender'), local('每片叶 2 分，两片换花或蜻蜓', '2 per leaf, a pair brings a flower or dragonfly'), body, 'lavender');
    }

    function widgetHtml(title, body, key) {
      return `<div class='pergola-widget' ${ATTRIBUTE}='${key}'><h4 class='pergola-widget-title'>${title}</h4>${body}</div>`;
    }

    function flyingWidgetHtml(player, ctx) {
      const pills = INSECTS.map((insect) => {
        const count = player.flying[insect];
        if (!count) return '';
        const source = `flying:${insect}`;
        const selectable = ctx.fsrc.has(source);
        const tag = selectable ? 'button' : 'span';
        const attrs = selectable ? ` type='button' data-pergola-act='flutter_source' data-source='${source}'` : '';
        return `<${tag} class='pergola-pill${selectable ? ' is-on' : ''}'${attrs}>${INSECT_ICON[insect]} ×${count}${source === selectedSource ? ' ✓' : ''}</${tag}>`;
      }).join('');
      const sendButton = ctx.placeFlying ? `<div class='pergola-widget-row'><button type='button' class='pergola-btn' data-pergola-act='place_spot' data-component='${selectedComponent}' data-target='flying'>${local('放到飞舞区', 'Send to flying area')}</button></div>` : '';
      return widgetHtml(local('飞舞区', 'Flying area'), `<div class='pergola-widget-row'>${pills || '<span class=\'pergola-muted\'>—</span>'}</div>${sendButton}`, 'flying');
    }

    function widgetsHtml(player, ctx) {
      const dragonflies = ['small', 'medium', 'large'].map((size) => `<span class='pergola-count'>${dragonflySvg(size)}×${player.dragonflies[size]}</span>`).join('');
      const lanterns = LANTERNS.map((lantern) => `<span class='pergola-pill${player.lanterns[lantern] ? ' is-on' : ''}'>${LANTERN_BADGE[lantern]} ${player.lanterns[lantern]}</span>`).join('');
      const usedLanterns = Object.values(player.lanterns_used).reduce((sum, n) => sum + n, 0);
      const pots = view.data.honey_pots.types.map((type) => `<span class='pergola-pot${player.honey_pots[type.id] ? ' is-filled' : ''}'>🍯 ${esc(local(type.zh, type.en))}${player.honey_pots[type.id] ? ' ✓' : ''}</span>`).join('');
      const filled = Object.values(player.honey_pots).filter(Boolean).length;
      const next = view.data.honey_pots.thresholds[filled];
      const potProgress = next == null ? local('已填满', 'all filled') : local('毛茛上的蜜蜂 ' + buttercupBees(player) + ' / ' + next, 'bees on buttercups ' + buttercupBees(player) + ' / ' + next);
      const leafCounts = {};
      player.leaves.forEach((id) => { const color = maps.leaf[id]?.color; if (color) leafCounts[color] = (leafCounts[color] || 0) + 1; });
      const leaves = view.data.leaf_colors.map((color) => `<span class='pergola-count'><span class='pergola-leaf' style='background:${LEAF_COLORS[color]}'></span>${leafCounts[color] || 0}</span>`).join('');
      const drops = player.cascade.drops.map((node, index) => `<span class='pergola-count'>💧${index + 1} ${esc(nodeLabel(node))}</span>`).join('');
      const bonuses = player.cascade.bonuses.map((bonus) => `<span class='pergola-pill is-on'>${esc(bonusName(bonus))}</span>`).join('');
      const lily = player.frog.lily;
      const usedReq = player.frog.requirements_used.map((req) => esc(requirementName(req))).join(', ');
      return [
        flyingWidgetHtml(player, ctx),
        widgetHtml(local('蜻蜓', 'Dragonflies'), `<div class='pergola-widget-row'>${dragonflies}</div>`, 'dragonfly'),
        widgetHtml(local('灯笼', 'Lanterns'), `<div class='pergola-widget-row'>${lanterns}<span class='pergola-muted'>${local('已用', 'used')} ${usedLanterns}</span></div>`, 'lantern'),
        widgetHtml(local('蜜罐', 'Honey pots'), `<div class='pergola-widget-row'>${pots}</div><div class='pergola-widget-row'><span class='pergola-muted'>${potProgress}</span></div>`, 'honey_pot'),
        widgetHtml(`${local('叶片', 'Leaves')} · ${player.leaves.length}`, `<div class='pergola-widget-row'>${leaves}</div>`, 'leaves'),
        widgetHtml(local('瀑布', 'Cascade'), `<div class='pergola-widget-row'>${drops}</div><div class='pergola-widget-row'>${bonuses || `<span class='pergola-muted'>${local('还没有加成板', 'no bonus tile yet')}</span>`}</div>`, 'cascade'),
        widgetHtml(local('青蛙', 'Frog'), `<div class='pergola-widget-row'>🐸 ${lily ? esc(lilyLabel(lily)) : local('还在花园里', 'still in the garden')}</div>${usedReq ? `<div class='pergola-widget-row'><span class='pergola-muted'>${local('已用条件', 'used')}: ${usedReq}</span></div>` : ''}`, 'frog'),
      ].join('');
    }

    function renderGarden() {
      const player = inspected();
      const ctx = interaction(player);
      byId('Garden').innerHTML = `<div class='pergola-garden-head'><strong>${esc(player.name)}${player.player_id === view.you ? ' · You' : ''}</strong>`
        + `<span class='pergola-muted' ${ATTRIBUTE}='score'>${local('实时总分', 'Live total')} ${player.score.total}</span></div>`
        + `<div class='pergola-zones'>${hollyZoneHtml(player, ctx)}${magnoliaZoneHtml(player, ctx)}${buttercupZoneHtml(player, ctx)}${lavenderZoneHtml(player, ctx)}</div>`
        + `<div class='pergola-widgets'>${widgetsHtml(player, ctx)}</div>`;
    }

    function pondSvg(player) {
      const mine = myTurn() && player.player_id === view.you;
      const targets = view.targets?.frog || [];
      const lilies = view.data.pond.lilies;
      let out = `<svg class='pergola-board-svg' viewBox='0 0 100 100' role='img' aria-label='${local('池塘', 'Pond')}'>`;
      lilies.forEach((lily) => lily.neighbors.forEach((neighbor) => {
        if (lily.id >= neighbor) return;
        const other = maps.lily[neighbor];
        out += `<line x1='${lily.x}' y1='${lily.y}' x2='${other.x}' y2='${other.y}' stroke='#7fb4d6' stroke-width='0.7' stroke-dasharray='2 1.5'/>`;
      }));
      lilies.forEach((lily) => {
        const legal = mine && can('jump_frog') && targets.includes(lily.id);
        const stack = view.pond[lily.id] || [];
        const key = lily.kind === 'insect' ? 'lily_insect' : 'lily_dragonfly';
        out += `<g class='pergola-node${legal ? ' is-target' : ''}' ${ATTRIBUTE}='${key}'${legal ? ` data-pergola-act='jump' data-lily='${lily.id}' role='button' tabindex='0'` : ''}>`;
        out += `<ellipse class='pergola-node-shape' cx='${lily.x}' cy='${lily.y}' rx='9' ry='6.5' fill='#9ad3a9' stroke='#4d9a6a' stroke-width='0.7'/>`;
        if (lily.kind === 'insect') out += `<text class='pergola-node-emoji' x='${lily.x}' y='${lily.y + 2.2}'>${INSECT_ICON[lily.insect]}</text>`;
        else out += `<text x='${lily.x}' y='${lily.y - 8}'>${esc(requirementName(lily.requirement))} ×${view.data.pond.requirement_min}</text>`;
        if (stack.length) out += `<text x='${lily.x}' y='${lily.y + 11.5}'>${dragonflySize(stack[0])}${stack.length > 1 ? '×' + stack.length : ''}</text>`;
        if (player.frog.lily === lily.id) out += `<text class='pergola-node-emoji' x='${lily.x + 7}' y='${lily.y - 3}'>🐸</text>`;
        out += '</g>';
      });
      return `${out}</svg>`;
    }

    function cascadeSvg(player) {
      const mine = myTurn() && player.player_id === view.you;
      const cascade = view.data.cascade;
      const nodes = [cascade.start, ...cascade.nodes, cascade.end];
      const options = view.targets?.water || [];
      const destinations = new Set(options.filter((option) => option.drop === selectedDrop).map((option) => option.to));
      let out = `<svg class='pergola-board-svg' viewBox='0 0 100 100' role='img' aria-label='${local('瀑布', 'Cascade')}'>`;
      nodes.forEach((node) => (node.next || []).forEach((next) => {
        const target = maps.cascade[next];
        out += `<line x1='${node.x}' y1='${node.y}' x2='${target.x}' y2='${target.y}' stroke='#7fb4d6' stroke-width='1'/>`;
      }));
      nodes.forEach((node) => {
        const legal = mine && can('move_drop') && destinations.has(node.id);
        const attrs = legal ? ` data-pergola-act='drop_node' data-to='${node.id}' role='button' tabindex='0'` : '';
        out += `<g class='pergola-node${legal ? ' is-target' : ''}'${attrs}>`;
        if (node.id === 'end') {
          out += `<ellipse class='pergola-node-shape' cx='${node.x}' cy='${node.y}' rx='13' ry='6' fill='#9fd0ef' stroke='#4f93c4' stroke-width='0.8'/>`;
          out += `<text x='${node.x}' y='${node.y + 1.6}'>${local('池底', 'Bottom')}</text>`;
        } else {
          out += `<circle class='pergola-node-shape' cx='${node.x}' cy='${node.y}' r='${node.id === 'start' ? 5.5 : 5}' fill='${node.id === 'start' ? '#cfe9f7' : '#ffffff'}' stroke='#4f93c4' stroke-width='0.8'/>`;
          if (node.insect) out += `<text class='pergola-node-emoji' x='${node.x}' y='${node.y + 2.1}'>${INSECT_ICON[node.insect]}</text>`;
          else out += `<text x='${node.x}' y='${node.y + 1.6}'>S</text>`;
        }
        out += '</g>';
      });
      player.cascade.drops.forEach((nodeId, index) => {
        const node = maps.cascade[nodeId];
        if (!node) return;
        const offset = index === 0 ? -5.5 : 5.5;
        out += `<text class='pergola-node-emoji' x='${node.x + offset}' y='${node.y - 4}'${index === selectedDrop ? ` style='font-size:7.5px'` : ''}>💧</text>`;
      });
      const bonuses = player.cascade.bonuses.map((bonus) => esc(bonusName(bonus))).join(' · ');
      if (bonuses) out += `<text x='50' y='98'>${bonuses}</text>`;
      return `${out}</svg>`;
    }

    function renderShared() {
      const player = inspected();
      const piles = view.leaf_piles.map((count, index) => {
        const legal = myTurn() && can('take_leaf') && (view.targets?.leaf_piles || []).includes(index);
        return `<button type='button' class='pergola-pile${legal ? ' is-target' : ''}' data-pergola-act='leaf' data-pile='${index}'${legal ? '' : ' disabled'} ${ATTRIBUTE}='leaf_pile'>`
          + `<span class='pergola-pile-face' aria-hidden='true'>🍃</span><span>${local('第 ' + (index + 1) + ' 堆', 'Pile ' + (index + 1))}</span><b>${count}</b></button>`;
      }).join('');
      const supply = Object.entries(view.supply).map(([id, count]) => `<div class='pergola-supply-item'>${componentIcon(id)}<span>${esc(componentName(id))} · ${count}</span></div>`).join('');
      byId('Shared').innerHTML = `<div class='pergola-card' ${ATTRIBUTE}='pond'><h3 class='pergola-card-title'>${local('池塘', 'Pond')}</h3>${pondSvg(player)}</div>`
        + `<div class='pergola-card' ${ATTRIBUTE}='cascade'><h3 class='pergola-card-title'>${local('瀑布', 'Cascade')} <span class='pergola-muted' ${ATTRIBUTE}='cascade_bonus'>${local('加成板', 'Bonus tiles')}</span></h3>${cascadeSvg(player)}</div>`
        + `<div class='pergola-card'><h3 class='pergola-card-title'>${local('叶片堆', 'Leaf piles')}</h3><div class='pergola-piles'>${piles}</div></div>`
        + `<details class='pergola-card' data-pergola-details='supply'><summary class='pergola-card-title' ${ATTRIBUTE}='supply'>${local('剩余组件', 'Supply')}</summary><div class='pergola-supply'>${supply}</div></details>`;
    }

    function detailHtml(player, score) {
      if (!score) return '';
      const counts = score.counts;
      const pots = Object.entries(score.pots).map(([pot, points]) => `${esc(potName(pot))} ${points}`).join(' · ');
      const bonuses = Object.entries(score.bonuses).map(([bonus, points]) => `${esc(bonusName(bonus))} ${points}`).join(' · ');
      const items = [
        `${local('蜀葵 黄/红/蓝', 'Hollyhocks Y/R/B')}: ${score.holly_counts.yellow}/${score.holly_counts.red}/${score.holly_counts.blue}`,
        `${local('蝴蝶', 'Butterflies')} ${counts.butterfly} · ${local('瓢虫', 'Ladybugs')} ${counts.ladybug} · ${local('蜜蜂', 'Bees')} ${counts.bee}`,
        `${local('满员的花', 'Full flowers')}: ${counts.full_flowers}`,
        `${local('薰衣草叶', 'Lavender leaves')}: ${counts.lavender_leaves}`,
        `${local('蜻蜓 小/中/大', 'Dragonflies S/M/L')}: ${player.dragonflies.small}/${player.dragonflies.medium}/${player.dragonflies.large}`,
        `${local('叶片', 'Leaves')}: ${counts.leaves} (${counts.leaf_colors} ${local('色', 'colors')})`,
        `${local('灯笼', 'Lanterns')}: ${counts.lanterns} (${local('已用', 'used')} ${counts.lanterns_used})`,
        `${local('蜜罐', 'Pots')}: ${pots || '—'}`,
        `${local('瀑布加成', 'Cascade bonuses')}: ${bonuses || '—'}`,
      ];
      return `<div class='pergola-detail'><h4>${esc(player.name)} · ${score.total}</h4><ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul></div>`;
    }

    function roundReviewHtml() {
      const rows = view.round_summary.map((row) => {
        const player = playerById(row.player_id);
        const ready = view.review_ready.includes(row.player_id);
        return `<tr><th>${esc(player?.name || row.player_id)}</th><td>${row.delta >= 0 ? '+' : ''}${row.delta}</td><td>${row.total}</td><td>${ready ? '✓' : '…'}</td></tr>`;
      }).join('');
      const done = view.review_ready.includes(view.you);
      return `<h3>${local('第 ' + view.round + ' 轮结束', 'Round ' + view.round + ' complete')}</h3>`
        + `<div class='pergola-table-wrap'><table class='pergola-table'><thead><tr><th>${local('玩家', 'Player')}</th><th>${local('本轮', 'This round')}</th><th>${local('总分', 'Total')}</th><th>${local('已确认', 'Ready')}</th></tr></thead><tbody>${rows}</tbody></table></div>`
        + `<div class='pergola-review-actions'><button type='button' class='pergola-btn pergola-btn-primary' data-pergola-act='next_round' ${ATTRIBUTE}='next_round'${done || inFlight ? ' disabled' : ''}>Next Round</button>`
        + `<span class='pergola-ready'>${done ? local('已确认，等待其他玩家。', 'Confirmed. Waiting for the others.') : local('所有玩家确认后进入下一轮。', 'Play continues when everyone has confirmed.')}</span></div>`;
    }

    function finalReviewHtml() {
      const players = view.players;
      const head = `<tr><th>${local('分项', 'Category')}</th>${players.map((player) => `<th>${esc(player.name)}</th>`).join('')}</tr>`;
      const rows = CATEGORIES.map(([key, zh, en]) => {
        const cells = players.map((player) => `<td>${view.scores[player.player_id]?.[key] ?? 0}</td>`).join('');
        return `<tr${key === 'total' ? ' class=\'is-total\'' : ''}><th>${local(zh, en)}</th>${cells}</tr>`;
      }).join('');
      const details = players.map((player) => detailHtml(player, view.scores[player.player_id])).join('');
      const done = view.review_ready.includes(view.you);
      const winners = view.winner.map((id) => playerById(id)?.name).filter(Boolean).join(', ');
      const actions = view.game_over
        ? `<button type='button' class='pergola-btn pergola-btn-primary' data-pergola-act='play_again' ${ATTRIBUTE}='play_again'>Play Again</button>`
          + `<span class='pergola-ready'>${local('所有人已确认，可以再来一局。', 'Everyone has confirmed. Ready for another game.')}</span>`
        : `<button type='button' class='pergola-btn pergola-btn-primary' data-pergola-act='confirm_end' ${ATTRIBUTE}='confirm'${done || inFlight ? ' disabled' : ''}>Confirm Results</button>`
          + `<span class='pergola-ready'>${done ? local('已确认，等待其他玩家。', 'Confirmed. Waiting for the others.') : local('所有人确认后才会出现 Play Again。', 'Play Again appears here after everyone confirms.')}</span>`;
      return `<h3 ${ATTRIBUTE}='final'>${local('终局计分', 'Final scoring')}</h3>`
        + (winners ? `<div class='pergola-winner'>${local('获胜', 'Winner')}: ${esc(winners)}</div>` : '')
        + `<div class='pergola-table-wrap'><table class='pergola-table'><thead>${head}</thead><tbody>${rows}</tbody></table></div>`
        + `<div class='pergola-details'>${details}</div>`
        + `<div class='pergola-review-actions'>${actions}</div>`;
    }

    function renderReview() {
      const box = byId('Review');
      if (view.stage === 'playing') {
        box.classList.add('hidden');
        box.innerHTML = '';
        return;
      }
      box.classList.remove('hidden');
      box.innerHTML = view.stage === 'round_review' ? roundReviewHtml() : finalReviewHtml();
    }

    function moveText(entry) {
      const player = playerById(entry.player_id);
      const head = `R${entry.round} · ${player ? player.name : entry.player_id} · `;
      switch (entry.type) {
        case 'choose_tool': return head + toolTypeName(maps.tool[entry.tool]?.type) + ' → ' + actionLabel(entry.action_kind);
        case 'place': return head + local('放置 ', 'Placed ') + componentName(entry.component);
        case 'flutter_move': return head + local('飞舞 ', 'Flutter ') + spotLabel(entry.source) + ' → ' + spotLabel(entry.target);
        case 'take_leaf': return head + local('抽叶片（第 ' + (entry.pile + 1) + ' 堆）', 'Drew a leaf (pile ' + (entry.pile + 1) + ')');
        case 'take_insect': return head + local('拿 1 只 ', 'Took 1 ') + insectName(entry.insect);
        case 'move_drop': return head + local('水滴 ', 'Drop ') + (entry.drop + 1) + ' → ' + nodeLabel(entry.to);
        case 'jump_frog': return head + local('青蛙跳到 ', 'Frog hopped to ') + lilyLabel(entry.lily);
        case 'use_lantern': return head + local('点亮 ', 'Lit ') + lanternName(entry.lantern);
        case 'fill_pot': return head + local('填满 ', 'Filled ') + potName(entry.pot);
        case 'end_action': return head + local('结束行动', 'Ended the action');
        case 'end_turn': return head + local('结束回合', 'Ended the turn');
        case 'next_round': return head + local('确认本轮', 'Confirmed the round');
        case 'confirm_end': return head + local('确认终局', 'Confirmed the final results');
        default: return head + entry.type;
      }
    }

    function captureDetails() {
      const state = {};
      panel.querySelectorAll('details').forEach((node) => {
        state[node.dataset.pergolaDetails || node.className] = node.open;
      });
      return state;
    }

    function restoreDetails(state) {
      panel.querySelectorAll('details').forEach((node) => {
        if (state[node.dataset.pergolaDetails || node.className]) node.open = true;
      });
    }

    function render() {
      if (!view) return;
      hideTip();
      const details = captureDetails();
      renderTopbar();
      renderStatus();
      renderActions();
      renderGarden();
      renderShared();
      renderReview();
      byId('Log').innerHTML = (view.history || []).slice(-40).reverse().map((entry) => `<li>${esc(moveText(entry))}</li>`).join('');
      restoreDetails(details);
      if (typeof updateRoomControlsTurnIndicator === 'function') updateRoomControlsTurnIndicator();
      explain.refresh();
      hintWidget.refresh();
    }

    function populateChallenges() {
      const select = byId('Challenge');
      if (!select) return;
      const current = select.value || '10';
      select.innerHTML = CHALLENGES.map((challenge) => `<option value='${challenge.id}'>${esc(local(challenge.zh, challenge.en))} (${challenge.przemek} / ${challenge.golab})</option>`).join('');
      select.value = current;
    }

    function showTable(visible) {
      byId('Lobby').classList.toggle('hidden', visible);
      byId('Table').classList.toggle('hidden', !visible);
    }

    function renderState(payload) {
      if (payload?.game_type !== GAME_ID || !payload.view || payload.room_id !== currentRoomState?.room_id || currentRoomState.game_type !== GAME_ID) return;
      const next = payload.view;
      const nextSignature = JSON.stringify([payload.room_id, next.you, next.step, next.review_ready, next.stage]);
      if (nextSignature !== signature) {
        selectedSource = null;
        waterChoice = { insect: null, bonus: null };
      }
      signature = nextSignature;
      activeRoom = payload.room_id;
      view = next;
      indexCatalog(next.data);
      if (!playerById(inspectedId)) inspectedId = next.you || next.players[0]?.player_id;
      if (!next.turn.pending.includes(selectedComponent)) selectedComponent = null;
      inFlight = false;
      clearTimeout(requestTimer);
      byId('ConfigBox').classList.add('hidden');
      byId('ConfigBox').setAttribute('aria-hidden', 'true');
      showTable(true);
      render();
    }

    function syncRoom(room) {
      const active = room?.game_type === GAME_ID;
      const lobby = active && room.status === 'lobby';
      byId('ConfigBox').classList.toggle('hidden', !lobby);
      byId('ConfigBox').setAttribute('aria-hidden', String(!lobby));
      byId('Challenge').disabled = !lobby;
      if (!active || activeRoom !== room.room_id || lobby) {
        if (active && activeRoom !== room.room_id && room.game_config?.challenge) byId('Challenge').value = String(room.game_config.challenge);
        activeRoom = active ? room.room_id : null;
        view = null;
        inspectedId = null;
        signature = null;
        selectedComponent = null;
        selectedSource = null;
        waterChoice = { insect: null, bonus: null };
        inFlight = false;
        clearTimeout(requestTimer);
        hideTip();
        help.close();
        explain.exit();
        hintWidget.close();
        showTable(false);
      }
    }

    function handleAct(act, data) {
      if (!view || inFlight) return;
      switch (act) {
        case 'inspect':
          inspectedId = data.player;
          selectedSource = null;
          render();
          break;
        case 'tool':
          send({ type: 'choose_tool', slot: Number(data.slot) });
          break;
        case 'tool_override':
          send({ type: 'choose_tool', slot: Number(data.slot), action: data.action });
          break;
        case 'place_direct':
          send({ type: 'place', component: data.component });
          break;
        case 'select_component':
          selectedComponent = data.component;
          selectedSource = null;
          render();
          break;
        case 'place_choice':
          send({ type: 'place', component: data.component, choice: data.choice });
          break;
        case 'place_spot':
          if (data.component || selectedComponent) send({ type: 'place', component: data.component || selectedComponent, target: data.target });
          break;
        case 'flutter_source':
          selectedSource = selectedSource === data.source ? null : data.source;
          render();
          break;
        case 'flutter_target':
          if (selectedSource) send({ type: 'flutter_move', source: selectedSource, target: data.target });
          break;
        case 'leaf':
          send({ type: 'take_leaf', pile: Number(data.pile) });
          break;
        case 'free_insect':
          send({ type: 'take_insect', insect: data.insect });
          break;
        case 'pick_drop':
          selectedDrop = Number(data.drop);
          waterChoice = { insect: null, bonus: null };
          render();
          break;
        case 'drop_move':
          send({ type: 'move_drop', drop: Number(data.drop), to: data.to });
          break;
        case 'water_insect':
          waterChoice.insect = data.insect;
          render();
          break;
        case 'water_bonus':
          waterChoice.bonus = data.bonus;
          render();
          break;
        case 'drop_bottom':
          if (waterChoice.insect && waterChoice.bonus) send({ type: 'move_drop', drop: Number(data.drop), to: 'end', insect: waterChoice.insect, bonus: waterChoice.bonus });
          break;
        case 'drop_node': {
          const option = (view.targets?.water || []).find((entry) => entry.drop === selectedDrop && entry.to === data.to);
          if (!option) break;
          if (!option.bottom) send({ type: 'move_drop', drop: option.drop, to: option.to });
          else if (waterChoice.insect && waterChoice.bonus) send({ type: 'move_drop', drop: option.drop, to: 'end', insect: waterChoice.insect, bonus: waterChoice.bonus });
          break;
        }
        case 'jump':
          send({ type: 'jump_frog', lily: data.lily });
          break;
        case 'lantern':
          send({ type: 'use_lantern', lantern: data.lantern });
          break;
        case 'pot':
          send({ type: 'fill_pot', pot: data.pot });
          break;
        case 'end_action':
          send({ type: 'end_action' });
          break;
        case 'end_turn':
          send({ type: 'end_turn' });
          break;
        case 'next_round':
          send({ type: 'next_round' });
          break;
        case 'confirm_end':
          send({ type: 'confirm_end' });
          break;
        case 'play_again':
          if (typeof emitRoomStart === 'function') emitRoomStart();
          else socket.emit('room:start', { room_id: roomId, config: getPergolaConfig() });
          break;
        default:
          break;
      }
    }

    byId('HintBtn').addEventListener('click', () => hintWidget.open());
    byId('HelpBtn').addEventListener('click', () => { hintWidget.close(); explain.exit(); help.open(); });
    byId('ExplainBtn').addEventListener('click', () => { hintWidget.close(); explain.toggle(); });
    byId('Challenge').addEventListener('change', () => {});

    document.addEventListener('pointerdown', (event) => {
      if (!panel.contains(event.target)) return;
      suppressClick = false;
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    }, true);
    document.addEventListener('pointermove', (event) => {
      if (gesture?.id === event.pointerId && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 10) gesture.moved = true;
    }, true);
    document.addEventListener('pointerup', (event) => {
      if (!gesture || event.pointerId !== gesture.id) return;
      suppressClick = gesture.moved;
      gesture = null;
    }, true);
    document.addEventListener('pointercancel', () => { suppressClick = true; gesture = null; }, true);

    panel.addEventListener('click', (event) => {
      if (suppressClick) {
        suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (explain.isActive()) return;
      const node = event.target.closest?.('[data-pergola-act]');
      if (node && panel.contains(node) && !node.disabled) {
        hideTip();
        handleAct(node.dataset.pergolaAct, node.dataset);
        return;
      }
      const interactive = event.target.closest?.('button, a, select, input, textarea, summary, [contenteditable="true"]');
      if (interactive && panel.contains(interactive)) {
        hideTip();
        return;
      }
      const labelled = event.target.closest?.('[title]');
      if (labelled && panel.contains(labelled) && !labelled.closest('button, a, select, input, textarea, summary')) {
        showTip(labelled.getAttribute('title'), labelled);
        return;
      }
      hideTip();
      if (selectedSource) {
        selectedSource = null;
        render();
      }
    });
    panel.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const node = event.target.closest?.('g[data-pergola-act]');
      if (!node) return;
      event.preventDefault();
      handleAct(node.dataset.pergolaAct, node.dataset);
    });
    document.addEventListener('keydown', (event) => {
      if (currentGameType !== GAME_ID || event.key !== 'Escape' || hintWidget.isOpen()) return;
      hideTip();
      if (selectedSource) {
        selectedSource = null;
        if (view) render();
      }
    });
    document.addEventListener('obg:help-lang', () => { populateChallenges(); if (view) render(); });

    socket.on('room:state', syncRoom);
    socket.on('system:error', () => { if (inFlight) { inFlight = false; clearTimeout(requestTimer); render(); } });
    socket.on('disconnect', () => { inFlight = false; clearTimeout(requestTimer); if (view) render(); });

    window.getPergolaConfig = () => ({ challenge: Number(byId('Challenge').value) || 10 });
    window.renderPergolaGameState = renderState;
    window.showPergolaHeaderActions = (show) => {
      byId('HeaderActions').style.display = show ? 'flex' : 'none';
      if (!show) {
        help.close();
        explain.exit();
        hintWidget.close();
      }
    };

    populateChallenges();
    if (typeof currentRoomState !== 'undefined') syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== 'undefined' && currentRoomState?.game_type === GAME_ID && currentRoomState.status !== 'lobby') renderState(lastGameStatePayload);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
