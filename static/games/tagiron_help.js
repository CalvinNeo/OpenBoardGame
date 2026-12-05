(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "tagiron",
    "title": {
      "zh": "逻辑对决",
      "en": "Tagiron"
    },
    "basic": {
      "win": {
        "zh": "推理出隐藏数字与颜色的完整有序序列。",
        "en": "Deduce the complete ordered hidden sequence of numbers and colors."
      },
      "turn": {
        "zh": "选择一张问题由系统公开计算答案，或提交一次完整猜测。",
        "en": "Ask one question for a public computed answer or submit a complete guess."
      },
      "key": {
        "zh": "把所有答案和排序规则结合，缩小每个位置的可能性。",
        "en": "Combine all answers with the ordering rules to narrow each position."
      }
    },
    "rules": {
      "zh": "<h3>准备与排序</h3><p>系统洗牌发数字板并自动按数字升序排列，同数字红色在蓝色前。公共问题池始终提供六张可选问题。</p><h3>提问对象</h3><p>两人时双方都回答，包括非 Shared 问题。Shared 问题由所有人含提问者回答。非 Shared 问题在三人时只有对手回答，四人时所有人回答。答案由系统计算，不需手动自报。</p><h3>猜测结果</h3><p>必须提交完整的数字和颜色顺序。两人猜错只结束回合，三四人猜错会出局但仍回答问题。猜中后触发轮末流程，完成该轮再决定获胜者。提交前核对所有位置，Explain 不会替你提交。</p>"
    }
  });
})();
