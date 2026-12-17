"""Small fixed teaching sample, independent of dictionary levels. No network or raw text output."""
import hashlib
import json
import sys
import zipfile
from pathlib import Path

SAMPLE = {
    'A1': 'get up|have breakfast|go to work|house|water|family|teacher|read|morning|small|friend|happy|school|eat|today',
    'A2': 'bank|ticket|train|buy|holiday|airport|message|weather|travel|busy|tomorrow|invite|arrive|shop|hotel',
    'B1': 'project|update|progress|delay|complaint|traffic|advice|choose|explain|experience|problem|solution|opinion|report|improve',
    'B2': 'continuous|reliable|workplace|communication|deadline|negotiate|efficient|opportunity|challenge|benefit|impact|reduce|avoid|requirement|evidence',
    'C1': 'reliability|congestion|accountability|sustainable|implement|fundamental|constraint|assumption|assess|comprehensive|allocate|implication|feasible|priority|uncertainty',
}

def main(path):
    assert hashlib.sha256(path.read_bytes()).hexdigest() == 'dfda7860f740d4c3c4a79a65c2a3ae194b363e901ed08ba2ef357bd9397e31d1'
    with zipfile.ZipFile(path) as archive:
        files = set(archive.namelist())
        results = []
        for level, line in SAMPLE.items():
            batch = []
            for word in line.split('|'):
                shard = hashlib.sha256(word.encode()).hexdigest()[:3] + '.json'
                rows = json.loads(archive.read(shard)).get(word, []) if shard in files else []
                batch.append([bool(rows), *(any(r['translations'][lang] for r in rows) for lang in ('ru','pl')),
                              any(r['ipa'] for r in rows), any(r['definition'] for r in rows),
                              *(any(r['definition'] and r['translations'][lang] for r in rows) for lang in ('ru','pl'))])
            results.extend(batch)
            report(level,batch)
        report('All',results)

def report(level, batch):
    print(level, len(batch), *(f'{sum(col)} ({100*sum(col)/len(batch):.1f}%)' for col in zip(*batch)))

if __name__ == '__main__':
    print('level n found RU PL UK-IPA definition linked-RU linked-PL')
    main(Path(sys.argv[1]))
