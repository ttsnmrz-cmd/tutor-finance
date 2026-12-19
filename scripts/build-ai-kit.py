"""Build only from reviewed public inputs. Run at repository root with Node 24."""
from pathlib import Path
from io import BytesIO
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import hashlib, json, re, subprocess, sys
from jsonschema import Draft202012Validator

docs = Path('docs')
kit = docs/'ai-kit'
out = Path(sys.argv[1])
examples = sorted((kit/'examples').glob('*.json'))
if {p.stem for p in examples} != {'lesson','single','set','homework','reserve'}:
    raise ValueError('Unexpected public examples')
table = subprocess.check_output(['node','scripts/check-ai-kit.mjs',*examples], text=True)
schema = json.loads((docs/'profiprofit-exchange-v1.schema.json').read_text())
schema['title'] = 'ProfiProfit Exchange v1 — generation'
block = schema['$defs']['block']
props = block['properties']
props['type']['enum'].remove('writing')
props['imageGapMode'] = {'const':'type'}
props['labelZones']['items']['properties']['editorFormatting'].pop('description', None)
block['allOf'] += [
    {'if':{'properties':{'type':{'const':'questions'}}},'then':{'required':['choiceMode']}},
    {'if':{'properties':{'type':{'const':'gaps'}}},'then':{'properties':{'items':{'items':{'not':{'required':['options']}}}}}},
    {'if':{'properties':{'choiceMode':{'const':'image_gap'}},'required':['choiceMode']},'then':{'required':['imageGapMode']}},
    {'if':{'properties':{'scope':{'const':'reserve'}}},'then':{'required':['hiddenFromStudent','reserveForLesson'],'properties':{k:{'const':True} for k in ('hiddenFromStudent','reserveForLesson')}}}
]
Draft202012Validator.check_schema(schema)
validator = Draft202012Validator(schema)
parts = {'schema.json':json.dumps(schema, ensure_ascii=False,indent=2), 'validate.mjs':(kit/'validate.mjs').read_text()}
for p in examples:
    payload = p.read_text()
    if re.search(r'"(?:student|profile|liveNotes|storagePath|exchangeFiles|teacherId|email|password|token)[^"]*"\s*:|https?://|[\w.+-]+@[\w.-]+',payload,re.I):
        raise ValueError(f'Check public data in {p}')
    validator.validate(json.loads(payload))
    parts['examples/'+p.name] = payload
guide = (docs/'profiprofit-exchange-v1-chatgpt.md').read_text().split('## Импорт и экспорт в приложении')[0]
guide += """
## Допустимые варианты

| Меню | type | choiceMode | ID примера или флаг |
|---|---|---|---|
""" + table
guide += """
## Эталоны

Для нового материала замени тексты, ключи и ID согласованно. set.json показывает все варианты, включая запросы на прикрепление медиа. Координаты зон зависят от выбранного изображения. single.json содержит одно упражнение. При импорте homework.json выбери домашнюю секцию, для reserve.json выбери обычную.

Проверь JSON по schema.json (Draft 2020-12), затем выполни дополнительные проверки командой `node validate.mjs file.json` в Node.js 24. Заверши проверкой в окне импорта. Если выполнить проверку невозможно, сообщи об этом отдельно от JSON.
"""
for name in ['lesson','homework','single','reserve','set']:
    key = 'examples/'+name+'.json'
    guide += '\n### '+key+'\n\n```json\n'+json.dumps(json.loads(parts[key]),ensure_ascii=False,separators=(',',':'))+'\n```\n'
digest = hashlib.sha256(json.dumps(parts,sort_keys=True).encode()+Path('scripts/check-ai-kit.mjs').read_bytes()).hexdigest()
guide += '\n<!-- generation-contract '+digest+' -->\n'
parts['lesson-instructions.md'] = guide
buf = BytesIO()
with ZipFile(buf,'w') as archive:
    for name,value in sorted(parts.items()):
        archive.writestr(ZipInfo(name),value,compress_type=ZIP_DEFLATED)
out.mkdir(parents=True,exist_ok=True)
(out/'lesson-instructions.md').write_text(guide)
(out/'profiprofit-ai-generation-kit.zip').write_bytes(buf.getvalue())
print('Validated',len(examples),'examples and',len(table.splitlines()),'variants')
