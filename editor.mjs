import fs from 'node:fs';
import http from 'node:http';
import { execFileSync } from 'node:child_process';

const PORT = 4321;
const FILE = 'hello.airmd';

const page = `<!doctype html><meta charset="utf-8"><title>airmd editor</title>
<style>
body { margin:0; display:grid; grid-template-columns:1fr 1fr; height:100vh; }
textarea { border:0; border-right:1px solid #ddd; padding:16px; font:14px/1.7 monospace; resize:none; outline:none; }
iframe { border:0; width:100%; height:100%; }
</style>
<textarea id="editor" spellcheck="false"></textarea>
<iframe id="preview" src="/preview"></iframe>
<script>
const editor = document.getElementById('editor');
const preview = document.getElementById('preview');
let timer;
fetch('/source').then(r => r.text()).then(t => editor.value = t);
editor.addEventListener('input', () => {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    await fetch('/save', { method: 'POST', body: editor.value });
    preview.src = '/preview';
  }, 500);
});
window.addEventListener('message', e => {
  if (e.source !== preview.contentWindow || e.origin !== location.origin) return;
  const lines = editor.value.split('\\n');
  const i = e.data.line - 1;
  const item = /^(\\s*(?:[-*+]|\\d+[.)])\\s+)(\\[[ xX]\\]\\s*)?/;
  if (!item.test(lines[i])) return;
  lines[i] = lines[i].replace(item, (m, bullet) => bullet + (e.data.checked ? '[x] ' : '[ ] '));
  editor.value = lines.join('\\n');
  editor.dispatchEvent(new Event('input'));
});
window.addEventListener('message', e => {
  if (e.source !== preview.contentWindow || e.origin !== location.origin) return;
  if (typeof e.data.value !== 'number') return;
  const lines = editor.value.split('\\n');
  const from = e.data.line - 1;
  const block = lines.slice(from, e.data.end).join('\\n');
  const attr = /\\bvalue=(\\{[^}]*\\}|"[^"]*")/;
  if (!block.includes('<Slider') || !attr.test(block)) return;
  const next = block.replace(attr, 'value={' + e.data.value + '}').split('\\n');
  lines.splice(from, e.data.end - from, ...next);
  editor.value = lines.join('\\n');
  editor.dispatchEvent(new Event('input'));
});
</script>`;

function render() {
  try {
    execFileSync(process.execPath, ['render.mjs'], { stdio: 'pipe' });
    return fs.readFileSync('out.html', 'utf8');
  } catch (e) {
    const msg = String(e.stderr).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    return '<!doctype html><meta charset="utf-8"><h3>语法还没写完或有误</h3><pre>' + msg + '</pre>';
  }
}

const send = (res, code, type, body) => {
  res.writeHead(code, { 'Content-Type': type + '; charset=utf-8' });
  res.end(body);
};

http.createServer((req, res) => {
  // 只接受本机页面的请求，防止其他网站改你的文件
  if (req.headers.host !== 'localhost:' + PORT) return send(res, 403, 'text/plain', 'forbidden');
  if (req.url === '/save' && req.method === 'POST') {
    if (req.headers.origin !== 'http://localhost:' + PORT) return send(res, 403, 'text/plain', 'forbidden');
    let body = '';
    req.setEncoding('utf8');
    req.on('data', c => body += c);
    req.on('end', () => { fs.writeFileSync(FILE, body); send(res, 200, 'text/plain', 'ok'); });
    return;
  }
  if (req.url === '/source') return send(res, 200, 'text/plain', fs.readFileSync(FILE, 'utf8'));
  if (req.url === '/preview') return send(res, 200, 'text/html', render());
  send(res, 200, 'text/html', page);
}).listen(PORT, '127.0.0.1', () => console.log('打开 http://localhost:' + PORT));
