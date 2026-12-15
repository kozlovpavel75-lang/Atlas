import { graphlib, layout } from '@dagrejs/dagre'
import type { Flow } from './model'

export function autoLayout(sheet: Flow) {
  const unlocked = new Set(sheet.layers.filter(l => l.visible && !l.locked).map(l => l.id))
  const graph = new graphlib.Graph()
  graph.setGraph({ rankdir: 'LR', nodesep: 45, ranksep: 68, marginx: 90, marginy: 90 })
  graph.setDefaultEdgeLabel(() => ({}))
  for (const n of sheet.nodes) if (unlocked.has(n.layerId)) graph.setNode(n.id, { width: n.w, height: n.h })
  for (const e of sheet.edges) {
    if (unlocked.has(e.layerId) && graph.hasNode(e.from) && graph.hasNode(e.to)) graph.setEdge(e.from, e.to)
  }
  layout(graph)
  return { ...sheet,
    width: Math.min(4000, Math.ceil(Math.max(sheet.width, graph.graph().width ?? 0))),
    height: Math.min(3000, Math.ceil(Math.max(sheet.height, graph.graph().height ?? 0))),
    nodes: sheet.nodes.map(n => {
      const result = graph.node(n.id)
      return result ? { ...n, x: Math.round(result.x - n.w / 2), y: Math.round(result.y - n.h / 2) } : n
    }),
  }
}
