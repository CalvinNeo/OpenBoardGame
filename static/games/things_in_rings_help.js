(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "things_in_rings",
    "title": {
      "zh": "环中物语",
      "en": "Things in Rings"
    },
    "basic": {
      "win": {
        "zh": "寻找者通过正确放置卡牌，率先清空手牌即可获胜。",
        "en": "Be the first Finder to empty your hand with a correct placement."
      },
      "turn": {
        "zh": "选一张手牌并点一个圆环区域，再在棋盘蒙版上点 Confirm 确认。放对可以继续，放错则补一张并结束回合。",
        "en": "Pick a card and a zone, then press Confirm on the board mask. Continue after a correct placement, or draw a replacement and end after an error."
      },
      "key": {
        "zh": "比较公开例子，推理每个圆环代表的隐藏规则。",
        "en": "Infer each hidden ring rule from the public examples."
      }
    },
    "rules": {
      "zh": "<h3>角色与开局</h3><p>一位玩家为知情者 Knower，其余为寻找者 Finder。房间选择 1–3 种圆环：文字 Word、属性 Attribute、语境 Context。知情者知道每个圆环的隐藏规则，并先放三张公开线索卡。房间设置里选 Agent 判定时没有知情者：所有人都是寻找者，由 Agent 放线索卡并裁决。</p><h3>区域与判定</h3><p>每个区域代表卡牌符合哪些圆环规则，也包括所有环以外的区域。寻找者每次选择一张手牌和一个区域。正确可以继续，错误则卡牌移到正确区域，自己补一张后结束。Word 规则由系统判定，Attribute 和 Context 由知情者裁定；Agent 模式下改由 Agent 裁定。</p><h3>Agent 模式</h3><p>Agent 模式最少 2 人即可开局，知者模式至少 3 人。开局前要在房间设置里打开并配置 Agent。隐藏规则对所有人保密到本局结束，Agent 的判断理由也只在本局结束后公开。本局结束时会自动弹出 Agent 报告，逐个词列出 Agent 的判定理由、隐藏规则和未出牌的词，也可以用 Agent report 按钮重新打开。Agent 摆好线索卡之前先不发手牌，每局的起手位依次轮转。</p><h3>认输（Give up）</h3><p>出牌阶段任何寻找者都可以点击手牌区右上角的 Give up 认输，需二次确认。认输者本局判负、弃掉手牌并跳过后续所有回合，其他玩家照常进行。若只剩一位寻找者，该玩家直接获胜。知者不能认输。</p><h3>胜负与操作</h3><p>寻找者正确放出最后一张牌立即获胜。利用已放卡牌和纠正后的区域推理，不要把卡牌所在位置当作额外文字提示。先点一张手牌，再点棋盘上的区域，棋盘会出现确认蒙版，点 Confirm 出牌，点 Cancel 或按 Escape 可以重选。Explain 可解释区域与判定控件，Escape 关闭帮助。</p>"
    }
  });
})();
