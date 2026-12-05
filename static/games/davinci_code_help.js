(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "davinci_code",
    "title": {
      "zh": "达芬奇密码",
      "en": "Da Vinci Code"
    },
    "basic": {
      "win": {
        "zh": "成为最后一位密码行中仍有暗牌的玩家。",
        "en": "Be the last player with a hidden tile remaining in your code row."
      },
      "turn": {
        "zh": "抽一块数字板，猜对手一块暗牌，猜中可继续或停手。",
        "en": "Draw a tile and guess an opponent’s hidden tile, continuing or stopping after a correct guess."
      },
      "key": {
        "zh": "利用升序排列和已公开信息推理，同时避免猜错暴露自己。",
        "en": "Use ordered rows and revealed information without exposing your own tiles through failed guesses."
      }
    },
    "rules": {
      "zh": "<h3>抽牌与猜测</h3><p>回合开始抽一块，仅自己看见。先选对手暗牌，再点黑(⚫)或白(⚪)数字面板上的精确值立即提交。猜中揭开对手牌，可继续或停止。停手把抽到牌暗置插入，猜错则明置插入。</p><h3>顺序与空牌库</h3><p>数字从左至右升序，同值黑在白前。每色有 0–11。牌库空后猜错不能再翻抽牌，改为翻开自己一块暗牌。行上的 # 表示位置而不是牌值。</p><h3>进阶与操作</h3><p>进阶加入黑白各一块横杠(━)，初始持有者需选合法插入位，之后涉及横杠仍从合法位置选择。重复点目标、点空白或 Escape 可取消目标。Explain 先点后选能查看说明而不猜牌。</p>"
    }
  });
})();
