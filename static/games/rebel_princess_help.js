(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "rebel_princess",
    "title": {
      "zh": "叛逆公主",
      "en": "Rebel Princess"
    },
    "basic": {
      "win": {
        "zh": "五轮中尽量少收求婚(💍)，总数最少者获胜。",
        "en": "Collect the fewest proposals(💍) across five rounds."
      },
      "turn": {
        "zh": "按本轮规则出一张牌，并在合适时机使用自己的公主能力。",
        "en": "Play one card under the current round rules and use your princess ability at the right time."
      },
      "key": {
        "zh": "跟色、特殊轮次规则和能力会改变吃墩风险，不要盲目争大。",
        "en": "Account for following suit, special round rules and abilities before winning a trick."
      }
    },
    "rules": {
      "zh": "<h3>轮次与出牌</h3><p>这是反向吃墩游戏。根据当前轮次卡处理换牌、领出和其他例外，通常须跟随领出花色。不能跟色时才可按规则垫牌。每墩由规则确定的最大牌收走。</p><h3>求婚与公主</h3><p>王子牌带来求婚(💍)，青蛙王子通常带来更多。目标是少收求婚而不是多吃墩。每人有一位公主，能力的使用次数和时机以本局公主卡为准，部分轮次规则也会改变原本效果。</p><h3>回顾与操作</h3><p>每轮结束查看求婚来源和累计分数，全员确认后继续，五轮结束比较最低总数。牌面图标、当前规则、公主能力和禁用原因可用 Explain 查看，Escape 关闭帮助或取消未提交选择。</p>"
    }
  });
})();
