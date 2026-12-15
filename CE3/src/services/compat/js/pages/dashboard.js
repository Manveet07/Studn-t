/* ============================================================
   dashboard.js — Dashboard Page Controller (V2)
   3-column layout: sidebar, my doubts panel, doubt pool panel.
   Solid lines & boxes, no gradients, shooting star bg.
   Dependencies: store.js, models.js, categories.js,
                 algorithms/matchScore.js, algorithms/priorityScore.js
   ============================================================ */

import * as store from '../store.js';
import { escapeHtml, safeNotificationUrl } from '../../../../utils/html.js';
import { api } from '../api.js';
import { createDoubt, validateDoubt, createReply, validateReply, createNotification } from '../models.js';
import { recordContributionEvent } from '../services/leaderboardService.js';
import { ACADEMIC_SKILLS, NONACADEMIC_CATEGORIES } from '../categories.js';
import { matchScore, getMatchExplanation } from '../algorithms/matchScore.js';
import { priorityScore } from '../algorithms/priorityScore.js';
import { getUrgencyLevel } from '../urgency.js';
import { initBubblePool, updateBubbles } from '../bubbles.js';

// ── Auth Guard ──
const currentUser = store.getCurrentUser();

// ── DOM Refs ──
const logoutBtn = document.getElementById('sidebar-logout');
const postDoubtBtn = document.getElementById('btn-post-doubt');

// Doubt panel
const myDoubtsList = document.getElementById('my-doubts-list');
const myDoubtsEmpty = document.getElementById('my-doubts-empty');
const myDoubtsTabs = document.querySelectorAll('.panel__tab[data-tab]');

// Pool panel
const poolEmpty = document.getElementById('pool-empty');
const poolTabs = document.querySelectorAll('.pool-tab[data-pool]');

// Modal
const modalOverlay = document.getElementById('modal-overlay');
const modalClose = document.getElementById('modal-close');
const modalCancel = document.getElementById('modal-cancel');
const modalSubmit = document.getElementById('modal-submit');
const modalTags = document.getElementById('modal-tags');
const modalErrors = document.getElementById('modal-errors');
const modalTitle = document.getElementById('modal-title');
const modalSimilar = document.getElementById('modal-similar');
const modalDescription = document.getElementById('modal-description');
const modalCourse = document.getElementById('modal-course');
const modalUrgency = document.getElementById('modal-urgency');       // hidden input
const urgencyPickerEl = document.getElementById('urgency-picker');    // card grid
const categoryTabs = document.querySelectorAll('.modal__category-tab');

// Detail panel
const detailPanel = document.getElementById('bubble-detail');
const detailClose = document.getElementById('detail-close');
const detailCategory = document.getElementById('detail-category');
const detailTitle = document.getElementById('detail-title');
const detailTags = document.getElementById('detail-tags');

let selectedCategory = 'academic';
let selectedTags = [];
let activeTab = 'active';
let activePoolFilter = 'all';

// ═══════════════════════════════════════════════════════════════
// STAR BACKGROUND (subtle)
// ═══════════════════════════════════════════════════════════════

function initDashboardBackground() {
  const canvas = document.getElementById('dashboard-bg-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = window.devicePixelRatio || 1;
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  canvas.style.width = window.innerWidth + 'px';
  canvas.style.height = window.innerHeight + 'px';
  ctx.scale(dpr, dpr);

  const w = window.innerWidth;
  const h = window.innerHeight;

  // Fewer, subtler stars
  const stars = [];
  for (let i = 0; i < 40; i++) {
    stars.push({
      x: Math.random() * w, y: Math.random() * h,
      r: 0.3 + Math.random() * 0.8,
      phase: Math.random() * Math.PI * 2,
      speed: 0.3 + Math.random() * 0.8,
    });
  }

  const glitters = [];
  for (let i = 0; i < 10; i++) {
    glitters.push({
      x: Math.random() * w, y: Math.random() * h,
      size: 0.5 + Math.random() * 1,
      phase: Math.random() * Math.PI * 2,
      speed: 0.2 + Math.random() * 0.4,
    });
  }

  // Occasional shooting stars
  const shootingStars = [];
  function spawnShootingStar() {
    shootingStars.push({
      x: Math.random() * w * 0.7,
      y: Math.random() * h * 0.4,
      length: 40 + Math.random() * 60,
      speed: 2 + Math.random() * 3,
      angle: Math.PI / 4 + (Math.random() - 0.5) * 0.3,
      life: 1,
      decay: 0.02 + Math.random() * 0.015,
    });
  }

  let spawnTimer = 0;

  function animate(time) {
    const t = time * 0.001;
    ctx.clearRect(0, 0, w, h);

    // Very subtle background
    const bgGrad = ctx.createRadialGradient(w * 0.3, h * 0.3, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.7);
    bgGrad.addColorStop(0, '#0a1628');
    bgGrad.addColorStop(0.5, '#070e1c');
    bgGrad.addColorStop(1, '#050a14');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Very faint ambient glow
    const ambGrad = ctx.createRadialGradient(w * 0.7, h * 0.2, 0, w * 0.7, h * 0.2, w * 0.3);
    ambGrad.addColorStop(0, 'rgba(37, 99, 160, 0.03)');
    ambGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = ambGrad;
    ctx.fillRect(0, 0, w, h);

    // Stars
    stars.forEach((s) => {
      const alpha = 0.1 + Math.sin(t * s.speed + s.phase) * 0.15 + 0.15;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(150, 190, 240, ${Math.max(0, alpha)})`;
      ctx.fill();
    });

    // Occasional shooting stars
    spawnTimer += 16;
    if (spawnTimer > 2000 + Math.random() * 3000) {
      spawnShootingStar();
      spawnTimer = 0;
    }

    for (let i = shootingStars.length - 1; i >= 0; i--) {
      const ss = shootingStars[i];
      ss.x += Math.cos(ss.angle) * ss.speed;
      ss.y += Math.sin(ss.angle) * ss.speed;
      ss.life -= ss.decay;
      if (ss.life <= 0) { shootingStars.splice(i, 1); continue; }

      const endX = ss.x - Math.cos(ss.angle) * ss.length;
      const endY = ss.y - Math.sin(ss.angle) * ss.length;
      const grad = ctx.createLinearGradient(ss.x, ss.y, endX, endY);
      grad.addColorStop(0, `rgba(180, 220, 255, ${ss.life * 0.6})`);
      grad.addColorStop(0.4, `rgba(100, 170, 240, ${ss.life * 0.3})`);
      grad.addColorStop(1, `rgba(37, 99, 160, 0)`);
      ctx.beginPath();
      ctx.moveTo(ss.x, ss.y);
      ctx.lineTo(endX, endY);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(ss.x, ss.y, 1.5, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(220, 240, 255, ${ss.life * 0.8})`;
      ctx.fill();
    }

    // Glitters
    glitters.forEach((g) => {
      const alpha = 0.1 + Math.sin(t * g.speed * 2 + g.phase) * 0.12;
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.size, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(100, 170, 240, ${Math.max(0, alpha * 0.4)})`;
      ctx.fill();
    });

    requestAnimationFrame(animate);
  }

  requestAnimationFrame(animate);
}

// ═══════════════════════════════════════════════════════════════
// MY DOUBTS LIST
// ═══════════════════════════════════════════════════════════════

const MY_DOUBTS_EMPTY_COPY = {
  active: '<strong>No doubts yet</strong><br>Hit the <strong>+</strong> button next to search to post your first doubt.',
  claimed: '<strong>Nothing claimed yet</strong><br>Claim a doubt from the pool to help someone — it will show up here.',
  solved: '<strong>Nothing finished yet</strong><br>Resolved, closed and expired doubts you posted will land here.',
};

const STATUS_LABELS = {
  open: 'ACTIVE',
  claimed: 'CLAIMED',
  resolved: 'RESOLVED',
  closed: 'CLOSED',
  expired: 'EXPIRED',
};

function renderMyDoubts() {
  if (!currentUser) return;

  const doubts = store.getDoubts();
  const filtered = doubts.filter((d) => {
    if (activeTab === 'active') {
      // Doubts I posted that are still open or claimed
      return (d.status === 'open' || d.status === 'claimed') && d.authorId === currentUser.id;
    } else if (activeTab === 'claimed') {
      // Doubts claimed by me from others (not my own doubts)
      return d.status === 'claimed' && d.claimedBy === currentUser.id;
    } else {
      // solved tab: finished doubts — resolved, closed because the answer was
      // found elsewhere, or expired unanswered.
      return ['resolved', 'closed', 'expired'].includes(d.status) && d.authorId === currentUser.id;
    }
  });

  // Update empty-state copy to match active tab
  const emptyTextEl = document.getElementById('my-doubts-empty-text');
  if (emptyTextEl) {
    emptyTextEl.innerHTML = MY_DOUBTS_EMPTY_COPY[activeTab] || MY_DOUBTS_EMPTY_COPY.active;
  }

  if (filtered.length === 0) {
    myDoubtsList.innerHTML = '';
    myDoubtsEmpty.style.display = '';
    return;
  }

  myDoubtsEmpty.style.display = 'none';
  myDoubtsList.innerHTML = filtered.map((d) => {
    const timeAgo = getTimeAgo(d.createdAt);
    const firstTag = (d.tags && d.tags[0]) ? d.tags[0] : (d.category === 'academic' ? 'ACADEMIC' : 'OTHER');
    const tagClass = d.category === 'academic' ? 'doubt-card__tag--academic' : 'doubt-card__tag--nonacademic';
    const isResolved = d.status === 'resolved';
    const isClosed = d.status === 'closed' || d.status === 'expired';
    const dotClass = isResolved
      ? 'doubt-card__dot--resolved'
      : (isClosed ? 'doubt-card__dot--closed' : 'doubt-card__dot--active');
    const statusClass = isResolved || isClosed
      ? 'doubt-card__status--resolved'
      : 'doubt-card__status--active';
    const statusText = STATUS_LABELS[d.status] || 'ACTIVE';

    return `
      <div class="doubt-card" data-doubt-id="${d.id}">
        <div class="doubt-card__top">
          <span class="doubt-card__tag ${tagClass}">${escapeHtml(firstTag.toUpperCase())}</span>
          <span class="doubt-card__status ${statusClass}">
            <span class="doubt-card__dot ${dotClass}"></span>
            ${statusText}
          </span>
        </div>
        <div class="doubt-card__title">${escapeHtml(d.title || d.description)}</div>
        <div class="doubt-card__bottom">
          <span class="doubt-card__time">${timeAgo}</span>
          <svg class="doubt-card__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
        </div>
      </div>
    `;
  }).join('');

  myDoubtsList.querySelectorAll('.doubt-card').forEach((el) => {
    el.addEventListener('click', () => showDoubtDetail(el.dataset.doubtId));
  });
}

function initMyDoubtsTabs() {
  myDoubtsTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      myDoubtsTabs.forEach((t) => t.classList.remove('panel__tab--active'));
      tab.classList.add('panel__tab--active');
      activeTab = tab.dataset.tab;
      renderMyDoubts();
    });
  });
}

// ═══════════════════════════════════════════════════════════════
// DOUBT POOL (right panel)
// ═══════════════════════════════════════════════════════════════

function renderPool() {
  if (!currentUser) return;

  const doubts = store.getDoubts();

  // Show ALL active doubts in the pool (including your own)
  let poolDoubts = doubts.filter(
    (d) => d.status === 'open' || d.status === 'claimed'
  );

  // Apply filter — matchScore(doubt, user, author)
  if (activePoolFilter === 'eligible') {
    poolDoubts = poolDoubts.filter((d) => {
      const author = store.getUserById(d.authorId);
      const match = matchScore(d, currentUser, author);
      return match >= 0.45;
    });
  } else if (activePoolFilter === 'campus') {
    poolDoubts = poolDoubts.filter((d) => {
      const author = store.getUserById(d.authorId);
      return author && (
        (author.campus && currentUser.campus && author.campus.toLowerCase() === currentUser.campus.toLowerCase()) ||
        (author.university && currentUser.university && author.university.toLowerCase() === currentUser.university.toLowerCase())
      );
    });
  }

  // Update bubbles with filtered doubts and author-aware matchScore
  updateBubbles(poolDoubts, currentUser, (d, u) => {
    const author = store.getUserById(d.authorId);
    return matchScore(d, u, author);
  });

  // Toggle empty state
  if (poolEmpty) {
    poolEmpty.style.display = poolDoubts.length === 0 ? '' : 'none';
  }
}

function initPoolTabs() {
  poolTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      poolTabs.forEach((t) => t.classList.remove('pool-tab--active'));
      tab.classList.add('pool-tab--active');
      activePoolFilter = tab.dataset.pool;
      renderPool();
    });
  });
}

// ═══════════════════════════════════════════════════════════════
// DOUBT DETAIL PANEL
// ═══════════════════════════════════════════════════════════════

function showDoubtDetail(doubtId) {
  const doubt = store.getDoubtById(doubtId);
  if (!doubt) return;
  detailPanel.dataset.currentDoubtId = doubtId;

  const author = store.getUserById(doubt.authorId);
  const claimer = doubt.claimedBy ? store.getUserById(doubt.claimedBy) : null;
  const isAuthor = doubt.authorId === currentUser.id;
  const isClaimer = doubt.claimedBy === currentUser.id;
  const timeAgo = getTimeAgo(doubt.createdAt);

  // Top header: category & title
  detailCategory.textContent = doubt.category === 'academic' ? 'ACADEMIC' : 'NON-ACADEMIC';
  const doubtHeading = doubt.title || doubt.description;
  detailTitle.textContent = doubt.coCode ? `🐞 ${doubtHeading}` : doubtHeading;

  // 1. "WHY THIS IS A GOOD MATCH" Card
  const matchContainer = document.getElementById('detail-match-container') || detailPanel.querySelector('#detail-match-container');
  let matchExplanation = null;

  // Build percentage breakdown rows HTML
  function buildBreakdownHTML(exp) {
    const bd = exp.breakdown;
    const total = exp.percentage;
    const rows = [
      { icon: exp.reasons[0]?.icon || '🎯', label: exp.reasons[0]?.title || 'Skills',   pts: Math.round(bd.skillScore * 100) },
      { icon: exp.reasons[1]?.icon || '🎓', label: exp.reasons[1]?.title || 'Campus',   pts: Math.round(bd.campusScore * 100) },
      { icon: exp.reasons[2]?.icon || '📚', label: exp.reasons[2]?.title || 'Academic', pts: Math.round(bd.academicScore * 100) },
      { icon: exp.reasons[3]?.icon || '⚡', label: exp.reasons[3]?.title || 'Activity', pts: Math.round(bd.activityScore * 100) },
    ];
    return rows.map((row) => {
      const barWidth = Math.min(100, Math.round((row.pts / Math.max(total, 1)) * 100));
      return `
        <div class="match-bd__row">
          <span class="match-bd__icon">${row.icon}</span>
          <div class="match-bd__info">
            <div class="match-bd__top">
              <span class="match-bd__label">${escapeHtml(row.label)}</span>
              <span class="match-bd__pts">${row.pts}%</span>
            </div>
            <div class="match-bd__bar-wrap">
              <div class="match-bd__bar-fill" style="width:${barWidth}%"></div>
            </div>
          </div>
        </div>`;
    }).join('');
  }

  if (matchContainer) {
    if (!isAuthor) {
      // Helper's perspective: show algorithmic match breakdown
      matchExplanation = getMatchExplanation(doubt, currentUser, author);
      const badgeClass = matchExplanation.percentage >= 85
        ? 'match-card__label-badge--excellent'
        : (matchExplanation.percentage >= 70 ? 'match-card__label-badge--strong' : '');

      matchContainer.innerHTML = `
        <div class="match-card">
          <div class="match-card__header">
            <div class="match-card__score-wrap">
              <span class="match-card__percentage">${matchExplanation.percentage}%</span>
              <span class="match-card__match-tag">MATCH</span>
            </div>
            <span class="match-card__label-badge ${badgeClass}">${escapeHtml(matchExplanation.matchLabel)}</span>
          </div>
          <div class="match-card__bar-wrap">
            <div class="match-card__bar-fill" id="match-bar-fill"></div>
          </div>
          <div class="match-card__title">
            <span>📊</span> SCORE BREAKDOWN
          </div>
          <div class="match-bd">
            ${buildBreakdownHTML(matchExplanation)}
          </div>
        </div>
      `;
    } else if (isAuthor && claimer) {
      // Author's perspective when doubt is claimed: show helper's compatibility
      matchExplanation = getMatchExplanation(doubt, claimer, author);
      matchContainer.innerHTML = `
        <div class="match-card">
          <div class="match-card__header">
            <div class="match-card__score-wrap">
              <span class="match-card__percentage">${matchExplanation.percentage}%</span>
              <span class="match-card__match-tag">HELPER MATCH</span>
            </div>
            <span class="match-card__label-badge match-card__label-badge--excellent">${escapeHtml(matchExplanation.matchLabel)}</span>
          </div>
          <div class="match-card__bar-wrap">
            <div class="match-card__bar-fill" id="match-bar-fill"></div>
          </div>
          <div class="match-card__title">
            <span>📊</span> SCORE BREAKDOWN
          </div>
          <div class="match-bd">
            ${buildBreakdownHTML(matchExplanation)}
          </div>
        </div>
      `;
    } else {
      // The author's own open doubt needs no routing card.
      matchContainer.innerHTML = '';
    }

    // Animate progress bar fill
    if (matchExplanation) {
      const barFill = matchContainer.querySelector('#match-bar-fill');
      if (barFill) {
        barFill.style.width = '0%';
        requestAnimationFrame(() => {
          setTimeout(() => {
            barFill.style.width = `${matchExplanation.percentage}%`;
          }, 40);
        });
      }
    }
  }

  // 2. Tags Pills
  detailTags.innerHTML = (doubt.tags || [])
    .map((t) => `<span class="detail-panel__tag">${escapeHtml(t)}</span>`)
    .join('');

  // 3. Status & Urgency
  const urgencyLevel = getUrgencyLevel(typeof doubt.urgency === 'number' ? doubt.urgency : 37);

  const canClaim = doubt.status === 'open' && !isAuthor;
  const canResolve = doubt.status === 'claimed' && isAuthor;
  const canRate = doubt.status === 'resolved' && isAuthor && !doubt.ratingGiven;
  const canReopen = isAuthor && ['resolved', 'closed', 'expired'].includes(doubt.status);
  const canClose = isAuthor && ['open', 'claimed'].includes(doubt.status);
  const canEdit = isAuthor && doubt.status !== 'expired';
  const canDelete = isAuthor;
  const canRelease = isClaimer && doubt.status === 'claimed';

  // Author info
  let authorHtml = '';
  if (author) {
    authorHtml = `
      <div class="detail-panel__person">
        <div class="detail-panel__person-avatar">${escapeHtml(author.name.charAt(0).toUpperCase())}</div>
        <div class="detail-panel__person-info">
          <div class="detail-panel__person-name">${escapeHtml(author.name)}</div>
          <div class="detail-panel__person-sub">@${escapeHtml(author.username)} · ${escapeHtml(author.branch || '')} ${author.year ? '· ' + escapeHtml(author.year) + ' Year' : ''}</div>
        </div>
      </div>
    `;
  }

  // Claimer info
  let claimerHtml = '';
  if (claimer && doubt.claimedBy) {
    claimerHtml = `
      <div class="detail-panel__person">
        <div class="detail-panel__person-avatar detail-panel__person-avatar--helper">${escapeHtml(claimer.name.charAt(0).toUpperCase())}</div>
        <div class="detail-panel__person-info">
          <div class="detail-panel__person-name">${escapeHtml(claimer.name)}</div>
          <div class="detail-panel__person-sub">@${escapeHtml(claimer.username)} · ${escapeHtml(claimer.branch || '')}</div>
        </div>
      </div>
    `;
  }

  // Status badge
  let statusBadge = '';
  if (doubt.status === 'open') {
    statusBadge = '<span class="detail-panel__badge detail-panel__badge--open">OPEN</span>';
  } else if (doubt.status === 'claimed') {
    statusBadge = '<span class="detail-panel__badge detail-panel__badge--claimed">CLAIMED</span>';
  } else if (doubt.status === 'resolved') {
    statusBadge = '<span class="detail-panel__badge detail-panel__badge--resolved">RESOLVED</span>';
  } else if (doubt.status === 'closed') {
    statusBadge = '<span class="detail-panel__badge detail-panel__badge--claimed">CLOSED</span>';
  } else if (doubt.status === 'expired') {
    statusBadge = '<span class="detail-panel__badge detail-panel__badge--claimed">EXPIRED</span>';
  }

  // Rating display
  let ratingHtml = '';
  if (doubt.status === 'resolved' && doubt.ratingGiven) {
    const stars = Array.from({ length: 5 }, (_, i) =>
      i < doubt.ratingGiven ? '★' : '☆'
    ).join('');
    ratingHtml = `<div class="detail-panel__rating-display">Rating: <span class="detail-panel__stars">${stars}</span></div>`;
  }

  // Rating form (for author after resolve)
  let ratingFormHtml = '';
  if (canRate) {
    ratingFormHtml = `
      <div class="detail-panel__rating-form" id="rating-form">
        <div class="detail-panel__rating-label">Rate this helper:</div>
        <div class="detail-panel__rating-stars" id="rating-stars">
          <button class="rating-star" data-rating="1">★</button>
          <button class="rating-star" data-rating="2">★</button>
          <button class="rating-star" data-rating="3">★</button>
          <button class="rating-star" data-rating="4">★</button>
          <button class="rating-star" data-rating="5">★</button>
        </div>
      </div>
    `;
  }

  // Actions: one main action inline, secondary ones behind the ⟮⋯⟯ menu.
  let primaryActions = '';
  if (canClaim) {
    primaryActions += `<button class="detail-panel__btn detail-panel__btn--claim" id="detail-claim">Claim doubt</button>`;
  } else if (canResolve) {
    primaryActions += `<button class="detail-panel__btn detail-panel__btn--resolve" id="detail-resolve">Mark resolved</button>`;
  }
  if (canRelease) {
    primaryActions += `<button class="detail-panel__btn detail-panel__btn--release" id="detail-release">Cancel claim</button>`;
  }
  if (canReopen) {
    primaryActions += `<button class="detail-panel__btn detail-panel__btn--reopen" id="detail-reopen">Reopen</button>`;
  }

  let menuItems = '';
  if (canEdit) {
    menuItems += `<button type="button" class="detail-menu__item" id="detail-edit" role="menuitem">Edit doubt</button>`;
  }
  if (canClose) {
    menuItems += `<button type="button" class="detail-menu__item detail-menu__item--warn" id="detail-close-doubt" role="menuitem">Found the answer elsewhere</button>`;
  }
  if (canDelete) {
    menuItems += `<button type="button" class="detail-menu__item detail-menu__item--danger" id="detail-delete" role="menuitem">Delete doubt</button>`;
  }

  const actionsHtml = `
    <div class="detail-panel__actions detail-panel__actions--compact">
      ${primaryActions}
      ${menuItems ? `
        <div class="detail-menu" id="detail-menu">
          <button type="button" class="detail-menu__trigger" id="detail-menu-trigger" aria-haspopup="menu" aria-expanded="false" aria-label="More doubt actions" title="More actions">
            <span></span><span></span><span></span>
          </button>
          <div class="detail-menu__list" id="detail-menu-list" role="menu" hidden>${menuItems}</div>
        </div>
      ` : ''}
      <button type="button" class="detail-panel__btn detail-panel__btn--dismiss detail-panel__btn--icon" id="detail-dismiss" aria-label="Close panel" title="Close panel">✕</button>
    </div>
  `;

  // Dynamic body container
  const dynamicBody = document.getElementById('detail-dynamic-body') || detailPanel.querySelector('#detail-dynamic-body');
  if (dynamicBody) {
    dynamicBody.innerHTML = `
      <div class="detail-panel__section">
        <div class="detail-panel__section-label">STATUS & POSTED BY</div>
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px;">
          ${authorHtml}
          ${statusBadge}
        </div>
      </div>

      ${claimerHtml ? `
        <div class="detail-panel__section">
          <div class="detail-panel__section-label">CLAIMED BY</div>
          ${claimerHtml}
        </div>
      ` : ''}

      <div class="detail-panel__section">
        <div class="detail-panel__section-label">URGENCY</div>
        <div class="urgency-meter urgency-meter--${urgencyLevel.cssClass}">
          <div class="urgency-meter__top">
            <span class="urgency-meter__badge urgency-meter__badge--${urgencyLevel.cssClass}">
              ${urgencyLevel.icon} ${urgencyLevel.label.toUpperCase()}
            </span>
            <span style="font-size: 0.72rem; color: #8a99ad;">Posted ${timeAgo}</span>
          </div>
          <div class="urgency-meter__label">${escapeHtml(urgencyLevel.tagline)}</div>
          <div class="urgency-meter__bar-wrap">
            <div class="urgency-meter__bar-fill urgency-meter__bar-fill--${urgencyLevel.cssClass}" style="width: ${urgencyLevel.barPct}%"></div>
          </div>
          <div class="urgency-meter__impact">${escapeHtml(urgencyLevel.impact)}</div>
        </div>
      </div>

      ${doubt.description && doubt.description !== doubtHeading ? `
        <div class="detail-panel__section">
          <div class="detail-panel__section-label">DESCRIPTION</div>
          <p class="detail-panel__text">${escapeHtml(doubt.description)}</p>
        </div>
      ` : ''}

      ${doubt.closedReason ? `
        <div class="detail-panel__section">
          <div class="detail-panel__section-label">CLOSED NOTE</div>
          <p class="detail-panel__text">${escapeHtml(doubt.closedReason)}</p>
        </div>
      ` : ''}

      ${ratingHtml ? `<div class="detail-panel__section">${ratingHtml}</div>` : ''}
      ${ratingFormHtml ? `<div class="detail-panel__section">${ratingFormHtml}</div>` : ''}

      ${canEdit ? `
        <div class="detail-panel__edit" id="detail-edit-form" style="display:none">
          <label class="detail-panel__edit-label" for="detail-edit-title">Title</label>
          <input class="modal__input" id="detail-edit-title" maxlength="180" value="${escapeAttr(doubtHeading)}">
          <label class="detail-panel__edit-label" for="detail-edit-description">Description</label>
          <textarea class="modal__textarea" id="detail-edit-description" rows="4">${escapeHtml(doubt.description || '')}</textarea>
          <label class="detail-panel__edit-label" for="detail-edit-course">Course / context</label>
          <input class="modal__input" id="detail-edit-course" maxlength="120" value="${escapeAttr(doubt.courseContext || '')}">
          <div class="detail-panel__actions detail-panel__actions--tight">
            <button class="detail-panel__btn detail-panel__btn--resolve" id="detail-edit-save">Save changes</button>
            <button class="detail-panel__btn detail-panel__btn--dismiss" id="detail-edit-cancel">Cancel</button>
          </div>
        </div>
      ` : ''}

      <div class="detail-panel__actions">
        ${actionsHtml}
      </div>

      <div class="detail-panel__section" style="margin-top: var(--space-4);">
        <div class="detail-panel__section-label">REPLIES</div>
        <div class="reply-thread" id="reply-thread"></div>
        <div class="reply-input-wrap">
          <textarea class="reply-input" id="reply-input" placeholder="Write a reply..." rows="2"></textarea>
          <button class="reply-submit" id="reply-submit">Reply</button>
        </div>
      </div>

      <!-- React workspace: media, co-code flag, live session request, code answers -->
      <div data-react-slot="doubt-workspace" data-doubt-id="${escapeHtml(doubt.id)}"></div>
    `;

    // Wire action buttons
    const newClaimBtn = dynamicBody.querySelector('#detail-claim');
    const newResolveBtn = dynamicBody.querySelector('#detail-resolve');
    const newDismissBtn = dynamicBody.querySelector('#detail-dismiss');
    const newReleaseBtn = dynamicBody.querySelector('#detail-release');
    const newReopenBtn = dynamicBody.querySelector('#detail-reopen');
    const newEditBtn = dynamicBody.querySelector('#detail-edit');
    const newCloseDoubtBtn = dynamicBody.querySelector('#detail-close-doubt');
    const newDeleteBtn = dynamicBody.querySelector('#detail-delete');
    const editForm = dynamicBody.querySelector('#detail-edit-form');
    const editSaveBtn = dynamicBody.querySelector('#detail-edit-save');
    const editCancelBtn = dynamicBody.querySelector('#detail-edit-cancel');
    const ratingStars = dynamicBody.querySelector('#rating-stars');

    if (newClaimBtn) {
      newClaimBtn.addEventListener('click', () => handleClaim(doubtId));
    }
    if (newResolveBtn) {
      newResolveBtn.addEventListener('click', () => handleResolve(doubtId));
    }
    if (newDismissBtn) {
      newDismissBtn.addEventListener('click', hideDoubtDetail);
    }
    if (newReleaseBtn) {
      newReleaseBtn.addEventListener('click', () => handleReleaseClaim(doubtId));
    }
    if (newReopenBtn) {
      newReopenBtn.addEventListener('click', () => handleReopenDoubt(doubtId));
    }
    if (newCloseDoubtBtn) {
      newCloseDoubtBtn.addEventListener('click', () => handleCloseDoubt(doubtId));
    }
    if (newDeleteBtn) {
      newDeleteBtn.addEventListener('click', () => handleDeleteDoubt(doubtId));
    }
    if (newEditBtn && editForm) {
      newEditBtn.addEventListener('click', () => {
        editForm.style.display = editForm.style.display === 'none' ? 'flex' : 'none';
      });
    }
    if (editSaveBtn) {
      editSaveBtn.addEventListener('click', () => handleEditDoubt(doubtId, dynamicBody));
    }
    if (editCancelBtn && editForm) {
      editCancelBtn.addEventListener('click', () => { editForm.style.display = 'none'; });
    }

    // Compact actions menu: only one dropdown is open at a time.
    const menuTrigger = dynamicBody.querySelector('#detail-menu-trigger');
    const menuList = dynamicBody.querySelector('#detail-menu-list');
    if (menuTrigger && menuList) {
      const closeMenu = () => {
        menuList.hidden = true;
        menuTrigger.setAttribute('aria-expanded', 'false');
      };

      menuTrigger.addEventListener('click', (event) => {
        event.stopPropagation();
        const willOpen = menuList.hidden;
        closeAllActionMenus();
        menuList.hidden = !willOpen;
        menuTrigger.setAttribute('aria-expanded', String(willOpen));
      });

      menuList.querySelectorAll('.detail-menu__item').forEach((item) => {
        item.addEventListener('click', closeMenu);
      });
    }
    if (ratingStars) {
      ratingStars.querySelectorAll('.rating-star').forEach((star) => {
        star.addEventListener('click', () => {
          const rating = parseInt(star.dataset.rating, 10);
          handleRate(doubtId, rating);
        });
      });
    }

    // Wire reply input
    const replyInput = dynamicBody.querySelector('#reply-input');
    const replySubmit = dynamicBody.querySelector('#reply-submit');
    const replyThread = dynamicBody.querySelector('#reply-thread');

    if (replySubmit && replyInput && replyThread) {
      replySubmit.addEventListener('click', () => handlePostReply(doubtId, replyInput, replyThread));
      replyInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          handlePostReply(doubtId, replyInput, replyThread);
        }
      });
      renderReplies(doubtId, replyThread);
    }
  }

  detailPanel.classList.add('detail-panel--open');
}

function hideDoubtDetail() {
  detailPanel.classList.remove('detail-panel--open');
  closeAllActionMenus();
}

function closeAllActionMenus() {
  document.querySelectorAll('.detail-menu__list').forEach((list) => {
    list.hidden = true;
    const trigger = list.parentElement?.querySelector('.detail-menu__trigger');
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
  });
}

async function handleClaim(doubtId) {
  try {
    await api.claimDoubt(doubtId);
  } catch (error) {
    console.error(error);
    window.alert(error.message);
    return;
  }
  store.updateDoubt(doubtId, {
    status: 'claimed',
    claimedBy: currentUser.id,
    claimedAt: Date.now(),
  });

  // Record claim contribution event (+5 points)
  recordContributionEvent({
    userId: currentUser.id,
    action: 'claim',
    doubtId,
  });

  // Notify the author
  const doubt = store.getDoubtById(doubtId);
  if (doubt) {
    const notif = createNotification({
      type: 'claim',
      fromUserId: currentUser.id,
      doubtId,
      message: `${currentUser.name} claimed your doubt: "${doubt.description.slice(0, 40)}..."`,
    });
    store.addNotification(doubt.authorId, notif);
  }

  hideDoubtDetail();
  renderMyDoubts();
  refreshBubbles();
  updateNotifBadge();
}

async function handleResolve(doubtId) {
  try {
    await api.resolveDoubt(doubtId);
  } catch (error) {
    console.error(error);
    window.alert(error.message);
    return;
  }
  const doubt = store.getDoubtById(doubtId);
  if (!doubt) return;

  store.updateDoubt(doubtId, {
    status: 'resolved',
    resolvedAt: Date.now(),
  });

  // The author closes the doubt, but reputation and the contribution event
  // credit the helper who actually answered it (doubt.claimedBy)
  if (doubt.claimedBy) {
    recordContributionEvent({
      userId: doubt.claimedBy,
      action: 'resolve',
      doubtId,
    });

    // Notify the helper that their answer was accepted
    const notif = createNotification({
      type: 'resolve',
      fromUserId: currentUser.id,
      doubtId,
      message: `${currentUser.name} accepted your help and resolved: "${doubt.description.slice(0, 40)}..."`,
    });
    store.addNotification(doubt.claimedBy, notif);
  }

  hideDoubtDetail();
  renderMyDoubts();
  refreshBubbles();
  updateNotifBadge();
}

async function handleRate(doubtId, rating) {
  const doubt = store.getDoubtById(doubtId);
  if (!doubt || !doubt.claimedBy) return;
  try { await api.rateHelper(doubtId, rating); } catch (error) { window.alert(error.message); return; }

  store.updateDoubt(doubtId, {
    ratingGiven: rating,
    ratingTimestamp: Date.now(),
  });

  // Record rating contribution event for the helper
  recordContributionEvent({
    userId: doubt.claimedBy,
    action: `rate_${rating}`,
    doubtId,
    rating,
  });

  // Add rating to helper's history
  const helper = store.getUserById(doubt.claimedBy);
  if (helper) {
    const history = helper.ratingHistory || [];
    history.push({ doubtId, rating, timestamp: Date.now() });
    store.updateUser(doubt.claimedBy, { ratingHistory: history });
  }

  // Notify the helper
  const notif = createNotification({
    type: 'rate',
    fromUserId: currentUser.id,
    doubtId,
    message: `${currentUser.name} gave you ${rating}★ for helping with: "${doubt.description.slice(0, 40)}..."`,
  });
  store.addNotification(doubt.claimedBy, notif);

  hideDoubtDetail();
  renderMyDoubts();
  refreshBubbles();
  updateNotifBadge();
}

// ═══════════════════════════════════════════════════════════════
// ── Doubt lifecycle: delete, reopen, close, cancel claim, edit ──

async function handleDeleteDoubt(doubtId) {
  if (!window.confirm('Delete this doubt and all of its replies? This cannot be undone.')) return;

  try {
    await api.deleteDoubt(doubtId);
  } catch (error) {
    window.alert(error.message);
    return;
  }

  store.removeDoubt(doubtId);
  hideDoubtDetail();
  renderMyDoubts();
  refreshBubbles();
  updateNotifBadge();
}

async function handleReopenDoubt(doubtId) {
  try {
    await api.reopenDoubt(doubtId);
  } catch (error) {
    window.alert(error.message);
    return;
  }

  store.updateDoubt(doubtId, {
    status: 'open',
    claimedBy: null,
    claimedAt: null,
    resolvedAt: null,
    closedAt: null,
    closedReason: '',
    expiredAt: null,
    reopenedAt: Date.now(),
  });

  await syncDoubts();
  showDoubtDetail(doubtId);
  updateNotifBadge();
}

async function handleCloseDoubt(doubtId) {
  const reason = window.prompt(
    'Close this doubt because you found the answer elsewhere?\n\nOptional note for the helpers:',
    ''
  );
  if (reason === null) return;

  try {
    await api.closeDoubt(doubtId, reason.trim());
  } catch (error) {
    window.alert(error.message);
    return;
  }

  store.updateDoubt(doubtId, {
    status: 'closed',
    claimedBy: null,
    claimedAt: null,
    closedAt: Date.now(),
    closedReason: reason.trim(),
  });

  await syncDoubts();
  showDoubtDetail(doubtId);
  updateNotifBadge();
}

async function handleReleaseClaim(doubtId) {
  if (!window.confirm('Cancel your claim? The doubt goes back to the pool and the claim points are returned.')) return;

  try {
    await api.releaseDoubt(doubtId);
  } catch (error) {
    window.alert(error.message);
    return;
  }

  store.updateDoubt(doubtId, { status: 'open', claimedBy: null, claimedAt: null });
  await syncDoubts();
  showDoubtDetail(doubtId);
  updateNotifBadge();
}

async function handleEditDoubt(doubtId, container) {
  const titleInput = container.querySelector('#detail-edit-title');
  const descriptionInput = container.querySelector('#detail-edit-description');
  const courseInput = container.querySelector('#detail-edit-course');

  const title = (titleInput ? titleInput.value : '').trim();
  const description = (descriptionInput ? descriptionInput.value : '').trim();
  const courseContext = (courseInput ? courseInput.value : '').trim();

  if (title.length < 5) {
    window.alert('Title must be at least 5 characters.');
    return;
  }
  if (description.length < 10) {
    window.alert('Description must be at least 10 characters.');
    return;
  }

  try {
    await api.updateDoubt(doubtId, { title, description, course: courseContext });
  } catch (error) {
    window.alert(error.message);
    return;
  }

  store.updateDoubt(doubtId, { title, description, courseContext });
  await syncDoubts();
  showDoubtDetail(doubtId);
}

// REPLY SYSTEM
// ═══════════════════════════════════════════════════════════════

function renderReplies(doubtId, containerEl) {
  const replies = store.getRepliesByDoubt(doubtId);
  const doubt = store.getDoubtById(doubtId);
  if (!doubt || !containerEl) return;
  const isAuthor = doubt.authorId === currentUser.id;
  const isResolved = doubt.status === 'resolved';
  if (replies.length === 0) {
    containerEl.innerHTML = '<div class="reply-empty">No replies yet. Be the first to help!</div>';
    return;
  }
  const authorMap = {};
  replies.forEach((reply) => {
    if (!authorMap[reply.authorId]) authorMap[reply.authorId] = [];
    authorMap[reply.authorId].push(reply);
  });
  const grouped = [];
  Object.keys(authorMap).forEach((authorId) => {
    const authorReplies = authorMap[authorId].sort((a, b) => a.createdAt - b.createdAt);
    grouped.push({ authorId, mainReply: authorReplies[0], followUps: authorReplies.slice(1) });
  });
  let groupIdx = 0;

  function buildVotes(r) {
    const lc = (r.likes || []).length;
    const dc = (r.dislikes || []).length;
    const dl = (r.likes || []).includes(currentUser.id);
    const dd = (r.dislikes || []).includes(currentUser.id);
    return '<div class="reply-card__votes">'
      + '<button class="reply-card__vote-btn' + (dl ? ' reply-card__vote-btn--active' : '') + '" data-action="like" data-reply-id="' + r.id + '" title="Helpful">'
      + '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3H14z"/><path d="M7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/></svg>'
      + '<span>' + lc + '</span></button>'
      + '<button class="reply-card__vote-btn' + (dd ? ' reply-card__vote-btn--active-down' : '') + '" data-action="dislike" data-reply-id="' + r.id + '" title="Not helpful">'
      + '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3H10z"/><path d="M17 2h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17"/></svg>'
      + '<span>' + dc + '</span></button></div>';
  }

  function buildActionRow(r, canMarkBest) {
    return buildVotes(r)
      + '<button class="reply-card__reply-btn" data-reply-to="' + r.id + '">Reply</button>'
      + (canMarkBest ? '<button class="reply-card__best-btn" data-action="best" data-reply-id="' + r.id + '">Mark as Best Answer</button>' : '');
  }

  function buildInlineReplyInput(pid) {
    return '<div class="reply-card__inline-reply" id="inline-reply-' + pid + '" style="display:none">'
      + '<input class="reply-card__inline-input" type="text" placeholder="Write a reply..." data-parent="' + pid + '" />'
      + '<button class="reply-card__inline-submit" data-parent="' + pid + '">Reply</button>'
      + '</div>';
  }

  containerEl.innerHTML = grouped.map((group) => {
    const author = store.getUserById(group.authorId);
    if (!author) return '';
    const r = group.mainReply;
    const bestClass = r.isBestAnswer ? ' reply-card--best' : '';
    const bestBadge = r.isBestAnswer ? '<span class="reply-card__best-badge">✓ BEST ANSWER</span>' : '';
    const canMarkBest = isAuthor && !isResolved && !r.isBestAnswer && r.authorId !== currentUser.id;
    const timeAgo = getTimeAgo(r.createdAt);
    const fuCount = group.followUps.length;
    const gid = 'group-' + (groupIdx++);

    const followUpsHtml = group.followUps.map((fu) => {
      const fc = fu.isBestAnswer ? ' reply-card--best' : '';
      const fb = fu.isBestAnswer ? '<span class="reply-card__best-badge">✓ BEST ANSWER</span>' : '';
      const fm = isAuthor && !isResolved && !fu.isBestAnswer && fu.authorId !== currentUser.id;
      return '<div class="reply-card reply-card--followup' + fc + '" data-reply-id="' + fu.id + '">'
        + '<div class="reply-card__header"><div class="reply-card__author">'
        + '<span class="reply-card__name">' + escapeHtml(author.name) + '</span>'
        + '<span class="reply-card__username">@' + escapeHtml(author.username) + '</span>'
        + '</div><div class="reply-card__meta">' + fb
        + '<span class="reply-card__time">' + getTimeAgo(fu.createdAt) + '</span></div></div>'
        + '<div class="reply-card__text">' + escapeHtml(fu.text) + '</div>'
        + '<div class="reply-card__footer">' + buildActionRow(fu, fm) + '</div>'
        + buildInlineReplyInput(fu.id) + '</div>';
    }).join('');

    let toggleHtml = '';
    if (fuCount > 0) {
      toggleHtml = '<div class="reply-group__toggle" data-target="' + gid + '">'
        + '<svg class="reply-group__toggle-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>'
        + '<span>' + fuCount + ' ' + (fuCount === 1 ? 'reply' : 'replies') + '</span></div>';
    }

    return '<div class="reply-group">'
      + '<div class="reply-card' + bestClass + '" data-reply-id="' + r.id + '">'
      + '<div class="reply-card__header"><div class="reply-card__author">'
      + '<div class="reply-card__avatar">' + escapeHtml(author.name.charAt(0).toUpperCase()) + '</div>'
      + '<div class="reply-card__author-info">'
      + '<span class="reply-card__name">' + escapeHtml(author.name) + '</span>'
      + '<span class="reply-card__username">@' + escapeHtml(author.username) + '</span>'
      + '</div></div><div class="reply-card__meta">' + bestBadge
      + '<span class="reply-card__time">' + timeAgo + '</span></div></div>'
      + '<div class="reply-card__text">' + escapeHtml(r.text) + '</div>'
      + '<div class="reply-card__footer">' + buildActionRow(r, canMarkBest) + '</div>'
      + buildInlineReplyInput(r.id) + '</div>'
      + toggleHtml
      + (followUpsHtml ? '<div class="reply-group__followups" id="' + gid + '">' + followUpsHtml + '</div>' : '')
      + '</div>';
  }).join('');

  // Wire vote buttons
  containerEl.querySelectorAll('.reply-card__vote-btn').forEach((btn) => {
    btn.addEventListener('click', () => handleReplyVote(btn.dataset.replyId, btn.dataset.action, doubtId, containerEl));
  });
  // Wire best answer buttons
  containerEl.querySelectorAll('.reply-card__best-btn').forEach((btn) => {
    btn.addEventListener('click', () => handleMarkBestAnswer(btn.dataset.replyId, doubtId, containerEl));
  });
  // Wire toggle buttons
  containerEl.querySelectorAll('.reply-group__toggle').forEach((toggle) => {
    toggle.addEventListener('click', () => {
      const target = document.getElementById(toggle.dataset.target);
      if (!target) return;
      const isHidden = target.style.display === 'none';
      target.style.display = isHidden ? '' : 'none';
      toggle.classList.toggle('reply-group__toggle--open', isHidden);
    });
  });
  // Wire Reply buttons
  containerEl.querySelectorAll('.reply-card__reply-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const replyId = btn.dataset.replyTo;
      const input = containerEl.querySelector('#inline-reply-' + replyId);
      if (!input) return;
      containerEl.querySelectorAll('.reply-card__inline-reply').forEach((el) => {
        if (el.id !== 'inline-reply-' + replyId) el.style.display = 'none';
      });
      const isVisible = input.style.display !== 'none';
      input.style.display = isVisible ? 'none' : 'flex';
      if (!isVisible) input.querySelector('input').focus();
    });
  });
  // Wire inline reply submit
  containerEl.querySelectorAll('.reply-card__inline-submit').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pid = btn.dataset.parent;
      const inp = containerEl.querySelector('.reply-card__inline-input[data-parent="' + pid + '"]');
      if (!inp || !inp.value.trim()) return;
      handlePostReply(doubtId, inp, containerEl, inp.value.trim());
    });
  });
  // Wire inline reply enter key
  containerEl.querySelectorAll('.reply-card__inline-input').forEach((inp) => {
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        const btn = containerEl.querySelector('.reply-card__inline-submit[data-parent="' + inp.dataset.parent + '"]');
        if (btn) btn.click();
      }
    });
  });
}

async function handleReplyVote(replyId, action, doubtId, containerEl) {
  let remote;
  try {
    const result = await api.voteReply(replyId, action);
    remote = result.reply;
  } catch (error) {
    window.alert(error.message);
    return;
  }
  const cached = store.getReplies().find((item) => String(item.id) === String(replyId));
  if (cached) {
    store.updateReply(replyId, {
      likes: (remote.likes || []).map((id) => String(id._id || id)),
      dislikes: (remote.dislikes || []).map((id) => String(id._id || id))
    });
  }
  const reply = store.getReplies().find((item) => String(item.id) === String(replyId)) || cached;
  if (!reply) { renderReplies(doubtId, containerEl); return; }

  if (action === 'like') {
    if (reply.likes.includes(currentUser.id)) {
      // Just liked -> +2 points
      recordContributionEvent({
        userId: reply.authorId,
        action: 'reply_liked',
        doubtId,
        replyId,
      });

      // Notify reply author
      const doubt = store.getDoubtById(doubtId);
      const notif = createNotification({
        type: 'like',
        fromUserId: currentUser.id,
        doubtId,
        message: `${currentUser.name} liked your reply on: "${doubt ? doubt.description.slice(0, 30) : ''}..."`,
      });
      store.addNotification(reply.authorId, notif);
    } else {
      // Unliked -> -1 or undo (+2 reverted by -1 / penalty)
      recordContributionEvent({
        userId: reply.authorId,
        action: 'reply_disliked',
        doubtId,
        replyId,
      });
    }
  } else if (action === 'dislike') {
    if (reply.dislikes.includes(currentUser.id)) {
      recordContributionEvent({
        userId: reply.authorId,
        action: 'reply_disliked',
        doubtId,
        replyId,
      });
    } else {
      recordContributionEvent({
        userId: reply.authorId,
        action: 'reply_liked',
        doubtId,
        replyId,
      });
    }
  }

  updateNotifBadge();
  renderReplies(doubtId, containerEl);
}

async function handleMarkBestAnswer(replyId, doubtId, containerEl) {
  try { await api.markBestAnswer(replyId); } catch (error) { window.alert(error.message); return; }
  store.markBestAnswer(replyId, doubtId);
  store.updateDoubt(doubtId, {
    status: 'resolved',
    resolvedAt: Date.now(),
  });

  // Record best answer event (+15 points)
  const reply = store.getReplies().find((r) => r.id === replyId);
  if (reply) {
    recordContributionEvent({
      userId: reply.authorId,
      action: 'best_answer',
      doubtId,
      replyId,
    });

    // Notify the helper
    const doubt = store.getDoubtById(doubtId);
    const notif = createNotification({
      type: 'best_answer',
      fromUserId: currentUser.id,
      doubtId,
      message: `${currentUser.name} marked your reply as the best answer on: "${doubt ? doubt.description.slice(0, 30) : ''}..."`,
    });
    store.addNotification(reply.authorId, notif);
  }

  updateNotifBadge();
  renderMyDoubts();
  refreshBubbles();
  // Re-show detail with updated status
  showDoubtDetail(doubtId);
}

async function handlePostReply(doubtId, textInput, containerEl) {
  const text = textInput.value.trim();
  const validation = validateReply({ text });
  if (!validation.valid) return;

  const reply = createReply({
    authorId: currentUser.id,
    doubtId,
    text,
  });

  try {
    const remote = await api.addReply(doubtId, text);
    if (remote.reply && (remote.reply.id || remote.reply._id)) reply.id = remote.reply.id || remote.reply._id;
  } catch (error) {
    window.alert(error.message);
    return;
  }
  store.addReply(reply);
  textInput.value = '';

  // Notify the doubt author
  const doubt = store.getDoubtById(doubtId);
  if (doubt && doubt.authorId !== currentUser.id) {
    const notif = createNotification({
      type: 'reply',
      fromUserId: currentUser.id,
      doubtId,
      message: `${currentUser.name} replied to your doubt: "${doubt.description.slice(0, 30)}..."`,
    });
    store.addNotification(doubt.authorId, notif);
    updateNotifBadge();
  }

  renderReplies(doubtId, containerEl);
}

// ═══════════════════════════════════════════════════════════════
// DOUBT CREATION MODAL
// ═══════════════════════════════════════════════════════════════

function openModal() {
  // Force reflow then add open class for animation
  modalOverlay.classList.add('modal-overlay--open');
  // React extras (co-code toggle, attachments) reset themselves on this event.
  document.dispatchEvent(new CustomEvent('studnt:modal-open'));
  modalErrors.innerHTML = '';
  selectedTags = [];
  selectedCategory = 'academic';
  renderModalTags();
  updateCategoryTabs();
  modalDescription.value = '';
  modalCourse.value = '';
  if (modalTitle) modalTitle.value = '';
  if (modalSimilar) modalSimilar.innerHTML = '';
  modalUrgency.value = 37;
  // Reset picker to Normal
  if (urgencyPickerEl) {
    urgencyPickerEl.querySelectorAll('.urgency-picker__card').forEach((c) => {
      c.classList.toggle('urgency-picker__card--active', c.dataset.level === 'normal');
    });
  }
}

function closeModal() {
  modalOverlay.classList.remove('modal-overlay--open');
  modalOverlay.classList.add('modal-overlay--exit');
  setTimeout(() => {
    modalOverlay.classList.remove('modal-overlay--exit');
  }, 280);
}

function renderModalTags() {
  const tags = selectedCategory === 'academic' ? ACADEMIC_SKILLS : NONACADEMIC_CATEGORIES;
  modalTags.innerHTML = tags.map((tag) => {
    const isSelected = selectedTags.includes(tag);
    return `<button class="modal__tag ${isSelected ? 'modal__tag--selected' : ''}" data-tag="${tag}">${tag}</button>`;
  }).join('');

  modalTags.querySelectorAll('.modal__tag').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tag = btn.dataset.tag;
      if (selectedTags.includes(tag)) {
        selectedTags = selectedTags.filter((t) => t !== tag);
        btn.classList.remove('modal__tag--selected');
      } else {
        selectedTags.push(tag);
        btn.classList.add('modal__tag--selected');
      }
      // Tags are half of the duplicate signal, so re-check when they change.
      scheduleSimilarCheck();
    });
  });
}

function updateCategoryTabs() {
  categoryTabs.forEach((tab) => {
    tab.classList.remove('modal__category-tab--active');
    if (tab.dataset.category === selectedCategory) {
      tab.classList.add('modal__category-tab--active');
    }
  });
}

async function handleSubmit() {
  const title = (modalTitle ? modalTitle.value : '').trim();
  const description = modalDescription.value.trim();
  const courseContext = modalCourse.value.trim();
  const urgency = parseInt(modalUrgency.value, 10);

  const extras = window.__STUDNT_DRAFT__ || {};

  const doubtData = {
    authorId: currentUser.id,
    title,
    category: selectedCategory,
    tags: selectedTags,
    courseContext,
    description,
    urgency,
    coCode: Boolean(extras.coCode),
  };

  const validation = validateDoubt(doubtData);
  if (title.length < 5) {
    validation.errors.unshift('Title must be at least 5 characters.');
    validation.valid = false;
  }

  if (!validation.valid) {
    modalErrors.innerHTML = validation.errors
      .map((e) => `<p class="modal__error">${e}</p>`)
      .join('');
    return;
  }

  const doubt = createDoubt(doubtData);
  doubt.title = title;
  try {
    const response = await api.createDoubt({
      title: title.slice(0, 180),
      description,
      course: courseContext,
      category: selectedCategory,
      tags: selectedTags,
      urgency: urgency >= 75 ? 'critical' : urgency >= 50 ? 'high' : urgency >= 25 ? 'medium' : 'low',
      coCode: Boolean(extras.coCode),
      attachmentIds: Array.isArray(extras.attachmentIds) ? extras.attachmentIds : []
    });
    const saved = response.doubt;
    doubt.id = saved.id || saved._id;
    doubt.status = saved.status || 'open';
    doubt.createdAt = new Date(saved.createdAt).getTime();
    doubt.coCode = Boolean(extras.coCode);
    doubt.title = saved.title || title;
    store.addDoubt(doubt);
    extras.reset?.();
  } catch (error) {
    modalErrors.innerHTML = '';
    const p = document.createElement('p');
    p.className = 'modal__error';
    p.textContent = error.message;
    modalErrors.appendChild(p);
    return;
  }

  closeModal();
  renderMyDoubts();
  refreshBubbles();
}

function initModal() {
  postDoubtBtn.addEventListener('click', openModal);
  modalClose.addEventListener('click', closeModal);
  modalCancel.addEventListener('click', closeModal);
  modalSubmit.addEventListener('click', handleSubmit);

  categoryTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      selectedCategory = tab.dataset.category;
      selectedTags = [];
      updateCategoryTabs();
      renderModalTags();
    });
  });

  // Wire urgency picker cards
  if (urgencyPickerEl) {
    urgencyPickerEl.querySelectorAll('.urgency-picker__card').forEach((card) => {
      card.addEventListener('click', () => {
        urgencyPickerEl.querySelectorAll('.urgency-picker__card').forEach((c) =>
          c.classList.remove('urgency-picker__card--active')
        );
        card.classList.add('urgency-picker__card--active');
        modalUrgency.value = card.dataset.value;
      });
    });
  }

  modalOverlay.addEventListener('click', (e) => {
    if (e.target === modalOverlay) closeModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalOverlay.classList.contains('modal-overlay--open')) {
      closeModal();
    }
  });
}

// ═══════════════════════════════════════════════════════════════
// UTILITIES
// ═══════════════════════════════════════════════════════════════

function getTimeAgo(timestamp) {
  const diff = Date.now() - timestamp;
  const secs = Math.floor(diff / 1000);
  if (secs < 60) return 'just now';
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}



function escapeAttr(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ═══════════════════════════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════════════════════════

function renderSidebarAvatar() {
  const avatarEl = document.getElementById('sidebar-avatar');
  const letterEl = document.getElementById('sidebar-avatar-letter');
  if (currentUser && avatarEl) {
    if (currentUser.avatar) {
      avatarEl.style.backgroundImage = `url(${currentUser.avatar})`;
      avatarEl.style.backgroundSize = 'cover';
      if (letterEl) letterEl.style.display = 'none';
    } else if (letterEl) {
      letterEl.textContent = currentUser.name.charAt(0).toUpperCase();
    }
    avatarEl.addEventListener('click', () => { window.location.href = 'profile.html'; });
  }
}

function initBubblePoolCanvas() {
  const canvasEl = document.getElementById('bubble-pool-canvas');
  if (!canvasEl) return;

  initBubblePool(canvasEl, (doubtId) => {
    showDoubtDetail(doubtId);
  });

  refreshBubbles();
}

function refreshBubbles() {
  renderPool();
}

// ── Smart doubt search ──
// Search matches titles, descriptions, tags, course, category and author — not
// just exact tag text — and understands plurals plus closely related topic words.
const SEARCH_RELATED_TERMS = {
  tree: ['tree', 'bst', 'binary', 'traversal', 'heap'],
  bst: ['bst', 'tree', 'binary', 'traversal'],
  graph: ['graph', 'bfs', 'dfs', 'dijkstra', 'topological', 'shortest'],
  list: ['list', 'linked', 'node'],
  linked: ['linked', 'list', 'node'],
  array: ['array', 'subarray', 'prefix'],
  sort: ['sort', 'sorting', 'merge', 'quick', 'bubble', 'insertion', 'heap'],
  sorting: ['sort', 'sorting', 'merge', 'quick', 'bubble', 'insertion', 'heap'],
  recursion: ['recursion', 'recursive', 'backtracking', 'dp', 'stack'],
  recursive: ['recursion', 'recursive', 'backtracking', 'dp'],
  dp: ['dp', 'dynamic', 'memo', 'tabulation', 'knapsack', 'subsequence'],
  dynamic: ['dynamic', 'dp', 'programming', 'memo', 'knapsack'],
  string: ['string', 'substring', 'subsequence', 'palindrome', 'kmp'],
  stack: ['stack', 'queue', 'deque', 'monotonic'],
  queue: ['queue', 'deque', 'stack'],
  hash: ['hash', 'hashing', 'map', 'set', 'dictionary'],
  sql: ['sql', 'database', 'dbms', 'query', 'join', 'normalization'],
  dbms: ['dbms', 'database', 'sql', 'transaction', 'normalization'],
  database: ['database', 'dbms', 'sql', 'query'],
  oop: ['oop', 'class', 'object', 'inheritance', 'polymorphism', 'abstraction', 'encapsulation'],
  class: ['class', 'oop', 'object', 'inheritance'],
  os: ['os', 'operating', 'system', 'process', 'thread', 'deadlock', 'scheduling'],
  process: ['process', 'thread', 'deadlock', 'scheduling', 'os'],
  network: ['network', 'networking', 'tcp', 'ip', 'osi', 'http', 'protocol'],
  networking: ['network', 'networking', 'tcp', 'ip', 'osi', 'http', 'protocol'],
  math: ['math', 'maths', 'calculus', 'integral', 'derivative', 'matrix', 'probability'],
  calculus: ['calculus', 'integral', 'derivative', 'limit', 'math'],
  matrix: ['matrix', 'matrices', 'determinant', 'eigen'],
  ai: ['ai', 'ml', 'machine', 'learning', 'neural', 'model', 'deep'],
  ml: ['ml', 'ai', 'machine', 'learning', 'neural', 'model'],
  python: ['python', 'pandas', 'numpy'],
  java: ['java', 'spring'],
  javascript: ['javascript', 'js', 'node', 'react'],
  react: ['react', 'javascript', 'js', 'frontend'],
  cpp: ['cpp', 'c++', 'stl'],
  complexity: ['complexity', 'big', 'time', 'space'],
  traversal: ['traversal', 'tree', 'graph', 'bfs', 'dfs'],
};

function stemSearchWord(word) {
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) {
    return word.slice(0, -1);
  }
  return word;
}

function tokenizeSearchText(text) {
  return (text || '')
    .toLowerCase()
    .split(/[^a-z0-9+#.]+/)
    .filter(Boolean)
    .map(stemSearchWord);
}

function searchTokenMatches(queryToken, doubtTokens) {
  const related = SEARCH_RELATED_TERMS[queryToken] || [queryToken];
  return related.some((term) =>
    doubtTokens.some((word) => {
      if (word === term) return true;
      // Partial typing: "grap" should already surface "graph" doubts.
      if (queryToken.length >= 3 && word.startsWith(queryToken)) return true;
      if (term.length >= 4 && queryToken.length >= 3 && word.startsWith(term)) return true;
      return false;
    })
  );
}

function doubtMatchesQuery(doubt, queryTokens) {
  const author = store.getUserById(doubt.authorId);
  const doubtTokens = tokenizeSearchText(
    [
      doubt.title,
      doubt.description,
      (doubt.tags || []).join(' '),
      doubt.course,
      doubt.category,
      author ? author.name : '',
    ].join(' ')
  );
  return queryTokens.every((token) => searchTokenMatches(token, doubtTokens));
}

function initPoolSearch() {
  const searchInput = document.getElementById('pool-search-input');
  if (!searchInput) return;
  let searchQuery = '';
  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value.toLowerCase().trim();
    const doubts = store.getDoubts();
    let poolDoubts = doubts.filter(
      (d) => d.status === 'open' || d.status === 'claimed'
    );
    // Apply pool filter
    if (activePoolFilter === 'eligible') {
      poolDoubts = poolDoubts.filter((d) => matchScore(d, currentUser) >= 0.6);
    } else if (activePoolFilter === 'campus') {
      poolDoubts = poolDoubts.filter((d) => {
        const author = store.getUserById(d.authorId);
        return author && author.university === currentUser.university;
      });
    }
    // Apply search filter (title, description, tags, course, category, author)
    if (searchQuery) {
      const queryTokens = tokenizeSearchText(searchQuery);
      poolDoubts = poolDoubts.filter((d) => doubtMatchesQuery(d, queryTokens));
    }
    updateBubbles(poolDoubts, currentUser, matchScore);
    if (poolEmpty) {
      poolEmpty.style.display = poolDoubts.length === 0 ? '' : 'none';
    }
  });
}

function updateNotifBadge() {
  const badge = document.getElementById('notif-badge');
  if (!badge) return;
  const count = store.getUnreadCount(currentUser.id);
  badge.textContent = count;
  badge.style.display = count > 0 ? 'flex' : 'none';
}

function initNotifications() {
  const bellBtn = document.getElementById('notif-bell');
  const dropdown = document.getElementById('notif-dropdown');
  const listEl = document.getElementById('notif-list');
  const markAllBtn = document.getElementById('notif-mark-all');

  if (!bellBtn || !dropdown) return;

  bellBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = dropdown.style.display === 'block';
    dropdown.style.display = isOpen ? 'none' : 'block';
    if (!isOpen) renderNotifications();
  });

  document.addEventListener('click', () => {
    dropdown.style.display = 'none';
  });

  if (markAllBtn) {
    markAllBtn.addEventListener('click', () => {
      store.markAllNotificationsRead(currentUser.id);
      renderNotifications();
      updateNotifBadge();
    });
  }

  updateNotifBadge();
  syncServerNotifications();
  // Session requests and emails are created by the API, so pull them in.
  setInterval(syncServerNotifications, 20000);
}

async function syncServerNotifications() {
  try {
    const { notifications = [] } = await api.getNotifications();
    if (!store.mergeServerNotifications(currentUser.id, notifications)) return;
    updateNotifBadge();
    const dropdown = document.getElementById('notif-dropdown');
    if (dropdown && dropdown.style.display === 'block') renderNotifications();
  } catch (_error) {
    // Offline or signed out: the local list keeps working as before.
  }
}

function renderNotifications() {
  const listEl = document.getElementById('notif-list');
  if (!listEl) return;

  const notifications = store.getNotifications(currentUser.id);

  if (notifications.length === 0) {
    listEl.innerHTML = '<div class="notif-empty">No notifications yet</div>';
    return;
  }

  listEl.innerHTML = notifications.slice(0, 20).map((n) => {
    const timeAgo = getTimeAgo(n.createdAt);
    const readClass = n.read ? '' : 'notif-item--unread';
    const iconMap = { claim: '🎯', resolve: '✅', rate: '⭐', like: '👍', reply: '💬', best_answer: '🏆', session_request: '🎧', session_accepted: '✅', general: '🔔' };
    const icon = Object.hasOwn(iconMap, n.type) ? iconMap[n.type] : '🔔';
    return `
      <div class="notif-item ${readClass}" data-notif-id="${escapeHtml(n.id)}" data-doubt-id="${escapeHtml(n.doubtId || '')}" data-link="${escapeHtml(n.link || '')}">
        <span class="notif-item__icon">${icon}</span>
        <div class="notif-item__content">
          <div class="notif-item__text">${escapeHtml(n.message)}</div>
          <div class="notif-item__time">${timeAgo}</div>
        </div>
        <div class="notif-item__arrow" aria-label="Open">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
        </div>
      </div>
    `;
  }).join('');

  listEl.querySelectorAll('.notif-item').forEach((el) => {
    el.addEventListener('click', () => {
      const notifId = el.dataset.notifId;
      const doubtId = el.dataset.doubtId;
      const link = el.dataset.link || '';
      store.markNotificationRead(currentUser.id, notifId);
      updateNotifBadge();

      // Room invitations open the live room; doubt links open the detail panel.
      const safeLink = safeNotificationUrl(link, window.location.href);
      if (safeLink?.pathname === '/room.html') {
        window.location.href = safeLink.href;
        return;
      }

      if (doubtId) {
        showDoubtDetail(doubtId);
      } else if (safeLink?.searchParams.has('doubt')) {
        const target = safeLink.searchParams.get('doubt');
        if (target) showDoubtDetail(target);
      }

      document.getElementById('notif-dropdown').style.display = 'none';
    });
  });
}

function initDetailPanel() {
  if (detailClose) {
    detailClose.addEventListener('click', hideDoubtDetail);
  }

  // Clicking anywhere outside an open ⋯ menu closes it.
  document.addEventListener('click', (event) => {
    document.querySelectorAll('.detail-menu__list').forEach((list) => {
      if (!list.hidden && !list.contains(event.target)) {
        list.hidden = true;
        const trigger = list.parentElement?.querySelector('.detail-menu__trigger');
        if (trigger) trigger.setAttribute('aria-expanded', 'false');
      }
    });
  });
  // Close on overlay click
  if (detailPanel) {
    detailPanel.addEventListener('click', (e) => {
      if (e.target === detailPanel) hideDoubtDetail();
    });
    // Also close on Escape key
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && detailPanel.classList.contains('detail-panel--open')) {
        hideDoubtDetail();
      }
    });
  }
}

// ── Duplicate doubt detection ──
// Before a doubt is posted, ask the API for existing questions with a similar
// title or overlapping tags, and offer them instead of asking again.
let similarTimer = null;

function scheduleSimilarCheck() {
  if (!modalTitle) return;
  clearTimeout(similarTimer);
  similarTimer = setTimeout(checkSimilarDoubts, 350);
}

async function checkSimilarDoubts() {
  if (!modalSimilar) return;
  const title = modalTitle ? modalTitle.value.trim() : '';

  if (title.length < 5) {
    modalSimilar.innerHTML = '';
    return;
  }

  try {
    const { similar = [] } = await api.getSimilarDoubts(title, selectedTags);
    renderSimilarDoubts(similar);
  } catch (_error) {
    // Duplicate detection is an assist, never a blocker for posting.
  }
}

function renderSimilarDoubts(list) {
  if (!modalSimilar) return;

  if (!list.length) {
    modalSimilar.innerHTML = '';
    return;
  }

  modalSimilar.innerHTML = '<div class="modal-similar__hint">Already asked — open one instead</div>'
    + list.map((item) => `
      <button type="button" class="modal-similar__item" data-similar-id="${escapeAttr(item.id)}">
        <span class="modal-similar__score">${Number(item.similarity) || 0}% match · ${escapeHtml(String(item.status || 'open').toUpperCase())}</span>
        <span class="modal-similar__title">${escapeHtml(item.title)}</span>
        <span class="modal-similar__meta">${escapeHtml((item.tags || []).slice(0, 3).join(' · '))}</span>
      </button>
    `).join('');

  modalSimilar.querySelectorAll('[data-similar-id]').forEach((el) => {
    el.addEventListener('click', () => openSimilarDoubt(el.dataset.similarId));
  });
}

async function openSimilarDoubt(doubtId) {
  let doubt = store.getDoubtById(doubtId);

  if (!doubt) {
    try {
      const { doubt: remote } = await api.getDoubt(doubtId);
      doubt = mapApiDoubt(remote);
      store.addDoubt(doubt);
    } catch (error) {
      window.alert(error.message);
      return;
    }
  }

  closeModal();
  showDoubtDetail(doubtId);
}

function initDuplicateDetection() {
  if (!modalTitle) return;
  modalTitle.addEventListener('input', scheduleSimilarCheck);
}

// ── API → local cache mapping ──
function mapApiDoubt(d) {
  return {
    id: d.id || d._id,
    title: d.title || '',
    authorId: d.author && (d.author.id || d.author._id) ? (d.author.id || d.author._id) : d.author,
    category: d.category || 'academic',
    tags: d.tags || [],
    courseContext: d.course || '',
    description: d.description || d.title || '',
    urgency: ({ low: 15, medium: 40, high: 70, critical: 95 })[d.urgency] || 40,
    status: d.status || 'open',
    claimedBy: d.claimedBy && (d.claimedBy.id || d.claimedBy._id) ? (d.claimedBy.id || d.claimedBy._id) : d.claimedBy,
    createdAt: new Date(d.createdAt || Date.now()).getTime(),
    coCode: Boolean(d.coCode),
    attachments: d.attachments || [],
    closedReason: d.closedReason || '',
    claimedAt: d.claimedAt ? new Date(d.claimedAt).getTime() : null,
    resolvedAt: d.resolvedAt ? new Date(d.resolvedAt).getTime() : null,
    closedAt: d.closedAt ? new Date(d.closedAt).getTime() : null,
    expiredAt: d.expiredAt ? new Date(d.expiredAt).getTime() : null,
    ratingGiven: d.ratingGiven ?? null,
    ratingTimestamp: null,
  };
}

/** Replace the local cache with the API list (the server is the truth). */
async function syncDoubts() {
  try {
    const { doubts = [] } = await api.getDoubts();
    store.setDoubts(doubts.map(mapApiDoubt));
    renderMyDoubts();
    refreshBubbles();
  } catch (error) {
    console.error('Could not load doubts from API:', error);
  }
}

function init() {
  if (!currentUser) {
    window.location.href = 'login.html';
    return;
  }

  // Show content only after auth confirmed
  document.querySelector('.app-shell').classList.add('app-shell--ready');

  initDashboardBackground();
  renderSidebarAvatar();
  // Pull persistent doubts from MongoDB through the Express API.
  syncDoubts();
  renderMyDoubts();
  initMyDoubtsTabs();
  initPoolTabs();
  initPoolSearch();
  initBubblePoolCanvas(); // internally calls refreshBubbles → renderPool → updateBubbles
  initModal();
  initDuplicateDetection();
  initDetailPanel();
  initNotifications();

  logoutBtn.addEventListener('click', () => {
    store.logout();
    window.location.href = 'index.html';
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
