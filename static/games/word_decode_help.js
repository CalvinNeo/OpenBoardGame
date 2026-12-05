(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "word_decode",
    "title": {
      "zh": "猜字解底",
      "en": "猜字解底"
    },
    "basic": {
      "win": {
        "zh": "猜中其他人的暗字和共同底字，获得更多分数。",
        "en": "Earn points by identifying other players’ secret characters and the shared base character."
      },
      "turn": {
        "zh": "为自己的暗字写两个单字线索，公开后猜其他人的暗字及底字。",
        "en": "Give two one-character clues, then guess the other secret characters and the base."
      },
      "key": {
        "zh": "线索要能与暗字组成常见双字词，又能帮助推理共同底字。",
        "en": "Choose clues that form common two-character words with your character and support deduction."
      }
    },
    "rules": {
      "zh": "<h3>线索</h3><p>每人收到一个暗字，秘密写两个提示。每个提示必须只有一个汉字，并能和自己的暗字组成常见双字词。全部提交后统一公开。</p><h3>猜测与计分</h3><p>猜中一个人的暗字，猜中者和暗字持有者各得 1 分。猜中共同底字，猜中者得 3 分。按界面逐项填写并提交答案。</p><h3>轮次与操作</h3><p>每轮统一回顾线索、暗字、底字与得分，之后可继续新轮，直到大家决定结束。Help 放置规则，Explain 查看控件功能，Escape 关闭帮助。</p>"
    }
  });
})();
