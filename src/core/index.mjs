// Read-only lookup API over a validated immutable project snapshot.
export function createProjectIndex(project) {
  const byId = list => new Map(list.map(x=>[x.id,x]));
  const entities=byId(project.entities), relations=byId(project.relations), events=byId(project.events), sheets=byId(project.sheets);
  const incident=new Map(), views=new Map(), participants=new Map(), elements=new Map();
  const add=(map,key,value)=>{let list=map.get(key);if(!list){list=[];map.set(key,list);}list.push(value);};
  for(const r of relations.values()){add(incident,r.from,r);if(r.to!==r.from)add(incident,r.to,r);}
  for(const event of events.values())for(const id of new Set(event.participantIds))add(participants,id,event);
  for(const sheet of sheets.values()){
    elements.set(sheet.id,byId(sheet.elements));
    for(const element of sheet.elements)if(element.fact)add(views,element.fact.kind+':'+element.fact.id,{sheetId:sheet.id,elementId:element.id});
  }
  return Object.freeze({
    entity:id=>entities.get(id),relation:id=>relations.get(id),event:id=>events.get(id),sheet:id=>sheets.get(id),element:(sheetId,id)=>elements.get(sheetId)?.get(id),
    incident:id=>[...(incident.get(id)??[])],eventsFor:id=>[...(participants.get(id)??[])],viewsFor:(kind,id)=>(views.get(kind+':'+id)??[]).map(x=>({...x})),
  });
}
