"""python3 -m unittest discover -s outils/moteur-reels"""
import os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import controle as c

TEXTE = {'titre': 'Pas envie.', 'sousTitre': '', 'pages': ['Pour nous donner envie de courir, ASICS a choisi une escrimeuse. Misaki Emura.'],
         'fin': {'formule': 'Au départ.', 'lignes': ['ASICS · Move Together', 'JMD']}}


def reel(**o):
    pages = [['cover', 'cover', {'title': ['PAS ENVIE.'], 'kicker': []}],
             ['p1', 'band', {'sents': o.get('sents', [['Pour nous donner envie', 'de courir, ASICS a choisi', 'une escrimeuse.'], ['Misaki\u00a0Emura.']])}],
             ['end', 'end', {'l1': ['AU DÉPART.'], 'lines': ['ASICS · MOVE TOGETHER', 'JMD']}]]
    return {'pages': pages}


class Mots(unittest.TestCase):
    def test_meme_texte_au_decoupage_et_aux_majuscules_pres(self):
        self.assertEqual(c.mots_differents(reel(), TEXTE), [])

    def test_un_mot_change_est_nomme(self):
        r = c.mots_differents(reel(sents=[['Pour nous donner envie', 'de courir, ASICS a pris', 'une escrimeuse.'], ['Misaki Emura.']]), TEXTE)
        self.assertEqual(len(r), 1)
        self.assertIn('pris', r[0]); self.assertIn('choisi', r[0])

    def test_une_phrase_oubliee_est_vue(self):
        self.assertTrue(c.mots_differents(reel(sents=[['Pour nous donner envie', 'de courir, ASICS a choisi', 'une escrimeuse.']]), TEXTE))


class Mesures(unittest.TestCase):
    def test_duree(self):
        self.assertTrue(c.duree_refusee(24.9)); self.assertTrue(c.duree_refusee(45.1))
        self.assertFalse(c.duree_refusee(25.0)); self.assertFalse(c.duree_refusee(45.0))

    def test_format(self):
        self.assertFalse(c.format_refuse(1080, 1920, '30/1'))
        self.assertTrue(c.format_refuse(1080, 1350, '30/1')); self.assertTrue(c.format_refuse(1080, 1920, '24/1'))

    def test_image_vide_entre_deux_images(self):
        plan = [['p1', 'band', 0, 3, 2.8]]
        clair = [(i / 30, 120.0 + i % 2 * .2) for i in range(90)]
        self.assertEqual(c.trous(clair, plan, 40.0), [])
        troue = [(t, 41.0 if i == 45 else y) for i, (t, y) in enumerate(clair)]
        self.assertEqual(c.trous(troue, plan, 40.0), [('p1', 1.5)])

    def test_une_page_de_fin_bleue_n_est_pas_un_trou(self):
        self.assertEqual(c.trous([(i / 30, 40.0) for i in range(90)], [['end', 'end', 0, 3, 2.8]], 40.0), [])


class Coupes(unittest.TestCase):
    def page(self, ms, cuts=(0, 1.5)):
        return {'videos': ['spot'], 'coupes': {'spot': [0, 4, 9]}, 'pages': [['p4', 'wide', {'cuts': list(cuts), 'shots': [{'src': 'spot', 'ms': ms}, {'src': 'photo'}]}]]}
    PLAN = [['p4', 'wide', 0, 4, 3.8]]

    def test_un_plan_qui_reste_dans_sa_prise(self):
        self.assertEqual(c.plans_coupes(self.page(1), self.PLAN), [])

    def test_un_plan_qui_traverse_une_coupe(self):
        self.assertEqual([x[0] for x in c.plans_coupes(self.page(3), self.PLAN)], ['p4'])

    def test_un_plan_qui_depasse_la_fin(self):
        self.assertEqual([x[0] for x in c.plans_coupes(self.page(8.2), self.PLAN)], ['p4'])

    def test_une_video_sans_coupes_mesurees_est_refusee(self):
        r = self.page(1); r['coupes'] = {}
        self.assertIn('coupes', c.plans_coupes(r, self.PLAN)[0][1])


if __name__ == '__main__':
    unittest.main()
