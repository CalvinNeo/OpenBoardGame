(function () {
  "use strict";
  const GAME_ID = "cat_sunday";
  const PREFIX = "catSunday";
  const CLASS = "cs";
  const ATTR = "data-cs-explain";
  const SEAT_COLORS = ["#e0524c", "#2f7fd1", "#2f9e62", "#d99a1c", "#8b55c9", "#0e9aa7", "#c2577a", "#6b8e23"];
  const CAR_SCORES = [0, 1, 3, 6, 10, 15];
  const ZONE_META = {
    pink: { emoji: "🌸", zh: "叠叠区", en: "Cat tree", sign: "1·2" },
    green: { emoji: "🚂", zh: "车车区", en: "Cars", sign: "3·4" },
    yellow: { emoji: "🥫", zh: "罐罐区", en: "Cans", sign: "5·6" },
    blue: { emoji: "🎏", zh: "鲤鱼旗", en: "Flags", sign: "5·6" }
  };
  const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const lang = () => (typeof window.obgHelpLang === "function" ? window.obgHelpLang() : "zh");
  const t = (zh, en) => (lang() === "en" ? en : zh);
  const refKey = (ref) => ref.zone + ":" + ref.facility + ":" + ref.cell;

  const HELP_SHOTS = {
    boardDesktop: "/static/assets/cat_sunday/help_board_desktop.png?v=1",
    boardTop: "/static/assets/cat_sunday/help_board_mobile_top.png?v=1",
    boardBottom: "/static/assets/cat_sunday/help_board_mobile_bottom.png?v=1",
    confirm: "/static/assets/cat_sunday/help_confirm_mobile.png?v=1",
    end: "/static/assets/cat_sunday/help_end_mobile.png?v=1",
  };
  // images: [className, src]; an empty className shows the image on every screen.
  const helpShot = (images, alt, legend, narrow) =>
    "<figure class='" + CLASS + "-help-figure" + (narrow ? " " + CLASS + "-help-narrow" : "") + "'>"
    + images.map((image) => "<img" + (image[0] ? " class='" + image[0] + "'" : "") + " src='" + image[1] + "' alt=\"" + escape(alt) + "\">").join("")
    + "<figcaption><ol class='" + CLASS + "-help-legend'>" + legend.map((line) => "<li>" + escape(line) + "</li>").join("") + "</ol></figcaption></figure>";
  const BOARD_IMAGES = [
    [CLASS + "-help-desktop", HELP_SHOTS.boardDesktop],
    [CLASS + "-help-mobile", HELP_SHOTS.boardTop],
    [CLASS + "-help-mobile", HELP_SHOTS.boardBottom],
  ];

  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "喵星人的星期天", en: "Cat's Sunday" },
    basic: {
      win: {
        zh: "把骰子数字填进自己的记录纸，四个区域分别计分，游戏结束时总分最高的人获胜。",
        en: "Write dice numbers on your own sheet, score each of the four zones, and the highest total when the game ends wins.",
      },
      turn: {
        zh: "每回合持骰子玩家掷三颗骰子，藏起一颗当调皮骰子，公开另外两颗。所有人先把公开骰填进合法空格，再把调皮骰子填进它指定的区域。",
        en: "Each round the dice holder rolls three dice, hides one as the naughty die and shows the other two. Everyone writes the two public dice into legal cells, then writes the naughty die into the zone it points to.",
      },
      key: {
        zh: "公开骰只能填合法位置，填不了就只能放弃，这一回合结束后游戏结束。调皮骰子即使破坏规则也必须填，所以要提前给四个区域留出余地。",
        en: "Public dice only fit legal cells, and a die that cannot be placed must be given up, which ends the game after the round. The naughty die must be written even when it breaks the rules, so leave room in all four zones.",
      },
    },
    sections: [
      {
        id: "flow",
        label: { zh: "流程", en: "Flow" },
        html: {
          zh: "<p>每个回合按下面三步进行。</p>"
            + "<p><b>1. 掷骰和藏骰子。</b>持骰子玩家掷三颗骰子，用手挡住不让别人看，然后选一颗藏起来，这颗叫调皮骰子，另外两颗公开给所有人。不是持骰子玩家时，骰子区只看得到公开的两颗。</p>"
            + helpShot(BOARD_IMAGES, "牌桌全貌：骰子区、自己的记录纸和其他玩家的记录纸", [
              "回合数和现在该做什么",
              "公开的两颗骰子，所有人都要填",
              "调皮骰子，公开前显示问号",
              "自己的记录纸：叠叠区(🌸)、车车区(🚂)、罐罐区(🥫)、鲤鱼旗(🎏)",
              "其他玩家的记录纸，点名字切换查看",
              "💡 Hint 提示和 ? Help 规则",
            ])
            + "<p><b>2. 填公开骰子。</b>所有人把两颗公开骰子填进自己记录纸上符合规则的空格。蓝色虚线格是这颗骰子现在能填的位置，点一下会在格子上弹出原地确认：Write 写入，Cancel 或点周围空白取消。</p>"
            + helpShot([["", HELP_SHOTS.confirm]], "填骰子时的原地确认蒙版", [
              "蓝色虚线格：这颗骰子可以填的合法位置",
              "Write 2：把 2 写进选中的格子",
              "Cancel：取消选择，点周围空白也可以",
            ], true)
            + "<p><b>3. 填调皮骰子。</b>公开调皮骰子后，它的点数决定所有人必须填哪个区域：1 或 2 填进叠叠区(🌸)，3 或 4 填进车车区(🚂)，5 或 6 由持骰子玩家在罐罐区(🥫)和鲤鱼旗(🎏)里二选一。调皮骰子即使破坏顺序也必须填；指定房间里没有空格时自动跳过。</p>"
            + "<p>所有人填完后，界面会列出每个人这一步填了什么。每个人都点 Next Round 之后，骰子传给左手边的玩家，开始下一回合。</p>"
            + "<p>游戏结束时，终局面板会逐人逐项列出得分。每个人都点 Confirm final scores 之后，才会出现 Play Again。</p>"
            + helpShot([["", HELP_SHOTS.end]], "终局计分面板", [
              "每位玩家的四个区域得分和总分，点一下展开",
              "逐项明细：填了什么、判定结果、这一项的分数",
              "Confirm final scores：所有人都确认后才出现 Play Again",
            ], true),
          en: "<p>Each round follows three steps.</p>"
            + "<p><b>1. Roll and hide.</b> The dice holder rolls three dice behind a hand, then hides one of them. That hidden die is the naughty die, and the other two are shown to everyone. When someone else holds the dice, the tray only shows the two public dice.</p>"
            + helpShot(BOARD_IMAGES, "The whole table: the dice tray, your sheet and the other sheets", [
              "Round number and what to do now",
              "The two public dice, everyone writes these",
              "The naughty die, shown as a question mark until it is revealed",
              "Your sheet: cat tree(🌸), cars(🚂), cans(🥫) and flags(🎏)",
              "Other players' sheets, tap a name to switch",
              "💡 Hint and ? Help",
            ])
            + "<p><b>2. Write the public dice.</b> All players write the two public dice into legal cells on their own sheet. A blue dashed cell is a legal spot for that die. Tap it and the cell gets an in-place mask: Write commits, Cancel or a tap on empty space cancels.</p>"
            + helpShot([["", HELP_SHOTS.confirm]], "The in-place confirm mask when writing a die", [
              "Blue dashed cell: a legal spot for this die",
              "Write 2: write the 2 into the selected cell",
              "Cancel: clear the choice, or tap empty space",
            ], true)
            + "<p><b>3. Write the naughty die.</b> Once it is revealed, its value decides which zone everyone must write in: a 1 or 2 goes to the cat tree(🌸), a 3 or 4 goes to the cars(🚂), and a 5 or 6 lets the dice holder choose between the cans(🥫) and the flags(🎏). The naughty die must be written even when it breaks the order, and a player with no open cell in that zone is skipped automatically.</p>"
            + "<p>After everyone has written, the panel lists what each player wrote in this step. The dice pass to the player on the left and the next round begins only after every player taps Next Round.</p>"
            + "<p>When the game ends, the final panel lists every item for every player. Play Again appears only after every player taps Confirm final scores.</p>"
            + helpShot([["", HELP_SHOTS.end]], "The final scoring panel", [
              "Each player's four zone scores and total, tap a row to open it",
              "Item by item: what was written, the result and the points",
              "Confirm final scores: Play Again appears once everyone has confirmed",
            ], true),
        },
      },
      {
        id: "pink",
        label: { zh: "叠叠区", en: "Cat tree" },
        html: {
          zh: "<p>叠叠区(🌸)是四座猫塔（规则书里叫游乐设施），这里按样子分别叫叠叠屋、爬梯、猫屋和猫爬架。骰子数字可以填进任意空格，没有顺序要求。一个设施的所有格子都填上相同的数字时才算完成，被点心(🐟)涂掉的格子不算在内。</p><p>完成的设施按这个数字的点数加分，叠叠屋加 0，爬梯加 2，猫爬架乘 2，猫屋没有额外分数但会立刻得到一条点心(🐟)。</p>",
          en: "<p>The cat tree(🌸) has four cat towers (the rulebook calls them play facilities): the stack house, the ladder, the cat house and the climbing frame. Any die may go into any empty cell and there is no order. A facility is complete when every cell shows the same digit, and a cell crossed out with a treat(🐟) is ignored.</p><p>A completed facility scores that digit once plus its modifier: the stack house adds 0, the ladder adds 2, and the climbing frame doubles it. The cat house adds no points but gives one treat(🐟) right away.</p>",
        },
      },
      {
        id: "green",
        label: { zh: "车车区", en: "Cars" },
        html: {
          zh: "<p>车车区(🚂)有三列车，每列六格，必须从左到右填，而且后面的数字要比前面的数字大，相同也不行。三列车可以同时填。</p><p>填进 6 时，这一列 6 后面的空格全部杠掉，并立刻得到一条点心(🐟)。这列车不能再填，也不能用点心(🐟)涂改。</p><p>如果调皮骰子让数字相同或变小，这列车暂停，不能再往后填，除非用点心(🐟)把那个违规的数字涂掉。计分只看最后一个符合规则的位置，下面的分值依次是 0、1、3、6、10、15。</p>",
          en: "<p>The car zone(🚂) has three cars of six cells. Each car must be filled from left to right and every new digit must be larger than the one before it, equal digits are not allowed. All three cars can be filled at the same time.</p><p>Writing a 6 crosses out every cell to its right and gives one treat(🐟) right away. That car can take no more digits and cannot be changed with a treat(🐟).</p><p>If the naughty die makes the digits equal or smaller, the car pauses and takes no more digits until a treat(🐟) crosses out the offending one. Only the last position that follows the rule scores, and the values under the cells are 0, 1, 3, 6, 10 and 15.</p>",
        },
      },
      {
        id: "cans_flags",
        label: { zh: "罐罐与鲤鱼旗", en: "Cans and flags" },
        html: {
          zh: "<p>罐罐区(🥫)有三组罐罐，每组两罐共四格。必须从最左边一组开始填，这一组四格全部填上（或被点心涂掉）之后才能填右边一组；同一组内的四格没有先后顺序。四格的数字总和是 14 时，三组分别得 5、7、10 分，总和是 15 时得 2 分，被涂掉的格子不计入总和。</p><p>鲤鱼旗(🎏)有六面旗，必须从左到右填，而且后面的数字要比前面的数字小。填完后，如果旗子下面是空格，这个空格就记入本回合调皮骰子的点数作为分数。如果下面是点心(🐟)，就立刻得到一条。</p><p>如果调皮骰子让旗子的数字没有变小，这面旗下面的分数和点心(🐟)都拿不到，鲤鱼旗也会暂停，除非把那个违规的数字涂掉。即使涂掉，违规那面旗下面原本该得的分也拿不回来。</p>",
          en: "<p>The can zone(🥫) has three groups of two cans, four cells per group. You must start with the leftmost group and fill all four of its cells (or cross them out) before the next group opens. Inside a group the four cells can be filled in any order. A group whose four digits add up to 14 scores 5, 7 or 10 points, and a group that adds up to 15 scores 2 points. Crossed-out cells are left out of the sum.</p><p>The flag zone(🎏) has six flags that must be filled from left to right, each digit smaller than the one before it. When a flag has a blank box underneath, that box records this round's naughty die as points. When a flag has a treat(🐟) underneath, you gain one treat(🐟) right away.</p><p>If the naughty die is not smaller than the previous flag, the flag earns neither its box nor its treat(🐟), and the flags pause until a treat(🐟) crosses out the offending digit. Crossing it out does not bring the lost points back.</p>",
        },
      },
      {
        id: "treat",
        label: { zh: "点心", en: "Treats" },
        html: {
          zh: "<p>点心(🐟)用来涂掉一个已经填好的数字，得到后必须立刻用掉，可以放弃但不能留到以后。每个设施整局只能被涂一次，也就是每个叠叠区设施、每列车、每组罐罐、每面鲤鱼旗各一次。</p><p>涂掉数字可以让叠叠区的设施凑成相同数字，也可以让暂停的车或鲤鱼旗恢复。被 6 收尾的车不能再涂改。</p>",
          en: "<p>A treat(🐟) crosses out one digit you have already written. It must be used at once, you may give it up but you cannot keep it. Each facility can only be crossed out once per game, that is once per cat-tree facility, once per car, once per can group and once per flag.</p><p>Crossing out a digit can make a cat-tree facility all equal, and it can restart a paused car or flag line. A car closed by a 6 cannot be changed.</p>",
        },
      },
      {
        id: "scoring",
        label: { zh: "计分", en: "Scoring" },
        html: {
          zh: "<p>公开骰子阶段里只要有人有一颗公开骰子没有合法空格，他就只能放弃这一颗，这一回合的调皮骰子阶段照常进行完，然后游戏结束并计分。调皮骰子自己填不下不会让游戏结束。</p><table class='cs-help-table'><thead><tr><th>区域</th><th>得分方式</th></tr></thead><tbody><tr><td>叠叠区(🌸)</td><td>填满相同数字的设施，按数字得分并加上设施的修正</td></tr><tr><td>车车区(🚂)</td><td>每列车取最后一个符合规则位置下面的分值</td></tr><tr><td>罐罐区(🥫)</td><td>每组总和 14 得 5、7、10 分，总和 15 得 2 分</td></tr><tr><td>鲤鱼旗(🎏)</td><td>每面合规旗子下面的空格记调皮骰子的点数</td></tr></tbody></table><p>四个区域的分数相加，总分最高的人获胜。终局面板会列出每个人的每一项得分，所有人都确认后才能 Play Again。</p>",
          en: "<p>During the public dice step, if a player has no legal cell for one public die, that die must be given up. The naughty die step still finishes, then the game ends and everyone scores. A naughty die that cannot be written never ends the game.</p><table class='cs-help-table'><thead><tr><th>Zone</th><th>How it scores</th></tr></thead><tbody><tr><td>Cat tree(🌸)</td><td>Facilities filled with one digit score that digit plus the modifier</td></tr><tr><td>Cars(🚂)</td><td>Each car scores the value under its last position that follows the rule</td></tr><tr><td>Cans(🥫)</td><td>A group totalling 14 scores 5, 7 or 10, and 15 scores 2</td></tr><tr><td>Flags(🎏)</td><td>Each valid flag scores the naughty die recorded in its box</td></tr></tbody></table><p>Add the four zones together, and the highest total wins. The final panel lists every item for every player, and Play Again unlocks after all players confirm.</p>",
        },
      },
      {
        id: "tips",
        label: { zh: "技巧", en: "Tips" },
        html: {
          zh: "<p>公开骰子只能填合法位置，所以每次填之前先看另一颗骰子还有没有地方放。叠叠区最怕被调皮骰子塞进一个不一样的数字，尽量把还有空格的设施留给相同的数字。</p><p>持骰子玩家能看到所有人的记录纸，藏骰子时要挑一个对手最难受的区域。3 和 4 一定进车车区(🚂)，车上的数字已经很大的玩家最怕它。</p><p>点心(🐟)不要随便用掉，它能把暂停的车或鲤鱼旗救回来。</p><p>开局前可以在 Room Control 勾选 Naughty rule，这是规则书里的调皮规则。四个招牌上的数字会在开局时重掷，每个点数仍然至少对应一个房间，同一点数出现在两个招牌上时由持骰子玩家二选一。</p>",
          en: "<p>Public dice only fit legal cells, so before you write one, check that the other die still has somewhere to go. The cat tree suffers most from a naughty die that breaks a matching set, so keep open facilities for the same digit.</p><p>The dice holder can see every sheet, so hide the die that sends everyone to the zone your opponents dread. A 3 or 4 always goes to the cars(🚂), which hurts players whose cars already show large digits.</p><p>Do not spend a treat(🐟) too early, it can rescue a paused car or flag line.</p><p>Before the game you can tick Naughty rule in Room Control, which is the naughty rule from the rulebook. The numbers on the four signboards are rolled again at the start. Every die value still leads to at least one room, and a value shown on two signboards is chosen between by the dice holder.</p>",
        },
      },
    ],
  };

  const explanations = {
    hint: {
      zh: "提示。告诉你现在可以做什么、当前局势下先做哪一步，以及这么做的理由。",
      en: "Hint. Shows what you can do now, which step to take first in the current situation, and why.",
    },
    tray: {
      zh: "骰子区。左边是本回合公开的两颗骰子，调皮骰子公开前显示问号，公开后会显示它指向的区域。",
      en: "The dice tray. The left group holds the two public dice, the naughty die shows a question mark until it is revealed and then shows which zone it points to.",
    },
    dice_roll: {
      zh: "持骰子玩家刚掷出的三颗骰子。点其中一颗并确认 Hide，就把它藏成调皮骰子，另外两颗会公开给所有人。",
      en: "The three dice just rolled by the dice holder. Tap one and confirm Hide to make it the naughty die, the other two become public.",
    },
    dice_public: {
      zh: "公开的两颗骰子。所有人必须把它们填进自己记录纸上的合法空格。先点一颗骰子，再点记录纸上高亮的格子。",
      en: "The two public dice. Everyone must write both into legal cells on their own sheet. Tap a die first, then tap a highlighted cell.",
    },
    dice_naughty: {
      zh: "调皮骰子。持骰子玩家先把它藏起来，等所有人填完公开骰子后再公开，它的点数决定所有人必须填哪个区域。",
      en: "The naughty die. The dice holder hides it first and reveals it after everyone has written the public dice. Its value decides which zone everyone must write in.",
    },
    sign: {
      zh: "调皮骰子指定的区域，由招牌上的数字决定。标准招牌是 1·2 / 3·4 / 5·6 / 5·6。开局勾选 Naughty rule 后招牌数字会被重掷，以每个区域标题旁显示的数字为准。",
      en: "The zone chosen for the naughty die, read from the signboards. The printed boards are 1·2 / 3·4 / 5·6 / 5·6. When Naughty rule is ticked at the start, the numbers are rolled again and the ones next to each zone title apply.",
    },
    choose_zone: {
      zh: "调皮骰子是 5 或 6，它可以进罐罐区或鲤鱼旗。点一个区域再确认 Choose，持骰子玩家的选择对所有人生效。",
      en: "The naughty die is a 5 or 6, so it may go to the cans or the flags. Tap a zone and confirm Choose, the dice holder's choice applies to everyone.",
    },
    treats: {
      zh: "点心。得到后必须立刻涂掉一个已填的数字，或者点 Skip Treat 放弃。每个设施整局只能涂一次。",
      en: "A treat. You must cross out one written digit right away, or tap Skip Treat to give it up. Each facility can only be crossed out once per game.",
    },
    skip_treat: {
      zh: "放弃这条点心。点心不能保留，不用就只能放弃。",
      en: "Give up this treat. Treats cannot be kept, so an unused one is lost.",
    },
    give_up: {
      zh: "放弃这颗公开骰子。只有在没有任何合法空格时才能点，点了之后本回合结束时游戏结束。",
      en: "Give up this public die. You can only do this when no legal cell is left, and the game ends when this round finishes.",
    },
    sheet: {
      zh: "你自己的记录纸。四个区域各自有填法，虚线高亮的格子是当前选中的骰子可以填的位置，点一下会出现 Write 和 Cancel。",
      en: "Your own sheet. Each of the four zones has its own rule, dashed cells are the legal spots for the selected die, and tapping one shows Write and Cancel.",
    },
    zone_pink: {
      zh: "叠叠区。四个设施可以随便填空格，只有整个设施填满相同数字才得分，涂掉的格子不算在内。",
      en: "The cat tree. Any die may go into any empty cell, and a facility only scores when every cell shows the same digit. Crossed-out cells are ignored.",
    },
    zone_green: {
      zh: "车车区。三列车都从左到右填，数字必须越来越大。填 6 会杠掉后面的格子并给一条点心，违规的数字会让这列车暂停。",
      en: "The cars. Each car fills left to right and digits must keep growing. A 6 crosses out the rest and gives a treat, and a digit that breaks the order pauses the car.",
    },
    zone_yellow: {
      zh: "罐罐区。每组两罐四格，必须先填满最左边一组（组内四格不分先后），才能填右边一组。四格总和 14 得 5、7、10 分，总和 15 得 2 分。",
      en: "The cans. Each group has two cans of four cells. You must finish the leftmost group first, in any cell order, before the next group opens. A total of 14 scores 5, 7 or 10, and a total of 15 scores 2.",
    },
    zone_blue: {
      zh: "鲤鱼旗。六面旗从左到右填，数字必须越来越小。奇数位置的旗子下面记本回合调皮骰子的点数，偶数位置给一条点心。",
      en: "The flags. Six flags fill left to right and digits must keep shrinking. Odd flags record this round's naughty die in the box below, and even flags give a treat.",
    },
    others: {
      zh: "其他玩家的记录纸。所有人的记录纸都是公开的，点名字可以切换查看某一位玩家的四个区域和当前总分。",
      en: "The other players' sheets. Every sheet is open information, tap a name to switch between players and see their four zones and current total.",
    },
    review: {
      zh: "回合结束和终局的结算面板。这里列出每个人刚才填了什么，以及四个区域每一项的得分。",
      en: "The round and final scoring panel. It lists what everyone just wrote and how each item in the four zones scored.",
    },
    next_round: {
      zh: "开始下一回合。所有玩家都点过之后，骰子才会传给左手边的玩家。",
      en: "Start the next round. The dice only pass to the left once every player has tapped it.",
    },
    confirm_end: {
      zh: "确认最终计分。所有玩家都确认后才会出现 Play Again。",
      en: "Confirm the final scores. Play Again appears only after every player has confirmed.",
    },
    play_again: {
      zh: "用同样的玩家重新开一局，所有记录纸清空。",
      en: "Start a fresh game with the same players and empty sheets.",
    },
    write: {
      zh: "确认把选中的骰子填进这个格子。",
      en: "Confirm writing the selected die into this cell.",
    },
    cancel: {
      zh: "取消这次选择，可以换一格或换一颗骰子。",
      en: "Cancel this choice and pick another cell or die.",
    },
  };

  function init() {
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
    if (typeof socket === "undefined") return;
    const byId = (suffix) => document.getElementById(PREFIX + suffix);
    const panel = byId("Panel");
    if (!panel || panel.dataset.initialized) return;
    panel.dataset.initialized = "true";

    let view = null;
    let activeRoom = null;
    let selected = null;
    let selectedSlot = 0;
    let focusPlayer = null;
    let busy = false;
    let restarting = false;
    let restartTimer = null;
    let requestTimer = null;
    let tooltipTimer = null;
    let press = null;
    let moved = false;
    let configSignature = null;

    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: ATTR,
      explanations: explanations,
      root: () => panel.closest(".game-panel") || panel,
      button: byId("ExplainBtn"),
      bypass: ["#" + PREFIX + "HelpBtn", "#" + PREFIX + "ExplainBtn"],
    });

    const me = () => (view ? view.players.find((member) => member.player_id === view.you) || null : null);
    const nameOf = (playerId) => (view ? (view.players.find((member) => member.player_id === playerId) || {}).name || "Player" : "Player");
    const can = (kind) => !busy && !!view && view.legal_actions.includes(kind);
    const zoneName = (zone) => (ZONE_META[zone] ? t(ZONE_META[zone].zh, ZONE_META[zone].en) : zone);
    const signOf = (zone) => {
      const boards = view && Array.isArray(view.signboards) ? view.signboards : [];
      const board = boards.find((item) => item.zone === zone);
      return board && Array.isArray(board.numbers) ? board.numbers.join("·") : ZONE_META[zone].sign;
    };
    const dot = (seat) => `<span class="${CLASS}-dot" style="--cs-dot:${SEAT_COLORS[(seat || 0) % SEAT_COLORS.length]}" aria-hidden="true"></span>`;

    function hideTip() {
      clearTimeout(tooltipTimer);
      byId("Tip").classList.add("hidden");
    }

    function showTip(node) {
      hideTip();
      const target = byId("Tip");
      target.textContent = node.dataset.csTip;
      target.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      const box = target.getBoundingClientRect();
      const below = rect.bottom + 6;
      const top = below + box.height + 12 > window.innerHeight ? Math.max(12, rect.top - box.height - 6) : below;
      target.style.left = Math.max(12, Math.min(window.innerWidth - box.width - 12, rect.left)) + "px";
      target.style.top = Math.min(Math.max(12, top), Math.max(12, window.innerHeight - box.height - 12)) + "px";
      tooltipTimer = setTimeout(hideTip, 3000);
    }

    function send(action) {
      if (busy || !view) return;
      if (typeof roomSessionReady !== "undefined" && !roomSessionReady) return;
      busy = true;
      selected = null;
      socket.emit("game:action", { action: Object.assign({}, action, { step: view.step }) });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { busy = false; render(); }, 8000);
    }

    function pendingSlots() {
      const player = me();
      if (!player || !view || view.stage !== "public") return [];
      return [0, 1].filter((slot) => player.public_done[slot] === null);
    }

    function activeSlot() {
      const pending = pendingSlots();
      if (!pending.length) return null;
      const hasTargets = (slot) => ((view.targets[slot] || []).length > 0);
      if (pending.includes(selectedSlot) && (hasTargets(selectedSlot) || !pending.some(hasTargets))) return selectedSlot;
      const better = pending.find(hasTargets);
      return better === undefined ? pending[0] : better;
    }

    function currentMode() {
      const player = me();
      if (!player) return null;
      if ((view.stage === "public" || view.stage === "naughty") && player.pending_treats > 0) return "erase";
      if (view.stage === "public" && pendingSlots().length) return "place";
      if (view.stage === "naughty" && !player.naughty_done) return "place";
      return null;
    }

    function targetSets() {
      const targets = new Set();
      const eraseTargets = new Set();
      const mode = currentMode();
      if (mode === "erase") {
        (view.erase_targets || []).forEach((ref) => eraseTargets.add(refKey(ref)));
      } else if (mode === "place") {
        const slot = view.stage === "naughty" ? 2 : activeSlot();
        if (slot !== null) (view.targets[slot] || []).forEach((ref) => targets.add(refKey(ref)));
      }
      return { targets, eraseTargets };
    }

    function statusText() {
      if (busy) return "Sending…";
      const stage = view.stage;
      if (stage === "game_over") return "Game over";
      if (stage === "final_review") return view.ready.includes(view.you) ? "Waiting for the table" : "Confirm the final scores";
      if (stage === "round_review") return view.ready.includes(view.you) ? "Waiting for the table" : "Review the round";
      const player = me();
      if (!player) return "Watching the table";
      if (stage === "roll") return view.you === view.holder ? "Hide one die" : "Waiting for " + nameOf(view.holder);
      if (stage === "public") {
        if (player.pending_treats > 0) return "Use your treat";
        return pendingSlots().length ? "Write both public dice" : "Waiting for the table";
      }
      if (stage === "designate") return view.you === view.holder ? "Choose the zone" : "Waiting for " + nameOf(view.holder);
      if (player.pending_treats > 0) return "Use your treat";
      if (player.naughty_done === "skipped") return "No cell in " + zoneName(view.zone);
      return player.naughty_done === "placed" ? "Waiting for the table" : "Write the naughty die";
    }

    function dieHtml(value, opts) {
      const tag = opts.button ? "button" : "div";
      const classes = [CLASS + "-die"];
      const attrs = [];
      if (opts.button) attrs.push('type="button"');
      if (opts.slot !== undefined) attrs.push(`data-cs-slot="${opts.slot}"`);
      if (opts.die !== undefined) attrs.push(`data-cs-die="${opts.die}"`);
      if (opts.hidden) classes.push("is-hidden");
      if (opts.naughty) classes.push("is-naughty");
      if (opts.active) classes.push("is-active");
      if (opts.done) classes.push("is-done");
      if (opts.selected) classes.push("is-selected");
      const label = opts.hidden ? "Hidden die" : "Die " + value;
      const inner = opts.hidden
        ? `<span class="${CLASS}-die-q">?</span>`
        : Array.from({ length: 9 }, (unused, index) => `<i class="${(PIPS[value] || []).includes(index) ? "on" : ""}"></i>`).join("");
      return `<${tag} ${attrs.join(" ")} class="${classes.join(" ")}" aria-label="${escape(label)}">${inner}</${tag}>`;
    }

    function renderTray() {
      const player = me();
      const stage = view.stage;
      const parts = [];
      if (stage === "roll") {
        const rolled = view.rolled;
        const dice = rolled
          ? rolled.map((value, index) => dieHtml(value, {
              button: can("choose_naughty"),
              die: index,
              selected: !!selected && selected.kind === "die" && selected.die === index,
            })).join("")
          : [0, 1, 2].map(() => dieHtml(null, { hidden: true })).join("");
        parts.push(`<div class="${CLASS}-tray-group" ${ATTR}="dice_roll"><span class="${CLASS}-tray-label">Roll</span>${dice}</div>`);
      } else if (view.public_dice.length) {
        const done = player ? player.public_done : [null, null];
        const slot = activeSlot();
        const dice = view.public_dice.map((value, index) => {
          const pending = stage === "public" && player && done[index] === null && !player.pending_treats;
          const giveUp = pending && view.give_ups.includes(index);
          const die = dieHtml(value, {
            button: !!pending,
            slot: index,
            done: !!player && done[index] !== null,
            active: pending && slot === index,
          });
          if (!giveUp) return die;
          return `<span class="${CLASS}-die-slot">${die}<button type="button" class="${CLASS}-mini-btn" data-cs-action='{"type":"give_up","die":${index}}' ${ATTR}="give_up">Give up</button></span>`;
        }).join("");
        parts.push(`<div class="${CLASS}-tray-group" ${ATTR}="dice_public"><span class="${CLASS}-tray-label">Public</span>${dice}</div>`);
      }
      parts.push(`<div class="${CLASS}-tray-group" ${ATTR}="dice_naughty"><span class="${CLASS}-tray-label">Naughty</span>${dieHtml(view.naughty_die, { hidden: view.naughty_die === null, naughty: true })}</div>`);
      if (stage === "designate") {
        if (view.you === view.holder) {
          const picks = view.zone_options.map((zone) =>
            `<button type="button" class="${CLASS}-zone-pick${selected && selected.kind === "zone" && selected.zone === zone ? " is-selected" : ""}" data-cs-zone="${zone}">${ZONE_META[zone].emoji} ${escape(zoneName(zone))}</button>`
          ).join("");
          parts.push(`<div class="${CLASS}-tray-group" ${ATTR}="choose_zone"><span class="${CLASS}-tray-label">Zone</span>${picks}</div>`);
        } else {
          parts.push(`<div class="${CLASS}-tray-group"><span class="${CLASS}-tray-label">Zone</span><span class="${CLASS}-zone-wait">${view.zone_options.map((zone) => ZONE_META[zone].emoji + " " + escape(zoneName(zone))).join(" / ")}</span></div>`);
        }
      } else if (view.zone) {
        parts.push(`<div class="${CLASS}-tray-group" ${ATTR}="sign"><span class="${CLASS}-tray-label">Zone</span><span class="${CLASS}-zone-chip">${ZONE_META[view.zone].emoji} ${escape(zoneName(view.zone))}</span></div>`);
      }
      if (view.naughty_signs) {
        parts.push(`<div class="${CLASS}-tray-group" ${ATTR}="sign"><span class="${CLASS}-tray-label">Signs</span><span class="${CLASS}-zone-wait">${escape(t("随机招牌", "Random signs"))}</span></div>`);
      }
      if (player && player.pending_treats > 0 && (stage === "public" || stage === "naughty")) {
        parts.push(`<div class="${CLASS}-tray-group" ${ATTR}="treats"><span class="${CLASS}-tray-label">Treat</span><span class="${CLASS}-treat-chip">🐟 ×${player.pending_treats}</span><button type="button" class="${CLASS}-mini-btn" data-cs-action='{"type":"decline_treat"}' ${ATTR}="skip_treat">Skip Treat</button></div>`);
      }
      return parts.join("");
    }

    function carState(car) {
      let prev = null;
      let paused = false;
      let badIndex = -1;
      let lastIndex = -1;
      for (let index = 0; index < car.length; index += 1) {
        const cell = car[index];
        if (cell.c) break;
        if (cell.x) continue;
        if (!cell.v) break;
        if (prev !== null && cell.v <= prev) { paused = true; badIndex = index; break; }
        prev = cell.v;
        lastIndex = index;
      }
      return { prev, paused, badIndex, lastIndex, closed: car.some((cell) => cell.c) };
    }

    function cellHtml(zone, facility, index, cell, opts, bad) {
      const key = zone + ":" + facility + ":" + index;
      const isTarget = !!opts.targets && opts.targets.has(key);
      const isErase = !!opts.eraseTargets && opts.eraseTargets.has(key);
      const interactive = !opts.mini && (isTarget || isErase);
      const classes = [CLASS + "-cell"];
      if (cell.c) classes.push("is-crossed");
      else if (cell.x) classes.push("is-erased");
      else if (cell.v > 0) classes.push("is-filled");
      else classes.push("is-empty");
      if (bad) classes.push("is-invalid");
      if (isTarget) classes.push("is-target");
      if (isErase) classes.push("is-erase-target");
      if (opts.selectedKey === key) classes.push("is-selected");
      const inner = cell.c || !cell.v ? "" : cell.x ? `<s>${cell.v}</s>` : String(cell.v);
      const common = `class="${classes.join(" ")}" data-cs-cell="${key}"`;
      return interactive
        ? `<button type="button" ${common} aria-label="${escape(key)}">${inner}</button>`
        : `<div ${common}>${inner}</div>`;
    }

    function zoneHead(zone, points, extra) {
      const meta = ZONE_META[zone];
      return `<div class="${CLASS}-zone-head">
        <span class="${CLASS}-zone-title">${meta.emoji} ${escape(zoneName(zone))}${extra || ""}</span>
        <span class="${CLASS}-zone-sign" data-cs-tip="${escape(t("调皮骰子掷出 " + signOf(zone) + " 时必须填进这个区域", "The naughty die lands here on " + signOf(zone)))}">${signOf(zone)}</span>
        <span class="${CLASS}-zone-score" data-cs-tip="${escape(t("这个区域目前的得分", "Points in this zone so far"))}">${points}</span>
      </div>`;
    }

    function pinkZone(player, opts) {
      const sheet = player.sheet;
      const breakdown = player.breakdown;
      const facs = view.sheet_spec.pink.map((facility, fi) => {
        const info = breakdown.pink[fi];
        const modifier = facility.reward === "treat" ? "+🐟" : (facility.bonus_type === "multiply" ? "×" : "+") + facility.bonus;
        const tip = facility.reward === "treat"
          ? t("四格填成相同数字才得分，得到数字的分数并立刻得到一条点心", "Scores the digit when all cells match and gives a treat right away")
          : t("全部填成相同数字才得分，得分是数字" + modifier, "Scores the digit " + modifier + " when all cells match");
        return `<div class="${CLASS}-fac${info.same ? " is-scored" : ""}">
          <div class="${CLASS}-fac-name">${escape(t(facility.name_zh, facility.name_en))}</div>
          <div class="${CLASS}-fac-cells">${sheet.pink[fi].map((cell, ci) => cellHtml("pink", fi, ci, cell, opts, false)).join("")}</div>
          <div class="${CLASS}-fac-score" data-cs-tip="${escape(tip)}">🐾${modifier}${info.same ? " = " + info.points : ""}</div>
        </div>`;
      }).join("");
      return `<section class="${CLASS}-zone is-pink" ${ATTR}="zone_pink">${zoneHead("pink", breakdown.zones.pink)}<div class="${CLASS}-fac-row">${facs}</div></section>`;
    }

    function greenZone(player, opts) {
      const sheet = player.sheet;
      const breakdown = player.breakdown;
      const cars = sheet.green.map((car, ci) => {
        const state = carState(car);
        const cells = car.map((cell, index) => cellHtml("green", ci, index, cell, opts, state.badIndex === index)).join("");
        const labels = CAR_SCORES.map((points, index) => `<span class="${CLASS}-car-pos${index === state.lastIndex ? " is-current" : ""}">${points}</span>`).join("");
        const tip = state.paused
          ? t("这列车暂停了，涂掉红色的违规数字才能继续", "This car is paused, cross out the red digit to resume")
          : state.closed ? t("6 已经收尾，这列车不能再填", "A 6 closed this car") : t("从左到右必须越来越大", "Digits must grow from left to right");
        const mark = state.paused ? "<b>⏸</b>" : state.closed ? "<b>■</b>" : "";
        return `<div class="${CLASS}-car${state.paused ? " is-paused" : ""}${state.closed ? " is-closed" : ""}">
          <span class="${CLASS}-car-tag" data-cs-tip="${escape(tip)}">${ci + 1}${mark}</span>
          <div><div class="${CLASS}-car-cells">${cells}</div><div class="${CLASS}-car-pos-row">${labels}</div></div>
          <span class="${CLASS}-car-score">${breakdown.green[ci].points}</span>
        </div>`;
      }).join("");
      return `<section class="${CLASS}-zone is-green" ${ATTR}="zone_green">${zoneHead("green", breakdown.zones.green)}<div class="${CLASS}-car-list">${cars}</div></section>`;
    }

    function yellowZone(player, opts) {
      const sheet = player.sheet;
      const breakdown = player.breakdown;
      const groups = sheet.yellow.map((group, gi) => {
        const info = breakdown.yellow[gi];
        const can = (start) => `<div class="${CLASS}-can">${cellHtml("yellow", gi, start, group[start], opts, false)}${cellHtml("yellow", gi, start + 1, group[start + 1], opts, false)}</div>`;
        const tip = t("四格总和 14 得 5、7、10 分，总和 15 得 2 分，涂掉的格子不计入", "Four cells totalling 14 score 5, 7 or 10, a total of 15 scores 2, crossed-out cells are left out");
        return `<div class="${CLASS}-can-group${info.points ? " is-scored" : ""}">
          <div class="${CLASS}-cans">${can(0)}${can(2)}</div>
          <div class="${CLASS}-can-sum" data-cs-tip="${escape(tip)}">Σ ${info.sum}${info.complete ? " = " + info.points : ""}</div>
        </div>`;
      }).join("");
      return `<section class="${CLASS}-zone is-yellow" ${ATTR}="zone_yellow">${zoneHead("yellow", breakdown.zones.yellow)}<div class="${CLASS}-can-row">${groups}</div></section>`;
    }

    function blueZone(player, opts) {
      const sheet = player.sheet;
      const breakdown = player.breakdown;
      const paused = sheet.blue.some((flag) => flag.v > 0 && !flag.x && !flag.ok);
      const flags = sheet.blue.map((flag, index) => {
        const bad = flag.v > 0 && !flag.x && !flag.ok;
        let below;
        if (index % 2 === 0) {
          const value = flag.box === "void" ? "✕" : typeof flag.box === "number" ? String(flag.box) : "";
          below = `<span class="${CLASS}-box${flag.box === "void" ? " is-void" : ""}${typeof flag.box === "number" ? " is-scored" : ""}" data-cs-tip="${escape(t("这格记入本回合调皮骰子的点数", "This box records this round's naughty die"))}">${value}</span>`;
        } else {
          below = `<span class="${CLASS}-treat" data-cs-tip="${escape(t("合规填入这面旗子就立刻得到一条点心", "Write a valid digit here to gain a treat right away"))}">🐟</span>`;
        }
        return `<div class="${CLASS}-flag">${cellHtml("blue", index, 0, flag, opts, bad)}${below}</div>`;
      }).join("");
      const extra = paused ? ` <span class="${CLASS}-zone-flag">⏸</span>` : "";
      return `<section class="${CLASS}-zone is-blue" ${ATTR}="zone_blue">${zoneHead("blue", breakdown.zones.blue, extra)}<div class="${CLASS}-flag-row">${flags}</div></section>`;
    }

    function sheetHtml(player, opts) {
      return `<div class="${CLASS}-sheet-grid${opts.mini ? " is-mini" : ""}">${pinkZone(player, opts)}${greenZone(player, opts)}${yellowZone(player, opts)}${blueZone(player, opts)}</div>`;
    }

    function playerBadge(player) {
      if (player.pending_treats > 0) return "🐟";
      if (view.stage === "roll" || view.stage === "designate") return player.is_holder ? "🎲" : "";
      if (view.stage === "public") return player.public_done.every((status) => status !== null) ? "✓" : "…";
      if (view.stage === "naughty") return player.naughty_done === "placed" ? "✓" : player.naughty_done === "skipped" ? "–" : "…";
      if (view.ready.includes(player.player_id)) return "✓";
      return player.is_holder ? "🎲" : "";
    }

    function renderSide() {
      const others = view.players.filter((player) => player.player_id !== view.you);
      if (!others.length) return `<p class="${CLASS}-empty">No other players at this table.</p>`;
      if (!others.some((player) => player.player_id === focusPlayer)) focusPlayer = others[0].player_id;
      const chips = others.map((player) => {
        const badge = playerBadge(player);
        return `<button type="button" class="${CLASS}-chip${player.player_id === focusPlayer ? " is-active" : ""}" data-cs-player="${escape(player.player_id)}">${dot(player.seat)}<span>${escape(player.name)}</span><b>${player.score}</b>${badge ? `<em>${badge}</em>` : ""}</button>`;
      }).join("");
      const focus = others.find((player) => player.player_id === focusPlayer);
      return `<div class="${CLASS}-side-head"><span>Other sheets</span><span>${view.players.length} players</span></div>
        <div class="${CLASS}-chips">${chips}</div>
        <div class="${CLASS}-focus-head"><span>${escape(focus.name)}</span><span>${t("总分", "Total")} ${focus.score}</span></div>
        ${sheetHtml(focus, { mini: true })}`;
    }

    function refLabel(zone, facility, cell) {
      if (zone === "pink") {
        const spec = view.sheet_spec.pink[facility];
        return t(spec.name_zh, spec.name_en) + " " + (cell + 1);
      }
      if (zone === "green") return t("车 " + (facility + 1) + " 第 " + (cell + 1) + " 格", "car " + (facility + 1) + " cell " + (cell + 1));
      if (zone === "yellow") return t("罐罐第 " + (facility + 1) + " 组第 " + (cell + 1) + " 格", "can group " + (facility + 1) + " cell " + (cell + 1));
      return t("鲤鱼旗 " + (facility + 1), "flag " + (facility + 1));
    }

    function describeLog(entry) {
      if (entry.kind === "choose_naughty") return "Showed " + (entry.public || []).join(" & ");
      if (entry.kind === "choose_zone") return "Naughty " + entry.die + " → " + zoneName(entry.zone);
      if (entry.kind === "place") {
        const label = (entry.slot === 2 ? "Naughty " : "Public ") + entry.die + " → " + refLabel(entry.zone, entry.facility, entry.cell);
        return label + (entry.violation ? " (" + t("破坏顺序", "breaks the order") + ")" : "") + (entry.treat ? " +🐟" : "");
      }
      if (entry.kind === "give_up") return "Gave up public " + entry.die;
      if (entry.kind === "skip_naughty") return "No cell in " + zoneName(entry.zone) + ", skipped";
      if (entry.kind === "erase") return "Erased " + refLabel(entry.zone, entry.facility, entry.cell);
      if (entry.kind === "decline_treat") return "Skipped a treat";
      return entry.kind;
    }

    function digitsText(cells) {
      return cells.map((cell) => (cell.c ? "—" : cell.x ? "✕" : cell.v > 0 ? String(cell.v) : "·")).join(" ");
    }

    function finalRows(player) {
      const breakdown = player.breakdown;
      const rows = [];
      breakdown.pink.forEach((item, index) => {
        const spec = view.sheet_spec.pink[index];
        const modifier = spec.reward === "treat" ? "+🐟" : (spec.bonus_type === "multiply" ? "×" : "+") + spec.bonus;
        rows.push({
          item: "🌸 " + t(item.name_zh, item.name_en),
          written: digitsText(player.sheet.pink[index]),
          result: item.same ? item.digit + modifier : item.complete ? t("数字不全相同", "digits differ") : t("未填满", "not complete"),
          points: item.points,
        });
      });
      breakdown.green.forEach((item, index) => {
        let result = item.position === null ? t("没有有效数字", "no valid digit") : t("计到第 " + (item.position + 1) + " 位", "scores at position " + (item.position + 1));
        if (item.paused) result += " · " + t("暂停", "paused");
        if (item.closed) result += " · 6 " + t("收尾", "closed");
        rows.push({ item: "🚂 " + t("车 " + (index + 1), "Car " + (index + 1)), written: digitsText(player.sheet.green[index]), result, points: item.points });
      });
      breakdown.yellow.forEach((item, index) => {
        rows.push({
          item: "🥫 " + t("罐罐第 " + (index + 1) + " 组", "Cans " + (index + 1)),
          written: digitsText(player.sheet.yellow[index]),
          result: "Σ " + item.sum + (item.complete ? "" : " · " + t("未填满", "not complete")),
          points: item.points,
        });
      });
      breakdown.blue.forEach((item, index) => {
        const flag = player.sheet.blue[index];
        const box = index % 2 === 0;
        let result;
        if (flag.v > 0 && !flag.x && !flag.ok) result = t("违规，不计分", "breaks the order");
        else if (box) result = t("下方空格", "box below") + (flag.box === "void" ? " ✕" : typeof flag.box === "number" ? " " + flag.box : "");
        else result = t("点心", "treat");
        rows.push({
          item: "🎏 " + t("鲤鱼旗 " + (index + 1), "Flag " + (index + 1)),
          written: flag.v > 0 ? String(flag.v) : "·",
          result,
          points: item.points,
        });
      });
      return rows;
    }

    function finalCard(player) {
      const winner = view.winners.includes(player.player_id);
      const zones = player.breakdown.zones;
      const rows = finalRows(player).map((row) =>
        `<tr><td>${escape(row.item)}</td><td>${escape(row.written)}</td><td>${escape(row.result)}</td><td>${row.points}</td></tr>`
      ).join("");
      return `<details class="${CLASS}-final-card${winner ? " is-winner" : ""}" ${player.player_id === view.you ? "open" : ""}>
        <summary>
          <span class="${CLASS}-final-name">${dot(player.seat)}<strong>${escape(player.name)}</strong>${winner ? "<em>Winner</em>" : ""}</span>
          <span class="${CLASS}-final-zones"><span>🌸 ${zones.pink}</span><span>🚂 ${zones.green}</span><span>🥫 ${zones.yellow}</span><span>🎏 ${zones.blue}</span></span>
          <span class="${CLASS}-final-total">${player.score}</span>
        </summary>
        <div class="${CLASS}-final-body"><table class="${CLASS}-final-table"><thead><tr><th>Item</th><th>Written</th><th>Result</th><th>Pts</th></tr></thead><tbody>${rows}</tbody></table></div>
      </details>`;
    }

    function renderReview() {
      if (view.stage === "round_review") {
        const mine = view.ready.includes(view.you);
        const waiting = view.players.filter((player) => !view.ready.includes(player.player_id));
        const groups = view.players.map((player) => {
          const entries = view.round_log.filter((entry) => entry.player_id === player.player_id);
          const items = entries.map((entry) => `<li>${escape(describeLog(entry))}</li>`).join("") || "<li>Nothing written</li>";
          return `<div class="${CLASS}-log-player${player.player_id === view.you ? " is-me" : ""}">
            <div class="${CLASS}-log-name">${dot(player.seat)}<strong>${escape(player.name)}</strong>${player.is_holder ? "<em>🎲</em>" : ""}</div>
            <ul>${items}</ul>
          </div>`;
        }).join("");
        const action = mine
          ? `<span>Waiting for ${escape(waiting.map((player) => player.name).join(", "))}</span>`
          : `<button type="button" class="primary" data-cs-action='{"type":"next_round"}' ${ATTR}="next_round" ${can("next_round") ? "" : "disabled"}>Next Round</button><span>${waiting.length} of ${view.players.length} still reviewing</span>`;
        return `<section class="${CLASS}-review" ${ATTR}="review">
          <h3>Round ${view.round} complete</h3>
          <p class="${CLASS}-review-note">${view.end_triggered ? "A player had to give up a public die, so the game ends after this round." : "Check what everyone wrote. The next round starts once every player confirms."}</p>
          <div class="${CLASS}-log-players">${groups}</div>
          <div class="${CLASS}-review-actions">${action}</div>
        </section>`;
      }
      if (view.stage === "final_review" || view.stage === "game_over") {
        const over = view.stage === "game_over";
        const mine = view.ready.includes(view.you);
        const waiting = view.players.filter((player) => !view.ready.includes(player.player_id));
        const cards = view.players.slice().sort((a, b) => b.score - a.score).map((player) => finalCard(player)).join("");
        const heading = over
          ? escape(view.winners.map(nameOf).join(" & ")) + (view.winners.length > 1 ? " win" : " wins")
          : "Final scores";
        let action = `<button type="button" class="primary" data-cs-play-again ${ATTR}="play_again" ${restarting ? "disabled" : ""}>${restarting ? "Starting…" : "Play Again"}</button><span>All results confirmed.</span>`;
        if (!over) {
          action = (mine
            ? `<span>Waiting for ${escape(waiting.map((player) => player.name).join(", "))}</span>`
            : `<button type="button" class="primary" data-cs-action='{"type":"confirm_end"}' ${ATTR}="confirm_end" ${can("confirm_end") ? "" : "disabled"}>Confirm final scores</button>`)
            + `<span>${view.end_reason ? escape(nameOf(view.end_reason.player_id) + " could not write a public " + view.end_reason.die + " in round " + view.end_reason.round) : ""}</span>`;
        }
        return `<section class="${CLASS}-review" ${ATTR}="review">
          <h3>${heading}</h3>
          <p class="${CLASS}-review-note">Every item is listed below. Tap a player to open their scoring.</p>
          ${cards}
          <div class="${CLASS}-review-actions">${action}</div>
        </section>`;
      }
      return "";
    }

    function commitLabel() {
      if (!selected) return "";
      if (selected.kind === "place") {
        const value = selected.slot === 2 ? view.naughty_die : view.public_dice[selected.slot];
        return "Write " + value;
      }
      if (selected.kind === "erase") return "Erase";
      if (selected.kind === "die") return "Hide";
      return "Choose";
    }

    function commit() {
      if (!selected) return;
      const choice = selected;
      selected = null;
      if (choice.kind === "place") send({ type: "place", die: choice.slot, zone: choice.zone, facility: choice.facility, cell: choice.cell });
      else if (choice.kind === "erase") send({ type: "erase", zone: choice.zone, facility: choice.facility, cell: choice.cell });
      else if (choice.kind === "die") send({ type: "choose_naughty", die: choice.die });
      else if (choice.kind === "zone") send({ type: "choose_zone", zone: choice.zone });
    }

    function placeOverlay() {
      const overlay = byId("Confirm");
      const table = byId("Table");
      if (!selected) {
        overlay.classList.add("hidden");
        overlay.innerHTML = "";
        return;
      }
      let anchor = null;
      if (selected.kind === "place" || selected.kind === "erase") anchor = panel.querySelector('[data-cs-cell="' + selected.key + '"]');
      else if (selected.kind === "die") anchor = byId("Tray").querySelector('[data-cs-die="' + selected.die + '"]');
      else if (selected.kind === "zone") anchor = byId("Tray").querySelector('[data-cs-zone="' + selected.zone + '"]');
      if (!anchor) {
        overlay.classList.add("hidden");
        return;
      }
      overlay.innerHTML = `<button type="button" class="primary" data-cs-commit ${ATTR}="write">${escape(commitLabel())}</button><button type="button" data-cs-cancel ${ATTR}="cancel">Cancel</button>`;
      const tableBox = table.getBoundingClientRect();
      const box = anchor.getBoundingClientRect();
      const width = Math.min(tableBox.width - 8, Math.max(box.width, 128));
      const height = Math.max(box.height, 44);
      const left = Math.max(4, Math.min(box.left - tableBox.left + (box.width - width) / 2, tableBox.width - width - 4));
      const top = Math.max(4, box.top - tableBox.top + (box.height - height) / 2);
      overlay.style.width = width + "px";
      overlay.style.height = height + "px";
      overlay.style.left = left + "px";
      overlay.style.top = top + "px";
      overlay.classList.remove("hidden");
    }

    function playAgain() {
      if (restarting || !activeRoom) return;
      restarting = true;
      socket.emit("room:reopen", { room_id: activeRoom });
      render();
      clearTimeout(restartTimer);
      restartTimer = setTimeout(() => { restarting = false; if (view) render(); }, 6000);
    }

    function hintContent(language) {
      if (!view || !view.hint) return "<p>Start the game to get advice.</p>";
      const pick = (entry) => (entry ? entry[language] || entry.zh || entry.en || "" : "");
      const items = (view.hint.items || []).map((item) => `<li>${escape(pick(item))}</li>`).join("");
      return `<p>${escape(pick(view.hint.summary))}</p>${items ? `<ol>${items}</ol>` : ""}`;
    }

    const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: GAME_ID,
      button: byId("HintBtn"),
      title: { zh: "提示", en: "Hint" },
      render: (language) => hintContent(language),
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      byId("Round").textContent = "ROUND " + view.round;
      byId("State").textContent = statusText();
      byId("Tray").innerHTML = renderTray();
      byId("Review").innerHTML = renderReview();
      const player = me();
      const sets = targetSets();
      byId("Sheet").innerHTML = player
        ? `<div class="${CLASS}-sheet-head"><span>Your sheet</span><span class="${CLASS}-total">Total ${player.score}</span></div>`
          + sheetHtml(player, { targets: sets.targets, eraseTargets: sets.eraseTargets, selectedKey: selected ? selected.key : null })
        : `<p class="${CLASS}-empty">You are watching this table.</p>`;
      byId("Side").innerHTML = renderSide();
      placeOverlay();
      explain.refresh();
      hintWidget.refresh();
    }

    // A state update from another player must not wipe a choice that is still legal.
    function keepSelection() {
      if (!selected || !view) return null;
      const player = me();
      const has = (refs, key) => (refs || []).some((ref) => refKey(ref) === key);
      if (selected.kind === "place") {
        if (selected.slot === 2) {
          return view.stage === "naughty" && has(view.targets[2], selected.key) ? selected : null;
        }
        if (view.stage !== "public" || !player || player.public_done[selected.slot] !== null) return null;
        return has(view.targets[selected.slot], selected.key) ? selected : null;
      }
      if (selected.kind === "erase") return has(view.erase_targets, selected.key) ? selected : null;
      if (selected.kind === "die") return view.legal_actions.includes("choose_naughty") ? selected : null;
      if (selected.kind === "zone") return view.legal_actions.includes("choose_zone") && view.zone_options.includes(selected.zone) ? selected : null;
      return null;
    }

    function renderState(data) {
      if (!data || data.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id && currentRoomState.room_id !== data.room_id) return;
      const changed = !view || data.room_id !== activeRoom || view.step !== data.view.step;
      activeRoom = data.room_id;
      view = data.view;
      busy = false;
      clearTimeout(requestTimer);
      if (changed) selected = keepSelection();
      hideTip();
      render();
    }

    function syncRoom(room) {
      if (!room || room.game_type !== GAME_ID || room.status === "lobby" || activeRoom !== room.room_id) {
        view = null;
        selected = null;
        busy = false;
        restarting = false;
        clearTimeout(restartTimer);
        clearTimeout(requestTimer);
        hideTip();
        help.close();
        explain.exit();
        hintWidget.close();
        byId("Lobby").classList.remove("hidden");
        byId("Table").classList.add("hidden");
      }
      activeRoom = room && room.game_type === GAME_ID ? room.room_id : null;
      syncRoomConfig(room);
    }

    function syncRoomConfig(room) {
      const box = byId("NaughtySigns");
      if (!room || room.game_type !== GAME_ID || !box) return;
      const next = !!(room.game_config && room.game_config.naughty_signs);
      const signature = JSON.stringify([room.room_id, next]);
      if (signature !== configSignature) box.checked = next;
      configSignature = signature;
    }

    window.getCatSundayConfig = () => ({
      naughty_signs: !!(byId("NaughtySigns") && byId("NaughtySigns").checked),
    });
    window.updateCatSundayConfigUI = () => {
      const box = document.getElementById("catSundayConfigBox");
      if (!box) return;
      const game = typeof currentGameType !== "undefined" ? currentGameType : null;
      const room = typeof currentRoomState !== "undefined" ? currentRoomState : null;
      const visible = game === GAME_ID && !!room && room.status === "lobby";
      box.classList.toggle("hidden", !visible);
      box.setAttribute("aria-hidden", String(!visible));
    };

    function toggleCell(key) {
      const mode = currentMode();
      if (!mode) return;
      if (selected && selected.key === key) {
        selected = null;
        render();
        return;
      }
      const parts = key.split(":");
      selected = {
        kind: mode,
        key,
        zone: parts[0],
        facility: Number(parts[1]),
        cell: Number(parts[2]),
        slot: view.stage === "naughty" ? 2 : activeSlot(),
      };
      render();
    }

    panel.addEventListener("pointerdown", (event) => { press = { x: event.clientX, y: event.clientY }; moved = false; });
    panel.addEventListener("pointermove", (event) => { if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) moved = true; });
    panel.addEventListener("pointercancel", () => { moved = true; press = null; });
    panel.addEventListener("click", (event) => {
      if (moved) { moved = false; return; }
      if (event.target.closest("[data-cs-play-again]")) { playAgain(); return; }
      if (event.target.closest("[data-cs-cancel]")) { selected = null; render(); return; }
      if (event.target.closest("[data-cs-commit]")) { commit(); return; }
      const action = event.target.closest("[data-cs-action]");
      if (action && !action.disabled) { send(JSON.parse(action.dataset.csAction)); return; }
      const slot = event.target.closest("[data-cs-slot]");
      if (slot) { selectedSlot = Number(slot.dataset.csSlot); selected = null; render(); return; }
      const die = event.target.closest("[data-cs-die]");
      if (die) {
        const index = Number(die.dataset.csDie);
        selected = selected && selected.kind === "die" && selected.die === index ? null : { kind: "die", die: index };
        render();
        return;
      }
      const zone = event.target.closest("[data-cs-zone]");
      if (zone) {
        const name = zone.dataset.csZone;
        selected = selected && selected.kind === "zone" && selected.zone === name ? null : { kind: "zone", zone: name };
        render();
        return;
      }
      const cell = event.target.closest("button[data-cs-cell]");
      if (cell) { toggleCell(cell.dataset.csCell); return; }
      const player = event.target.closest("[data-cs-player]");
      if (player) { focusPlayer = player.dataset.csPlayer; render(); return; }
      const tip = event.target.closest("[data-cs-tip]");
      if (tip && !tip.closest("button")) { showTip(tip); return; }
      if (selected) { selected = null; render(); }
    });
    panel.addEventListener("pointerover", (event) => {
      const node = event.target.closest("[data-cs-tip]");
      if (event.pointerType === "mouse" && node && !node.closest("button")) showTip(node);
    });
    panel.addEventListener("pointerout", (event) => { if (event.target.closest("[data-cs-tip]")) hideTip(); });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      hideTip();
      if (selected) { selected = null; render(); }
    });
    document.addEventListener("obg:help-lang", () => { if (view) render(); });
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", () => { hideTip(); if (view) placeOverlay(); });

    byId("HintBtn").addEventListener("click", () => hintWidget.open());
    byId("HelpBtn").addEventListener("click", () => help.open());
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    window.showCatSundayHeaderActions = (visible) => {
      byId("HeaderActions").style.display = visible ? "flex" : "none";
      if (!visible) { help.close(); explain.exit(); hideTip(); hintWidget.close(); }
      if (typeof syncRoomControlsExplainButton === "function") syncRoomControlsExplainButton();
    };
    window.renderCatSundayGameState = renderState;
    window.catSundayDebug = {
      snapshot() {
        if (!view) return null;
        const player = me();
        return {
          stage: view.stage,
          round: view.round,
          step: view.step,
          you: view.you,
          holder: view.holder,
          legal: view.legal_actions.slice(),
          targets: (view.targets || []).map((list) => list.map(refKey)),
          giveUps: (view.give_ups || []).slice(),
          eraseTargets: (view.erase_targets || []).map(refKey),
          ready: view.ready.slice(),
          gameOver: view.game_over,
          naughtySigns: !!view.naughty_signs,
          signboards: (view.signboards || []).map((board) => ({ zone: board.zone, numbers: board.numbers.slice() })),
          endTriggered: view.end_triggered,
          publicDice: view.public_dice.slice(),
          naughtyDie: view.naughty_die,
          zone: view.zone,
          zoneOptions: view.zone_options.slice(),
          rolled: view.rolled ? view.rolled.slice() : null,
          me: player ? { publicDone: player.public_done.slice(), naughtyDone: player.naughty_done, treats: player.pending_treats, score: player.score } : null,
          players: view.players.map((member) => ({ id: member.player_id, name: member.name, score: member.score })),
          selected: selected ? Object.assign({}, selected) : null,
          focusPlayer,
          busy,
          restarting,
        };
      },
    };
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => { if (busy) { busy = false; clearTimeout(requestTimer); render(); } });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined"
      && currentRoomState && currentRoomState.status !== "lobby"
      && lastGameStatePayload && lastGameStatePayload.room_id === currentRoomState.room_id) renderState(lastGameStatePayload);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
