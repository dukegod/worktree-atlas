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

function selectShot(tab) {
  tabs.forEach((item) => {
    const active = item === tab;
    item.classList.toggle('is-active', active);
    item.setAttribute('aria-selected', String(active));
  });
  const src = tab.dataset.src;
  const caption = tab.dataset.caption || '';
  if (!shotImage || !src) return;
  if (shotImage.getAttribute('src') === src) return;
  shotImage.classList.add('is-switching');
  const next = new Image();
  next.onload = () => {
    shotImage.src = src;
    shotImage.alt = caption;
    if (shotCaption) shotCaption.textContent = caption;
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
    const original = button.textContent;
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
    button.textContent = '已复制';
    button.classList.add('copied');
    setTimeout(() => {
      button.textContent = original;
      button.classList.remove('copied');
    }, 1600);
  });
});
