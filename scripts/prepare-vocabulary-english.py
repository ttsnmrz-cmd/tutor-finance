"""Offline publication filter for the pinned V2 ZIP. No network or user data."""
import argparse
import collections
import hashlib
import json
from pathlib import Path
import re
import tarfile
import zipfile
from urllib.parse import quote

AUDIT = 'dfda7860f740d4c3c4a79a65c2a3ae194b363e901ed08ba2ef357bd9397e31d1'
WORDNET = '640db279c949a88f61f851dd54ebbb22d003f8b90b85267042ef85a3781d3a52'
# Short lexical forms from the English Wiktionary translation tables (2026-12-17).
# No translation is assigned to a WordNet synset, even when the gloss looks similar.
SUPPLEMENT = {
    'reliability': ('noun', ['надёжность'], ['niezawodność']),
    'congestion': ('noun', ['скопление','затор','пробка'], ['zator']),
    'allocate': ('verb', ['выделять','выделить','распределять','распределить'], ['przydzielać','przydzielić']),
    'feasible': ('adj', ['возможный','выполнимый','исполнимый'], ['możliwy','osiągalny','wykonalny']),
    'get up': ('verb', ['вставать','встать','подниматься'], ['wstawać','wstać','podnosić się']),
    'go to work': ('verb', ['идти на работу'], []),
}
# English Wiktionary IPA templates, RP or unqualified English, never inferred from audio.
# The English entry on French Wiktionary supplies the pronunciation for reliability.
IPA = {
    'allocate':'/ˈæl.ə.keɪt/', 'arrive':'/əˈɹaɪv/', 'avoid':'/əˈvɔɪd/',
    'busy':'/ˈbɪz.i/', 'challenge':'/ˈt͡ʃæl.ɪnd͡ʒ/', 'complaint':'/kəmˈpleɪnt/',
    'congestion':'/kənˈd͡ʒɛs.t͡ʃən/', 'continuous':'/kənˈtɪn.juː.əs/',
    'deadline':'/ˈdɛdˌlaɪn/', 'explain':'/ɪkˈspleɪn/', 'feasible':'/ˈfiː.zɪ.bəl/',
    'impact':{'noun':'/ˈɪmpækt/','verb':'/ɪmˈpækt/'},
    'implement':{'noun':'/ˈɪmpləmənt/','verb':'/ˈɪmpləmɛnt/'},
    'implication':'/ˌɪmplɪˈkeɪʃən/', 'improve':'/ɪmˈpɹuːv/',
    'invite':{'noun':'/ˈɪnvaɪt/','verb':'/ɪnˈvaɪt/'}, 'opinion':'/əˈpɪn.jən/',
    'reliability':'/rɪ.ˌlaɪ.ə.ˈbɪl.ə.ti/', 'reliable':'/ɹɪˈlaɪəbl̩/',
    'solution':'/səˈl(j)uːʃən/', 'sustainable':'/səˈsteɪnəbəl/', 'travel':'/ˈtɹævəl/',
    'update':{'noun':'/ˈʌp.deɪt/','verb':'/ʌpˈdeɪt/'}
}
def sha(data):
    return hashlib.sha256(data).hexdigest()

def lexical(text):
    return (len(text)<=60 and len(text.split())<=3 and
            all(c.isalpha() or c in " -'’́" for c in text))

def build(archive, wn, output, extras):
    for path, digest in [(archive,AUDIT),(wn,WORDNET)]:
        if sha(path.read_bytes())!=digest:
            raise ValueError(f'Unexpected input {path.name}')
    translations=collections.defaultdict(lambda: {'ru':[], 'pl':[]})
    phonetics=collections.defaultdict(set)
    titles=collections.defaultdict(set)
    with zipfile.ZipFile(archive) as z:
        for name in sorted(z.namelist()):
            if not re.fullmatch('[a-f0-9]{3}.json',name): continue
            for key,rows in json.loads(z.read(name)).items():
                for row in rows:
                    pair=key,row['pos']
                    titles[key].add(row['word'])
                    for lang in ('ru','pl'):
                        for t in row['translations'][lang]:
                            if lexical(t):
                                translations[pair][lang].append(t)
                    ipa=row['ipa']
                    if ipa and len(ipa)<100 and re.fullmatch(r'[/\[][^/\[\]<>:;{}]+[/\]]',ipa):
                        phonetics[pair].add(ipa)
    for word,(pos,ru,pl) in SUPPLEMENT.items():
        titles[word].add(word)
        translations[word,pos]={'ru':ru,'pl':pl}
    for word,value in IPA.items():
        if isinstance(value,dict):
            for pos,ipa in value.items(): phonetics[word,pos].add(ipa)
        else:
            for pair in list(translations):
                if pair[0]==word: phonetics[pair].add(value)
    def row(word,pos,uid,definition='',tx=None):
        variants=phonetics[word,pos]
        fallback=IPA.get(word,'')
        if isinstance(fallback,dict): fallback=fallback.get(pos,'')
        return dict(id=uid,word=word,pos=pos,kind='definition' if definition else 'translation_only',
                    definition=definition,context='',levels=[],learningLanguage='en',
                    ipa=next(iter(variants)) if len(variants)==1 else fallback if not variants else '',
                    translations=tx or {'ru':[],'pl':[]})
    entries=collections.defaultdict(list)
    for (word,pos),tx in translations.items():
        if not any(tx.values()): continue
        cleaned={k:list(dict.fromkeys(t.replace('́','') for t in v)) for k,v in tx.items()}
        entries[word].append(row(word,pos,'lex:'+sha((word+'|'+pos).encode())[:32],tx=cleaned))
    # Admit common tagged lemmas and lesson vocabulary independently of the CEFR profiles.
    wanted=set(titles)|set(extras)
    with tarfile.open(wn) as t:
        def read(name):
            return t.extractfile('WordNet-3.0/'+name).read().decode('utf8')
        notice=read('LICENSE')
        counts=collections.Counter()
        for line in read('dict/index.sense').splitlines():
            sense,_,_,n=line.split()
            lemma=sense.split('%')[0].replace('_',' ')
            if re.fullmatch('[a-z]+( [a-z]+)?',lemma): counts[lemma]+=int(n)
        wanted.update(k for k,n in counts.items() if n>=20)
        for pos in ('noun','verb','adj','adv'):
            for line in read('dict/data.'+pos).splitlines():
                if not line or not line[0].isdigit(): continue
                left,_,gloss=line.partition('|')
                fields=left.split()
                words={w.replace('_',' ') for w in fields[4:4+2*int(fields[3],16):2]}
                definition=re.split(r';\s*"',gloss)[0].strip()
                if not definition or '"' in definition or len(definition)>2000: continue
                for word in words & wanted:
                    entries[word].append(row(word,pos,'wn30:'+pos+':'+fields[0],definition))
    shards=collections.defaultdict(dict)
    for word,rows in sorted(entries.items()):
        shards[sha(word.encode())[:3]][word]=rows
    output.mkdir(parents=True,exist_ok=False)
    for key,shard in shards.items():
        attribution={w:['https://en.wiktionary.org/wiki/'+quote(s.replace(' ','_'),safe='') for s in sorted(titles[w])] for w in shard if titles.get(w)}
        if 'reliability' in shard: attribution['reliability'].append('https://fr.wiktionary.org/wiki/reliability')
        shard['_credits']={'WordNet':notice,'Wiktionary':'Wiktionary contributors, via Kaikki / Wiktextract and direct lexical additions. Filtered, regrouped, stress marks removed. CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/', 'articles':attribution}
        data=json.dumps(shard,ensure_ascii=False,separators=(',',':')).encode()
        if len(data)>262144: raise ValueError(key)
        (output/(key+'.json')).write_bytes(data)
    (output/'WORDNET-LICENSE.txt').write_text(notice)
    print('shards',len(shards),'keys',len(entries),'definitions',sum(bool(r['definition']) for rs in entries.values() for r in rs))
    for k in ('ru','pl','ipa','definition'):
        print(k,sum(any(r.get(k) or r['translations'].get(k) for r in rs) for rs in entries.values()))

if __name__=='__main__':
    p=argparse.ArgumentParser()
    for arg in ('archive','wordnet','output'): p.add_argument(arg,type=Path)
    p.add_argument('--extra',action='append',default=[])
    a=p.parse_args()
    build(a.archive,a.wordnet,a.output,a.extra)
