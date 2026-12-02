import os
SRC=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','..','logos','MarosimGo_logo_icon.png')
import cv2,numpy as np,json
im=cv2.imread(SRC,cv2.IMREAD_UNCHANGED)
r=im[:,:,2].astype(float); a=im[:,:,3]
f=json.load(open('swfit.json')); P=lambda c,x: sum(k*x**i for i,k in enumerate(c))
up,lo=[],[]
for x in range(18,409):
    yc=(P(f['up'],x)+ (P(f['lo'],x) if x>=f['lox0'] else 463))/2
    yc=int(round(min(yc,462)))
    col=cv2.GaussianBlur(r[:,x].reshape(-1,1),(1,3),0).ravel()
    if col[yc]<105: continue
    thr=(col[yc]+60)/2
    y=yc
    while y>0 and col[y-1]>=thr: y-=1
    e_up=y-1+(col[y-1]-thr)/(col[y-1]-col[y]+1e-9)*0+0.5 if y>0 else None
    y=yc
    while y<463 and col[y+1]>=thr: y+=1
    e_lo=(y+0.5) if y<462 else None
    if e_up is not None: up.append((x,e_up))
    if e_lo is not None: lo.append((x,e_lo))
up=np.array(up); lo=np.array(lo)
def smooth(p,s=3):
    k=np.exp(-0.5*(np.arange(-3*s,3*s+1)/s)**2); k/=k.sum()
    y=np.convolve(np.pad(p[:,1],3*s,mode='edge'),k,'valid'); return np.c_[p[:,0],y]
up=smooth(up); lo=smooth(lo)
T=np.array(f['T'])
json.dump({'up':up.tolist(),'lo':lo.tolist(),'T':T.tolist()},open('swpts.json','w'))
