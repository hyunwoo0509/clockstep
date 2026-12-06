import { sameValue } from '../core/equal.js';

export interface TreeNode {
  val: unknown;
  left: TreeNode | null;
  right: TreeNode | null;
}

export interface ListNode {
  val: unknown;
  next: ListNode | null;
}

function record(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function isTreeNode(value: unknown): value is TreeNode {
  const item = record(value);
  if (!item || !('val' in item)) return false;
  return 'left' in item || 'right' in item;
}

export function isListNode(value: unknown): value is ListNode {
  const item = record(value);
  if (!item || !('val' in item) || !('next' in item)) return false;
  return !('left' in item) && !('right' in item);
}

/** Level-order array used by problem statements. null is a missing child. */
export function isLevelOrder(value: unknown): value is unknown[] {
  return Array.isArray(value) && value.some((item) => item == null);
}

export function asTree(level: unknown): TreeNode | null {
  if (level == null) return null;
  if (isTreeNode(level)) return level;
  if (!Array.isArray(level) || level.length === 0 || level[0] == null) return null;
  const root: TreeNode = { val: level[0], left: null, right: null };
  const queue: TreeNode[] = [root];
  let index = 1;
  while (queue.length > 0 && index < level.length) {
    const node = queue.shift();
    if (!node) break;
    if (index < level.length) {
      const left = level[index];
      index += 1;
      if (left != null) {
        node.left = { val: left, left: null, right: null };
        queue.push(node.left);
      }
    }
    if (index < level.length) {
      const right = level[index];
      index += 1;
      if (right != null) {
        node.right = { val: right, left: null, right: null };
        queue.push(node.right);
      }
    }
  }
  return root;
}

export function asLevel(node: unknown): unknown[] {
  if (node == null) return [];
  if (Array.isArray(node)) return asLevel(asTree(node));
  if (!isTreeNode(node)) return [];
  const out: unknown[] = [];
  const queue: Array<TreeNode | null> = [node];
  while (queue.length > 0) {
    const current = queue.shift() ?? null;
    if (!current) {
      out.push(null);
      continue;
    }
    out.push(current.val);
    queue.push(current.left ?? null);
    queue.push(current.right ?? null);
  }
  while (out.length > 0 && out[out.length - 1] == null) out.pop();
  return out;
}

export function asList(values: unknown): ListNode | null {
  if (values == null) return null;
  if (isListNode(values)) return values;
  if (!Array.isArray(values)) return null;
  let head: ListNode | null = null;
  for (let index = values.length - 1; index >= 0; index -= 1) {
    head = { val: values[index], next: head };
  }
  return head;
}

export function asValues(node: unknown): unknown[] {
  if (node == null) return [];
  if (Array.isArray(node)) return node.slice();
  if (!isListNode(node)) return [];
  const out: unknown[] = [];
  const seen = new Set<ListNode>();
  let current: ListNode | null = node;
  while (current && !seen.has(current) && out.length < 10000) {
    seen.add(current);
    out.push(current.val);
    current = current.next;
  }
  return out;
}

interface GraphShape {
  nodes: string[];
  edges: string[];
}

function edgeEnds(value: unknown): [string, string] | null {
  if (Array.isArray(value) && value.length >= 2) return [String(value[0]), String(value[1])];
  const item = record(value);
  if (!item || item.from == null || item.to == null) return null;
  return [String(item.from), String(item.to)];
}

export function asGraph(value: unknown): GraphShape | null {
  const item = record(value);
  if (!item || isTreeNode(value) || isListNode(value)) return null;
  if (Array.isArray(item.nodes) && Array.isArray(item.edges)) {
    const nodes = item.nodes.map((node) => {
      if (typeof node === 'string' || typeof node === 'number') return String(node);
      const row = record(node);
      return String(row?.id ?? row?.label ?? '');
    });
    const edges = item.edges
      .map((edge) => edgeEnds(edge))
      .filter((edge): edge is [string, string] => Boolean(edge))
      .map(([from, to]) => `${from}>${to}`)
      .sort();
    return { nodes: [...new Set(nodes.filter(Boolean))].sort(), edges };
  }
  const keys = Object.keys(item);
  if (keys.length === 0 || !keys.every((key) => Array.isArray(item[key]))) return null;
  const edges: string[] = [];
  for (const key of keys) {
    for (const target of item[key] as unknown[]) edges.push(`${key}>${String(target)}`);
  }
  return { nodes: keys.sort(), edges: edges.sort() };
}

function isTreeSide(value: unknown): boolean {
  return value == null || isTreeNode(value) || Array.isArray(value);
}

function treeComparable(actual: unknown, expected: unknown): boolean {
  const signal = isTreeNode(actual) || isTreeNode(expected) || isLevelOrder(actual) || isLevelOrder(expected);
  return signal && isTreeSide(actual) && isTreeSide(expected);
}

function isValueArray(value: unknown): boolean {
  return Array.isArray(value) && value.every((item) => item == null || ['string', 'number', 'boolean'].includes(typeof item));
}

function listComparable(actual: unknown, expected: unknown): boolean {
  const signal = isListNode(actual) || isListNode(expected);
  if (!signal) return false;
  const side = (value: unknown) => value == null || isListNode(value) || isValueArray(value);
  return side(actual) && side(expected);
}

/** Strict JSON equality, plus the same tree, list, or graph written in another shape. */
export function sameAnswer(actual: unknown, expected: unknown): boolean {
  if (sameValue(actual, expected)) return true;
  if (treeComparable(actual, expected) && sameValue(asLevel(actual), asLevel(expected))) return true;
  if (listComparable(actual, expected) && sameValue(asValues(actual), asValues(expected))) return true;
  const actualGraph = asGraph(actual);
  const expectedGraph = asGraph(expected);
  if (actualGraph && expectedGraph && sameValue(actualGraph, expectedGraph)) return true;
  return false;
}

/** Injected into the sandbox so solve can call asTree, asLevel, asList, and asValues. */
export const SANDBOX_HELPERS = `
function asTree(level) {
  if (level == null) return null;
  if (level && typeof level === "object" && !Array.isArray(level) && "val" in level && ("left" in level || "right" in level)) return level;
  if (!Array.isArray(level) || level.length === 0 || level[0] == null) return null;
  var root = { val: level[0], left: null, right: null };
  var queue = [root];
  var index = 1;
  while (queue.length > 0 && index < level.length) {
    var node = queue.shift();
    if (index < level.length) {
      var left = level[index];
      index += 1;
      if (left != null) {
        node.left = { val: left, left: null, right: null };
        queue.push(node.left);
      }
    }
    if (index < level.length) {
      var right = level[index];
      index += 1;
      if (right != null) {
        node.right = { val: right, left: null, right: null };
        queue.push(node.right);
      }
    }
  }
  return root;
}
function asLevel(node) {
  if (node == null) return [];
  if (Array.isArray(node)) return asLevel(asTree(node));
  if (!node || typeof node !== "object" || !("val" in node)) return [];
  var out = [];
  var queue = [node];
  while (queue.length > 0) {
    var current = queue.shift();
    if (!current) { out.push(null); continue; }
    out.push(current.val);
    queue.push(current.left == null ? null : current.left);
    queue.push(current.right == null ? null : current.right);
  }
  while (out.length > 0 && out[out.length - 1] == null) out.pop();
  return out;
}
function asList(values) {
  if (values == null) return null;
  if (values && typeof values === "object" && !Array.isArray(values) && "val" in values && "next" in values && !("left" in values)) return values;
  if (!Array.isArray(values)) return null;
  var head = null;
  for (var index = values.length - 1; index >= 0; index -= 1) head = { val: values[index], next: head };
  return head;
}
function asValues(node) {
  if (node == null) return [];
  if (Array.isArray(node)) return node.slice();
  var out = [];
  var seen = [];
  var guard = 0;
  while (node && guard < 10000) {
    if (seen.indexOf(node) !== -1) break;
    seen.push(node);
    out.push(node.val);
    node = node.next;
    guard += 1;
  }
  return out;
}
`.trim();
