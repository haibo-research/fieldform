'use strict';

const palette = { background: '#102731', grid: '#294652', text: '#e0edef', faint: '#9eb7bf', baseline: '#a1bac8', candidate: '#79e1bc', target: '#f3c479' };
const byId = id => document.getElementById(id);
const range = byId('parameter');
const options = [...document.querySelectorAll('input[name="case"]')];
const sequence = (count, fn) => Array.from({ length: count }, (_, i) => fn(i / (count - 1)));
const format = (value, unit, digits = 1) => value.toFixed(digits) + ' ' + unit;

function lithoCurve(bias) {
  const halfWidth = 45 + bias;
  const sigma = 21;
  const intensity = x => {
    let sum = 0;
    let total = 0;
    for (let offset = -84; offset <= 84; offset++) {
      const weight = Math.exp(-0.5 * (offset / sigma) ** 2);
      if (Math.abs(x - offset) <= halfWidth) sum += weight;
      total += weight;
    }
    return sum / total;
  };
  const curve = sequence(241, t => intensity(240 * t - 120));
  const threshold = 0.60;
  const first = curve.findIndex(value => value >= threshold);
  const width = first < 1 ? 0 : 2 * (121 - first - (threshold - curve[first - 1]) / (curve[first] - curve[first - 1]));
  return { curve, width, halfWidth, threshold };
}

function structure(thickness, config) {
  const { length, width, load, modulus, density, distributed } = config;
  const inertia = width * thickness ** 3 / 12;
  const mass = density * width * thickness * length * 1e-9;
  const curve = sequence(101, t => {
    const x = t * length;
    return distributed
      ? (load / length) * x ** 2 * (6 * length ** 2 - 4 * length * x + x ** 2) / (24 * modulus * inertia)
      : load * x ** 2 * (3 * length - x) / (6 * modulus * inertia);
  });
  const moment = load * length / (distributed ? 2 : 1);
  return { curve, mass, tip: curve.at(-1), stress: moment * thickness / (2 * inertia) };
}

const cases = {
  litho: {
    label: 'Mask bias', unit: 'nm per edge', min: -20, max: 28, step: 1, initial: 10, baseline: 0,
    mapTitle: 'Mask-to-wafer cross-section', mapNote: 'Gaussian optical blur',
    mapCaption: 'A one-dimensional cross-section. The intensity strip shows the modeled aerial image, and the printed line is the region above the threshold.',
    plotTitle: 'Aerial image vs. resist threshold', plotCaption: 'The two threshold crossings define the modeled printed linewidth.',
    target: 'Objective: print a 90 nm line. Compare candidates at a resist threshold of 0.60.',
    scope: 'Gaussian blur with a 21 nm standard deviation and a fixed resist threshold. Illustrative model. No calibrated process data.',
    xLabel: 'Position (nm)', xTicks: ['−120', '−60', '0', '60', '120'], yLabel: 'Relative intensity',
    evaluate: lithoCurve,
    metrics: m => [['Mask width', format(m.halfWidth * 2, 'nm', 0)], ['Printed line', format(m.width, 'nm')], ['Linewidth error', format(Math.abs(m.width - 90), 'nm')]]
  },
  bracket: {
    label: 'Section thickness', unit: 'mm', min: 3, max: 9, step: 0.1, initial: 5, baseline: 6,
    mapTitle: 'Bracket section and load path', mapNote: 'Tip-loaded cantilever',
    mapCaption: 'Side view of a simplified bracket. The green contour shows visually amplified deformation. Color indicates relative bending stress.',
    plotTitle: 'Deflection along the bracket', plotCaption: 'The tip displacement is the value at the free end of the bracket.',
    target: 'Illustrative limit: tip deflection ≤ 1.0 mm under a 100 N load.',
    scope: 'Rectangular aluminum section, 120 mm long and 30 mm wide. Linear Euler–Bernoulli beam model.',
    xLabel: 'Distance from root (mm)', xTicks: ['0', '30', '60', '90', '120'], yLabel: 'Deflection (mm)',
    evaluate: thickness => structure(thickness, {length:120, width:30, load:100, modulus:69000, density:2700, distributed:false}),
    metrics: m => [['Mass', format(m.mass * 1000, 'g', 0)], ['Tip deflection', format(m.tip, 'mm', 2)], ['Root stress', format(m.stress, 'MPa', 0)]]
  },
  wing: {
    label: 'Effective section depth', unit: 'mm', min: 26, max: 65, step: 1, initial: 46, baseline: 50,
    mapTitle: 'Wing section and distributed load', mapNote: 'Equivalent beam model',
    mapCaption: 'Spanwise side view under uniform load. Deformation is visually amplified. Color indicates relative bending stress.',
    plotTitle: 'Spanwise wing deflection', plotCaption: 'The projection shows the spanwise deflection of a simplified equivalent structural section.',
    target: 'Illustrative limit: tip deflection ≤ 85 mm under a 1.2 kN distributed load.',
    scope: 'Equivalent aluminum rectangular section, 2.4 m span and 180 mm effective width. Linear beam model.',
    xLabel: 'Distance from root (m)', xTicks: ['0', '0.6', '1.2', '1.8', '2.4'], yLabel: 'Deflection (mm)',
    evaluate: thickness => structure(thickness, {length:2400, width:180, load:1200, modulus:69000, density:2700, distributed:true}),
    metrics: m => [['Equivalent mass', format(m.mass, 'kg')], ['Tip deflection', format(m.tip, 'mm')], ['Root stress', format(m.stress, 'MPa', 0)]]
  }
};

function line(ctx, points, color, width = 2, dash = []) {
  ctx.beginPath();
  ctx.setLineDash(dash);
  points.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.setLineDash([]);
}
function label(ctx, text, x, y, color = palette.text, align = 'left') {
  ctx.fillStyle = color;
  ctx.font = '20px ui-monospace, monospace';
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}
function surface(id) {
  const canvas = byId(id);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return ctx;
}
function lithoMap(ctx, candidate) {
  const x0 = 180, span = 550, mid = x0 + span / 2;
  const px = nm => nm / 240 * span;
  const rows = [['Mask',66,2 * candidate.halfWidth],['Aerial image',148,0],['Printed line',230,candidate.width],['Wafer target',307,90]];
  for (const [name, y, width] of rows) {
    label(ctx, name, 22, y + 14);
    line(ctx, [[x0,y+22],[x0+span,y+22]], palette.grid);
    if (width) {
      ctx.fillStyle = name === 'Wafer target' ? palette.target : palette.candidate;
      ctx.fillRect(mid-px(width)/2,y-10,px(width),26);
    }
  }
  candidate.curve.forEach((v,i) => {
    ctx.fillStyle = 'rgb(' + Math.round(18 + v*101) + ',' + Math.round(49 + v*176) + ',' + Math.round(60 + v*128) + ')';
    ctx.fillRect(x0+i*span/candidate.curve.length,132,span/candidate.curve.length+1,44);
  });
  for (const edge of [-45,45]) line(ctx, [[mid+px(edge),43],[mid+px(edge),330]], palette.target, 1, [5,6]);
}
function beamMap(ctx, candidate, base, value, stock, distributed) {
  const x0 = 84, x1 = 720, y = 142;
  const depth = 30 * value / stock;
  const normalized = Math.max(candidate.tip, base.tip, 0.01);
  for (let i=0;i<18;i++) {
    const t = i/17;
    const heat = 1-t;
    ctx.fillStyle = 'rgb(' + Math.round(74+163*heat) + ',' + Math.round(193-66*heat) + ',' + Math.round(167-72*heat) + ')';
    ctx.fillRect(x0+i*(x1-x0)/18,y-depth/2,(x1-x0)/18+1,depth);
  }
  for (let i=0;i<9;i++) line(ctx, [[55,y-55+i*14],[x0,y-70+i*14]], palette.faint, 2);
  line(ctx, [[x0,y-73],[x0,y+68]], palette.text, 3);
  const loads = distributed ? sequence(8,t=>x0+50+t*(x1-x0-50)) : [x1];
  for (const x of loads) {
    line(ctx, [[x,52],[x,y-depth/2-7],[x-7,y-depth/2-17]], palette.target, 2);
    line(ctx, [[x,y-depth/2-7],[x+7,y-depth/2-17]], palette.target, 2);
  }
  const profile = curve => curve.map((v,i)=>[x0+(x1-x0)*i/(curve.length-1),y+v/normalized*116]);
  line(ctx, profile(base.curve), palette.baseline, 2,[8,6]);
  line(ctx, profile(candidate.curve), palette.candidate, 4);
  label(ctx, 'Fixed root', 81, 310);
  label(ctx, 'Amplified deflection', x1, 310, palette.candidate, 'right');
}
function plot(ctx, config, base, candidate) {
  const left=105, top=47, width=926, height=199;
  const litho = 'threshold' in candidate;
  const axisMax = litho ? 1 : Math.max(...base.curve,...candidate.curve);
  const scale = litho ? 1 : Math.ceil(axisMax * 1.15 / 10 ** Math.floor(Math.log10(axisMax))) * 10 ** Math.floor(Math.log10(axisMax));
  const points = values => values.map((value,i)=>[left+i*width/(values.length-1),top+height*(1-value/scale)]);
  for(let i=0;i<5;i++){
    const y=top+i*height/4;
    const x=left+i*width/4;
    line(ctx, [[left,y],[left+width,y]], palette.grid, 1);
    line(ctx, [[x,top],[x,top+height]], palette.grid, 1);
    label(ctx,(scale*(1-i/4)).toFixed(scale<=10 ? 2 : 0),left-12,y+7,palette.faint,'right');
    label(ctx,config.xTicks[i],x,top+height+27,palette.faint,'center');
  }
  if(litho){
    const y=top+height*(1-candidate.threshold);
    line(ctx,[[left,y],[left+width,y]],palette.target,2,[5,6]);
    label(ctx,'Resist threshold',left+width-10,y-9,palette.target,'right');
  }
  line(ctx,points(base.curve),palette.baseline,3,[8,6]);
  line(ctx,points(candidate.curve),palette.candidate,3);
  label(ctx,config.yLabel,20,30);
  label(ctx,config.xLabel,left+width/2,312,palette.text,'center');
  label(ctx,'Baseline',760,30,palette.baseline);
  label(ctx,'Candidate',885,30,palette.candidate);
}
function render() {
  const key=options.find(input=>input.checked).value;
  const config=cases[key];
  const value=Number(range.value);
  const base=config.evaluate(config.baseline);
  const candidate=config.evaluate(value);
  byId('parameter-value').textContent=format(value,config.unit,config.step===1?0:1);
  byId('parameter-label').textContent=config.label;
  byId('design-target').textContent=config.target;
  byId('model-scope').textContent=config.scope;
  byId('map-title').textContent=config.mapTitle;
  byId('map-note').textContent=config.mapNote;
  byId('map-caption').textContent=config.mapCaption;
  byId('plot-title').textContent=config.plotTitle;
  byId('plot-caption').textContent=config.plotCaption;
  byId('field-map').setAttribute('aria-label',config.mapTitle);
  byId('response-plot').setAttribute('aria-label',config.plotTitle);
  const candidateMetrics=config.metrics(candidate);
  byId('metric-rows').replaceChildren(...config.metrics(base).map(([metric,initial],i)=>{
    const row=document.createElement('tr');
    [metric,initial,candidateMetrics[i][1]].forEach((value,index)=>{
      const cell=document.createElement(index===0?'th':'td');
      if(index===0)cell.scope='row';
      cell.textContent=value;
      row.append(cell);
    });
    return row;
  }));
  const map=surface('field-map');
  if(map){
    if(key==='litho')lithoMap(map,candidate);
    else beamMap(map,candidate,base,value,config.baseline,key==='wing');
  }
  const chart=surface('response-plot');
  if(chart)plot(chart,config,base,candidate);
}
function selectCase(key) {
  options.find(input=>input.value===key).checked=true;
  const config=cases[key];
  range.min=config.min;
  range.max=config.max;
  range.step=config.step;
  range.value=config.initial;
  render();
}
range.addEventListener('input',render);
options.forEach(input=>input.addEventListener('change',()=>selectCase(input.value)));
document.querySelectorAll('[data-case-link]').forEach(link => link.addEventListener('click', () => {
  byId('workbench').open = true;
  selectCase(link.dataset.caseLink);
}));
selectCase('litho');
