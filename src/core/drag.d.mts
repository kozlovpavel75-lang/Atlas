export type Point={x:number;y:number};
export type Box=Point&{w:number;h:number};
export type Guide={axis:'x'|'y';position:number};
export function dragGeometry(moving:Box[],stationary:Box[],delta:Point,options?:{zoom?:number;grid?:number;guides?:boolean;tolerance?:number;limit?:number}):{delta:Point;guides:Guide[]};
export function selectRectangle<T extends Box&{id:string}>(items:T[],start:Point,end:Point):string[];
