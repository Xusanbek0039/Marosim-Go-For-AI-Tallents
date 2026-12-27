"""intro.mp4: asl videoni harflar har 0.25 s da chiqadigan qilib qayta vaqtlaydi va har harfga alohida nota qo'yadi.
   python tools/mg-loader/video/make-intro.py"""
import os, subprocess, wave
import numpy as np, imageio_ffmpeg
here = os.path.dirname(os.path.abspath(__file__))
src = os.path.join(here, "..", "..", "..", "MarosimGO loading", "MarosimGO_animatsiya_v2.mp4")
ff = imageio_ffmpeg.get_ffmpeg_exe()
# (asl vaqt, yangi vaqt, nota Hz)
L = [("M",.30,.22,523.25),("a",1.0,.48,587.33),("r",1.42,.73,659.26),("o",1.95,.98,783.99),("s",2.54,1.23,880),
     ("i",2.80,1.48,1046.5),("m",3.20,1.73,1174.66),("G",3.85,1.98,1318.51),("O",4.55,2.25,1567.98)]
K = [(0,0)] + [(a,b) for _,a,b,_ in L] + [(5.3,2.6),(7.7,4.2)]
warp = lambda t: float(np.interp(t, *zip(*K)))
e = str(K[-1][1])
for (a,b),(c,d) in reversed(list(zip(K,K[1:]))):
    e = f"if(lt(T,{c}),{b}+(T-{a})*{(d-b)/(c-a):.6f},{e})"
SR = 48000; N = int(4.2*SR); out = np.zeros(N+SR); rng = np.random.default_rng(3)
def add(t, x): i = int(t*SR); out[i:i+len(x)] += x[:len(out)-i]
def note(f, dur, amp, decay):
    t = np.arange(int(dur*SR))/SR
    x = np.sin(2*np.pi*f*t)*np.exp(-t/decay) + .35*np.sin(2*np.pi*2*f*t)*np.exp(-t/(decay*.6)) + .22*np.sin(2*np.pi*3.93*f*t)*np.exp(-t/(decay*.22))
    x += .5*rng.standard_normal(len(t))*np.exp(-t/.004)          # aniq "tiq" boshlanishi
    return amp*x*np.minimum(1, t/.001)*np.minimum(1, (dur-t)/.02)
for n,_,t,f in L: add(t, note(f, .24, .62 if n in "MGO" else .52, .065))
s = warp(5.9); d = warp(6.15)-s                                    # logo: shuvillash, akkord
t = np.arange(int(d*SR))/SR; w = np.diff(rng.standard_normal(len(t)+1)); add(s, .12*w*(t/d)**2)
for f in (523.25,659.26,783.99,1046.5): add(warp(6.15), note(f, 1.0, .24, .28))
for a,f in ((6.59,1567.98),(6.71,2093),(6.83,2637)): add(warp(a), note(f, .5, .2, .13))
out = out[:N]; out[-int(.25*SR):] *= np.linspace(1,0,int(.25*SR)); out *= .84/np.abs(out).max()
import tempfile
wav = os.path.join(tempfile.gettempdir(), "mg-intro-sfx.wav")
with wave.open(wav,"wb") as o: o.setnchannels(1); o.setsampwidth(2); o.setframerate(SR); o.writeframes((out*32767).astype("<i2").tobytes())
subprocess.run([ff,"-v","error","-y","-i",src,"-i",wav,"-filter_complex",
  f"[0:v]trim=0:7.7,setpts='({e})/TB',fps=30,scale=out_color_matrix=bt709:out_range=tv[v]","-map","[v]","-map","1:a",
  "-c:v","libx264","-preset","slow","-crf","20","-pix_fmt","yuv420p","-colorspace","bt709","-color_primaries","bt709","-color_trc","bt709",
  "-c:a","aac","-b:a","128k","-t","4.2","-movflags","+faststart",os.path.join(here,"intro.mp4")],check=True)
