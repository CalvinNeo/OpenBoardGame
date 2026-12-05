(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "carcassonne",
    "title": {
      "zh": "卡卡颂",
      "en": "Carcassonne"
    },
    "basic": {
      "win": {
        "zh": "通过城市、道路、修道院和田野获得最高总分。",
        "en": "Earn the most points from cities, roads, monasteries and fields."
      },
      "turn": {
        "zh": "抽取并放置一块地形，随后可在新板块未被占据的区域放一名随从。",
        "en": "Place a drawn tile and optionally put a meeple on an unoccupied feature of that tile."
      },
      "key": {
        "zh": "合理连接地形并及时完成区域，让有限的随从持续得分。",
        "en": "Complete features efficiently so your limited meeples return and score again."
      }
    },
    "rules": {
      "zh": "<h3>地形与随从</h3><p>新板块必须与已有板块共边，接触边的道路、城市和田野都要匹配。若没有合法位置则弃掉并重抽。随从只能放在刚放的新板块上，且该连通区域不能已有任何玩家随从。完成区域后计分并返还随从，农夫留在田野直到终局。</p><h3>计分</h3><p>道路每块 1 分。完整城市每块和每面盾牌各 2 分，未完成城市终局改为各 1 分。修道院按自身及周围八格计分，最多 9 分。农夫在终局按田野相邻的每座完整城市得 3 分。</p><h3>结束与操作</h3><p>最后一块地形放置后，结算未完成区域与田野。最高分获胜，平手共同获胜。先选落点与朝向，再按界面确认。Help 查看规则，Explain 查看当前区域含义，Escape 取消未提交选择或关闭帮助。</p>"
    }
  });
})();
