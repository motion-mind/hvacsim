/* ============================================================
   SCHEMATIC — isometric tile layout engine
   Stations are squirrel-cage-fan library tiles chained along the
   isometric duct axis (see ISO in components.js). buildSchematicCore
   computes the station list per duct topology and emits one SVG;
   updateSchematicReadouts drives live tile state + readout bubbles.
   ============================================================ */
function setHtmlCached(el, html){
  if(!el) return;
  if(el.dataset.html === html) return;
  el.dataset.html = html;
  el.innerHTML = html;
}

/* ---------------- station list builder ---------------- */
/* Station def:
     id      station id (drives updater switch + element ids)
     tile    library component name (ISO_SVGS key)
     label   printed under the tile
     origin  [x,y] in tile-local units (master px = origin * F)
     lane    'supply' | 'cold' | 'hot' | 'return' | 'riser'
     bubble  'up' | 'down' | 'left'  readout bubble placement
     tier    bubble tier (px of standoff)
     dx      bubble horizontal offset                              */
function buildSchematicCore(){
  const svg = document.getElementById('schematicSvg');
  const F = ISO.size / 512;
  const XS = ISO.xStep;
  const independent = config.ductType==='dual' && config.dualDuctIndependent;
  const sharedDual = config.ductType==='dual' && !independent;
  const hasReturn = config.airSystem==='return';
  const hasReturnFan = hasReturn && config.returnFanCount > 0;
  const wall = config.supplyFan==='wall';
  const fanTile = wall ? 'fan-wall' : 'supply-fan';
  const cfm = config.controlType==='cfm';

  // Lane bases in tile units. Return lane sits one riser-height below
  // the supply lane; the independent hot deck sits one more below that.
  const supBase = [80, 60];
  const retBase = [supBase[0], supBase[1] + 2 * ISO.vStep];
  const hotBase = independent
    ? (hasReturn ? [supBase[0] + XS[0], supBase[1] + XS[1] + 4 * ISO.vStep]
                 : [supBase[0] + XS[0], supBase[1] + XS[1] + 2 * ISO.vStep])
    : null;

  const stations = [];
  let uidc = 0;
  function add(lane, origin, id, tile, label, bubble, tier, dx){
    stations.push({ id, tile, label, origin, lane, bubble: bubble||'up', tier: tier||46, dx: dx||0, uid: 'st' + (uidc++) });
  }

  /* ----- supply / cold deck lane ----- */
  const sup = [];
  let sc = 0;
  const supAdd = (id, tile, label, bubble, tier, dx)=>{
    add('supply', [supBase[0] + sc*XS[0], supBase[1] + sc*XS[1]], id, tile, label, bubble, tier, dx);
    sc++;
  };
  const mixCol = 1; // mixbox column when return air
  if(config.includeOa) supAdd('oaDamper', 'louvered-damper', pn('Outside Air','OA') + ' INTAKE DAMPER');
  if(hasReturn) supAdd('mixbox', 'y-duct-splitter-vertical', 'MIXING BOX');
  supAdd('filter', 'filter-bank', independent ? 'FILTER BANK (COLD DECK)' : 'FILTER BANK');
  if(config.preheat) supAdd('preheat', 'reheat-coil', 'PREHEAT COIL');
  if(config.includeOa) supAdd('freezestat', 'freezestat-probe', 'FREEZESTAT (LOW LIMIT)');
  supAdd('supplyfan', fanTile, independent ? 'COLD DECK FAN' + (wall?' WALL':'') : 'SUPPLY FAN' + (wall?' WALL':''));
  const forkCol = sc; // shared dual: fork takes the next column
  if(sharedDual) supAdd('fork', 'dual-duct-splitter', 'COLD / HOT DECK SPLIT');
  if(config.coolingCoils==='dual'){
    supAdd('coil1', 'cold-coil', 'COOLING COIL 1');
    supAdd('coil2', 'cold-coil', 'COOLING COIL 2');
  } else {
    supAdd('cooling', 'cold-coil', 'COOLING COIL');
  }
  if(config.ductType==='dual'){
    if(config.steamHumid) supAdd('humid', 'duct-section', 'STEAM HUMIDIFIER');
    supAdd('coldDamper', 'louvered-damper', 'COLD DECK DAMPER');
  } else {
    if(config.reheat) supAdd('reheat', 'reheat-coil', 'REHEAT COIL');
    if(config.driveType==='starter') supAdd('supplydamper', 'louvered-damper', 'SUPPLY DUCT DAMPER');
    if(config.steamHumid) supAdd('humid', 'duct-section', 'STEAM HUMIDIFIER');
  }
  supAdd('satprobe', 'temp-humidity-probe', config.ductType==='dual' ? 'COLD DECK DISCHARGE' : 'DISCHARGE \u2192 ZONES');
  if(cfm) supAdd('velocity', 'air-velocity-sensor', 'AIRFLOW STATION');
  supAdd('hiprs', 'high-static-pressure-probe', 'HIGH STATIC (2/3 DUCT)');
  const supLastCol = sc - 1;

  /* ----- hot deck lane ----- */
  const hotBub = 'down';
  if(sharedDual){
    // bend bolts onto the fork's +Y branch; hot deck chains from the bend
    const forkOrigin = [supBase[0] + forkCol*XS[0], supBase[1] + forkCol*XS[1]];
    const bendOrigin = [forkOrigin[0] + ISO.branchPort[0] - ISO.bendRearPort[0],
                        forkOrigin[1] + ISO.branchPort[1] - ISO.bendRearPort[1]];
    add('hot', bendOrigin, 'bend', 'duct-bend-yx', 'HOT DECK TAKEOFF', 'down');
    let hc = 1;
    const hotAdd = (id, tile, label, tier)=>{
      add('hot', [bendOrigin[0] + hc*XS[0], bendOrigin[1] + hc*XS[1]], id, tile, label, hotBub, tier||46);
      hc++;
    };
    hotAdd('hotdeck', 'reheat-coil', 'HOT DECK HEATING COIL');
    hotAdd('hotDamper', 'louvered-damper', 'HOT DECK DAMPER');
    hotAdd('satprobeHot', 'temp-humidity-probe', 'HOT DECK DISCHARGE');
    hotAdd('hiprsHot', 'high-static-pressure-probe', 'HOT STATIC (2/3 DUCT)');
  } else if(independent){
    let hc = 0;
    const hotAdd = (id, tile, label, tier)=>{
      add('hot', [hotBase[0] + hc*XS[0], hotBase[1] + hc*XS[1]], id, tile, label, hotBub, tier||46);
      hc++;
    };
    if(config.includeOa) hotAdd('hotOaDamper', 'louvered-damper', pn('Outside Air','OA') + ' INTAKE DAMPER (HOT DECK)');
    if(hasReturn) hotAdd('hotMixbox', 'return-duct-splitter', 'MIXING BOX (HOT DECK)');
    hotAdd('hotFilter', 'filter-bank', 'FILTER BANK (HOT DECK)');
    if(config.includeOa) hotAdd('hotFreezestat', 'freezestat-probe', 'FREEZESTAT (HOT DECK)');
    hotAdd('hotdeckfan', fanTile, 'HOT DECK FAN' + (wall?' WALL':''));
    hotAdd('hotdeck', 'reheat-coil', 'HOT DECK HEATING COIL');
    hotAdd('hotDamper', 'louvered-damper', 'HOT DECK DAMPER');
    hotAdd('satprobeHot', 'temp-humidity-probe', 'HOT DECK DISCHARGE');
    hotAdd('hiprsHot', 'high-static-pressure-probe', 'HOT STATIC (2/3 DUCT)');
  }

  /* ----- return lane + risers ----- */
  const risers = [];
  if(hasReturn){
    // cold/supply riser: y-splitter (mixbox) -> vertical damper -> return-splitter
    const mixOrigin = [supBase[0] + mixCol*XS[0], supBase[1] + mixCol*XS[1]];
    const coldRiserLane = independent ? 'riserC' : 'riser';
    add(coldRiserLane, [mixOrigin[0], mixOrigin[1] + ISO.vStep], 'riser', 'vertical-louvered-damper', pn('Return Air','RA') + ' DAMPER', 'left', 30);
    risers.push({ col: mixCol, dir: 'up', id: 'flow_coldRiser', origin: [mixOrigin[0], mixOrigin[1] + ISO.vStep] });
    if(independent){
      // hot riser: y-splitter on the return lane drops to the hot deck mixbox
      const hotMixCol = 1; // hot lane mixbox column
      const yx = retBase[0] + (hotMixCol + 1)*XS[0];
      const yy = retBase[1] + (hotMixCol + 1)*XS[1];
      add('return', [yx, yy], 'ysplitHot', 'y-duct-splitter-vertical', 'RETURN TO HOT DECK', 'up', 46);
      add('riserH', [yx, yy + ISO.vStep], 'riserHot', 'vertical-louvered-damper', pn('Return Air','RA') + ' DAMPER (HOT DECK)', 'left', 30);
      risers.push({ col: hotMixCol + 1, dir: 'down', id: 'flow_hotRiser', origin: [yx, yy + ISO.vStep] });
    }
    let rc = 0;
    const retAdd = (id, tile, label, bubble, tier)=>{
      add('return', [retBase[0] + rc*XS[0], retBase[1] + rc*XS[1]], id, tile, label, bubble || (independent?'up':'down'), tier||46);
      rc++;
    };
    if(config.includeEa) retAdd('eadamper', 'louvered-damper', 'EXHAUST AIR (EA) DAMPER');
    // return splitter sits at the cold mixbox column
    while(rc < mixCol) retAdd('retDuct'+rc, 'duct-section', 'RETURN DUCT');
    retAdd('returnSplit', 'return-duct-splitter', 'RETURN / EXHAUST SPLIT');
    if(independent) rc++; // skip the ysplitHot column (already placed)
    if(hasReturnFan) retAdd('returnfan', 'return-fan', config.returnFan==='wall' ? 'RETURN FAN WALL' : 'RETURN FAN');
    retAdd('retDuctEnd', 'duct-section', 'RETURN DUCT');
    retAdd('raSensor', 'temp-humidity-probe', 'RETURN FROM SPACE');
  }

  /* ----- draw order -----
     Riser joints must stack: lower channel -> vertical damper -> upper
     channel, so the deck above a riser occludes its top flange and the
     riser occludes the rise of the deck below. Lanes barely overlap away
     from the risers, so ranking whole lanes this way is safe; columns
     stay in chain order via the origin tie-break. */
  const laneRank = independent
    ? { hot:0, riserH:1, return:2, riserC:3, supply:4 }
    : { return:0, riser:1, supply:2, hot:3 };
  stations.sort((a, b)=>{
    const ra = laneRank[a.lane] !== undefined ? laneRank[a.lane] : 5;
    const rb = laneRank[b.lane] !== undefined ? laneRank[b.lane] : 5;
    if(ra !== rb) return ra - rb;
    return (a.origin[1] - b.origin[1]) || (a.origin[0] - b.origin[0]);
  });

  /* ----- emit svg ----- */
  const T = (pt)=> [pt[0]*F, pt[1]*F];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  stations.forEach(st=>{
    minX = Math.min(minX, st.origin[0]); maxX = Math.max(maxX, st.origin[0] + 512);
    minY = Math.min(minY, st.origin[1]); maxY = Math.max(maxY, st.origin[1] + 512);
  });

  let s = '';
  // pass 1: equipment tiles
  stations.forEach(st=>{
    const [x, y] = T(st.origin);
    let overlay = isoBadgeMarkup();
    if(st.id==='supplyfan' && config.supplyFanCount > 1) overlay += isoFanPipsMarkup(sim.supplyFans, 'supply');
    if(st.id==='hotdeckfan' && config.supplyFanCount > 1) overlay += isoFanPipsMarkup(sim.hotDeckFans, 'hotdeck');
    if(st.id==='returnfan' && config.returnFanCount > 1) overlay += isoFanPipsMarkup(sim.returnFans, 'return');
    const isWallFan = st.id==='returnfan' ? config.returnFan==='wall' : wall;
    if((st.id==='supplyfan' || st.id==='hotdeckfan' || st.id==='returnfan') && config.driveType==='vfd' && !isWallFan) overlay += vfdOverlayMarkup('vfd_'+st.id);
    if(st.id==='preheat' && config.preheatBoosterPump) overlay += pumpOverlayMarkup('pump_preheat');
    if(st.id==='humid') overlay += steamOverlayMarkup('steam_humid');
    s += '<g id="st_' + st.id + '" class="iso-station" transform="translate(' + x + ',' + y + ')">'
      + isoTileSvg(st.tile, st.uid, ISO.size)
      + '<g class="iso-overlay" pointer-events="none">' + overlay + '</g>'
      + '</g>';
  });

  // pass 2: flow ribbons, labels, safety badges, readout anchors
  const ribbons = [];
  function laneRibbon(id, fromOrigin, toOrigin, rev){
    const a = T([fromOrigin[0] + ISO.roof[0], fromOrigin[1] + ISO.roof[1]]);
    const b = T([toOrigin[0] + ISO.roof[0], toOrigin[1] + ISO.roof[1]]);
    ribbons.push({ id, d: 'M ' + a[0] + ' ' + a[1] + ' L ' + b[0] + ' ' + b[1], rev: !!rev, tip: rev ? a : b });
  }
  function riserRibbon(id, origin, dir){
    const x = (origin[0] + 392) * F;
    const yTop = (origin[1] + 96) * F, yBot = (origin[1] + 380) * F;
    ribbons.push({ id, d: 'M ' + x + ' ' + yBot + ' L ' + x + ' ' + yTop, rev: dir === 'up', tip: dir === 'up' ? [x, yTop] : [x, yBot] });
  }
  const stById = {};
  stations.forEach(st=>{ stById[st.id] = st; });
  const sup0 = stById['oaDamper'] || stById['mixbox'] || stById['filter'];
  if(sharedDual){
    laneRibbon('flow_preForkSupply', sup0.origin, [supBase[0] + forkCol*XS[0], supBase[1] + forkCol*XS[1]]);
    laneRibbon('flow_coldSupply', [supBase[0] + (forkCol+1)*XS[0], supBase[1] + (forkCol+1)*XS[1]], stById['hiprs'].origin);
    laneRibbon('flow_hotSupply', stById['bend'].origin, stById['hiprsHot'].origin);
  } else {
    laneRibbon('flow_coldSupply', sup0.origin, stById['hiprs'].origin);
    if(independent) laneRibbon('flow_hotSupply', stById[config.includeOa?'hotOaDamper':'hotFilter'].origin, stById['hiprsHot'].origin);
  }
  risers.forEach(r=> riserRibbon(r.id, r.origin, r.dir));
  if(hasReturn){
    const split = stById['returnSplit'];
    const last = stations.filter(st=>st.lane==='return').pop();
    laneRibbon('flow_returnMain', last.origin, split.origin, true);
    if(config.includeEa && stById['eadamper']) laneRibbon('flow_returnExhaust', split.origin, stById['eadamper'].origin, true);
  }
  ribbons.forEach(r=>{
    s += '<g id="' + r.id + '" class="flow-zone"><path class="flow-ribbon' + (r.rev?' flow-ribbon-rev':'') + '" d="' + r.d + '"/>'
      + '<polygon class="flow-tip" points="0,-4.5 9,0 0,4.5" transform="translate(' + r.tip[0] + ',' + r.tip[1] + ') rotate(' + (r.rev ? 210 : 30) + ')"/></g>';
  });

  stations.forEach(st=>{
    const [x, y] = T(st.origin);
    if(st.label) s += '<g id="lbl_' + st.id + '"><text class="iso-label" x="' + (x + 256*F) + '" y="' + (y + 512*F + 14) + '" text-anchor="middle">' + st.label + '</text></g>';
    // safety badge anchors
    if(st.id==='freezestat') s += '<g id="safety_frz" transform="translate(' + (x + 256*F) + ',' + (y + 118*F) + ')">' + safetyBadgeMarkup('safetyBadge_frz', 'FRZ') + '</g>';
    if(st.id==='hotFreezestat') s += '<g id="safety_frzHot" transform="translate(' + (x + 256*F) + ',' + (y + 118*F) + ')">' + safetyBadgeMarkup('safetyBadge_frzHot', 'FRZ') + '</g>';
    if(st.id==='hiprs') s += '<g id="safety_hiprs" transform="translate(' + (x + 256*F) + ',' + (y + 60*F) + ')">' + safetyBadgeMarkup('safetyBadge_hiprs', 'HI-PRS') + '</g>';
    if(st.id==='hiprsHot') s += '<g id="safety_hiprsHot" transform="translate(' + (x + 256*F) + ',' + (y + 60*F) + ')">' + safetyBadgeMarkup('safetyBadge_hiprsHot', 'HI-PRS') + '</g>';
    if(st.id==='preheat' && config.preheatAquastat) s += '<g id="safety_aqua" transform="translate(' + (x + 118*F) + ',' + (y + 420*F) + ')">' + safetyBadgeMarkup('safetyBadge_aqua', 'AQUA') + '</g>';
    s += '<g id="readout_' + st.id + '"></g>';
  });

  const padL = 46, padT = 118, padR = 56, padB = 96;
  const vbX = minX*F - padL, vbY = minY*F - padT;
  const vbW = (maxX - minX)*F + padL + padR, vbH = (maxY - minY)*F + padT + padB;
  svg.setAttribute('viewBox', vbX + ' ' + vbY + ' ' + vbW + ' ' + vbH);
  svg.setAttribute('data-orig-viewbox', vbX + ' ' + vbY + ' ' + vbW + ' ' + vbH);
  svg.innerHTML = s;

  window._schemItems = stations;
  window._schemStById = stById;
  window._schemF = F;
  window._schemIndependent = independent;
  window._schemSharedDual = sharedDual;
}

/* ---------------- live flow state ---------------- */
function computeFlowState(){
  const tripped = latched.freezestat||latched.highStatic||latched.aquastat||latched.hotFreezestat||manualSafety.fireAlarm||manualSafety.smokeDamperFail||manualSafety.doorOpen;
  const indep = config.ductType==='dual' && config.dualDuctIndependent;
  const sfRun = indep ? (sim.wantRunCold && sim.supplyFanPct > 5) : (sim.enabled && !tripped && sim.supplyFanPct > 5);
  const hdRun = indep ? (sim.wantRunHot && sim.hotDeckFanPct > 5) : (config.ductType==='dual' ? sfRun : (sim.enabled && !tripped && sim.hotDeckFanPct > 5));
  const rfFanRun = config.returnFanCount > 0 ? ((sim.wantRunCold || sim.wantRunHot) && sim.returnFanPct > 5) : false;
  const rfRun = config.returnFanCount > 0 ? rfFanRun : sfRun;
  const supplyDamperOpen = config.driveType==='starter' ? (sim.supplyDamperPos >= 5) : true;
  const coldDamperOpen = config.ductType==='dual' ? (sim.coldDeckDamperPos >= 5) : true;
  const hotDamperOpen = config.ductType==='dual' ? (sim.hotDeckDamperPos >= 5) : true;
  const raDamperOpen = (sim.raDamperPos >= 5);
  const hotRaDamperOpen = (sim.hotRaDamperPos >= 5);
  const eaDamperOpen = config.includeEa && (sim.eaDamperPos >= 5);
  const oaOpen = (sim.oaDamperPos >= 5);
  const hotOaOpen = (sim.hotOaDamperPos >= 5);
  const coldLane = sfRun && (config.ductType==='dual' ? coldDamperOpen : supplyDamperOpen);
  const hotLane = hdRun && hotDamperOpen;
  const retMain = config.returnFanCount > 0 ? rfRun : (rfRun && raDamperOpen);
  return { tripped, sfRun, hdRun, rfRun, supplyDamperOpen, coldDamperOpen, hotDamperOpen,
    raDamperOpen, hotRaDamperOpen, eaDamperOpen, oaOpen, hotOaOpen, coldLane, hotLane, retMain };
}

/* Ribbon + tile airflow gating; called from the render loop. */
function updateSchematicFlow(FS){
  FS = FS || computeFlowState();
  const svg = document.getElementById('schematicSvg');
  if(!svg) return;
  const setFlow = (id, on)=>{ const el = svg.querySelector('#'+id); if(el) el.classList.toggle('flow-running', !!on); };
  setFlow('flow_preForkSupply', FS.sfRun);
  setFlow('flow_coldSupply', FS.coldLane);
  setFlow('flow_hotSupply', FS.hotLane);
  setFlow('flow_coldRiser', FS.rfRun && FS.raDamperOpen);
  setFlow('flow_hotRiser', FS.rfRun && FS.hotRaDamperOpen);
  setFlow('flow_returnMain', FS.retMain);
  setFlow('flow_returnExhaust', FS.rfRun && FS.eaDamperOpen);
}

/* ---------------- live readouts + tile states ---------------- */
function updateSchematicReadouts(){
  if(!window._schemItems) return;
  const F = window._schemF;
  const indep = window._schemIndependent;
  const FS = computeFlowState();
  const stById = window._schemStById;

  const el = (id)=> document.getElementById('st_' + id);
  const roofPt = (st)=> [ (st.origin[0] + ISO.roof[0])*F, (st.origin[1] + ISO.roof[1])*F ];
  const botPt  = (st)=> [ (st.origin[0] + 256)*F, (st.origin[1] + 512)*F + 8 ];
  const leftPt = (st)=> [ (st.origin[0] + 128)*F, (st.origin[1] + 256)*F ];

  function writeBubble(st, lines, accent){
    const g = document.getElementById('readout_' + st.id);
    if(!g || !lines) return;
    let html = '';
    if(st.bubble === 'down'){ const [x,y] = botPt(st); html = bubbleDown(x, y, st.tier, st.label, lines, accent, st.dx); }
    else if(st.bubble === 'left'){ const [x,y] = leftPt(st); html = bubbleLeft(x, y, -118, st.label, lines, accent); }
    else { const [x,y] = roofPt(st); html = bubble(x, y, st.tier, st.label, lines, accent, st.dx); }
    setHtmlCached(g, html);
  }

  /* ----- tile states ----- */
  const dualCoils = config.coolingCoils==='dual';
  const coil1Alarm = activeFaults.coil1ValveStuck!==undefined ? 'STUCK' : (activeFaults.coil1NoFlow ? 'NO FLOW' : null);
  const coil2Alarm = activeFaults.coil2ValveStuck!==undefined ? 'STUCK' : (activeFaults.coil2NoFlow ? 'NO FLOW' : null);

  if(stById['oaDamper']) isoSet(el('oaDamper'), { frozen: isoDamperDelay(sim.oaDamperPos), flow: FS.sfRun && FS.oaOpen,
    alarm: activeFaults.oaDamperStuck!==undefined ? 'STUCK' : null });
  if(stById['hotOaDamper']) isoSet(el('hotOaDamper'), { frozen: isoDamperDelay(sim.hotOaDamperPos), flow: FS.hdRun && FS.hotOaOpen,
    alarm: activeFaults.hotOaDamperStuck!==undefined ? 'STUCK' : null });
  if(stById['mixbox']) isoSet(el('mixbox'), { flow: true, flowRear: FS.sfRun && FS.oaOpen, flowDown: FS.rfRun && FS.raDamperOpen, flowMain: FS.coldLane });
  if(stById['hotMixbox']) isoSet(el('hotMixbox'), { flow: FS.hotLane, flowRear: FS.rfRun && FS.hotRaDamperOpen });
  if(stById['ysplitHot']) isoSet(el('ysplitHot'), { flow: FS.retMain, flowDown: FS.rfRun && FS.hotRaDamperOpen, flowMain: FS.retMain });
  if(stById['filter']) isoSet(el('filter'), { flow: FS.coldLane, dirty: !!activeFaults.dirtyFilter });
  if(stById['hotFilter']) isoSet(el('hotFilter'), { flow: FS.hotLane, dirty: !!activeFaults.hotDeckDirtyFilter });
  if(stById['preheat']){
    isoSet(el('preheat'), { flow: FS.coldLane, active: sim.preheatValve > 2,
      alarm: activeFaults.preheatValveStuck!==undefined ? 'STUCK' : (activeFaults.preheatNoFlow ? 'NO FLOW' : null) });
    pumpOverlaySet(document.getElementById('pump_preheat'), activeFaults.boosterPumpFail ? 'fail' : (sim.boosterPumpRun ? 'run' : 'off'));
    safetyBadgeSet('safetyBadge_aqua', latched.aquastat);
  }
  safetyBadgeSet('safetyBadge_frz', latched.freezestat);
  safetyBadgeSet('safetyBadge_frzHot', latched.hotFreezestat);
  safetyBadgeSet('safetyBadge_hiprs', latched.highStatic);
  safetyBadgeSet('safetyBadge_hiprsHot', latched.highStatic);

  function fanTile(id, fans, pct, laneOn){
    const stEl = el(id);
    if(!stEl) return;
    const anyRun = fans.length ? fans.some(f=>f.run && !f.fail) : pct > 5;
    const allFail = fans.length && fans.every(f=>f.fail);
    isoSet(stEl, {
      paused: !anyRun,
      fanDur: isoFanDur(pct),
      flow: laneOn,
      cells: fans.length ? fans.map(f=>({run:f.run, fail:f.fail})) : null,
      alarm: (fans.length===1 && fans[0].fail) || allFail ? 'FAULT' : null
    });
    if(fans.length > 1) isoUpdatePips(stEl, fans, id==='supplyfan'?'supply':(id==='returnfan'?'return':'hotdeck'));
    vfdOverlaySet(document.getElementById('vfd_' + id), pct);
  }
  fanTile('supplyfan', sim.supplyFans, sim.supplyFanPct, FS.coldLane);
  if(indep) fanTile('hotdeckfan', sim.hotDeckFans, sim.hotDeckFanPct, FS.hotLane);
  if(config.airSystem==='return' && config.returnFanCount > 0) fanTile('returnfan', sim.returnFans, sim.returnFanPct, FS.retMain);

  if(stById['cooling']) isoSet(el('cooling'), { flow: FS.coldLane, active: sim.coil1Valve > 2, alarm: coil1Alarm });
  if(stById['coil1']) isoSet(el('coil1'), { flow: FS.coldLane, active: sim.coil1Valve > 2, alarm: coil1Alarm });
  if(stById['coil2']) isoSet(el('coil2'), { flow: FS.coldLane, active: sim.coil2Valve > 2, alarm: coil2Alarm });
  if(stById['reheat']) isoSet(el('reheat'), { flow: FS.coldLane, active: sim.reheatValve > 2,
    alarm: activeFaults.reheatValveStuck!==undefined ? 'STUCK' : (activeFaults.reheatNoFlow ? 'NO FLOW' : null) });
  if(stById['hotdeck']) isoSet(el('hotdeck'), { flow: FS.hotLane, active: sim.hotDeckValve > 2,
    alarm: activeFaults.hotDeckValveStuck!==undefined ? 'STUCK' : null });
  if(stById['supplydamper']) isoSet(el('supplydamper'), { frozen: isoDamperDelay(sim.supplyDamperPos), flow: FS.sfRun,
    alarm: activeFaults.supplyDamperStuck!==undefined ? 'STUCK' : null });
  if(stById['coldDamper']) isoSet(el('coldDamper'), { frozen: isoDamperDelay(sim.coldDeckDamperPos), flow: FS.sfRun,
    alarm: activeFaults.coldDeckDamperStuck!==undefined ? 'STUCK' : null });
  if(stById['hotDamper']) isoSet(el('hotDamper'), { frozen: isoDamperDelay(sim.hotDeckDamperPos), flow: FS.hdRun,
    alarm: activeFaults.hotDeckDamperStuck!==undefined ? 'STUCK' : null });
  if(stById['eadamper']) isoSet(el('eadamper'), { frozen: isoDamperDelay(sim.eaDamperPos), flow: FS.rfRun,
    alarm: activeFaults.eaDamperStuck!==undefined ? 'STUCK' : null });
  if(stById['riser']) isoSet(el('riser'), { frozen: isoDamperDelay(sim.raDamperPos), flow: FS.rfRun });
  if(stById['riserHot']) isoSet(el('riserHot'), { frozen: isoDamperDelay(sim.hotRaDamperPos), flow: FS.rfRun });
  if(stById['humid']) isoSet(el('humid'), { flow: FS.coldLane,
    alarm: activeFaults.humidValveStuck!==undefined ? 'STUCK' : (activeFaults.humidNoSteam ? 'NO STEAM' : null) });
  if(stById['humid']) steamOverlaySet(document.getElementById('steam_humid'), sim.humidValve > 2 && !activeFaults.humidNoSteam);
  if(stById['fork']) isoSet(el('fork'), { flowRear: FS.sfRun, flowMain: FS.coldLane || FS.hotLane });
  if(stById['bend']) isoSet(el('bend'), { flow: FS.hotLane });
  if(stById['returnSplit']) isoSet(el('returnSplit'), { flowRear: FS.retMain, flowMain: (FS.rfRun && FS.raDamperOpen) || (FS.rfRun && FS.eaDamperOpen) });

  /* ----- live probe displays ----- */
  const effSaRH = sim.W_supply ? rhFromW(sim.raTemp || 72, sim.W_supply) * 100 : sim.saRH * 100;
  if(stById['satprobe']){
    const sat = config.ductType==='dual' ? sim.coldDeckTemp : sim.satDisplayTemp;
    isoSet(el('satprobe'), { texts: [[0, fmt(sat,0) + '\u00b0F'], [1, fmt(effSaRH,0) + '%']] });
  }
  if(stById['satprobeHot']){
    isoSet(el('satprobeHot'), { texts: [[0, fmt(sim.hotDeckTemp,0) + '\u00b0F'], [1, fmt(rhFromW(sim.hotDeckTemp, sim.W_supply)*100,0) + '%']] });
  }
  if(stById['velocity']){
    const sharedFan = config.ductType==='dual' && !indep;
    const cfmTot = sharedFan ? (sim.supplyCfm + (sim.hotDeckCfm || 0)) : sim.supplyCfm;
    isoSet(el('velocity'), { flow: FS.coldLane, texts: [[0, fmt(cfmTot / 4.0, 0)]] });
  }
  if(stById['raSensor']){
    isoSet(el('raSensor'), { texts: [[0, fmt(sim.raDisplayTemp,0) + '\u00b0F'], [1, fmt(sim.raRH*100,0) + '%']] });
  }

  /* ----- readout bubbles ----- */
  if(stById['oaDamper']) writeBubble(stById['oaDamper'],
    ['OAT ' + fmt(sim.oat,1) + '\u00b0F', 'OAH ' + fmt(sim.oaRH*100,0) + '%', 'OA DPR ' + fmt(sim.oaDamperPos,0) + '%', 'OA ' + fmt(sim.oaCfm,0) + ' CFM']);
  if(stById['hotOaDamper']) writeBubble(stById['hotOaDamper'],
    ['OAT ' + fmt(sim.oat,1) + '\u00b0F', 'OAH ' + fmt(sim.oaRH*100,0) + '%', 'OA DPR ' + fmt(sim.hotOaDamperPos,0) + '%', 'OA ' + fmt(sim.hotOaCfm,0) + ' CFM']);
  if(stById['mixbox']) writeBubble(stById['mixbox'], ['MAT', fmt(sim.maTemp,1) + '\u00b0F']);
  if(stById['hotMixbox']) writeBubble(stById['hotMixbox'], ['MAT', fmt(sim.hotMaTemp,1) + '\u00b0F']);
  if(stById['filter']) writeBubble(stById['filter'], ['FILTER', activeFaults.dirtyFilter ? 'DIRTY' : 'CLEAN'], activeFaults.dirtyFilter ? '#d78a2b' : null);
  if(stById['hotFilter']) writeBubble(stById['hotFilter'], ['FILTER', activeFaults.hotDeckDirtyFilter ? 'DIRTY' : 'CLEAN'], activeFaults.hotDeckDirtyFilter ? '#d78a2b' : null);
  if(stById['preheat']) writeBubble(stById['preheat'],
    ['PHC VALVE', fmt(sim.preheatValve,0) + '%', 'PHC-LAT ' + fmt(sim.preheatLvg,1) + '\u00b0F'], sim.preheatValve > 2 ? '#d78a2b' : null);
  if(stById['cooling']) writeBubble(stById['cooling'], ['CLG VALVE', fmt(sim.coil1Valve,0) + '%'], '#2b6cb0');
  if(stById['coil1']) writeBubble(stById['coil1'], ['CLG VLV 1', fmt(sim.coil1Valve,0) + '%'], '#2b6cb0');
  if(stById['coil2']) writeBubble(stById['coil2'], ['CLG VLV 2', fmt(sim.coil2Valve,0) + '%'], '#2b6cb0');
  if(stById['reheat']) writeBubble(stById['reheat'],
    ['RHT VALVE', fmt(sim.reheatValve,0) + '%', 'RHT-LAT ' + fmt(sim.satDisplayTemp,1) + '\u00b0F'], sim.reheatValve > 2 ? '#d78a2b' : null);
  if(stById['hotdeck']) writeBubble(stById['hotdeck'],
    ['HD VALVE', fmt(sim.hotDeckValve,0) + '%', 'HD-LAT ' + fmt(sim.hotDeckTemp,1) + '\u00b0F'], '#c0392b');
  if(stById['supplydamper']) writeBubble(stById['supplydamper'], ['SPLY DPR', fmt(sim.supplyDamperPos,0) + '%']);
  if(stById['coldDamper']) writeBubble(stById['coldDamper'], ['CD DPR', fmt(sim.coldDeckDamperPos,0) + '%']);
  if(stById['hotDamper']) writeBubble(stById['hotDamper'], ['HD DPR', fmt(sim.hotDeckDamperPos,0) + '%']);
  if(stById['eadamper']) writeBubble(stById['eadamper'], ['EA DPR ' + fmt(sim.eaDamperPos,0) + '%', fmt(sim.exhaustCfm,0) + ' CFM']);
  if(stById['riser']) writeBubble(stById['riser'], ['RA DPR', fmt(sim.raDamperPos,0) + '%']);
  if(stById['riserHot']) writeBubble(stById['riserHot'], ['RA DPR', fmt(sim.hotRaDamperPos,0) + '%']);
  if(stById['humid']) writeBubble(stById['humid'], ['SA-RH ' + fmt(effSaRH,0) + '%', 'VLV ' + fmt(sim.humidValve,0) + '%']);
  if(stById['supplyfan']){
    const sharedFan = config.ductType==='dual' && !indep;
    const fanCfm = sharedFan ? (sim.supplyCfm + (sim.hotDeckCfm || 0)) : sim.supplyCfm;
    writeBubble(stById['supplyfan'],
      [(indep?'CD FAN ':'SF ') + fmt(sim.supplyFanPct,0) + '%', fmt(fanCfm,0) + ' CFM', 'SP ' + fmt(indep ? (sim.sp23||0) : (sim.spBeforeDisplay||0), 2) + '"']);
  }
  if(stById['hotdeckfan']) writeBubble(stById['hotdeckfan'], ['HDF ' + fmt(sim.hotDeckFanPct,0) + '%', fmt(sim.hotDeckCfm,0) + ' CFM']);
  if(stById['returnfan']) writeBubble(stById['returnfan'], ['RF ' + fmt(sim.returnFanPct,0) + '%', fmt(sim.returnCfm,0) + ' CFM']);
  if(stById['raSensor']) writeBubble(stById['raSensor'], ['RA-T ' + fmt(sim.raDisplayTemp,1) + '\u00b0F', 'RA-RH ' + fmt(sim.raRH*100,0) + '%']);
  if(stById['satprobe']){
    const deckSp = config.ductType==='dual' ? (sim.spDeckCold || 0) : (sim.spBeforeDisplay || 0);
    writeBubble(stById['satprobe'],
      [(config.ductType==='dual'?'CD-SAT ':'SAT ') + fmt(config.ductType==='dual'?sim.coldDeckTemp:sim.satDisplayTemp,1) + '\u00b0F',
       'SA-RH ' + fmt(effSaRH,0) + '%', fmt(sim.supplyCfm,0) + ' CFM', 'SP ' + fmt(deckSp, 2) + '"'], '#2b6cb0');
  }
  if(stById['satprobeHot']){
    writeBubble(stById['satprobeHot'],
      ['HD-SAT ' + fmt(sim.hotDeckTemp,1) + '\u00b0F', 'HD-RH ' + fmt(rhFromW(sim.hotDeckTemp, sim.W_supply)*100,0) + '%',
       fmt(sim.hotDeckCfm,0) + ' CFM', 'SP ' + fmt(sim.spDeckHot || 0, 2) + '"']);
  }
  if(stById['velocity']){
    const sharedFan = config.ductType==='dual' && !indep;
    const cfmTot = sharedFan ? (sim.supplyCfm + (sim.hotDeckCfm || 0)) : sim.supplyCfm;
    writeBubble(stById['velocity'], ['SA FLOW', fmt(cfmTot,0) + ' CFM']);
  }
  if(stById['hiprs']){
    const sp23 = sim.sp23 !== undefined ? sim.sp23 : sp.highStaticSP * 0.9;
    const v = config.ductType==='dual' ? (sim.sp23Cold !== undefined ? sim.sp23Cold : sp23) : sp23;
    writeBubble(stById['hiprs'], ['SP (2/3 DUCT)', fmt(v, 2) + '" w.c.']);
  }
  if(stById['hiprsHot']){
    writeBubble(stById['hiprsHot'], ['SP (2/3 DUCT)', fmt(sim.sp23Hot !== undefined ? sim.sp23Hot : 0, 2) + '" w.c.']);
  }

  updateSchematicFlow(FS);
}

function buildSchematic(){
  buildSchematicCore();
  applyAllLayoutOverrides();
  renderCustomElements();
  attachLayoutDragging();
  enablePanZoom();
}

/* ---------------- pan / zoom (viewBox based) ---------------- */
function enablePanZoom(){
  const svg = document.getElementById('schematicSvg');
  if(!svg || svg._panZoomBound) return;
  svg._panZoomBound = true;
  let vb = svg.getAttribute('viewBox').split(' ').map(Number);
  let isPanning = false, startX, startY, startVb;
  let lastDist = 0;

  function setViewBox(vbArr){
    vb = vbArr;
    svg.setAttribute('viewBox', vb.join(' '));
  }
  function readVb(){
    vb = svg.getAttribute('viewBox').split(' ').map(Number);
    return vb;
  }
  function currentBase(){
    return (svg.getAttribute('data-orig-viewbox') || svg.getAttribute('viewBox')).split(' ').map(Number);
  }
  function zoomBy(scale){
    readVb();
    const nw = Math.max(100, vb[2] * scale);
    const nh = Math.max(100, vb[3] * scale);
    const nx = vb[0] + (vb[2] - nw) * 0.5;
    const ny = vb[1] + (vb[3] - nh) * 0.5;
    setViewBox([nx, ny, nw, nh]);
  }

  const btnIn = document.getElementById('btnZoomIn');
  if(btnIn && !btnIn._bound){ btnIn._bound = true; btnIn.addEventListener('click', () => zoomBy(1/1.25)); }
  const btnOut = document.getElementById('btnZoomOut');
  if(btnOut && !btnOut._bound){ btnOut._bound = true; btnOut.addEventListener('click', () => zoomBy(1.25)); }
  const btnReset = document.getElementById('btnZoomReset');
  if(btnReset && !btnReset._bound){
    btnReset._bound = true;
    btnReset.addEventListener('click', () => setViewBox(currentBase()));
  }
  const btnMax = document.getElementById('btnMaximize');
  if(btnMax && !btnMax._bound){
    btnMax._bound = true;
    btnMax.addEventListener('click', () => {
      if(typeof openSchematicModal === 'function') openSchematicModal();
    });
  }

  svg.addEventListener('wheel', e => {
    e.preventDefault();
    readVb();
    const rect = svg.getBoundingClientRect();
    const fx = (e.clientX - rect.left) / rect.width;
    const fy = (e.clientY - rect.top) / rect.height;
    const scale = e.deltaY > 0 ? 1.12 : 1/1.12;
    const nw = Math.max(100, vb[2] * scale);
    const nh = Math.max(100, vb[3] * scale);
    const nx = vb[0] + (vb[2] - nw) * fx;
    const ny = vb[1] + (vb[3] - nh) * fy;
    setViewBox([nx, ny, nw, nh]);
  }, { passive: false });

  svg.addEventListener('mousedown', e => {
    if(e.button !== 0) return;
    readVb();
    isPanning = true;
    startX = e.clientX; startY = e.clientY;
    startVb = [...vb];
    svg.style.cursor = 'grabbing';
  });

  window.addEventListener('mousemove', e => {
    if(!isPanning) return;
    const rect = svg.getBoundingClientRect();
    const dx = (e.clientX - startX) / rect.width * vb[2];
    const dy = (e.clientY - startY) / rect.height * vb[3];
    setViewBox([startVb[0] - dx, startVb[1] - dy, vb[2], vb[3]]);
  });

  window.addEventListener('mouseup', () => {
    if(isPanning){ isPanning = false; svg.style.cursor = ''; }
  });

  svg.addEventListener('dblclick', () => setViewBox(currentBase()));

  svg.addEventListener('touchstart', e => {
    if(e.touches.length === 1){
      readVb();
      isPanning = true;
      startX = e.touches[0].clientX; startY = e.touches[0].clientY;
      startVb = [...vb];
    } else if(e.touches.length === 2){
      isPanning = false;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      lastDist = Math.sqrt(dx*dx + dy*dy);
    }
  }, { passive: true });

  svg.addEventListener('touchmove', e => {
    if(e.touches.length === 1 && isPanning){
      const rect = svg.getBoundingClientRect();
      const dx = (e.touches[0].clientX - startX) / rect.width * vb[2];
      const dy = (e.touches[0].clientY - startY) / rect.height * vb[3];
      setViewBox([startVb[0] - dx, startVb[1] - dy, vb[2], vb[3]]);
    } else if(e.touches.length === 2){
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.sqrt(dx*dx + dy*dy);
      if(lastDist > 0){
        const scale = lastDist / dist;
        const rect = svg.getBoundingClientRect();
        const fx = ((e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left) / rect.width;
        const fy = ((e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top) / rect.height;
        const nw = Math.max(100, vb[2] * scale);
        const nh = Math.max(100, vb[3] * scale);
        const nx = vb[0] + (vb[2] - nw) * fx;
        const ny = vb[1] + (vb[3] - nh) * fy;
        setViewBox([nx, ny, nw, nh]);
      }
      lastDist = dist;
    }
  }, { passive: true });

  svg.addEventListener('touchend', () => { isPanning = false; lastDist = 0; }, { passive: true });
}
