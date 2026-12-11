/**
 * QS LOGO MARQUEE
 * Two-row, CMS-driven, attribute-controlled logo slider.
 * Pairs with the [qs-marquee] block in the global stylesheet.
 *
 *   import { initLogoMarquee } from './components/qsLogoMarquee.js';
 *   initLogoMarquee();
 *
 * Returns a controller: { components, refresh(), destroy() }
 * Safe to call more than once — initialised components are skipped.
 */

const A = 'qs-marquee';
const SEL = {
  component: `[${A}="component"]`,
  row: `[${A}="row"]`,
  track: `[${A}="track"]`,
  card: `[${A}="card"]`,
  logo: `[${A}="logo"]`
};

const TOKENS = {
  'qs-cards-desktop': '--qs-mq-visible-d',
  'qs-cards-tablet': '--qs-mq-visible-t',
  'qs-cards-mobile': '--qs-mq-visible-m',
  'qs-card-gap': '--qs-mq-gap',
  'qs-card-ratio': '--qs-mq-ratio',
  'qs-card-width': '--qs-mq-card-w',
  'qs-card-height': '--qs-mq-card-h',
  'qs-card-padding': '--qs-mq-card-pad',
  'qs-card-zoom': '--qs-mq-zoom',
  'qs-card-radius': '--qs-mq-radius',
  'qs-card-bg': '--qs-mq-card-bg',
  'qs-logo-width': '--qs-mq-logo-w',
  'qs-logo-height': '--qs-mq-logo-h'
};

const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

const num = (v, fb) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : fb);
const bool = (v, fb) => (v === null || v === '' ? fb : String(v) !== 'false');

/* -------------------------------------------------------------------- Row */
class Row {
  constructor(el) {
    this.row = el;
    this.track = el.querySelector(SEL.track);
    if (!this.track) return;

    this.dir = el.getAttribute(`${A}-direction`) === 'right' ? 1 : -1;
    this.speed = Math.abs(num(el.getAttribute(`${A}-speed`), 40));
    this.pauseOnHover = bool(el.getAttribute(`${A}-pause-on-hover`), true);
    this.dragEnabled = bool(el.getAttribute(`${A}-drag`), true);

    this.x = 0;
    this.setWidth = 0;
    this.inView = false;
    this.hovered = false;
    this.held = false;
    this.dragging = false;
    this.pointerId = null;
    this.suppressClick = false;
    this.last = 0;
    this.raf = null;
    this.observers = [];
    this.ac = new AbortController();

    this.originals = [...this.track.children].filter(
      (n) => n.nodeType === 1 && !n.classList.contains('w-dyn-empty')
    );
    if (!this.originals.length) return;
    this.originals.forEach((n) => n.setAttribute(`${A}-origin`, ''));

    this.onFrame = this.onFrame.bind(this);
    this.build();
    this.bind();
    this.raf = requestAnimationFrame(this.onFrame);
  }

  build() {
    this.track.querySelectorAll(`[${A}-clone]`).forEach((n) => n.remove());

    const cs = getComputedStyle(this.track);
    const gap = parseFloat(cs.columnGap || cs.gap) || 0;

    this.setWidth = this.track.scrollWidth + gap;
    if (!(this.setWidth > 1)) return;

    const need = this.row.offsetWidth + this.setWidth;
    const frag = document.createDocumentFragment();
    let total = this.setWidth;
    let guard = 0;

    while (total < need && guard < 30) {
      this.originals.forEach((n) => {
        const c = n.cloneNode(true);
        c.removeAttribute(`${A}-origin`);
        c.setAttribute(`${A}-clone`, '');
        c.setAttribute('aria-hidden', 'true');
        c.querySelectorAll('a,button,input,[tabindex]').forEach((f) =>
          f.setAttribute('tabindex', '-1')
        );
        frag.appendChild(c);
      });
      total += this.setWidth;
      guard++;
    }
    this.track.appendChild(frag);

    this.tuneImages();
    this.normalize();
    this.apply();
  }

  /* Webflow ships sizes="100vw" on CMS images, so the browser picks the 1920w
     source for a ~350px card. Pin sizes to the measured card width. */
  tuneImages() {
    const card = this.track.querySelector(SEL.card);
    if (!card) return;
    const w = Math.round(card.getBoundingClientRect().width);
    if (!w) return;
    this.track.querySelectorAll(SEL.logo).forEach((img) => {
      if (img.tagName !== 'IMG') return;
      if (img.getAttribute('srcset')) img.setAttribute('sizes', `${w}px`);
      img.setAttribute('draggable', 'false');
    });
  }

  bind() {
    const { signal } = this.ac;

    /* hover ------------------------------------------------------------- */
    this.track.addEventListener('pointerover', (e) => {
      if (!this.pauseOnHover || e.pointerType === 'touch') return;
      if (e.target.closest?.(SEL.card)) this.hovered = true;
    }, { signal });

    this.track.addEventListener('pointerout', (e) => {
      if (!this.pauseOnHover || e.pointerType === 'touch') return;
      const to = e.relatedTarget;
      if (!to || !to.closest || !this.track.contains(to) || !to.closest(SEL.card)) {
        this.hovered = false;
      }
    }, { signal });

    /* drag -------------------------------------------------------------- */
    if (this.dragEnabled) {
      let startX = 0;
      let startPos = 0;

      this.track.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        this.pointerId = e.pointerId;
        startX = e.clientX;
        startPos = this.x;
        this.dragging = false;
        try { this.track.setPointerCapture(e.pointerId); } catch {}
      }, { signal });

      this.track.addEventListener('pointermove', (e) => {
        if (this.pointerId !== e.pointerId) return;
        const dx = e.clientX - startX;
        if (!this.dragging) {
          if (Math.abs(dx) < 4) return;
          this.dragging = true;
          this.hovered = false;
          this.row.classList.add('is-dragging');
        }
        this.x = startPos + dx;
        this.normalize();
        this.apply();
        if (e.cancelable) e.preventDefault();
      }, { signal });

      const end = (e) => {
        if (this.pointerId !== e.pointerId) return;
        try { this.track.releasePointerCapture(e.pointerId); } catch {}
        this.pointerId = null;
        if (this.dragging) {
          this.suppressClick = true;
          this.held = true;                  // parked until a click outside
          this.row.classList.add('is-held');
        }
        this.dragging = false;
        this.row.classList.remove('is-dragging');
      };
      this.track.addEventListener('pointerup', end, { signal });
      this.track.addEventListener('pointercancel', end, { signal });

      this.track.addEventListener('click', (e) => {
        if (!this.suppressClick) return;
        this.suppressClick = false;
        e.preventDefault();
        e.stopPropagation();
      }, { capture: true, signal });

      this.track.addEventListener('dragstart', (e) => e.preventDefault(), { signal });

      document.addEventListener('pointerdown', (e) => {
        if (!this.held || this.row.contains(e.target)) return;
        this.held = false;
        this.row.classList.remove('is-held');
      }, { capture: true, signal });
    }

    /* gates -------------------------------------------------------------- */
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(
        ([entry]) => { this.inView = entry.isIntersecting; },
        { rootMargin: '150px 0px' }
      );
      io.observe(this.row);
      this.observers.push(io);
    } else {
      this.inView = true;
    }

    document.addEventListener('visibilitychange', () => { this.last = 0; }, { signal });

    /* relayout ------------------------------------------------------------ */
    let t = null;
    const rebuild = () => {
      clearTimeout(t);
      t = setTimeout(() => this.build(), 150);
    };
    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(rebuild);
      ro.observe(this.row);
      this.observers.push(ro);
    } else {
      window.addEventListener('resize', rebuild, { signal });
    }
    window.addEventListener('load', rebuild, { signal });
  }

  running() {
    return this.inView && !this.hovered && !this.held && !this.dragging &&
           !document.hidden && !reduce.matches;
  }

  normalize() {
    const w = this.setWidth;
    if (!w) return;
    this.x = ((this.x % w) + w) % w - w;     // keep x inside [-w, 0)
  }

  apply() {
    this.track.style.transform = `translate3d(${this.x.toFixed(2)}px,0,0)`;
  }

  onFrame(t) {
    const dt = this.last ? Math.min((t - this.last) / 1000, 0.05) : 0;
    this.last = t;
    if (this.running() && dt) {
      this.x += this.dir * this.speed * dt;
      this.normalize();
      this.apply();
    }
    this.raf = requestAnimationFrame(this.onFrame);
  }

  refresh() { this.build(); }

  destroy() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null;
    this.ac?.abort();
    this.observers.forEach((o) => o.disconnect());
    this.observers = [];
    this.track?.querySelectorAll(`[${A}-clone]`).forEach((n) => n.remove());
    this.track?.style.removeProperty('transform');
    this.row.classList.remove('is-dragging', 'is-held');
  }
}

/* -------------------------------------------------------------- Component */
class Marquee {
  constructor(el) {
    this.el = el;
    el.setAttribute(`${A}-ready`, '');

    for (const [attr, prop] of Object.entries(TOKENS)) {
      const v = el.getAttribute(attr);
      if (v && v.trim()) el.style.setProperty(prop, v.trim());
    }

    this.rows = [...el.querySelectorAll(SEL.row)].map((row) => new Row(row));
  }

  refresh() { this.rows.forEach((r) => r.refresh?.()); }

  destroy() {
    this.rows.forEach((r) => r.destroy?.());
    this.rows = [];
    this.el.removeAttribute(`${A}-ready`);
  }
}

/* ------------------------------------------------------------------ Public */
export function initLogoMarquee(root = document) {
  const components = [...root.querySelectorAll(SEL.component)]
    .filter((el) => !el.hasAttribute(`${A}-ready`))
    .map((el) => new Marquee(el));

  return {
    components,
    refresh: () => components.forEach((c) => c.refresh()),
    destroy: () => components.forEach((c) => c.destroy())
  };
}

export default initLogoMarquee;