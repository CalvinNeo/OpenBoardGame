(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "wandering_towers",
    "title": {
      "zh": "巫师飞塔",
      "en": "Wandering Towers"
    },
    "basic": {
      "win": {
        "zh": "让全部巫师进入拉文斯堡，并灌满所有药水瓶，争取先完成。",
        "en": "Get every wizard into Ravenskeep and fill all potion flasks."
      },
      "turn": {
        "zh": "用移动牌移动巫师或塔楼，也可花药水使用允许的法术。",
        "en": "Use movement cards on wizards or towers and spend filled potions for legal spells."
      },
      "key": {
        "zh": "记住被塔盖住的巫师，利用覆盖灌药并安排入堡时机。",
        "en": "Remember covered wizards, fill potions through captures and time entry into the keep."
      }
    },
    "rules": {
      "zh": "<h3>移动</h3><p>按所选移动牌移动巫师、塔或符合条件的叠塔，方向与步数依牌面。塔楼可以覆盖巫师，被覆盖者暂时不能移动。移动塔时，其上的巫师和更高塔一起移动。</p><h3>城堡与药水</h3><p>巫师到达拉文斯堡后进入并离开地图，城堡按规则移动到下一个合法位置。用塔盖住巫师可灌药水，药水也能支付公开法术。必须同时满足全部巫师入堡和所有瓶已满，不能只完成其中一个。</p><h3>结束与操作</h3><p>有人达标后按规则完成当前圈并比较胜负。点选牌和目标，在地图附近确认动作。图标、瓶状态、巫师和叠塔均可 Explain，点击空白或 Escape 取消未提交选择。</p>"
    }
  });
})();
