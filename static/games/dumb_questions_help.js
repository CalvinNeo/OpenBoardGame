(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "dumb_questions",
    "title": {
      "zh": "问非所答",
      "en": "Dumb Questions to Ask Your Friends"
    },
    "basic": {
      "win": {
        "zh": "猜测者从他人的诚实答案中找出真正问题，并把它排进高分槽位。",
        "en": "Identify the real question from honest answers and place it in a high-value slot."
      },
      "turn": {
        "zh": "猜测者选类别，其他人回答同一个秘密问题，再由猜测者排列五个候选问题。",
        "en": "The guesser chooses a category, others answer the hidden prompt, and the guesser ranks five candidates."
      },
      "key": {
        "zh": "比较所有答案共同指向的含义，不要只凭一个人的答案判断。",
        "en": "Find the meaning shared by the answers rather than relying on only one response."
      }
    },
    "rules": {
      "zh": "<h3>角色与抽题</h3><p>一名玩家是猜测者，其余玩家都看见同一个秘密问题并诚实作答。猜测者先选类别，系统从中抽出五题，第一题为真正的秘密问题。猜测者最初只能看大家的答案。</p><h3>排列问题</h3><p>五个候选问题逐个揭开，猜测者把新问题放入 0–4 的空槽。已放问题不会锁定，结算前可用 ↑ 和 ↓ 调整顺序。</p><h3>计分与操作</h3><p>揭晓真正问题后，猜测者得到该问题所在槽位的分数。根据全部答案把最可能的问题排入高分槽。Help 查看流程，Explain 查看槽位与排序按钮，Escape 关闭弹窗。</p>"
    }
  });
})();
