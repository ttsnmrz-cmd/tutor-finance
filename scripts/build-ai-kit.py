"""Build the public kit from an explicit allowlist. Publish only the validated pair."""
from pathlib import Path
from io import BytesIO
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import hashlib, json, re, subprocess, sys
from jsonschema import Draft202012Validator

kit = Path('docs/ai-kit')
out = Path(sys.argv[1])
guides = ['START-HERE.md', 'TEACHING-RULES.md', 'EXERCISE-REFERENCE.md']
examples = ['lesson.example.json', 'homework.example.json', 'exercises.example.json', 'exercise-types.example.json']
schema = 'exchange-v1.ai.schema.json'
if {p.name for p in kit.glob('*.json')} != set(examples + [schema]):
    raise ValueError('Check the public JSON allowlist')
parts = {name:(kit/name).read_text(encoding='utf-8')
         for name in guides + examples + [schema, 'validate.py', 'test_validate.py']}
for name in examples:
    if re.search(r'"(?:student|profile|liveNotes|storagePath|exchangeFiles|teacherId|email|password|token)[^"]*"\s*:|https?://|[\w.+-]+@[\w.-]+',parts[name],re.I):
        raise ValueError(f'Check public data in {name}')
for source in (parts[schema], Path('docs/profiprofit-exchange-v1.schema.json').read_text()):
    definition = json.loads(source)
    Draft202012Validator.check_schema(definition)
    validator = Draft202012Validator(definition)
    for name in examples:
        validator.validate(json.loads(parts[name]))
parts['VALIDATION-RESULTS.txt'] = subprocess.check_output(
    [sys.executable,'-B',kit/'test_validate.py'], text=True)
table = subprocess.check_output(['node','scripts/check-ai-kit.mjs',*(kit/name for name in examples)], text=True)
def variants(text):
    return sorted(tuple(col.strip() for col in line.split('|')[1:4])
                  for line in text.splitlines() if line.startswith('| ') and not line.startswith('| Тип |'))
if len(variants(table)) != 19 or variants(table) != variants(parts['EXERCISE-REFERENCE.md']):
    raise ValueError('Exercise reference differs from builder labels or Exchange variants')
guide = '\n\n'.join(parts[name].strip() for name in guides)
for name in examples + [schema]:
    guide += '\n\n## '+name+'\n\n```json\n'+parts[name].strip()+'\n```'
digest = hashlib.sha256(json.dumps(parts,sort_keys=True).encode()+Path('scripts/check-ai-kit.mjs').read_bytes()).hexdigest()
guide += '\n\n<!-- generation-contract '+digest+' -->\n'
parts['AI-INSTRUCTIONS.md'] = guide
buf = BytesIO()
with ZipFile(buf,'w') as archive:
    for name,value in sorted(parts.items()):
        archive.writestr(ZipInfo(name),value,compress_type=ZIP_DEFLATED)
out.mkdir(parents=True,exist_ok=True)
(out/'lesson-instructions.md').write_text(guide, encoding='utf-8')
(out/'profiprofit-ai-generation-kit.zip').write_bytes(buf.getvalue())
print('Validated',len(examples),'examples and',len(table.splitlines()),'variants')
