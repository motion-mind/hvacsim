/* ============================================================
   LAYOUT EDITOR — drag/drop, save/load templates, export/import
   Works on the top-level groups of the schematic SVG (station
   tiles, labels, readout bubbles, flow ribbons, custom elements).
   ============================================================ */
const factoryLayoutAdjustments = {};
let layoutEditMode = false;
let layoutOverrides = {...factoryLayoutAdjustments};
let layoutDragState = null;
let customElements = [];
let customElementCounter = 0;

/* Custom elements are spare library tiles parked anywhere on the
   canvas. type -> ISO_SVGS key, rendered at ~40% tile size. */
const customElementTiles = {
  tempProbe:        {tile:'temp-humidity-probe',        size:150},
  staticProbe:      {tile:'high-static-pressure-probe', size:150},
  lowStaticProbe:   {tile:'low-static-pressure-probe',  size:150},
  freezestat:       {tile:'freezestat-probe',           size:150},
  velocity:         {tile:'air-velocity-sensor',        size:150},
  duct:             {tile:'duct-section',               size:150},
  yduct:            {tile:'y-duct-section',             size:150},
  vduct:            {tile:'vertical-duct-section',      size:150},
  damper:           {tile:'louvered-damper',            size:150},
  vdamper:          {tile:'vertical-louvered-damper',   size:150},
  filter:           {tile:'filter-bank',                size:150},
  coldCoil:         {tile:'cold-coil',                  size:150},
  heatCoil:         {tile:'reheat-coil',                size:150},
  supplyFan:        {tile:'supply-fan',                 size:150},
  returnFan:        {tile:'return-fan',                 size:150},
  fanWall:          {tile:'fan-wall',                   size:150},
  bend:             {tile:'duct-bend-yx',               size:150},
  ysplit:           {tile:'y-duct-splitter-vertical',   size:150},
  returnSplit:      {tile:'return-duct-splitter',       size:150},
  dualSplit:        {tile:'dual-duct-splitter',         size:150}
};
const elementTypeLabels = {
  tempProbe:'Temp / Humidity Probe', staticProbe:'High Static Probe', lowStaticProbe:'Low Static Probe',
  freezestat:'Freezestat Grid', velocity:'Air Velocity Sensor',
  duct:'Duct Section', yduct:'Blank Duct (Y run)', vduct:'Vertical Duct',
  damper:'Louvered Damper', vdamper:'Vertical Louvered Damper',
  filter:'Filter Bank', coldCoil:'Cooling Coil', heatCoil:'Heating / Reheat Coil',
  supplyFan:'Supply Fan', returnFan:'Return Fan', fanWall:'Fan Wall',
  bend:'90° Duct Bend (Y to X)', ysplit:'Y Splitter (vertical drop)',
  returnSplit:'Return Duct Splitter', dualSplit:'Dual Duct Splitter'
};
function describeElementType(type){ return elementTypeLabels[type] || type; }

function svgPointFromEvent(evt, svg){
  const pt = svg.createSVGPoint();
  pt.x = evt.clientX; pt.y = evt.clientY;
  const ctm = svg.getScreenCTM();
  if(!ctm) return {x:0,y:0};
  const p = pt.matrixTransform(ctm.inverse());
  return {x:p.x, y:p.y};
}

function applyOverrideToEl(el, id){
  const ov = layoutOverrides[id];
  if(!ov) return;
  let base = el.getAttribute('data-basetransform');
  if(base===null){ base = el.getAttribute('transform') || ''; el.setAttribute('data-basetransform', base); }
  el.setAttribute('transform', 'translate('+ov.dx+','+ov.dy+') '+base);
}

function applyAllLayoutOverrides(){
  const svg = document.getElementById('schematicSvg');
  if(!svg) return;
  Object.keys(layoutOverrides).forEach(id=>{
    const el = document.getElementById(id);
    if(el) applyOverrideToEl(el, id);
  });
}

function addCustomElement(type){
  const svg = document.getElementById('schematicSvg');
  if(!svg) return;
  const def = customElementTiles[type];
  if(!def) return;
  const vb = svg.viewBox.baseVal;
  const cascade = customElementCounter % 6;
  const x = vb.x + (vb.width||1400)/2 - 120 + cascade*40;
  const y = vb.y + (vb.height||380)/2 + cascade*22;
  customElementCounter++;
  const uid = 'custom_'+type+'_'+Date.now()+'_'+customElementCounter;
  customElements.push({uid, type, x, y});
  renderCustomElements();
}

function removeCustomElement(uid){
  customElements = customElements.filter(c=>c.uid!==uid);
  renderCustomElements();
}

function renderCustomElements(){
  const svg = document.getElementById('schematicSvg');
  if(!svg) return;
  svg.querySelectorAll('[data-custom-el]').forEach(el=>el.remove());
  customElements.forEach(ce=>{
    const def = customElementTiles[ce.type];
    if(!def) return;
    const g = document.createElementNS('http://www.w3.org/2000/svg','g');
    g.setAttribute('id', ce.uid);
    g.setAttribute('data-custom-el','1');
    g.setAttribute('transform','translate('+ce.x+','+ce.y+')');
    g.style.cursor = layoutEditMode? 'move':'default';
    g.innerHTML = isoTileSvg(def.tile, ce.uid, def.size)
      + '<text class="iso-label" x="'+(def.size/2)+'" y="'+(def.size+12)+'" text-anchor="middle">'+describeElementType(ce.type).toUpperCase()+'</text>';
    svg.appendChild(g);
    g.ondblclick = layoutEditMode? (evt)=>{ evt.preventDefault(); evt.stopPropagation(); removeCustomElement(ce.uid); } : null;
  });
  attachLayoutDragging();
}

function layoutDragStart(evt, el, svg){
  if(!layoutEditMode) return;
  evt.preventDefault(); evt.stopPropagation();
  const start = svgPointFromEvent(evt, svg);
  const isCustom = el.hasAttribute('data-custom-el');
  if(isCustom){
    const ce = customElements.find(c=>c.uid===el.id);
    layoutDragState = {id:el.id, el, startPX:start.x, startPY:start.y, isCustom:true, startX: ce?ce.x:0, startY: ce?ce.y:0};
  } else {
    const ov = layoutOverrides[el.id] || {dx:0,dy:0};
    layoutDragState = {id:el.id, el, startPX:start.x, startPY:start.y, isCustom:false, startDx:ov.dx, startDy:ov.dy};
  }
  try{ el.setPointerCapture(evt.pointerId); }catch(e){}
}

function layoutDragMove(evt, svg){
  if(!layoutDragState) return;
  const p = svgPointFromEvent(evt, svg);
  const ddx = p.x - layoutDragState.startPX, ddy = p.y - layoutDragState.startPY;
  if(layoutDragState.isCustom){
    const ce = customElements.find(c=>c.uid===layoutDragState.id);
    if(ce){ ce.x = layoutDragState.startX + ddx; ce.y = layoutDragState.startY + ddy; layoutDragState.el.setAttribute('transform', 'translate('+ce.x+','+ce.y+')'); }
  } else {
    const dx = layoutDragState.startDx + ddx, dy = layoutDragState.startDy + ddy;
    layoutOverrides[layoutDragState.id] = {dx, dy};
    applyOverrideToEl(layoutDragState.el, layoutDragState.id);
  }
}

function layoutDragEnd(evt){
  if(layoutDragState){ try{ layoutDragState.el.releasePointerCapture(evt.pointerId); }catch(e){} }
  layoutDragState = null;
}

function attachLayoutDragging(){
  const svg = document.getElementById('schematicSvg');
  if(!svg) return;
  if(!svg._layoutBound){
    svg.addEventListener('pointermove', (e)=>layoutDragMove(e, svg));
    svg.addEventListener('pointerup', layoutDragEnd);
    svg.addEventListener('pointerleave', layoutDragEnd);
    svg._layoutBound = true;
  }
  // Only the schematic's own top-level groups are draggable; nested
  // groups inside library tiles are not layout targets.
  svg.querySelectorAll(':scope > g[id]').forEach(el=>{
    el.style.cursor = layoutEditMode? 'move':'';
    el.onpointerdown = layoutEditMode? (evt)=>layoutDragStart(evt, el, svg) : null;
    if(el.hasAttribute('data-custom-el')){ el.ondblclick = layoutEditMode? (evt)=>{ evt.preventDefault(); evt.stopPropagation(); removeCustomElement(el.id); } : null; }
  });
}

async function saveLayoutTemplate(){
  const name = document.getElementById('layoutTemplateName').value.trim();
  if(!name){ alert('Enter a name for this layout template first.'); return; }
  try{
    const payload = { overrides: layoutOverrides, customElements: customElements };
    await storageSet('ahu-layout:'+name, JSON.stringify(payload));
    document.getElementById('layoutTemplateName').value = '';
    refreshLayoutTemplateList();
  }catch(e){ alert('Could not save layout template: '+e); }
}

async function refreshLayoutTemplateList(){
  const sel = document.getElementById('layoutTemplateSelect');
  try{
    const res = await storageList('ahu-layout:');
    const keys = (res && res.keys) || [];
    sel.innerHTML = '<option value="">— Default Layout —</option>' + keys.map(k=>'<option value="'+k+'">'+k.replace('ahu-layout:','')+'</option>').join('');
  }catch(e){}
}

async function loadLayoutTemplate(key){
  if(!key){ layoutOverrides = {...factoryLayoutAdjustments}; customElements = []; buildSchematic(); return; }
  try{
    const res = await storageGet(key);
    if(!res) return;
    const data = JSON.parse(res.value);
    if(data && data.overrides && !Array.isArray(data.overrides)){
      layoutOverrides = data.overrides;
      customElements = data.customElements || [];
    } else { layoutOverrides = data; customElements = []; }
    buildSchematic();
  }catch(e){ alert('Could not load that layout template.'); }
}

async function deleteLayoutTemplate(key){
  if(!key) return;
  try{ await storageDelete(key); refreshLayoutTemplateList(); }catch(e){}
}

function describeElementId(id){
  const prefixMap = [
    ['st_oaDamper','Outside Air (OA) Intake Damper'],
    ['st_hotOaDamper','Hot Deck OA Intake Damper'],
    ['st_mixbox','Mixing Box (Y Splitter)'],
    ['st_hotMixbox','Hot Deck Mixing Box'],
    ['st_filter','Filter Bank'],
    ['st_hotFilter','Hot Deck Filter Bank'],
    ['st_preheat','Preheat Coil'],
    ['st_freezestat','Freezestat Probe'],
    ['st_hotFreezestat','Hot Deck Freezestat Probe'],
    ['st_supplyfan','Supply Fan'],
    ['st_hotdeckfan','Hot Deck Fan'],
    ['st_returnfan','Return Fan'],
    ['st_cooling','Cooling Coil'],
    ['st_coil1','Cooling Coil 1'],
    ['st_coil2','Cooling Coil 2'],
    ['st_reheat','Reheat Coil'],
    ['st_hotdeck','Hot Deck Heating Coil'],
    ['st_supplydamper','Supply Duct Damper'],
    ['st_coldDamper','Cold Deck Damper'],
    ['st_hotDamper','Hot Deck Damper'],
    ['st_eadamper','Exhaust Air (EA) Damper'],
    ['st_riserHot','Hot Deck Return Air Damper (Riser)'],
    ['st_riser','Return Air Damper (Riser)'],
    ['st_humid','Steam Humidifier'],
    ['st_satprobeHot','Hot Deck Discharge Probe'],
    ['st_satprobe','Discharge Temp/Humidity Probe'],
    ['st_velocity','Air Velocity Station'],
    ['st_hiprsHot','Hot Deck High Static Probe'],
    ['st_hiprs','High Static Probe'],
    ['st_fork','Dual Duct Splitter'],
    ['st_bend','Hot Deck Takeoff Bend'],
    ['st_returnSplit','Return / Exhaust Splitter'],
    ['st_ysplitHot','Return Drop to Hot Deck'],
    ['st_raSensor','Return Air T/RH Probe'],
    ['st_','Equipment Tile'],
    ['lbl_','Station Label'],
    ['readout_','Info Bubble'],
    ['flow_','Airflow Ribbon'],
    ['safety_','Safety Trip Badge']
  ];
  for(const [prefix,label] of prefixMap){ if(id.indexOf(prefix)===0) return label; }
  return id;
}

function buildLayoutExport(){
  const entries = Object.keys(layoutOverrides).map(id=>{
    const ov = layoutOverrides[id];
    return { id, label: describeElementId(id), dx: Math.round(ov.dx*10)/10, dy: Math.round(ov.dy*10)/10 };
  });
  const addedEntries = customElements.map(ce=>({ uid: ce.uid, type: ce.type, label: describeElementType(ce.type), x: Math.round(ce.x*10)/10, y: Math.round(ce.y*10)/10 }));
  return { exportedAt: new Date().toISOString(), note: 'dx/dy are pixel offsets from each element\'s computed default position.', unitConfig: { ductType:config.ductType, dualDuctIndependent:config.dualDuctIndependent, airSystem:config.airSystem, driveType:config.driveType, coolingCoils:config.coolingCoils }, overrides: entries, customElements: addedEntries };
}

function exportLayout(){
  const json = JSON.stringify(buildLayoutExport(), null, 2);
  document.getElementById('exportLayoutText').value = json;
  document.getElementById('exportLayoutBox').style.display = 'block';
  document.getElementById('exportLayoutText').select();
}

function downloadLayoutExport(){
  const json = document.getElementById('exportLayoutText').value;
  if(!json) return;
  const blob = new Blob([json], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'ahu-layout-export.json';
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function copyLayoutExport(){
  const text = document.getElementById('exportLayoutText').value;
  if(!text) return;
  try{ await navigator.clipboard.writeText(text); }
  catch(e){ const ta = document.getElementById('exportLayoutText'); ta.select(); document.execCommand('copy'); }
}

function importLayoutFromJSON(jsonText){
  try{
    const data = JSON.parse(jsonText);
    const newOverrides = {};
    (data.overrides||[]).forEach(o=>{ if(o.id) newOverrides[o.id] = {dx:o.dx||0, dy:o.dy||0}; });
    layoutOverrides = newOverrides;
    customElements = (data.customElements||[]).map(c=>({ uid: c.uid || ('custom_'+c.type+'_'+Date.now()+'_'+Math.random()), type: c.type, x: c.x||0, y: c.y||0 }));
    buildSchematic();
    return true;
  }catch(e){ return false; }
}
