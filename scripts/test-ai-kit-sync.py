from pathlib import Path
from zipfile import ZipFile
import re,json,hashlib
root=Path('ai')
kit=Path('docs/ai-kit')
guide=(root/'lesson-instructions.md').read_bytes()
with ZipFile(root/'profiprofit-ai-generation-kit.zip') as archive:
 assert guide==archive.read('AI-INSTRUCTIONS.md')
 for p in [*kit.glob('*.example.json'),kit/'TEACHING-RULES.md',kit/'EXERCISE-REFERENCE.md',kit/'validate.py',kit/'test_validate.py',kit/'exchange-v1.ai.schema.json']:
  assert archive.read(p.name)==p.read_bytes(),p.name
assert all(x in guide.decode() for x in ('profesor____','profesorem','||Example answer||','Не добавляй разминку','только ошибочные поля'))
docs=[json.loads(p.read_bytes()) for p in kit.glob('*.example.json')]+[json.loads(s) for s in re.findall(r'```json\n(.*?)\n```',guide.decode(),re.S)]
found=False
for doc in docs:
 for b in doc.get('plan',doc)['blocks']:
  c=b['content']
  assert not re.search('<(summary|details)',c,re.I)
  if c.startswith('**'):
   rest=c.split('**',2)[2]
   assert not rest or re.match(r'^\n\S',rest),c
  if 'profesor____' in c:
   assert b['items'][0]['expected']=='em' and c.replace('____',b['items'][0]['expected']).endswith('profesorem.')
   found=True
assert found
print('PASS',len(docs),'example packages',hashlib.sha256(guide).hexdigest())
