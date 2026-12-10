import json,numpy as np
from PIL import Image
from scipy import ndimage as ndi
from skimage.segmentation import watershed
from skimage.morphology import binary_erosion, disk
SHEETS={"fire-mage":("불.png",6,1),"katana-warrior":("카타나.png",6,1),"wind-mage":("바람.png",3,2),"dark-witch":("암흑.png",3,2),"ice-mage":("열음.png",3,2),"shield-knight":("검방.png",3,2),"dagger-rogue":("단검.png",3,2),"mace-warrior":("메이스.png",3,2)}
SAINT=["file_0000000003ec8211864e0a84952dfb67.png","file_00000000196c82098cc939c8569e7b26.png","file_000000007ad482098aaf0067147900ac.png","file_000000009c9c82119599e0dcf35130aa.png","file_00000000a308820988244ef2a450a396.png","file_00000000b94c8209809254c4b06d55ba.png","file_00000000c6708211891b3ec50e7e7251.png","file_00000000f35c820998f1e4bed33db1eb.png"]
LIGHT=["file_000000000534820b92884e4aa9b8e3f1.png","file_0000000007dc8212973fff4d248fdebe.png","file_0000000028c4820bb1bbc9be41be13fe.png","file_0000000043408212b23cd8691ebdd709.png","file_00000000a278820bbf3cb6adf04aed05.png","file_00000000e27c8211a644ab42603710ac.png"]
def clean_alpha(a):  # same cutoff as the old normalizer: drop the faint sheet glow
    a=a.astype(np.int32); return np.where(a<=92,0,np.minimum(255,(a-92)*2)).astype(np.uint8)
out={}
for job,(fn,cols,rows) in SHEETS.items():
    im=np.array(Image.open(fn).convert('RGBA')); a=clean_alpha(im[:,:,3]); H,W=a.shape
    cw,ch=W/cols,H/rows; mask=a>20
    markers=np.zeros(a.shape,np.int32)
    core=binary_erosion(mask,disk(6))
    for r in range(rows):
        for c in range(cols):
            x0,x1=int(c*cw+cw*0.30),int(c*cw+cw*0.70); y0,y1=int(r*ch+ch*0.15),int(r*ch+ch*0.92)
            m=np.zeros_like(mask); m[y0:y1,x0:x1]=core[y0:y1,x0:x1]
            # keep the largest blob in the core window as the seed
            lab,n=ndi.label(m)
            if n: 
                sizes=ndi.sum(m,lab,range(1,n+1)); markers[lab==(1+int(np.argmax(sizes)))]=r*cols+c+1
    dist=ndi.distance_transform_edt(mask)
    seg=watershed(-dist,markers,mask=mask)
    # pieces not reached (separate islands): give to the nearest figure
    left=mask&(seg==0)
    if left.any():
        _,(iy,ix)=ndi.distance_transform_edt(seg==0,return_indices=True)
        seg[left]=seg[iy[left],ix[left]]
    for k in range(rows*cols):
        sel=seg==k+1; fr=im.copy(); fr[:,:,3]=np.where(sel,a,0)
        ys,xs=np.where(fr[:,:,3]>20)
        x0,x1,y0,y1=xs.min(),xs.max()+1,ys.min(),ys.max()+1
        Image.fromarray(fr[y0:y1,x0:x1]).save(f'/home/claude/chars/src-{job}-{k+1}.png')
        out[f'{job}-{k+1}']=dict(off=[int(x0),int(y0)],cell=[cw,ch],col=k%cols,row=k//cols,src=fn)
for job,folder,files,order in (("saint","성녀",SAINT,(2,3,4,0,6,7)),("lightning-mage","전기",LIGHT,(1,5,4,0,2,3))):
    for k,idx in enumerate(order):
        im=np.array(Image.open(f'{folder}/{files[idx]}').convert('RGBA')); a=clean_alpha(im[:,:,3])
        # keep the main figure plus nearby bits
        lab,n=ndi.label(a>20); sizes=ndi.sum(a>20,lab,range(1,n+1)); main=1+int(np.argmax(sizes))
        d=ndi.distance_transform_edt(lab!=main); keep=np.zeros_like(a,bool)
        for i in range(1,n+1):
            if i==main or d[lab==i].min()<60: keep|=lab==i
        im[:,:,3]=np.where(keep,a,0); ys,xs=np.where(im[:,:,3]>20)
        x0,x1,y0,y1=xs.min(),xs.max()+1,ys.min(),ys.max()+1
        Image.fromarray(im[y0:y1,x0:x1]).save(f'/home/claude/chars/src-{job}-{k+1}.png')
        h,w=a.shape
        out[f'{job}-{k+1}']=dict(off=[int(x0),int(y0)],cell=[w,h],col=0,row=0,src=files[idx])
json.dump(out,open('/home/claude/chars/split.json','w'),indent=1)
print(len(out))
