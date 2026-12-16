"""Build VocaNote's public, offline dictionary from pinned open data. Python 3.10+.

Usage: python tools/build-lexicon.py /path/to/public-data
No network, account data, credentials or private dictionary files are read.
See public/dictionary-notices.txt and README.md for inputs and redistribution terms.
"""
from collections import defaultdict
from hashlib import sha256
from html import unescape
from pathlib import Path
from string import ascii_lowercase
import argparse
import gzip
import json
import re
import struct
import unicodedata
import xml.etree.ElementTree as ET
import zipfile


ROOT = Path(__file__).resolve().parents[1] / 'public'
SOURCES = {
    'ko.jsonl': '45c5a39de2758ee3c179e2c181a2737bf457b4e5925fa7ce0c729a5b6dd55332',
    'en-ko.zip': '219eacf3f57e93da993a9ba438d3c3eaf3fa3b94de745847fe74826cb776ccf1',
    'wordnet.xml.gz': '4be64823834af267cb311995bcd46fca7a64f1c7d5b5f21c3fd747f78b861c5c',
    'ipa.txt': '2af6f154a5c363275f052d1f85acedef38ed185ca9745aa4314be77f6b70de67',
}
PARTS = {
    'noun': 'n', 'verb': 'v', 'adjective': 'a', 'adverb': 'r', 'adj': 'a', 'adv': 'r',
    'preposition': 'p', 'pronoun': 'o', 'conjunction': 'c', 'phrase': 'x',
    'prep': 'p', 'pron': 'o', 'conj': 'c', 'intj': 'x', 'interj': 'x',
    'interjection': 'x', 'phr': 'x', 'idiom': 'x', 'n': 'n', 'v': 'v', 'name': 'n',
}
TERM = re.compile(r"[a-z]+(?:[ '-][a-z]+)*")
HANGUL = re.compile('[가-힣]')
UNSAFE = re.compile(r'https?://|www\.|@|[{}<>\x00-\x1f|]|\d{7,}|(?:\d[- ]){6,}')
SKIP = re.compile(r'비속어|욕설|옛말|고어\)|음역어|[가-힣]형의 약자|'
                  r'과거[형분]|의 (?:복수형|복수|현재분사|약자|변형|준말|줄임말)|'
                  r'\b(?:obsolete|vulgar|offensive|archaic|derogatory|historical)\b', re.I)


def valid(term):
    return len(term) <= 100 and TERM.fullmatch(term)


def line(value):
    return ' '.join(unicodedata.normalize('NFC', value).split()).strip()


def clean_ko(raw):
    if (SKIP.search(raw) or re.search(r"^[a-zA-Z'-]+[의와과을를에] |다른 표기|다른 형태|영국식 철자|옛 철자", raw)):
        return ''
    if re.search(r'^(?:[a-zA-Z]+[\s-]+){2,}', raw):
        return ''
    value = re.sub(r'\([^()]*\)|<[^<>]+>|〔[^〕]+〕|【[^】]+】', ' ', raw)
    value = re.sub(r'\[(?:주로|보통|특히|복수|단수|비유|문법)[^\]]*\]', ' ', value)
    value = re.sub(r'\[([가-힣 ]{1,10})\]', r', \1', value)
    value = re.sub(r'[·ㆍ・;/，、]+', ',', value)
    value = re.sub(r'^[^가-힣~]+', '', value).split('. ')[0]
    value = re.sub(r'^(의|와|과|에|을|를) ', r'~\1 ', value)
    if value.startswith(('~의 다른', '~와 같은', '~과 같은', '~의 옛', '~의 약', '~의 복수', '~의 과거')):
        return ''
    value = re.sub(r'\s*,\s*', ', ', line(value).strip('., :;。'))
    value = re.sub(r'~\s+(?=[가-힣])', '', value)
    value = re.sub(r'([가-힣]) (의|에서|으로)(?= |,|$)', r'\1\2', value)
    if not HANGUL.search(value) or value.startswith(('~의 ', '~과 ', '~와 ')):
        return ''
    if (len(value) > 65 or
            not re.fullmatch('[가-힣, ~-]+', value) or
            any(len(t) > 34 for t in value.split(', '))):
        return ''
    return value


def wordnet(path):
    """Keep the ordered OEWN sense -> synset -> example links and lexical antonyms."""
    lemmas, definitions, antonyms, ids, pronunciations = defaultdict(dict), {}, defaultdict(list), {}, {}
    with gzip.open(path) as stream:
        for _, elem in ET.iterparse(stream):
            if elem.tag == 'LexicalEntry':
                lemma = elem.find('Lemma')
                word = lemma.get('writtenForm')
                pos = lemma.get('partOfSpeech').replace('s', 'a')
                if valid(word) and pos in ('n', 'a', 'v', 'r'):
                    ids[elem.get('id')] = word
                    for p in lemma.findall('Pronunciation'):
                        sound = p.text or ''
                        if 0 < len(sound) <= 70 and not UNSAFE.search(sound):
                            if word not in pronunciations or p.get('variety') == 'US':
                                pronunciations[word] = sound
                    for sense in elem.findall('Sense'):
                        lemmas[word].setdefault(pos, []).append(sense.get('synset'))
                        ids[sense.get('id')] = word
                        for rel in sense.findall('SenseRelation'):
                            if rel.get('relType') == 'antonym':
                                antonyms[word].append(rel.get('target'))
                elem.clear()
            elif elem.tag == 'Synset':
                gloss = line(elem.findtext('Definition') or '')
                examples = [line(x.text) for x in elem.findall('Example') if x.text and not x.get('source')]
                examples = [ex for ex in examples if 5 <= len(ex) <= 180 and not UNSAFE.search(ex)]
                if 0 < len(gloss) <= 250 and not UNSAFE.search(gloss):
                    definitions[elem.get('id')] = (gloss, examples, elem.get('members', '').split())
                elem.clear()
    return lemmas, definitions, ids, antonyms, pronunciations


def is_inflection(surface, root):
    # StarDict's alias list also contains spelling variants and abbreviations.
    if surface == root or ' ' in root or len(surface) > 35:
        return False
    if surface.startswith(root) and surface[len(root):] in ('s','es','ed','d','ing','er','est','st'):
        return True
    if root.endswith('y') and surface in (root[:-1]+end for end in ('ies','ied','ier','iest')):
        return True
    if root.endswith('e') and surface == root[:-1]+'ing':
        return True
    if surface in (root+root[-1]+end for end in ('ed','ing','er','est')):
        return True
    # These are checked against the source index, never generated as new mappings.
    if root in {'go','be','have','do','see','good','bad','well','many','much','far','child','woman',
                'man','foot','tooth','mouse','person','little','ox','goose','die','lie','tie'}:
        return True
    return (len(surface) >= 3 and len(root) >= 3 and surface[:2] == root[:2]
            and (surface.endswith(('en','t','d','ves')) or
                 re.sub('[aeiou]', '', surface) == re.sub('[aeiou]', '', root)))


def translations(path):
    """Read the StarDict data directly. Never render or export source HTML."""
    translations, forms, sounds = defaultdict(list), defaultdict(set), {}
    with zipfile.ZipFile(path) as archive:
        body = gzip.decompress(archive.read('en-ko/en-ko.dict.dz'))
        keys = archive.read('en-ko/en-ko.idx')
        variants = archive.read('en-ko/en-ko.syn')
    words = []
    i = 0
    while i < len(keys):
        j = keys.index(b'\0', i)
        word = keys[i:j].decode()
        words.append(word)
        offset, size = struct.unpack('>II', keys[j+1:j+9])
        i = j + 9
        if not valid(word):
            continue
        data = body[offset:offset+size].decode()
        ipa = re.search(r'>(/[^/<>]{1,70}/)<', data)
        if ipa:
            sounds[word] = ipa[1][1:-1]
        for tag, group in re.findall(r'<div><i>(\S+)\.</i>(.*?)</div>', data):
            pos = PARTS.get(tag)
            if not pos:
                continue
            for section in group.split('<br/>'):
                text = re.search(r'<b>([^<>]+)</b>', section)
                if text and not SKIP.search(section):
                    gloss = clean_ko(unescape(text[1]))
                    if gloss:
                        translations[word].append((pos, gloss))
    i = 0
    while i < len(variants):
        j = variants.index(b'\0', i)
        surface = variants[i:j].decode()
        word = words[struct.unpack('>I', variants[j+1:j+5])[0]]
        i = j + 5
        if valid(surface) and word in translations and is_inflection(surface, word):
            forms[surface].add(word)
    return translations, forms, sounds


def direct_example(sense, word, forms):
    """Only take examples that use the lemma or one of its indexed word forms."""
    for item in sense.get('examples', []):
        text = line(item.get('text', ''))
        ko = line(item.get('translation', ''))
        if not ko and HANGUL.search(text):
            m = re.fullmatch(r'(.{5,145}[.!?])\s+([가-힣].{3,155})', text)
            if not m:
                continue
            text, ko = m.groups()
        if (not 6 <= len(text) <= 150 or len(ko) > 170 or UNSAFE.search(text+ko)
                or HANGUL.search(text) or (ko and not HANGUL.search(ko))
                or len(text.split()) < 3 or not text.endswith(('.', '!', '?'))):
            continue
        tokens = re.findall("[a-z'-]+", text.lower())
        if (' '+word+' ' in ' '+' '.join(tokens)+' ' or
                any(word in forms.get(token, ()) for token in tokens)):
            return text, ko
    return '', ''


def korean_entries(path, forms):
    entries, sounds = defaultdict(list), {}
    with path.open(encoding='utf8') as source:
        for record in map(json.loads, source):
            word, pos = record.get('word', ''), PARTS.get(record.get('pos'))
            # Queries are case-insensitive. Include capitalized names, not abbreviations.
            if word.istitle() and pos in ('n', 'a'):
                word = word.lower()
            if not valid(word) or not pos or record.get('lang_code') != 'en':
                continue
            for sound in record.get('sounds', []):
                ipa = line(sound.get('ipa', '')).strip('/[]')
                if (ipa and len(ipa) <= 60 and not UNSAFE.search(ipa) and not HANGUL.search(ipa)
                        and re.fullmatch(r"[a-zA-Z\u00c0-\u036fˈˌː.() -]+", ipa)):
                    sounds.setdefault(word, ipa)
            for sense in record.get('senses', []):
                if sense.get('form_of') or not sense.get('glosses'):
                    continue
                meaning = clean_ko(sense['glosses'][-1])
                if meaning:
                    entries[word].append((pos, meaning, *direct_example(sense, word, forms)))
    return entries, sounds


def english_rows(word, wn, forms):
    lemmas, definitions, ids, antonyms, _ = wn
    rows, synonyms, opposites = [], [], []
    for pos, synsets in lemmas.get(word, {}).items():
        for rank, sid in enumerate(synsets):
            if sid not in definitions:
                continue
            gloss, examples, members = definitions[sid]
            for member in members:
                other = ids.get(member)
                if rank == 0 and other and other != word and other not in synonyms:
                    synonyms.append(other)
            example = ''
            for ex in examples:
                tokens = re.findall("[a-z'-]+", ex.lower())
                if (' '+word+' ' in ' '+' '.join(tokens)+' ' or
                        any(word in forms.get(token, ()) for token in tokens)):
                    example = ex
                    break
            rows.append((rank, pos, gloss, example))
    for label in antonyms.get(word, ()):
        other = ids.get(label)
        if other and other != word and other not in opposites:
            opposites.append(other)
    # Keep the primary definition of each part before secondary senses.
    rows.sort(key=lambda r: (r[0] > 0, not r[3], r[0]))
    return rows[:12], [s for s in synonyms if s not in opposites][:8], opposites[:6]


def parallel_sentences(lines, forms):
    result = defaultdict(list)
    for row in lines.splitlines():
        text, ko, key, *_ = row.split('\t')
        if not (7 <= len(text) <= 110 and len(ko) <= 125 and not UNSAFE.search(text+ko)):
            continue
        words = re.findall("[a-z'-]+", text.lower())
        for surface in sorted(set(words)):
            result[surface].append((key, ko))
            roots = forms.get(surface, ())
            if len(roots) == 1:
                result[next(iter(roots))].append((key, ko))
    return result


def paired_gloss(meaning, sentence, direct=False):
    # A mere occurrence of the English word cannot disambiguate a translation.
    for gloss in meaning.split(', '):
        if not re.fullmatch('[가-힣 ]{1,22}', gloss) or (len(gloss) == 1 and not direct):
            continue
        if direct:
            # A source's example may belong to a different homonym. Check a Korean
            # stem even for irregular inflections before attaching it to this sense.
            stem = re.sub(r'(하다|되다|다|의|인|한)$', '', gloss) if len(gloss) >= 3 else gloss
            if stem in sentence:
                return True
        if gloss.endswith(('하다', '되다')) and len(gloss) >= 4:
            pattern = re.escape(gloss[:-2]) + '[하한할했해되된될됐돼]'
        else:
            pattern = re.escape(gloss) + r'(?:[은는을를에의이가과와도만로라]|[^가-힣]|$)'
        if re.search('(?<![가-힣])' + pattern, sentence):
            return True
    return False


def merge_rows(rows, pairs, english, parts):
    """Merge variants only within a POS. Do not duplicate an example across senses."""
    by_part = defaultdict(list)
    for part, meaning, ex, ko in rows:
        if not meaning:
            continue
        if len(by_part[part]) >= 8:
            continue
        existing = next((r for r in by_part[part] if r[0] == meaning), None)
        if existing:
            if ex and not existing[1]:
                existing[1:] = ex, ko
        else:
            by_part[part].append([meaning, ex, ko])
    results, taken = [], set()
    for part, items in by_part.items():
        seen = set()
        for meaning, ex, ko in items:
            glosses = [g for g in meaning.split(', ') if g and g.replace(' ', '').strip('~') not in seen]
            if not glosses:
                continue
            meaning = ', '.join(dict.fromkeys(glosses))
            seen.update(g.replace(' ', '').strip('~') for g in glosses)
            if ex in taken or (ko and len(items) > 1 and not paired_gloss(meaning, ko, direct=True)):
                ex, ko = '', ''
            if not ko:
                for key, sentence in pairs:
                    if '@'+key not in taken and paired_gloss(meaning, sentence):
                        ex, ko = '@'+key, ''
                        break
            # Cross-link an English example only for one unambiguous sense on both sides.
            if not ex and len(items) == 1 and len(parts.get(part, ())) == 1:
                ex = next((e for _, p, _, e in english if p == part and e and e not in taken), '')
            values = [part, meaning]
            if ex:
                taken.add(ex)
                values.append(ex)
                if ko:
                    values.append(ko)
            results.append('|'.join(values))
    return results


def learner_entries():
    """Pinned selections from public corpora. Never infer missing translations at runtime."""
    entries = {}
    previous = 0
    for line in Path(__file__).with_name('common-entries.tsv').read_text('utf8').splitlines():
        rank, term, mode, *rows = line.split('\t')
        if (int(rank) <= previous or not valid(term) or term in entries or not rows
                or mode not in ('manual', 'linked')):
            raise ValueError('Invalid learner entry: ' + term)
        entries[term] = mode, rows
        previous = int(rank)
    if len(entries) != 10_000:
        raise ValueError('Expected 10,000 distinct learner headwords')
    return entries


def prioritize(earlier, selected):
    mode, examples = selected
    if mode == 'manual':
        return examples
    # Preserve other parts of speech and secondary senses, while keeping a single
    # bilingual example per definition and a single occurrence of each gloss per POS.
    result, seen, used = [], defaultdict(set), set()
    for row in examples + earlier:
        tag, meaning, *pair = row.split('|')
        if tag == '?':
            continue
        glosses = [g for g in meaning.split(', ') if g not in seen[tag]]
        if not glosses:
            continue
        seen[tag].update(glosses)
        if pair:
            if pair[0] in used or len(glosses) != len(meaning.split(', ')):
                pair = []
            else:
                used.add(pair[0])
        result.append('|'.join([tag, ', '.join(glosses), *pair]))
    return result


def build(source, out):
    for name, digest in SOURCES.items():
        if sha256((source / name).read_bytes()).hexdigest() != digest:
            raise ValueError(f'Check the public source version and license before updating {name}.')
    base, pairs = (ROOT / 'dictionary.tsv').read_text(encoding='utf8').strip().split('\n\n')
    original = {}
    for row in base.splitlines():
        word, gloss, sound, pos = (row.split('\t')+['', ''])[:4]
        original[word] = (gloss, sound, PARTS.get(pos, ''))
    sd, forms, sd_ipa = translations(source / 'en-ko.zip')
    ko, kr_ipa = korean_entries(source / 'ko.jsonl', forms)
    wn = wordnet(source / 'wordnet.xml.gz')
    parallel = parallel_sentences(pairs, forms)
    us = {}
    for line_item in (source / 'ipa.txt').read_text(encoding='utf8').splitlines():
        word, value = line_item.split('\t', 1)
        us[word] = value.split(',')[0].strip('/')
    basics = defaultdict(list)
    source_file = Path(__file__).with_name('basic-entries.tsv')
    for row in source_file.read_text(encoding='utf8').splitlines():
        word, part, gloss, text, translation = row.split('\t')
        basics[word].append((part, gloss, text, translation))
    learners = learner_entries()
    bilingual = []
    english = defaultdict(list)
    roots = defaultdict(list)
    for surface, lemmas in forms.items():
        for root in sorted(lemmas):
            if root in ko or root in sd:
                roots[surface].append(root)
    for word in sorted(wn[0].keys() | sd.keys() | ko.keys() | original.keys() | roots.keys() | basics.keys() | learners.keys()):
        senses, syn, ant = english_rows(word, wn, forms)
        sound = wn[4].get(word) or sd_ipa.get(word) or us.get(word) or kr_ipa.get(word, '')
        if len(sound) > 90 or UNSAFE.search(sound):
            sound = ''
        if senses or roots.get(word):
            fields = [word, sound, ','.join(syn), ','.join(ant), ','.join(roots.get(word, ()))]
            for _, part, gloss, ex in senses:
                fields.append('|'.join([part, gloss, ex]).rstrip('|'))
            english[word[0]].append('\t'.join(fields))
        gloss, old_ipa, pos = original.get(word, ('', '', ''))
        rows = list(ko.get(word, ()))
        rows.extend((part, meaning, '', '') for part, meaning in sd.get(word, ()))
        parts = wn[0].get(word, {})
        if gloss and rows:
            # Keep reliable additional parts from the earlier bilingual source.
            present = {p for p, *_ in rows}
            if not pos and 'a' in parts and gloss.endswith(('적인', '의', '스러운', '한')):
                pos = 'a'
            if not pos and 'v' in parts and gloss.endswith(('하다', '되다', '시키다')):
                pos = 'v'
            if pos and pos in parts and pos not in present and clean_ko(gloss):
                rows.append((pos, gloss, '', ''))
        if not rows and gloss:
            if not pos and len(parts) == 1:
                pos = next(iter(parts))
            if not pos and len(roots.get(word, ())) == 1:
                root = roots[word][0]
                matching = {p for p, m, *_ in ko.get(root, []) + sd.get(root, [])
                            if gloss in m.split(', ')}
                if len(matching) == 1:
                    pos = next(iter(matching))
                elif len(wn[0].get(root, {})) == 1:
                    pos = next(iter(wn[0][root]))
                elif 'v' in wn[0].get(root, {}) and word.endswith(('ed', 'ing')):
                    pos = 'v'
            rows = [(pos or '?', gloss, '', '')]
        if word in basics:
            rows = basics[word]
        if not rows and word not in learners:
            continue
        # A corroborated old gloss is a useful tie-breaker for very polysemous terms.
        if word not in basics:
            rows.sort(key=lambda r: 0 if gloss and gloss in r[1].split(', ') else 1)
        values = merge_rows(rows, parallel.get(word, ()), senses, parts)
        if word in learners:
            values = prioritize(values, learners[word])
        if values:
            bilingual.append('\t'.join([word, sound or old_ipa, *values]))
    out.mkdir(exist_ok=True)
    for name, values in [('ko', bilingual), *[(key, english[key]) for key in ascii_lowercase]]:
        data = ('\n'.join(values)+'\n').encode('utf8')
        if not values or len(data) > 12_000_000:
            raise ValueError(f'Unexpected dictionary size for {name}')
        (out / (name+'.tsv')).write_bytes(data)
    print('Korean headwords', len(bilingual), 'English entries including forms', sum(map(len, english.values())))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sources', type=Path)
    build(parser.parse_args().sources, ROOT / 'lexicon')
