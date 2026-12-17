import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');

async function openAtlas(storage = new Map()) {
  const repos = ['alpha', 'beta', 'gamma'].map((id) => ({
    id, name: id, mainPath: '/test/' + id, counts: {}, branches: [], worktrees: [], remotes: [],
  }));
  const listeners = {};
  const elements = { 'project-count': {} };
  // Replacing the app creates new scroll containers, just like a browser does.
  const lists = {
    set innerHTML(html) {
      this.html = html;
      for (const id of ['project-list', 'pinned-projects']) {
        elements[id] = html.includes(`id="${id}"`) ? { scrollTop: 0 } : null;
      }
    },
  };
  elements['project-lists'] = lists;
  const app = {
    set innerHTML(html) {
      this.html = html;
      lists.innerHTML = html;
    },
  };
  class Button {
    closest(selector) {
      return selector === '[data-act]' ? this : null;
    }
  }
  await runInNewContext(source, {
    document: {
      documentElement: { dataset: {} },
      getElementById: (id) => id === 'app' ? app : elements[id],
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: (type, listener) => { listeners[type] = listener; },
    },
    window: { addEventListener() {} },
    Element: Button,
    localStorage: { getItem: storage.get.bind(storage), setItem: storage.set.bind(storage) },
    fetch: async () => ({ ok: true, json: () => ({ repos, config: { roots: ['/test'] } }) }),
    clearTimeout, requestAnimationFrame() {},
  });
  return {
    app, elements, lists,
    search(value) {
      const target = new Button();
      target.id = 'search-input';
      target.value = value;
      listeners.input({ target });
    },
    click(act, id) {
      const target = new Button();
      target.dataset = { act, id, view: id };
      listeners.click({ target });
    },
  };
}

test('selecting a repository keeps the sidebar scroll position while changing the detail pane', async () => {
  const { app, elements, click } = await openAtlas();
  elements['project-list'].scrollTop = 123.5;
  click('select-repo', 'beta');
  assert.match(app.html, /<h1>beta<\/h1>/);
  assert.equal(elements['project-list'].scrollTop, 123.5);
});

test('redrawing while collapsed does not discard either scroll position', async () => {
  const { elements, click } = await openAtlas();
  click('toggle-pin', 'gamma');
  elements['project-list'].scrollTop = 185;
  elements['pinned-projects'].scrollTop = 45;
  click('toggle-sidebar');
  // Hidden elements report zero scroll offsets.
  elements['project-list'].scrollTop = 0;
  elements['pinned-projects'].scrollTop = 0;
  click('set-view', 'list');
  click('toggle-sidebar');
  assert.equal(elements['project-list'].scrollTop, 185);
  assert.equal(elements['pinned-projects'].scrollTop, 45);
});

test('search filters both groups and keeps the matching count on selection', async () => {
  const { app, elements, lists, click, search } = await openAtlas();
  click('toggle-pin', 'gamma');
  search('/test/g');
  assert.deepEqual(projectOrder(lists), ['gamma']);
  assert.equal(elements['project-count'].textContent, '1');
  click('select-repo', 'gamma');
  assert.deepEqual(projectOrder(app), ['gamma']);
  assert.match(app.html, /id="project-count">1</);
  search('beta');
  assert.deepEqual(projectOrder(lists), ['beta']);
  search('missing');
  assert.equal(elements['project-count'].textContent, '0');
  assert.match(lists.html, /没有匹配的项目/);
});

test('pinning persists without selecting or duplicating the repository, and unpinning restores its order', async () => {
  const storage = new Map();
  const page = await openAtlas(storage);
  page.elements['project-list'].scrollTop = 75;
  page.click('toggle-pin', 'gamma');
  assert.match(page.app.html, /<h1>alpha<\/h1>/);
  assert.equal(page.elements['project-list'].scrollTop, 75);
  const reopened = await openAtlas(storage);
  assert.deepEqual(projectOrder(reopened.app), ['gamma', 'alpha', 'beta']);
  reopened.elements['pinned-projects'].scrollTop = 42;
  reopened.click('select-repo', 'gamma');
  assert.equal(reopened.elements['pinned-projects'].scrollTop, 42);
  assert.match(reopened.app.html, /<h1>gamma<\/h1>/);
  reopened.click('toggle-pin', 'gamma');
  const unpinned = await openAtlas(storage);
  assert.deepEqual(projectOrder(unpinned.app), ['alpha', 'beta', 'gamma']);
  assert.match(unpinned.app.html, /<h1>gamma<\/h1>/);
});

function projectOrder(app) {
  return Array.from(app.html.matchAll(/data-act="select-repo" data-id="([^"]+)"/g), (match) => match[1]);
}
