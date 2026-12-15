export type ShapeGeometry = {x:number;y:number;w:number;h:number};
export type ResizeHandle = 'n'|'s'|'e'|'w'|'ne'|'nw'|'se'|'sw';
export type ArrangeMode = 'left'|'center'|'right'|'top'|'middle'|'bottom'|'horizontal'|'vertical';
export type StackDirection = 'front'|'back'|'forward'|'backward';
export function resizeGeometry(g:ShapeGeometry,handle:ResizeHandle,dx:number,dy:number,options?:{min?:number;aspect?:boolean}):ShapeGeometry;
export function arrangeGeometry(items:{id:string;geometry:ShapeGeometry}[],mode:ArrangeMode):Map<string,ShapeGeometry>;
export function reorderLayer<T extends {id:string;layerId:string}>(elements:T[],ids:string[],direction:StackDirection):T[];
