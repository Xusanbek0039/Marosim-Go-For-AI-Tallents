import os
SRC=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','..','logos','MarosimGo_logo_icon.png')
"""MarosimGo MG logo -> crisp layered SVG.
Edges are vector paths (traced from the PNG alpha with corner-preserving smoothing; the swoosh is two fitted
curves). Colours come from the original PNG, bled outward so no background/halo colour reaches any edge.
The source PNG's half-transparent smear at the swoosh tip and the hairline gap along it are replaced by
a clean solid wedge."""
import cv2, numpy as np, base64, json

im=cv2.imread(SRC,cv2.IMREAD_UNCHANGED); H,W=im.shape[:2]
bgr=im[:,:,:3].astype(np.float32); A=im[:,:,3].astype(np.float32)/255; r=bgr[:,:,2]
S=6
def fmt(v): return ('%.2f'%v).rstrip('0').rstrip('.')
def catmull(pts,closed=True):
    n=len(pts); d='M%s %s'%(fmt(pts[0][0]),fmt(pts[0][1]))
    rng=range(n) if closed else range(n-1)
    for i in rng:
        p0=pts[i-1] if (closed or i>0) else pts[i]; p1=pts[i]; p2=pts[(i+1)%n]
        p3=pts[(i+2)%n] if (closed or i+2<n) else p2
        L=np.linalg.norm(p2-p1); t1=(p2-p0)/6; t2=(p3-p1)/6
        cap=lambda t: t*min(1,0.4*L/(np.linalg.norm(t)+1e-9))  # no overshoot at sharp corners
        c1=p1+cap(t1); c2=p2-cap(t2)
        d+='C%s %s %s %s %s %s'%(fmt(c1[0]),fmt(c1[1]),fmt(c2[0]),fmt(c2[1]),fmt(p2[0]),fmt(p2[1]))
    return d+('Z' if closed else '')
def trace_up(m, eps=1.0, sig=0.9):
    """m: binary mask at S-scale. Returns path in source units."""
    cs,_=cv2.findContours(m.astype(np.uint8),cv2.RETR_CCOMP,cv2.CHAIN_APPROX_NONE); d=''
    for c in cs:
        if cv2.contourArea(c)<S*S*40: continue  # drops specks and pin-holes
        p=c.reshape(-1,2).astype(np.float64); n=len(p)
        s=S*sig; k=int(s*3); ws=np.exp(-0.5*(np.arange(-k,k+1)/s)**2); ws/=ws.sum()
        sm=(p[(np.arange(n)[:,None]+np.arange(-k,k+1)[None,:])%n]*ws[None,:,None]).sum(1)
        q=int(S*2.5); v1=p-p[(np.arange(n)-q)%n]; v2=p[(np.arange(n)+q)%n]-p
        cosang=(v1*v2).sum(1)/(np.linalg.norm(v1,axis=1)*np.linalg.norm(v2,axis=1)+1e-9)
        corner=np.clip((0.55-cosang)/0.5,0,1); corner=np.maximum.reduce([np.roll(corner,i) for i in range(-q,q+1)])
        p=sm*(1-corner[:,None])+p*corner[:,None]
        ap=cv2.approxPolyDP(p.astype(np.float32).reshape(-1,1,2),eps,True).reshape(-1,2).astype(np.float64)
        d+=catmull((ap+0.5)/S)
    return d
upS=lambda soft: cv2.resize(soft.astype(np.float32),(W*S,H*S),interpolation=cv2.INTER_CUBIC)>=0.5
grow=lambda m,k: cv2.dilate(m.astype(np.uint8),np.ones((k,k),np.uint8))>0

# ---- components
n,lab,st,_=cv2.connectedComponentsWithStats((A>0.5).astype(np.uint8))
order=sorted(range(1,n),key=lambda i:-st[i][4]); bodyL=order[0]
names={}
for i in order[1:]:
    x,y,w,h,ar=st[i]
    names[i]='star' if w==100 else (('arcL' if x<290 else 'arcR') if w>100 else ('starL' if x<290 else 'starR'))
# ---- swoosh: fit curves to measured edges (sw2.py output)
pts=json.load(open('swpts.json')); T=np.array(pts['T'])
def fit(p,deg):
    p=np.array(p); X=np.r_[p[:,0],T[0]]; Y=np.r_[p[:,1],T[1]]; w=np.r_[np.ones(len(p)),80]
    f=np.polynomial.Polynomial.fit(X,Y,deg,w=w); print('fit resid max %.2f'%np.abs(f(p[:,0])-p[:,1]).max()); return f
fu=fit(pts['up'],7); fl=fit([p for p in pts['lo'] if p[1]<452],7)
xu=np.r_[np.linspace(0,T[0],90)]; lo0=np.array(pts['lo']); lo0=lo0[lo0[:,1]<452]; xl=np.linspace(T[0],lo0[0,0],70)
upper=np.c_[xu,fu(xu)]; lower=np.c_[xl,np.minimum(fl(xl),H+6)]
poly=np.r_[upper,lower,[[lower[-1,0]-2,H+8],[0,H+8]]]
swS=np.zeros((H*S,W*S),np.uint8); cv2.fillPoly(swS,[(poly*S).astype(np.int32)],1,lineType=cv2.LINE_8)
swoosh_path='M'+' '.join('%s %s'%(fmt(x),fmt(y)) for x,y in [upper[0]])+catmull(upper,False)[len('M%s %s'%(fmt(upper[0][0]),fmt(upper[0][1]))):]
swoosh_path+='L%s %s'%(fmt(lower[0][0]),fmt(lower[0][1]))+catmull(lower,False)[len('M%s %s'%(fmt(lower[0][0]),fmt(lower[0][1]))):]
swoosh_path+='L%s %s L0 %s Z'%(fmt(lower[-1,0]-2),fmt(H+8),fmt(H+8))
# ---- body = alpha silhouette  U  swoosh wedge (right of x=60, so the left end keeps the PNG's own rounded edge)
bodyS=upS(A*grow(lab==bodyL,5))
wedge=cv2.dilate(swS,np.ones((S,S),np.uint8)).astype(bool); wedge[:,:60*S]=False
bodyS|=wedge&(np.arange(H*S)[:,None]<H*S)
el=lambda k: cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(k,k))
bodyS=cv2.morphologyEx(bodyS.astype(np.uint8),cv2.MORPH_CLOSE,el(int(S*2.4)|1))
bodyS=cv2.morphologyEx(bodyS,cv2.MORPH_OPEN,el(int(S*1.3)|1))>0
parts={names[i]:trace_up(upS(A*grow(lab==i,5))) for i in order[1:]}
parts['body']=trace_up(bodyS)
# ---- fills
def bleed(core):
    out=bgr*core[...,None]; acc=core.astype(np.float32); k=np.ones((3,3),np.float32)
    for _ in range(2000):
        s=cv2.filter2D(out,-1,k,borderType=cv2.BORDER_REPLICATE); c=cv2.filter2D(acc,-1,k,borderType=cv2.BORDER_REPLICATE)
        new=(c>0)&(acc==0); out[new]=s[new]/c[new][:,None]; acc[new]=1
        if acc.all(): break
    return np.clip(out,0,255).astype(np.uint8)
sw=cv2.resize(swS,(W,H),interpolation=cv2.INTER_AREA)>0.99
swin=cv2.erode(sw.astype(np.uint8),np.ones((5,5),np.uint8))>0
main=bleed((im[:,:,3]>247)&~grow(sw,5))
swimg=bleed(swin&(im[:,:,3]>250)&(r>105))
b64=lambda img: base64.b64encode(cv2.imencode('.webp',img,[cv2.IMWRITE_WEBP_QUALITY,90])[1]).decode()
json.dump({'W':W,'H':H,'parts':parts,'swoosh':swoosh_path,'main':b64(main),'sw':b64(swimg)},open('logo2.json','w'))
print({k:len(v) for k,v in parts.items()}, len(swoosh_path))

# ---- draw order: the per-pixel "progress map" of the original loading template (Loading/MG logo loading
# animatsiyasi.html). The swoosh starts at its tip by the G, runs down and up the M, then the G is written,
# ending with its bar; stars and arcs come last. The map is 725x580 (the logo at 1.25x, no offset).
import re
TPL=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','..','Loading','MG logo loading animatsiyasi.html')
tpl=open(TPL,encoding='utf-8').read()
def tpl_img(name):
    b=re.search(name+r'="data:image/png;base64,([A-Za-z0-9+/=]+)"',tpl).group(1)
    return cv2.imdecode(np.frombuffer(base64.b64decode(b),np.uint8),cv2.IMREAD_UNCHANGED)
PG=tpl_img('PROG'); LG=tpl_img('LOGO')
prog=(PG[:,:,2].astype(np.float64)*256+PG[:,:,1])/65535
valid=LG[:,:,3]>200
PW,PH=prog.shape[1],prog.shape[0]
up=lambda m: cv2.resize(m.astype(np.uint8),(PW,PH),interpolation=cv2.INTER_NEAREST)>0
in_sw=up(sw)  # the fitted swoosh (incl. the cleaned tip wedge)
def fill(values, known):
    """Spread known values into unknown pixels (average of already-known neighbours, ring by ring)."""
    out=np.where(known,values,0.0); acc=known.astype(np.float64); k=np.ones((3,3))
    for _ in range(3000):
        s=cv2.filter2D(out,-1,k,borderType=cv2.BORDER_REPLICATE); c=cv2.filter2D(acc,-1,k,borderType=cv2.BORDER_REPLICATE)
        new=(c>0)&(acc==0)
        if not new.any(): break
        out[new]=s[new]/c[new]; acc[new]=1
    return out
# swoosh pixels take their time only from the swoosh, everything else only from the rest, so the
# boundary between them stays sharp in time too
p_sw=fill(prog, valid&in_sw&(LG[:,:,2]>150))
p_rest=fill(prog, valid&~cv2.dilate(in_sw.astype(np.uint8),np.ones((5,5),np.uint8)).astype(bool))
p=np.where(in_sw,p_sw,p_rest)
p=p/p[up(bodyS[::S,::S]|sw)].max()
p8=np.clip(np.round(p*255),0,255).astype(np.uint8)
ok,png=cv2.imencode('.png',p8,[cv2.IMWRITE_PNG_COMPRESSION,9])
d=json.load(open('logo2.json')); d['prog']=base64.b64encode(png.tobytes()).decode(); d['progSize']=[PW,PH]
json.dump(d,open('logo2.json','w'))
print('progress map',PW,'x',PH,len(d['prog']),'b64 chars')
