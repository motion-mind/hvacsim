/* ============================================================
   VAV TAB — rendering, fault management, scenario management
   ============================================================ */
let vavTerminalBoxNum = 1;

function populateVavFaultPicker(){
  const boxSel = document.getElementById('vavFaultBox');
  const typeSel = document.getElementById('vavFaultPicker');
  if(!boxSel || !typeSel) return;
  if(boxSel.innerHTML === '' && sim.vav){
    sim.vav.forEach((box, i)=>{ boxSel.innerHTML += '<option value="'+(i+1)+'">'+box.id+'</option>'; });
  }
  const boxNum = parseInt(boxSel.value) || 1;
  const box = sim.vav && sim.vav[boxNum-1];
  if(!box) return;
  const types = vavFaultTypesFor(box);
  typeSel.innerHTML = types.map(t=>'<option value="'+t.id+'">'+t.label+'</option>').join('');
}

function applyVavFaultById(typeId, boxNum){
  const box = sim.vav[boxNum-1];
  const t = vavFaultTypesFor(box).find(x=>x.id===typeId);
  if(!t) return;
  t.apply(boxNum);
  currentVavFaultDesc.push({label:(box ? box.id : 'VAV-'+boxNum)+': '+t.label, desc:t.desc});
  renderVavActiveFaults();
}

function clearVavFaults(){
  Object.keys(activeFaults).forEach(k=>{ if(k.indexOf('vav')===0) delete activeFaults[k]; });
  currentVavFaultDesc = [];
  renderVavActiveFaults();
}

function renderVavActiveFaults(){
  const list = document.getElementById('vavActiveFaultList');
  if(!list) return;
  if(activeVavScenario){
    list.innerHTML = '<span>Scenario in progress — diagnose the zone using its readings (see the VAV Troubleshooting Scenario panel above).</span>';
    return;
  }
  if(currentVavFaultDesc.length===0){ list.innerHTML = '<span>No active VAV faults.</span>'; return; }
  list.innerHTML = currentVavFaultDesc.map(f=>'<div style="margin-bottom:6px;"><b>'+f.label+'</b><br>'+f.desc+'</div>').join('');
}

function populateVavScenarioPicker(){
  const sel = document.getElementById('vavScenarioSelect');
  if(!sel) return;
  sel.innerHTML = '<option value="">\u2014 Choose a Scenario \u2014</option>' + vavScenarioCatalog.map(s=>'<option value="'+s.id+'">'+s.title+'</option>').join('');
}

function applyVavScenario(id){
  const sc = vavScenarioCatalog.find(s=>s.id===id);
  if(!sc || !sim.vav || !sim.vav.length) return;
  let boxNum = 1;
  if(sc.targetType){
    const idx = sim.vav.findIndex(b=>{
      if(sc.targetType==='vav-exhaust') return b.type==='vav-exhaust' || b.type==='or' || b.type==='pr';
      return b.type===sc.targetType;
    });
    if(idx===-1){
      alert("This scenario requires a box of type: "+(sc.targetType==='fcu'?'Fan Coil Unit':'Exhaust VAV')+". Please enable it on the Setup tab first!");
      document.getElementById('vavScenarioSelect').value = '';
      return;
    }
    boxNum = idx+1;
  }
  clearVavFaults();
  activeVavScenario = sc;
  const box = sim.vav[boxNum-1];
  const typeId = sc.faultId(box);
  const t = vavFaultTypesFor(box).find(x=>x.id===typeId);
  if(t) t.apply(boxNum);
  if(!sim.enabled) setEnabledUI(true);
  document.getElementById('vavScenarioBriefingTitle').textContent = sc.title + ' ('+box.id+')';
  document.getElementById('vavScenarioBriefingText').textContent = sc.narrative;
  document.getElementById('vavScenarioBriefing').style.display = 'block';
  document.getElementById('vavScenarioSolutionText').style.display = 'none';
  document.getElementById('vavScenarioSolutionText').textContent = '';
  document.getElementById('btnRevealVavSolution').textContent = 'Reveal Solution';
  document.getElementById('btnEndVavScenario').style.display = 'inline-block';
  renderVavActiveFaults();
}

function endVavScenario(){
  activeVavScenario = null;
  clearVavFaults();
  document.getElementById('vavScenarioBriefing').style.display = 'none';
  document.getElementById('vavScenarioSelect').value = '';
  document.getElementById('btnEndVavScenario').style.display = 'none';
}

function renderVavTab(){
  const disabledNote = document.getElementById('vavDisabledNote');
  const content = document.getElementById('vavContent');
  if(!sim.vav || !sim.vav.length){
    disabledNote.style.display = 'block';
    content.style.display = 'none';
    return;
  }
  disabledNote.style.display = 'none';
  content.style.display = 'block';
  populateVavFaultPicker();
  populateVavScenarioPicker();
  renderVavActiveFaults();
  renderVavBoxGrid();
  populateVavTermBoxSelect();
  renderVavMeterModes();
  buildVavTerminals(vavTerminalBoxNum<=sim.vav.length? vavTerminalBoxNum : 1);
  renderVavTerminalBoard();
  refreshVavMeter();
}

function populateVavTermBoxSelect(){
  const sel = document.getElementById('vavTermBoxSelect');
  if(!sel) return;
  let opts = '';
  if(sim.vav){ sim.vav.forEach((box, i)=>{ opts += '<option value="'+(i+1)+'">'+box.id+'</option>'; }); }
  sel.innerHTML = opts;
}

/* VAV box diagrams are small isometric tile chains from the
   squirrel-cage-fan library. Live state is pushed in via isoSet(). */
const VAV_TILE = 64;
const VAV_STEP = [232.6 * (VAV_TILE/512), 134.3 * (VAV_TILE/512)];

function _vavTile(tile, uid, x, y, label){
  return '<g id="'+uid+'" class="iso-station" transform="translate('+x+','+y+')">'
    + isoTileSvg(tile, uid, VAV_TILE)
    + '<g class="iso-overlay" pointer-events="none">'+isoBadgeMarkup()+'</g>'
    + (label ? '<text class="iso-label" x="'+(VAV_TILE/2)+'" y="'+(VAV_TILE+9)+'" text-anchor="middle">'+label+'</text>' : '')
    + '</g>';
}
function _vavZoneBox(x, y, w, h, n){
  return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="4" fill="none" stroke="'+BAS.line+'" stroke-width="1.5"/>'+
    '<circle cx="'+(x+18)+'" cy="'+(y+h/2)+'" r="7" fill="none" stroke="'+BAS.textDim+'" stroke-width="1.3"/>'+
    '<line x1="'+(x+18)+'" y1="'+(y+h/2)+'" x2="'+(x+18)+'" y2="'+(y+h/2-7)+'" stroke="'+BAS.textDim+'" stroke-width="1.3"/>'+
    '<text x="'+(x+30)+'" y="'+(y+h/2+3)+'" font-family="Arial" font-size="9" font-weight="700" fill="'+BAS.text+'">Zone '+n+'</text>';
}

function vavBoxDiagramSvg(box, n, isDual){
  const sx = VAV_STEP[0], sy = VAV_STEP[1];
  if(box.type === 'fcu'){
    return '<svg viewBox="0 0 300 118" width="100%" style="display:block;margin-bottom:8px;">'+
      '<text x="6" y="9" font-family="Arial" font-size="8" fill="'+BAS.textDim+'">FAN COIL UNIT</text>'+
      _vavTile('supply-fan', 'fcuFanTile'+n, 4, 12) +
      _vavTile('cold-coil', 'fcuCoolTile'+n, 4+sx, 12+sy) +
      _vavTile('reheat-coil', 'fcuHeatTile'+n, 4+2*sx, 12+2*sy) +
      '<text class="iso-label" x="'+(4+sx+VAV_TILE/2)+'" y="'+(12+sy+VAV_TILE+9)+'" text-anchor="middle">CLG</text>'+
      '<text class="iso-label" x="'+(4+2*sx+VAV_TILE/2)+'" y="'+(12+2*sy+VAV_TILE+9)+'" text-anchor="middle">HTG</text>'+
      _vavZoneBox(168, 34, 70, 48, n) + '</svg>';
  }
  if(box.type === 'vav-exhaust' || box.type === 'or' || box.type === 'pr'){
    if(isDual){
      return '<svg viewBox="0 0 300 190" width="100%">'+
        '<text x="6" y="9" font-family="Arial" font-size="7" fill="'+BAS.textDim+'">COLD DECK</text>'+
        _vavTile('louvered-damper', 'vavColdDmpTile'+n, 4, 12) +
        '<text x="6" y="80" font-family="Arial" font-size="7" fill="'+BAS.textDim+'">HOT DECK</text>'+
        _vavTile('louvered-damper', 'vavHotDmpTile'+n, 4, 86) +
        '<text x="6" y="152" font-family="Arial" font-size="7" fill="'+BAS.textDim+'">EXHAUST</text>'+
        _vavTile('louvered-damper', 'vavExhDmpTile'+n, 120, 122) +
        '<path d="M '+(4+2*sx+20)+' '+(12+2*sy+34)+' L 168 60 M '+(4+2*sx+20)+' '+(86+2*sy+14)+' L 168 66" stroke="'+BAS.line+'" stroke-width="1.3" fill="none"/>'+
        _vavZoneBox(168, 30, 70, 52, n) + '</svg>';
    }
    return '<svg viewBox="0 0 300 158" width="100%">'+
      '<text x="6" y="9" font-family="Arial" font-size="8" fill="'+BAS.textDim+'">SUPPLY VAV</text>'+
      _vavTile('louvered-damper', 'vavDmpTile'+n, 4, 12, 'DMP') +
      _vavTile('reheat-coil', 'vavReheatTile'+n, 4+sx, 12+sy, 'RHT') +
      '<text x="6" y="116" font-family="Arial" font-size="8" fill="'+BAS.textDim+'">EXHAUST VAV</text>'+
      _vavTile('louvered-damper', 'vavExhDmpTile'+n, 4, 122, 'EXH') +
      _vavZoneBox(168, 40, 70, 52, n) + '</svg>';
  }
  if(isDual){
    return '<svg viewBox="0 0 300 150" width="100%">'+
      '<text x="6" y="9" font-family="Arial" font-size="8" fill="'+BAS.textDim+'">COLD DECK</text>'+
      _vavTile('louvered-damper', 'vavColdDmpTile'+n, 4, 12, 'CD DMP') +
      '<text x="6" y="80" font-family="Arial" font-size="8" fill="'+BAS.textDim+'">HOT DECK</text>'+
      _vavTile('louvered-damper', 'vavHotDmpTile'+n, 4, 86, 'HD DMP') +
      '<path d="M '+(4+2*sx+16)+' '+(12+2*sy+34)+' L 168 58 M '+(4+2*sx+16)+' '+(86+2*sy+14)+' L 168 64" stroke="'+BAS.line+'" stroke-width="1.3" fill="none"/>'+
      _vavZoneBox(168, 32, 70, 52, n) + '</svg>';
  }
  return '<svg viewBox="0 0 300 118" width="100%"><defs></defs>'+
    _vavTile('louvered-damper', 'vavDmpTile'+n, 4, 12, 'DMP') +
    _vavTile('reheat-coil', 'vavReheatTile'+n, 4+sx, 12+sy, 'RHT') +
    _vavZoneBox(168, 34, 70, 48, n) + '</svg>';
}

function renderVavBoxGrid(){
  const el = document.getElementById('vavBoxGrid');
  if(!el || !sim.vav) return;
  const isDual = config.ductType==='dual';
  el.innerHTML = sim.vav.map((box,i)=>{
    const n = i+1;
    let rows = '';
    rows += '<div class="vrow"><span>Zone Temp</span><span class="vval" id="vavZoneTemp'+n+'"></span></div>';
    rows += '<div class="vrow"><span>Setpoint</span><span class="vval"><input type="number" step="0.1" value="'+fmt(box.zoneSP,1)+'" data-vavbox="'+n+'"></span></div>';
    if(box.type === 'or' || box.type === 'pr'){ rows += '<div class="vrow"><span>Zone Humidity</span><span class="vval" id="vavZoneHumid'+n+'"></span></div>'; rows += '<div class="vrow"><span>Effective SP</span><span class="vval" id="vavEffSP'+n+'"></span></div>'; }
    if(box.type === 'fcu'){
      rows += '<div class="vrow"><span>Local Fan</span><span class="vval" id="fcuFanSpeed'+n+'"></span></div>';
      rows += '<div class="vrow"><span>Cooling Valve</span><span class="vval" id="fcuCool'+n+'"></span></div>';
      rows += '<div class="vrow"><span>Heating Valve</span><span class="vval" id="fcuHeat'+n+'"></span></div>';
    } else {
      rows += '<div class="vrow"><span>Supply Airflow</span><span class="vval" id="vavAirflow'+n+'"></span></div>';
      if(box.type === 'vav-exhaust' || box.type === 'or' || box.type === 'pr'){
        if(box.type === 'or'){ rows += '<div class="vrow"><span>Pressure Mode</span><span class="vval"><select data-vavpress="'+n+'" disabled><option value="positive" selected>Positive (Locked)</option></select></span></div>'; }
        else { rows += '<div class="vrow"><span>Pressure Mode</span><span class="vval"><select data-vavpress="'+n+'"><option value="positive" '+(box.pressurize==='positive'?'selected':'')+'>Positive</option><option value="negative" '+(box.pressurize==='negative'?'selected':'')+'>Negative</option></select></span></div>'; }
        rows += '<div class="vrow"><span>Exhaust Airflow</span><span class="vval" id="vavExhAirflow'+n+'"></span></div>';
        rows += '<div class="vrow"><span>Exhaust Damper</span><span class="vval" id="vavExhDmp'+n+'"></span></div>';
      }
      if(isDual){
        rows += '<div class="vrow"><span>Cold Damper</span><span class="vval" id="vavColdDmp'+n+'"></span></div>';
        rows += '<div class="vrow"><span>Hot Damper</span><span class="vval" id="vavHotDmp'+n+'"></span></div>';
        if(box.type === 'vav-exhaust' || box.type === 'or' || box.type === 'pr'){ rows += '<div class="vrow"><span>Supply Damper</span><span class="vval" id="vavDmp'+n+'"></span></div>'; }
      } else {
        rows += '<div class="vrow"><span>Primary Damper</span><span class="vval" id="vavDmp'+n+'"></span></div>';
        if(config.vavReheatType==='electric'){ rows += '<div class="vrow"><span>Electric Reheat</span><span class="vval" id="vavReheat'+n+'"></span></div>'; }
        else { rows += '<div class="vrow"><span>Reheat Valve</span><span class="vval" id="vavReheat'+n+'"></span></div>'; }
      }
    }
    return '<div class="vav-box" id="vavBoxCard'+n+'"><h3>'+box.id+'</h3>'+vavBoxDiagramSvg(box,n,isDual)+rows+'</div>';
  }).join('');
  el.querySelectorAll('input[data-vavbox]').forEach(inp=>{ inp.addEventListener('change', (e)=>{ const idx = parseInt(e.target.dataset.vavbox)-1; if(sim.vav[idx]){ sim.vav[idx].zoneSP = clamp(Math.round(parseFloat(e.target.value) * 10) / 10 || 72, 55, 90); e.target.value = sim.vav[idx].zoneSP; } }); });
  el.querySelectorAll('select[data-vavpress]').forEach(sel=>{ sel.addEventListener('change', (e)=>{ const idx = parseInt(e.target.dataset.vavpress)-1; if(sim.vav[idx]) sim.vav[idx].pressurize = e.target.value; }); });
  updateVavBoxGridValues();
}

function updateVavBoxGridValues(){
  if(!sim.vav) return;
  const isDual = config.ductType==='dual';
  sim.vav.forEach((box,i)=>{
    const n = i+1;
    const card = document.getElementById('vavBoxCard'+n);
    if(!card) return;
    const vavPowerLost = isVavDisconnected(n, 1) || isVavDisconnected(n, 2) || activeFaults['vavPowerLost'+n];
    card.classList.toggle('alarm', !vavPowerLost && Math.abs(box.zoneTemp-box.zoneSP)>4);
    const setTxt = (id,txt)=>{ const e=document.getElementById(id); if(e) e.textContent = txt; };

    if(vavPowerLost){
      setTxt('vavZoneTemp'+n, 'COMM FAIL');
      if(box.type === 'or' || box.type === 'pr'){ setTxt('vavZoneHumid'+n, 'COMM FAIL'); setTxt('vavEffSP'+n, 'COMM FAIL'); }
      if(box.type === 'fcu'){ setTxt('fcuFanSpeed'+n, 'COMM FAIL'); setTxt('fcuCool'+n, 'COMM FAIL'); setTxt('fcuHeat'+n, 'COMM FAIL'); }
      else {
        setTxt('vavAirflow'+n, 'COMM FAIL');
        if(box.type === 'vav-exhaust' || box.type === 'or' || box.type === 'pr'){ setTxt('vavExhAirflow'+n, 'COMM FAIL'); setTxt('vavExhDmp'+n, 'COMM FAIL'); }
        if(isDual){ setTxt('vavColdDmp'+n, 'COMM FAIL'); setTxt('vavHotDmp'+n, 'COMM FAIL'); if(box.type === 'vav-exhaust' || box.type === 'or' || box.type === 'pr') setTxt('vavDmp'+n, 'COMM FAIL'); }
        else { setTxt('vavDmp'+n, 'COMM FAIL'); setTxt('vavReheat'+n, 'COMM FAIL'); }
      }
      ['fcuFanTile','fcuCoolTile','fcuHeatTile','vavExhDmpTile','vavColdDmpTile','vavHotDmpTile','vavDmpTile','vavReheatTile'].forEach(prefix=>{
        const el = document.getElementById(prefix+n);
        if(el){ el.classList.add('iso-commfail'); isoSet(el, {paused:true, flow:false}); }
      });
      return;
    }
    ['fcuFanTile','fcuCoolTile','fcuHeatTile','vavExhDmpTile','vavColdDmpTile','vavHotDmpTile','vavDmpTile','vavReheatTile'].forEach(prefix=>{
      const el = document.getElementById(prefix+n);
      if(el) el.classList.remove('iso-commfail');
    });

    setTxt('vavZoneTemp'+n, fmt(box.zoneDisplayTemp,1)+'\u00b0F');
    if(box.type === 'or' || box.type === 'pr'){ setTxt('vavZoneHumid'+n, fmt(box.zoneDisplayHumid,0)+'% RH'); setTxt('vavEffSP'+n, fmt(box.effectiveSP || box.zoneSP,1)+'\u00b0F'); }
    if(box.type === 'fcu'){
      setTxt('fcuFanSpeed'+n, box.fanSpeed > 5 ? fmt(box.fanSpeed,0)+'%' : 'OFF');
      setTxt('fcuCool'+n, fmt(box.coolingValve,0)+'%');
      setTxt('fcuHeat'+n, fmt(box.heatingValve,0)+'%');
      isoSet(document.getElementById('fcuFanTile'+n), { paused: box.fanSpeed <= 5, fanDur: isoFanDur(box.fanSpeed), flow: box.fanSpeed > 5 });
      isoSet(document.getElementById('fcuCoolTile'+n), { active: box.coolingValve > 2, flow: box.fanSpeed > 5 });
      isoSet(document.getElementById('fcuHeatTile'+n), { active: box.heatingValve > 2, flow: box.fanSpeed > 5 });
    } else {
      setTxt('vavAirflow'+n, fmt(box.airflowDisplayCfm,0)+' CFM');
      const boxFlow = box.damperPos > 5 || (isDual && (box.coldDamperPos > 5 || box.hotDamperPos > 5));
      if(box.type === 'vav-exhaust' || box.type === 'or' || box.type === 'pr'){
        setTxt('vavExhAirflow'+n, fmt(box.exhaustAirflowCfm,0)+' CFM');
        setTxt('vavExhDmp'+n, fmt(box.exhaustDamperPos,0)+'%');
        isoSet(document.getElementById('vavExhDmpTile'+n), { frozen: isoDamperDelay(box.exhaustDamperPos), flow: box.exhaustDamperPos > 5 });
      }
      if(isDual){
        setTxt('vavColdDmp'+n, fmt(box.coldDamperPos,0)+'%');
        setTxt('vavHotDmp'+n, fmt(box.hotDamperPos,0)+'%');
        isoSet(document.getElementById('vavColdDmpTile'+n), { frozen: isoDamperDelay(box.coldDamperPos), flow: box.coldDamperPos > 5 });
        isoSet(document.getElementById('vavHotDmpTile'+n), { frozen: isoDamperDelay(box.hotDamperPos), flow: box.hotDamperPos > 5 });
        if(box.type === 'vav-exhaust' || box.type === 'or' || box.type === 'pr'){ setTxt('vavDmp'+n, fmt(box.damperPos,0)+'%'); }
      } else {
        setTxt('vavDmp'+n, fmt(box.damperPos,0)+'%');
        setTxt('vavReheat'+n, fmt(config.vavReheatType==='electric'?box.electricStage:box.reheatValve,0)+'%');
        isoSet(document.getElementById('vavDmpTile'+n), { frozen: isoDamperDelay(box.damperPos), flow: box.damperPos > 5 });
        const reheatPct = config.vavReheatType==='electric'? box.electricStage : box.reheatValve;
        isoSet(document.getElementById('vavReheatTile'+n), { active: reheatPct > 2, flow: boxFlow });
      }
    }
  });
}
