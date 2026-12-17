// Menus are anchored to the canvas or its toolbar, never to exported SVG.
export function mountCanvasMenu(canvas){
  const menu=document.createElement('div');
  menu.id='canvasMenu';
  menu.setAttribute('role','menu');
  menu.setAttribute('aria-label','Дії на полотні');
  menu.hidden=true;
  document.body.append(menu);
  let returnFocus;
  function close(restore=false){
    if(menu.hidden)return;
    menu.hidden=true;
    if(restore)(returnFocus||canvas).focus({preventScroll:true});
  }
  function open({x,y,items,anchor=canvas}){
    close();
    returnFocus=anchor;
    menu.replaceChildren();
    let previousSeparator=true;
    for(const item of items){
      if(item===null){
        if(previousSeparator)continue;previousSeparator=true;
        const divider=document.createElement('div');
        divider.setAttribute('role','separator');
        menu.append(divider);
        continue;
      }
      previousSeparator=false;
      const node=document.createElement('button');
      node.type='button';node.setAttribute('role','menuitem');
      node.tabIndex=-1;node.dataset.action=item.id;node.disabled=!!item.disabled;
      node.textContent=item.label;
      node.onclick=()=>{close(true);item.run();};
      menu.append(node);
    }
    if(menu.lastElementChild?.getAttribute('role')==='separator')menu.lastElementChild.remove();
    menu.hidden=false;
    menu.style.left=Math.max(8,Math.min(x,window.innerWidth-menu.offsetWidth-8))+'px';
    menu.style.top=Math.max(8,Math.min(y,window.innerHeight-menu.offsetHeight-8))+'px';
    menu.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
  }
  menu.addEventListener('keydown',event=>{
    const items=[...menu.querySelectorAll('button:not(:disabled)')];
    const index=items.indexOf(document.activeElement);
    const {key}=event;
    if(key==='Escape'||key==='Tab'){close(true);event.preventDefault();event.stopPropagation();return;}
    if(!['ArrowUp','ArrowDown','Home','End'].includes(key))return;
    event.preventDefault();
    const next=key==='Home'?0:key==='End'?items.length-1:index<0?(key==='ArrowDown'?0:items.length-1):(index+(key==='ArrowDown'?1:-1)+items.length)%items.length;
    items[next]?.focus();
  });
  document.addEventListener('pointerdown',event=>{if(!menu.contains(event.target))close();},true);
  document.addEventListener('focusin',event=>{if(!menu.contains(event.target))close();});
  window.addEventListener('resize',()=>close());
  window.addEventListener('blur',()=>close());
  return {open,close};
}

