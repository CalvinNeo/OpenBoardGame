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
      "zh": "<h3>版本与资源</h3><p>采用 2–6 人标准押注，不含单人、进阶押注或七八人扩展。齿轮(⚙️)既是分数也是购骰预算，重掷方块(🟩)用于补救，押注标记(🎟️)锁定押注。</p><h3>投骰回合</h3><p>免费拿三枚骰子，四／五／六／七枚分别付 1／3／6／10 齿轮(⚙️)。每次投前必须等其他人下注或明确放弃。投全部手中骰，然后把一枚或多枚相同骰放入一个合法层，或用重掷行动。到宝石或手中无骰时结束，否则可收手或继续投。</p><h3>放置与五种结束</h3><p>点数 1–5 对应楼层，骷髅(💀)为万能。后续放置必须在当前最低楼层(↑)或更高。牙齿(🦷)和鼻子(👃)容量不限，眼睛(👁️)最多两枚，宝石(💎)一枚。无合法放置是 Bust Out，投骰者无收益。手中有骰主动停是 Chicken Out，到宝石但仍有骰是 Gem Out，用完骰而未到宝石是 Run Out，同时用完并到宝石是 Double Out。</p><h3>投骰者支付表</h3><p>Chicken／Gem：宝石每骰 3 齿轮(⚙️)，眼睛 2，鼻子 1 重掷方块(🟩)，上颚 1 齿轮，下颚 1 齿轮。Run／Double：对应为 5／5／1 重掷方块／2／1。骷髅(💀)只有 Gem 或 Double 后才按所在位置计分，Chicken 或 Run 时不付。</p><h3>重掷与大奖</h3><p>花一枚重掷方块(🟩)，有未使用骰时加入一枚，再重投全手。Pick a Nose 从鼻子取回一枚普通 3，最多两次，最低楼层仍为 3。Mad Nargash 以全骷髅达到 Gem Out，每枚已放骰 5 齿轮。Grim Grin 只在牙齿用完骰，普通 1／2 每枚 3 齿轮，万能不付。Emerald Skull 全部七骰用完并达到宝石，牙齿三、鼻子一、眼睛二、宝石一，得到 30 齿轮。</p><h3>八种标准押注</h3><p>Pick n’ Bust(👃💥)要求至少挖过一次鼻，最终 Bust，主动收手不算。Mad Nargash(💀💎)要求到宝石且所有已放骰都是骷髅，允许 Double。Grim Grin(🦷)要求全部骰只放在上下颚并用完，允许骷髅。Emerald Skull(💚💀)要求七骰完成牙齿三、鼻子一、眼睛二、宝石一。Busted Fowl(💥🐔)在 Bust 或 Chicken 时押中。Final Jewel(💎)在 Gem 或 Double 时押中。Empty Hands(🏃)在 Run 或 Double 时押中。Empty n’ Shiny(✨)要求 Double，但不要求完整头骨形状。</p><h3>押注时机与终局</h3><p>投骰者不能下注，其他每人每回合有两枚押注标记(🎟️)，可在不同次投前用在不同位置。同牌两侧可以各押一枚，同一位置每人最多一枚，不能移动或撤回。奖励格从左到右代表先后，越早押中收益越高。每次投前，所有押注者须用完标记或明确选择不下注，跳过只影响本次投骰，以后仍可用剩余标记。先结算投骰者，再按第 1–4 张押注牌、每张先左后右的顺序支付。中央齿轮池耗尽即停止支付并结束，齿轮最多者获胜，同分先比重掷方块数，再比最近担任投骰者的顺序。真人须逐个确认 Next Turn，机器人只确认自己。</p>"
    }
  });
})();
