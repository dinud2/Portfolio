// ── Reveal on scroll ──
const reveals = document.querySelectorAll('.reveal');
if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
        });
    }, { threshold: 0.12 });
    reveals.forEach(node => io.observe(node));
} else {
    reveals.forEach(node => node.classList.add('is-visible'));
}

// ── Mobile nav ──
const toggle = document.getElementById('nav-toggle');
const links = document.getElementById('nav-links');
const setNav = open => {
    links.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
};
toggle.addEventListener('click', () => setNav(!links.classList.contains('is-open')));
links.addEventListener('click', e => { if (e.target.closest('a')) setNav(false); });

// ── Project filters ──
const filterBtns = document.querySelectorAll('.filter-btn');
const projectRows = document.querySelectorAll('.project-row[data-category]');
const categoriesOf = row => row.dataset.category.split(' ');

// Hide categories that have no projects yet; they appear once a row is tagged
filterBtns.forEach(btn => {
    const f = btn.dataset.filter;
    if (f !== 'all') btn.hidden = ![...projectRows].some(row => categoriesOf(row).includes(f));
});

// ── Liquid glass lens for the filters ──
// A lens of clear glass sits over the selected filter. Choosing another
// makes it swell, spring across and bend the labels beneath it. The edge refraction is ported from
// github.com/bilalgursen/liquid-glass (MIT): a displacement map fed to
// an SVG filter used as a backdrop-filter, which only Chromium supports.
// Other browsers get the same motion with a plain glass lens.
const filterLens = (() => {
    const group = document.querySelector('.project-filters');
    if (!group) return null;
    const lens = document.createElement('span');
    lens.className = 'filter-lens';
    lens.setAttribute('aria-hidden', 'true');
    group.append(lens);
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

    // Refraction map
    let feImage, feDisplace, mapKey = '';
    if (navigator.userAgentData && CSS.supports('backdrop-filter', 'url(#a)')) {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('width', '0');
        svg.setAttribute('height', '0');
        svg.style.position = 'absolute';
        svg.innerHTML = '<filter id="filter-lens-refraction" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">'
            + '<feImage result="map" preserveAspectRatio="none" />'
            + '<feDisplacementMap in="SourceGraphic" in2="map" xChannelSelector="R" yChannelSelector="G" /></filter>';
        document.body.append(svg);
        feImage = svg.querySelector('feImage');
        feDisplace = svg.querySelector('feDisplacementMap');
        group.classList.add('has-refraction');
    }

    const smoothstep = (a, b, x) => {
        const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
        return t * t * (3 - 2 * t);
    };

    function updateMap(width, height) {
        if (!feImage) return;
        const w = Math.max(1, Math.round(width)), h = Math.max(1, Math.round(height));
        const key = `${w}x${h}`;
        if (key === mapKey) return;
        mapKey = key;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        const hx = w / 2, hy = h / 2, r = Math.min(hx, hy), strength = h * .45;
        const offsets = new Float32Array(w * h * 2);
        let max = 0;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const px = x + .5 - hx, py = y + .5 - hy;
                // Signed distance to the pill's edge
                const dx = Math.abs(px) - (hx - r), dy = Math.abs(py) - (hy - r);
                const d = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
                const ratio = Math.min(Math.max(1 - Math.abs(d) / r, 0), 1);
                const len = Math.max(Math.hypot(px, py), .0001);
                const k = strength * ratio ** 8 * smoothstep(1.5, -.5, d);
                const ox = -px / len * k, oy = -py / len * k;
                offsets[(y * w + x) * 2] = ox;
                offsets[(y * w + x) * 2 + 1] = oy;
                max = Math.max(max, Math.abs(ox), Math.abs(oy));
            }
        }
        const scale = Math.max(max * 2, 1);
        const img = ctx.createImageData(w, h);
        for (let i = 0; i < w * h; i++) {
            img.data[i * 4] = Math.round((offsets[i * 2] / scale + .5) * 255);
            img.data[i * 4 + 1] = Math.round((offsets[i * 2 + 1] / scale + .5) * 255);
            img.data[i * 4 + 2] = 128;
            img.data[i * 4 + 3] = 255;
        }
        ctx.putImageData(img, 0, 0);
        feImage.setAttribute('href', canvas.toDataURL());
        feImage.setAttribute('width', w);
        feImage.setAttribute('height', h);
        feDisplace.setAttribute('scale', scale);
    }

    // Springs: position and width follow the target with a little overshoot;
    // swell grows the lens while it travels or is held down.
    const s = { x: 0, w: 0, vx: 0, vw: 0, tx: 0, tw: 0, swell: 0, vs: 0 };
    let pressing = false, frame = 0, last = 0;

    function render() {
        const stretch = Math.min(Math.abs(s.vx) / 2500, .22);
        const grow = 1 + .16 * s.swell;
        lens.style.width = `${s.w}px`;
        lens.style.transform = `translateX(${s.x}px) scale(${grow * (1 + stretch)}, ${grow * (1 - stretch * .45)})`;
    }

    function tick(now) {
        const dt = Math.min((now - last) / 1000, 1 / 30);
        last = now;
        const travelling = Math.abs(s.tx - s.x) > .4 || Math.abs(s.vx) > 8 || Math.abs(s.tw - s.w) > .4;
        const swellTarget = pressing || travelling ? 1 : 0;
        const spring = (pos, vel, target, k, c) => vel + (k * (target - pos) - c * vel) * dt;
        s.vx = spring(s.x, s.vx, s.tx, 420, 26);
        s.vw = spring(s.w, s.vw, s.tw, 420, 30);
        s.vs = spring(s.swell, s.vs, swellTarget, 300, 24);
        s.x += s.vx * dt;
        s.w += s.vw * dt;
        s.swell += s.vs * dt;
        render();
        if (!travelling && !pressing && s.swell < .02 && Math.abs(s.vs) < .05) {
            Object.assign(s, { x: s.tx, w: s.tw, vx: 0, vw: 0, swell: 0, vs: 0 });
            render();
            group.classList.remove('is-moving');
            frame = 0;
            return;
        }
        frame = requestAnimationFrame(tick);
    }

    function animate() {
        if (reduceMotion.matches) {
            Object.assign(s, { x: s.tx, w: s.tw, swell: 0 });
            render();
            return;
        }
        group.classList.add('is-moving');
        updateMap(s.tw, lens.offsetHeight);
        if (!frame) {
            last = performance.now();
            frame = requestAnimationFrame(tick);
        }
    }

    function target(btn) {
        s.tx = btn.offsetLeft;
        s.tw = btn.offsetWidth;
    }

    function snap() {
        const btn = group.querySelector('.filter-btn[aria-pressed="true"]');
        if (!btn) return;
        target(btn);
        Object.assign(s, { x: s.tx, w: s.tw, vx: 0, vw: 0 });
        updateMap(s.tw, lens.offsetHeight);
        render();
    }

    group.addEventListener('pointerdown', e => {
        if (!e.target.closest('.filter-btn') || reduceMotion.matches) return;
        pressing = true;
        animate();
    });
    addEventListener('pointerup', () => { pressing = false; });
    addEventListener('pointercancel', () => { pressing = false; });
    addEventListener('resize', snap);
    document.fonts?.ready.then(snap);
    snap();

    return { moveTo(btn) { target(btn); animate(); } };
})();

filterBtns.forEach(btn => btn.addEventListener('click', () => {
    const f = btn.dataset.filter;
    filterLens?.moveTo(btn);
    if (btn.getAttribute('aria-pressed') === 'true') return;
    filterBtns.forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
    let shown = 0;
    projectRows.forEach(row => {
        row.hidden = f !== 'all' && !categoriesOf(row).includes(f);
        row.classList.remove('is-filtered-in');
        if (row.hidden) return;
        row.classList.add('is-visible');
        // Restart the fade, staggering each visible row slightly
        void row.offsetWidth;
        row.style.animationDelay = `${shown++ * 60}ms`;
        row.classList.add('is-filtered-in');
    });
}));

// ── Respect reduced motion for the demo video ──
if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.querySelectorAll('video[autoplay]').forEach(v => { v.autoplay = false; v.pause(); });
}

// ── Project page carousels ──
const carousels = new Map();
document.querySelectorAll('.post-gallery').forEach(gallery => {
    const slides = [...gallery.querySelectorAll(':scope > [role="button"], :scope > .carousel-embed')];
    const thumbs = [];
    gallery.classList.add('is-carousel');

    const show = i => {
        const index = (i + slides.length) % slides.length;
        slides.forEach((slide, n) => {
            const on = n === index;
            slide.classList.toggle('is-active', on);
            // Pause an embedded YouTube video when moving off its slide
            const frame = slide.querySelector('iframe');
            if (frame && !on) frame.contentWindow?.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*');
            if (slide.tagName !== 'VIDEO') return;
            if (on && slide.autoplay) slide.play().catch(() => {});
            else slide.pause();
        });
        thumbs.forEach((thumb, n) => thumb.setAttribute('aria-current', String(n === index)));
        gallery.dataset.index = index;
    };
    carousels.set(gallery, { slides, show });

    if (slides.length > 1) {
        const step = d => show(Number(gallery.dataset.index) + d);
        [['is-prev', 'Previous image', '\u2039', -1], ['is-next', 'Next image', '\u203A', 1]].forEach(([cls, label, glyph, d]) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `carousel-nav ${cls}`;
            btn.setAttribute('aria-label', label);
            btn.textContent = glyph;
            btn.addEventListener('click', () => step(d));
            gallery.append(btn);
        });

        const strip = document.createElement('div');
        strip.className = 'carousel-thumbs';
        slides.forEach((slide, n) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'carousel-thumb';
            btn.setAttribute('aria-label', `Show item ${n + 1} of ${slides.length}`);
            if (slide.classList.contains('carousel-embed')) {
                // Video thumbnail, falling back to a play symbol if it can't load
                const fallback = document.createElement('span');
                fallback.className = 'thumb-video';
                fallback.textContent = '\u25B6';
                const img = document.createElement('img');
                img.src = slide.dataset.thumb || '';
                img.alt = '';
                img.addEventListener('error', () => img.replaceWith(fallback));
                btn.append(img);
            } else {
                const img = document.createElement('img');
                img.src = slide.tagName === 'VIDEO' ? slide.getAttribute('poster') : slide.getAttribute('src');
                img.alt = '';
                btn.append(img);
            }
            btn.addEventListener('click', () => show(n));
            strip.append(btn);
            thumbs.push(btn);
        });
        gallery.after(strip);

        [gallery, strip].forEach(el => el.addEventListener('keydown', e => {
            if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
            else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
        }));
    }
    show(0);
});

// ── Lightbox ──
const lightbox = document.getElementById('lightbox');
const lightboxImg = document.getElementById('lightbox-img');
const lightboxVideo = document.getElementById('lightbox-video');
const closeBtn = document.getElementById('lightbox-close');
const prevBtn = document.getElementById('lightbox-prev');
const nextBtn = document.getElementById('lightbox-next');
let group = [];
let current = 0;
let opener = null;

const showItem = i => {
    current = (i + group.length) % group.length;
    const item = group[current];
    const isVideo = item.tagName === 'VIDEO';
    lightboxImg.hidden = isVideo;
    lightboxVideo.hidden = !isVideo;
    if (isVideo) {
        lightboxImg.src = '';
        lightboxVideo.src = item.currentSrc || item.src;
        lightboxVideo.setAttribute('aria-label', item.getAttribute('aria-label'));
        lightboxVideo.play().catch(() => {});
    } else {
        lightboxVideo.pause();
        lightboxVideo.removeAttribute('src');
        lightboxImg.src = item.currentSrc || item.src;
        lightboxImg.alt = item.alt;
    }
};

const openLightbox = item => {
    opener = item;
    // Arrows only cycle through media from the same project
    group = [...item.closest('.project-media').querySelectorAll('[role="button"]')];
    prevBtn.hidden = nextBtn.hidden = group.length < 2;
    showItem(group.indexOf(item));
    lightbox.hidden = false;
    closeBtn.focus();
};

const closeLightbox = () => {
    lightbox.hidden = true;
    lightboxImg.src = '';
    lightboxVideo.pause();
    lightboxVideo.removeAttribute('src');
    // Leave the carousel on whatever was last viewed in the lightbox
    const viewed = group[current];
    const carousel = viewed && carousels.get(viewed.closest('.post-gallery'));
    if (carousel) { carousel.show(carousel.slides.indexOf(viewed)); viewed.focus(); }
    else if (opener) opener.focus();
};

document.querySelectorAll('.project-media [role="button"]').forEach(item => {
    item.addEventListener('click', () => openLightbox(item));
    item.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLightbox(item); }
    });
});

prevBtn.addEventListener('click', () => showItem(current - 1));
nextBtn.addEventListener('click', () => showItem(current + 1));

lightbox.addEventListener('click', e => { if (e.target === lightbox) closeLightbox(); });
closeBtn.addEventListener('click', closeLightbox);
document.addEventListener('keydown', e => {
    if (lightbox.hidden) return;
    if (e.key === 'Escape') closeLightbox();
    else if (group.length < 2) return;
    else if (e.key === 'ArrowLeft') { e.preventDefault(); showItem(current - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); showItem(current + 1); }
});
