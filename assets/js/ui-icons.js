/* Unslop UI adaptation: icon treatment adapted from Unslop by Damir Sokolovsky, CC BY 4.0.
   Product direction: a quiet student diary, hand-drawn cloud, and weather-based mood check-in. */
(() => {
  const paths = {
    cloud: '<path d="M20 16.2a4.8 4.8 0 0 0-4.7-4.8A6.5 6.5 0 0 0 3 13.8a3.8 3.8 0 0 0 .8 7.5h11.4a4.8 4.8 0 0 0 4.8-5.1Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>',
    heart: '<path d="M20.8 8.7c0 5.2-8.8 10.3-8.8 10.3S3.2 13.9 3.2 8.7A4.7 4.7 0 0 1 12 6.2a4.7 4.7 0 0 1 8.8 2.5Z"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
    message: '<path d="M20 11.5a7.5 7.5 0 0 1-8 7.5 8.5 8.5 0 0 1-3.5-.8L4 20l1.2-3.7A7 7 0 0 1 4 12c0-4.2 3.6-7.5 8-7.5s8 3.1 8 7Z"/><path d="M8 12h.01M12 12h.01M16 12h.01"/>',
    bubble: '<circle cx="8" cy="9" r="3.4"/><circle cx="16.5" cy="7" r="2"/><circle cx="16" cy="16" r="4"/><path d="M5.5 18.5 4 21"/>',
    gamepad: '<path d="M6.5 9h11a4 4 0 0 1 3.8 5.2l-.8 2.5a2.5 2.5 0 0 1-4.1 1.1l-1.4-1.3h-6l-1.4 1.3a2.5 2.5 0 0 1-4.1-1.1l-.8-2.5A4 4 0 0 1 6.5 9Z"/><path d="M7 12v4m-2-2h4m7-1h.01m2 2h.01"/>',
    moon: '<path d="M20.5 14A8.5 8.5 0 0 1 10 3.5 8.7 8.7 0 1 0 20.5 14Z"/>',
    sailboat: '<path d="M12 3v14M12 4 5 15h7M13 7l6 8h-6M3 19c2.5 2 5 .5 7.5 0s5 .5 7.5 0 3.5-.5 3.5-.5"/>',
    anchor: '<circle cx="12" cy="5" r="2.5"/><path d="M12 7.5V21M5 12H2.5a9.5 9.5 0 0 0 19 0H19M8 12h8"/>',
    hand: '<path d="M8 12V5.5a1.5 1.5 0 0 1 3 0V11 4.5a1.5 1.5 0 0 1 3 0V11 6a1.5 1.5 0 0 1 3 0v6l.7-1.7a1.7 1.7 0 0 1 3.2 1.1l-2.1 6A5.5 5.5 0 0 1 13.6 21h-1.2a5 5 0 0 1-4-2L5 14.8A1.8 1.8 0 0 1 8 12Z"/>',
    lantern: '<path d="M8 4h8l2 4-1 12H7L6 8l2-4Z"/><path d="M9 4V2h6v2M8 8h8M10 12h4M12 20v2"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18h1.2a2 2 0 0 0 1.5-3.3 1.8 1.8 0 0 1 1.4-3h1.4A3.5 3.5 0 0 0 21 11.2C21 6.7 17 3 12 3Z"/><path d="M7.5 11h.01M10 7.5h.01M15 7.5h.01M17 11h.01"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21V5.5Z"/><path d="M4 17.5A2.5 2.5 0 0 1 6.5 15H20M8 7h8"/>',
    user: '<circle cx="12" cy="8" r="3.5"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/>',
    chart: '<path d="M3 3v18h18M7 15l4-4 3 2 6-7"/><path d="M16 6h4v4"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01"/>',
    bot: '<rect x="4" y="7" width="16" height="13" rx="3"/><path d="M12 3v4M8.5 12h.01M15.5 12h.01M9 16h6"/><path d="M2 12v3m20-3v3"/>',
    save: '<path d="M5 3h12l4 4v14H3V5a2 2 0 0 1 2-2Z"/><path d="M7 3v6h9V3M7 21v-7h10v7"/>',
    droplet: '<path d="M12 2.8S5.5 10 5.5 14.6a6.5 6.5 0 0 0 13 0C18.5 10 12 2.8 12 2.8Z"/><path d="M9 15.5a3 3 0 0 0 3 3"/>',
    leaf: '<path d="M20.5 3.5C11 3.5 5 6.7 5 13a5.5 5.5 0 0 0 5.5 5.5c6.3 0 9.5-6 10-15Z"/><path d="M3 21c3-5 7-8 13-11"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7h-6v7H4a1 1 0 0 1-1-1V10Z"/>',
    puzzle: '<path d="M8 3h3a2 2 0 1 1 4 0h3v6a2 2 0 1 1 0 4v8h-6a2 2 0 1 0-4 0H4v-7a2 2 0 1 0 0-4V3h4Z"/>',
    flame: '<path d="M12 22a7 7 0 0 0 7-7c0-3.5-2.5-6-4-8-.5 3-2 4-3 4-1-3-2-5-2-8-3 3-5 7-5 11a7 7 0 0 0 7 8Z"/><path d="M12 22a3 3 0 0 0 3-3c0-1.5-1-2.5-2-3.5-.2 1.2-1 2-2 2.2-.8-1.2-1-2-1-2.7A4.5 4.5 0 0 0 9 19a3 3 0 0 0 3 3Z"/>',
    mirror: '<rect x="6" y="3" width="12" height="15" rx="6"/><path d="M9 21h6M12 18v3M9 7l6 7"/>',
    flower: '<path d="M12 12c-3-1-4-3-3-5 1-2 4-1 3 5Zm0 0c1-3 3-4 5-3 2 1 1 4-5 3Zm0 0c3 1 4 3 3 5-1 2-4 1-3-5Zm0 0c-1 3-3 4-5 3-2-1-1-4 5-3Z"/><circle cx="12" cy="12" r="2"/><path d="M12 14v7m0-3-3-2m3 1 3-2"/>',
    star: '<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z"/>',
    dice: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01"/>',
    broom: '<path d="m14 4 6 6M3 21l9-9M9 15l-3-3M12 12l-3-3M14 4l-3-3"/>',
    clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4.5V3h6v1.5M8 10h8M8 14h8M8 18h5"/>',
    pen: '<path d="m4 20 4.5-1 11-11a2.1 2.1 0 0 0-3-3l-11 11L4 20Z"/><path d="m14.5 6.5 3 3"/>',
    bell: '<path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4"/>',
    bellOff: '<path d="M3 3l18 18M10 5.5A6 6 0 0 1 18 11c0 4 1 5 2 6M6 9v2c0 7-3 7-3 9h13M10 21h4"/>',
    lightbulb: '<path d="M9 18h6M10 22h4M8.5 15.5A7 7 0 1 1 15.5 15.5c-.8.7-1.2 1.3-1.5 2.5h-4c-.3-1.2-.7-1.8-1.5-2.5Z"/>',
    rotate: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 9A7 7 0 0 1 18 6l2 2M4 16l2 2a7 7 0 0 0 12.5-3"/>',
    wind: '<path d="M3 8h12a2.5 2.5 0 1 0-2.5-2.5M2 12h17a2.5 2.5 0 1 1-2.5 2.5M4 16h8a2 2 0 1 1-2 2"/>',
    ear: '<path d="M7 9a5 5 0 0 1 10 0c0 3-2 4-3.5 5.5S12 18 12 19a2 2 0 0 1-4 0M12 10a2 2 0 0 1 2 2c0 1.5-2 2-2 3"/>',
    eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>',
    nose: '<path d="M12 3c-1 5-3.5 9-3.5 12a3.5 3.5 0 0 0 7 0c0-1-.4-1.7-1.3-2.2"/>',
    coffee: '<path d="M5 8h12v8a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V8ZM17 10h2a2 2 0 0 1 0 4h-2M8 3v2m4-2v2m4-2v2"/>',
    paw: '<ellipse cx="12" cy="16" rx="5" ry="4"/><ellipse cx="5.5" cy="10" rx="1.8" ry="2.3"/><ellipse cx="10" cy="6.5" rx="1.8" ry="2.3"/><ellipse cx="15" cy="6.5" rx="1.8" ry="2.3"/><ellipse cx="18.5" cy="10" rx="1.8" ry="2.3"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.3 3 4 3 4-3 4-3M9 9h.01M15 9h.01"/>',
    meh: '<circle cx="12" cy="12" r="9"/><path d="M8 15h8M9 9h.01M15 9h.01"/>',
    cloudRain: '<path d="M20 14.5a4.5 4.5 0 0 0-4.5-4.5A6.5 6.5 0 0 0 3 13.2 3.8 3.8 0 0 0 4 21h11"/><path d="m8 19-1 2m6-2-1 2m6-2-1 2"/>',
    cards: '<rect x="6" y="4" width="12" height="16" rx="2"/><path d="M9 2h9a2 2 0 0 1 2 2v12M10 10l2 2 4-4"/>',
    lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.5.9L16 21h-8l-.3-2.1a8 8 0 0 1-1.5-.9l-1.7.6-1.4-2.4 1.4-1.1A8 8 0 0 1 4.5 13l-1.7-1 1.4-2.4 1.8.5a8 8 0 0 1 1.4-.9L8 7h8l.4 2.2a8 8 0 0 1 1.5.9l1.7-.6 1.4 2.4-1.4 1.1a8 8 0 0 1-.2 2Z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    sprout: '<path d="M12 21v-9m0 4c-5 0-8-3-8-8 5 0 8 3 8 8Zm0-3c0-5 3-8 8-8 0 5-3 8-8 8Z"/>',
    mirror2: '<rect x="6" y="2.5" width="12" height="16" rx="6"/><path d="M9 21h6m-3-2.5V21"/>',
    home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7h-6v7H4a1 1 0 0 1-1-1V10Z"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    shield: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    puzzle: '<path d="M8 3h3a2 2 0 1 1 4 0h3v6a2 2 0 1 1 0 4v8h-6a2 2 0 1 0-4 0H4v-7a2 2 0 1 0 0-4V3h4Z"/>'
  };
  const emojiIcons = {
    '☁':'cloud','🌧':'cloudRain','🌦':'cloudRain','🌤':'sun','☀':'sun','🌞':'sun','💛':'heart','💚':'heart','❤️':'heart','💌':'mail','💬':'message','🫧':'bubble',
    '🎮':'gamepad','🌙':'moon','⛵':'sailboat','🃏':'cards','🖐':'hand','🏮':'lantern','🎨':'palette','🎡':'rotate','📚':'book','📖':'book','👤':'user','📈':'chart','📊':'chart',
    '🤖':'bot','💾':'save','💧':'droplet','🌿':'leaf','🌱':'sprout','🍃':'leaf','🎵':'music','🧹':'broom','🏠':'home','🧩':'puzzle','🔥':'flame','🪞':'mirror',
    '🌀':'activity','🌷':'flower','🌻':'flower','✦':'star','✨':'star','⭐':'star','🎲':'dice','🔒':'lock','🔐':'lock','⚙':'settings','➕':'plus','💡':'lightbulb',
    '🗓':'calendar','📅':'calendar','📋':'clipboard','📝':'pen','✍':'pen','🐾':'paw','😢':'cloudRain','😔':'cloud','😐':'meh','🙂':'smile','😄':'smile',
    '👀':'eye','👂':'ear','👃':'nose','🔔':'bell','🔕':'bellOff','☕':'coffee','🌬':'wind','⚓':'anchor','✕':'close','🫙':'bubble','🧠':'activity','🌈':'sun'
  };
  const emojiPattern = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}]/u;
  const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'grapheme' }) : null;
  const iconSlots = '.emoji,.cat-emoji,.sound-icon,.msg-avatar,.mem-card,.jar-paper,.particle,.falling-paper,.weather-icon,.daily-card-mark,.ai-topic-btn,.game-tab-btn,.admin-tab-btn,.section-title,h1,h2,h3,h4,.badge,.btn,.icon-pill,.nav-btn,.game-panel-head,.flip-face,.jar-note-card strong';

  function norm(g) { return g.replace(/[\uFE0E\uFE0F\u200D]/g, ''); }
  function iconName(g) {
    const n = norm(g);
    return emojiIcons[n] || emojiIcons[Array.from(n)[0]] || null;
  }
  function iconSpan(name) {
    const span = document.createElement('span');
    span.className = 'jo-icon-wrap';
    span.setAttribute('aria-hidden', 'true');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'jo-line-icon');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.65');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.innerHTML = paths[name] || paths.star;
    span.appendChild(svg);
    return span;
  }
  function graphemes(value) {
    if (segmenter) return Array.from(segmenter.segment(value), part => part.segment);
    return Array.from(value);
  }
  function transformTextNode(node) {
    const parent = node.parentElement;
    if (!parent || !node.nodeValue || !emojiPattern.test(node.nodeValue)) return;
    if (parent.closest('script,style,textarea,code,pre,.jo-icon-wrap,.mem-card,.jar-marble,.cartoon-tour-floater,.tour-spot-tag,.tour-spotlight-ring,.official-report-sheet,#officialPdfModal,#officialPrintRoot,.stats-no-icon-rewrite,.auth-avatar-pill,.user-avatar-picker,#authLoggedInBox')) return;
    const inSvg = !!parent.closest('svg');
    const pieces = graphemes(node.nodeValue);
    const emojiPieces = pieces.filter(part => emojiPattern.test(part));
    if (!emojiPieces.length) return;
    const pureEmoji = pieces.every(part => emojiPattern.test(part) || !part.trim());
    const iconSlot = !!parent.closest(iconSlots);
    const leadingEmoji = pieces.find(part => part.trim().length > 0 && part.trim()) && emojiPattern.test(pieces.find(part => part.trim().length > 0));
    const allowIcon = !inSvg && (pureEmoji || iconSlot || (leadingEmoji && !!parent.closest('h1,h2,h3,h4,button,strong')));
    const fragment = document.createDocumentFragment();
    let iconUsed = false;
    for (const part of pieces) {
      if (emojiPattern.test(part)) {
        if (allowIcon && !iconUsed) {
          const name = iconName(part);
          if (name) fragment.appendChild(iconSpan(name));
          iconUsed = true;
        }
      } else if (part) {
        fragment.appendChild(document.createTextNode(part));
      }
    }
    node.replaceWith(fragment);
  }
  function processTree(root) {
    if (!root) return;
    if (root.nodeType === Node.TEXT_NODE) { transformTextNode(root); return; }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    let current;
    while ((current = walker.nextNode())) textNodes.push(current);
    textNodes.forEach(transformTextNode);
  }
  try { processTree(document.body); } catch (e) {}
  const observer = new MutationObserver(records => {
    for (const record of records) {
      try {
        if (record.type === 'characterData') transformTextNode(record.target);
        for (const added of record.addedNodes || []) processTree(added);
      } catch (e) {}
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true });
  window.refreshJaiOonIcons = () => processTree(document.body);
})();
