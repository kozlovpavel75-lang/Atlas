import type { DiagramStyleId, Edge, Node } from './model'

type NodeColors = { fill: string; stroke: string; ink: string }

export interface DiagramTheme {
  id: DiagramStyleId
  nameUk: string
  nameEn: string
  paper: string
  grid: string
  font: string
  edge: string
  edgeLabelBg: string
  edgeLabelBorder: string
  edgeLabelInk: string
  imageFrame: string
  preserveCustom: boolean
  nodes: Record<Exclude<Node['kind'], 'image'>, NodeColors>
}

export const DIAGRAM_THEMES: Record<DiagramStyleId, DiagramTheme> = {
  classic: {
    id: 'classic',
    nameUk: 'Класичний',
    nameEn: 'Classic',
    paper: '#ffffff',
    grid: '#c7d4d7',
    font: 'Arial, sans-serif',
    edge: '#345867',
    edgeLabelBg: '#ffffff',
    edgeLabelBorder: '#d3dfe3',
    edgeLabelInk: '#233a45',
    imageFrame: '#c7d4d7',
    preserveCustom: true,
    nodes: {
      rect: { fill: '#dbe8f0', stroke: '#315b71', ink: '#172d3f' },
      round: { fill: '#d6eee9', stroke: '#256c64', ink: '#153431' },
      ellipse: { fill: '#e7eef4', stroke: '#3e6277', ink: '#172d3f' },
      diamond: { fill: '#f9ebce', stroke: '#9b7029', ink: '#473210' },
      text: { fill: 'transparent', stroke: 'transparent', ink: '#172d3f' },
      line: { fill: 'transparent', stroke: '#315b71', ink: '#172d3f' },
    },
  },
  dossier: {
    id: 'dossier',
    nameUk: 'Досьє',
    nameEn: 'Dossier',
    paper: '#f4f6f9',
    grid: '#cfd8e3',
    font: '"Segoe UI", Arial, sans-serif',
    edge: '#3b628c',
    edgeLabelBg: '#ffffff',
    edgeLabelBorder: '#c5d2e0',
    edgeLabelInk: '#1e334a',
    imageFrame: '#b8c7d9',
    preserveCustom: false,
    nodes: {
      rect: { fill: '#ffffff', stroke: '#2c5282', ink: '#172b42' },
      round: { fill: '#edf5fc', stroke: '#1f6e8c', ink: '#133142' },
      ellipse: { fill: '#f1f5f9', stroke: '#475569', ink: '#1e293b' },
      diamond: { fill: '#fef5e7', stroke: '#b4691e', ink: '#4a2c0a' },
      text: { fill: 'transparent', stroke: 'transparent', ink: '#1e334a' },
      line: { fill: 'transparent', stroke: '#2c5282', ink: '#172b42' },
    },
  },
  blueprint: {
    id: 'blueprint',
    nameUk: 'Креслення',
    nameEn: 'Blueprint',
    paper: '#0f2233',
    grid: '#21425e',
    font: '"Consolas", "Courier New", monospace',
    edge: '#7dd3fc',
    edgeLabelBg: '#132c42',
    edgeLabelBorder: '#38bdf8',
    edgeLabelInk: '#e0f2fe',
    imageFrame: '#38bdf8',
    preserveCustom: false,
    nodes: {
      rect: { fill: '#15314a', stroke: '#5cc8ff', ink: '#eaf6ff' },
      round: { fill: '#123a4a', stroke: '#38e2d1', ink: '#e6fffc' },
      ellipse: { fill: '#193552', stroke: '#7dd3fc', ink: '#f0f9ff' },
      diamond: { fill: '#2a3748', stroke: '#fbbf24', ink: '#fef3c7' },
      text: { fill: 'transparent', stroke: 'transparent', ink: '#bae6fd' },
      line: { fill: 'transparent', stroke: '#5cc8ff', ink: '#eaf6ff' },
    },
  },
  dark: {
    id: 'dark',
    nameUk: 'Темний',
    nameEn: 'Dark',
    paper: '#161c20',
    grid: '#29343b',
    font: '"Segoe UI", Arial, sans-serif',
    edge: '#8dd1c0',
    edgeLabelBg: '#1e272c',
    edgeLabelBorder: '#3a4a52',
    edgeLabelInk: '#e5edef',
    imageFrame: '#41545c',
    preserveCustom: false,
    nodes: {
      rect: { fill: '#222c32', stroke: '#5eb8a7', ink: '#e7f0f2' },
      round: { fill: '#1e3236', stroke: '#8dd1c0', ink: '#eef7f6' },
      ellipse: { fill: '#26313a', stroke: '#7aa7c7', ink: '#e7f0f2' },
      diamond: { fill: '#332d22', stroke: '#e0b36b', ink: '#fbf1df' },
      text: { fill: 'transparent', stroke: 'transparent', ink: '#d6e2e5' },
      line: { fill: 'transparent', stroke: '#8dd1c0', ink: '#e7f0f2' },
    },
  },
  editorial: {
    id: 'editorial',
    nameUk: 'Звіт',
    nameEn: 'Editorial',
    paper: '#faf7f2',
    grid: '#dfd5c7',
    font: 'Georgia, "Times New Roman", serif',
    edge: '#6e503b',
    edgeLabelBg: '#fffdf9',
    edgeLabelBorder: '#d7c7b4',
    edgeLabelInk: '#2f231a',
    imageFrame: '#cbbba6',
    preserveCustom: false,
    nodes: {
      rect: { fill: '#f3ece1', stroke: '#6e4e37', ink: '#2b211a' },
      round: { fill: '#e6efe9', stroke: '#3c6b58', ink: '#1c3329' },
      ellipse: { fill: '#efe8df', stroke: '#7c5d48', ink: '#2b211a' },
      diamond: { fill: '#f8e5cc', stroke: '#a66324', ink: '#47280b' },
      text: { fill: 'transparent', stroke: 'transparent', ink: '#2b211a' },
      line: { fill: 'transparent', stroke: '#6e4e37', ink: '#2b211a' },
    },
  },
  monochrome: {
    id: 'monochrome',
    nameUk: 'Монохром',
    nameEn: 'Monochrome',
    paper: '#ffffff',
    grid: '#d5d9dc',
    font: 'Arial, sans-serif',
    edge: '#1e2529',
    edgeLabelBg: '#ffffff',
    edgeLabelBorder: '#9aa4aa',
    edgeLabelInk: '#111619',
    imageFrame: '#4c555c',
    preserveCustom: false,
    nodes: {
      rect: { fill: '#f4f6f7', stroke: '#1e2529', ink: '#111619' },
      round: { fill: '#e9edef', stroke: '#1e2529', ink: '#111619' },
      ellipse: { fill: '#f7f8f9', stroke: '#2c353b', ink: '#111619' },
      diamond: { fill: '#ffffff', stroke: '#111619', ink: '#111619' },
      text: { fill: 'transparent', stroke: 'transparent', ink: '#111619' },
      line: { fill: 'transparent', stroke: '#1e2529', ink: '#111619' },
    },
  },
}

export const DIAGRAM_STYLE_LIST: DiagramTheme[] = Object.values(DIAGRAM_THEMES)

export function getDiagramTheme(styleId?: DiagramStyleId): DiagramTheme {
  return (styleId && DIAGRAM_THEMES[styleId]) || DIAGRAM_THEMES.classic
}

export function resolveNodeColors(node: Node, styleId?: DiagramStyleId): NodeColors {
  const theme = getDiagramTheme(styleId)
  if (theme.preserveCustom || node.kind === 'image') {
    return { fill: node.fill, stroke: node.stroke, ink: node.ink }
  }
  return theme.nodes[node.kind]
}

export function resolveEdgeColor(edge: Edge, styleId?: DiagramStyleId): string {
  const theme = getDiagramTheme(styleId)
  return theme.preserveCustom ? edge.stroke : theme.edge
}
