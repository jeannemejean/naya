"""Vérifie un Reel avant de le rendre à Naya.

python3 -I controle.py <reel.json> <projet> <video.mp4> [texte.json]
Sort en 0 quand tout va bien ; sinon écrit chaque refus et sort en 1.
"""
import json, os, re, subprocess, sys

DUREE_MIN, DUREE_MAX = 25.0, 45.0
ICI = os.path.dirname(os.path.abspath(__file__))


# ---------- le texte ----------

def mots(t):
    return t.replace('\u00a0', ' ').replace('\u202f', ' ').replace('\u2019', "'").upper().split()


def phrases_du_reel(reel):
    for sid, genre, c in reel['pages']:
        if genre == 'cover':
            yield sid, ' '.join(c['title'] + c.get('kicker', []))
        elif genre == 'end':
            yield sid, ' '.join(c.get('l1', []) + c['lines'])
        else:
            yield sid, ' '.join(l for s in c['sents'] for l in s)


def mots_differents(reel, texte):
    """Le premier écart avec le texte de Naya. Les pages peuvent être coupées autrement, pas les mots."""
    vus = [(sid, m) for sid, t in phrases_du_reel(reel) for m in mots(t)]
    attendus = mots(' '.join([texte['titre'], texte.get('sousTitre', '')] + texte['pages'] + [texte['fin']['formule']] + texte['fin']['lignes']))
    for i in range(max(len(vus), len(attendus))):
        vu = vus[i] if i < len(vus) else ('fin', '(rien)')
        attendu = attendus[i] if i < len(attendus) else '(rien)'
        if vu[1] != attendu:
            return ['page %s : « %s » au lieu de « %s »' % (vu[0], vu[1].lower(), attendu.lower())]
    return []


# ---------- la vidéo ----------

def duree_refusee(s):
    return s < DUREE_MIN or s > DUREE_MAX


def format_refuse(largeur, hauteur, cadence):
    return (largeur, hauteur, cadence) != (1080, 1920, '30/1')


def trous(lum, plan, bleu):
    """Une à quatre images retombées au bleu nu entre deux images de la même page : une photo manque.
    lum : (seconde, luminosité) de chaque image."""
    r = []
    for sid, genre, a, b, _ in plan:
        if genre == 'end':
            continue
        seg = [(t, y) for t, y in lum if a + .3 < t < b - .36]
        for i in range(1, len(seg) - 1):
            t, y = seg[i]
            if not (y < seg[i - 1][1] - 1.5 and y < bleu + 3):
                continue
            for w in (1, 2, 3, 4):
                if i + w < len(seg) and all(abs(seg[i + k][1] - y) < .6 for k in range(w)) and seg[i + w][1] > y + 1.5:
                    r.append((sid, round(t, 2)))
                    break
    return r


def plans_coupes(reel, plan):
    """Un plan vidéo ne traverse pas une coupe de sa source : l'image sauterait au milieu d'une page."""
    r, coupes = [], reel.get('coupes', {})
    durees = {p[0]: p[3] - p[2] for p in plan}
    for v in reel['videos']:
        if v not in coupes:
            r.append((v, 'les coupes de la vidéo « %s » ne sont pas mesurées (reel.py --coupes)' % v))
    for sid, genre, c in reel['pages']:
        plans = c.get('shots', [])
        debuts = c.get('cuts') or [float(i) for i in range(len(plans))]
        for sh, a, b in zip(plans, debuts, list(debuts[1:]) + [durees.get(sid, 0)]):
            if sh['src'] not in coupes or b <= a:
                continue
            t0, t1, l = sh.get('ms', 0), sh.get('ms', 0) + b - a, coupes[sh['src']]
            dedans = [x for x in l if t0 + .04 < x < t1 - .04]
            if dedans or t1 > l[-1] + .01:
                r.append((sid, '%s de %.2f à %.2f s traverse %s' % (sh['src'], t0, t1, 'une coupe à %.2f s' % dedans[0] if dedans else 'la fin')))
    return r


def lancer(*a):
    return subprocess.run(a, capture_output=True, text=True)


def luminosite(video):
    s = lancer('ffmpeg', '-v', 'error', '-i', video, '-vf', 'scale=180:-2,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-', '-f', 'null', '-').stdout
    return [(float(t), float(y)) for t, y in re.findall(r'pts_time:([\d.]+)\s+lavfi\.signalstats\.YAVG=([\d.]+)', s)]


def zone_sure(projet, plan):
    """HyperFrames regarde chaque page quand tout son texte est à l'écran."""
    instants = ','.join('%g' % (p[4] or p[2] + 1.5) for p in plan)
    s = lancer(os.path.join(ICI, 'hf'), 'check', projet, '--json', '--safe-zone', 'reels', '--at', instants).stdout
    i = s.find('{')
    if i < 0:
        return ['le contrôle HyperFrames n\'a pas répondu']
    d, _ = json.JSONDecoder().raw_decode(s[i:])
    r, a_voir = [], [d]
    while a_voir:
        o = a_voir.pop()
        if isinstance(o, dict):
            if o.get('code') in ('outside_safe_zone', 'text_over_face', 'contrast_aa_failure') or (o.get('code') and o.get('severity') == 'error'):
                r.append('%s à %s s : %s' % (o['code'], o.get('time', '?'), str(o.get('text') or o.get('message') or '')[:90]))
            a_voir += list(o.values())
        elif isinstance(o, list):
            a_voir += o
    return sorted(set(r))


def main(reel_json, projet, video, texte_json=None):
    reel = json.load(open(reel_json))
    plan = json.load(open(os.path.join(projet, 'plan.json')))['pages']
    refus = []
    if texte_json:
        refus += mots_differents(reel, json.load(open(texte_json)))
    refus += ['page %s : %s' % x for x in plans_coupes(reel, plan)]
    o = lancer('ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height,r_frame_rate:format=duration', '-of', 'json', video).stdout
    d = json.loads(o or '{}')
    if not d.get('streams'):
        return refus + ['la vidéo ne s\'ouvre pas']
    v, duree = d['streams'][0], float(d['format']['duration'])
    if format_refuse(v['width'], v['height'], v['r_frame_rate']):
        refus.append('format %sx%s à %s images/s, attendu 1080x1920 à 30' % (v['width'], v['height'], v['r_frame_rate']))
    if duree_refusee(duree):
        refus.append('%.1f secondes, attendu entre %d et %d' % (duree, DUREE_MIN, DUREE_MAX))
    lum = luminosite(video)
    if not lum:
        refus.append('les images de la vidéo ne se lisent pas')
    else:
        refus += ['page %s : image vide à %.2f s' % x for x in trous(lum, plan, min(y for _, y in lum))]
    return refus + zone_sure(projet, plan)


if __name__ == '__main__':
    if len(sys.argv) < 4:
        sys.exit(__doc__)
    r = main(*sys.argv[1:5])
    print('\n'.join('REFUS ' + x for x in r) if r else 'OK')
    sys.exit(1 if r else 0)
