import fs from 'node:fs';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkFrontmatter from 'remark-frontmatter';

const source = fs.readFileSync('hello.airmd', 'utf8');
const tree = unified().use(remarkParse).use(remarkFrontmatter).parse(source);
const h1 = tree.children.find(n => n.type === 'heading' && n.depth === 1);

console.log(h1 ? h1.children.map(c => c.value ?? '').join('') : '没找到一级标题');
