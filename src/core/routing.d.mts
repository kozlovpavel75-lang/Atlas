export type Point={x:number;y:number};
export type Box=Point&{w:number;h:number};
export type RouteResult={ok:true;points:Point[];length:number}|{ok:false;reason:string;points:Point[];segment?:number};
export function routeVia(start:Point,end:Point,obstacles?:Box[],waypoints?:Point[],options?:{clearance?:number;maxObstacles?:number}):RouteResult;
export function routeForEditor(start:Point,end:Point,obstacles:Box[],options?:{clearance?:number;maxObstacles?:number}):RouteResult;
