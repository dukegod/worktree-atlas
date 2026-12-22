import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../site/index.html', import.meta.url), 'utf8');
const i18nSource = await readFile(new URL('../site/i18n.js', import.meta.url), 'utf8');
const siteJs = await readFile(new URL('../site/site.js', import.meta.url), 'utf8');
const themeCss = await readFile(new URL('../site/theme.css', import.meta.url), 'utf8');

// i18n.js assigns a global; evaluate it in a throwaway scope.
const sandbox = {};
new Function('window', i18nSource)(sandbox);
const EN = sandbox.ATLAS_SITE_I18N?.en ?? {};

const VOID = new Set([
  'meta', 'link', 'img', 'br', 'input', 'hr', 'source', 'area', 'base', 'col', 'embed', 'param', 'track', 'wbr',
]);
const RAW_TEXT = new Set(['script', 'style']);
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
const CJK = /[\u4e00-\u9fff]/;
const TRANSLATED_ATTRS = ['alt', 'aria-label', 'data-caption', 'content', 'title'];
// Language switch labels are intentionally not translated.
const ALLOWED_CJK = new Set(['中文']);
// Strings rendered by site.js rather than by markup.
const JS_ONLY_KEYS = new Set(['common.copied']);

/** Minimal tolerant parser: returns every element with its attributes, parent and innerHTML. */
function parseElements(source) {
  const elements = [];
  const stack = [];
  TAG.lastIndex = 0;
  let match;
  while ((match = TAG.exec(source))) {
    const closing = match[1] === '/';
    const name = match[2].toLowerCase();
    if (RAW_TEXT.has(name) && !closing) {
      const end = source.indexOf(`</${name}>`, TAG.lastIndex);
      if (end === -1) break;
      TAG.lastIndex = end;
      continue;
    }
    if (closing) {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].name === name) {
          const el = stack.splice(i, 1)[0];
          el.inner = source.slice(el.innerStart, match.index);
          break;
        }
      }
      continue;
    }
    const el = {
      name,
      attrs: match[3] || '',
      innerStart: TAG.lastIndex,
      inner: null,
      parent: stack.length ? stack[stack.length - 1] : null,
    };
    elements.push(el);
    if (!VOID.has(name) && match[4] !== '/') stack.push(el);
  }
  return elements;
}

function attrValue(attrs, name) {
  const match = new RegExp(`${name}="([^"]*)"`).exec(attrs);
  return match ? match[1] : null;
}

function attrKeys(attrs) {
  const raw = attrValue(attrs, 'data-i18n-attr');
  if (!raw) return new Map();
  return new Map(
    raw.split(';').map((pair) => {
      const [attr, key] = pair.split(':').map((part) => part.trim());
      return [attr, key];
    }),
  );
}

function tagCounts(markup) {
  const counts = {};
  const re = /<([a-zA-Z][a-zA-Z0-9-]*)/g;
  let match;
  while ((match = re.exec(markup))) {
    const name = match[1].toLowerCase();
    counts[name] = (counts[name] || 0) + 1;
  }
  return counts;
}

/** Text owned by this element itself, ignoring anything inside child elements. */
function directText(inner) {
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
  let depth = 0;
  let text = '';
  let last = 0;
  let match;
  while ((match = re.exec(inner))) {
    if (depth === 0) text += inner.slice(last, match.index);
    const name = match[2].toLowerCase();
    if (match[1] === '/') depth = Math.max(0, depth - 1);
    else if (!VOID.has(name) && match[4] !== '/') depth += 1;
    last = re.lastIndex;
  }
  return depth === 0 ? text + inner.slice(last) : text;
}

const elements = parseElements(html);
const usedKeys = new Set();
for (const el of elements) {
  const key = attrValue(el.attrs, 'data-i18n');
  if (key) usedKeys.add(key);
  for (const [, key] of attrKeys(el.attrs)) usedKeys.add(key);
}

function hasTranslatedAncestor(el) {
  for (let node = el.parent; node; node = node.parent) {
    if (attrValue(node.attrs, 'data-i18n')) return true;
  }
  return false;
}

test('every translation key used in index.html has an English string', () => {
  const missing = [...usedKeys].filter((key) => !(key in EN)).sort();
  assert.deepEqual(missing, [], `missing English strings: ${missing.join(', ')}`);
});

test('every English string is used by index.html', () => {
  const unused = Object.keys(EN)
    .filter((key) => !usedKeys.has(key) && !JS_ONLY_KEYS.has(key))
    .sort();
  assert.deepEqual(unused, [], `unused English strings: ${unused.join(', ')}`);
});

test('strings used only by site.js exist in the dictionary and in the script', () => {
  for (const key of JS_ONLY_KEYS) {
    assert.ok(key in EN, `${key} is missing from i18n.js`);
    assert.ok(siteJs.includes(`'${key}'`), `${key} is not referenced by site.js`);
  }
});

test('English strings contain no Chinese and keep the inline markup of the original', () => {
  for (const el of elements) {
    const key = attrValue(el.attrs, 'data-i18n');
    if (!key) continue;
    const english = EN[key];
    assert.ok(!CJK.test(english), `${key} still contains Chinese: ${english}`);
    assert.deepEqual(
      tagCounts(english),
      tagCounts(el.inner ?? ''),
      `${key} changed the inline markup of the original`,
    );
  }
});

test('all visible Chinese text is covered by a translation key', () => {
  const uncovered = [];
  for (const el of elements) {
    const text = directText(el.inner ?? '').replace(/\s+/g, ' ').trim();
    if (!CJK.test(text)) continue;
    if (attrValue(el.attrs, 'data-i18n')) continue;
    if (hasTranslatedAncestor(el)) continue;
    if (ALLOWED_CJK.has(text)) continue;
    uncovered.push(`<${el.name}> ${text.slice(0, 60)}`);
  }
  assert.deepEqual(uncovered, [], `untranslated text: ${uncovered.join(' | ')}`);
});

test('all Chinese attributes are covered by data-i18n-attr', () => {
  const uncovered = [];
  for (const el of elements) {
    const keys = attrKeys(el.attrs);
    for (const attr of TRANSLATED_ATTRS) {
      const value = attrValue(el.attrs, attr);
      if (!value || !CJK.test(value)) continue;
      if (!keys.has(attr)) uncovered.push(`${el.name}[${attr}] ${value.slice(0, 40)}`);
    }
  }
  assert.deepEqual(uncovered, [], `untranslated attributes: ${uncovered.join(' | ')}`);
});

test('the page wires up both themes and both languages', () => {
  assert.match(html, /href="theme\.css"/);
  assert.match(html, /src="i18n\.js"/);
  assert.match(html, /src="site\.js"/);
  assert.match(html, /data-theme-toggle/);
  assert.match(html, /data-lang="zh"/);
  assert.match(html, /data-lang="en"/);
  assert.match(html, /content="dark light"/);
  assert.match(themeCss, /html\[data-theme='light'\]/);
  assert.match(themeCss, /\.theme-toggle/);
  assert.match(themeCss, /\.lang-switch/);
});
