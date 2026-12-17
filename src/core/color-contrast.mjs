// Relative luminance and contrast for opaque sRGB document colors.
const valid=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
export function luminance(color){
 if(!valid(color))throw Error('Invalid contrast color');
 const channels=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 return .2126*channels[0]+.7152*channels[1]+.0722*channels[2];
}
export function contrastRatio(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
export function contrastColor(preferred,background,minimum=4.5,alternatives=['#172d3f','#ffffff','#000000']){
 if(contrastRatio(preferred,background)>=minimum)return preferred;
 return alternatives.find(c=>contrastRatio(c,background)>=minimum)??['#ffffff','#000000'].sort((a,b)=>contrastRatio(b,background)-contrastRatio(a,background))[0];
}
export const contrastOutline=ink=>contrastRatio(ink,'#ffffff')>=contrastRatio(ink,'#000000')?'#ffffff':'#000000';
export function paperColors(backgrounds,target){
 const b=backgrounds?.[target];
 return b?.kind==='gradient'?[b.gradient.from,b.gradient.to,b.color]:[b?.color??'#ffffff'];
}
// Preserve the user's chosen ink, but give transparent text a contrasting
// contour if the paper or a gradient endpoint would make it unreadable.
export function textContour(ink,backgrounds,target,fontSize){
 return paperColors(backgrounds,target).some(c=>contrastRatio(ink,c)<4.5)?{stroke:contrastOutline(ink),'stroke-width':Math.min(2,fontSize*.12),'stroke-linejoin':'round','paint-order':'stroke fill'}:{};
}
