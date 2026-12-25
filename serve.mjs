import fs from 'node:fs';
import http from 'node:http';
import { execFile } from 'node:child_process';

const clients = new Set();
let error = '';
let timer;

function build() {
  execFile(process.execPath, ['render.mjs'], (err, stdout, stderr) => {
    error = err ? stderr : '';
    console.log(err ? '渲染失败，请看网页提示' : '已更新');
    clients.forEach(res => res.write('data: reload\n\n'));
  });
}

fs.watch('.', (event, file) => {
  if (file !== 'hello.airmd') return;
  clearTimeout(timer);
  timer = setTimeout(build, 100);
});

http.createServer((req, res) => {
  if (req.url === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    res.write('\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  const safe = error.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const page = error
    ? `<!doctype html><meta charset="utf-8"><h3>语法有误，改好后保存</h3><pre>${safe}</pre>`
    : fs.readFileSync('out.html', 'utf8');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(page + `<script>new EventSource('/events').onmessage = () => location.reload();</script>`);
}).listen(4321, '127.0.0.1', () => console.log('打开 http://localhost:4321'));

build();
