import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, readFile, cp, mkdir, mkdtemp, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stageEngineering, PACKAGE_DOCS } from './stage-engineering.mjs';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, 'out', 'engineering');
const portableOnly = process.argv.includes('--portable-only');
const staging = await mkdtemp(path.join(tmpdir(), 'atlas-engineering-'));
let delivery;
async function checksum(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
async function makeUninstallManifest(directory, prefix = '') {
  const rows = [];
  for (const item of (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    if (!/^@?[\w. -]+$/.test(item.name)) throw Error('Unsupported installer filename: ' + item.name);
    const relative = prefix + '\\' + item.name;
    if (item.isDirectory()) {
      rows.push(...await makeUninstallManifest(path.join(directory, item.name), relative));
      rows.push('RMDir "$INSTDIR' + relative + '"');
    } else if (item.isFile()) {
      rows.push('Delete "$INSTDIR' + relative + '"');
    } else {
      throw Error('Unsupported installer entry: ' + relative);
    }
  }
  return rows;
}
try {
  const { electronVersion, version } = await stageEngineering(root, staging);
  if (process.argv.includes('--stage-only')) {
    console.log('Engineering staging verified: ' + electronVersion);
  } else {
    await mkdir(path.dirname(output), { recursive: true });
    try {
      await access(output);
      throw Error('Output already exists: ' + output);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    delivery = await mkdtemp(path.join(path.dirname(output), '.engineering-'));
    const { packager } = await import('@electron/packager');
    const name = 'ATLAS-Engineering';
    const suppliedZip = process.env.ATLAS_ELECTRON_ZIP_DIR;
    if (suppliedZip) {
      const { default: sums } = await import('electron/checksums.json', { with: { type: 'json' } });
      const file = 'electron-v' + electronVersion + '-win32-x64.zip';
      if (await checksum(path.resolve(suppliedZip, file)) !== sums[file]) throw Error('Electron ZIP checksum mismatch');
    }
    const [standard] = await packager({
      dir: staging, out: delivery, name, executableName: 'ATLAS', arch: 'x64',
      platform: 'win32', electronVersion, electronZipDir: suppliedZip && path.resolve(suppliedZip),
      asar: true, overwrite: false, prune: false, appVersion: version, buildVersion: version.replace('-dev.', '.'),
      win32metadata: { CompanyName: 'ATLAS', FileDescription: 'ATLAS Engineering', ProductName: 'ATLAS Engineering' },
    });
    await access(path.join(standard, 'ATLAS.exe'));
    // A real filesystem path lets the Node worker load the WASM binary
    // offline. Keep vendored modules, including their licenses, replaceable.
    const layoutRoot=path.join(standard,'resources','atlas-layout');
    await cp(path.join(root,'src','core'),path.join(layoutRoot,'src','core'),{recursive:true});
    await mkdir(path.join(layoutRoot,'desktop'),{recursive:true});
    await cp(path.join(root,'docs','LAYOUT.uk.md'),path.join(layoutRoot,'LAYOUT.uk.md'));
    await cp(path.join(root,'desktop','optimizer.mjs'),path.join(layoutRoot,'desktop','optimizer.mjs'));
    await cp(path.join(root,'desktop','layout-options.mjs'),path.join(layoutRoot,'desktop','layout-options.mjs'));
    const copied=new Set();
    async function copyLayoutPackage(name){
      if(copied.has(name))return;
      copied.add(name);
      const folder=path.join(root,'node_modules',name);
      const metadata=JSON.parse(await readFile(path.join(folder,'package.json'),'utf8'));
      await cp(folder,path.join(layoutRoot,'node_modules',name),{recursive:true,filter:f=>!f.endsWith('.map')});
      // Layout Utilities ships a self-contained UMD file (including Turf).
      if(name==='cytoscape-layout-utilities')return;
      for(const dep of Object.keys(metadata.dependencies??{}))await copyLayoutPackage(dep);
    }
    for(const name of ['@viz-js/viz','webcola','cytoscape-layout-utilities','cytoscape','cytoscape-fcose','elkjs','libavoid-js','rbush','fontkit','highs','graphology','graphology-communities-louvain'])await copyLayoutPackage(name);
    await access(path.join(layoutRoot,'node_modules','libavoid-js','dist','libavoid.wasm'));
    await access(path.join(layoutRoot,'node_modules','highs','build','highs.wasm'));
    for (const file of PACKAGE_DOCS) await cp(path.join(root, 'docs', file), path.join(standard, file));
    const toolkit = process.env.ATLAS_WINDOWS_TOOLS_DIR;
    if (toolkit) {
      await access(path.resolve(toolkit, 'LICENSES.txt'));
      await cp(path.resolve(toolkit), path.join(standard, 'tools'), { recursive: true, dereference: true });
    }
    const setup = name + '-' + version + '-Standard-x64.exe';
    const portable = name + '-' + version + '-Portable-x64.zip';
    if (!portableOnly) {
      const manifest = path.join(staging, 'uninstall.nsh');
      await writeFile(manifest, (await makeUninstallManifest(standard)).join('\n') + '\n');
      const define = process.platform === 'win32' ? '/D' : '-D';
      await run(process.env.ATLAS_MAKENSIS || 'makensis', [
        define + 'PAYLOAD=' + standard, define + 'SETUP=' + path.join(delivery, setup),
        define + 'UNINSTALL_MANIFEST=' + manifest, define + 'VERSION=' + version,
        path.join(root, 'scripts', 'standard-engineering.nsi'),
      ]).catch(err => { throw Error('NSIS failed: ' + (err.stdout || err.stderr || err.message)); });
    }
    await writeFile(path.join(standard, 'portable.mode'), 'ATLAS Engineering portable profile\n', { flag: 'wx' });
    if (process.platform === 'win32') {
      await run('tar.exe', ['-a', '-cf', path.join(delivery, portable), '-C', standard, '.']);
    } else {
      await run('zip', ['-q', '-r', path.join(delivery, portable), '.'], { cwd: standard });
    }
    const sums = [];
    for (const filename of portableOnly ? [portable] : [setup, portable]) {
      sums.push(await checksum(path.join(delivery, filename)) + '  ' + filename);
    }
    await writeFile(path.join(delivery, 'SHA256SUMS.txt'), sums.join('\n') + '\n');
    await rm(standard, { recursive: true });
    await rename(delivery, output);
    delivery = undefined;
    console.log(output);
  }
} finally {
  await rm(staging, { recursive: true, force: true });
  if (delivery) await rm(delivery, { recursive: true, force: true });
}
