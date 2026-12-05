(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "wriggle_roulette",
    "title": {
      "zh": "鳗载而归",
      "en": "Wriggle Roulette"
    },
    "basic": {
      "win": {
        "zh": "有人一轮后达到二十分时结束，累计鳗鱼(🪱)最多者获胜。",
        "en": "Once someone reaches twenty after a round, the highest eel(🪱) score wins."
      },
      "turn": {
        "zh": "按顺序秘密选择抓取数量，全部提交后同时揭晓，选零则收手。",
        "en": "Choose a secret handful size in order and reveal together, choosing zero to leave."
      },
      "key": {
        "zh": "估计蛇群(🐍)阈值和别人抓的数量，在安全退出与更大收益间取舍。",
        "en": "Judge the snake(🐍) threshold and opposing handfuls when deciding whether to leave."
      }
    },
    "rules": {
      "zh": "<h3>抓取与退出</h3><p>2–8 人。按高亮玩家起始顺序秘密选数量，两人可选 0–6，三至八人可选 0–4。全部提交后同时揭晓，鳗鱼留在各人面前，蛇放中央。选零立即把自己面前全部鳗鱼计分，实体放回袋中，并安全退出本轮。</p><h3>蛇群爆发</h3><p>两至八人的蛇阈值依次为 6／7／9／11／13／15／17。中央加新揭晓蛇达到阈值时，比较仍在场玩家本次实际抓取数量，鳗鱼与蛇都计。并列抓最多者全部爆掉，失去未入账鳗鱼。其他仍在场者把面前和刚抓到的鳗鱼全数计分，早先退出者保留得分。</p><h3>下一抓与胜负</h3><p>本抓最后一位玩家若仍在场，由他领下一抓，否则顺时针找下一位。该轮最后一抓的末位玩家成为下一轮先手。有人一轮结束达到二十分后比较总分，平手比较最终轮退出时间，越晚越优，同一抓退出则共享胜利。数字版精确抓取，不使用实体误抓过量规则。</p>"
    }
  });
})();
