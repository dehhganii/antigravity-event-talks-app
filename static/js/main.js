/**
 * BigQuery Release Pulse - Frontend Controller
 * Implements data retrieval, rendering, search, filtering, sorting, and X/Twitter share.
 */

// Application State
let releaseNotes = [];
let filteredNotes = [];
let activeCategory = 'all';
let activeSearchQuery = '';
let activeSortOrder = 'newest'; // 'newest' or 'oldest'
let selectedNoteForTweet = null;

// DOM Elements
const refreshBtn = document.getElementById('refreshBtn');
const fetchInfo = document.getElementById('fetchInfo');
const releasesGrid = document.getElementById('releasesGrid');
const loadingState = document.getElementById('loadingState');
const errorState = document.getElementById('errorState');
const errorMessage = document.getElementById('errorMessage');
const emptyState = document.getElementById('emptyState');
const retryBtn = document.getElementById('retryBtn');

// Controls
const searchInput = document.getElementById('searchInput');
const clearSearchBtn = document.getElementById('clearSearchBtn');
const sortSelect = document.getElementById('sortSelect');
const categoryFiltersContainer = document.getElementById('categoryFilters');
const filterSummary = document.getElementById('filterSummary');
const filteredCountSpan = document.getElementById('filteredCount');
const totalCountSpan = document.getElementById('totalCount');
const resetFiltersBtn = document.getElementById('resetFiltersBtn');
const clearAllFiltersBtn = document.getElementById('clearAllFiltersBtn');

// Stats Counters
const countAll = document.getElementById('countAll');
const countFeature = document.getElementById('countFeature');
const countChange = document.getElementById('countChange');
const countFixed = document.getElementById('countFixed');
const countDeprecated = document.getElementById('countDeprecated');
const statCards = document.querySelectorAll('.stat-card');

// Tweet Modal Elements
const tweetModal = document.getElementById('tweetModal');
const closeModalBtn = document.getElementById('closeModalBtn');
const tweetTextarea = document.getElementById('tweetTextarea');
const charCount = document.getElementById('charCount');
const progressCircle = document.getElementById('progressCircle');
const copyTweetBtn = document.getElementById('copyTweetBtn');
const postTweetBtn = document.getElementById('postTweetBtn');
const tweetOriginalDate = document.getElementById('tweetOriginalDate');
const modalCardPreview = document.getElementById('modalCardPreview');
const modalBadge = document.getElementById('modalBadge');
const modalText = document.getElementById('modalText');

// Progress Circle Constants
const CIRCLE_RADIUS = 14;
const CIRCLE_CIRCUMFERENCE = 2 * Math.PI * CIRCLE_RADIUS; // ~88px

/* ==========================================
   INITIALIZATION & DATA FETCHING
   ========================================== */

document.addEventListener('DOMContentLoaded', () => {
    // Initialize SVG Progress Circle
    initProgressCircle();
    
    // Fetch Initial Data
    fetchReleaseNotes();
    
    // Attach Event Listeners
    setupEventListeners();
});

function initProgressCircle() {
    progressCircle.style.strokeDasharray = `${CIRCLE_CIRCUMFERENCE} ${CIRCLE_CIRCUMFERENCE}`;
    progressCircle.style.strokeDashoffset = CIRCLE_CIRCUMFERENCE;
}

async function fetchReleaseNotes() {
    showLoading();
    setRefreshingState(true);
    
    try {
        const response = await fetch('/api/releases');
        if (!response.ok) {
            throw new Error(`HTTP error! Status: ${response.status}`);
        }
        
        const data = await response.json();
        if (data.success) {
            releaseNotes = data.releases;
            filteredNotes = [...releaseNotes];
            
            // Update last fetched timestamp
            const dateObj = new Date();
            const timeStr = dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            fetchInfo.querySelector('.fetch-time').textContent = `Live • Updated at ${timeStr}`;
            fetchInfo.style.display = 'flex';
            
            // Render Dashboard
            updateStatsCounters();
            applyFiltersAndRender();
        } else {
            throw new Error(data.error || 'Failed to parse releases feed.');
        }
    } catch (error) {
        console.error('Error fetching release notes:', error);
        showError(error.message);
    } finally {
        setRefreshingState(false);
    }
}

function setRefreshingState(isRefreshing) {
    const icon = refreshBtn.querySelector('i');
    const span = refreshBtn.querySelector('span');
    
    if (isRefreshing) {
        refreshBtn.disabled = true;
        icon.classList.add('spinner');
        span.textContent = 'Updating...';
    } else {
        refreshBtn.disabled = false;
        icon.classList.remove('spinner');
        span.textContent = 'Refresh';
    }
}

/* ==========================================
   VIEW STATE CONTROLLERS
   ========================================== */

function showLoading() {
    loadingState.style.display = 'flex';
    errorState.style.display = 'none';
    emptyState.style.display = 'none';
    releasesGrid.style.display = 'none';
}

function showError(msg) {
    loadingState.style.display = 'none';
    errorState.style.display = 'flex';
    emptyState.style.display = 'none';
    releasesGrid.style.display = 'none';
    errorMessage.textContent = msg || 'An error occurred while loading the data.';
}

function showEmpty() {
    loadingState.style.display = 'none';
    errorState.style.display = 'none';
    emptyState.style.display = 'flex';
    releasesGrid.style.display = 'none';
}

function showContent() {
    loadingState.style.display = 'none';
    errorState.style.display = 'none';
    emptyState.style.display = 'none';
    releasesGrid.style.display = 'grid';
}

/* ==========================================
   STATS BAR & COUNTERS
   ========================================== */

function updateStatsCounters() {
    if (!releaseNotes.length) return;
    
    const stats = {
        all: releaseNotes.length,
        Feature: 0,
        Change: 0,
        Fixed: 0,
        Deprecated: 0
    };
    
    releaseNotes.forEach(note => {
        const cat = note.category;
        if (stats[cat] !== undefined) {
            stats[cat]++;
        }
    });
    
    // Animate counter values
    animateCounter(countAll, stats.all);
    animateCounter(countFeature, stats.Feature);
    animateCounter(countChange, stats.Change);
    animateCounter(countFixed, stats.Fixed);
    animateCounter(countDeprecated, stats.Deprecated);
}

function animateCounter(element, targetValue) {
    let start = 0;
    const duration = 800; // ms
    const startTime = performance.now();
    
    function update(currentTime) {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        
        // Ease out quad formula
        const easeProgress = progress * (2 - progress);
        const currentValue = Math.floor(easeProgress * targetValue);
        
        element.textContent = currentValue;
        
        if (progress < 1) {
            requestAnimationFrame(update);
        } else {
            element.textContent = targetValue;
        }
    }
    
    requestAnimationFrame(update);
}

/* ==========================================
   FILTERING, SEARCH & SORTING LOGIC
   ========================================== */

function applyFiltersAndRender() {
    // 1. Filter by Category
    filteredNotes = releaseNotes.filter(note => {
        if (activeCategory === 'all') return true;
        return note.category === activeCategory;
    });
    
    // 2. Filter by Search Query
    if (activeSearchQuery.trim() !== '') {
        const query = activeSearchQuery.toLowerCase().trim();
        filteredNotes = filteredNotes.filter(note => {
            const inContent = note.content_text.toLowerCase().includes(query);
            const inCat = note.category.toLowerCase().includes(query);
            const inDate = note.date_formatted.toLowerCase().includes(query);
            return inContent || inCat || inDate;
        });
    }
    
    // 3. Sort Results
    filteredNotes.sort((a, b) => {
        const dateA = new Date(a.date_raw || a.iso_date);
        const dateB = new Date(b.date_raw || b.iso_date);
        
        if (activeSortOrder === 'newest') {
            return dateB - dateA;
        } else {
            return dateA - dateB;
        }
    });
    
    // 4. Update UI Status and Render
    updateFilterSummary();
    
    if (filteredNotes.length === 0) {
        showEmpty();
    } else {
        showContent();
        renderReleases();
    }
}

function updateFilterSummary() {
    const isFiltered = activeCategory !== 'all' || activeSearchQuery.trim() !== '';
    
    if (isFiltered) {
        filterSummary.style.display = 'flex';
        filteredCountSpan.textContent = filteredNotes.length;
        totalCountSpan.textContent = releaseNotes.length;
    } else {
        filterSummary.style.display = 'none';
    }
}

/* ==========================================
   CARD RENDERING & ELEMENT CREATION
   ========================================== */

function renderReleases() {
    releasesGrid.innerHTML = '';
    
    filteredNotes.forEach(note => {
        const card = createReleaseCard(note);
        releasesGrid.appendChild(card);
    });
    
    // Re-initialize Lucide icons for dynamically added HTML
    lucide.createIcons();
}

function createReleaseCard(note) {
    const card = document.createElement('article');
    const catClass = `cat-${note.category.toLowerCase()}`;
    card.className = `release-card ${catClass}`;
    card.dataset.id = note.id;
    
    // Set badge style
    const badgeStyle = `badge badge-${note.category.toLowerCase()}`;
    
    card.innerHTML = `
        <div class="card-header">
            <div class="card-meta">
                <i data-lucide="calendar"></i>
                <time datetime="${note.iso_date}">${note.date_formatted}</time>
            </div>
            <span class="${badgeStyle}">${note.category}</span>
        </div>
        <div class="card-body">
            ${note.content_html}
        </div>
        <div class="card-footer">
            <button class="btn-card-action btn-copy" title="Copy text to clipboard">
                <i data-lucide="copy"></i>
                <span>Copy</span>
            </button>
            <a href="${note.link}" class="btn-card-action btn-docs" target="_blank" rel="noopener noreferrer" title="View official release documentation">
                <i data-lucide="external-link"></i>
                <span>Docs</span>
            </a>
            <button class="btn-card-action btn-tweet" title="Share this update on X / Twitter">
                <svg viewBox="0 0 24 24" aria-hidden="true" width="12" height="12" fill="currentColor">
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"></path>
                </svg>
                <span>Tweet</span>
            </button>
        </div>
    `;
    
    // Add Click listener for card highlight / select behavior
    card.addEventListener('click', (e) => {
        // Prevent click trigger if interacting with button or link
        if (e.target.closest('.btn-card-action') || e.target.closest('a')) {
            return;
        }
        selectCard(card, note);
    });
    
    // Copy Action
    card.querySelector('.btn-copy').addEventListener('click', () => {
        copyToClipboard(note.content_text, 'Update details copied to clipboard!');
    });
    
    // Tweet Action
    card.querySelector('.btn-tweet').addEventListener('click', () => {
        openTweetModal(note);
    });
    
    return card;
}

function selectCard(cardElement, note) {
    // Deselect previous
    const previouslySelected = document.querySelector('.release-card.selected');
    if (previouslySelected) {
        previouslySelected.classList.remove('selected');
    }
    
    // Select current
    cardElement.classList.add('selected');
    
    // Visual feedback toast
    showToast('Release note selected. Press "Tweet" on the card to share!', 'info');
}

/* ==========================================
   TWEET COMPOSER & SHARING
   ========================================== */

function openTweetModal(note) {
    selectedNoteForTweet = note;
    
    // Set up modal metadata previews
    tweetOriginalDate.textContent = note.date_formatted;
    modalBadge.textContent = note.category;
    modalBadge.className = `modal-preview-badge badge-${note.category.toLowerCase()}`;
    modalText.textContent = note.content_text;
    
    // Compose draft text
    // E.g., BigQuery Update [June 29, 2026] - Feature:
    // You can now grant data preparations access...
    // Read details: https://docs.cloud.google.com/bigquery/docs/release-notes#June_29_2026
    const header = `BigQuery Update [${note.date_formatted}] - ${note.category}:\n`;
    const link = `\n\nDocs: ${note.link}`;
    
    // Truncate the main text so the total tweet stays under 280
    // Total available characters for text = 280 - header.length - link.length
    const availableChars = 280 - header.length - link.length;
    let descriptionText = note.content_text;
    
    if (descriptionText.length > availableChars) {
        // Truncate nicely on word boundary if possible
        const ellipsis = '...';
        descriptionText = descriptionText.substring(0, availableChars - ellipsis.length);
        const lastSpace = descriptionText.lastIndexOf(' ');
        if (lastSpace > availableChars / 2) {
            descriptionText = descriptionText.substring(0, lastSpace) + ellipsis;
        } else {
            descriptionText = descriptionText + ellipsis;
        }
    }
    
    const draftText = `${header}${descriptionText}${link}`;
    tweetTextarea.value = draftText;
    
    // Open Modal
    tweetModal.style.display = 'flex';
    document.body.style.overflow = 'hidden'; // Lock body scroll
    
    // Trigger input validation & caret selection
    validateTweetText();
    tweetTextarea.focus();
    tweetTextarea.setSelectionRange(header.length, header.length + descriptionText.length);
}

function closeTweetModal() {
    tweetModal.style.display = 'none';
    document.body.style.overflow = ''; // Unlock body scroll
    selectedNoteForTweet = null;
}

function validateTweetText() {
    const text = tweetTextarea.value;
    const len = text.length;
    const remaining = 280 - len;
    
    // Update count display
    charCount.textContent = remaining;
    
    // Update classes and state based on character count
    if (remaining < 0) {
        charCount.className = 'char-count error';
        postTweetBtn.disabled = true;
        postTweetBtn.style.opacity = 0.5;
        postTweetBtn.style.cursor = 'not-allowed';
    } else if (remaining <= 20) {
        charCount.className = 'char-count warning';
        postTweetBtn.disabled = false;
        postTweetBtn.style.opacity = 1;
        postTweetBtn.style.cursor = 'pointer';
    } else {
        charCount.className = 'char-count';
        postTweetBtn.disabled = false;
        postTweetBtn.style.opacity = 1;
        postTweetBtn.style.cursor = 'pointer';
    }
    
    // Calculate Dash Offset for Circular Progress
    // We cap the progress between 0 and 280
    const percent = Math.min(len / 280, 1);
    const strokeDashoffset = CIRCLE_CIRCUMFERENCE - (percent * CIRCLE_CIRCUMFERENCE);
    progressCircle.style.strokeDashoffset = strokeDashoffset;
    
    // Set circle stroke color
    if (remaining < 0) {
        progressCircle.style.stroke = 'var(--color-deprecated)'; // Red
    } else if (remaining <= 20) {
        progressCircle.style.stroke = 'var(--color-change)';      // Yellow
    } else {
        progressCircle.style.stroke = 'var(--color-primary)';     // Blue
    }
}

function handlePostTweet() {
    const tweetText = tweetTextarea.value;
    if (tweetText.length > 280) {
        showToast('Cannot post: Tweet text exceeds 280 characters.', 'error');
        return;
    }
    
    // Open X Intent
    const url = `https://x.com/intent/tweet?text=${encodeURIComponent(tweetText)}`;
    window.open(url, '_blank', 'noopener,noreferrer,width=550,height=420');
    
    showToast('Redirected to Twitter/X intent!', 'success');
    closeTweetModal();
}

/* ==========================================
   GLOBAL UTILITIES
   ========================================== */

function copyToClipboard(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text)
            .then(() => showToast(successMsg, 'success'))
            .catch(err => {
                console.error('Failed to copy text: ', err);
                fallbackCopyToClipboard(text, successMsg);
            });
    } else {
        fallbackCopyToClipboard(text, successMsg);
    }
}

function fallbackCopyToClipboard(text, successMsg) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed'; // Avoid scrolling
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    try {
        document.execCommand('copy');
        showToast(successMsg, 'success');
    } catch (err) {
        console.error('Fallback: Oops, unable to copy', err);
        showToast('Failed to copy text. Please select and copy manually.', 'error');
    }
    document.body.removeChild(textarea);
}

function showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    let iconName = 'check-circle';
    if (type === 'error') iconName = 'alert-triangle';
    if (type === 'info') iconName = 'info';
    
    toast.innerHTML = `
        <i data-lucide="${iconName}" class="toast-icon"></i>
        <span>${message}</span>
    `;
    
    container.appendChild(toast);
    lucide.createIcons();
    
    // Auto-remove after animation completes
    setTimeout(() => {
        toast.remove();
    }, 3000);
}

/* ==========================================
   EVENT LISTENERS
   ========================================== */

function setupEventListeners() {
    // Refresh button
    refreshBtn.addEventListener('click', fetchReleaseNotes);
    
    // Retry button on error view
    retryBtn.addEventListener('click', fetchReleaseNotes);
    
    // Live Search
    searchInput.addEventListener('input', (e) => {
        activeSearchQuery = e.target.value;
        if (activeSearchQuery.trim() !== '') {
            clearSearchBtn.style.display = 'block';
        } else {
            clearSearchBtn.style.display = 'none';
        }
        applyFiltersAndRender();
    });
    
    // Clear search query
    clearSearchBtn.addEventListener('click', () => {
        searchInput.value = '';
        activeSearchQuery = '';
        clearSearchBtn.style.display = 'none';
        applyFiltersAndRender();
        searchInput.focus();
    });
    
    // Sorting
    sortSelect.addEventListener('change', (e) => {
        activeSortOrder = e.target.value;
        applyFiltersAndRender();
    });
    
    // Filter Pills click events
    categoryFiltersContainer.addEventListener('click', (e) => {
        const pill = e.target.closest('.filter-pill');
        if (!pill) return;
        
        // Remove active class from other pills
        categoryFiltersContainer.querySelectorAll('.filter-pill').forEach(btn => {
            btn.classList.remove('active');
        });
        
        // Make clicked pill active
        pill.classList.add('active');
        activeCategory = pill.dataset.filter;
        
        // Sync active state in Stats Cards
        syncStatsCardsActiveState();
        
        applyFiltersAndRender();
    });
    
    // Stats Cards acting as filter triggers
    statCards.forEach(card => {
        card.addEventListener('click', () => {
            const filterValue = card.dataset.filter;
            activeCategory = filterValue;
            
            // Sync Category Filter Pills active state
            categoryFiltersContainer.querySelectorAll('.filter-pill').forEach(btn => {
                if (btn.dataset.filter === filterValue) {
                    btn.classList.add('active');
                } else {
                    btn.classList.remove('active');
                }
            });
            
            syncStatsCardsActiveState();
            applyFiltersAndRender();
        });
    });
    
    // Reset Filters Actions
    const resetAction = () => {
        activeCategory = 'all';
        activeSearchQuery = '';
        searchInput.value = '';
        clearSearchBtn.style.display = 'none';
        
        categoryFiltersContainer.querySelectorAll('.filter-pill').forEach(btn => {
            if (btn.dataset.filter === 'all') btn.classList.add('active');
            else btn.classList.remove('active');
        });
        
        syncStatsCardsActiveState();
        applyFiltersAndRender();
    };
    
    resetFiltersBtn.addEventListener('click', resetAction);
    clearAllFiltersBtn.addEventListener('click', resetAction);
    
    // Modal Events
    closeModalBtn.addEventListener('click', closeTweetModal);
    tweetModal.addEventListener('click', (e) => {
        if (e.target === tweetModal) {
            closeTweetModal();
        }
    });
    
    // Textarea interactive live character checking
    tweetTextarea.addEventListener('input', validateTweetText);
    
    // Share Trigger button
    postTweetBtn.addEventListener('click', handlePostTweet);
    
    // Clipboard copy draft text
    copyTweetBtn.addEventListener('click', () => {
        copyToClipboard(tweetTextarea.value, 'Tweet draft copied to clipboard!');
    });
    
    // Keyboard listener to close modal on Escape
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && tweetModal.style.display === 'flex') {
            closeTweetModal();
        }
    });
}

function syncStatsCardsActiveState() {
    statCards.forEach(card => {
        if (card.dataset.filter === activeCategory) {
            card.classList.add('active');
        } else {
            card.classList.remove('active');
        }
    });
}
