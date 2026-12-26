/* One request per explicit save or document open. No signed URLs or prefetch. */
(() => {
  'use strict';
  async function send(body,owner,asFile=false){
    const config=window.ppIntroConfig;
    const origin=config?new URL(config.endpoint,location.origin).origin:SUPABASE_URL;
    const headers={apikey:config?config.key:SUPABASE_KEY};
    if(asFile)headers['Content-Type']='application/json';
    if(owner){
      const {data:{session}}=await supabaseClient.auth.getSession();
      if(!session||session.user.id!==owner)throw Error('Session changed');
      headers.Authorization='Bearer '+session.access_token;
    }
    const response=await fetch(origin+'/functions/v1/teacher-intro',{
      method:'POST',headers,body,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'
    });
    if(!response.ok)throw Error('Profile request failed');
    return asFile?response.blob():response.json();
  }
  window.ppIntroFile=({id,owner,slug})=>send(
    JSON.stringify(owner?{id}:{id,slug}),owner?window.currentUser?.id:null,true
  );
  window.ppSaveIntro=(action,profile,owner)=>{
    const form=new FormData();
    form.set('action',action);
    if(profile){
      const docs=profile.docs.map(({file,...doc},i)=>{
        if(file)form.set('doc'+i,file,'document');
        return doc;
      });
      form.set('profile',JSON.stringify({...profile,docs}));
    }
    return send(form,owner);
  };
})();
