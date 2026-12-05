(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "azul",
    "title": {
      "zh": "花砖物语",
      "en": "Azul"
    },
    "basic": {
      "win": {
        "zh": "通过墙面铺砖和终局行、列、颜色奖励获得最高分。",
        "en": "Score the most points from wall placements and completed rows, columns and colors."
      },
      "turn": {
        "zh": "拿走一个工厂或中央同色的全部瓷砖，再放入一条合法花纹线或地板。",
        "en": "Take every tile of one color from a factory or the center and assign them to one legal pattern line or the floor."
      },
      "key": {
        "zh": "让花纹线恰好填满，同时减少溢出地板的扣分。",
        "en": "Complete pattern lines efficiently while avoiding floor penalties."
      }
    },
    "rules": {
      "zh": "<h3>拿砖与放砖</h3><p>从工厂或中央(🏛️)选择一种颜色，必须拿走该处所有同色砖。首次从中央拿砖还要拿起始标记(1st)，占一个地板格并让你下轮先手。选合法编号花纹线或 Floor 后，原地确认会说明各处得到几块，多余砖落入地板。</p><h3>墙面与计分</h3><p>所有工厂和中央清空后，每条填满的花纹线移一块砖到墙面。孤立砖得 1 分，否则按新砖连接的横向和纵向长度计分。地板依次扣 1、1、2、2、2、3、3 分。墙上数字是当时铺下获得的分数，不会随之后连接改变。问号代表旧存档没有记录该次得分。</p><h3>终局与标记</h3><p>任一玩家完成墙面一横行后结束。每完整行加 2 分、完整列加 7 分、完整颜色加 10 分。砖色为蓝(🟦)、黄(🟨)、红(🟥)、黑(⬛)和白底青钻(🔹)。淡色墙格尚未填入，实色格已填。点玩家分数查看组成，空白或 Escape 取消未确认选择。</p>"
    }
  });
})();
