const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

// Mobile navigation
const navToggle = $('.nav-toggle');
const navLinks = $('#nav-links');
if (navToggle && navLinks) {
  navToggle.addEventListener('click', () => {
    const open = navLinks.classList.toggle('is-open');
    navToggle.setAttribute('aria-expanded', String(open));
  });
  navLinks.addEventListener('click', (event) => {
    if (event.target.closest('a')) {
      navLinks.classList.remove('is-open');
      navToggle.setAttribute('aria-expanded', 'false');
    }
  });
}

// Reveal on scroll
const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const revealEls = $$('.reveal');
if (prefersReduced || !('IntersectionObserver' in window)) {
  revealEls.forEach((el) => el.classList.add('is-visible'));
} else {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12, rootMargin: '0px 0px -40px' }
  );
  revealEls.forEach((el, index) => {
    el.style.transitionDelay = `${Math.min(index % 4, 3) * 45}ms`;
    observer.observe(el);
  });
}

// Showcase tabs
const tabs = $$('.shot-tab');
const shotImage = $('#shot-image');
const shotCaption = $('#shot-caption');
const stageBtn = $('#shot-open');

function applyShotCaption(tab) {
  const caption = tab?.dataset.caption || '';
  if (shotImage) shotImage.alt = caption;
  if (shotCaption) shotCaption.textContent = caption;
}

function activeShotTab() {
  return tabs.find((item) => item.classList.contains('is-active')) || tabs[0];
}

function selectShot(tab) {
  tabs.forEach((item) => {
    const active = item === tab;
    item.classList.toggle('is-active', active);
    item.setAttribute('aria-selected', String(active));
  });
  const src = tab.dataset.src;
  if (!shotImage || !src) return;
  if (shotImage.getAttribute('src') === src) {
    applyShotCaption(tab);
    return;
  }
  shotImage.classList.add('is-switching');
  const next = new Image();
  next.onload = () => {
    shotImage.src = src;
    applyShotCaption(tab);
    shotImage.style.objectFit = src.includes('sessions') || src.includes('cleanup') ? 'contain' : 'cover';
    requestAnimationFrame(() => shotImage.classList.remove('is-switching'));
  };
  next.onerror = () => {
    shotImage.classList.remove('is-switching');
  };
  next.src = src;
}

tabs.forEach((tab) => {
  tab.addEventListener('click', () => selectShot(tab));
});

// Lightbox
const lightbox = $('#lightbox');
const lightboxImage = $('#lightbox-image');
const lightboxCaption = $('#lightbox-caption');
const lightboxClose = $('.lightbox-close');

function openLightbox() {
  if (!lightbox || !shotImage) return;
  if (lightboxImage) lightboxImage.src = shotImage.currentSrc || shotImage.src;
  if (lightboxCaption) lightboxCaption.textContent = shotCaption ? shotCaption.textContent : '';
  if (typeof lightbox.showModal === 'function') lightbox.showModal();
  else lightbox.setAttribute('open', '');
}
function closeLightbox() {
  if (!lightbox) return;
  if (typeof lightbox.close === 'function') lightbox.close();
  else lightbox.removeAttribute('open');
}
if (stageBtn) stageBtn.addEventListener('click', openLightbox);
if (lightboxClose) lightboxClose.addEventListener('click', closeLightbox);
if (lightbox) {
  lightbox.addEventListener('click', (event) => {
    if (event.target === lightbox) closeLightbox();
  });
}

// Copy buttons
$$('.copy-btn').forEach((button) => {
  button.addEventListener('click', async () => {
    const text = button.dataset.copy || '';
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand('copy');
      } catch {
        // Clipboard unavailable; leave the label unchanged.
      }
      area.remove();
    }
    button.textContent = translate('common.copied', '已复制');
    button.classList.add('copied');
    setTimeout(() => {
      renderNode(button);
      button.classList.remove('copied');
    }, 1600);
  });
});

/* ---------------- language + theme ---------------- */

// Chinese lives in index.html; English comes from i18n.js, keyed by data-i18n / data-i18n-attr.
// The original markup is snapshotted once so switching back to Chinese restores it exactly.
const EN = (window.ATLAS_SITE_I18N && window.ATLAS_SITE_I18N.en) || {};
const i18nNodes = $$('[data-i18n]');
const i18nAttrNodes = $$('[data-i18n-attr]');
const zhHtml = new Map(i18nNodes.map((el) => [el, el.innerHTML]));
const zhAttrs = new Map(
  i18nAttrNodes.map((el) => [
    el,
    Object.fromEntries(
      el.dataset.i18nAttr.split(';').map((pair) => {
        const attr = pair.split(':')[0].trim();
        return [attr, el.getAttribute(attr) ?? ''];
      }),
    ),
  ]),
);
const langButtons = $$('[data-lang]');
const themeToggle = $('[data-theme-toggle]');

function currentLang() {
  return document.documentElement.lang === 'en' ? 'en' : 'zh';
}

function translate(key, fallback) {
  if (currentLang() !== 'en') return fallback;
  if (key in EN) return EN[key];
  console.warn(`[i18n] missing English string for "${key}"`);
  return fallback;
}

function renderNode(el) {
  el.innerHTML = translate(el.dataset.i18n, zhHtml.get(el));
}

function renderAttrs(el) {
  const base = zhAttrs.get(el) || {};
  el.dataset.i18nAttr.split(';').forEach((pair) => {
    const [attr, key] = pair.split(':').map((part) => part.trim());
    if (!attr || !key) return;
    el.setAttribute(attr, translate(key, base[attr] ?? ''));
  });
}

function applyLang(lang, { persist = true } = {}) {
  const next = lang === 'en' ? 'en' : 'zh';
  document.documentElement.lang = next === 'en' ? 'en' : 'zh-CN';
  i18nNodes.forEach(renderNode);
  i18nAttrNodes.forEach(renderAttrs);
  langButtons.forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.lang === next));
  });
  applyShotCaption(activeShotTab());
  if (persist) {
    try {
      localStorage.setItem('atlas.lang', next);
    } catch {
      /* storage unavailable */
    }
  }
}

function applyTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  if (themeToggle) themeToggle.setAttribute('aria-pressed', String(next === 'light'));
  try {
    localStorage.setItem('atlas.theme', next);
  } catch {
    /* storage unavailable */
  }
}

langButtons.forEach((button) => {
  button.addEventListener('click', () => applyLang(button.dataset.lang));
});
if (themeToggle) {
  themeToggle.setAttribute('aria-pressed', String(document.documentElement.dataset.theme === 'light'));
  themeToggle.addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
  });
}

// The head script already resolved theme and language; render the matching copy without persisting.
applyLang(currentLang(), { persist: false });
