(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "sagrada",
    "title": {
      "zh": "圣家族大教堂",
      "en": "Sagrada"
    },
    "basic": {
      "win": {
        "zh": "十轮后综合公共目标、私人目标和恩惠标记，最高分获胜。",
        "en": "After ten rounds, win with the highest total from public and private objectives and remaining favor."
      },
      "turn": {
        "zh": "从公共骰池取一枚骰子(🎲)放进彩窗，并可在合适时机使用一个工具。",
        "en": "Draft and place one die(🎲), and optionally use a tool at a permitted time."
      },
      "key": {
        "zh": "兼顾颜色、点数与相邻限制，为后面的骰子留下位置。",
        "en": "Balance color, value and adjacency restrictions while leaving room for future dice."
      }
    },
    "rules": {
      "zh": "<h3>准备与轮次</h3><p>本实现采用 2017 基础版。四选一彩窗，难度决定起始恩惠标记(🔹)。每轮骰池为每人两枚加一枚。行动顺序先顺时针，再反向，末位玩家连续两次。通常每轮各有两次行动。剩余骰子进入轮次轨(🕰️)，起始玩家轮换。</p><h3>放置限制</h3><p>第一枚必须在边缘或角上，之后必须与已有骰子正交或斜角接触。正交相邻不能同色或同点数，斜角可以。必须符合窗格印出的颜色或点数限制。先选骰，再点高亮格立即放置。</p><h3>工具与回合结束</h3><p>每次行动可在放骰前后使用一个工具，支付对应恩惠费用并完成所有待处理选择。工具首次和后续费用依牌面。若已没有合法取骰或工具行动，回合自动结束。仍可用工具时，可选择工具或 End turn 放弃。也可以不取骰直接结束，但不能跳过尚未解决的工具结果。</p><h3>计分与回顾</h3><p>按本局三张公共目标、自己的私人颜色目标、剩余恩惠和空格扣分结算。工具的例外只在其文本允许的范围内生效。每轮保留回顾，全员确认后继续。Help 查看规则，Explain 查看目标、工具、骰面与禁用原因。</p>"
    }
  });
})();
