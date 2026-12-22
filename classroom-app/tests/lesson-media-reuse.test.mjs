import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lessonMedia,fileDigest} from '../src/exchange/lessonMedia.ts';
import {parseExchange,blockWarnings,importedPlan} from '../src/exchange/model.ts';
import {readFileSync} from 'node:fs';

const image={id:'a',storagePath:'teacher/a.jpg',name:'image.jpg',caption:'old',exchangeRequestId:'pic',exchangeRequestName:'Illustration'};
const gallery={kind:'image',target:'gallery',id:'pic',name:'Illustration'};
const plan={blocks:[{items:[],galleryImages:[image]}]};

test('reuses uploaded assets only from this plan by request, asset ID or exact name',()=>{
 const find=lessonMedia(plan);
 assert.equal(find(gallery),image);
 assert.equal(find({...gallery,id:'a',name:'Updated'}),image);
 assert.equal(find({...gallery,id:'new',name:image.name}),image);
 assert.equal(find({...gallery,id:'new',storagePath:'outside/a.jpg'}).storagePath,image.storagePath);
 assert.equal(find({...gallery,target:'label'}),undefined);
 assert.equal(find({...gallery,id:'new',name:'elsewhere.jpg'}),undefined);
 assert.equal(lessonMedia({blocks:[]})(gallery),undefined);
 assert.equal(lessonMedia({blocks:[{items:[],galleryImages:[{...image,storagePath:undefined}]}]})(gallery),undefined);
});

test('rejects ambiguous filenames and conflicting identifiers, preserving duplicates of the same reference',()=>{
 const copy={...image,id:'b',storagePath:'teacher/b.jpg',exchangeRequestId:'second',exchangeRequestName:'Two'};
 const find=lessonMedia({blocks:[...plan.blocks,{items:[],galleryImages:[copy,image]}]});
 assert.equal(find({...gallery,id:'changed',name:image.name}),null);
 assert.equal(find({...gallery,name:'Two'}),null);
 assert.equal(find(gallery),image);
 assert.equal(lessonMedia({blocks:[{items:[],galleryImages:[image,{...copy,exchangeRequestId:'pic'}]}]})(gallery),null);
});

test('honors request kind and textbook source, including regenerated IDs and reordered source fields',()=>{
 const track={id:'t',kind:'audio',name:'track.mp3',storagePath:'teacher/a.mp3',exchangeRequestId:'track',exchangeSource:{textbook:'A',track:'2'}};
 const find=lessonMedia({blocks:[{items:[],mediaFiles:[track]}]});
 const request={id:'track',kind:'audio',target:'media',name:'track.mp3',source:{track:'2',textbook:'A'}};
 assert.equal(find({...request,id:'other'}),track);
 assert.equal(find({...request,kind:'video'}),undefined);
 assert.equal(find({...request,source:{...request.source,track:'3'}}),null);
});

test('different bytes override the old filename and ID, identical package bytes can be reused',async()=>{
 const digest=await fileDigest(new File(['one'],'image.jpg'));
 const find=lessonMedia({blocks:[{items:[],galleryImages:[{...image,exchangeDigest:digest}]}]});
 assert.equal(find(gallery,await fileDigest(new File(['two'],'image.jpg'))),undefined);
 assert.equal(find(gallery,await fileDigest(new File(['one'],'other.jpg'))).storagePath,image.storagePath);
});

test('matching uses the parsed request before ID remapping and suppresses only resolved warnings',()=>{
 const {plan}=parseExchange(readFileSync(new URL('../../docs/profiprofit-exchange-v1.fixture.json',import.meta.url),'utf8'));
 const original=plan.blocks.find(b=>b.mediaRequests?.some(r=>r.target==='gallery'));
 const request=original.mediaRequests[0];
 const block={...original,mediaRequests:[request,{...request,id:'still-missing',name:'missing.jpg'}]};
 const find=lessonMedia({blocks:[{items:[],galleryImages:[{...image,exchangeRequestId:request.id,exchangeSource:request.source}]}]});
 assert.deepEqual(blockWarnings(block,false,r=>!!find(r)).filter(s=>s.startsWith('Missing media:')),['Missing media: '+['missing.jpg',...Object.values(request.source||{})].join(' · ')]);
 const copy=importedPlan({...plan,blocks:[{...block,galleryImages:[find(request)],mediaRequests:block.mediaRequests.slice(1)}]});
 assert.equal(copy.blocks[0].galleryImages[0].storagePath,image.storagePath);
 assert.equal(copy.blocks[0].mediaRequests.length,1);
 assert.equal(block.mediaRequests.length,2);
});
