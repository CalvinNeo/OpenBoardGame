(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "guandan",
    "title": {
      "zh": "掼蛋",
      "en": "Guandan"
    },
    "basic": {
      "win": {
        "zh": "与对家合作率先完成升级目标，出完牌的名次决定本轮升级。",
        "en": "Partner with the opposite seat to reach the level target, advancing according to finishing positions."
      },
      "turn": {
        "zh": "打出比当前牌型更大的同型牌，或 Pass 等待下一次领出。",
        "en": "Beat the current combination with a higher legal combination or pass."
      },
      "key": {
        "zh": "管理级牌、红桃配牌与炸弹，帮助搭档先走并配合接风。",
        "en": "Manage level cards, heart wildcards and bombs while helping your partner finish."
      }
    },
    "rules": {
      "zh": "<h3>组队与牌型</h3><p>四人对家为一队，使用两副扑克牌。级牌改变点数顺序，红桃级牌可作配牌，王仍有独立规则。可出单张、对子、三张、三带二、顺子、连对、飞机及炸弹等合法组合，比较必须符合本局牌型规则。</p><h3>回合、升级与进贡</h3><p>跟出必须压过当前组合，也可 Pass。其他玩家都不要后，由最后出牌者重新领出。已走玩家和搭档的接风按规则处理。每轮依据头游、二游、三游与末游位置确定胜队和升级，之后按名次处理进贡与还贡，抗贡按规则触发。</p><h3>选牌与提示</h3><p>点牌组合后用界面出牌，提示只给合法选择，不代表最佳策略。可把牌整理为牌组，提示保持每组整体选择。空白或 Escape 取消未提交选择。回顾显示所有名次与升级，AI 思考时间只能开局前设置。</p><h3>Agent 机器人</h3><p>Bot Mode 选 Agent 时，所有机器人座位各由一个 Agent 接管（一个 bot 对应一个 Agent）。每个 Agent 每轮输出 JSON：出牌判断、当前执行的策略、策略变更历史与原因、当前牌局历史、自己每轮出牌的原因；这些内容会作为它下一轮的输入。选 Agent 需要先在 Settings &gt; Agent 里配好 Agent 设置。点击机器人本轮出的牌，可以看到 Agent 给出的这一手原因。</p>"
    }
  });
})();
