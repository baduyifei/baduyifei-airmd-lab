import fs from 'node:fs';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkFrontmatter from 'remark-frontmatter';
import remarkMdx from 'remark-mdx';
import remarkGfm from 'remark-gfm';

const source = fs.readFileSync('hello.airmd', 'utf8');
const tree = unified().use(remarkParse).use(remarkFrontmatter).use(remarkMdx).use(remarkGfm).parse(source);

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const text = n => n.value !== undefined ? esc(n.value) : (n.children ?? []).map(text).join('');
const raw = n => esc(source.slice(n.position.start.offset, n.position.end.offset));
const props = n => Object.fromEntries(n.attributes.map(a => [a.name, a.value?.value ?? a.value]));

// 自己写的四则运算器：不使用 eval
function calc(src, vars) {
  const t = src.match(/\d+(\.\d+)?|[A-Za-z_]\w*|\S/g) || [];
  let i = 0;
  const factor = () => {
    const x = t[i++];
    if (x === '-') return -factor();
    if (x === '(') { const v = expr(); return t[i++] === ')' ? v : NaN; }
    if (/^\d/.test(x)) return Number(x);
    return Object.hasOwn(vars, x) ? vars[x] : NaN;
  };
  const term = () => { let v = factor(); while (t[i] === '*' || t[i] === '/') v = t[i++] === '*' ? v * factor() : v / factor(); return v; };
  const expr = () => { let v = term(); while (t[i] === '+' || t[i] === '-') v = t[i++] === '+' ? v + term() : v - term(); return v; };
  const result = expr();
  return i === t.length ? result : NaN;
}

const components = {
  Timeline: (p, n) => {
    const list = n.children.find(c => c.type === 'list');
    if (!list) return '<pre>' + raw(n) + '</pre>';
    return '<div style="margin:16px 0 16px 8px;border-left:2px solid #2563eb">' + list.children.map(li => {
      const [time, ...rest] = text(li).split(/[|｜]/);
      return '<div style="padding:0 0 14px 16px"><div style="font-size:13px;color:#2563eb;font-weight:700">' +
        time.trim() + '</div><div>' + rest.join('|').trim() + '</div></div>';
    }).join('') + '</div>';
  },
  Tabs: (p, n) => {
    const list = n.children.filter(c => c.type === 'mdxJsxFlowElement' && c.name === 'Tab');
    if (!list.length) return '<pre>' + raw(n) + '</pre>';
    const inner = c => {
      if (c.type === 'mdxJsxFlowElement' && Object.hasOwn(components, c.name)) return components[c.name](props(c), c);
      if (c.type === 'heading') return '<h' + c.depth + '>' + text(c) + '</h' + c.depth + '>';
      if (c.type === 'paragraph') return '<p>' + text(c) + '</p>';
      return '<pre>' + raw(c) + '</pre>';
    };
    const buttons = list.map((t, i) => '<button type="button" data-tab="' + i +
      '" style="padding:6px 16px;margin-right:4px;cursor:pointer;font-weight:' + (i ? 400 : 700) + '">' +
      esc(props(t).label ?? i + 1) + '</button>').join('');
    const panels = list.map((t, i) => '<div data-panel' + (i ? ' hidden' : '') + '>' +
      t.children.map(inner).join('') + '</div>').join('');
    return '<div data-tabs style="margin:16px 0">' + buttons + panels + '</div>';
  },
  Chart: (p, n) => {
    const t = n.children.find(c => c.type === 'table');
    if (!t) return '<pre>' + raw(n) + '</pre>';
    const rows = t.children.slice(1).map(row => {
      const [name, value] = row.children.map(text);
      return { name, value, num: Number(String(value).replace(/,/g, '')) || 0 };
    });
    const max = Math.max(1, ...rows.map(x => x.num));
    return '<div style="max-width:480px;margin:16px 0">' + rows.map(x =>
      '<div style="display:flex;align-items:center;gap:8px;margin:6px 0">' +
      '<span style="width:64px">' + x.name + '</span>' +
      '<div style="flex:1"><div style="height:18px;background:#2563eb;width:' + Math.max(0, x.num / max * 100) + '%"></div></div>' +
      '<span style="width:64px;text-align:right">' + x.value + '</span></div>').join('') + '</div>';
  },
  DataTable: (p, n) => {
    const t = n.children.find(c => c.type === 'table');
    if (!t) return '<pre>' + raw(n) + '</pre>';
    const [head, ...rows] = t.children;
    const cells = (row, tag) => '<tr>' + row.children.map(c =>
      '<' + tag + ' style="border:1px solid #ddd;padding:6px 16px;cursor:pointer">' + text(c) + '</' + tag + '>').join('') + '</tr>';
    return '<table data-sortable style="border-collapse:collapse;margin:16px 0"><thead>' + cells(head, 'th') +
      '</thead><tbody>' + rows.map(row => cells(row, 'td')).join('') + '</tbody></table>';
  },
  Checklist: (p, n) => '<ul style="list-style:none;padding:0">' +
    (n.children.find(c => c.type === 'list')?.children ?? []).map(li => {
      const t = text(li);
      const done = li.checked || /^\[[xX]\]/.test(t) ? ' checked' : '';
      const box = '<input type="checkbox"' + done + ' onchange="parent.postMessage({line:' +
        li.position.start.line + ',checked:this.checked},location.origin)"> ';
      return '<li><label>' + box + t.replace(/^\[[ xX]\]\s*/, '') + '</label></li>';
    }).join('') + '</ul>',
  Slider: (p, n) => `<p><label>${esc(p.label)}：<b id="show-${esc(p.id)}"></b><br>
<input type="range" onchange="parent.postMessage({line:${n.position.start.line},end:${n.position.end.line},value:Number(this.value)},location.origin)" data-var="${esc(p.id)}" min="${Number(p.min)}" max="${Number(p.max)}" step="${Number(p.step)}" value="${Number(p.value)}" style="width:320px"></label></p>`,
  Metric: (p) => `<p>${esc(p.label)}：<strong data-expr="${esc(p.expr)}" style="font-size:28px"></strong></p>`,
  Callout: (p, n) => `<aside style="border-left:4px solid #2563eb;background:#eff6ff;padding:12px;margin:16px 0">💡 ${text(n)}</aside>`,
};

const body = tree.children.filter(n => n.type !== 'yaml').map(n => {
  if (n.type === 'heading') return `<h${n.depth}>${text(n)}</h${n.depth}>`;
  if (n.type === 'paragraph') return `<p>${text(n)}</p>`;
  if (n.type === 'mdxJsxFlowElement' && Object.hasOwn(components, n.name))
    return components[n.name](props(n), n);
  return `<pre>${raw(n)}</pre>`; // 降级：原样显示
}).join('\n');

const script = `<script>
${calc.toString()}
function update() {
  const vars = {};
  document.querySelectorAll('[data-var]').forEach(el => {
    vars[el.dataset.var] = Number(el.value);
    document.getElementById('show-' + el.dataset.var).textContent = el.value;
  });
  document.querySelectorAll('[data-expr]').forEach(el => {
    const v = calc(el.dataset.expr, vars);
    el.textContent = Number.isFinite(v) ? v.toLocaleString() : '公式有误';
  });
}
document.addEventListener('click', e => {
  const th = e.target.closest('table[data-sortable] th');
  if (!th) return;
  const body = th.closest('table').tBodies[0];
  const col = th.cellIndex;
  const dir = th.dataset.dir === 'asc' ? -1 : 1;
  th.dataset.dir = dir === 1 ? 'asc' : 'desc';
  const num = s => Number(s.replace(/,/g, ''));
  [...body.rows].sort((a, b) => {
    const x = a.cells[col]?.textContent ?? '', y = b.cells[col]?.textContent ?? '';
    const both = x && y && !isNaN(num(x)) && !isNaN(num(y));
    return dir * (both ? num(x) - num(y) : x.localeCompare(y, 'zh'));
  }).forEach(row => body.appendChild(row));
});
document.addEventListener('click', e => {
  const button = e.target.closest('button[data-tab]');
  if (!button) return;
  const box = button.parentElement;
  box.querySelectorAll(':scope > [data-panel]').forEach((panel, i) => panel.hidden = i !== Number(button.dataset.tab));
  box.querySelectorAll(':scope > button').forEach(b => b.style.fontWeight = b === button ? 700 : 400);
});
document.addEventListener('input', update);
update();
</script>`;

fs.writeFileSync('out.html', `<!doctype html><meta charset="utf-8">\n${body}\n${script}`);
console.log('已生成 out.html');
