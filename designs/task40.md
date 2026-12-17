# Task 40: 游戏 Help & Explain 按钮实现指南

## 功能需求

### Help 按钮
点击弹出游戏规则对话框，要求：
+ 要讲人话，用有逻辑的把这些短句给串起来，让人能看懂。
+ 你的目的是讲解问题让人听明白，而不是去解释你为什么要这么讲解，也不是描述你这么讲解会有什么后果。
+ 支持中文和英文，可以通过顶层的按钮切换。中、英、Close 按钮都在顶层标题栏的一排靠右，并且这一排高度要低一点。
+ 严格禁止用分号串联碎短句，要说前后贯通的句子。
+ 游戏讲解需要先讲解基本规则便于快速上手，再讲解进阶规则。基本规则包括各用一句话讲明白下面的事情：
  * 靠比什么赢
  * 每回合到底能做什么
  * 玩这个游戏的重点
+ 如果游戏中使用了图标/emoji，那么在讲解中必须也把这个图标/emoji 括弧在其名字的后面。
+ 对于游戏中机制复杂的卡牌/效果/奖励等，应该在 Help 中有专门的章节讲解。
+ 如果玩法讲解较长，要在顶部引入 tab 方便切换章节。tab 不要跟随主体内容滚动，而是固定在头部，并且也要压缩高度。
+ 不要包含显而易见的讲解，例如“地图可以缩放”、Hint 按钮。
+ 对于复杂的游戏，应该首先介绍基础的框架，然后在介绍外围的机制。在介绍机制的时候，应当注重内聚性，即在一个地方讲完这个机制所有的内容，而不要分散。
+ 对于复杂的并列关系，引入列表来整理，而不是铺一长段。
+ 对于复杂的规则，例如计分，或者交互关系，可以考虑使用表格来表达。
+ 【特别注意】对于难以指代的位置或者板块，可以考虑截取游戏区域的图（优先手机版）来加以说明。
  * 体现到 Help 上，不是增加界面导览环节，而是当你在提到操作流程的时候，界面如果很复杂，需要给个图告诉我是界面的哪里。


### Explain 按钮
- 点击进入"解释模式"
- 解释模式下：
  1. **有解释的按钮**：显示虚线高亮 + 问号光标，点击显示功能说明
  2. **无解释的按钮**：外观不变、光标不变，但点击不触发原功能
  3. **已 disabled 的按钮**：仍可点击查看解释
- 退出方式：点击有解释的按钮后自动退出，或按 ESC 退出
- 内容
  + 【重要】Explain 的内容，不仅要包括这个展示元素/交互元素本身的功能，也要解释这个它所展示的内容的含义。例如但不局限于：
    * Explain “抽牌区的卡”的时候，不仅要解释抽牌区是做什么用的，也要解释当前这个卡的效果是什么。
    * Explain 某个行动的时候，要解释这个行动的意义和目的，以及可能的副作用。

## 实现要点

### 1. 问号光标仅在有解释的按钮上显示

**错误做法：**
```css
body.explain-mode {
  cursor: help;  /* 整个页面都变问号 */
}
```

**正确做法：**
- 进入模式时给有解释的按钮添加 class（如 `has-explanation`）
- CSS 只对该 class 设置问号光标：
```css
body.explain-mode button.has-explanation {
  cursor: help;
  outline: 2px dashed #3b82f6;
}
```

### 2. 解释模式下禁用所有按钮功能

**要点：**
- 用事件捕获（第三参数 `true`）拦截点击
- 对非功能按钮（如 Help/Explain 本身、Modal 关闭按钮）不拦截
```javascript
document.addEventListener("click", (e) => {
  if (!explainMode) return;

  const button = e.target.closest("button");
  if (!button) return;
  if (button === explainBtn || button === helpBtn) return;  // 不拦截自身
  if (button === modalCloseBtn) return;  // 不拦截关闭按钮

  e.preventDefault();
  e.stopPropagation();
  // 如果有解释则显示...
}, true);
```

### 3. Disabled 按钮也能点击查看解释

**问题：** 浏览器不会在 disabled 元素上触发 click/mousedown 事件

**解决方案：** 使用 `pointerdown` + 坐标检测
```javascript
function findButtonAtPoint(x, y) {
  for (const buttonId of Object.keys(BUTTON_EXPLANATIONS)) {
    const btn = document.getElementById(buttonId);
    if (!btn) continue;
    const rect = btn.getBoundingClientRect();
    if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
      return buttonId;
    }
  }
  return null;
}

document.addEventListener("pointerdown", (e) => {
  if (!explainMode) return;

  const buttonId = findButtonAtPoint(e.clientX, e.clientY);
  if (buttonId) {
    e.preventDefault();
    e.stopPropagation();
    showButtonExplanation(buttonId);
    exitExplainMode();
  }
}, true);
```

### 4. 游戏切换时显示/隐藏按钮

在 `app.js` 的游戏面板切换逻辑中调用：
```javascript
if (typeof showXxxHeaderActions === "function") {
  showXxxHeaderActions(showXxx);
}
```

## 参考实现

Project L 的实现见 `static/games/project_l.js` 中的 Help/Explain 相关代码。
