"""Tungi mavzu uchun intro-dark.mp4: asl videodan qayta chiziladi (fon #141513, harflar oq, ko'klar yorqinroq).
   Logoning o'zi vektordan olingan logo-clean.png dan qo'yiladi. Ovoz intro.mp4 dan olinadi.
   python tools/mg-loader/video/make-dark.py"""
import os, subprocess
from multiprocessing import Pool
import numpy as np, imageio_ffmpeg
from PIL import Image
here = os.path.dirname(os.path.abspath(__file__)); ff = imageio_ffmpeg.get_ffmpeg_exe()
s = open(os.path.join(here, "make-intro.py"), encoding="utf8").read(); ns = {"np": np}
exec(s[s.index("L = [("):s.index("SR = 48000")], ns)                     # harflar vaqti make-intro.py bilan bir xil
src = os.path.join(here, "..", "..", "..", "MarosimGO loading", "MarosimGO_animatsiya_v2.mp4")
W, H, R = 720, 1280, 3
DARK = np.array([20,21,19],np.float32); NAVY = np.array([4,32,98],np.float32); BLUE = np.array([15,92,220],np.float32)
logo = Image.open(os.path.join(here, "logo-clean.png")).convert("RGBA"); la = np.array(logo).astype(np.float32)
strong = lambda x, bg: np.abs(x-bg).max(2) > 150
def runs(m):
    e = np.flatnonzero(np.diff(np.r_[0, m.astype(np.int8), 0])); return list(zip(e[::2], e[1::2]))
off = [(dy,dx) for dy in range(-R,R+1) for dx in range(-R,R+1)]

def setup(b):
    global bg, bx0, bx1, by0, by1, body
    x = np.frombuffer(b,np.uint8).reshape(H,W,3).astype(np.float32)
    bg = x[2,2].copy(); f = la[...,3:]/255; on = strong(la[...,:3]*f+bg*(1-f), bg)
    by0, by1 = max(runs(on.sum(1) > 6), key=lambda t: t[1]-t[0]); bx = np.flatnonzero(on[by0:by1].any(0)); bx0, bx1 = bx[0], bx[-1]+1
    cut = by0-8; body = la.copy(); body[:cut] = 0; body[...,:3] = 255*(body[...,:3]/255)**.88; body = Image.fromarray(body.round().astype(np.uint8))

def frame(job):
    n, b = job
    x = np.frombuffer(b,np.uint8).reshape(H,W,3).astype(np.float32)
    d = np.abs(x-bg).max(2); ys, xs = np.nonzero(d > 5)
    dp = np.pad(d,R,mode='edge'); xp = np.pad(x,((R,R),(R,R),(0,0)),mode='edge')
    # har piksel uchun atrofdagi eng to'yingan rang (F) va qoplanish darajasi: chetlar silliq chiqadi
    best = np.zeros(len(ys)); low = np.full(len(ys),999.); F = np.zeros((len(ys),3),np.float32)
    for dy,dx in off:
        v = dp[ys+dy+R,xs+dx+R]; m = v > best; best[m] = v[m]; F[m] = xp[ys+dy+R,xs+dx+R][m]; low = np.minimum(low,v)
    p = x[ys,xs]; u = F-bg; a = np.clip(((p-bg)*u).sum(1)/np.maximum((u*u).sum(1),1),0,1)
    inner = low > .5*best; a[inner] = 1; c = np.where(inner[:,None],p,F)
    g = np.clip(best/90,.06,1)[:,None]; c = np.clip((c-(1-g)*bg)/g,0,255); a = a[:,None]*g
    near = lambda col, r0, r1: np.clip((r1-np.abs(c-col).max(1))/(r1-r0),0,1)[:,None]
    t = near(NAVY,34,60); c = c*(1-t)+np.array([244,248,255])*t
    TEAL = np.array([4,188,212],np.float32); t = near(TEAL,30,60); c = c+t*(np.array([38,216,236])-TEAL)
    t = near(BLUE,45,80); c = c+t*(np.array([78,146,255])-BLUE); c = np.clip(c,0,255)
    A = np.zeros((H,W,1),np.float32); C = np.zeros((H,W,3),np.float32); A[ys,xs] = a; C[ys,xs] = c
    st = strong(x,bg); hit = None
    if n >= 90:
        for y0,y1 in runs(st.sum(1) > 3):
            q = np.flatnonzero(st[y0:y1].any(0)); q0, q1 = q[0], q[-1]+1
            if y1-y0 > 100 and abs((q1-q0)/(y1-y0)/((bx1-bx0)/(by1-by0))-1) < .06: hit = (y0,y1,q0,q1); break
    if hit:
        y0,y1,q0,q1 = hit; z = (bx1-bx0)/(q1-q0); ox = (bx0+bx1)/2-z*(q0+q1)/2; oy = (by0+by1)/2-z*(y0+y1)/2
        # 2x kattalikda chizib kichraytiramiz (silliq chet)
        L = np.array(body.transform((W*2,H*2),Image.AFFINE,(z/2,0,ox,0,z/2,oy),Image.BICUBIC).convert("RGBa").resize((W,H),Image.BOX)).astype(np.float32)
        solid = np.array(Image.fromarray((L[...,3] > 2).astype(np.uint8)*255).resize((W,H))); m = solid > 0
        for _ in range(4): m = m|np.roll(m,1,0)|np.roll(m,-1,0)|np.roll(m,1,1)|np.roll(m,-1,1)
        A[m] = 0
    o = DARK*(1-A)+C*A
    if hit: o = o*(1-L[...,3:]/255)+L[...,:3]
    return (o+.5).clip(0,255).astype(np.uint8).tobytes(), bool(hit)

if __name__ == "__main__":
    r = subprocess.Popen([ff,"-v","error","-i",src,"-vf",f"trim=0:7.7,setpts='({ns['e']})/TB',fps=30","-t","4.2","-an","-f","rawvideo","-pix_fmt","rgb24","-"], stdout=subprocess.PIPE)
    w = subprocess.Popen([ff,"-v","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r","30","-i","-","-i",os.path.join(here,"intro.mp4"),"-map","0:v","-map","1:a",
      "-vf","scale=out_color_matrix=bt709:out_range=tv","-c:v","libx264","-preset","slow","-crf","15","-pix_fmt","yuv420p","-colorspace","bt709","-color_primaries","bt709","-color_trc","bt709",
      "-c:a","copy","-movflags","+faststart",os.path.join(here,"intro-dark.mp4")], stdin=subprocess.PIPE)
    first = r.stdout.read(W*H*3)
    def jobs():
        n, b = 0, first
        while len(b) == W*H*3:
            yield n, b
            n += 1; b = r.stdout.read(W*H*3)
    put = total = 0
    with Pool(max(2, min(6, (os.cpu_count() or 4)-2)), setup, (first,)) as pool:
        for out, hit in pool.imap(frame, jobs(), chunksize=2):
            w.stdin.write(out); put += hit; total += 1
    w.stdin.close(); w.wait(); r.wait(); print(total, "kadr, logo", put)
