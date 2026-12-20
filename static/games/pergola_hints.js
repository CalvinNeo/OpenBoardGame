(function () {
  'use strict';

  const INSECTS = ['bee', 'ladybug', 'butterfly'];
  const HOLLIES = ['yellow', 'red', 'blue'];
  const T = (language, zh, en) => (language === 'en' ? en : zh);
  const REQ_LABEL = {
    magnolia: ['木兰', 'magnolia'],
    hollyhock: ['蜀葵', 'hollyhock'],
    buttercup: ['毛茛', 'buttercup'],
    lavender: ['薰衣草叶', 'lavender leaves'],
  };
  const ACTION_LABELS = {
    choose_tool: ['拿工具', 'Take a tool'],
    place: ['放置组件', 'Place components'],
    flutter_move: ['飞舞', 'Flutter'],
    take_leaf: ['抽叶片', 'Draw a leaf'],
    take_insect: ['拿昆虫', 'Take an insect'],
    move_drop: ['移动水滴', 'Move a drop'],
    jump_frog: ['青蛙跳', 'Frog jump'],
    use_lantern: ['点灯笼', 'Light a lantern'],
    fill_pot: ['填蜜罐', 'Fill a honey pot'],
    end_action: ['结束行动', 'End action'],
    end_turn: ['结束回合', 'End turn'],
    next_round: ['下一轮', 'Next round'],
    confirm_end: ['确认结果', 'Confirm results'],
  };

  function label(language, info, fallback) {
    return info ? T(language, info.zh, info.en) : (fallback || '');
  }

  function requirementCount(player, req) {
    const garden = player.garden;
    if (req === 'magnolia') return garden.magnolia.length;
    if (req === 'hollyhock') return HOLLIES.reduce((sum, color) => sum + garden.hollyhocks[color].length, 0);
    if (req === 'buttercup') return garden.buttercups.small.length + garden.buttercups.large.length;
    return garden.lavender.leaves;
  }

  function freeSpots(player, insect) {
    const garden = player.garden;
    const out = [];
    if (insect === 'butterfly') {
      HOLLIES.forEach((color) => garden.hollyhocks[color].forEach((flower, index) => {
        if (!flower.butterfly) out.push(`hollyhock:${color}:${index}`);
      }));
      return out;
    }
    if (insect === 'ladybug') {
      garden.magnolia.forEach((piece, index) => { if (!piece.ladybug) out.push(`magnolia:${index}`); });
      return out;
    }
    ['small', 'large'].forEach((size) => garden.buttercups[size].forEach((flower, index) => {
      if (flower.bees < (size === 'small' ? 1 : 2)) out.push(`buttercup:${size}:${index}`);
    }));
    garden.lavender.clusters.forEach((cluster, index) => {
      if (cluster.type === 'flower' && cluster.bees < 3) out.push(`lavender:${index}`);
    });
    return out;
  }

  function occupiedSpots(player, insect) {
    const garden = player.garden;
    const out = [];
    if (insect === 'butterfly') {
      HOLLIES.forEach((color) => garden.hollyhocks[color].forEach((flower, index) => {
        if (flower.butterfly) out.push(`hollyhock:${color}:${index}`);
      }));
    } else if (insect === 'ladybug') {
      garden.magnolia.forEach((piece, index) => { if (piece.ladybug) out.push(`magnolia:${index}`); });
    } else {
      ['small', 'large'].forEach((size) => garden.buttercups[size].forEach((flower, index) => {
        if (flower.bees > 0) out.push(`buttercup:${size}:${index}`);
      }));
      garden.lavender.clusters.forEach((cluster, index) => {
        if (cluster.type === 'flower' && cluster.bees > 0) out.push(`lavender:${index}`);
      });
    }
    if (player.flying[insect] > 0) out.push(`flying:${insect}`);
    return out;
  }

  function spotValue(player, insect, loc) {
    const garden = player.garden;
    const parts = String(loc).split(':');
    if (parts[0] === 'flying') return 0;
    if (insect === 'butterfly') return [1, 2, 2, 3][Math.min(Number(parts[2]), 3)];
    if (insect === 'ladybug') {
      const piece = garden.magnolia[Number(parts[1])];
      if (!piece) return 0;
      const same = garden.magnolia.filter((other) => other.level === piece.level && other.ladybug).length;
      return Math.min(3, same + 1);
    }
    if (parts[0] === 'buttercup') {
      const flower = garden.buttercups[parts[1]][Number(parts[2])];
      const capacity = parts[1] === 'small' ? 1 : 2;
      if (!flower) return 0;
      return flower.bees + 1 >= capacity ? (capacity === 1 ? 2 : 4) : 1;
    }
    const cluster = garden.lavender.clusters[Number(parts[1])];
    return cluster && cluster.bees + 1 >= 3 ? 8 : 2;
  }

  function spotLabel(language, player, loc) {
    const parts = String(loc).split(':');
    if (parts[0] === 'flying') return T(language, '飞舞区', 'flying area');
    if (parts[0] === 'hollyhock') return `${T(language, { yellow: '黄蜀葵', red: '红蜀葵', blue: '蓝蜀葵' }[parts[1]] || parts[1], parts[1])} ${T(language, '第 ' + (Number(parts[2]) + 1) + ' 层', 'level ' + (Number(parts[2]) + 1))}`;
    if (parts[0] === 'magnolia') {
      const piece = player.garden.magnolia[Number(parts[1])];
      const level = piece ? piece.level : Number(parts[1]) + 1;
      return T(language, '木兰第 ' + level + ' 层', 'magnolia level ' + level);
    }
    if (parts[0] === 'buttercup') {
      const name = parts[1] === 'small' ? T(language, '小毛茛', 'small buttercup') : T(language, '大毛茛', 'large buttercup');
      return `${name} #${Number(parts[2]) + 1}`;
    }
    return `${T(language, '薰衣草花', 'lavender flower')} #${Number(parts[1]) + 1}`;
  }

  function insectValue(player, insect) {
    let best = 0;
    freeSpots(player, insect).forEach((spot) => { best = Math.max(best, spotValue(player, insect, spot)); });
    return 1 + best;
  }

  function componentValue(player, data, id) {
    const info = data.components[id];
    if (!info) return 0;
    if (info.kind === 'insect') return insectValue(player, info.insect);
    if (info.kind === 'lantern') return 1.5;
    if (info.kind === 'dragonfly') return 1;
    const garden = player.garden;
    if (info.plant === 'hollyhock') {
      const min = Math.min(...HOLLIES.map((color) => garden.hollyhocks[color].length));
      return 1.4 + (garden.hollyhocks[info.color].length === min ? 1.2 : 0.3);
    }
    if (info.plant === 'magnolia') {
      const buds = garden.magnolia.reduce((sum, piece) => sum + ((piece.kind === 'single' ? 1 : 2) - piece.children.length), 0);
      return (info.size === 'double' ? 2.4 : 1.8) - (garden.magnolia.length && !buds ? 0.6 : 0);
    }
    if (info.plant === 'buttercup') {
      const other = info.size === 'small' ? garden.buttercups.large.length : garden.buttercups.small.length;
      return 1.2 + (other > garden.buttercups[info.size].length ? 2.2 : 0);
    }
    if (info.plant === 'lavender') return 2 + (garden.lavender.leaves % 2 === 1 ? 1.6 : 0);
    return 1;
  }

  function componentWhy(language, player, data, id) {
    const info = data.components[id];
    if (!info) return '';
    const garden = player.garden;
    if (info.kind === 'insect') {
      const spots = freeSpots(player, info.insect);
      return spots.length
        ? T(language, '有 ' + spots.length + ' 个空位可以停，放上去就能计分', spots.length + ' free spot(s) to land on and score')
        : T(language, '现在没有空位，只能先放进飞舞区', 'no free spot yet, so it can only wait in the flying area');
    }
    if (info.kind === 'lantern') return T(language, '灯笼很灵活，留到关键回合再用', 'a lantern is flexible, save it for a key turn');
    if (info.plant === 'hollyhock') {
      const min = Math.min(...HOLLIES.map((color) => garden.hollyhocks[color].length));
      return garden.hollyhocks[info.color].length === min
        ? T(language, '补上最短的一列，三列越接近每朵越值钱', 'fills your shortest column, and closer columns score more per flower')
        : T(language, '多一个蝴蝶落点', 'adds one butterfly spot');
    }
    if (info.plant === 'magnolia') {
      const buds = garden.magnolia.reduce((sum, piece) => sum + ((piece.kind === 'single' ? 1 : 2) - piece.children.length), 0);
      return garden.magnolia.length && !buds
        ? T(language, '暂时没有花苞可种，价值打折', 'no free bud right now, so it is worth less')
        : T(language, '多一层木兰，层数越高分越高', 'adds a magnolia level, and higher levels score more');
    }
    if (info.plant === 'buttercup') {
      const other = info.size === 'small' ? garden.buttercups.large.length : garden.buttercups.small.length;
      return other > garden.buttercups[info.size].length
        ? T(language, '能配成一对得 3 分', 'completes a small-large pair for 3 points')
        : T(language, '先攒着，等另一半配对', 'starts a row, pair it with the other size later');
    }
    if (info.plant === 'lavender') {
      return garden.lavender.leaves % 2 === 1
        ? T(language, '2 分，并凑成一对换花或小蜻蜓', 'scores 2 and completes a pair for a flower or small dragonfly')
        : T(language, '叶子 2 分', 'scores 2 points');
    }
    return T(language, '直接得分', 'scores points');
  }

  function waterOptions(view, player) {
    const nodes = Object.fromEntries([view.data.cascade.start, ...view.data.cascade.nodes, view.data.cascade.end].map((node) => [node.id, node]));
    const drops = player.cascade.drops;
    const out = [];
    drops.forEach((nodeId, index) => {
      if (nodeId === 'end') return;
      const other = drops[1 - index];
      (nodes[nodeId].next || []).forEach((next) => {
        if (next === other && next !== 'end') return;
        out.push({ drop: index, to: next, bottom: next === 'end', insect: nodes[next].insect || null });
      });
    });
    return out;
  }

  function frogOptions(view, player) {
    const lilies = Object.fromEntries(view.data.pond.lilies.map((lily) => [lily.id, lily]));
    const current = player.frog.lily;
    const candidates = current ? lilies[current].neighbors : view.data.pond.lilies.map((lily) => lily.id);
    return candidates.filter((id) => {
      const info = lilies[id];
      if (info.kind === 'insect') return true;
      return !player.frog.requirements_used.includes(info.requirement)
        && requirementCount(player, info.requirement) >= view.data.pond.requirement_min;
    });
  }

  function lilyValue(view, player, id) {
    const lily = view.data.pond.lilies.find((entry) => entry.id === id);
    if (!lily) return { value: 0, kind: 'insect', points: 0 };
    if (lily.kind === 'insect') return { value: insectValue(player, lily.insect), kind: 'insect', points: 0 };
    const stack = view.pond[id] || [];
    const points = stack.length ? view.data.scoring.dragonfly[stack[0]] : 0;
    return { value: points, kind: 'dragonfly', points, size: stack[0] };
  }

  function flutterMoves(player) {
    const moves = [];
    INSECTS.forEach((insect) => {
      const targets = freeSpots(player, insect);
      if (!targets.length) return;
      occupiedSpots(player, insect).forEach((source) => targets.forEach((target) => {
        if (source === target) return;
        const gain = spotValue(player, insect, target) - spotValue(player, insect, source);
        if (gain > 0) moves.push({ insect, source, target, gain });
      }));
    });
    return moves.sort((a, b) => b.gain - a.gain);
  }

  function actionValue(view, player, action) {
    if (action === 'flutter') {
      const moves = flutterMoves(player);
      return 0.5 + Math.min(4, moves.length ? moves[0].gain : 0);
    }
    if (action === 'bird') {
      const piles = view.leaf_piles.reduce((sum, count) => sum + count, 0);
      const colors = new Set(player.leaves.map((id) => view.data.leaves.find((leaf) => leaf.id === id)?.color)).size;
      return piles ? 3.2 + (colors < 5 ? 0.5 : 0) : 1;
    }
    if (action === 'water') {
      const options = waterOptions(view, player);
      if (!options.length) return 0.5 + Math.max(...INSECTS.map((insect) => insectValue(player, insect)));
      let best = 0;
      options.forEach((option) => {
        const value = (option.insect ? insectValue(player, option.insect) : 1) + (option.bottom ? 3 : 0);
        best = Math.max(best, value);
      });
      return 0.5 + best;
    }
    let best = 0;
    frogOptions(view, player).forEach((id) => { best = Math.max(best, lilyValue(view, player, id).value); });
    return 0.5 + best;
  }

  function actionWhy(language, view, player, action) {
    if (action === 'flutter') {
      const moves = flutterMoves(player);
      return moves.length
        ? T(language, '飞舞能把昆虫挪到更值钱的位置', 'a flutter can move an insect to a better spot')
        : T(language, '现在没什么可挪的飞舞', 'a flutter has little to move right now');
    }
    if (action === 'bird') return T(language, '飞鸟给 1 片叶和 1 只昆虫，叶片颜色也计分', 'bird flight gives 1 leaf and 1 insect, and leaf colors score');
    if (action === 'water') {
      const bottom = waterOptions(view, player).some((option) => option.bottom);
      return bottom
        ? T(language, '这滴水能到底部，再拿一块加成板', 'a drop can reach the bottom and claim a bonus tile')
        : T(language, '水滴能拿落点上的昆虫', 'a drop takes the insect on its next spot');
    }
    const best = frogOptions(view, player).map((id) => lilyValue(view, player, id)).sort((a, b) => b.value - a.value)[0];
    if (best && best.kind === 'dragonfly' && best.points) {
      return T(language, '青蛙能跳上蜻蜓睡莲，拿 ' + best.points + ' 分的蜻蜓', 'the frog can reach a dragonfly lily worth ' + best.points + ' points');
    }
    return T(language, '青蛙能拿 1 只昆虫', 'the frog can pick up 1 insect');
  }

  function nodeLabel(language, view, nodeId) {
    if (nodeId === 'end') return T(language, '池底', 'the bottom');
    const node = [...view.data.cascade.nodes, view.data.cascade.start].find((entry) => entry.id === nodeId);
    if (node && node.insect) return label(language, view.data.components[node.insect], node.insect);
    return T(language, '起点', 'the start');
  }

  function toolItems(language, view, player) {
    const slots = (view.targets && view.targets.slots) || [];
    const scored = slots.map((entry) => {
      const tool = view.data.tools.find((item) => item.id === entry.tool);
      const components = tool ? tool.components : [];
      const value = components.reduce((sum, id) => sum + componentValue(player, view.data, id), 0) + actionValue(view, player, entry.action);
      return { entry, tool, components, value };
    }).sort((a, b) => b.value - a.value);
    return scored.slice(0, 3).map((item, index) => {
      const names = item.components.map((id) => label(language, view.data.components[id], id)).join(' + ');
      const whys = item.components.map((id) => componentWhy(language, player, view.data, id)).filter(Boolean).slice(0, 2).join(' ');
      const toolName = item.tool ? label(language, view.data.tool_type_names[item.tool.type], item.tool.type) : '';
      const actionName = label(language, view.data.action_names[item.entry.action], item.entry.action);
      return {
        priority: index === 0 ? 1 : 2,
        title: T(language, '第 ' + (item.entry.slot + 1) + ' 格 · ' + toolName + ' · ' + actionName, 'Space ' + (item.entry.slot + 1) + ' · ' + toolName + ' · ' + actionName),
        reasons: [
          T(language, '拿到 ' + names + '。' + whys, 'Gives ' + names + '. ' + whys),
          T(language, '行动：' + actionWhy(language, view, player, item.entry.action), 'Action: ' + actionWhy(language, view, player, item.entry.action)),
        ],
        action: { type: 'choose_tool', slot: item.entry.slot },
      };
    });
  }

  function placeItems(language, view, player) {
    const pending = view.turn.pending || [];
    const options = (view.targets && view.targets.place) || {};
    return pending.slice(0, 3).map((component, index) => {
      const list = options[component] || [];
      const info = view.data.components[component];
      let reason;
      if (list.length === 1 && Object.keys(list[0]).length === 0) {
        reason = componentWhy(language, player, view.data, component) + T(language, '，直接种下即可。', '. It goes straight in.');
      } else if (list.length && list[0].choice) {
        const flowers = player.garden.lavender.clusters.filter((cluster) => cluster.type === 'flower').length;
        reason = flowers < 2
          ? T(language, '选薰衣草花：花能停 3 只蜂，满员 8 分。', 'Take the lavender flower. It holds 3 bees and scores 8 when full.')
          : T(language, '选小蜻蜓：直接拿 1 分，还算进蜻蜓加成。', 'Take the small dragonfly. It scores 1 and counts for the dragonfly bonus.');
      } else if (list.length) {
        const targets = list.map((option) => option.target).filter((target) => target && target !== 'flying');
        if (info && info.kind === 'insect' && targets.length) {
          let best = targets[0];
          let bestValue = -1;
          targets.forEach((target) => {
            const value = spotValue(player, info.insect, target);
            if (value > bestValue) { bestValue = value; best = target; }
          });
          reason = T(language, '停在 ' + spotLabel(language, player, best) + '（约 ' + bestValue + ' 分）。也可以在花园里直接点虚线框的植物。', 'Land on ' + spotLabel(language, player, best) + ' (about ' + bestValue + ' points). Dashed tokens in the garden work too.');
        } else {
          reason = T(language, '在花园里点一个虚线框的花苞，或从下面的按钮里选。', 'Tap a dashed magnolia bud in the garden or use the buttons below.');
        }
      } else {
        reason = T(language, '等棋盘刷新后再放。', 'Wait for the board to refresh.');
      }
      return {
        priority: index === 0 ? 1 : 2,
        title: T(language, '放置 ' + label(language, info, component), 'Place ' + label(language, info, component)),
        reasons: [reason],
        action: { type: 'place', component },
      };
    });
  }

  function flutterItems(language, view, player) {
    const moves = flutterMoves(player);
    if (!moves.length) {
      return [{
        priority: 1,
        title: T(language, '直接结束飞舞', 'Skip the flutter'),
        reasons: [T(language, '现在没有能让分数变高的挪法。', 'No move raises your score right now.')],
        action: { type: 'end_action' },
      }];
    }
    return moves.slice(0, 2).map((move, index) => ({
      priority: index === 0 ? 1 : 2,
      title: T(language, '把 ' + label(language, view.data.components[move.insect], move.insect) + ' 从 ' + spotLabel(language, player, move.source) + ' 挪到 ' + spotLabel(language, player, move.target), 'Move the ' + label(language, view.data.components[move.insect], move.insect) + ' from ' + spotLabel(language, player, move.source) + ' to ' + spotLabel(language, player, move.target)),
      reasons: [T(language, '这一步大约多 ' + move.gain + ' 分。', 'This move is worth about ' + move.gain + ' more points.')],
      action: { type: 'flutter_move', source: move.source, target: move.target },
    }));
  }

  function waterItems(language, view, player) {
    const options = (view.targets && view.targets.water) || waterOptions(view, player);
    if (!options.length) {
      const insect = [...INSECTS].sort((a, b) => insectValue(player, b) - insectValue(player, a))[0];
      return [{
        priority: 1,
        title: T(language, '任选 1 只' + label(language, view.data.components[insect], insect), 'Take 1 ' + label(language, view.data.components[insect], insect)),
        reasons: [T(language, '水滴已经走不动了，拿最有用的一只昆虫。', 'No drop can move, so take the most useful insect.')],
        action: { type: 'take_insect', insect },
      }];
    }
    const scored = options.map((option) => ({
      option,
      value: (option.insect ? insectValue(player, option.insect) : 1) + (option.bottom ? 3 : 0),
    })).sort((a, b) => b.value - a.value);
    return scored.slice(0, 2).map(({ option, value }, index) => {
      const reasons = [];
      if (option.bottom) reasons.push(T(language, '到底部：任选昆虫，再拿 1 块加成板（昆虫组、蜻蜓或蜜罐）。', 'Bottom: take any insect plus one bonus tile (insect sets, dragonflies or honey pots).'));
      else if (option.insect) reasons.push(T(language, '落点上有' + label(language, view.data.components[option.insect], option.insect) + '。', 'The next spot holds a ' + label(language, view.data.components[option.insect], option.insect) + '.'));
      reasons.push(T(language, '综合价值约 ' + value.toFixed(1) + '。', 'Overall value about ' + value.toFixed(1) + '.'));
      return {
        priority: index === 0 ? 1 : 2,
        title: T(language, '水滴 ' + (option.drop + 1) + ' → ' + nodeLabel(language, view, option.to), 'Drop ' + (option.drop + 1) + ' to ' + nodeLabel(language, view, option.to)),
        reasons,
        action: { type: 'move_drop', drop: option.drop, to: option.to },
      };
    });
  }

  function frogItems(language, view, player) {
    const targets = (view.targets && view.targets.frog) || frogOptions(view, player);
    const scored = targets.map((id) => ({ id, ...lilyValue(view, player, id) })).sort((a, b) => b.value - a.value);
    if (!scored.length) {
      return [{ priority: 1, title: T(language, '结束青蛙行动', 'End the frog action'), reasons: [T(language, '现在没有能跳的睡莲。', 'No lily is reachable.')], action: { type: 'end_action' } }];
    }
    return scored.slice(0, 2).map((entry, index) => {
      const lily = view.data.pond.lilies.find((item) => item.id === entry.id);
      const name = lily.kind === 'insect'
        ? label(language, view.data.components[lily.insect], lily.insect)
        : T(language, REQ_LABEL[lily.requirement][0] + '睡莲', REQ_LABEL[lily.requirement][1] + ' lily');
      const reason = entry.kind === 'dragonfly'
        ? T(language, '堆顶蜻蜓值 ' + entry.points + ' 分。', 'The top dragonfly is worth ' + entry.points + ' points.')
        : T(language, '直接拿 1 只' + name + '。', 'Take 1 ' + name + '.');
      return { priority: index === 0 ? 1 : 2, title: T(language, '跳到' + name, 'Hop to the ' + name), reasons: [reason], action: { type: 'jump_frog', lily: entry.id } };
    });
  }

  function waitingItems(language, view, player) {
    const items = [];
    const sorted = [...view.players].sort((a, b) => b.score.total - a.score.total);
    const leader = sorted[0];
    const gap = leader.score.total - player.score.total;
    items.push({
      priority: 1,
      title: T(language, '关注 ' + leader.name + '（' + leader.score.total + ' 分）', 'Watch ' + leader.name + ' (' + leader.score.total + ' points)'),
      reasons: [gap > 0
        ? T(language, '你落后 ' + gap + ' 分。看看对手缺哪种植物，下一轮抢对应的工具。', 'You are ' + gap + ' points behind. See which plants they lack and contest those tools next round.')
        : T(language, '你现在领先。留意对手的蜜罐和瀑布加成。', 'You lead right now. Watch the others honey pots and cascade bonuses.')],
      action: { type: 'wait' },
    });
    const lilies = view.data.pond.lilies
      .filter((lily) => lily.kind === 'dragonfly' && !player.frog.requirements_used.includes(lily.requirement))
      .map((lily) => ({ lily, count: requirementCount(player, lily.requirement), need: view.data.pond.requirement_min, top: (view.pond[lily.id] || [])[0] }))
      .sort((a, b) => (b.count - b.need) - (a.count - a.need));
    if (lilies.length) {
      const next = lilies[0];
      const name = T(language, REQ_LABEL[next.lily.requirement][0], REQ_LABEL[next.lily.requirement][1]);
      items.push({
        priority: 2,
        title: T(language, '蜻蜓睡莲：' + name + ' ' + next.count + ' / ' + next.need, 'Dragonfly lily: ' + name + ' ' + next.count + ' / ' + next.need),
        reasons: [T(language, '凑够 ' + next.need + ' 就能跳上去拿蜻蜓' + (next.top ? T(language, '（堆顶 ' + view.data.scoring.dragonfly[next.top] + ' 分）', ' (top one ' + view.data.scoring.dragonfly[next.top] + ' points)') : '') + '。', 'Reach ' + next.need + ' to hop there for a dragonfly' + (next.top ? T(language, ' (top one ' + view.data.scoring.dragonfly[next.top] + ' points)', '') : '') + '.')],
        action: { type: 'wait' },
      });
    }
    return items;
  }

  window.getPergolaHints = function (view, language) {
    if (!view) {
      return { summary: T(language, '游戏开始后这里会给出建议。', 'Advice appears once the game starts.'), items: [], available: [], notes: [] };
    }
    const player = view.players.find((entry) => entry.player_id === view.you) || view.players[0];
    const legal = view.legal_actions || [];
    const available = legal.map((kind) => (ACTION_LABELS[kind] ? T(language, ACTION_LABELS[kind][0], ACTION_LABELS[kind][1]) : kind));
    const notes = [];
    if (view.solo && view.challenge) {
      notes.push(T(language, '单人挑战：' + view.challenge.zh + '（参考分 ' + view.challenge.przemek + ' / ' + view.challenge.golab + '）', 'Solo challenge: ' + view.challenge.en + ' (reference ' + view.challenge.przemek + ' / ' + view.challenge.golab + ')'));
    }
    const round = T(language, '第 ' + view.round + ' / ' + view.max_rounds + ' 轮', 'Round ' + view.round + ' / ' + view.max_rounds);
    if (view.stage === 'round_review') {
      return {
        summary: round + ' · ' + T(language, '本轮结束', 'round complete'),
        situation: T(language, '所有人按 Next Round 才继续。', 'Everyone must press Next Round to continue.'),
        available, notes,
        items: [{ priority: 1, title: T(language, '核对本轮得分后按 Next Round', 'Check the round summary, then press Next Round'), reasons: [T(language, '先看谁的分数涨得最多，再决定下一轮抢什么。', 'See who gained the most before deciding what to contest next.')], action: { type: 'next_round' } }],
      };
    }
    if (view.stage !== 'playing') {
      return {
        summary: round + ' · ' + T(language, '终局计分', 'final scoring'),
        situation: T(language, '逐项核对后确认，所有人确认后这里会出现 Play Again。', 'Check the itemized scores and confirm. Play Again appears here after everyone confirms.'),
        available, notes,
        items: [{ priority: 1, title: T(language, '确认终局结果', 'Confirm the final results'), reasons: [T(language, '比分项表里的昆虫、蜜罐和加成都对得上。', 'Compare insects, pots and bonuses against the itemized table.')], action: { type: 'confirm_end' } }],
      };
    }
    const mine = view.current_turn === view.you;
    if (!mine) {
      const actor = view.players.find((entry) => entry.player_id === view.current_turn);
      return {
        summary: round + ' · ' + T(language, '等待 ' + (actor ? actor.name : ''), 'waiting for ' + (actor ? actor.name : '')),
        situation: T(language, '现在不是你的回合。可以先看别人的花园做准备。', 'It is not your turn. Use the time to study the other gardens.'),
        available: [], notes,
        items: waitingItems(language, view, player),
      };
    }
    let items = [];
    let situation = '';
    if (legal.includes('place')) {
      items = placeItems(language, view, player);
      situation = T(language, '先放完组件，再做行动。', 'Place your components before the action.');
    } else if (legal.includes('choose_tool')) {
      items = toolItems(language, view, player);
      situation = T(language, '比较每把工具的组件和它对应的行动。', 'Weigh each tool components against the action on its space.');
    } else if (legal.includes('move_drop')) {
      items = waterItems(language, view, player);
      situation = T(language, '选一滴水和它的下一格。', 'Pick a drop and its next spot.');
    } else if (legal.includes('jump_frog')) {
      items = frogItems(language, view, player);
      situation = T(language, '青蛙只能跳到相邻的睡莲。', 'The frog can only hop to an adjacent lily.');
    } else if (legal.includes('take_leaf')) {
      const pile = view.leaf_piles.indexOf(Math.max(...view.leaf_piles));
      items = [{ priority: 1, title: T(language, '从第 ' + (pile + 1) + ' 堆抽叶片', 'Draw from pile ' + (pile + 1)), reasons: [T(language, '三堆都是牌背朝上，抽张数最多的一堆最稳。', 'All piles are face-down, so the tallest pile is the safest pick.')], action: { type: 'take_leaf', pile } }];
      situation = T(language, '叶片会带给你 1 只昆虫。', 'The leaf gives you 1 insect.');
    } else if (legal.includes('take_insect')) {
      const insect = [...INSECTS].sort((a, b) => insectValue(player, b) - insectValue(player, a))[0];
      items = [{ priority: 1, title: T(language, '任选 1 只' + label(language, view.data.components[insect], insect), 'Take 1 ' + label(language, view.data.components[insect], insect)), reasons: [T(language, '它现在有地方停，放上去就能计分。', 'It has a free spot and can score right away.')], action: { type: 'take_insect', insect } }];
      situation = T(language, '没有别的可拿时，任选 1 只昆虫。', 'When nothing else is available, take any 1 insect.');
    } else if (legal.includes('flutter_move')) {
      items = flutterItems(language, view, player);
      situation = T(language, '飞舞可以不挪完，也可以直接结束。', 'You may flutter fewer insects or skip it.');
    }
    const extras = [];
    if (legal.includes('fill_pot')) extras.push({ priority: 1, title: T(language, '填 1 个蜜罐', 'Fill a honey pot'), reasons: [T(language, '蜜蜂数量已经够，填蜜罐是白拿的分。', 'You have enough bees on buttercups, so the pot is free points.')], action: { type: 'fill_pot' } });
    if (legal.includes('use_lantern')) extras.push({ priority: 2, title: T(language, '点一盏灯笼', 'Light a lantern'), reasons: [T(language, '灯笼不用就浪费了，先用掉再结束回合。', 'Unused lanterns are wasted, so use one before you end the turn.')], action: { type: 'use_lantern' } });
    if (!items.length && !extras.length) {
      if (legal.includes('end_action')) items = [{ priority: 1, title: T(language, '结束行动', 'End the action'), reasons: [T(language, '这一步没有更多收益了。', 'Nothing else to gain from this action.')], action: { type: 'end_action' } }];
      else if (legal.includes('end_turn')) items = [{ priority: 1, title: T(language, '结束回合', 'End the turn'), reasons: [T(language, '收尾完成，可以结束回合。', 'Everything is placed, so end your turn.')], action: { type: 'end_turn' } }];
    }
    return {
      summary: round + ' · ' + T(language, '轮到你（' + player.score.total + ' 分）', 'your turn (' + player.score.total + ' points)'),
      situation,
      available,
      items: [...items, ...extras].slice(0, 4),
      notes,
    };
  };
})();
