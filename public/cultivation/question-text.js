// The question JSON stores text. Only this formatter creates presentation HTML.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QAQuestionText = api;
})(globalThis, function () {
  'use strict';

  const escape = value => String(value ?? '').replace(/[&<>"']/g,
    char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
  const math = String.raw`(?<!\\)(?:\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$(?!\$)(?:\\.|[^$\\])*?\$)`;
  const image = String.raw`!\[([^\]\n]*)\]\(([^)\n]+)\)`;
  const fence = /^[ \t]{0,3}```[\w+-]*[ \t]*\r?\n(?:[\s\S]*?^[ \t]{0,3}```[ \t]*(?=\r?\n|$)|[\s\S]*$)/.source;
  const codeSpan = /(?<![\\`])`[^`\r\n]+`(?!`)/.source;
  const closingFence = /(?:^|\n)[ \t]{0,3}```[ \t]*$/;

  // Scan original text so a TeX command or literal code can never create markup.
  function mapCode(value, prose, code, protectOther = false) {
    const source = String(value ?? '');
    let result = '', start = 0;
    for (const match of source.matchAll(new RegExp('(' + fence + ')|(' + codeSpan + ')|' + math + '|' + image, 'gm'))) {
      if (!match[1] && !match[2]) {
        if (protectOther) {
          result += prose(source.slice(start, match.index)) + match[0];
          start = match.index + match[0].length;
        }
        continue;
      }
      const raw = match[0];
      const block = Boolean(match[1]);
      const body = block ? raw.slice(raw.indexOf('\n') + 1) : raw.slice(1, -1);
      const close = block ? closingFence.exec(body) : null;
      result += prose(source.slice(start, match.index));
      result += code(raw, close ? body.slice(0, close.index) : body, block, block && !close);
      start = match.index + raw.length;
    }
    return result + prose(source.slice(start));
  }

  const mapProse = (source, transform) => mapCode(source, transform, raw => raw, true);
  const emphasis = { '**':'strong', '*':'em', '~~':'del' };
  const inline = /(?<!\\)(\*+|~{2,}|<\/?[a-z][\w:-]*(?:\s[^<>\n]*)?\s*\/?>|<!--[\s\S]*?-->)/gi;
  function inlineTokens(source) {
    const tokens = [];
    const open = [];
    let end = 0;
    for (const match of source.matchAll(new RegExp(math + '|' + image + '|' + inline.source, 'gi'))) {
      if (source.slice(end, match.index).includes('\n')) open.length = 0;
      end = match.index + match[0].length;
      if (!/^[<*~]/.test(match[0])) continue;
      const raw = match[0];
      const tag = /^<(\/?)(u|sup|sub)>$/i.exec(raw);
      const token = { raw, index:match.index, tag:tag?.[2].toLowerCase() || emphasis[raw] };
      tokens.push(token);
      if (!token.tag) continue;
      const before = source[match.index - 1];
      const after = source[match.index + raw.length];
      // Consecutive operators in a plain legacy calculation such as x*y*z.
      if (raw.startsWith('*') && /[a-z0-9]/i.test(before || '') && /[a-z0-9]/i.test(after || '')) continue;
      const canOpen = tag ? !tag[1] : after && !/\s/.test(after);
      const canClose = tag ? Boolean(tag[1]) : before && !/\s/.test(before);
      const opposite = open.at(-1);
      if (canClose && opposite?.tag === token.tag && opposite.index + opposite.raw.length < token.index) {
        open.pop();
        opposite.replacement = '<' + token.tag + '>';
        token.replacement = '</' + token.tag + '>';
      } else if (canOpen) {
        open.push(token);
      }
    }
    return tokens;
  }

  function renderInline(source, plain = false) {
    let result = '', start = 0;
    const literal = plain ? value => value : escape;
    for (const token of inlineTokens(source)) {
      result += literal(source.slice(start, token.index));
      result += token.replacement && !plain ? token.replacement
        : plain && token.replacement && !['sup','sub'].includes(token.tag) ? '' : literal(token.raw);
      start = token.index + token.raw.length;
    }
    return result + literal(source.slice(start));
  }

  function plainText(value) {
    return mapCode(value, source => renderInline(source, true),
      (raw, body, _block, unclosed) => unclosed ? raw : body);
  }

  function inspect(value, guard) {
    let unclosedCode = false;
    // Preserve the original bytes for MathGuard's damaged-JSON detection.
    const source = String(value ?? '');
    const outsideCode = source.includes('`')
      ? mapCode(source, text => text, (_raw, _body, _block, unclosed) => {
        unclosedCode ||= unclosed;
        return ' ';
      })
      : source;
    if (unclosedCode) return { valid:false, reason:'unclosed-code' };
    if (guard && !guard.inspectQuestionField(outsideCode).valid) return { valid:false, reason:'math' };
    const prose = outsideCode.replace(new RegExp(math + '|' + image, 'g'), ' ');
    const markup = inlineTokens(prose);
    if (markup.some(token => token.raw.startsWith('<') && !token.replacement))
      return { valid:false, reason:'html' };
    return { valid:true, emphasis:markup.some(token => token.replacement && ['strong','em','u','del'].includes(token.tag)) };
  }

  function normalizeSymbols(source) {
    const replacements = { '﹤':'<', '＜':'<', '﹥':'>', '＞':'>', '＆':'&', '＝':'=', '＋':'+',
      '－':'−', '＊':'×', '／':'/', '\u00a0':' ' };
    return source.replace(/[﹤＜﹥＞＆＝＋－＊／\u00a0]/g, char => replacements[char]);
  }

  function renderImage(raw, alt, url) {
    const src = url.trim();
    if (!/^(?:https?:\/\/|\/|\.\/|\.\.\/|data:image\/)/i.test(src)) return escape(raw);
    const layout = src.startsWith('/assets/banks/')
      ? 'max-w-full w-auto h-auto max-h-[60vh] object-contain block mx-auto'
      : 'w-full h-auto block';
    return '<span class="qy-question-image my-3 rounded-lg overflow-hidden border border-white/10 shadow-lg bg-black/20"><img src="' +
      escape(src) + '" alt="' + escape(alt) + '" class="' + layout + '" loading="lazy"></span>';
  }

  const tableLine = /(?<!\\)\|/;
  const borderedTable = /^\s*\|.*\|\s*$/;
  const listLine = /^ {0,3}(?:(\d{1,6})[.)]|[-+*])[ \t]+(\S.*)$/;
  const cells = line => line.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/)
    .map(cell => cell.trim().replace(/\\\|/g, '|'));
  const separator = line => cells(line).every(cell => /^:?-{3,}:?$/.test(cell));
  const startsTable = (first, second = '') =>
    tableLine.test(first) && tableLine.test(second) &&
    (separator(second) || borderedTable.test(first) && borderedTable.test(second));
  function renderTable(lines) {
    const [first, second, ...rest] = lines.map(cells);
    const header = separator(lines[1]);
    if (header && [second, ...rest].some(values => values.length !== first.length))
      return lines.map(line => renderInline(line)).join('<br>');
    const rows = header ? rest : [first, second, ...rest];
    const row = (values, tag, attr = '') => '<tr>' + values.map(cell =>
      '<' + tag + ' class="border border-white/20 px-3 py-2"' + attr + '>' + renderInline(cell) + '</' + tag + '>').join('') + '</tr>';
    return '<span class="qy-question-table my-3 overflow-x-auto"><table class="border-collapse text-left">' +
      (header ? '<thead>' + row(first, 'th', ' scope="col"') + '</thead>' : '') +
      '<tbody>' + rows.map(values => row(values, 'td')).join('') + '</tbody></table></span>';
  }

  function renderBlocks(text, blocks) {
    const lines = text.split('\n');
    const output = [];
    for (let i = 0; i < lines.length;) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }
      if (blocks.has(line.trim())) {
        output.push({ html:line.trim(), block:true });
        i++;
      } else if (startsTable(line, lines[i + 1])) {
        const start = i++;
        while (i < lines.length && tableLine.test(lines[i])) i++;
        output.push({ html:renderTable(lines.slice(start, i)), block:true });
      } else if (listLine.test(line)) {
        const first = listLine.exec(line);
        const ordered = first[1] !== undefined;
        const tag = ordered ? 'ol' : 'ul';
        const items = [];
        let match;
        while ((match = listLine.exec(lines[i] || '')) && (match[1] !== undefined) === ordered) {
          const attr = ordered ? ' value="' + Number(match[1]) + '"' : '';
          items.push('<li' + attr + '>' + renderInline(match[2]) + '</li>');
          i++;
        }
        output.push({ html:'<' + tag + ' class="qy-question-list">' + items.join('') + '</' + tag + '>', block:true });
      } else {
        const start = i++;
        while (i < lines.length && lines[i].trim() && !blocks.has(lines[i].trim()) &&
          !listLine.test(lines[i]) && !startsTable(lines[i], lines[i + 1])) i++;
        output.push({ html:lines.slice(start, i).map(line => renderInline(line)).join('<br>'), block:false });
      }
    }
    if (output.length === 1) return output[0].html;
    return output.map(({ html, block }) => block ? html : '<span class="qy-question-paragraph">' + html + '</span>').join('');
  }

  function render(value, { guard, visual, normalize = guard?.normalizeMathText } = {}) {
    const source = String(value ?? '');
    let prefix = '\u0001';
    while (source.includes(prefix)) prefix += '\u0001';
    const saved = [], blocks = new Set();
    const protect = (html, block = false) => {
      const token = prefix + saved.push(html) + '\u0002';
      if (block) blocks.add(token);
      return token;
    };
    const tokenPattern = new RegExp('(' + prefix + '\\d+\u0002)', 'g');
    const masked = mapCode(source.replace(/\r\n?/g, '\n'), text => text, (raw, body, block, unclosed) =>
      protect(unclosed
        ? '<span class="tex2jax_ignore">' + escape(raw).replace(/\n/g, '<br>') + '</span>'
        : block
          ? '<pre class="qy-question-code tex2jax_ignore"><code>' + escape(body) + '</code></pre>'
          : '<code class="tex2jax_ignore">' + escape(body) + '</code>', block));
    function renderProse(text) {
      const normalized = normalize ? normalize(text) : text;
      // Keep a broken formula local to its prose block so following text and
      // protected code still render. MathJax never sees the broken delimiters.
      const protectedText = normalized.replace(new RegExp('(' + math + ')|' + image, 'g'),
        (raw, formula, alt, url) => protect(formula
          ? guard && !guard.inspectQuestionField(formula).valid
            ? '<span data-invalid-tex>' + guard.fallback(formula) + '</span>'
            : escape(formula)
          : renderImage(raw, alt, url)));
      const prose = protectedText.split(tokenPattern).map((part, index) => {
        if (index % 2) return part;
        if (guard && !guard.inspect(part).valid) {
          return protect('<span data-invalid-tex>' + guard.fallback(part) + '</span>', true);
        }
        return normalizeSymbols(part);
      }).join('');
      return renderBlocks(prose, blocks);
    }
    const html = visual?.renderInline(masked, renderProse) ?? renderProse(masked);
    return html.replace(new RegExp(prefix + '(\\d+)\u0002', 'g'), (token, index) => saved[Number(index) - 1] ?? token);
  }

  return Object.freeze({ render, inspect, plainText, mapCode, mapProse });
});
