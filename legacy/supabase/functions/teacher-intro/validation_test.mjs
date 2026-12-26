import {Invalid,prepare,rich,verifyFile} from './validation.mjs';

async function rejects(fn){
  try{await fn()}catch(err){if(err instanceof Invalid)return; throw err}
  throw Error('Expected validation failure');
}

Deno.test('Count graphemes and line breaks independently of HTML',async()=>{
  for(const max of [1500,1000]){
    const body='🇵🇱👨‍👩‍👧‍👦é'+'x'.repeat(max-5);
    const html='<p><b>'+body+'</b></p><p><u>A</u></p>';
    if(rich(html,max).plain!==body+'\nA')throw Error('Visible text mismatch');
    await rejects(()=>rich(html,max-1));
  }
  rich('<ol><li><a href="https://example.org/">OK</a></li></ol>',2);
});

Deno.test('Reject unsafe markup, credentials and cabinet links',async()=>{
  for(const html of ['<svg></svg>','<img src=x>','<b onclick="f()">x</b>','<script>x</script>',
    ...['javascript:alert(1)','http://example.org','https://a:b@example.org','https://example.org/?token=x',
    'https://example.org/%3Fstudent%3Ddemo'].map(url=>'<a href="'+url+'">x</a>')]){
    await rejects(()=>rich(html,1500));
  }
});

Deno.test('Do not trust client plain text, old links, file declarations or counts',async()=>{
  const send=overrides=>{
    const f=new FormData();
    f.set('action','save');
    f.set('profile',JSON.stringify({name:'Anna',photo:'',telegram:'',docs:[],bio:'fake',links:['old'],
      educationHtml:'',bioHtml:'<i>Hello</i>',...overrides}));
    return prepare(f);
  };
  const {profile}=await send({});
  if(profile.bio!=='Hello'||'links' in profile)throw Error('Untrusted fields copied');
  for(const invalid of [{name:'x'.repeat(101)},{educationHtml:'x'.repeat(1001)},{bioHtml:'x'.repeat(1501)},
    {telegram:'@abc?token=test'},{docs:Array(11).fill({})},{docs:[{name:'a',mime:'image/png',thumbnail:'data:image/jpeg;base64,/9j/AAAA'}]}]){
    await rejects(()=>send(invalid));
  }
  const mime='application/pdf';
  await verifyFile(new Blob(['%PDF-1.5\n%%EOF'],{type:mime}),mime);
  await rejects(()=>verifyFile(new Blob(['html'],{type:mime}),mime));
  await rejects(()=>verifyFile(new Blob(['%PDF-1.4',new Uint8Array(5242880),'%%EOF'],{type:mime}),mime));
});
