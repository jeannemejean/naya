"""Fabrique un Reel de L'édito à partir de son reel.json.

python3 -I reel.py <reel.json> <dossier>              écrit le projet HyperFrames dans <dossier>/<projet>
python3 -I reel.py <reel.json> <dossier> --rendre     puis rend <dossier>/<projet>.mp4
python3 -I reel.py --coupes <video.mp4> [...]         mesure les coupes d'une vidéo (champ « coupes »)

Les images sont dans <dossier>/<projet>/assets/photos/<nom>.jpg, les vidéos dans assets/footage/<nom>.mp4.
"""
import json, os, re, shutil, subprocess, sys
ICI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ICI)
import gen

POLICES = ('EngraversGothic-Bold.otf', 'HelveticaNeue-Bold.ttf', 'HelveticaNeue-Medium.ttf')


def coupes(video):
    s = subprocess.run(['ffmpeg', '-v', 'error', '-i', video, '-vf', "select='gt(scene,0.1)',metadata=print:file=-", '-f', 'null', '-'], capture_output=True, text=True).stdout
    duree = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video], capture_output=True, text=True).stdout)
    return [0] + [round(float(t), 3) for t in re.findall(r'pts_time:([\d.]+)', s)] + [round(duree, 3)]


def fabriquer(reel, dossier):
    """Les réglages que Jeanne aime : images immobiles, coupes franches, 238 mots par minute."""
    gen.ROOT = dossier
    gen.NO_PULSE = True
    gen.SEC_PER_WORD = round(60 / 238, 3)
    gen.Scene.running_head.__defaults__ = (reel['date'], 0.0)
    videos = set(reel['videos'])
    gen.SIZES.clear(); gen.SIZES.update({k: tuple(v) for k, v in reel['tailles'].items()})
    gen.SRC.clear(); gen.SRC.update({k: ('assets/footage/%s.mp4' if k in videos else 'assets/photos/%s.jpg') % k for k in reel['tailles']})
    gen.VIDEOS.clear(); gen.VIDEOS.update(videos)
    projet = os.path.join(dossier, reel['projet'])
    preparer(projet)
    manquants = [f for f in gen.SRC.values() if not os.path.exists(os.path.join(projet, f))]
    if manquants:
        sys.exit('Il manque : ' + ', '.join(manquants))
    gen.build(reel['projet'], [tuple(p) for p in reel['pages']], reel['titre'])
    return projet


def preparer(projet):
    for d in ('assets/fonts', 'assets/brand', 'assets/photos', 'assets/footage', 'compositions'):
        os.makedirs(os.path.join(projet, d), exist_ok=True)
    for f in POLICES:
        source = os.path.join(ICI, 'polices', f)
        if not os.path.exists(source):
            sys.exit('Police absente : %s. Les polices restent sur le Mac, à côté du moteur.' % source)
        shutil.copyfile(source, os.path.join(projet, 'assets/fonts', f))
    shutil.copyfile(os.path.join(ICI, 'logo', 'logo-jmd-white.png'), os.path.join(projet, 'assets/brand/logo-jmd-white.png'))
    with open(os.path.join(projet, 'hyperframes.json'), 'w') as f:
        json.dump({'$schema': 'https://hyperframes.heygen.com/schema/hyperframes.json',
                   'registry': 'https://raw.githubusercontent.com/heygen-com/hyperframes/main/registry',
                   'paths': {'blocks': 'compositions', 'components': 'compositions/components', 'assets': 'assets'},
                   'media': {'autoProxy': True}, 'authoringSkill': 'hyperframes'}, f, indent=2)


def main(args):
    if args[:1] == ['--coupes']:
        for v in args[1:]:
            print(json.dumps({os.path.splitext(os.path.basename(v))[0]: coupes(v)}))
        return 0
    if len(args) < 2:
        sys.exit(__doc__)
    reel = json.load(open(args[0]))
    dossier = os.path.abspath(args[1])
    projet = fabriquer(reel, dossier)
    if '--rendre' in args:
        return subprocess.run([os.path.join(ICI, 'hf'), 'render', projet, '--skill=hyperframes', '-o', projet + '.mp4']).returncode
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
