// Baut aus guide/*.md und den Bildern die Datei assets/guide.js. So steht dieselbe Anleitung auf GitHub und ohne Internet in der App.
// Versteht nur, was die Anleitung braucht: Überschriften, Absätze, Listen, Tabellen, Bilder und Fettdruck.
const fs = require('fs');
const path = require('path');
const folder = path.join(__dirname, 'guide');

const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = text => escape(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

function image([, alt, file]) {
  const data = fs.readFileSync(path.join(folder, file)).toString('base64');
  return `<img alt="${escape(alt)}" src="data:image/webp;base64,${data}">`;
}

function table(lines) {
  const row = (line, tag) => `<tr>${line.split('|').slice(1, -1).map(cell => `<${tag}>${inline(cell.trim())}</${tag}>`).join('')}</tr>`;
  const wide = lines[0].split('|').length > 5 ? ' wide' : '';
  return `<div class="table${wide}"><table>${row(lines[0], 'th')}${lines.slice(2).map(line => row(line, 'td')).join('')}</table></div>`;
}

function block(text) {
  const lines = text.split('\n');
  const list = (tag, mark) => `<${tag}>${lines.map(line => `<li>${inline(line.replace(mark, ''))}</li>`).join('')}</${tag}>`;
  const picture = /^!\[(.*?)\]\((.+?)\)$/.exec(text);
  if (picture) return image(picture);
  if (text.startsWith('|')) return table(lines);
  if (text.startsWith('- ')) return list('ul', /^- /);
  if (/^\d+\. /.test(text)) return list('ol', /^\d+\. /);
  return `<p>${inline(lines.join(' '))}</p>`;
}

function chapters(file) {
  const [head, ...parts] = fs.readFileSync(path.join(folder, file), 'utf8').trim().split(/^## /m);
  const title = /^# (.+)/.exec(head)[1];
  const list = parts.map(chapter => {
    const [name, ...rest] = chapter.trim().split('\n');
    return { name: inline(name), html: rest.join('\n').trim().split(/\n{2,}/).map(block).join('') };
  });
  return { title, list };
}

// Jedes Kapitel wird zum Aufklappen, damit man auf dem Handy schnell das richtige findet.
const guide = file => chapters(file).list.map(({ name, html }) => `<details><summary>${name}</summary>${html}</details>`).join('\n');

module.exports = { chapters };

if (require.main === module) {
  const content = { en: guide('GUIDE.md'), de: guide('ANLEITUNG.md') };
  fs.writeFileSync(path.join(__dirname, 'assets', 'guide.js'), `// Erzeugt von build-guide.js, bitte guide/*.md ändern.\nconst GUIDE = ${JSON.stringify(content)};\n`);
}
