"""Les gabarits des Reels de L'édito : chaque page devient une composition HyperFrames.

Ne se lance pas seul : reel.py lit un reel.json et appelle build().
"""
import math, os, sys, json, html as H

ROOT = '.'
W, HT = 1080, 1920
BLUE = '#0200F8'
STATIC = '--static' in sys.argv
# 10 Dec: NO_PULSE keeps photos and footage still (cuts only, no punch-ins or half-beat zooms);
# SEC_PER_WORD sets the reading time per word after the 0.3 s reveal.
NO_PULSE = False
SEC_PER_WORD = 0.2

# tailles (largeur, hauteur, hauteur utile), chemins et noms des vidéos : remplis par reel.py
SIZES, SRC, VIDEOS = {}, {}, set()

# window / band geometry
WIN = (72, 352, 936, 440)          # x, y, w, h
WIN_LOW = (72, 760, 936, 440)
BAND = (0, 880, 1080, 1040)
WIDE = (0, 352, 1080, 540)
STRIP_Y = 1330
COVER_BOX = (0, 300, 1080, 560)


def r1(x):
    return round(x, 1)


def place(name, bw, bh, fx=0.5, fy=0.5, zoom=1.0, tx=None, ty=None):
    sw, sh, uh = SIZES[name]
    s = max(bw / sw, bh / uh) * zoom
    tx = bw / 2 if tx is None else tx
    ty = bh / 2 if ty is None else ty
    left = min(0, max(bw - sw * s, tx - fx * sw * s))
    top = min(0, max(bh - uh * s, ty - fy * sh * s))
    return dict(left=r1(left), top=r1(top), width=r1(sw * s), height=r1(sh * s), scale=s)


def words(lines):
    return sum(len(l.replace('« ', '').replace(' »', '').split()) for l in lines)


def ceil_to(x, q):
    return math.ceil(x / q - 1e-9) * q


def reveal_times(sents, start, last_hold_min=0.0):
    t = start
    times = []
    for i, s in enumerate(sents):
        times.append(round(t, 3))
        hold = 0.3 + SEC_PER_WORD * words(s)
        if i == len(sents) - 1:
            hold = max(hold, last_hold_min)
        t = round(t + hold, 2)
    return times, t


FONTS_CSS = """
@font-face{font-family:'EngraversGothic';src:url('assets/fonts/EngraversGothic-Bold.otf') format('opentype');font-weight:400;font-style:normal;}
@font-face{font-family:'HNJ';src:url('assets/fonts/HelveticaNeue-Bold.ttf') format('truetype');font-weight:700;font-style:normal;}
@font-face{font-family:'HNJ';src:url('assets/fonts/HelveticaNeue-Medium.ttf') format('truetype');font-weight:500;font-style:normal;}
"""

BASE_CSS = """
#root{position:absolute;inset:0;overflow:hidden;background:%(blue)s;color:#fff;font-family:'HNJ',Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;}
.media{position:absolute;overflow:hidden;}
.media video,.media .ph,.media .vb{position:absolute;}
.vb{overflow:hidden;}
.vb video{position:absolute;}
.ph{overflow:hidden;}
.ph img{position:absolute;display:block;transform-origin:50%% 50%%;}
.txt{position:absolute;left:72px;width:936px;display:flex;flex-direction:column;align-items:flex-start;}
.txt.low{bottom:670px;justify-content:flex-end;}
.sent{display:flex;flex-direction:column;align-items:flex-start;margin-bottom:16px;}
.sent:last-child{margin-bottom:0;}
.strip{display:block;width:fit-content;background:%(blue)s;color:#fff;font-weight:700;font-size:58px;line-height:1.14;padding:4px 18px 10px;margin-bottom:8px;letter-spacing:-0.005em;white-space:nowrap;}
.big .strip{font-size:66px;}
.flat .strip{padding:2px 0 6px 0;margin-bottom:0;}
.rh{position:absolute;left:72px;top:300px;width:936px;display:flex;justify-content:space-between;font-family:'EngraversGothic';font-weight:400;font-size:28px;letter-spacing:0.12em;line-height:1;color:#fff;}
.wipe{position:absolute;inset:0;background:%(blue)s;transform-origin:50%% 100%%;}
""" % {'blue': BLUE}


class Scene:
    def __init__(self, sid, kind, dur):
        self.sid, self.kind, self.dur = sid, kind, dur
        self.body = []
        self.css = []
        self.js = []
        self.n = 0

    def uid(self, tag):
        self.n += 1
        return '%s-%s%d' % (self.sid, tag, self.n)

    # ---------- media ----------
    def media(self, shots, box, mode, cuts=None, cid=None, extra_style='', first_punch=False):
        """shots: list of dicts {src, ms, fx, fy, zoom, place:'box'|'frame', ty}
        box: container rect (x,y,w,h); mode 'frame' => container is full frame and
        placements default to full frame. Every shot punches in at its cut and hits a
        tighter framing on each half-beat (0.5 s) until the next cut."""
        cid = cid or self.uid('media')
        bx, by, bw, bh = box
        n = len(shots)
        if cuts is None:
            cuts = [float(i) for i in range(n)]
        ends = cuts[1:] + [self.dur]
        items = []
        for i, sh in enumerate(shots):
            st, en = cuts[i], ends[i]
            if en <= st:
                continue
            name = sh['src']
            pmode = sh.get('place', mode)
            if pmode == 'frame':
                p = place(name, W, HT, sh.get('fx', .5), sh.get('fy', .5), sh.get('zoom', 1.0), sh.get('tx'), sh.get('ty'))
                ox, oy, pw, ph = -bx, -by, W, HT
            else:
                tb = sh.get('box', box)
                p = place(name, tb[2], tb[3], sh.get('fx', .5), sh.get('fy', .5), sh.get('zoom', 1.0), sh.get('tx'), sh.get('ty'))
                ox, oy, pw, ph = tb[0] - bx, tb[1] - by, tb[2], tb[3]
            mid = self.uid('m')
            origin = '%spx %spx' % (r1(pw / 2 - p['left']), r1(ph / 2 - p['top']))
            if name in VIDEOS:
                vstyle = 'width:%spx;height:%spx;object-fit:fill;' % (p['width'], p['height'])
                vtag = ('<video id="%s" class="clip" src="%s" muted playsinline data-start="%s" data-duration="%s" data-media-start="%s" data-track-index="0" style="left:%%spx;top:%%spx;%s"></video>'
                        % (mid, SRC[name], r1(st), r1(en - st), sh.get('ms', 0), vstyle))
                if pw != W or ph != HT or ox != -bx or oy != -by:
                    # box-placed video: an untimed crop box holds it, the video itself stays the timed clip
                    items.append('<div class="vb" style="left:%spx;top:%spx;width:%spx;height:%spx;">%s</div>'
                                 % (r1(ox), r1(oy), pw, ph, vtag % (p['left'], p['top'])))
                else:
                    items.append(vtag % (r1(ox + p['left']), r1(oy + p['top'])))
                target = '#%s' % mid
            else:
                items.append('<div id="%s" class="clip ph" data-start="%s" data-duration="%s" data-track-index="0" style="left:%spx;top:%spx;width:%spx;height:%spx;"><img src="%s" alt="" style="left:%spx;top:%spx;width:%spx;height:%spx;"></div>'
                             % (mid, r1(st), r1(en - st), r1(ox), r1(oy), pw, ph, SRC[name], p['left'], p['top'], p['width'], p['height']))
                target = '#%s img' % mid
            if not STATIC and not NO_PULSE:
                self.js.append("tl.set('%s',{transformOrigin:'%s',scale:1},%s);" % (target, origin, r1(st)))
                if sh.get('punch', i > 0 or first_punch):
                    self.js.append("tl.fromTo('%s',{scale:1.12},{scale:1,duration:0.32,ease:'expo.out',immediateRender:false},%s);" % (target, r1(st)))
                k = 1
                while st + 0.5 * k <= en - 0.3:
                    t = st + 0.5 * k
                    if k % 2:
                        self.js.append("tl.fromTo('%s',{scale:1.16},{scale:1.1,duration:0.25,ease:'expo.out',immediateRender:false},%s);" % (target, r1(t)))
                    else:
                        self.js.append("tl.fromTo('%s',{scale:1.12},{scale:1,duration:0.32,ease:'expo.out',immediateRender:false},%s);" % (target, r1(t)))
                    k += 1
        self.body.append('<div id="%s" class="media" style="left:%spx;top:%spx;width:%spx;height:%spx;%s">\n  %s\n</div>'
                         % (cid, bx, by, bw, bh, extra_style, '\n  '.join(items)))
        return cid

    # ---------- text ----------
    def strips(self, sents, times, pos, big=False, top=None, flat=False):
        tid = self.uid('txt')
        cls = 'txt' + (' low' if pos == 'low' else '') + (' big' if big else '') + (' flat' if flat else '')
        style = ''
        if pos == 'top':
            style = 'top:%spx;' % top
        elif pos == 'bottom':  # bottom-anchored at a given y
            style = 'bottom:%spx;justify-content:flex-end;' % (HT - top)
        parts = []
        for i, s in enumerate(sents):
            lines = ''.join('<span class="strip">%s</span>' % H.escape(l) for l in s)
            parts.append('<div id="%s-s%d" class="sent">%s</div>' % (tid, i, lines))
        self.body.append('<div id="%s" class="%s clip" data-start="0" data-duration="%s" data-track-index="1" style="%s">%s</div>'
                         % (tid, cls, r1(self.dur), style, ''.join(parts)))
        if not STATIC:
            self.js.append("tl.set('#%s .strip',{clipPath:'inset(0%% 100%% 0%% 0%%)'},0);" % tid)
            for i, t in enumerate(times):
                self.js.append("tl.to('#%s-s%d .strip',{clipPath:'inset(0%% 0%% 0%% 0%%)',duration:0.2,ease:'expo.out',stagger:0.045},%s);" % (tid, i, t))
        return tid

    def running_head(self, date='07.12.26', start=0.0):
        self.body.append('<div id="%s" class="rh clip" data-start="%s" data-duration="%s" data-track-index="2"><span>READING ROOM</span><span>%s</span></div>'
                         % (self.uid('rh'), r1(start), r1(self.dur - start), date))

    def wipe_out(self, length=0.3):
        wid = self.uid('wipe')
        self.body.append('<div id="%s" class="wipe"></div>' % wid)
        if STATIC:
            self.js.append("tl.set('#%s',{scaleY:0},0);" % wid)
        else:
            self.js.append("tl.set('#%s',{scaleY:0},0);" % wid)
            self.js.append("tl.to('#%s',{scaleY:1,duration:%s,ease:'power2.inOut'},%s);" % (wid, length, r1(self.dur - length - 0.02)))

    def html(self):
        return """<template>
<style>
%s
%s
%s
</style>
<div id="root" data-composition-id="%s" data-width="1080" data-height="1920">
%s
</div>
<script>
  const tl = gsap.timeline({ paused: true });
  %s
  window.__timelines["%s"] = tl;
</script>
</template>
""" % (FONTS_CSS.strip(), BASE_CSS.strip(), '\n'.join(self.css), self.sid, '\n'.join(self.body), '\n  '.join(self.js), self.sid)


# ---------------- page builders ----------------

def page_cover(sid, cfg):
    dur = cfg.get('dur', 3.0)
    sc = Scene(sid, 'cover', dur)
    framed = cfg.get('framed', False)
    if framed:
        sc.media(cfg['shots'], COVER_BOX, 'box', cid=sid + '-media')
    else:
        sc.media(cfg['shots'], (0, 0, W, HT), 'frame', cfg.get('cuts'), cid=sid + '-media')
    title = '<br>'.join(H.escape(l) for l in cfg['title'])
    kicker = '<br>'.join(H.escape(l) for l in cfg['kicker'])
    sc.css.append("""
#%(s)s-block{position:absolute;left:%(x)spx;bottom:%(b)spx;background:%(blue)s;padding:34px 40px 38px 40px;max-width:952px;}
#%(s)s-mast{font-family:'EngraversGothic';font-weight:400;font-size:34px;letter-spacing:0.1em;line-height:1;display:inline-block;border-bottom:4px solid #fff;padding-bottom:10px;margin-bottom:30px;}
#%(s)s-title{font-family:'EngraversGothic';font-weight:400;font-size:%(fs)spx;line-height:1.04;letter-spacing:0.02em;margin:0 0 22px 0;}
#%(s)s-kick{font-family:'HNJ';font-weight:500;font-size:34px;line-height:1.2;}
""" % {'s': sid, 'blue': BLUE, 'fs': cfg.get('title_px', 92), 'x': 32 if not framed else 32, 'b': HT - 1252})
    sc.body.append('<div id="%s-block" class="clip" data-start="0" data-duration="%s" data-track-index="1"><div id="%s-mast">READING ROOM</div><h1 id="%s-title">%s</h1><div id="%s-kick">%s</div></div>'
                   % (sid, r1(dur), sid, sid, title, sid, kicker))
    if not STATIC:
        sc.js.append("tl.to('#%s-block',{x:-1100,duration:0.28,ease:'power3.in'},%s);" % (sid, r1(dur - 0.3)))
    return sc


def page_strips(sid, cfg):
    start = cfg.get('text_start', 0.15)
    times, end = reveal_times(cfg['sents'], start, cfg.get('last_hold', 0))
    dur = cfg.get('dur') or ceil_to(end + (0.32 if cfg.get('wipe') else 0), 0.5)
    sc = Scene(sid, 'strips', dur)
    sc.media(cfg['shots'], (0, 0, W, HT), 'frame', cfg.get('cuts'), cid=sid + '-media', first_punch=True)
    tid = sc.strips(cfg['sents'], times, cfg.get('pos', 'low'), cfg.get('big', False), cfg.get('top'))
    if cfg.get('px'):  # 11 Dec: a line too long for the big size gets a slightly smaller one
        sc.css.append('#%s .strip{font-size:%spx;}' % (tid, cfg['px']))
    if cfg.get('wipe'):
        sc.wipe_out()
    return sc


def page_band(sid, cfg):
    times, end = reveal_times(cfg['sents'], 0.32, cfg.get('last_hold', 0))
    dur = cfg.get('dur') or ceil_to(end + (0.32 if cfg.get('wipe') else 0), 0.5)
    sc = Scene(sid, 'band', dur)
    cid = sc.media(cfg['shots'], BAND, 'box', cfg.get('cuts'), cid=sid + '-media')
    sc.running_head()
    sc.strips(cfg['sents'], times, 'bottom', top=850, flat=True)
    if not STATIC:
        sc.js.append("tl.fromTo('#%s',{clipPath:'inset(100%% 0%% 0%% 0%%)'},{clipPath:'inset(0%% 0%% 0%% 0%%)',duration:0.3,ease:'expo.out'},0);" % cid)
    if cfg.get('wipe'):
        sc.wipe_out()
    return sc


def page_window(sid, cfg):
    win = cfg.get('win') or (WIN_LOW if cfg.get('text_top') else WIN)
    times, end = reveal_times(cfg['sents'], 0.36, cfg.get('last_hold', 0))
    dur = cfg.get('dur') or ceil_to(end + (0.32 if cfg.get('wipe') else 0), 0.5)
    sc = Scene(sid, 'window', dur)
    x, y, w, h = win
    inset = 'inset(%spx %spx %spx %spx)' % (y, W - x - w, HT - y - h, x)
    if cfg.get('enter', 'shrink') == 'shrink':
        shots = cfg['shots']
        for i, s in enumerate(shots):
            s.setdefault('place', 'frame' if i == 0 else 'box')
            s.setdefault('box', win)
        cid = sc.media(shots, (0, 0, W, HT), 'box', cfg.get('cuts'), cid=sid + '-media', extra_style='clip-path:%s;' % inset)
        if not STATIC:
            sc.js.append("tl.fromTo('#%s',{clipPath:'inset(0px 0px 0px 0px)'},{clipPath:'%s',duration:0.32,ease:'expo.inOut'},0);" % (cid, inset))
    else:
        cid = sc.media(cfg['shots'], win, 'box', cfg.get('cuts'), cid=sid + '-media')
        if not STATIC:
            sc.js.append("tl.fromTo('#%s',{clipPath:'inset(50%% 0%% 50%% 0%%)'},{clipPath:'inset(0%% 0%% 0%% 0%%)',duration:0.26,ease:'expo.out'},0.03);" % cid)
    sc.running_head(start=0.32 if cfg.get('enter', 'shrink') == 'shrink' else 0.0)
    if cfg.get('text_top'):
        sc.strips(cfg['sents'], times, 'top', top=352, flat=True, big=cfg.get('big', False))
    else:
        sc.strips(cfg['sents'], times, 'top', top=y + h + 34, flat=True, big=cfg.get('big', False))
    if cfg.get('wipe'):
        sc.wipe_out()
    return sc


def page_wide(sid, cfg):
    times, end = reveal_times(cfg['sents'], 0.32, cfg.get('last_hold', 0))
    dur = cfg.get('dur') or ceil_to(end, 0.5)
    sc = Scene(sid, 'wide', dur)
    cid = sc.media(cfg['shots'], WIDE, 'box', cfg.get('cuts'), cid=sid + '-media')
    sc.running_head()
    sc.strips(cfg['sents'], times, 'top', top=WIDE[1] + WIDE[3] + 34, flat=True)
    if not STATIC:
        sc.js.append("tl.fromTo('#%s',{clipPath:'inset(0%% 50%% 0%% 50%%)'},{clipPath:'inset(0%% 0%% 0%% 0%%)',duration:0.28,ease:'expo.out'},0.02);" % cid)
    return sc


def page_type(sid, cfg):
    sents = cfg['sents']
    times, end = reveal_times(sents, 0.3, cfg.get('last_hold', 0))
    exit_len = 0.35 if cfg.get('exit') in ('grow', 'drop') else 0
    dur = cfg.get('dur') or ceil_to(end + exit_len, 0.5)
    sc = Scene(sid, 'type', dur)
    fs = cfg.get('px', 76)
    sc.css.append("""
#%(s)s-type{position:absolute;left:72px;top:362px;width:936px;font-weight:700;font-size:%(fs)spx;line-height:1.2;letter-spacing:-0.01em;}
#%(s)s-type p{margin:0 0 30px 0;}
#%(s)s-type .w{color:#fff;}
#%(s)s-type .acc{background:#fff;color:%(blue)s;padding:0 12px 2px 12px;margin-left:-4px;}
""" % {'s': sid, 'fs': fs, 'blue': BLUE})
    paras = []
    wid = 0
    word_ids = []
    for i, s in enumerate(sents):
        lines = []
        ids = []
        for l in s:
            toks = []
            for tok in l.split(' '):
                wid += 1
                cls = 'w acc' if tok == cfg.get('accent') else 'w'
                toks.append('<span id="%s-w%d" class="%s">%s</span>' % (sid, wid, cls, H.escape(tok)))
                if tok != cfg.get('accent'):
                    ids.append('#%s-w%d' % (sid, wid))
            lines.append(' '.join(toks))
        word_ids.append(ids)
        paras.append('<p>%s</p>' % '<br>'.join(lines))
    sc.body.append('<div id="%s-type" class="clip" data-start="0" data-duration="%s" data-track-index="1">%s</div>' % (sid, r1(dur), ''.join(paras)))
    # bottom footage strip
    strip_mode = cfg.get('strip_place', 'frame')
    if strip_mode == 'frame':
        inset = 'inset(%spx 0px 0px 0px)' % STRIP_Y
        cid = sc.media(cfg['shots'], (0, 0, W, HT), 'frame', cfg.get('cuts'), cid=sid + '-media', extra_style='clip-path:%s;' % inset)
    else:
        inset = 'inset(0px 0px 0px 0px)'
        cid = sc.media(cfg['shots'], (0, STRIP_Y, W, HT - STRIP_Y), 'box', cfg.get('cuts'), cid=sid + '-media')
    sc.running_head()
    if not STATIC:
        if strip_mode == 'frame':
            sc.js.append("tl.fromTo('#%s',{clipPath:'inset(1920px 0px 0px 0px)'},{clipPath:'%s',duration:0.3,ease:'expo.out'},0.08);" % (cid, inset))
        else:
            sc.js.append("tl.fromTo('#%s',{clipPath:'inset(100%% 0%% 0%% 0%%)'},{clipPath:'inset(0%% 0%% 0%% 0%%)',duration:0.3,ease:'expo.out'},0.08);" % cid)
        for i, t in enumerate(times):
            sc.js.append("tl.fromTo('%s',{color:'#7F7FFF'},{color:'#FFFFFF',duration:0.08,ease:'none',stagger:0.045,immediateRender:true},%s);" % (','.join(word_ids[i]), t))
        acc = cfg.get('accent')
        if acc:
            sc.js.append("tl.fromTo('#%s-type .acc',{backgroundColor:'rgba(255,255,255,0)'},{backgroundColor:'rgba(255,255,255,1)',duration:0.2,ease:'power2.out',immediateRender:true},%s);" % (sid, r1(times[-1] + 0.045 * len(word_ids[-1]))))
        if cfg.get('exit') == 'grow':
            sc.js.append("tl.to('#%s',{clipPath:'inset(0px 0px 0px 0px)',duration:0.32,ease:'expo.inOut'},%s);" % (cid, r1(dur - 0.34)))
            sc.js.append("tl.to('#%s-type, #%s .rh',{opacity:0,duration:0.15,ease:'power3.in'},%s);" % (sid, sid, r1(dur - 0.34)))
        elif cfg.get('exit') == 'drop':
            sc.js.append("tl.to('#%s',{clipPath:'inset(100%% 0%% 0%% 0%%)',duration:0.26,ease:'power3.in'},%s);" % (cid, r1(dur - 0.3)))
    return sc


def page_end(sid, cfg):
    dur = cfg.get('dur', 3.5)
    sc = Scene(sid, 'end', dur)
    sc.css.append("""
#%(s)s-logo{position:absolute;left:50%%;top:300px;width:420px;margin-left:-210px;}
#%(s)s-l1{position:absolute;left:0;width:1080px;top:600px;text-align:center;font-weight:700;font-size:66px;line-height:1.12;letter-spacing:0.02em;}
#%(s)s-l2{position:absolute;left:0;width:1080px;top:858px;text-align:center;font-weight:700;font-size:80px;line-height:1;letter-spacing:0.02em;}
#%(s)s-ul{position:absolute;left:50%%;top:950px;height:6px;background:#fff;transform-origin:0 50%%;}
#%(s)s-l3{position:absolute;left:90px;width:900px;top:1000px;text-align:center;font-weight:700;font-size:30px;line-height:1.4;letter-spacing:0.05em;}
#%(s)s-l1 span,#%(s)s-l2 span{display:inline-block;}
""" % {'s': sid})
    # 22 Dec: some end cards open with other words (cfg['l1'], a list of lines)
    l1 = '<br>'.join(' '.join('<span>%s</span>' % H.escape(w) for w in line.split()) for line in cfg.get('l1', ['NOTRE REGARD', 'CONTINUE.']))
    l2 = ''.join('<span>%s</span>' % (c if c != ' ' else '&nbsp;') for c in 'READING ROOM')
    l3_lines = []
    for x in cfg['lines']:
        if ' : ' in x:
            a, b = x.split(' : ', 1)
            l3_lines += [a + ' :', b]
        else:
            l3_lines.append(x)
    l3 = '<br>'.join(H.escape(x) for x in l3_lines)
    sc.body.append('<div id="%s-card" class="clip" data-start="0" data-duration="%s" data-track-index="1">'
                   '<img id="%s-logo" src="assets/brand/logo-jmd-white.png" alt="agence JMD">'
                   '<div id="%s-l1">%s</div><div id="%s-l2">%s</div><div id="%s-ul" style="width:%spx;margin-left:-%spx;"></div><div id="%s-l3">%s</div></div>'
                   % (sid, r1(dur), sid, sid, l1, sid, l2, sid, cfg.get('ul', 760), cfg.get('ul', 760) // 2, sid, l3))
    if not STATIC:
        sc.js.append("tl.fromTo('#%s-logo',{opacity:0,filter:'blur(8px)'},{opacity:1,filter:'blur(0px)',duration:0.15,ease:'power4.out'},0.03);" % sid)
        sc.js.append("tl.fromTo('#%s-l1 span',{opacity:0,filter:'blur(6px)'},{opacity:1,filter:'blur(0px)',duration:0.1,ease:'power4.out',stagger:0.05},0.15);" % sid)
        sc.js.append("tl.fromTo('#%s-l2 span',{opacity:0.0},{opacity:1,duration:0.08,ease:'none',stagger:0.025},0.3);" % sid)
        sc.js.append("tl.fromTo('#%s-ul',{scaleX:0},{scaleX:1,duration:0.3,ease:'expo.out'},0.55);" % sid)
        sc.js.append("tl.fromTo('#%s-l3',{opacity:0,filter:'blur(6px)'},{opacity:1,filter:'blur(0px)',duration:0.2,ease:'power4.out'},0.5);" % sid)
    return sc


BUILDERS = {'cover': page_cover, 'strips': page_strips, 'band': page_band, 'window': page_window,
            'wide': page_wide, 'type': page_type, 'end': page_end}


def build(project, pages, title):
    pdir = os.path.join(ROOT, project)
    os.makedirs(os.path.join(pdir, 'compositions'), exist_ok=True)
    t = 0.0
    hosts = []
    plan = []
    for sid, kind, cfg in pages:
        sc = BUILDERS[kind](sid, cfg)
        with open(os.path.join(pdir, 'compositions', sid + '.html'), 'w') as f:
            f.write(sc.html())
        hosts.append('<div id="%s" data-composition-id="%s" data-composition-src="compositions/%s.html" data-start="%s" data-duration="%s" data-track-index="1" data-track-kind="graphics" data-width="1080" data-height="1920"></div>'
                     % (sid, sid, sid, r1(t), r1(sc.dur)))
        exit_pad = 0.55 if (cfg.get('wipe') or cfg.get('exit') or kind == 'cover') else 0.15
        poster = 0.0 if kind == 'cover' else round(t + sc.dur - exit_pad, 2)
        plan.append((sid, kind, round(t, 2), round(t + sc.dur, 2), poster))
        t += sc.dur
    total = r1(t)
    index = """<!doctype html>
<html lang="fr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1080, height=1920" />
    <title>%s</title>
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      %s
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { margin: 0; width: 1080px; height: 1920px; overflow: hidden; background: %s; }
      #root { position: relative; width: 1080px; height: 1920px; overflow: hidden; background: %s; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="%s" data-width="1080" data-height="1920">
      %s
    </div>
    <script>
      window.__timelines = window.__timelines || {};
      const tl = gsap.timeline({ paused: true });
      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
""" % (H.escape(title), FONTS_CSS.strip().replace('\n', '\n      '), BLUE, BLUE, total, '\n      '.join(hosts))
    with open(os.path.join(pdir, 'index.html'), 'w') as f:
        f.write(index)
    with open(os.path.join(pdir, 'plan.json'), 'w') as f:
        json.dump({'total': total, 'pages': plan}, f, indent=1)
    print(project, total, plan)
