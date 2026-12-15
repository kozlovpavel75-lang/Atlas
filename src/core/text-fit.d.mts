export function wrapText(text:string,width:number,measure:(text:string)=>number):string[];
export function fitTextBox(text:string,geometry:{w:number;h:number},kind:string,measure:(text:string)=>number,options?:{lineHeight?:number;padding?:number;maxWidth?:number;maxHeight?:number}):{w:number;h:number;lines:string[];overflow:boolean};
