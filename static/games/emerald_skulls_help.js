(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "emerald_skulls",
    "title": {
      "zh": "翡翠骰骨",
      "en": "Emerald Skulls"
    },
    "basic": {
      "win": {
        "zh": "通过投骰、放置和押注赚取最多齿轮(⚙️)。",
        "en": "Earn the most gears(⚙️) through rolling, placement and bets."
      },
      "turn": {
        "zh": "投骰者购买骰子后投掷并放置，其他人按时机作标准押注。",
        "en": "The tumbler buys, rolls and places dice while the others make permitted standard bets."
      },
      "key": {
        "zh": "骷髅(💀)是万能面，须结合放置楼层与出局方式决定是否继续冒险。",
        "en": "Skulls(💀) are wild, so consider the placement floor and exit type before pressing your luck."
      }
    },
    "rules": {
      "zh": "<h3>版本与资源</h3><p>采用 2–6 人标准押注，不含单人对抗卡、进阶押注或七八人扩展。齿轮(⚙️)既是分数也是购骰预算，重投方块(🟩)用于补救，押注标记(🎟️)锁定押注。中央齿轮池因一次支付耗尽时立即结束，比较齿轮数量。</p><h3>投骰与放置</h3><p>免费拿三骰，四／五／六／七骰分别付 1／3／6／10 齿轮。握骰时给其他人押注机会。每次投全部手中骰，再把一枚或多枚相同骰放到一个合法楼层，或用重投行动。点数 1–5 对应楼层，骷髅(💀)万能。之后必须放在当前最低楼层或更高，牙齿(🦷)与鼻子(👃)容量不限，眼睛(👁️)最多两枚，宝石(💎)一枚。</p><h3>五种结束与支付</h3><p>无合法放置为 Bust Out，投骰者无收益。还有手中骰可主动 Chicken Out。到宝石但还有骰为 Gem Out，用完全部骰且未到宝石为 Run Out，两者同时为 Double Out。Chicken／Gem 时，宝石每骰 3 齿轮、眼睛 2、鼻子 1 重投块、上颚 1 齿轮、下颚 1 齿轮。Run／Double 时相应为 5、5、1 重投块、2、1。万能骷髅只有 Gem 或 Double 后才按所在位置计分。</p><h3>重投与大奖</h3><p>花重投块(🟩)可加入一枚尚未用骰再重投全手。Pick a Nose 可从鼻子取回一个普通 3，最多两次，最低楼层仍是 3。Mad Nargash 为仅用骷髅达到 Gem Out，每枚已放骰 5 齿轮。Grim Grin 为只在牙齿用完骰，普通 1／2 每枚 3，万能不付。Emerald Skull 为全骰放完并到宝石，按大奖行处理。押注、完整大奖与同分顺位以本局结果表和所选位置说明为准。</p><h3>操作与回顾</h3><p>点骰可选择或取消，空白取消未提交骰选。给押注窗口足够时间，确认后再投骰，不能提前看结果。AI 只操作自己的席位。回顾后真人分别确认，Escape 关闭弹窗，Explain 不会投骰或下注。</p>"
    }
  });
})();
