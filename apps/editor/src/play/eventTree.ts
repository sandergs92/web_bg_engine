import type { GameEvent } from "@web-bg/engine";

export interface EventNode {
  event: GameEvent;
  children: EventNode[];
}

function isBookkeepingEvent(event: GameEvent): boolean {
  return (
    event.type === "window.opened" ||
    event.type === "window.closed" ||
    event.type === "effect.queued" ||
    event.type === "effect.resolved"
  );
}

function collapseBookkeeping(nodes: readonly EventNode[]): EventNode[] {
  return nodes.flatMap((node) => {
    const children = collapseBookkeeping(node.children);
    return isBookkeepingEvent(node.event) ? children : [{ ...node, children }];
  });
}

/** Build the cause tree, optionally hiding bookkeeping and promoting its children. */
export function nestEvents(events: readonly GameEvent[], showTimingWindows = true): EventNode[] {
  const nodes = events.map((event): EventNode => ({ event, children: [] }));
  const bySequence = new Map(nodes.map((node) => [node.event.sequence, node]));
  const roots: EventNode[] = [];
  for (const node of nodes) {
    const parent = bySequence.get(node.event.cause.parentSequence ?? -1);
    const ancestry = new Set<number>([node.event.sequence]);
    let ancestor = parent;
    while (ancestor && !ancestry.has(ancestor.event.sequence)) {
      ancestry.add(ancestor.event.sequence);
      ancestor = bySequence.get(ancestor.event.cause.parentSequence ?? -1);
    }
    if (parent && !ancestor) parent.children.push(node);
    else roots.push(node);
  }
  return showTimingWindows ? roots : collapseBookkeeping(roots);
}
