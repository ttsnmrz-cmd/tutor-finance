#!/usr/bin/env python3
"""Offline AI authoring checks, stricter than Exchange's legacy-compatible importer."""
import argparse, json, re, sys, pathlib, unicodedata
from html.parser import HTMLParser
from urllib.parse import urlparse
try:
    from jsonschema import Draft202012Validator
except ImportError:
    sys.exit("Install dependency: python -m pip install jsonschema")
ROOT=pathlib.Path(__file__).parent
SCHEMA=json.loads((ROOT/'exchange-v1.ai.schema.json').read_text(encoding='utf-8'))
MODES={('text',None),('matching',None),('true_false',None),('questions','single'),('text','inline'),('gaps',None),('gaps','typed'),('ranking',None),('ranking','sentence'),('ranking','letters'),('text','columns'),('text','free_columns'),('text','gallery'),('text','image_labeling'),('text','image_gap'),('video',None),('text','vocabulary_list'),('text','game')}
STAGES={'Warm-up / Lead-in','Presentation','Controlled Practice','Freer Practice / Production','Review / Consolidation','Cool-down / Wrap-up','Homework'}
TOKEN=re.compile(r'⟦choice:([a-f0-9-]+)⟧')
def unique(values):return len(values)==len(set(values)) and all(str(v).strip() for v in values)
class TextHTML(HTMLParser):
    def __init__(self):super().__init__(convert_charrefs=True);self.parts=[];self.unsafe=[]
    def handle_starttag(self,tag,attrs):
        if tag in {'script','iframe','img','object','embed','style','mark'}:self.unsafe.append(tag)
        for k,v in attrs:
            if k.startswith('on') or k=='data-storage-path' or (v or '').lower().startswith('javascript:'):self.unsafe.append(k)
        if tag=='br':self.parts.append('\n')
    def handle_data(self,data):self.parts.append(data)
def check(data, purpose=None):
    errors=[]; pending=[]
    def err(path,msg):errors.append(f'{path}: {msg}')
    for e in sorted(Draft202012Validator(SCHEMA).iter_errors(data),key=lambda x:list(map(str,x.path))):
        err('/'.join(map(str,e.path)) or '$', e.message)
    if errors:return errors,pending
    plan=data.get('plan'); blocks=plan['blocks'] if plan else data['blocks']
    if purpose=='lesson' and not plan:err('$','expected kind lesson')
    if purpose in ('homework','exercises','reserve') and plan:err('$','expected kind exercises')
    if purpose=='homework' and any(b['scope']!='homework' for b in blocks):err('$','homework only')
    if purpose=='reserve' and any(b['scope']!='reserve' for b in blocks):err('$','reserve only')
    if purpose=='exercises' and any(b['scope']=='homework' for b in blocks):err('$','use homework package')
    if not unique([b['id'] for b in blocks]):err('blocks','duplicate/empty block ID')
    if plan:
        cover=plan.get('lessonCover',{})
        if 'highlight' in cover and cover['highlight'].strip() not in plan['title']:
            err('plan.lessonCover.highlight','expected exact text from title')
        if 'goalIcons' in cover and len(cover['goalIcons'])!=len(cover.get('goals',[])):
            err('plan.lessonCover.goalIcons','expected one icon per goal')
        image=cover.get('image')
        if image:
            if any(r['id'].strip()==image['id'] for b in blocks for r in b.get('mediaRequests',[])):
                err('plan.lessonCover.image.id','duplicate media request ID')
            pending.append('plan.lessonCover: attach '+image['name'])
        ss=plan['stages']; oo=plan['objectives']
        if not unique([x['id'] for x in ss]) or not unique([x['id'] for x in oo]):err('plan','duplicate/empty stage or objective ID')
        sm={x['id']:x for x in ss}; oi={x['id'] for x in oo}
        for k in ('grammar','vocabulary'):
            tags=plan[k].splitlines()
            if not 2<=len(tags)<=5 or not unique(tags):err('plan.'+k,'2–5 distinct nonempty tags required')
        for st in ss:
            if st['name'] not in STAGES or st['homework']!=(st['name']=='Homework'):err('stage '+st['id'],'unknown section or incorrect homework flag')
            total=sum(b['minutes'] for b in blocks if b['stage']==st['id'] and b['scope']=='lesson')
            if abs(total-st['minutes'])>1e-6:err('stage '+st['id'],'main block minutes do not match stage')
        if abs(sum(x['minutes'] for x in ss if not x['homework'])-plan['duration'])>1e-6:err('plan.duration','stage total mismatch')
        if any(b['scope']=='homework' for b in blocks):err('plan','homework must be a separate package')
    for b in blocks:
        path=b['id']; mode=b.get('choiceMode'); typ=b['type']; items=b['items']; content=b['content']
        if (typ,mode) not in MODES:err(path,'unsupported generation type or mode')
        if not b['title'].strip() or (not content.strip() and 'puzzle' not in b):err(path,'missing title or content')
        if plan:
            if b['stage'] not in sm or not set(b['objectives'])<=oi:err(path,'unknown stage/objective')
        elif b['objectives']:err(path,'exercise package: objectives []')
        if b['scope']=='homework' and ('teacherNote' in b or b.get('reserveForLesson') or b.get('hiddenFromStudent')):err(path,'homework: no teacherNote or hidden/reserve flags')
        if b.get('freeOrdering') is not None and (typ,mode)!=('ranking',None):err(path,'freeOrdering only for ordinary Ordering')
        optional={'columns':mode in ('columns','free_columns'),'vocabularyWords':mode=='vocabulary_list','game':mode=='game','imageGapMode':mode=='image_gap','labelZones':mode in ('image_labeling','image_gap'),'labelPendingAnswers':mode in ('image_labeling','image_gap'),'labelDistractors':mode=='image_labeling','labelImageWidth':mode in ('image_labeling','image_gap'),'galleryLayout':mode=='gallery','wordsPerColumn':mode=='vocabulary_list','mediaLinks':typ=='video','externalMedia':typ=='video','mediaContentIsText':typ=='video'}
        for key,allowed in optional.items():
            if key in b and not allowed:err(path,'unexpected '+key+' for mode')
        if mode in ('inline','single','sentence','letters','columns','free_columns') or typ in ('matching','true_false','gaps','ranking'):
            if not items:err(path,'missing items')
        elif mode=='gallery' and b.get('freeBoard'):
            if any(not it['prompt'].strip() for it in items):err(path,'empty board card')
        elif items:err(path,'items must be [] for this mode')
        if mode in ('inline','single'):
            for i,it in enumerate(items):
                op=it.get('options',[]); idx=it.get('choiceAnswerIndex'); inds=it.get('choiceAnswerIndices')
                if len(op)<2 or not unique(op) or not it['prompt'].strip():err(path,f'item {i+1}: incomplete or duplicate options')
                if mode=='inline':
                    if inds is not None or not isinstance(idx,int) or idx>=len(op) or idx<0 or it.get('expected')!=op[idx] or it['prompt']!=it.get('expected'):err(path,f'item {i+1}: inline key mismatch')
                else:
                    if not inds or any(j>=len(op) or j<0 for j in inds):err(path,f'item {i+1}: missing/invalid choice indices')
                    elif len(inds)==1 and (idx!=inds[0] or it.get('expected')!=op[inds[0]]):err(path,f'item {i+1}: single key mismatch')
                    elif len(inds)>1 and ('expected' in it or idx is not None):err(path,f'item {i+1}: omit singleton key for multiple answers')
        if mode=='inline':
            ids=[it.get('inlineChoiceId','') for it in items]; markers=TOKEN.findall(content)
            if markers!=ids or not unique(ids) or content.count('⟦choice:')!=len(ids):err(path,'inline markers and items must match exactly in order')
            fc=b.get('editorFormatting',{}).get('content')
            if fc and TOKEN.findall(fc['html'])!=markers:err(path,'HTML marker mismatch')
        elif '⟦choice:' in content:err(path,'inline marker outside inline mode')
        if 'puzzle' in b:
            cards=b['puzzle']['cards']
            if len(cards)!=len(items):err(path,'one item per puzzle card')
            for i,(card,item) in enumerate(zip(cards,items)):
                word,mask=card['word'],card['mask']
                if len(mask)!=len(word) or '_' not in mask or any(m not in ('_',w) for w,m in zip(word,mask)):err(path,f'card {i+1}: invalid mask')
                if card['rebus'] and not (card['left'] or card['right']):err(path,f'card {i+1}: missing rebus clue')
                expected=word if card['rebus'] else ''.join(w for w,m in zip(word,mask) if m=='_')
                if item.get('expected')!=expected or item['prompt'] or item.get('options'):err(path,f'card {i+1}: answer mismatch')
        elif typ=='gaps':
            if len(re.findall(r'_{2,}',content))!=len(items) or any(m!='____' for m in re.findall(r'_{2,}',content)):err(path,'exactly one ____ per item')
            if any(not it.get('expected','').strip() or it.get('options') or it['prompt'] for it in items):err(path,'gap: empty prompt, nonempty expected, no options')
        for it in items:
            if 'sentenceHint' in it and (mode!='sentence' or not it['sentenceHint'].strip() or it['sentenceHint'].strip()==it.get('expected')):
                err(path,'use a separate nonempty question only in Build an answer')
        if mode=='sentence':
            if not unique([it.get('sentenceId','') for it in items]):err(path,'sentence IDs')
            for it in items:
                tiles=it.get('sentenceTiles',[]); parts=[' '.join(t['parts']) for t in tiles]
                if len(tiles)<2 or not unique([t['id'] for t in tiles]) or any(not t.strip() for t in parts) or it.get('expected')!=' '.join(parts) or it['prompt']!=it.get('expected') or it.get('options')!=parts:err(path,'sentence canonical prompt/expected/options/tiles mismatch')
        if mode=='letters':
            if not unique([it.get('letterWordId','') for it in items]) or any(not it.get('expected','').strip() or ' ' in it.get('expected','').strip() for it in items):err(path,'invalid word/letter ID')
        if mode in ('columns','free_columns'):
            cols=b.get('columns',[]); ids=[c['id'] for c in cols]
            if len(cols)<2 or not unique(ids) or not unique([c['title'] for c in cols]) or not unique([i.get('columnWordId','') for i in items]):err(path,'invalid columns or word IDs')
            for it in items:
                if not it['prompt'].strip() or (mode=='columns' and it.get('expected') not in ids) or (mode=='free_columns' and 'expected' in it):err(path,'column item key mismatch')
        if typ=='matching' and any(not it['prompt'].strip() or not it.get('expected','').strip() for it in items):err(path,'incomplete match')
        if typ=='true_false' and any(not it['prompt'].strip() or it.get('expected') not in ('True','False') for it in items):err(path,'invalid true/false key')
        if typ=='ranking' and mode is None and (len(items)<2 or any(not it['prompt'].strip() for it in items)):err(path,'Ordering requires 2+ nonempty items')
        if mode=='vocabulary_list' and (not b.get('vocabularyWords') or any(not all(w[k].strip() for k in ('word','ipa','translation')) for w in b['vocabularyWords'])):err(path,'incomplete vocabulary')
        if mode=='game':
            g=b['game']; words=[unicodedata.normalize('NFKC',x[0]).strip().lower() for x in g['pairs']]
            if len(words)<g['size']**2 or not unique(words) or (g['mode']=='pictures' and any(not p[1].strip() for p in g['pairs'])):err(path,'incomplete or duplicate Bingo words')
        requests=b.get('mediaRequests',[])
        if requests:
            if not unique([r['id'] for r in requests]):err(path,'duplicate media ID')
            pending.extend(f"{path}: attach {r['name']}" for r in requests)
        if 'matchingPictures' in b and typ!='matching':err(path,'matchingPictures requires matching')
        if b.get('matchingPictures'):
            images={r['id'] for r in requests if r['target']=='inline'}
            ids=[]
            for it in items:
                html=it.get('editorFormatting',{}).get('expected',{}).get('html','')
                matches=re.findall(r"""data-mec-image=["']([a-f0-9-]{36})["']""",html)
                if len(matches)!=1 or matches[0] not in images:err(path,'missing matching picture')
                ids.extend(matches)
            if not unique(ids):err(path,'duplicate matching picture')
        board=mode=='gallery' and b.get('freeBoard')
        if not board and (any(k in b for k in ('freeBoard','boardCheck','boardPattern','boardBackground')) or any('boardTone' in it for it in items)):err(path,'board settings require Free Board')
        if mode=='gallery':
            photos=sum(r['target']=='gallery' for r in requests)
            if board:
                if b.get('boardBackground') and not photos:err(path,'board background image required')
                if len(items)+photos-int(bool(b.get('boardBackground')))<1:err(path,'board cards required')
            elif not photos:err(path,'gallery request required')
        if typ=='video' and not (any(r['target']=='media' for r in requests) or b.get('mediaLinks') or b.get('externalMedia')):err(path,'media source required')
        if b.get('spotDifferences'):
            if sum(r['target']=='label' and r['kind']=='image' for r in requests)!=1:err(path,'one composite A/B picture required')
        elif mode in ('image_labeling','image_gap'):
            zones=b.get('labelZones',[])
            if not any(r['target']=='label' for r in requests):err(path,'label image request required')
            if not zones and not b.get('labelPendingAnswers'):err(path,'missing zones or pending answers')
            if zones and (not unique([z['id'] for z in zones]) or any(not z['answer'].strip() or z['x']+z['w']>100.000001 or z['y']+z['h']>100.000001 for z in zones)):err(path,'invalid zones')
            if not zones:pending.append(path+': configure image zones after attaching the actual picture')
        for owner in [b,*items,*b.get('columns',[]),*b.get('labelZones',[]),*(t for it in items for t in it.get('sentenceTiles',[]))]:
            for key,entry in owner.get('editorFormatting',{}).items():
                actual=owner.get(key)
                if key.startswith('option:'):
                    try:actual=owner['options'][int(key.split(':')[1])]
                    except (KeyError,IndexError,ValueError):actual=None
                elif key=='text':actual=' '.join(owner.get('parts',[]))
                elif key=='bank':actual=owner.get('answer',owner.get('expected','')).strip()
                elif key.startswith('distractor:'):
                    try:actual=owner['labelDistractors'][int(key.split(':')[1])]
                    except (KeyError,IndexError,ValueError):actual=None
                if actual!=entry['plain']:err(path,'editorFormatting plain mismatch: '+key)
                parser=TextHTML();parser.feed(entry['html'])
                if parser.unsafe:err(path,'unsafe HTML: '+','.join(parser.unsafe))
        for r in requests:
            if r['target']=='inline' and not re.search(r'data-mec-image=["\']'+re.escape(r['id'])+r'["\']',json.dumps([o.get('editorFormatting',{}) for o in [b,*items]]).replace('\\"','"')):err(path,'inline media marker missing')
    return errors,pending
def main():
    p=argparse.ArgumentParser();p.add_argument('files',nargs='+');p.add_argument('--purpose',choices=['lesson','exercises','homework','reserve']);a=p.parse_args()
    failed=False
    for name in a.files:
        try:
            raw=pathlib.Path(name).read_bytes()
            if len(raw)>32*1024*1024: raise ValueError('JSON exceeds 32 MiB')
            data=json.loads(raw.decode('utf-8-sig'))
            errors,pending=check(data,a.purpose)
        except Exception as e:errors=[str(e)];pending=[]
        print(name+': '+('FAIL' if errors else 'PASS (pending media)' if pending else 'PASS'))
        for e in errors:print('  ERROR:',e)
        for w in pending:print('  PENDING:',w)
        failed|=bool(errors)
    return int(failed)
if __name__=='__main__':sys.exit(main())
