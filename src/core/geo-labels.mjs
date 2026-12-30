const inside = (p, view) => p.x >= view.x && p.x <= view.x + view.w && p.y >= view.y && p.y <= view.y + view.h;
const intersects = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

function clipSegment(a, b, view) {
  const dx = b.x - a.x, dy = b.y - a.y;
  let start = 0, end = 1;
  for (const [direction, distance] of [
    [-dx, a.x - view.x], [dx, view.x + view.w - a.x],
    [-dy, a.y - view.y], [dy, view.y + view.h - a.y],
  ]) {
    if (direction === 0) {
      if (distance < 0) return null;
      continue;
    }
    if (direction < 0) start = Math.max(start, distance / direction);
    else end = Math.min(end, distance / direction);
    if (start > end) return null;
  }
  return {a, dx, dy, start, end, length: Math.hypot(dx, dy) * (end - start)};
}

function withinRing(point, ring) {
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1], b = ring[i];
    if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

// Find an interior anchor in the visible portion of a concave polygon.
// Fixed sample budget prevents very complex coastlines from blocking pan.
function interiorAnchor(ring,view,center){
 if(ring.length>2500||ring.length<4)return null;
 let best=null,clearance=0;
 function probe(x,y){
  if(!inside({x,y},view)||!withinRing({x,y},ring))return;
  let d=Math.min(x-view.x,view.x+view.w-x,y-view.y,view.y+view.h-y);
  for(let i=1;i<ring.length&&d>clearance;i++){
   const a=ring[i-1],b=ring[i],dx=b.x-a.x,dy=b.y-a.y;
   const t=Math.min(1,Math.max(0,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1)));
   d=Math.min(d,Math.hypot(x-a.x-t*dx,y-a.y-t*dy));
  }
  if(d>clearance){clearance=d;best={x,y};}
 }
 probe(center.x,center.y);
 for(let k=0;k<3;k++){
  const origin=best??center;
  for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++)
   probe(origin.x+view.w*i/(7*4**k),origin.y+view.h*j/(7*4**k));
 }
 return best;
}

export function geoLabelAnchors(type, points, view) {
  if (type === 'Point') return inside(points[0], view) ? points : [];
  let longest;
  for (let i = 1; i < points.length; i++) {
    const segment = clipSegment(points[i - 1], points[i], view);
    if (segment && (!longest || segment.length > longest.length)) longest = segment;
  }
  const anchors = longest ? [.5, .25, .75].map(fraction => {
    const {a, dx, dy, start, end} = longest;
    const t = start + (end - start) * fraction;
    return {x: a.x + dx * t, y: a.y + dy * t};
  }) : [];
  if (type === 'Polygon') {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const {x, y} of points) {
      left = Math.min(left, x); top = Math.min(top, y);
      right = Math.max(right, x); bottom = Math.max(bottom, y);
    }
    const center = {
      x: (Math.max(view.x, left) + Math.min(view.x + view.w, right)) / 2,
      y: (Math.max(view.y, top) + Math.min(view.y + view.h, bottom)) / 2,
    };
    if (inside(center, view) && withinRing(center, points)) anchors.unshift(center);
    const clipped={x:Math.max(view.x,left),y:Math.max(view.y,top)};
    clipped.w=Math.min(view.x+view.w,right)-clipped.x;
    clipped.h=Math.min(view.y+view.h,bottom)-clipped.y;
    if(clipped.w>0&&clipped.h>0){
      const inner=interiorAnchor(points,clipped,center);
      if(inner&&(inner.x!==anchors[0]?.x||inner.y!==anchors[0]?.y))anchors.unshift({...inner,automatic:true});
    }
  }
  return anchors;
}

function shorten(text, maxWidth, measure) {
  if (measure(text) <= maxWidth) return text;
  const chars = Array.from(text);
  let low = 0, high = chars.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (measure(chars.slice(0, middle).join('') + '…') <= maxWidth) low = middle;
    else high = middle - 1;
  }
  return low ? chars.slice(0, low).join('').trimEnd() + '…' : '';
}

// Store occupied screen cells so nearby features do not scan all placed labels.
export function geoLabelLayout(view, unit, measure) {
  const grid = new Map(), cellSize = 64 * unit;
  function cells(box) {
    const keys = [];
    const left = Math.max(view.x, box.x), right = Math.min(view.x + view.w, box.x + box.w);
    const top = Math.max(view.y, box.y), bottom = Math.min(view.y + view.h, box.y + box.h);
    if (left >= right || top >= bottom) return keys;
    for (let x = Math.floor((left - view.x) / cellSize); x <= Math.floor((right - view.x) / cellSize); x++) {
      for (let y = Math.floor((top - view.y) / cellSize); y <= Math.floor((bottom - view.y) / cellSize); y++) keys.push(`${x}:${y}`);
    }
    return keys;
  }
  function reserve(box) {
    for (const key of cells(box)) {
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(box);
    }
  }
  function place(name, anchors, {size, gap, centered = false, detail = '', offset}) {
    if (!name || !anchors.length) return null;
    const padding = (detail?9:3) * unit, height = (detail?size+29:size+7) * unit;
    const widthOf = text => measure(text) * size / 14;
    const maxWidth=Math.max(1,Math.min(256,view.w/unit-24));
    const text = shorten(name.replace(/\s+/g, ' ').trim(),maxWidth,widthOf);
    detail=detail?shorten(detail,maxWidth,t=>widthOf(t)*.8):'';
    if (!text) return null;
    const width = Math.max(widthOf(text),detail?widthOf(detail)*.8:0) * unit + 2 * padding;
    const space = gap * unit;
    for (const {x, y, automatic} of anchors) {
      if(offset&&automatic)continue;
      if(offset){const box={x:x+offset[0]*unit,y:y+offset[1]*unit,w:width,h:height};if(inside({x:box.x,y:box.y},view)&&inside({x:box.x+width,y:box.y+height},view)){reserve(box);return {text,x:box.x+padding,y:box.y+(size+(detail?7:2))*unit,size,box,anchor:{x,y},detail};}}
      const sides = [
        [x + space, y - height - space / 2], [x - width - space, y - height - space / 2],
        [x + space, y + space / 2], [x - width - space, y + space / 2],
      ];
      const center = [[x - width / 2, y - height - space], [x - width / 2, y + space]];
      for (const [left, top] of centered ? [...center, ...sides] : [...sides, ...center]) {
        const box = {x: left, y: top, w: width, h: height};
        if (!inside({x: left - padding, y: top - padding}, view) ||
            !inside({x: left + width + padding, y: top + height + padding}, view)) continue;
        if (cells(box).some(key => grid.get(key)?.some(other => intersects(box, other)))) continue;
        reserve(box);
        return {text, x: left + padding, y: top + (size + (detail?7:2)) * unit, size,box,anchor:{x,y},detail};
      }
    }
    return null;
  }
  return {reserve, place};
}

