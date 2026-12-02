import os
SRC=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','..','logos','MarosimGo_logo_icon.png')
import cv2,numpy as np,json
im=cv2.imread(SRC,cv2.IMREAD_UNCHANGED)
r=im[:,:,2].astype(float); a=im[:,:,3]
n,lab,st,_=cv2.connectedComponentsWithStats((a>128).astype(np.uint8)); body=lab==np.argmax(st[1:,4])+1
core=((r>110)&(a>250)&body).astype(np.uint8)
core=cv2.morphologyEx(core,cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
nn,ll,ss,_=cv2.connectedComponentsWithStats(core); big=ll==np.argmax(ss[1:,4])+1
# sub-pixel edges per column from the red channel profile (light swoosh vs darker blue)
up,lo=[],[]
for x in range(18,336):
    ys=np.where(big[:,x])[0]
    if not len(ys): continue
    y0,y1=ys.min(),ys.max()
    col=r[:,x]
    def edge(yin,step):
        y=yin
        while 0<y+step<463 and col[y+step]>col[yin]*0.5+40*0: y+=step
        return y
    # threshold-crossing at midpoint between swoosh value and neighbour value
    def sub(yin,step):
        v_in=col[yin]; y=yin
        for k in range(1,12):
            yy=yin+step*k
            if yy<0 or yy>463: return None
            if col[yy]<(v_in+70)/2 or a[yy,x]<128:
                return yy-step*0.5
        return None
    e=sub(y0,-1)
    if e is not None: up.append((x,e))
    if y1<462:
        e=sub(y1,1)
        if e is not None: lo.append((x,e))
up=np.array(up); lo=np.array(lo)
T=np.array([409.5,239.2])
def fit(pts,deg=5):
    X=np.r_[pts[:,0],[T[0]]*1]; Y=np.r_[pts[:,1],[T[1]]]; w=np.r_[np.ones(len(pts)),[60]]
    return np.polynomial.Polynomial.fit(X,Y,deg,w=w)
fu=fit(up); fl=fit(lo)
print('upper resid',np.abs(fu(up[:,0])-up[:,1]).max(),'lower resid',np.abs(fl(lo[:,0])-lo[:,1]).max(), 'lo range',lo[0],lo[-1],'up range',up[0])
json.dump({'up':fu.convert().coef.tolist(),'lo':fl.convert().coef.tolist(),'upx0':float(up[0,0]),'lox0':float(lo[0,0]),'T':T.tolist()},open('swfit.json','w'))
