import { parseProject } from '../src/model.ts';

export function readLegacyProject(bytes) {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const project = parseProject(text);
  if (project.version !== 1) throw Error('Unsupported legacy project');
  return project;
}
