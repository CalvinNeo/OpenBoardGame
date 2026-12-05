(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "tucano",
    "title": {
      "zh": "巨嘴鸟",
      "en": "Tucano"
    },
    "basic": {
      "win": {
        "zh": "通过收集不同水果组合获得最高终局分。",
        "en": "Collect fruit combinations for the highest final score."
      },
      "turn": {
        "zh": "拿走整列牌，立即处理巨嘴鸟效果，再给各列补一张。",
        "en": "Take a complete column, resolve toucans and refill each column."
      },
      "key": {
        "zh": "根据水果的数量计分表取舍，并利用巨嘴鸟转移坏组合或保护好组合。",
        "en": "Use fruit count tables and toucan effects to manage both valuable and harmful sets."
      }
    },
    "rules": {
      "zh": "<h3>整列拿牌与巨嘴鸟</h3><p>一次必须拿走一整列，不能只挑其中水果。若拿到多张巨嘴鸟，可决定其处理顺序。礼物(🎁)把一张自己的明置水果送给别人，羽毛(🪶)偷别人一张明置水果，盾牌(🛡️)把自己的全部明置水果翻暗保护。</p><h3>计分与结束</h3><p>水果下面的数字依次表示拥有一、二、三张等数量时的总分，并非每张单独分。红字为负分或处罚。牌库空且只剩一列时结束，最后一列丢弃。百搭自动分配给主人收益最高的水果。此实现使用简化的水果分布和计分表，以当前牌面显示为准。</p><h3>操作与参考</h3><p>点一列后确认拿取，用列两侧箭头查看被遮住的牌。赠送时先选水果再选收件人，重复点或空白取消。Explain 可查看不可用动作或水果堆的当前效果。实际局面下的水果完整数量计分表保留在参考章节，Escape 或外部空白关闭帮助。</p>"
    }
  });
})();
