import {writeFile} from 'node:fs/promises';
import {createStudioDemo} from '../src/core/demo-project.mjs';
import {encodeProject} from '../src/core/container.mjs';

const output=process.argv[2]??'examples/ATLAS-demo-8-modules.atlas';
await writeFile(output,await encodeProject(createStudioDemo()),{flag:'wx'});
console.log(output);
