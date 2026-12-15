from pathlib import Path
import re,json
root=Path(__file__).resolve().parents[1]
modules={}; chunks=[]
pat=re.compile(r"^import\s*\{([^}]+)\}\s*from\s*['\"]([^'\"]+)['\"];?\s*$",re.M)
def bundle(path):
    path=path.resolve()
    if path in modules:return modules[path]
    name='m'+str(len(modules));modules[path]=name
    src=path.read_text(); exports=re.findall(r'^export\s+(?:async\s+)?(?:function|class|const|let)\s+(\w+)',src,re.M)
    def imp(m):
        if not m[2].startswith('.'):raise ValueError('non-local import '+m[2])
        dep=bundle(path.parent/m[2]);return 'const {'+re.sub(r'\bas\b',':',m[1])+'}='+dep+';'
    src=pat.sub(imp,src);src=re.sub(r'^export\s+','',src,flags=re.M)
    if re.search(r'^import\s',src,re.M):raise ValueError('Unsupported import '+str(path))
    chunks.append('const '+name+'=(()=>{\n'+src+'\nreturn {'+','.join(exports)+'};\n})();')
    return name
bundle(root/'src/studio/studio.mjs')
html=(root/'src/studio/index.html').read_text();code='\n'.join(chunks).replace('</script','<\\/script')
html=html.replace('<script type="module" src="./studio.mjs"></script>','<script type="module">'+code+'</script>')
(root/'ATLAS_preview.html').write_text(html)
