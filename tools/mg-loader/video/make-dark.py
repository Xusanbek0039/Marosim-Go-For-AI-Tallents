"""intro.mp4 -> intro-dark.mp4: och fon #141513 ga, to'q ko'k harflar oqishga almashadi, logo ranglari va ovoz o'zgarmaydi.
   python tools/mg-loader/video/make-dark.py"""
import os, subprocess
import numpy as np, imageio_ffmpeg
here = os.path.dirname(os.path.abspath(__file__)); ff = imageio_ffmpeg.get_ffmpeg_exe()
src, dst = os.path.join(here, "intro.mp4"), os.path.join(here, "intro-dark.mp4")
W, H = 720, 1280
r = subprocess.Popen([ff,"-v","error","-i",src,"-f","rawvideo","-pix_fmt","rgb24","-"], stdout=subprocess.PIPE)
w = subprocess.Popen([ff,"-v","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r","30","-i","-","-i",src,"-map","0:v","-map","1:a",
  "-vf","scale=out_color_matrix=bt709:out_range=tv","-c:v","libx264","-preset","slow","-crf","20","-pix_fmt","yuv420p","-colorspace","bt709","-color_primaries","bt709","-color_trc","bt709",
  "-c:a","copy","-movflags","+faststart",dst], stdin=subprocess.PIPE)
DARK = np.array([20,21,19],np.float32); INK = np.array([234,241,255],np.float32); bg = navy = None
while len(b := r.stdout.read(W*H*3)) == W*H*3:
    x = np.frombuffer(b,np.uint8).reshape(H,W,3).astype(np.float32)
    if bg is None: bg = x[2,2].copy()
    a = np.clip((np.abs(x-bg).max(2)-5)/60,0,1)[...,None]
    c = np.clip((x-(1-a)*bg)/np.maximum(a,.05),0,255)                   # fondan ajratilgan sof rang
    n = np.clip((62-np.abs(c-np.array([4,32,98],np.float32)).max(2))/28,0,1)[...,None]  # to'q ko'k harflar
    c = c*(1-n)+INK*n
    w.stdin.write((DARK*(1-a)+c*a+.5).astype(np.uint8).tobytes())
w.stdin.close(); w.wait(); r.wait()
