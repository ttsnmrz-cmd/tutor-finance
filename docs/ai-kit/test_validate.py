import copy,json,pathlib
from validate import check
root=pathlib.Path(__file__).parent
def read(n):return json.loads((root/n).read_text(encoding='utf-8'))
lesson=read('lesson.example.json'); examples=read('exercise-types.example.json'); reserve=read('exercises.example.json'); hw=read('homework.example.json')
spot=read('spot-differences.example.json')
puzzles=read('word-puzzle.example.json')
for name,data,mode in [('spot',spot,'exercises'),('puzzles',puzzles,'lesson'),('lesson',lesson,'lesson'),('types',examples,'exercises'),('reserve',reserve,'reserve'),('homework',hw,'homework')]:
    e,p=check(data,mode);assert not e,(name,e);print('PASS',name)
def rejected(name,data,mutate):
    z=copy.deepcopy(data);mutate(z);e,_=check(z);assert e,name;print('REJECT',name)
def block(data,mode):return next(b for b in data['blocks'] if b.get('choiceMode')==mode)
rejected('puzzle key mismatch',puzzles,lambda d:d['plan']['blocks'][0]['items'][0].update(expected='robot'))
rejected('puzzle mask mismatch',puzzles,lambda d:d['plan']['blocks'][0]['puzzle']['cards'][0].update(mask='robot'))
rejected('spot as gallery',spot,lambda d:d['blocks'][0].update(choiceMode='gallery'))
rejected('spot without picture',spot,lambda d:d['blocks'][0].pop('mediaRequests'))
rejected('spot with two pictures',spot,lambda d:d['blocks'][0]['mediaRequests'].append(dict(d['blocks'][0]['mediaRequests'][0],id='second')))
rejected('spot with zones',spot,lambda d:d['blocks'][0].update(labelPendingAnswers=['bed']))
rejected('ordinary labels still need answers',spot,lambda d:d['blocks'][0].pop('spotDifferences'))
rejected('extra root metadata',examples,lambda d:d.update(title='bad'))
rejected('legacy Speaking',examples,lambda d:block(d,'single').pop('choiceMode'))
rejected('unknown mode',examples,lambda d:block(d,'single').update(choiceMode='quiz'))
rejected('inline marker mismatch',examples,lambda d:block(d,'inline')['items'][0].update(inlineChoiceId='a9'))
rejected('invalid inline ID',examples,lambda d:block(d,'inline')['items'][0].update(inlineChoiceId='t1000'))
rejected('bad choice index',examples,lambda d:block(d,'single')['items'][0].update(choiceAnswerIndex=99))
rejected('instructions conflict',examples,lambda d:d['blocks'][0].update(instructions='Read'))
rejected('reserve missing flag',reserve,lambda d:d['blocks'][0].pop('reserveForLesson'))
rejected('timing mismatch',lesson,lambda d:d['plan'].update(duration=59))
rejected('sentence answer mismatch',examples,lambda d:block(d,'sentence')['items'][0].update(prompt='Different'))
rejected('unknown field',examples,lambda d:d['blocks'][0].update(customType='new'))
rejected('Bingo incomplete',examples,lambda d:block(d,'game')['game']['pairs'].pop())
rejected('lesson missing stage',lesson,lambda d:d['plan']['blocks'][0].pop('stage'))
rejected('lesson unknown stage',lesson,lambda d:d['plan']['blocks'][0].update(stage='absent'))
rejected('exercise objective reference',examples,lambda d:d['blocks'][0].update(objectives=['unknown']))
rejected('gap mismatch',examples,lambda d:block(d,'typed').update(content='**Type the word.**'))
rejected('three underscores instead of four',examples,lambda d:block(d,'typed').update(content=block(d,'typed')['content'].replace('____','___',1)))
rejected('gap size on exercise instead of on item',examples,lambda d:block(d,'typed').update(gapSize='short'))
try:
    json.loads(json.dumps(lesson)[:-1])
except json.JSONDecodeError:
    print('REJECT truncated JSON before Exchange validation')
else:
    raise AssertionError('missing final root brace accepted')


rejected('answer leaked as hint',reserve,lambda d:block(d,'sentence')['items'][0].update(sentenceHint='I get up at seven.'))
rejected('hint outside sentence',examples,lambda d:block(d,'single')['items'][0].update(sentenceHint='Hint'))

# Gemini regression: each invalid shape below is valid JSON but not a sentence tile array.
def sentence_item(data):return block(data,'sentence')['items'][0]
rejected('sentence tiles as a wrapper',examples,lambda d:sentence_item(d).update(sentenceTiles={'parts':[{'id':'t1','text':'I'}]}))
rejected('sentence tiles as nested word arrays',examples,lambda d:sentence_item(d).update(sentenceTiles=[['I','get'],['up']]))
rejected('sentence tile with text instead of parts',examples,lambda d:sentence_item(d).update(sentenceTiles=[{'id':'t1','text':'I'},{'id':'t2','text':'get up'}]))
rejected('sentence tiles as an item wrapper',examples,lambda d:sentence_item(d).update(sentenceTiles={'sentenceId':'s1','parts':['I','get up']}))

# Warm-up Matching: section labels are not roles, and pairs use prompt/expected.
def matching(data):return next(b for b in data['blocks'] if b['type']=='matching')
rejected('warm_up as a role',examples,lambda d:matching(d).update(role='warm_up'))
for stage in ('target','warm_up','another-section'):
    package=copy.deepcopy(examples)
    matching(package)['stage']=stage
    assert not check(package)[0],stage
    print('PASS ignored exercise stage',stage)
rejected('matching left/right pair',examples,lambda d:matching(d)['items'].__setitem__(0,{'left':'get','right':'up'}))
rejected('matching item id',examples,lambda d:matching(d)['items'][0].update(id='m1'))

pictures=read('matching-pictures.example.json')
errors,pending=check(pictures,'exercises')
assert not errors and len(pending)==3,(errors,pending)
print('PASS text to picture matching')
rejected('missing matching picture',pictures,lambda d:d['blocks'][0]['mediaRequests'].pop())

# Reserve keeps its authored position; multiple blocks can share a section.
reserve_lesson=copy.deepcopy(lesson)
plan=reserve_lesson['plan']
regular=[b for b in plan['blocks'] if b['scope']=='lesson']
assert len({b['stage'] for b in regular})>=2
other=next(b for b in regular if b['stage']!=regular[0]['stage'])
for i,anchor in enumerate([regular[0],regular[0],other]):
    b=copy.deepcopy(anchor)
    b.update(id=f'reserve-placement-{i}',scope='reserve',hiddenFromStudent=True,reserveForLesson=True)
    plan['blocks'].insert(plan['blocks'].index(anchor)+1,b)
e,_=check(reserve_lesson,'lesson');assert not e,e;print('PASS multiple reserve blocks across sections')

rejected('cover includes answer',lesson,lambda d:d['plan']['lessonCover'].update(expected='hidden'))
rejected('cover is empty',lesson,lambda d:d['plan'].update(lessonCover={}))
rejected('cover on exercise',examples,lambda d:d['blocks'][0].update(lessonCover={'intro':'Hi'}))
rejected('cover path',lesson,lambda d:d['plan']['lessonCover'].update(image={'id':'sky','name':'../sky.png','alt':'Sky'}))
with_image=copy.deepcopy(lesson)
with_image['plan']['lessonCover']['image']={'id':'sky','name':'sky.png','alt':'Sky'}
e,p=check(with_image,'lesson')
assert not e and 'plan.lessonCover: attach sky.png' in p
design=copy.deepcopy(lesson)
design['plan']['lessonCover'].update(phrases=['Shall we…?'],highlight=design['plan']['title'][:4],goals=['Make plans'],goalIcons=['chat'])
assert not check(design)[0]
rejected('cover title mismatch',design,lambda d:d['plan']['lessonCover'].update(highlight='Not present in title'))
rejected('cover icon count',design,lambda d:d['plan']['lessonCover'].update(goalIcons=['auto','none']))
rejected('cover icon name',design,lambda d:d['plan']['lessonCover'].update(goalIcons=['unknown']))
rejected('cover phrase count',design,lambda d:d['plan']['lessonCover'].update(phrases=['a','b','c','d']))
