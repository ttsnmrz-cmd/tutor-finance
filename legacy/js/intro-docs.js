/* Only thumbnails are in the profile response. Resolve a full document on demand. */
(() => {
  'use strict';
  const types=['application/pdf','image/jpeg','image/png','image/webp'];
  const message=key=>window.ppSharedMessage('teacherIntro.doc'+key[0].toUpperCase()+key.slice(1));
  function shortName(name){
    if (!Intl.Segmenter) return Array.from(name).slice(0,100).join('');
    return Array.from(new Intl.Segmenter().segment(name),item=>item.segment).slice(0,100).join('');
  }
  const icons = {
    upload:'M12 16V4m-5 5 5-5 5 5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4',
    previous:'M15 5l-7 7 7 7', next:'M9 5l7 7-7 7',
    rename:'M16 4l4 4L8 20l-5 1 1-5zM13 7l4 4', remove:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
    close:'M5 5l14 14M5 19 19 5'
  };
  function elem(tag, cls, text) {
    const node = document.createElement(tag);
    node.className = cls;
    if (text) node.textContent = text;
    return node;
  }
  function button(key, title, action) {
    const b = elem('button', 'dc-button dc-'+key);
    b.type = 'button';
    b.title = title;
    b.setAttribute('aria-label', title);
    if (icons[key]) b.innerHTML = '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[key]+'"/></svg>';
    b.onclick = action;
    return b;
  }

  async function checkFile(file,mime) {
    if (!(file instanceof Blob) || !types.includes(mime) || !file.size || file.size>5*1024*1024) throw Error();
    const prefix=String.fromCharCode(...new Uint8Array(await file.slice(0,12).arrayBuffer()));
    const valid={
      'application/pdf':prefix.startsWith('%PDF-'),
      'image/jpeg':prefix.startsWith('\xff\xd8\xff'),
      'image/png':prefix.startsWith('\x89PNG\r\n\x1a\n'),
      'image/webp':prefix.startsWith('RIFF')&&prefix.slice(8)==='WEBP'
    };
    if (!valid[mime]) throw Error();
  }
  async function localFile(file) {
    const mime=file.type;
    await checkFile(file,mime);
    const name=shortName(file.name.replace(/\.[^.]*$/,'').trim())||message('empty');
    if (mime==='application/pdf')return {name,mime,file,thumbnail:''};
    const bitmap=await createImageBitmap(file);
    try {
      const canvas=document.createElement('canvas');
      const ctx=canvas.getContext('2d');
      for(const size of [320,224,144,96]){
        const scale=Math.min(1,size/Math.max(bitmap.width,bitmap.height));
        canvas.width=Math.max(1,Math.round(bitmap.width*scale));
        canvas.height=Math.max(1,Math.round(bitmap.height*scale));
        ctx.fillStyle='white';
        ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
        const thumbnail=canvas.toDataURL('image/jpeg',.72);
        if(thumbnail.length<=24000 && thumbnail.startsWith('data:image/jpeg;base64,'))return {name,mime,file,thumbnail};
      }
      throw Error();
    } finally {bitmap.close();}
  }
  function thumbnail(doc) {
    if(doc.mime==='application/pdf')return elem('span','dc-pdf','PDF');
    const img=elem('img','dc-image');
    img.alt='';
    if(doc.thumbnail?.startsWith('data:image/jpeg;base64,') && doc.thumbnail.length<=24000)img.src=doc.thumbnail;
    return img;
  }
  async function enlarge(doc,owner,slug) {
    const dialog=elem('dialog','dc-view');
    dialog.dataset.teacherIntro='';
    dialog.setAttribute('aria-label',doc.name);
    const toolbar=elem('div','dc-toolbar');
    const status=elem('p','dc-note',window.ppSharedMessage('common.loading'));
    status.setAttribute('role','status');
    toolbar.append(elem('strong','',doc.name),button('close',message('close'),()=>dialog.close()));
    dialog.append(toolbar,status);
    document.body.append(dialog);
    let url;
    dialog.onclose=()=>{
      dialog.remove();
      if(url)URL.revokeObjectURL(url);
    };
    dialog.onclick=e=>{
      if(e.target!==dialog)return;
      const r=dialog.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
    };
    dialog.showModal();
    try {
      const blob=doc.file||await window.ppIntroFile({id:doc.id,owner,slug});
      await checkFile(blob,doc.mime);
      if(!dialog.open)return;
      // The response body is never assigned directly as a URL or rendered as markup.
      url=URL.createObjectURL(blob.slice(0,blob.size,doc.mime));
      if(doc.mime==='application/pdf'){
        const object=elem('object','dc-reader');
        object.type='application/pdf';
        object.data=url;
        object.setAttribute('aria-label',doc.name);
        const fallback=elem('a','',message('pdf'));
        fallback.href=url;
        fallback.download=doc.name+'.pdf';
        object.append(fallback);
        status.replaceWith(object);
      }else{
        const image=elem('img','dc-image');
        image.alt=doc.name;
        image.src=url;
        await image.decode();
        if(dialog.open)status.replaceWith(image);
      }
    } catch { status.textContent=message('loadError'); }
  }

  window.ppIntroDocs=(host,docs,{edit=false,owner=false,slug,onChange=()=>{}}={})=>{
    const root=elem('div','dc-docs');
    const grid=elem('div','dc-grid');
    const status=elem('p','dc-note');
    const upload=button('upload',message('upload'),()=>input.click());
    const input=elem('input','dc-chooser');
    input.type='file';
    input.multiple=true;
    input.accept=types.join(',');
    input.hidden=true;
    input.onchange=async()=>{
      const files=Array.from(input.files);
      input.value='';
      upload.disabled=true;
      host.setAttribute('aria-busy','true');
      status.textContent=window.ppSharedMessage('common.loading');
      let error='';
      let changed=false;
      for(const file of files){
        if(docs.length>=10){error=message('full');break;}
        try {
          const doc=await localFile(file);
          if(!host.contains(root))return;
          docs.push(doc);
          changed=true;
        }catch {error=message('invalid');}
      }
      host.removeAttribute('aria-busy');
      status.textContent=error;
      redraw();
      if(changed)onChange();
    };
    if(edit){
      const toolbar=elem('div','dc-toolbar');
      upload.append(document.createTextNode(message('upload')));
      toolbar.append(elem('h3','dc-title',message('title')),upload);
      status.setAttribute('role','status');
      root.append(toolbar,input,elem('p','dc-help',message('details')),grid,status,elem('p','dc-warning',message('warning')));
    }else root.append(grid);
    host.removeAttribute('aria-busy');
    host.replaceChildren(root);
    function redraw(){
      upload.disabled=docs.length>=10 || host.hasAttribute('aria-busy');
      grid.replaceChildren();
      docs.forEach((doc,i)=>{
        const card=elem('div','dc-card');
        const open=button('open',message('open')+' · '+doc.name,()=>enlarge(doc,edit||owner,slug));
        const name=elem('span','dc-name',doc.name);
        open.append(thumbnail(doc),name);
        card.append(open);
        if(edit){
          const actions=elem('div','dc-actions');
          const move=step=>{
            docs.splice(i,1);
            docs.splice(i+step,0,doc);
            redraw();
            const btn=grid.children[i+step].querySelector(step<0?'.dc-previous':'.dc-next');
            (btn.disabled?grid.children[i+step].querySelector('.dc-rename'):btn).focus();
            onChange();
          };
          const previous=button('previous',message('previous'),()=>move(-1));
          const next=button('next',message('next'),()=>move(1));
          previous.disabled=i===0;
          next.disabled=i===docs.length-1;
          const rename=button('rename',message('rename'),()=>{
            if(card.querySelector('input'))return;
            const field=elem('input','dc-label');
            field.value=doc.name;
            field.setAttribute('aria-label',message('rename'));
            name.hidden=true;
            card.insertBefore(field,actions);
            function finish(cancel){
              field.onblur=null;
              const value=shortName(field.value.trim());
              field.remove();
              name.hidden=false;
              if(!cancel&&value&&value!==doc.name){
                doc.name=value;
                name.textContent=value;
                open.title=message('open')+' · '+value;
                open.setAttribute('aria-label',open.title);
                onChange();
              }
            }
            field.onblur=()=>finish(false);
            field.onkeydown=e=>{
              if(e.key==='Escape'||e.key==='Enter'){
                e.stopPropagation();e.preventDefault();
                finish(e.key==='Escape');rename.focus();
              }
            };
            field.focus();field.select();
          });
          const remove=button('remove',message('remove'),()=>{
            docs.splice(i,1);status.textContent='';redraw();
            (grid.children[Math.min(i,docs.length-1)]?.querySelector('.dc-remove')||upload).focus();
            onChange();
          });
          actions.append(previous,rename,next,remove);
          card.append(actions);
        }
        grid.append(card);
      });
    }
    redraw();
  };
})();
