/* ============================================================
   SCHEMATIC / GFX COMPONENTS — isometric edition
   Equipment art comes from the vendored squirrel-cage-fan
   isometric SVG library (js/iso-components.js, generated).
   This file holds: theme palettes, readout bubbles, the iso
   tile runtime (namespacing, state control, overlays) and the
   small overlay glyphs that have no library tile (VFD, pump,
   steam humidifier wand).
   ============================================================ */
const BAS_LIGHT = {
  bg:'#dfe4ea', duct:'#c7cfd6', line:'#33414f', lineSoft:'#7a8794',
  heat:'#f3d9bd', heatFin:'#b5651d', cool:'#c3dcef', coolFin:'#2b6cb0',
  humid:'#e4e0f0', humidFin:'#8a6bbf',
  green:'#2f9e44', red:'#c0392b', amber:'#d78a2b',
  bubbleFill:'#fdfaf0', bubbleStroke:'#8a7f5f', text:'#1b232c', textDim:'#5b6672'
};

const BAS_DARK = {
  bg:'#000000', duct:'#141a22', line:'#4a5568', lineSoft:'#2d3748',
  heat:'#3a251a', heatFin:'#a0522d', cool:'#1a2d3c', coolFin:'#2b6cb0',
  humid:'#221c35', humidFin:'#7b68ee',
  green:'#2fa860', red:'#e5484d', amber:'#f0a83c',
  bubbleFill:'#141a22', bubbleStroke:'#2a3542', text:'#d7dee6', textDim:'#8592a1'
};

const BAS = {};
function syncBasTheme(){
  const light = document.body.classList.contains('theme-light');
  Object.assign(BAS, light ? BAS_LIGHT : BAS_DARK);
}
syncBasTheme();

/* ============================================================
   ISO TILE GEOMETRY
   The squirrel-cage-fan library draws every X-run component on a
   512x512 canvas with a standardized duct cross-section, so tiles
   chain seamlessly along the isometric +X axis with a fixed step.
   All numbers below are tile-local (512-space) measurements.
   ============================================================ */
const ISO = {
  size: 224,                    // display size (px) of one tile
  xStep: [232.6, 134.3],        // chain step along the +X duct axis
  vStep: 275.4,                 // vertical riser stack step
  rearPort: [165.8, 189.95],    // X-run inlet  (faces -X)
  frontPort: [398.4, 324.2],    // X-run outlet (faces +X)
  branchPort: [113.56, 324.2],  // dual-duct-splitter +Y branch outlet
  bendRearPort: [346.2, 189.95],// duct-bend-yx inlet (faces -Y)
  topPort: [256, 101.33],       // vertical duct top opening
  botPort: [256, 376.73],       // vertical duct bottom opening
  roof: [256, 172],             // flow-ribbon anchor above duct roof
  center: [282.1, 257.1]        // duct center between the X ports
};

/* Namespaces every id (and url(#)/href(#) reference) of a library
   SVG so multiple instances can coexist inline. Results are cached
   per (name, uid, size). */
const _isoTileCache = {};
function isoTileSvg(name, uid, size){
  const key = name + '|' + uid + '|' + size;
  const hit = _isoTileCache[key];
  if(hit) return hit;
  const src = ISO_SVGS[name];
  if(!src) return '';
  const ids = [];
  src.replace(/\bid="([^"]+)"/g, (m, id)=>{ ids.push(id); return m; });
  let out = src;
  new Set(ids).forEach(id=>{
    const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out
      .replace(new RegExp('\\bid="' + esc + '"', 'g'), 'id="' + uid + '_' + id + '"')
      .replace(new RegExp('url\\(#' + esc + '\\)', 'g'), 'url(#' + uid + '_' + id + ')')
      .replace(new RegExp('href="#' + esc + '"', 'g'), 'href="#' + uid + '_' + id + '"');
  });
  out = out.replace(/aria-labelledby="([^"]*)"/g,
    (m, vals)=> 'aria-labelledby="' + vals.split(/\s+/).map(v=> uid + '_' + v).join(' ') + '"');
  out = out.replace('<svg ', '<svg class="iso-tile-svg" ');
  out = out.replace('width="512" height="512"', 'width="' + size + '" height="' + size + '"');
  _isoTileCache[key] = out;
  return out;
}

/* Queries a freshly built station wrapper and caches the live
   control handles (airflow groups, thermal overlays, fan cells,
   probe text displays) on the element for isoSet(). */
function isoRegister(el){
  if(el._isoRefs) return el._isoRefs;
  const svg = el.querySelector('.iso-tile-svg');
  const refs = {
    svg: svg,
    air: Array.from(el.querySelectorAll('.airflow-group')),
    airRear: [], airMain: [], airDown: [], airPlenum: [],
    thermal: Array.from(el.querySelectorAll('.coil-thermal-pulse')),
    drops: Array.from(el.querySelectorAll('.condensate-drop')),
    heat: Array.from(el.querySelectorAll('.heat-wave')),
    spins: Array.from(el.querySelectorAll('.fan-spin')),
    cells: [],
    texts: Array.from(el.querySelectorAll('.iso-tile-svg text')),
    badge: el.querySelector('.iso-badge'),
    badgeText: el.querySelector('.iso-badge text')
  };
  refs.air.forEach(g=>{
    const id = g.getAttribute('id') || '';
    if(/_rear-airflow-indicators$/.test(id)) refs.airRear.push(g);
    else if(/_down-airflow-indicators$/.test(id)) refs.airDown.push(g);
    else if(/_plenum-airflow$/.test(id)) refs.airPlenum.push(g);
    else refs.airMain.push(g);
  });
  for(let i=1;i<=4;i++){
    const cell = el.querySelector('[id$="_fan-cell-'+i+'"]');
    if(cell) refs.cells.push(cell);
  }
  el._isoRefs = refs;
  return refs;
}

/* Applies a state snapshot to a registered station tile. Every
   field is optional; unchanged snapshots are skipped wholesale.
   st = {
     flow       bool   master visibility of the tile's airflow groups
     flowRear   bool   splitter intake airflow   (defaults to flow)
     flowMain   bool   splitter outlet airflow   (defaults to flow)
     flowDown   bool   y-splitter drop airflow   (defaults to flow)
     frozen     number|null  freeze animations at negative delay (s)
     paused     bool   freeze all animations in place (fan stopped)
     fanDur     number seconds per revolution at current speed
     alarm      string|null badge text ('FAULT','STUCK','DIRTY'...)
     dirty      bool   sepia/brown filter tint
     active     bool   coils: run thermal pulse; humid: run steam
     auxOff     bool   hide condensate drops / heat shimmer
     texts      [[idx, str]] live probe displays (SAT, FPM...)
     cells      [{run, fail}] per-motor state for fan-wall cells
   } */
function isoSet(el, st){
  if(!el) return;
  const refs = isoRegister(el);
  const key = JSON.stringify(st);
  if(el._isoKey === key) return;
  el._isoKey = key;

  if(st.frozen !== undefined && st.frozen !== null){
    el.classList.add('iso-frozen');
    el.style.setProperty('--iso-delay', (-Math.abs(st.frozen)) + 's');
  } else {
    el.classList.remove('iso-frozen');
    el.style.removeProperty('--iso-delay');
  }
  el.classList.toggle('iso-paused', !!st.paused);
  if(st.fanDur) refs.svg.style.setProperty('--fan-dur', st.fanDur + 's');
  else refs.svg.style.removeProperty('--fan-dur');
  if(st.flowDur) refs.svg.style.setProperty('--flow-dur', st.flowDur + 's');
  else refs.svg.style.removeProperty('--flow-dur');

  const flow = st.flow !== false;
  const setAir = (nodes, on)=>{ nodes.forEach(g=>{ g.style.display = on ? '' : 'none'; }); };
  setAir(refs.airRear, st.flowRear !== undefined ? st.flowRear : flow);
  setAir(refs.airDown, st.flowDown !== undefined ? st.flowDown : flow);
  setAir(refs.airPlenum, st.flowPlenum !== undefined ? st.flowPlenum : flow);
  setAir(refs.airMain, st.flowMain !== undefined ? st.flowMain : flow);

  el.classList.toggle('iso-alarm', !!st.alarm);
  if(refs.badge){
    refs.badge.style.display = st.alarm ? '' : 'none';
    if(st.alarm && refs.badgeText && refs.badgeText.textContent !== st.alarm){
      refs.badgeText.textContent = st.alarm;
    }
  }
  el.classList.toggle('iso-dirty', !!st.dirty);

  if(refs.thermal.length){
    refs.thermal.forEach(n=>{ n.style.animationPlayState = st.active ? 'running' : 'paused'; });
  }
  if(refs.drops.length){
    refs.drops.forEach(n=>{ n.style.display = (st.active && !st.auxOff) ? '' : 'none'; });
  }
  if(refs.heat.length){
    refs.heat.forEach(n=>{ n.style.display = st.active ? '' : 'none'; });
  }
  if(st.texts && refs.texts.length){
    st.texts.forEach(([i, str])=>{
      const t = refs.texts[i];
      if(t && t.textContent !== str) t.textContent = str;
    });
  }
  if(st.cells && refs.cells.length){
    st.cells.forEach((c, i)=>{
      const cell = refs.cells[i % refs.cells.length];
      if(!cell) return;
      cell.querySelectorAll('.fan-spin').forEach(sp=>{
        sp.style.animationPlayState = (c.run && !c.fail) ? 'running' : 'paused';
      });
      cell.style.opacity = c.fail ? '0.35' : '';
    });
  }
}

/* Damper freeze delay for a 0-100 % open position. The library
   louver keyframes run open(0%) -> closed(50%) -> open(100%) over
   --fan-dur (3.6 s), so the paused timeline offset maps linearly. */
function isoDamperDelay(openPct){
  const frac = 1 - clamp(openPct, 0, 100) / 100;
  return frac * 0.5 * 3.6;
}

/* Fan spin period for a 0-100 % speed command. */
function isoFanDur(pct){
  const p = clamp(pct, 0, 100);
  if(p < 8) return null;
  return round(1.6 * 100 / Math.max(p, 25), 2);
}

/* ---------- overlay glyph builders (wrapper space, tile = ISO.size px) ---------- */

/* Hidden alarm badge; shown + labeled by isoSet(st.alarm). */
function isoBadgeMarkup(){
  const s = ISO.size, cx = s / 2, w = s * 0.56, h = s * 0.115, y = s * 0.30;
  return '<g class="iso-badge" style="display:none">' +
    '<rect x="' + (cx - w/2) + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="4" class="iso-badge-bg"/>' +
    '<text x="' + cx + '" y="' + (y + h * 0.68) + '" class="iso-badge-txt" text-anchor="middle">FAULT</text></g>';
}

/* Per-motor status pips for fan walls (M1..Mn dots), parked on the
   duct's lower front face like motor nameplates. */
function isoFanPipsMarkup(fans, prefix){
  const s = ISO.size, n = fans.length;
  if(n <= 1) return '';
  const r = 5.5, gap = 15, x0 = s/2 - ((n - 1) * gap) / 2, y = s * 0.84;
  let h = '<g class="iso-pips">';
  for(let i = 0; i < n; i++){
    h += '<g id="pip_' + prefix + '_' + i + '"><circle cx="' + (x0 + i * gap) + '" cy="' + y + '" r="' + r + '" class="pip-dot"/>' +
      '<text x="' + (x0 + i * gap) + '" y="' + (y + 2.6) + '" class="pip-txt" text-anchor="middle">' + fans[i].id + '</text></g>';
  }
  return h + '</g>';
}
function isoUpdatePips(wrapEl, fans, prefix){
  fans.forEach((f, i)=>{
    const pip = wrapEl.querySelector('#pip_' + prefix + '_' + i + ' .pip-dot');
    if(!pip) return;
    const cls = 'pip-dot ' + (f.fail ? 'pip-fail' : (f.run ? 'pip-run' : 'pip-off'));
    if(pip.getAttribute('class') !== cls) pip.setAttribute('class', cls);
  });
}

/* Small VFD box glyph parked over the fan motor; fill level = pct. */
function vfdOverlayMarkup(id){
  const s = ISO.size, x = s * 0.56, y = s * 0.14, w = s * 0.17, h = s * 0.13;
  return '<g class="iso-vfd" id="' + id + '">' +
    '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="2" class="iso-vfd-box"/>' +
    '<rect class="iso-vfd-fill" x="' + (x + 1.5) + '" y="' + (y + 1.5) + '" width="' + (w - 3) + '" height="0"/>' +
    '<path class="iso-vfd-wave" d="M ' + (x + 3) + ',' + (y + h * 0.5) + ' q ' + (w * 0.12) + ',' + (-h * 0.32) + ' ' + (w * 0.25) + ',0 t ' + (w * 0.25) + ',0 ' + (w * 0.25) + ',0"/>' +
    '<text x="' + (x + w / 2) + '" y="' + (y + h + 8) + '" class="iso-vfd-lbl" text-anchor="middle">VFD</text></g>';
}
function vfdOverlaySet(el, pct){
  if(!el) return;
  const p = clamp(pct, 0, 100);
  const s = ISO.size, h = s * 0.13, y = s * 0.14;
  const fh = (h - 3) * p / 100;
  const fill = el.querySelector('.iso-vfd-fill');
  if(fill){
    fill.setAttribute('height', Math.max(0, fh));
    fill.setAttribute('y', (y + 1.5 + (h - 3) - fh));
  }
  el.classList.toggle('iso-vfd-on', p > 2);
}

/* Booster pump glyph (spins while running, red when faulted). */
function pumpOverlayMarkup(id){
  const s = ISO.size, cx = s * 0.20, cy = s * 0.80, r = s * 0.075;
  return '<g class="iso-pump" id="' + id + '">' +
    '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" class="iso-pump-body"/>' +
    '<path class="iso-pump-imp" d="M ' + cx + ' ' + cy + ' L ' + (cx + r * 0.9) + ' ' + (cy - r * 0.35) + ' L ' + (cx + r * 0.15) + ' ' + (cy + r * 0.85) + ' Z"/>' +
    '<text x="' + cx + '" y="' + (cy + r + 9) + '" class="iso-vfd-lbl" text-anchor="middle">PMP</text></g>';
}
function pumpOverlaySet(el, status){
  if(!el) return;
  el.classList.toggle('pump-run', status === 'run');
  el.classList.toggle('pump-fail', status === 'fail');
}

/* Steam humidifier wand overlay for the plain duct-section tile:
   a copper dispersion tube across the roof with rising vapor. */
function steamOverlayMarkup(id){
  const s = ISO.size;
  const x1 = s * 0.30, x2 = s * 0.74, y = s * 0.40;
  let wisps = '';
  for(let i = 0; i < 3; i++){
    const wx = x1 + 18 + i * ((x2 - x1 - 36) / 2);
    wisps += '<path class="steam-wisp wisp' + i + '" d="M ' + wx + ',' + (y - 4) + ' q -5,-9 0,-16 q 5,-7 0,-14" />';
  }
  return '<g class="iso-steam" id="' + id + '">' +
    '<line x1="' + x1 + '" y1="' + y + '" x2="' + x2 + '" y2="' + (y + (x2 - x1) * 0.578) + '" class="steam-pipe"/>' +
    '<line x1="' + x1 + '" y1="' + y + '" x2="' + x1 + '" y2="' + (y - s * 0.16) + '" class="steam-pipe"/>' +
    '<circle cx="' + x1 + '" cy="' + (y - s * 0.16) + '" r="3.2" class="steam-pipe"/>' +
    '<g class="steam-wisps">' + wisps + '</g></g>';
}
function steamOverlaySet(el, active){
  if(!el) return;
  el.classList.toggle('steam-on', !!active);
}

/* Blinking safety trip badge (FRZ / HI-PRS / AQUA). */
function safetyBadgeMarkup(id, text){
  return '<g class="iso-safety" id="' + id + '" style="display:none">' +
    '<rect x="-21" y="-9" width="42" height="17" rx="3" class="iso-safety-bg"/>' +
    '<text x="0" y="3.5" class="iso-safety-txt" text-anchor="middle">' + text + '</text></g>';
}
function safetyBadgeSet(id, tripped){
  const el = document.getElementById(id);
  if(!el) return;
  el.style.display = tripped ? '' : 'none';
  el.classList.toggle('tripped', !!tripped);
}

/* ============================================================
   READOUT BUBBLES + STATION LABELS (BAS palette, theme aware)
   ============================================================ */
function stationLabel(cx, y, text){
  return '<text x="' + cx + '" y="' + (y + 16) + '" font-family="Arial" font-size="9.5" text-anchor="middle" fill="' + BAS.textDim + '" letter-spacing=".02em">' + text + '</text>';
}

function _bubbleWidth(lines){
  let maxTextW = 0;
  lines.forEach((l, idx) => {
    let w = 0;
    for (let c of l) {
      if (/[A-Z0-9\u00b0%#]/.test(c)) { w += (idx === 0) ? 5.85 : 5.25; }
      else { w += (idx === 0) ? 4.65 : 4.1; }
    }
    if (w > maxTextW) maxTextW = w;
  });
  return Math.max(51, Math.round(maxTextW + 14));
}

function bubble(cx, topY, tier, title, lines, accent, dx = 0){
  const bw = _bubbleWidth(lines);
  const bh = 12 + (lines.length - 1) * 10 + 5;
  const by = topY - tier - bh;
  const bx = cx + dx;
  let html = '<line x1="' + cx + '" y1="' + topY + '" x2="' + bx + '" y2="' + (by + bh) + '" stroke="' + BAS.lineSoft + '" stroke-width="0.75"/>' +
    '<rect x="' + (bx - bw / 2) + '" y="' + by + '" width="' + bw + '" height="' + bh + '" rx="2" fill="' + BAS.bubbleFill + '" stroke="' + (accent || BAS.bubbleStroke) + '" stroke-width="1"/>';
  lines.forEach((l, i) => { html += '<text x="' + bx + '" y="' + (by + 10.5 + i * 10) + '" font-family="Arial, sans-serif" font-size="8" text-anchor="middle" fill="' + BAS.text + '" font-weight="' + (i === 0 ? 700 : 400) + '">' + l + '</text>'; });
  html += '<title>' + title + '</title>';
  return html;
}

function bubbleDown(cx, botY, tier, title, lines, accent, dx = 0){
  const bw = _bubbleWidth(lines);
  const bh = 12 + (lines.length - 1) * 10 + 5;
  const by = botY + tier;
  const bx = cx + dx;
  let html = '<line x1="' + cx + '" y1="' + botY + '" x2="' + bx + '" y2="' + by + '" stroke="' + BAS.lineSoft + '" stroke-width="0.75"/>' +
    '<rect x="' + (bx - bw / 2) + '" y="' + by + '" width="' + bw + '" height="' + bh + '" rx="2" fill="' + BAS.bubbleFill + '" stroke="' + (accent || BAS.bubbleStroke) + '" stroke-width="1"/>';
  lines.forEach((l, i) => { html += '<text x="' + bx + '" y="' + (by + 10.5 + i * 10) + '" font-family="Arial, sans-serif" font-size="8" text-anchor="middle" fill="' + BAS.text + '" font-weight="' + (i === 0 ? 700 : 400) + '">' + l + '</text>'; });
  html += '<title>' + title + '</title>';
  return html;
}

function bubbleLeft(cx, cy, dx, title, lines, accent){
  const bw = _bubbleWidth(lines);
  const bh = 12 + (lines.length - 1) * 10 + 5;
  const by = cy - bh / 2;
  const bx = cx + dx;
  let html = '<line x1="' + cx + '" y1="' + cy + '" x2="' + (bx + bw / 2) + '" y2="' + cy + '" stroke="' + BAS.lineSoft + '" stroke-width="0.75"/>' +
    '<rect x="' + (bx - bw / 2) + '" y="' + by + '" width="' + bw + '" height="' + bh + '" rx="2" fill="' + BAS.bubbleFill + '" stroke="' + (accent || BAS.bubbleStroke) + '" stroke-width="1"/>';
  lines.forEach((l, i) => { html += '<text x="' + bx + '" y="' + (by + 10.5 + i * 10) + '" font-family="Arial, sans-serif" font-size="8" text-anchor="middle" fill="' + BAS.text + '" font-weight="' + (i === 0 ? 700 : 400) + '">' + l + '</text>'; });
  html += '<title>' + title + '</title>';
  return html;
}
