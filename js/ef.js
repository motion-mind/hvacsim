/* ============================================================
   EXHAUST FAN TAB — rendering (isometric library tiles)
   EF-1 lead/lag: two fan lanes (damper -> fan -> exhaust).
   The graphic builds once per configuration; frames only push
   live state into the tiles via isoSet().
   ============================================================ */
const EF_TILE = 118;
const EF_F = EF_TILE / 512;

function buildEfGraphic(){
  const el = document.getElementById('efGraphicContainer');
  if(!el || !sim.ef) return;
  const step = [232.6 * EF_F, 134.3 * EF_F];
  const laneA = [26, 16];
  const laneB = [26, 16 + 150];
  let s = '';
  [['A', laneA], ['B', laneB]].forEach(([tag, base])=>{
    const dmpUid = 'efDmp' + tag, fanUid = 'efFan' + tag;
    s += '<g id="efDmpWrap' + tag + '" class="iso-station" transform="translate(' + base[0] + ',' + base[1] + ')">'
      + isoTileSvg('louvered-damper', dmpUid, EF_TILE)
      + '<g class="iso-overlay" pointer-events="none">' + isoBadgeMarkup() + '</g></g>';
    s += '<g id="efFanWrap' + tag + '" class="iso-station" transform="translate(' + (base[0]+step[0]) + ',' + (base[1]+step[1]) + ')">'
      + isoTileSvg('supply-fan', fanUid, EF_TILE)
      + '<g class="iso-overlay" pointer-events="none">' + isoBadgeMarkup() + '</g></g>';
    // end-switch badge anchored above the damper
    s += '<g id="efSwBadge' + tag + '" transform="translate(' + (base[0] + 256*EF_F) + ',' + (base[1] + 40*EF_F) + ')">'
      + '<rect x="-17" y="-8" width="34" height="14" rx="3" class="ef-sw-bg"/>'
      + '<text x="0" y="2.5" class="ef-sw-txt" text-anchor="middle">SW ' + tag + '</text></g>';
    s += '<text class="iso-label" x="' + (base[0] + 256*EF_F) + '" y="' + (base[1] + EF_TILE + 12) + '" text-anchor="middle">DMP ' + tag + ' <tspan id="efDmpPct' + tag + '">0%</tspan></text>';
    s += '<text class="iso-label" x="' + (base[0] + step[0] + 256*EF_F) + '" y="' + (base[1] + step[1] + EF_TILE + 12) + '" text-anchor="middle">EF-' + tag + '</text>';
  });
  // exhaust stub arrows on the right of each fan
  const exitA = [laneA[0] + 2*step[0] + 118, laneA[1] + 2*step[1] + 60];
  const exitB = [laneB[0] + 2*step[0] + 118, laneB[1] + 2*step[1] + 60];
  s += '<g id="efFlowA" class="flow-zone"><path class="flow-ribbon" d="M ' + exitA[0] + ' ' + exitA[1] + ' L ' + (exitA[0]+34) + ' ' + (exitA[1]+20) + '"/></g>';
  s += '<g id="efFlowB" class="flow-zone"><path class="flow-ribbon" d="M ' + exitB[0] + ' ' + exitB[1] + ' L ' + (exitB[0]+34) + ' ' + (exitB[1]+20) + '"/></g>';
  s += '<text class="iso-label" x="' + (exitA[0] + 40) + '" y="' + (exitA[1] + 8) + '">EXH</text>';
  s += '<text class="iso-label" x="' + (exitB[0] + 40) + '" y="' + (exitB[1] + 8) + '">EXH</text>';
  const w = 320, h = 330;
  el.innerHTML = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" style="display:block;">'
    + '<text x="8" y="' + (laneA[1] + 60) + '" class="iso-label">FROM</text>'
    + '<text x="8" y="' + (laneA[1] + 72) + '" class="iso-label">VAVs</text>'
    + '<path d="M 30 ' + (laneA[1] + 66) + ' L ' + (laneA[0] + 20) + ' ' + (laneA[1] + 74) + '" class="ef-duct-line"/>'
    + '<path d="M 30 ' + (laneA[1] + 66) + ' L ' + (laneB[0] + 20) + ' ' + (laneB[1] + 74) + '" class="ef-duct-line"/>'
    + s + '</svg>';
  el.dataset.efBuilt = '1';
}

function updateEfGraphic(){
  const ef = sim.ef;
  if(!ef) return;
  [['A', ef.fanA], ['B', ef.fanB]].forEach(([tag, fan])=>{
    const dmpEl = document.getElementById('efDmpWrap' + tag);
    const fanEl = document.getElementById('efFanWrap' + tag);
    isoSet(dmpEl, { frozen: isoDamperDelay(fan.damperPos), flow: fan.run && !fan.fail,
      alarm: (tag==='A' ? activeFaults.efDprAFail : activeFaults.efDprBFail) ? 'STUCK' : null });
    isoSet(fanEl, { paused: !fan.run || fan.fail, flow: fan.run && !fan.fail,
      alarm: fan.fail ? 'FAULT' : null });
    const badge = document.getElementById('efSwBadge' + tag);
    if(badge) badge.classList.toggle('sw-made', !!fan.endSwitch);
    const pct = document.getElementById('efDmpPct' + tag);
    if(pct) pct.textContent = fmt(fan.damperPos, 0) + '%';
    const flow = document.getElementById('efFlow' + tag);
    if(flow) flow.classList.toggle('flow-running', !!(fan.run && !fan.fail && fan.damperPos > 5));
  });
}

function renderExhaustFanTab(){
  const el = document.getElementById('efGraphicContainer');
  if(!el || !sim.ef) return;
  const ef = sim.ef;

  const leadSelect = document.getElementById('efLeadSelect');
  if(leadSelect) leadSelect.value = ef.activeFan;

  const totalCfmVal = document.getElementById('efTotalCfm');
  if(totalCfmVal) totalCfmVal.textContent = fmt(ef.cfm, 0) + ' CFM';

  const systemStatusVal = document.getElementById('efSystemStatus');
  if(systemStatusVal){
    if(ef.fanA.fail && ef.fanB.fail){ systemStatusVal.textContent = 'FAULT'; systemStatusVal.style.color = 'var(--red)'; }
    else if(ef.fanA.run || ef.fanB.run){ systemStatusVal.textContent = 'RUNNING'; systemStatusVal.style.color = 'var(--green)'; }
    else if(ef.switching){ systemStatusVal.textContent = 'SWITCHING'; systemStatusVal.style.color = 'var(--amber)'; }
    else { systemStatusVal.textContent = 'OFF'; systemStatusVal.style.color = 'var(--text-faint)'; }
  }

  const dprA = document.getElementById('efDprA'); if(dprA) dprA.textContent = fmt(ef.fanA.damperPos, 0) + '%';
  const dprB = document.getElementById('efDprB'); if(dprB) dprB.textContent = fmt(ef.fanB.damperPos, 0) + '%';
  const swA = document.getElementById('efSwA'); if(swA) swA.textContent = ef.fanA.endSwitch ? 'YES' : 'NO';
  const swB = document.getElementById('efSwB'); if(swB) swB.textContent = ef.fanB.endSwitch ? 'YES' : 'NO';
  const runA = document.getElementById('efRunA'); if(runA) runA.textContent = ef.fanA.run ? 'RUN' : 'OFF';
  const runB = document.getElementById('efRunB'); if(runB) runB.textContent = ef.fanB.run ? 'RUN' : 'OFF';
  const fltA = document.getElementById('efFltA'); if(fltA) fltA.textContent = ef.fanA.fail ? 'FAULT' : 'OK';
  const fltB = document.getElementById('efFltB'); if(fltB) fltB.textContent = ef.fanB.fail ? 'FAULT' : 'OK';

  const ma = document.getElementById('btnToggleFltMotorA'); if(ma) ma.classList.toggle('danger', ef.fanA.fail);
  const mb = document.getElementById('btnToggleFltMotorB'); if(mb) mb.classList.toggle('danger', ef.fanB.fail);
  const da = document.getElementById('btnToggleFltDprA'); if(da) da.classList.toggle('danger', !!activeFaults.efDprAFail);
  const db = document.getElementById('btnToggleFltDprB'); if(db) db.classList.toggle('danger', !!activeFaults.efDprBFail);

  if(el.dataset.efBuilt !== '1') buildEfGraphic();
  updateEfGraphic();
}
