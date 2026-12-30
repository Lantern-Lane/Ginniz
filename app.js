// Pure data & helpers (safely importable in Node for unit testing)
export const BUSINESS_PHONE_DIGITS = '917888725121';
export const BUSINESS_ADDRESS = 'SCO-4 A, Krishna Mandir Rd, Model Town Extn';

export const NAIL_SHADES = [
  { id: 'rose-petal', name: 'Rose Petal', hex: '#E5B5B8', glow: 'rgba(229, 181, 184, 0.30)' },
  { id: 'ballet-blush', name: 'Ballet Blush', hex: '#F0D2D0', glow: 'rgba(240, 210, 208, 0.28)' },
  { id: 'champagne-foil', name: 'Champagne', hex: '#D4B483', glow: 'rgba(212, 180, 131, 0.28)' },
  { id: 'berry-velvet', name: 'Berry Velvet', hex: '#7A283B', glow: 'rgba(154, 52, 76, 0.34)' },
  { id: 'noir-lacquer', name: 'Noir', hex: '#181315', glow: 'rgba(216, 183, 130, 0.22)' },
  { id: 'terracotta-silk', name: 'Terracotta', hex: '#B56557', glow: 'rgba(181, 101, 87, 0.30)' },
  { id: 'pearl-ivory', name: 'Pearl Ivory', hex: '#F2EAE4', glow: 'rgba(242, 234, 228, 0.26)' },
  { id: 'mauve-cashmere', name: 'Mauve', hex: '#9E6E78', glow: 'rgba(158, 110, 120, 0.30)' },
];

export const OFFER_CONTENT = {
  salon: {
    lead: 'Appointment services for lashes, nails, makeup, and hairstyling at our studio on Krishna Mandir Rd.',
    tryonLabel: 'Salon appointment shade',
    tryonNote: 'Pick a shade here and bring it straight into your salon booking enquiry.',
    footSuffix: 'Salon service · Enquire for slots',
    cards: {
      Lashes: 'Tailored lash styling designed around eye shape, lift, and everyday comfort.',
      Nails: 'Clean cuticle care, balanced structure, and glossy finishes matched to your shade.',
      Makeup: 'Soft, refined skin prep and balanced artistry built for natural light and cameras alike.',
      Hairstyling: 'Polished waves, sleek silhouettes, and lasting styling tailored to every occasion.',
    },
  },
  academy: {
    lead: 'Hands-on training led by patient instructors across lashes, nails, makeup, and hairstyling.',
    tryonLabel: 'Academy shade practice',
    tryonNote: 'Explore colour and finish pairings taught during nails training at Ginniz.',
    footSuffix: 'Academy training · Enquire for details',
    cards: {
      Lashes: 'Step-by-step lash placement, isolation, and safe technique taught with patient guidance.',
      Nails: 'Structured practice in prep, shaping, colour application, and glossy, pearl, or matte finishes.',
      Makeup: 'Calm, guided lessons in skin prep, blending, and balanced looks for varied features.',
      Hairstyling: 'Hands-on sectioning, heat control, and finishing practice at a comfortable learning pace.',
    },
  },
};

export const SERVICES = ['Lashes', 'Nails', 'Makeup', 'Hairstyling'];

export function getShadeById(id) {
  return NAIL_SHADES.find((shade) => shade.id === id) || NAIL_SHADES[0];
}

export function formatFinishLabel(finish) {
  if (finish === 'pearl') return 'Pearl';
  if (finish === 'matte') return 'Matte';
  return 'Glossy';
}

export function buildWhatsAppMessage({
  mode = 'salon',
  service = 'Nails',
  shadeName = 'Rose Petal',
  finish = 'glossy',
  name = '',
  note = '',
} = {}) {
  const cleanMode = mode === 'academy' ? 'Academy' : 'Salon';
  const cleanService = SERVICES.includes(service) ? service : 'Nails';
  const cleanName = String(name || '').trim();
  const cleanNote = String(note || '').trim();
  const finishLabel = formatFinishLabel(finish);

  const lines = [
    `Hi Ginniz, I would like to enquire about ${cleanMode} — ${cleanService}.`,
  ];

  if (cleanService === 'Nails' && shadeName) {
    lines.push(`Nail shade I tried: ${shadeName} (${finishLabel}).`);
  }
  if (cleanName) {
    lines.push(`Name: ${cleanName}`);
  }
  if (cleanNote) {
    lines.push(`Note: ${cleanNote}`);
  }
  return lines.join(' ');
}

export function buildWhatsAppUrl(params) {
  const text = buildWhatsAppMessage(params);
  return `https://wa.me/${BUSINESS_PHONE_DIGITS}?text=${encodeURIComponent(text)}`;
}

// ==========================================================================
// Browser Initialization (skipped when imported by Node tests)
// ==========================================================================
async function bootApp() {
  document.documentElement.classList.add('js-ready');

  const prefersReduced =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const state = {
    mode: 'salon',
    shadeId: NAIL_SHADES[0].id,
    finish: 'glossy',
    modalMode: 'salon',
    modalService: 'Nails',
  };

  // DOM refs
  const body = document.body;
  const header = document.getElementById('site-header');
  const offerLead = document.getElementById('offer-lead');
  const tryonModeLabel = document.getElementById('tryon-mode-label');
  const tryonModeNote = document.getElementById('tryon-mode-note');
  const activeShadeName = document.getElementById('active-shade-name');
  const activeFinishLabel = document.getElementById('active-finish-label');
  const nailStageGlow = document.getElementById('nail-stage-glow');
  const fallbackNailPlate = document.getElementById('fallback-nail-plate');
  const swatchGrid = document.getElementById('swatch-grid');
  const whatsappFixedBtn = document.getElementById('whatsapp-fixed-btn');
  const scrollHint = document.getElementById('hero-scroll-hint');
  const scrollProgressEl = document.getElementById('scroll-progress');
  const heroGlow = document.querySelector('.hero-ambient-glow');
  const ratingNumberEl = document.getElementById('rating-number');
  const reviewCountEl = document.getElementById('review-count');

  const dialog = document.getElementById('enquiry-dialog');
  const dialogClose = document.getElementById('dialog-close');
  const enquiryNameInput = document.getElementById('enquiry-name');
  const enquiryNoteInput = document.getElementById('enquiry-note');
  const modalShadeWrap = document.getElementById('modal-shade-wrap');
  const modalShadeValue = document.getElementById('modal-shade-value');
  const previewText = document.getElementById('enquiry-preview-text');
  const modalWhatsappLink = document.getElementById('modal-whatsapp-link');

  // Lazy-load scene.js so pure exports stay Node-safe and paint is immediate
  let heroScene = null;
  let nailScene = null;

  try {
    const sceneMod = await import('./scene.js');
    const initialShade = getShadeById(state.shadeId);
    heroScene = sceneMod.initHeroScene(
      document.getElementById('hero-canvas-wrap'),
      document.getElementById('hero-fallback'),
      initialShade.hex
    );
    nailScene = sceneMod.initNailScene(
      document.getElementById('nail-canvas-wrap'),
      document.getElementById('nail-fallback'),
      initialShade.hex,
      state.finish
    );
  } catch (err) {
    console.warn('3D scene fallback engaged:', err);
    const heroFb = document.getElementById('hero-fallback');
    const nailFb = document.getElementById('nail-fallback');
    if (heroFb) heroFb.hidden = false;
    if (nailFb) nailFb.hidden = false;
  }

  // ---- Build Nail Swatch Buttons ----
  function renderSwatches() {
    if (!swatchGrid) return;
    swatchGrid.innerHTML = '';
    for (const shade of NAIL_SHADES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `swatch-btn${shade.id === state.shadeId ? ' is-active' : ''}`;
      btn.setAttribute('data-shade-id', shade.id);
      btn.setAttribute('aria-label', `${shade.name} nail shade`);
      btn.setAttribute('aria-pressed', shade.id === state.shadeId ? 'true' : 'false');
      btn.style.setProperty('--swatch-color', shade.hex);

      const disc = document.createElement('span');
      disc.className = 'swatch-disc';
      disc.setAttribute('aria-hidden', 'true');

      const label = document.createElement('span');
      label.className = 'swatch-name';
      label.textContent = shade.name;

      btn.appendChild(disc);
      btn.appendChild(label);
      btn.addEventListener('click', () => setShade(shade.id));
      swatchGrid.appendChild(btn);
    }
  }

  function syncWhatsAppLinks() {
    const shade = getShadeById(state.shadeId);
    if (whatsappFixedBtn) {
      whatsappFixedBtn.href = buildWhatsAppUrl({
        mode: state.mode,
        service: state.modalService,
        shadeName: shade.name,
        finish: state.finish,
      });
    }

    const modalParams = {
      mode: state.modalMode,
      service: state.modalService,
      shadeName: shade.name,
      finish: state.finish,
      name: enquiryNameInput ? enquiryNameInput.value : '',
      note: enquiryNoteInput ? enquiryNoteInput.value : '',
    };
    if (previewText) {
      previewText.textContent = buildWhatsAppMessage(modalParams);
    }
    if (modalWhatsappLink) {
      modalWhatsappLink.href = buildWhatsAppUrl(modalParams);
    }
    if (modalShadeWrap && modalShadeValue) {
      modalShadeWrap.hidden = state.modalService !== 'Nails';
      modalShadeValue.textContent = `${shade.name} · ${formatFinishLabel(state.finish)}`;
    }
  }

  function setMode(nextMode) {
    if (nextMode !== 'salon' && nextMode !== 'academy') return;
    state.mode = nextMode;
    state.modalMode = nextMode;
    body.setAttribute('data-mode', nextMode);

    document.querySelectorAll('[data-mode-btn]').forEach((btn) => {
      const isMatch = btn.getAttribute('data-mode-btn') === nextMode;
      btn.classList.toggle('is-active', isMatch);
      btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
    });

    const content = OFFER_CONTENT[nextMode];
    if (offerLead) offerLead.textContent = content.lead;
    if (tryonModeLabel) tryonModeLabel.textContent = content.tryonLabel;
    if (tryonModeNote) tryonModeNote.textContent = content.tryonNote;

    SERVICES.forEach((service) => {
      const copyEl = document.querySelector(`[data-offer-copy="${service}"]`);
      const footEl = document.querySelector(`[data-offer-foot="${service}"]`);
      if (copyEl) {
        copyEl.style.opacity = '0.2';
        window.setTimeout(() => {
          copyEl.textContent = content.cards[service];
          copyEl.style.opacity = '1';
        }, prefersReduced ? 0 : 110);
      }
      if (footEl) footEl.textContent = content.footSuffix;
    });

    syncModalButtons();
    syncWhatsAppLinks();
  }

  function setShade(shadeId) {
    const shade = getShadeById(shadeId);
    state.shadeId = shade.id;

    document.querySelectorAll('.swatch-btn').forEach((btn) => {
      const active = btn.getAttribute('data-shade-id') === shade.id;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    if (activeShadeName) activeShadeName.textContent = shade.name;
    if (nailStageGlow) {
      nailStageGlow.style.background = `radial-gradient(50% 50% at 50% 45%, ${shade.glow} 0%, transparent 72%)`;
    }
    if (fallbackNailPlate) {
      fallbackNailPlate.setAttribute('fill', shade.hex);
    }

    if (nailScene) nailScene.setColor(shade.hex);
    if (heroScene) heroScene.setColor(shade.hex);
    syncWhatsAppLinks();
  }

  function setFinish(finish) {
    state.finish = finish;
    document.querySelectorAll('[data-finish-btn]').forEach((btn) => {
      const active = btn.getAttribute('data-finish-btn') === finish;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    if (activeFinishLabel) {
      activeFinishLabel.textContent = `${formatFinishLabel(finish)} finish`;
    }
    if (nailScene) nailScene.setFinish(finish);
    syncWhatsAppLinks();
  }

  function syncModalButtons() {
    document.querySelectorAll('[data-modal-mode]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-modal-mode') === state.modalMode);
    });
    document.querySelectorAll('[data-modal-service]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-modal-service') === state.modalService);
    });
  }

  function openEnquiry(presetService) {
    state.modalMode = state.mode;
    if (presetService && SERVICES.includes(presetService)) {
      state.modalService = presetService;
    }
    syncModalButtons();
    syncWhatsAppLinks();
    if (dialog && typeof dialog.showModal === 'function') {
      dialog.showModal();
    }
  }

  // Wire Mode Switches
  document.querySelectorAll('[data-mode-btn]').forEach((btn) => {
    btn.addEventListener('click', () => setMode(btn.getAttribute('data-mode-btn')));
  });

  // Wire Finish Tabs
  document.querySelectorAll('[data-finish-btn]').forEach((btn) => {
    btn.addEventListener('click', () => setFinish(btn.getAttribute('data-finish-btn')));
  });

  // Wire Modal Open Buttons
  document.querySelectorAll('[data-open-enquiry]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openEnquiry(btn.getAttribute('data-enquiry-source') || state.modalService);
    });
  });

  if (dialogClose && dialog) {
    dialogClose.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) dialog.close();
    });
  }

  document.querySelectorAll('[data-modal-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.modalMode = btn.getAttribute('data-modal-mode');
      syncModalButtons();
      syncWhatsAppLinks();
    });
  });

  document.querySelectorAll('[data-modal-service]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.modalService = btn.getAttribute('data-modal-service');
      syncModalButtons();
      syncWhatsAppLinks();
    });
  });

  if (enquiryNameInput) enquiryNameInput.addEventListener('input', syncWhatsAppLinks);
  if (enquiryNoteInput) enquiryNoteInput.addEventListener('input', syncWhatsAppLinks);

  // ---- 3D Tilt Cards (pointer & touch reactive) ----
  if (!prefersReduced) {
    const cards = document.querySelectorAll('[data-tilt-card]');
    cards.forEach((card) => {
      let rect = null;
      const onEnter = () => {
        rect = card.getBoundingClientRect();
        card.classList.add('is-tilting');
      };
      const onMove = (e) => {
        if (!rect) rect = card.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width;
        const y = (e.clientY - rect.top) / rect.height;
        const clampX = Math.max(0, Math.min(1, x));
        const clampY = Math.max(0, Math.min(1, y));
        const rotY = (clampX - 0.5) * 10;
        const rotX = (0.5 - clampY) * 9;
        card.style.transform = `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) translateY(-3px)`;
        card.style.setProperty('--glare-x', `${(clampX * 100).toFixed(1)}%`);
        card.style.setProperty('--glare-y', `${(clampY * 100).toFixed(1)}%`);
      };
      const onLeave = () => {
        rect = null;
        card.classList.remove('is-tilting');
        card.style.transform = '';
      };

      card.addEventListener('pointerenter', onEnter);
      card.addEventListener('pointermove', onMove);
      card.addEventListener('pointerleave', onLeave);
      card.addEventListener('pointercancel', onLeave);
    });
  }

  // ---- Header Scroll State, Progress Line & Parallax Depth ----
  const onScrollFallback = () => {
    const y = window.scrollY || 0;
    if (header) header.classList.toggle('is-scrolled', y > 32);
    if (scrollHint) scrollHint.style.opacity = y > 60 ? '0' : '1';
    if (scrollProgressEl) {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const pct = Math.max(0, Math.min(1, y / maxScroll));
      scrollProgressEl.style.transform = `scaleX(${pct.toFixed(4)})`;
    }
    if (heroGlow && !prefersReduced && y < window.innerHeight * 1.2) {
      heroGlow.style.transform = `translate3d(0, ${(y * 0.14).toFixed(1)}px, 0)`;
    }
    if (heroScene) {
      const heroH = Math.max(1, window.innerHeight * 0.9);
      heroScene.setScrollProgress(Math.max(0, Math.min(1, y / heroH)));
    }
  };
  window.addEventListener('scroll', onScrollFallback, { passive: true });
  onScrollFallback();

  // ---- Subtle Magnetic Hover Pull on Primary Buttons (desktop pointer) ----
  if (!prefersReduced && window.matchMedia('(pointer: fine)').matches) {
    document.querySelectorAll('.btn-gold').forEach((btn) => {
      btn.addEventListener('pointermove', (e) => {
        const r = btn.getBoundingClientRect();
        const dx = ((e.clientX - r.left) / r.width - 0.5) * 8;
        const dy = ((e.clientY - r.top) / r.height - 0.5) * 5;
        btn.style.transform = `translate3d(${dx.toFixed(1)}px, ${(dy - 1).toFixed(1)}px, 0)`;
      });
      btn.addEventListener('pointerleave', () => {
        btn.style.transform = '';
      });
    });
  }

  // ---- Smooth Roll-Up Counter for Exact Google Rating (4.6 / 251) ----
  if (!prefersReduced && ratingNumberEl && reviewCountEl) {
    let counterDone = false;
    const ratingIo = new IntersectionObserver(
      (entries) => {
        if (counterDone || !entries.some((e) => e.isIntersecting)) return;
        counterDone = true;
        ratingIo.disconnect();
        const start = performance.now();
        const dur = 950;
        const step = (now) => {
          const p = Math.min(1, (now - start) / dur);
          const eased = 1 - Math.pow(1 - p, 3);
          ratingNumberEl.textContent = (3.6 + eased * 1.0).toFixed(1);
          reviewCountEl.textContent = String(Math.round(180 + eased * 71));
          if (p < 1) requestAnimationFrame(step);
          else {
            ratingNumberEl.textContent = '4.6';
            reviewCountEl.textContent = '251';
          }
        };
        requestAnimationFrame(step);
      },
      { threshold: 0.35 }
    );
    ratingIo.observe(ratingNumberEl);
  }

  // ---- GSAP Scroll Reveals & Smooth Choreography ----
  const revealEls = document.querySelectorAll('.reveal');
  if (prefersReduced) {
    revealEls.forEach((el) => {
      el.style.opacity = '1';
      el.style.transform = 'none';
    });
  } else if (window.gsap && window.ScrollTrigger) {
    window.gsap.registerPlugin(window.ScrollTrigger);

    // Subtle hero entrance (always crisp & legible immediately on first paint)
    window.gsap.from('.hero-title-name, .hero-title-sub, .hero-meta-row, .hero-actions', {
      y: 16,
      duration: 0.65,
      stagger: 0.06,
      ease: 'power3.out',
      clearProps: 'transform',
    });

    // Scroll-scrubbed bottle explode progress
    if (heroScene) {
      window.ScrollTrigger.create({
        trigger: '#hero',
        start: 'top top',
        end: 'bottom top',
        scrub: 0.4,
        onUpdate(self) {
          heroScene.setScrollProgress(self.progress);
        },
      });
    }

    // Section scroll reveals (starts visible at rest; gently lifts when entering view)
    revealEls.forEach((el) => {
      window.gsap.from(el, {
        y: 18,
        duration: 0.68,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: el,
          start: 'top 94%',
          once: true,
        },
      });
    });
  } else {
    // Graceful IntersectionObserver reveal fallback if GSAP CDN unavailable
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.style.opacity = '1';
            entry.target.style.transform = 'none';
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.05 }
    );
    revealEls.forEach((el) => io.observe(el));
  }

  renderSwatches();
  syncModalButtons();
  syncWhatsAppLinks();

  // Clean up on pagehide for battery hygiene on mobile
  window.addEventListener('pagehide', () => {
    if (heroScene) heroScene.dispose();
    if (nailScene) nailScene.dispose();
  });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootApp);
  } else {
    bootApp();
  }
}
