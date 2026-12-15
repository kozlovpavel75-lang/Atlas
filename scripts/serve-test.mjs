import http from 'node:http'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

const media = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'}
const root = path.resolve('dist')
http.createServer(async (request,response)=>{
  const url = new URL(request.url,'http://127.0.0.1')
  const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
  if (name !== 'index.html' && !/^assets\/[A-Za-z0-9_.-]+$/.test(name)) {
    response.writeHead(404).end()
    return
  }
  try {
    response.setHeader('Content-Type',media[path.extname(name)] ?? 'application/octet-stream')
    response.end(await readFile(path.join(root,name)))
  } catch { response.writeHead(404).end() }
}).listen(4173,'127.0.0.1')
