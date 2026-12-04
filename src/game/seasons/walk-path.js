import { Vector3 } from 'three';

const directions = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];

export function findWalkPath(start, goal, resolve, canReachGoal, stride = .43) {
  const queue = [];

  function push(node) {
    let index = queue.length;
    queue.push(node);
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (queue[parent].score <= node.score) break;
      queue[index] = queue[parent];
      index = parent;
    }
    queue[index] = node;
  }

  function pop() {
    const result = queue[0];
    const tail = queue.pop();
    if (!queue.length) return result;
    let index = 0;
    while (index * 2 + 1 < queue.length) {
      let child = index * 2 + 1;
      if (child + 1 < queue.length && queue[child + 1].score < queue[child].score) child++;
      if (queue[child].score >= tail.score) break;
      queue[index] = queue[child];
      index = child;
    }
    queue[index] = tail;
    return result;
  }

  const scores = new Map();
  const estimate = (x, z) => Math.hypot(goal.x - x, goal.z - z);
  push({ point: start.clone(), u: 0, v: 0, spent: 0, score: estimate(start.x, start.z), parent: null });
  for (let iterations = 0; queue.length && iterations < 9500; iterations++) {
    const node = pop();
    const { point } = node;
    if (estimate(point.x, point.z) < stride * 1.55 && canReachGoal(point, goal)) {
      const chain = [[goal.x, goal.z]];
      for (let previous = node; previous.parent; previous = previous.parent) {
        chain.push([previous.point.x, previous.point.z]);
      }
      return chain.reverse();
    }
    for (const [du, dv] of directions) {
      const u = node.u + du, v = node.v + dv;
      const x = start.x + u * stride, z = start.z + v * stride;
      const y = resolve(point, x, z);
      if (y === null) continue;
      const id = [u, v, Math.round(y / .24)].join(',');
      const spent = node.spent + Math.hypot(du, dv) * stride;
      if ((scores.get(id) ?? Infinity) <= spent) continue;
      scores.set(id, spent);
      push({ point: new Vector3(x, y, z), u, v, spent, score: spent + estimate(x, z) * 1.12, parent: node });
    }
  }
  return [];
}
