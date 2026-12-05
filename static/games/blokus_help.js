(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "blokus",
    "title": {
      "zh": "角斗士棋",
      "en": "Blokus"
    },
    "basic": {
      "win": {
        "zh": "尽量放完自己的板块，终局按剩余方格扣分后最高分获胜。",
        "en": "Place as many pieces as possible and finish with the highest score after unplayed-square penalties."
      },
      "turn": {
        "zh": "选择一块未使用板块，旋转或翻转后放入合法位置。",
        "en": "Choose an unused piece, rotate or flip it, and place it legally."
      },
      "key": {
        "zh": "用角接触向外扩张，并避免堵住自己的后续落点。",
        "en": "Expand through corner contacts while keeping future placements open."
      }
    },
    "rules": {
      "zh": "<h3>棋盘与放置</h3><p>棋盘为 20×20。自己的颜色包括蓝(🔵)、黄(🟡)、红(🔴)和绿(🟢)。第一块必须覆盖本色起始角。之后每块至少与自己的一个角相接，但不能与自己的板块共边。与其他颜色可任意接触。</p><h3>操作</h3><p>选板块后点击或拖动棋盘定位，用方向键或方向按钮微调。↺／↻ 或 Q／E 旋转，⇋ 或 F 翻转，Enter 放置。十字标记表示变换时尽量保持稳定的重心。点棋盘外空白取消。</p><h3>结束与计分</h3><p>所有玩家都无法继续时结束，每个未放方格扣 1 分。放完全部板块加 15 分，最后放单格再加 5 分。最高分获胜。</p>"
    }
  });
})();
