(function () {
  "use strict";
  const GAME_ID = "ctrl";
  const PREFIX = "ctrl";
  const escape = (value) => String(value ?? "").split("&").join("&amp;").split("<").join("&lt;").split(">").join("&gt;").split('"').join("&quot;").split("'").join("&#39;");
  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "卡卡立方", en: "Ctrl" },
    basic: {
      win: {
        zh: "把方块铺在中央立方体的表面上，终局时从四个侧面和正上方数每种颜色的可见面，面数最多的人获胜。",
        en: "Grow your blocks over the central cube. At the end everyone counts the faces of their colour that can be seen from the four sides and from above, and the most faces wins.",
      },
      turn: {
        zh: "每回合先拔掉自己的旗帜，然后贴着表面连续放 3 个方块，最后把旗帜插回自己某个方块的一个外露面。",
        en: "Each turn take your flag off, place 3 blocks in one straight path along the surface, then plug your flag back into an exposed face of one of your blocks.",
      },
      key: {
        zh: "方块爬得越高越靠外就越容易被多个方向看到，但别人的方块会盖住你的面，旗帜会挡住你的面。",
        en: "Blocks that climb high and stick out are seen from more directions, but other blocks cover your faces and flags block them.",
      },
    },
    sections: [
      { id: "setup", label: { zh: "开局", en: "Setup" }, html: {
        zh: "<p>中央是一个 3×3×3 的黑色立方体，底面贴着桌面，整局都不能翻到底面。四人局每种颜色在四个侧面的底排中间各放 1 个方块，并把旗帜(🚩)竖着插在上面。三人局背面留空，另外两块改放在贴着背面的那一列。两人局使用全部四种颜色。</p>",
        en: "<p>The battlefield starts as a black 3 × 3 × 3 cube standing on the table. Its underside can never be used. With four players each colour plugs one block into the bottom centre of a side face and stands its flag(🚩) on top of it. With three players the back face stays empty and the two side blocks move next to it. Two players use all four colours.</p>",
      } },
      { id: "path", label: { zh: "铺路", en: "Paths" }, html: {
        zh: "<p>第一块必须贴着自己颜色的某个方块，面贴面，不算斜角。之后选一个方向贴着表面直走，放第 2 块和第 3 块，路径不能离开立方体。</p><p>走到棱边时，下一块向前翻 90° 落到新的面上，不能直着伸出去。遇到 1 格高的台阶就直接跨上去或跨下来，方向不变。遇到 2 格以上的墙，下一块立在自己上面开始爬墙，爬到墙顶再向前翻到墙顶。</p><p>桌面会挡住路，但最后一块可以贴着桌面。对手旗帜所在的那一格不能放方块。每个颜色的第一回合不能把任何一块放在对手起始方块的旁边。</p>",
        en: "<p>The first block must touch one of your own blocks face to face, not corner to corner. Then pick a direction and place the second and third blocks in a straight path along the surface. The path may never leave the battlefield.</p><p>At an edge the next block rolls 90 degrees forward onto the new face instead of sticking straight out. A step that is only one block high is simply stepped up or down without turning. A wall of two or more blocks is climbed by standing the next block on your own block, and the path rolls over the top once it gets there.</p><p>The table stops a path, although the last block may rest on it. You may not place a block in a space that holds an opponent's flag(🚩). On each colour's first turn none of its blocks may touch an opponent's starting block.</p>",
      } },
      { id: "flags", label: { zh: "旗帜", en: "Flags" }, html: {
        zh: "<p>旗帜(🚩)只能插在自己颜色方块的一个外露面上，不能朝下。对手不能把方块放进旗帜所在的那一格，也不能移动你的旗帜。</p><p>回合开始时你会先拔旗，所以被自己旗帜挡住的那一格轮到你时就空出来了。终局时旗帜还会挡住它身后的面。</p>",
        en: "<p>A flag(🚩) goes into an exposed face of one of your own blocks and may never point down. Opponents cannot place a block in the space the flag occupies and cannot move your flag.</p><p>You take your flag off at the start of your turn, so the space it blocked opens up for you. At the end of the game a flag still hides the faces behind it.</p>",
      } },
      { id: "score", label: { zh: "计分", en: "Scoring" }, html: {
        zh: "<p>从四个侧面和正上方各看一次，数每种颜色最外层的方块面，每个面算 1 分。朝桌面的底面不计分。</p><p>被别的方块挡住的面不算，被旗帜(🚩)挡住的面也不算。同一个方块最多可以算 5 分，因为它的不同面可以分别从不同方向看到。</p><p>同分时旗帜(🚩)插得最高的人获胜。</p>",
        en: "<p>Look once from each of the four sides and once from straight above, and count the outermost block faces of every colour. Each face is worth 1 point. Faces that point down at the table never count.</p><p>A face covered by another block does not count, and neither does a face with a flag(🚩) in front of it. One block can be worth up to 5 points because different faces of it show from different directions.</p><p>If players tie, the tallest flag(🚩) wins.</p>",
      } },
      { id: "two", label: { zh: "两人局", en: "Two players" }, html: {
        zh: "<p>两人局每人控制两种颜色。开局时秘密选一种作为计分颜色，另一种只用来干扰和阻挡。</p><p>每回合任选自己的一种颜色放 3 块，并重新插这一种颜色的旗帜(🚩)。对手看不到你的选择，终局时才亮出来，只计你选的那种颜色。</p>",
        en: "<p>With two players each of you controls two colours. At the start you secretly pick one of them to score, and the other one is only there to distract and block.</p><p>Each turn choose either of your colours, place 3 blocks of it and re-plant that colour's flag(🚩). Your opponent cannot see your choice. It is revealed at the end and only that colour scores.</p>",
      } },
      { id: "controls", label: { zh: "操作", en: "Controls" }, html: {
        zh: "<p>单指拖动旋转视角，双指捏合或滚轮缩放。点发光的格子选落点，先点第 1 格，再点第 2 格和第 3 格，然后点确认。点空白处取消选择。</p><p>插旗时点自己方块的一个面，再点确认。右上角的按钮可以左右转 45° 或复位视角。</p>",
        en: "<p>Drag with one finger to rotate, pinch or scroll to zoom. Tap a glowing space to choose it: tap the first, then the second, then the third, and confirm. Tap empty space to cancel.</p><p>To plant the flag tap a face of one of your blocks and confirm. The buttons in the corner turn the view by 45 degrees or reset it.</p>",
      } },
    ],
  };
  const COLORS = {
    yellow: { label: "Yellow", hex: 0xf2cd5c, css: "#f2cd5c", shape: "square" },
    green: { label: "Green", hex: 0x86d3a4, css: "#86d3a4", shape: "circle" },
    blue: { label: "Blue", hex: 0x7cc4e8, css: "#7cc4e8", shape: "diamond" },
    pink: { label: "Pink", hex: 0xf4a8bd, css: "#f4a8bd", shape: "triangle" },
  };
  const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const SIDES = ["top", "front", "right", "back", "left"];
  const SIDE_LABEL = { top: "Top", front: "Front", right: "Right", back: "Back", left: "Left" };
  const SIDE_INDEX = { top: 2, front: 4, right: 0, back: 5, left: 1 };
  const PRESET = {
    top: { yaw: 0, pitch: 1.55 },
    front: { yaw: 0, pitch: 0.14 },
    right: { yaw: Math.PI / 2, pitch: 0.14 },
    back: { yaw: Math.PI, pitch: 0.14 },
    left: { yaw: -Math.PI / 2, pitch: 0.14 },
  };
  const HOME = { yaw: 0.62, pitch: 0.5 };
  const MIN_PITCH = 0.03, MAX_PITCH = 1.55, MIN_ZOOM = 0.55, MAX_ZOOM = 2.2;
  const same = (first, second) => first[0] === second[0] && first[1] === second[1] && first[2] === second[2];
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const uniqueCells = (cells) => {
    const seen = new Set();
    return cells.filter((cell) => {
      const key = cell.join(",");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };

  function createStage(byId) {
    const THREE = window.THREE;
    const canvas = byId("Canvas");
    const host = byId("Stage");
    if (!THREE || !canvas || !host) return null;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
    } catch (error) {
      return null;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xcfc8ba, 0.92));
    const sun = new THREE.DirectionalLight(0xffffff, 0.72);
    sun.position.set(5, 12, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -11;
    sun.shadow.camera.right = 11;
    sun.shadow.camera.top = 11;
    sun.shadow.camera.bottom = -11;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 40;
    sun.shadow.bias = -0.002;
    scene.add(sun);

    const table = new THREE.Mesh(new THREE.CircleGeometry(10, 56), new THREE.MeshBasicMaterial({ color: 0xefece3 }));
    table.rotation.x = -Math.PI / 2;
    table.position.y = -0.03;
    scene.add(table);
    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.22 }));
    catcher.rotation.x = -Math.PI / 2;
    catcher.receiveShadow = true;
    scene.add(catcher);

    function roundRect(g, x, y, w, h, r) {
      g.beginPath();
      g.moveTo(x + r, y);
      g.lineTo(x + w - r, y);
      g.quadraticCurveTo(x + w, y, x + w, y + r);
      g.lineTo(x + w, y + h - r);
      g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      g.lineTo(x + r, y + h);
      g.quadraticCurveTo(x, y + h, x, y + h - r);
      g.lineTo(x, y + r);
      g.quadraticCurveTo(x, y, x + r, y);
      g.closePath();
    }
    function holeTexture() {
      const size = 128;
      const sheet = document.createElement("canvas");
      sheet.width = size;
      sheet.height = size;
      const g = sheet.getContext("2d");
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, size, size);
      g.fillStyle = "#dcdcdc";
      roundRect(g, 30, 30, 68, 68, 12);
      g.fill();
      g.fillStyle = "#bcbcbc";
      roundRect(g, 42, 42, 44, 44, 8);
      g.fill();
      const texture = new THREE.CanvasTexture(sheet);
      texture.encoding = THREE.sRGBEncoding;
      return texture;
    }

    const hole = holeTexture();
    const blockGeo = new THREE.BoxGeometry(0.94, 0.94, 0.94);
    const ghostGeo = new THREE.BoxGeometry(0.86, 0.86, 0.86);
    const ghostEdges = new THREE.EdgesGeometry(ghostGeo);
    const markGeo = new THREE.PlaneGeometry(0.46, 0.46);
    const frameGeo = new THREE.PlaneGeometry(0.9, 0.9);
    const faceGeo = new THREE.PlaneGeometry(0.72, 0.72);
    const poleGeo = new THREE.CylinderGeometry(0.05, 0.05, 1, 10);
    poleGeo.translate(0, 0.5, 0);
    const pennantGeo = new THREE.BufferGeometry();
    pennantGeo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0.17, 0, 0, -0.17, 0, 0.5, 0, 0], 3));
    pennantGeo.setAttribute("normal", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    const UP = new THREE.Vector3(0, 1, 0);
    const FRONT = new THREE.Vector3(0, 0, 1);
    const INK = 0x1f2a33;
    const materials = {};
    Object.keys(COLORS).forEach((color) => {
      const info = COLORS[color];
      const dark = new THREE.Color(info.hex).multiplyScalar(0.6);
      materials[color] = {
        block: new THREE.MeshStandardMaterial({ color: info.hex, map: hole, roughness: 0.62, metalness: 0.02 }),
        flag: new THREE.MeshStandardMaterial({ color: dark, roughness: 0.5, side: THREE.DoubleSide }),
        preview: new THREE.MeshBasicMaterial({ color: dark, transparent: true, opacity: 0.92, side: THREE.DoubleSide }),
        soft: new THREE.MeshBasicMaterial({ color: info.hex, transparent: true, opacity: 0.3, depthWrite: false }),
        solid: new THREE.MeshBasicMaterial({ color: info.hex, transparent: true, opacity: 0.8, depthWrite: false }),
        line: new THREE.LineBasicMaterial({ color: dark, transparent: true, opacity: 0.9 }),
        lineStrong: new THREE.LineBasicMaterial({ color: INK }),
        mark: new THREE.MeshBasicMaterial({ color: info.hex, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false }),
        markStrong: new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
        face: new THREE.MeshBasicMaterial({ color: new THREE.Color(info.hex).lerp(new THREE.Color(0xffffff), 0.25), transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }),
      };
    });
    const frameMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false });
    const hiddenMat = new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.86, side: THREE.DoubleSide, depthWrite: false });

    const coreTexture = hole.clone();
    coreTexture.wrapS = THREE.RepeatWrapping;
    coreTexture.wrapT = THREE.RepeatWrapping;
    coreTexture.repeat.set(3, 3);
    coreTexture.needsUpdate = true;
    const core = new THREE.Mesh(new THREE.BoxGeometry(2.96, 2.96, 2.96), new THREE.MeshStandardMaterial({ color: 0x3a4047, map: coreTexture, roughness: 0.75 }));
    core.position.set(0, 1.5, 0);
    core.castShadow = true;
    core.receiveShadow = true;
    scene.add(core);

    const blocksGroup = new THREE.Group();
    const flagGroup = new THREE.Group();
    const ghostGroup = new THREE.Group();
    const markGroup = new THREE.Group();
    const highlightGroup = new THREE.Group();
    scene.add(blocksGroup, flagGroup, ghostGroup, markGroup, highlightGroup);
    const blockMeshes = new Map();
    const flagGroups = {};
    let previewFlag = null;
    let solids = [];

    const centerOf = (cell) => new THREE.Vector3(cell[0] - 1, cell[1] + 0.5, cell[2] - 1);
    const dirOf = (index) => new THREE.Vector3(DIRS[index][0], DIRS[index][1], DIRS[index][2]);
    function clearGroup(group) {
      while (group.children.length) group.remove(group.children[0]);
    }
    function makeFlag(material) {
      const group = new THREE.Group();
      const pole = new THREE.Mesh(poleGeo, material);
      const pennant = new THREE.Mesh(pennantGeo, material);
      pennant.position.set(0.04, 0.8, 0);
      pole.castShadow = true;
      pennant.castShadow = true;
      group.add(pole, pennant);
      return group;
    }
    function placeOnFace(mesh, cell, dirIndex, offset) {
      const dir = dirOf(dirIndex);
      mesh.position.copy(centerOf(cell)).addScaledVector(dir, offset);
      mesh.quaternion.setFromUnitVectors(FRONT, dir);
    }

    const view = { yaw: HOME.yaw, pitch: HOME.pitch, zoom: 1, radius: 3.2, target: new THREE.Vector3(0, 1.5, 0) };
    const goal = { yaw: HOME.yaw, pitch: HOME.pitch, zoom: 1, radius: view.radius, target: view.target.clone() };
    function fitDistance(radius) {
      const vertical = camera.fov * Math.PI / 180;
      const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * camera.aspect);
      return radius / Math.sin(Math.min(vertical, horizontal) / 2) * 0.92;
    }
    function applyCamera() {
      const distance = fitDistance(view.radius) * view.zoom;
      const flat = Math.cos(view.pitch);
      camera.position.set(
        view.target.x + distance * flat * Math.sin(view.yaw),
        view.target.y + distance * Math.sin(view.pitch),
        view.target.z + distance * flat * Math.cos(view.yaw));
      camera.lookAt(view.target);
      camera.updateMatrixWorld();
    }
    function stepView() {
      let moving = false;
      ["yaw", "pitch", "zoom", "radius"].forEach((name) => {
        const delta = goal[name] - view[name];
        if (Math.abs(delta) > 0.0005) {
          view[name] += delta * 0.2;
          moving = true;
        } else {
          view[name] = goal[name];
        }
      });
      if (view.target.distanceToSquared(goal.target) > 0.000001) {
        view.target.lerp(goal.target, 0.2);
        moving = true;
      } else {
        view.target.copy(goal.target);
      }
      return moving;
    }
    function nearestAngle(current, wanted) {
      return wanted + Math.PI * 2 * Math.round((current - wanted) / (Math.PI * 2));
    }

    let queued = false;
    const pops = [];
    let labels = [];
    const labelPool = [];
    const stage = { onFrame: null, onTap: null };
    function requestRender() {
      if (!queued) {
        queued = true;
        requestAnimationFrame(frame);
      }
    }
    function project(point, rect) {
      const projected = point.clone().project(camera);
      return {
        x: rect.left + (projected.x + 1) / 2 * rect.width,
        y: rect.top + (1 - projected.y) / 2 * rect.height,
        visible: projected.z > -1 && projected.z < 1,
      };
    }
    function layoutLabels() {
      const rect = host.getBoundingClientRect();
      for (let index = 0; index < labels.length; index++) {
        let node = labelPool[index];
        if (!node) {
          node = document.createElement("div");
          byId("Labels").appendChild(node);
          labelPool[index] = node;
        }
        const point = project(centerOf(labels[index].cell), rect);
        node.className = "ctrl-label" + (labels[index].cls ? " " + labels[index].cls : "");
        node.textContent = labels[index].text;
        node.style.display = point.visible ? "block" : "none";
        node.style.left = (point.x - rect.left) + "px";
        node.style.top = (point.y - rect.top) + "px";
      }
      for (let index = labels.length; index < labelPool.length; index++) labelPool[index].style.display = "none";
    }
    function frame() {
      queued = false;
      const now = performance.now();
      let moving = stepView();
      for (let index = pops.length - 1; index >= 0; index--) {
        const pop = pops[index];
        const t = (now - pop.start) / pop.duration;
        if (t < 0) {
          moving = true;
          continue;
        }
        if (t >= 1) {
          pop.mesh.scale.setScalar(1);
          pops.splice(index, 1);
          continue;
        }
        pop.mesh.scale.setScalar(0.05 + 0.95 * (1 - Math.pow(1 - t, 3)));
        moving = true;
      }
      applyCamera();
      renderer.render(scene, camera);
      layoutLabels();
      if (stage.onFrame) stage.onFrame();
      if (moving) requestRender();
    }
    function resize() {
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      requestRender();
    }
    if (typeof ResizeObserver === "function") new ResizeObserver(resize).observe(host);
    window.addEventListener("resize", resize);
    canvas.addEventListener("webglcontextlost", (event) => event.preventDefault());
    canvas.addEventListener("webglcontextrestored", requestRender);

    function buildSolids(blocks) {
      const list = [{ min: new THREE.Vector3(-1.48, 0, -1.48), max: new THREE.Vector3(1.48, 2.98, 1.48), cell: null }];
      Object.keys(blocks).forEach((key) => {
        const cell = key.split(",").map(Number);
        const center = centerOf(cell);
        list.push({ min: center.clone().addScalar(-0.47), max: center.clone().addScalar(0.47), cell: cell });
      });
      return list;
    }
    function syncBlocks(blocks, newCells) {
      const wanted = new Set(Object.keys(blocks));
      for (const [key, mesh] of blockMeshes) {
        if (!wanted.has(key)) {
          blocksGroup.remove(mesh);
          blockMeshes.delete(key);
        }
      }
      for (const key of wanted) {
        if (blockMeshes.has(key)) continue;
        const cell = key.split(",").map(Number);
        const mesh = new THREE.Mesh(blockGeo, materials[blocks[key]].block);
        mesh.position.copy(centerOf(cell));
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        blocksGroup.add(mesh);
        blockMeshes.set(key, mesh);
        const order = newCells ? newCells.findIndex((candidate) => same(candidate, cell)) : -1;
        if (order >= 0) {
          mesh.scale.setScalar(0.05);
          pops.push({ mesh: mesh, start: performance.now() + order * 110, duration: 280 });
        }
      }
      solids = buildSolids(blocks);
    }
    function syncFlags(flags, newFlag) {
      Object.keys(COLORS).forEach((color) => {
        const flag = flags[color];
        let group = flagGroups[color];
        if (!group) {
          group = makeFlag(materials[color].flag);
          flagGroup.add(group);
          flagGroups[color] = group;
        }
        if (!flag) {
          group.visible = false;
          return;
        }
        const dir = dirOf(flag.dir);
        group.position.copy(centerOf(flag.cell)).addScaledVector(dir, 0.47);
        group.quaternion.setFromUnitVectors(UP, dir);
        group.visible = true;
        if (newFlag === color) {
          group.scale.setScalar(0.05);
          pops.push({ mesh: group, start: performance.now() + 120, duration: 260 });
        }
      });
    }

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    function rayAt(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      return raycaster.ray;
    }
    function rayBox(origin, direction, min, max) {
      let near = -Infinity;
      let far = Infinity;
      let axis = -1;
      let sign = 0;
      for (let index = 0; index < 3; index++) {
        const o = origin.getComponent(index);
        const d = direction.getComponent(index);
        if (Math.abs(d) < 1e-9) {
          if (o < min.getComponent(index) || o > max.getComponent(index)) return null;
          continue;
        }
        let t1 = (min.getComponent(index) - o) / d;
        let t2 = (max.getComponent(index) - o) / d;
        let face = -1;
        if (t1 > t2) {
          const swap = t1;
          t1 = t2;
          t2 = swap;
          face = 1;
        }
        if (t1 > near) {
          near = t1;
          axis = index;
          sign = face;
        }
        if (t2 < far) far = t2;
        if (near > far) return null;
      }
      if (far < 0) return null;
      return { t: near, axis: axis, sign: sign };
    }
    function nearestSolid(ray) {
      let best = null;
      for (const solid of solids) {
        const hit = rayBox(ray.origin, ray.direction, solid.min, solid.max);
        if (hit && (!best || hit.t < best.t)) best = { t: hit.t, cell: solid.cell, axis: hit.axis, sign: hit.sign };
      }
      return best;
    }
    function exposed(point, margin) {
      const direction = point.clone().sub(camera.position);
      const distance = direction.length();
      direction.normalize();
      for (const solid of solids) {
        const hit = rayBox(camera.position, direction, solid.min, solid.max);
        if (hit && hit.t < distance - margin) return false;
      }
      return true;
    }
    function pickCell(clientX, clientY, candidates, touch) {
      if (!candidates.length) return null;
      const ray = rayAt(clientX, clientY);
      const solid = nearestSolid(ray);
      const limit = solid ? solid.t : Infinity;
      let best = null;
      candidates.forEach((cell) => {
        const center = centerOf(cell);
        const hit = rayBox(ray.origin, ray.direction, center.clone().addScalar(-0.5), center.clone().addScalar(0.5));
        if (hit && hit.t < limit && (!best || hit.t < best.t)) best = { cell: cell, t: hit.t };
      });
      if (best) return best.cell;
      const rect = canvas.getBoundingClientRect();
      let pick = null;
      let bestDistance = touch ? 30 : 12;
      candidates.forEach((cell) => {
        const center = centerOf(cell);
        if (!exposed(center, 0.75)) return;
        const point = project(center, rect);
        if (!point.visible) return;
        const distance = Math.hypot(point.x - clientX, point.y - clientY);
        if (distance < bestDistance) {
          bestDistance = distance;
          pick = cell;
        }
      });
      return pick;
    }
    function pickFace(clientX, clientY, options, touch) {
      if (!options.length) return null;
      const ray = rayAt(clientX, clientY);
      const hit = nearestSolid(ray);
      if (hit && hit.cell) {
        const dir = hit.axis === 0 ? (hit.sign > 0 ? 0 : 1) : hit.axis === 1 ? (hit.sign > 0 ? 2 : 3) : (hit.sign > 0 ? 4 : 5);
        const match = options.find((option) => same(option.cell, hit.cell) && option.dir === dir);
        if (match) return match;
      }
      const rect = canvas.getBoundingClientRect();
      let pick = null;
      let bestDistance = touch ? 34 : 14;
      options.forEach((option) => {
        const dir = dirOf(option.dir);
        const point = centerOf(option.cell).addScaledVector(dir, 0.5);
        if (dir.dot(camera.position.clone().sub(point)) <= 0) return;
        if (!exposed(point, 0.2)) return;
        const screen = project(point, rect);
        if (!screen.visible) return;
        const distance = Math.hypot(screen.x - clientX, screen.y - clientY);
        if (distance < bestDistance) {
          bestDistance = distance;
          pick = option;
        }
      });
      return pick;
    }

    const pointers = new Map();
    let gesture = null;
    function pinchDistance() {
      const points = Array.from(pointers.values());
      return points.length < 2 ? 0 : Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
    }
    canvas.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      try { canvas.setPointerCapture(event.pointerId); } catch (error) { /* capture is best effort */ }
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 1) {
        gesture = { x: event.clientX, y: event.clientY, time: performance.now(), moved: false, multi: false, touch: event.pointerType !== "mouse", pinch: 0 };
      } else if (gesture) {
        gesture.multi = true;
        gesture.pinch = pinchDistance();
      }
    });
    canvas.addEventListener("pointermove", (event) => {
      const pointer = pointers.get(event.pointerId);
      if (!pointer || !gesture) return;
      const dx = event.clientX - pointer.x;
      const dy = event.clientY - pointer.y;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      if (pointers.size === 1 && !gesture.multi) {
        const slop = gesture.touch ? 10 : 6;
        if (!gesture.moved && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > slop) gesture.moved = true;
        if (gesture.moved) {
          goal.yaw -= dx * 0.0085;
          goal.pitch = clamp(goal.pitch + dy * 0.0065, MIN_PITCH, MAX_PITCH);
          view.yaw = goal.yaw;
          view.pitch = goal.pitch;
          requestRender();
        }
      } else if (pointers.size === 2) {
        const distance = pinchDistance();
        if (gesture.pinch > 0 && distance > 0) {
          goal.zoom = clamp(goal.zoom * gesture.pinch / distance, MIN_ZOOM, MAX_ZOOM);
          view.zoom = goal.zoom;
        }
        gesture.pinch = distance;
        requestRender();
      }
    });
    function endPointer(event) {
      if (!pointers.delete(event.pointerId)) return;
      try { canvas.releasePointerCapture(event.pointerId); } catch (error) { /* already released */ }
      if (pointers.size === 0) {
        const press = gesture;
        gesture = null;
        if (event.type === "pointerup" && press && !press.moved && !press.multi && performance.now() - press.time < 700 && stage.onTap) {
          stage.onTap(event.clientX, event.clientY, press.touch);
        }
      }
    }
    canvas.addEventListener("pointerup", endPointer);
    canvas.addEventListener("pointercancel", endPointer);
    canvas.addEventListener("lostpointercapture", (event) => {
      if (pointers.has(event.pointerId)) endPointer({ pointerId: event.pointerId, type: "pointercancel" });
    });
    canvas.addEventListener("wheel", (event) => {
      event.preventDefault();
      goal.zoom = clamp(goal.zoom * Math.exp(event.deltaY * 0.0012), MIN_ZOOM, MAX_ZOOM);
      requestRender();
    }, { passive: false });
    canvas.addEventListener("touchmove", (event) => event.preventDefault(), { passive: false });
    canvas.addEventListener("contextmenu", (event) => event.preventDefault());
    canvas.addEventListener("keydown", (event) => {
      const step = event.shiftKey ? 0.4 : 0.18;
      if (event.key === "ArrowLeft") goal.yaw -= step;
      else if (event.key === "ArrowRight") goal.yaw += step;
      else if (event.key === "ArrowUp") goal.pitch = clamp(goal.pitch + step, MIN_PITCH, MAX_PITCH);
      else if (event.key === "ArrowDown") goal.pitch = clamp(goal.pitch - step, MIN_PITCH, MAX_PITCH);
      else if (event.key === "+" || event.key === "=") goal.zoom = clamp(goal.zoom * 0.88, MIN_ZOOM, MAX_ZOOM);
      else if (event.key === "-") goal.zoom = clamp(goal.zoom * 1.14, MIN_ZOOM, MAX_ZOOM);
      else return;
      event.preventDefault();
      requestRender();
    });

    Object.assign(stage, {
      update(state, newCells, newFlag) {
        syncBlocks(state.blocks, newCells);
        syncFlags(state.flags, newFlag);
        let minX = 0, maxX = 2, minY = 0, maxY = 2, minZ = 0, maxZ = 2;
        Object.keys(state.blocks).forEach((key) => {
          const cell = key.split(",").map(Number);
          minX = Math.min(minX, cell[0]);
          maxX = Math.max(maxX, cell[0]);
          minY = Math.min(minY, cell[1]);
          maxY = Math.max(maxY, cell[1]);
          minZ = Math.min(minZ, cell[2]);
          maxZ = Math.max(maxZ, cell[2]);
        });
        goal.target.set((minX + maxX) / 2 - 1, (minY + maxY) / 2 + 0.5, (minZ + maxZ) / 2 - 1);
        goal.radius = Math.hypot(maxX - minX + 1, maxY - minY + 1, maxZ - minZ + 1) / 2 + 0.7;
        requestRender();
      },
      setGhosts(cells, selected, color) {
        clearGroup(ghostGroup);
        const set = materials[color] || materials.yellow;
        cells.forEach((cell) => {
          const chosen = selected.some((candidate) => same(candidate, cell));
          const mesh = new THREE.Mesh(ghostGeo, chosen ? set.solid : set.soft);
          mesh.position.copy(centerOf(cell));
          const edges = new THREE.LineSegments(ghostEdges, chosen ? set.lineStrong : set.line);
          edges.position.copy(mesh.position);
          ghostGroup.add(mesh, edges);
        });
        requestRender();
      },
      setFlagOptions(options, color, selected) {
        clearGroup(markGroup);
        if (previewFlag) {
          flagGroup.remove(previewFlag);
          previewFlag = null;
        }
        const set = materials[color] || materials.yellow;
        options.forEach((option) => {
          const chosen = Boolean(selected) && same(option.cell, selected.cell) && option.dir === selected.dir;
          const mark = new THREE.Mesh(markGeo, chosen ? set.markStrong : set.mark);
          placeOnFace(mark, option.cell, option.dir, 0.485);
          markGroup.add(mark);
        });
        if (selected) {
          previewFlag = makeFlag(set.preview);
          const dir = dirOf(selected.dir);
          previewFlag.position.copy(centerOf(selected.cell)).addScaledVector(dir, 0.47);
          previewFlag.quaternion.setFromUnitVectors(UP, dir);
          flagGroup.add(previewFlag);
        }
        requestRender();
      },
      setHighlights(scores, side) {
        clearGroup(highlightGroup);
        if (scores && side) {
          const index = SIDE_INDEX[side];
          (scores.faces[side] || []).forEach((face) => {
            const frame = new THREE.Mesh(frameGeo, frameMat);
            placeOnFace(frame, face.cell, index, 0.478);
            const fill = new THREE.Mesh(faceGeo, materials[face.color].face);
            placeOnFace(fill, face.cell, index, 0.482);
            highlightGroup.add(frame, fill);
          });
          (scores.hidden[side] || []).forEach((cell) => {
            const frame = new THREE.Mesh(frameGeo, frameMat);
            placeOnFace(frame, cell, index, 0.478);
            const fill = new THREE.Mesh(faceGeo, hiddenMat);
            placeOnFace(fill, cell, index, 0.482);
            highlightGroup.add(frame, fill);
          });
        }
        requestRender();
      },
      setLabels(list) {
        labels = list;
        requestRender();
      },
      pickCell: pickCell,
      pickFace: pickFace,
      hitsNothing(clientX, clientY) {
        return !nearestSolid(rayAt(clientX, clientY));
      },
      preset(name) {
        const target = PRESET[name];
        if (!target) return;
        goal.yaw = nearestAngle(view.yaw, target.yaw);
        goal.pitch = target.pitch;
        goal.zoom = 1;
        requestRender();
      },
      nudge(delta) {
        goal.yaw += delta;
        requestRender();
      },
      reset() {
        goal.yaw = nearestAngle(view.yaw, HOME.yaw);
        goal.pitch = HOME.pitch;
        goal.zoom = 1;
        requestRender();
      },
      anchor(cells) {
        const rect = host.getBoundingClientRect();
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        cells.forEach((cell) => {
          const point = project(centerOf(cell), rect);
          if (!point.visible) return;
          minX = Math.min(minX, point.x - rect.left);
          maxX = Math.max(maxX, point.x - rect.left);
          minY = Math.min(minY, point.y - rect.top);
          maxY = Math.max(maxY, point.y - rect.top);
        });
        if (minX === Infinity) return null;
        return { cx: (minX + maxX) / 2, minY: minY, maxY: maxY };
      },
      resize: resize,
      requestRender: requestRender,
      cameraState: () => ({ yaw: view.yaw, pitch: view.pitch, zoom: view.zoom }),
      screenCells(cells) {
        const rect = canvas.getBoundingClientRect();
        return cells.map((cell) => {
          const center = centerOf(cell);
          const point = project(center, rect);
          return { cell: cell.slice(), x: point.x, y: point.y, visible: point.visible && exposed(center, 0.75) };
        });
      },
      screenFaces(options) {
        const rect = canvas.getBoundingClientRect();
        return options.map((option) => {
          const dir = dirOf(option.dir);
          const point = centerOf(option.cell).addScaledVector(dir, 0.5);
          const screen = project(point, rect);
          return {
            cell: option.cell.slice(),
            dir: option.dir,
            x: screen.x,
            y: screen.y,
            visible: screen.visible && dir.dot(camera.position.clone().sub(point)) > 0 && exposed(point, 0.2),
          };
        }).filter((entry) => entry.visible);
      },
    });
    resize();
    return stage;
  }

  function init() {
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
    const panel = document.getElementById(PREFIX + "Panel");
    if (!panel || panel.dataset.initialized) return;
    panel.dataset.initialized = "true";
    const byId = (suffix) => document.getElementById(PREFIX + suffix);

    let view = null;
    let activeRoom = null;
    let sel = [];
    let flagSel = null;
    let busy = false;
    let requestTimer = null;
    let tooltipTimer = null;
    let reviewSide = "front";
    let reviewOpen = false;
    let choosePick = null;
    const cache = { step: null, paths: [], flagStep: null, flags: [] };

    const explanations = {
      board: "The battlefield. Drag to rotate it, pinch or scroll to zoom. Glowing spaces are legal places for your next block. Tap them one after another to build a path of three, then confirm. Tap empty space to cancel.",
      turn: "Whose decision it is right now. A turn has three steps: take your flag off, place three blocks along the surface, then plant your flag again.",
      hint: "What you can do right now on the battlefield.",
      view: "Turn the view by 45 degrees or reset it. You can also drag anywhere on the battlefield to look around.",
      commit: "Confirm this choice. It is sent to the table and cannot be taken back.",
      cancel: "Clear the current selection and choose again.",
      skip: "This colour has no legal path right now. Skip the placement and go on to the flag.",
      player: "Each chip is one player with their colour or colours. The numbers show blocks left to place and faces that can be seen right now.",
      side: "Look at the battlefield from this side. Counted faces are framed in their colour and faces hidden by a flag are darkened.",
      review: "Open the score sheet. It lists the counted faces for each side and each colour, and the final totals.",
      confirm_end: "Confirm the final scores. Room Control enables Play Again only after every player confirms.",
      choose_color: "Two-player game. Pick the colour that will score for you. Your opponent only sees it at the end, and your other colour is there to distract.",
    };
    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-ctrl-explain",
      explanations: explanations,
      root: () => panel,
      button: byId("ExplainBtn"),
      bypass: ["#ctrlHelpBtn", "#ctrlExplainBtn", "#ctrlHintBtn", ".obg-hint-dialog", "[data-ctrl-review-close]"],
    });
    function hintMarkup(language) {
      if (typeof window.getCtrlHints !== "function") return "";
      const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
      const model = window.getCtrlHints(view, language);
      const items = model.items.map((item) =>
        '<li class="ctrl-hint-item"><span class="ctrl-hint-priority">' + esc(item.priority) + "</span>"
        + '<div class="ctrl-hint-content"><h3>' + esc(item.title) + "</h3>"
        + item.reasons.map((reason) => "<p>" + esc(reason) + "</p>").join("")
        + "</div></li>").join("");
      return '<p class="ctrl-hint-summary">' + esc(model.summary) + "</p>"
        + '<ol class="ctrl-hint-list">' + items + "</ol>"
        + model.notes.map((note) => '<p class="ctrl-hint-note">' + esc(note) + "</p>").join("");
    }
    const hint = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: GAME_ID,
      button: byId("HintBtn"),
      className: "ctrl-hint-dialog",
      onOpen: () => { explain.exit(); help.close(); hideTip(); },
      render: (language) => hintMarkup(language),
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };
    const stage = createStage(byId);
    if (!stage) byId("Fallback").classList.remove("hidden");
    // Read-only helper for the browser acceptance script (tests/ctrl.browser.cjs).
    window.ctrlDebug = {
      snapshot() {
        if (!view || !stage) return null;
        const rect = byId("Stage").getBoundingClientRect();
        return {
          phase: view.phase,
          step: view.step,
          round: view.round,
          current: view.current,
          legal: view.legal_actions.slice(),
          camera: stage.cameraState(),
          ghosts: stage.screenCells(candidateCells()),
          selected: sel.map((cell) => cell.slice()),
          flagOptions: stage.screenFaces(flagList()),
          flagSelected: flagSel ? { cell: flagSel.cell.slice(), dir: flagSel.dir } : null,
          reviewSide: reviewSide,
          blocks: Object.keys(view.blocks).length,
          stage: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        };
      },
    };

    const me = () => view?.players.find((player) => player.player_id === view.you);
    const name = (playerId) => view?.players.find((player) => player.player_id === playerId)?.name || "Spectator";
    const can = (kind) => !busy && Boolean(view?.legal_actions?.includes(kind));
    const colorLabel = (color) => COLORS[color]?.label || color;
    const swatch = (color) => `<span class="ctrl-swatch ctrl-swatch--${COLORS[color].shape}" style="--swatch:${COLORS[color].css}" aria-hidden="true"></span>`;

    function pathList() {
      if (!view || !view.paths.length) return [];
      if (cache.step !== view.step) {
        const flat = view.paths;
        const list = [];
        for (let index = 0; index + 8 < flat.length; index += 9) {
          list.push([
            [flat[index], flat[index + 1], flat[index + 2]],
            [flat[index + 3], flat[index + 4], flat[index + 5]],
            [flat[index + 6], flat[index + 7], flat[index + 8]],
          ]);
        }
        cache.step = view.step;
        cache.paths = list;
      }
      return cache.paths;
    }
    function flagList() {
      if (!view || !view.flag_options.length) return [];
      if (cache.flagStep !== view.step) {
        const flat = view.flag_options;
        const list = [];
        for (let index = 0; index + 3 < flat.length; index += 4) {
          list.push({ cell: [flat[index], flat[index + 1], flat[index + 2]], dir: flat[index + 3] });
        }
        cache.flagStep = view.step;
        cache.flags = list;
      }
      return cache.flags;
    }
    function matchingPaths() {
      return pathList().filter((path) => sel.every((cell, index) => same(path[index], cell)));
    }
    function candidateCells() {
      if (sel.length >= 3) return [];
      return uniqueCells(matchingPaths().map((path) => path[sel.length]));
    }
    function autoFill() {
      for (;;) {
        if (sel.length >= 3) return;
        const next = uniqueCells(matchingPaths().map((path) => path[sel.length]));
        if (next.length !== 1) return;
        sel.push(next[0]);
      }
    }
    function chooseCell(cell) {
      const existing = sel.findIndex((candidate) => same(candidate, cell));
      if (existing >= 0) {
        sel = sel.slice(0, existing + 1);
        return;
      }
      for (let length = sel.length; length >= 0; length--) {
        const prefix = sel.slice(0, length);
        const fits = pathList().filter((path) => prefix.every((picked, index) => same(path[index], picked)) && same(path[length], cell));
        if (fits.length) {
          sel = prefix.concat([cell]);
          autoFill();
          return;
        }
      }
    }

    function send(action) {
      if (busy || !view || !view.legal_actions.includes(action.type)) return;
      if (typeof roomSessionReady !== "undefined" && !roomSessionReady) return;
      busy = true;
      socket.emit("game:action", { action: Object.assign({}, action, { step: view.step }) });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => {
        busy = false;
        render();
      }, 8000);
    }
    function commit() {
      if (can("place") && sel.length === 3) send({ type: "place", cells: sel.map((cell) => cell.slice()) });
      else if (can("flag") && flagSel) send({ type: "flag", cell: flagSel.cell.slice(), dir: flagSel.dir });
    }

    function onTap(clientX, clientY, touch) {
      if (!view || !stage) return;
      if (can("place")) {
        const cell = stage.pickCell(clientX, clientY, candidateCells(), touch);
        if (cell) {
          chooseCell(cell);
          render();
        } else if (sel.length && stage.hitsNothing(clientX, clientY)) {
          sel = [];
          render();
        }
        return;
      }
      if (can("flag")) {
        const option = stage.pickFace(clientX, clientY, flagList(), touch);
        if (option) {
          flagSel = option;
          render();
        } else if (flagSel && stage.hitsNothing(clientX, clientY)) {
          flagSel = null;
          render();
        }
      }
    }
    if (stage) {
      stage.onTap = onTap;
      stage.onFrame = positionConfirm;
    }

    function hideTip() {
      clearTimeout(tooltipTimer);
      byId("Tooltip").classList.add("hidden");
    }
    function showTip(node) {
      hideTip();
      const target = byId("Tooltip");
      target.textContent = node.dataset.ctrlTip;
      target.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      const box = target.getBoundingClientRect();
      target.style.left = Math.max(12, Math.min(window.innerWidth - box.width - 12, rect.left)) + "px";
      target.style.top = Math.max(12, Math.min(window.innerHeight - box.height - 12, rect.bottom + 6)) + "px";
      tooltipTimer = setTimeout(hideTip, 3000);
    }

    function stateText() {
      if (busy) return "Sending…";
      if (view.phase === "choose_color") return view.secret ? "Waiting for the other player" : "Choose your scoring colour";
      if (view.scores) return view.phase === "game_over" ? "Game over" : "Final scoring";
      if (view.legal_actions.length) return view.phase === "flag" ? "Your flag" : "Your turn";
      return name(view.current_player) + (view.phase === "flag" ? " is planting a flag" : " is placing blocks");
    }
    function hintText() {
      if (view.phase === "choose_color") return view.secret ? "Waiting for the other player to choose." : "Pick the colour you will score. It stays secret until the end.";
      if (view.scores) return "";
      if (!view.legal_actions.length) return name(view.current_player) + (view.phase === "flag" ? " is planting a flag." : " is placing three blocks.");
      if (view.phase === "place") {
        if (view.legal_actions[0] === "pass") return "No legal path for this colour. Skip the placement and move your flag.";
        if (!sel.length) return "Tap a glowing space next to your blocks to start a path of three.";
        if (sel.length < 3) return "Tap the " + (sel.length === 1 ? "second" : "third") + " space. Tap empty space to start over.";
        return "Check the numbered path, then confirm.";
      }
      return flagSel ? "Check the flag, then confirm." : "Tap a face of one of your blocks to plant your flag.";
    }

    function renderTop() {
      byId("Round").textContent = view.scores ? "FINAL SCORING" : "ROUND " + view.round + " OF " + view.turns_per_color;
      byId("State").textContent = stateText();
      explanations.turn = stateText() + ". A turn has three steps: take your flag off, place three blocks along the surface, then plant your flag again.";
    }
    function renderPlayers() {
      const revealed = view.scores ? Object.values(view.scores.players).map((player) => player.color) : [];
      byId("Players").innerHTML = view.players.map((player) => {
        const colors = player.colors.map((color) => view.colors.find((entry) => entry.color === color));
        const current = Boolean(view.current) && player.colors.includes(view.current);
        const star = (color) => (view.two_player && (color === view.secret || revealed.includes(color)) ? `<span class="ctrl-stat-star" aria-label="scoring colour">★</span>` : "");
        const tip = player.name + ": " + colors.map((entry) => colorLabel(entry.color) + " has " + entry.remaining + " blocks left and " + view.live[entry.color] + " faces seen now").join(", ") + ". The first number is blocks left to place and the second is faces that can be seen right now.";
        explanations.player = "Each chip is one player with their colour or colours. The first number is how many blocks that colour still has to place and the second is how many of its faces can be seen right now. A star marks a scoring colour in a two-player game.";
        return `<div class="ctrl-chip${current ? " is-current" : ""}${player.player_id === view.you ? " is-you" : ""}" data-ctrl-explain="player" data-ctrl-tip="${escape(tip)}" tabindex="0">${colors.map((entry) => swatch(entry.color) + star(entry.color)).join("")}<span class="ctrl-chip-name">${escape(player.name)}</span>${colors.map((entry) => `<span class="ctrl-stat"><b>${entry.remaining}</b><i>left</i><b>${view.live[entry.color]}</b><i>seen</i></span>`).join("")}</div>`;
      }).join("");
    }
    function renderHint() {
      const hint = byId("Hint");
      const text = hintText();
      hint.textContent = text;
      hint.classList.toggle("hidden", !text);
      explanations.hint = text || "What you can do right now on the battlefield.";
    }
    function positionConfirm() {
      const bar = byId("Confirm");
      if (bar.classList.contains("hidden")) return;
      const host = byId("Stage");
      const cells = can("place") && sel.length === 3 ? sel : flagSel ? [flagSel.cell] : [];
      const box = stage && cells.length ? stage.anchor(cells) : null;
      const width = bar.offsetWidth;
      const height = bar.offsetHeight;
      let left = box ? box.cx - width / 2 : (host.clientWidth - width) / 2;
      let top = box ? (box.maxY + 30 + height <= host.clientHeight - 6 ? box.maxY + 30 : box.minY - 30 - height) : host.clientHeight - height - 10;
      left = clamp(left, 6, Math.max(6, host.clientWidth - width - 6));
      top = clamp(top, 6, Math.max(6, host.clientHeight - height - 6));
      bar.style.left = left + "px";
      bar.style.top = top + "px";
    }
    function renderConfirm() {
      const bar = byId("Confirm");
      let html = "";
      let cells = [];
      if (can("place") && sel.length === 3) {
        html = `<button type="button" class="primary" data-ctrl-commit data-ctrl-explain="commit"${busy ? " disabled" : ""}>Place 3 blocks</button><button type="button" data-ctrl-cancel data-ctrl-explain="cancel">Cancel</button>`;
        cells = sel;
      } else if (can("flag") && flagSel) {
        html = `<button type="button" class="primary" data-ctrl-commit data-ctrl-explain="commit"${busy ? " disabled" : ""}>Plant flag</button><button type="button" data-ctrl-cancel data-ctrl-explain="cancel">Cancel</button>`;
        cells = [flagSel.cell];
      } else if (can("pass")) {
        html = `<button type="button" data-ctrl-skip data-ctrl-explain="skip"${busy ? " disabled" : ""}>Skip placement</button>`;
      }
      if (!html) {
        bar.classList.add("hidden");
        bar.innerHTML = "";
        return;
      }
      bar.innerHTML = html;
      bar.classList.remove("hidden");
      positionConfirm();
    }
    function renderDock() {
      const dock = byId("Dock");
      byId("View").classList.toggle("hidden", Boolean(view.scores));
      if (!view.scores) {
        dock.classList.add("hidden");
        dock.innerHTML = "";
        return;
      }
      dock.classList.remove("hidden");
      dock.innerHTML = `<button type="button" data-ctrl-review-open data-ctrl-explain="review">Scores</button>`
        + SIDES.map((side) => `<button type="button" data-ctrl-side="${side}" aria-pressed="${side === reviewSide}" data-ctrl-explain="side">${SIDE_LABEL[side]}</button>`).join("");
    }
    function reviewHTML() {
      const scores = view.scores;
      const scoring = new Set(Object.values(scores.players).map((player) => player.color));
      const winners = new Set(scores.winners);
      const head = `<tr><th scope="col">Side</th>${view.turn_order.map((color) => `<th scope="col" title="${colorLabel(color)}">${swatch(color)}<span class="ctrl-stat-star">${view.two_player && scoring.has(color) ? "★" : ""}</span></th>`).join("")}</tr>`;
      const rows = SIDES.map((side) => `<tr><th scope="row">${SIDE_LABEL[side]}</th>${view.turn_order.map((color) => `<td class="${scoring.has(color) ? "" : "is-dim"}">${scores.views[side][color]}</td>`).join("")}</tr>`).join("");
      const total = `<tr class="is-total"><th scope="row">Total</th>${view.turn_order.map((color) => `<td class="${scoring.has(color) ? "" : "is-dim"}">${scores.totals[color]}</td>`).join("")}</tr>`;
      const players = view.players.map((player) => {
        const result = scores.players[player.player_id];
        return `<li>${swatch(result.color)}<strong>${escape(player.name)}</strong><span>${colorLabel(result.color)} · ${result.total} points · flag height ${result.flag_height}${winners.has(player.player_id) ? " · winner" : ""}</span></li>`;
      }).join("");
      const note = view.two_player
        ? "A star marks the colour each player secretly chose to score. Ties go to the tallest flag."
        : "Each face seen from a side is worth 1 point. Ties go to the tallest flag.";
      return `<table class="ctrl-score-table"><thead>${head}</thead><tbody>${rows}${total}</tbody></table><p class="ctrl-score-note">${note}</p><ul class="ctrl-score-players">${players}</ul><p class="ctrl-score-note">${view.players.map((player) => escape(player.name) + ": " + (view.ready.includes(player.player_id) ? "confirmed" : "reviewing")).join(" · ")}</p>`;
    }
    function renderReview() {
      const dialog = byId("Review");
      if (!view.scores) {
        if (dialog.open) dialog.close();
        return;
      }
      const final = view.phase === "game_over";
      byId("ReviewTitle").textContent = final ? view.scores.winners.map(name).join(" & ") + " wins" : "Final scoring";
      const body = byId("ReviewBody");
      const scroll = body.scrollTop;
      body.innerHTML = reviewHTML();
      body.scrollTop = scroll;
      const player = me();
      byId("ReviewActions").innerHTML = final
        ? "<span>All results confirmed · use Play Again in Room Control.</span>"
        : player
          ? `<button type="button" class="primary" data-ctrl-action="confirm_end" data-ctrl-explain="confirm_end"${player.player_id && view.ready.includes(player.player_id) ? " disabled" : ""}>${view.ready.includes(player.player_id) ? "Waiting for the table…" : "Confirm final scores"}</button>`
          : "<span>Spectating · waiting for all players to confirm.</span>";
      if (reviewOpen && !dialog.open) {
        const top = window.scrollY;
        dialog.showModal();
        window.scrollTo(0, top);
      }
      if (!reviewOpen && dialog.open) dialog.close();
    }
    function renderChoose() {
      const dialog = byId("Choose");
      const player = me();
      const choosing = view.phase === "choose_color" && Boolean(player) && !view.secret;
      if (!choosing) {
        if (dialog.open) dialog.close();
        return;
      }
      const colors = player.colors;
      if (!colors.includes(choosePick)) choosePick = colors[0];
      byId("ChooseBody").innerHTML = colors.map((color) => `<button type="button" class="ctrl-choose-option" data-ctrl-choose="${color}" aria-pressed="${color === choosePick}" data-ctrl-explain="choose_color" style="--swatch:${COLORS[color].css}"><span class="ctrl-choose-swatch ctrl-swatch--${COLORS[color].shape}"></span><span>${colorLabel(color)}</span></button>`).join("");
      const confirm = dialog.querySelector("[data-ctrl-choose-confirm]");
      confirm.disabled = busy;
      confirm.textContent = busy ? "Sending…" : "Confirm";
      if (!dialog.open) dialog.showModal();
    }
    function renderLog() {
      const lines = view.history.slice(-24).map((entry) => {
        const who = entry.player ? name(entry.player) : colorLabel(entry.color);
        if (entry.kind === "place") return "Round " + view.round + " · " + colorLabel(entry.color) + " placed 3 blocks";
        if (entry.kind === "flag") return colorLabel(entry.color) + " planted its flag";
        if (entry.kind === "pass") return colorLabel(entry.color) + " had no legal path and skipped";
        if (entry.kind === "choose_color") return who + " chose a scoring colour in secret";
        if (entry.kind === "confirm_end") return who + " confirmed the final scores";
        return entry.kind;
      });
      byId("History").innerHTML = lines.length ? lines.map((line) => `<p>${escape(line)}</p>`).join("") : "<p>No moves yet.</p>";
    }
    function renderStage(fresh) {
      if (!stage) return;
      const move = view.last_move;
      const newCells = fresh && move && move.kind === "place" ? move.cells : null;
      const newFlag = fresh && move && move.kind === "flag" ? move.color : null;
      stage.update(view, newCells, newFlag);
      const color = view.current || view.turn_order[0];
      stage.setGhosts(can("place") ? candidateCells() : [], sel, color);
      stage.setFlagOptions(can("flag") ? flagList() : [], color, flagSel);
      const labels = sel.map((cell, index) => ({ cell: cell, text: String(index + 1), cls: "" }));
      if (!view.legal_actions.length && !view.scores && move && move.kind === "place") {
        move.cells.forEach((cell, index) => labels.push({ cell: cell, text: String(index + 1), cls: "is-move" }));
      }
      stage.setLabels(labels);
      stage.setHighlights(view.scores, view.scores ? reviewSide : null);
    }

    function render(fresh) {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      if (view.phase !== "choose_color" && byId("Choose").open) byId("Choose").close();
      renderTop();
      renderPlayers();
      renderHint();
      renderDock();
      renderStage(fresh);
      renderConfirm();
      renderLog();
      renderChoose();
      renderReview();
      document.body.classList.toggle("ctrl-needs-action", Boolean(view.legal_actions.length) && !view.game_over);
      explain.refresh();
      hint.refresh();
    }

    function renderState(data) {
      if (data?.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState?.room_id && currentRoomState.room_id !== data.room_id) return;
      const previous = view;
      const changed = !view || data.room_id !== activeRoom || view.step !== data.view.step || view.phase !== data.view.phase;
      if (changed) {
        sel = [];
        flagSel = null;
      }
      if (data.view.phase === "final_review" && previous?.phase !== "final_review") {
        reviewOpen = true;
        reviewSide = "front";
        if (stage) stage.preset("front");
      }
      activeRoom = data.room_id;
      view = data.view;
      busy = false;
      clearTimeout(requestTimer);
      hideTip();
      render(changed);
    }
    function syncRoom(room) {
      if (room?.game_type !== GAME_ID || room.status === "lobby" || activeRoom !== room.room_id) {
        view = null;
        sel = [];
        flagSel = null;
        busy = false;
        reviewOpen = false;
        choosePick = null;
        clearTimeout(requestTimer);
        hideTip();
        help.close();
        explain.exit();
        if (byId("Review").open) byId("Review").close();
        if (byId("Choose").open) byId("Choose").close();
        document.body.classList.remove("ctrl-needs-action");
        byId("Lobby").classList.remove("hidden");
        byId("Table").classList.add("hidden");
      }
      activeRoom = room?.game_type === GAME_ID ? room.room_id : null;
    }

    panel.addEventListener("click", (event) => {
      const target = event.target;
      const viewButton = target.closest("[data-ctrl-view]");
      if (viewButton && stage) {
        const action = viewButton.dataset.ctrlView;
        if (action === "left") stage.nudge(-Math.PI / 4);
        else if (action === "right") stage.nudge(Math.PI / 4);
        else stage.reset();
        return;
      }
      if (target.closest("[data-ctrl-commit]")) {
        commit();
        return;
      }
      if (target.closest("[data-ctrl-cancel]")) {
        sel = [];
        flagSel = null;
        render();
        return;
      }
      if (target.closest("[data-ctrl-skip]")) {
        send({ type: "pass" });
        return;
      }
      const side = target.closest("[data-ctrl-side]");
      if (side) {
        reviewSide = side.dataset.ctrlSide;
        if (stage) stage.preset(reviewSide);
        render();
        return;
      }
      if (target.closest("[data-ctrl-review-open]")) {
        reviewOpen = true;
        render();
        return;
      }
      if (target.closest("[data-ctrl-review-close]")) {
        reviewOpen = false;
        render();
        return;
      }
      const choose = target.closest("[data-ctrl-choose]");
      if (choose) {
        choosePick = choose.dataset.ctrlChoose;
        render();
        return;
      }
      if (target.closest("[data-ctrl-choose-confirm]")) {
        if (choosePick) send({ type: "choose_color", color: choosePick });
        return;
      }
      const action = target.closest("[data-ctrl-action]");
      if (action && !action.disabled) {
        send({ type: action.dataset.ctrlAction });
        return;
      }
      const tip = target.closest("[data-ctrl-tip]");
      if (tip) showTip(tip);
    });
    panel.addEventListener("pointerover", (event) => {
      const tip = event.target.closest("[data-ctrl-tip]");
      if (event.pointerType === "mouse" && tip) showTip(tip);
    });
    panel.addEventListener("pointerout", (event) => {
      if (event.target.closest("[data-ctrl-tip]")) hideTip();
    });
    panel.addEventListener("focusin", (event) => {
      if (event.target.matches("[data-ctrl-tip]")) showTip(event.target);
    });
    byId("Review").addEventListener("cancel", (event) => {
      event.preventDefault();
      reviewOpen = false;
      render();
    });
    byId("Choose").addEventListener("cancel", (event) => event.preventDefault());
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      hideTip();
      if (byId("Review").open || byId("Choose").open) return;
      if (sel.length || flagSel) {
        sel = [];
        flagSel = null;
        render();
      }
    });
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", hideTip);
    byId("HintBtn").addEventListener("click", () => hint.open());
    byId("HelpBtn").addEventListener("click", () => { hint.close(); help.open(); });
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    window.showCtrlHeaderActions = (visible) => {
      byId("HeaderActions").style.display = visible ? "flex" : "none";
      if (!visible) {
        hint.close();
        help.close();
        explain.exit();
        hideTip();
      }
    };
    window.renderCtrlGameState = renderState;
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => {
      if (busy) {
        busy = false;
        clearTimeout(requestTimer);
        render();
      }
    });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined"
      && currentRoomState?.status !== "lobby" && lastGameStatePayload?.room_id === currentRoomState?.room_id) {
      renderState(lastGameStatePayload);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
