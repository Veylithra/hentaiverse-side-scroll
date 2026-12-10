import json,io,base64,numpy as np
from PIL import Image,ImageDraw
sp=json.load(open('split.json')); pel=json.load(open('pelvis.json'))
S={'fire-mage': 0.6976, 'wind-mage': 0.6729, 'dark-witch': 0.7094, 'ice-mage': 0.5783, 'shield-knight': 0.6013, 'katana-warrior': 0.6935, 'dagger-rogue': 0.5714, 'mace-warrior': 0.5625, 'saint': 0.2912, 'lightning-mage': 0.2161}
crown={"fire-mage":76,"lightning-mage":135,"wind-mage":104,"dark-witch":109,"ice-mage":133,"saint":82,"shield-knight":110,"katana-warrior":36,"dagger-rogue":150,"mace-warrior":130}
ankle={"fire-mage":413,"lightning-mage":370,"wind-mage":395,"dark-witch":390,"ice-mage":370,"saint":410,"shield-knight":367,"katana-warrior":407,"dagger-rogue":362,"mace-warrior":375}
order=["fire-mage","lightning-mage","wind-mage","dark-witch","ice-mage","saint","shield-knight","katana-warrior","dagger-rogue","mace-warrior"]
BODY=400  # 머리 꼭대기~발목 목표 높이(px)
items={}
CORR={'ice-mage-6':-40,'shield-knight-6':-30,'katana-warrior-6':-20,'dagger-rogue-5':-30,'dagger-rogue-6':-50,'mace-warrior-5':-30,'mace-warrior-6':-50,'mace-warrior-4':30,'dark-witch-4':15}
for j in order:
    Hsrc=(ankle[j]-crown[j])/S[j]; k=BODY/Hsrc
    for f in range(1,7):
        key=f'{j}-{f}'; m=sp[key]; im=Image.open(f'src-{key}.png')
        cw=m['cell'][0]; cx=pel[j][f-1]
        sheet_x=m['col']*cw+(cx-150)/S[j]+cw/2
        px=(sheet_x-m['off'][0])*k
        im=im.resize((max(1,round(im.width*k)),max(1,round(im.height*k))),Image.LANCZOS)
        items[key]=(im,px+CORR.get(key,0))
half=max(max(px,im.width-px) for im,px in items.values()); CW=int(np.ceil(half))*2+8
CH=max(im.height for im,_ in items.values())+8
print('canvas',CW,CH)
pack={}
for key,(im,px) in items.items():
    c=Image.new('RGBA',(CW,CH),(0,0,0,0))
    a=np.array(im)[:,:,3]; bottom=int(np.where(a.any(1))[0].max())   # 그림의 최하단 픽셀
    c.paste(im,(round(CW/2-px),CH-1-bottom),im)
    c.save(f'final/{key}.webp',quality=92,method=4)
    buf=io.BytesIO(); c.save(buf,'WEBP',quality=92,method=4)
    pack.setdefault(key.rsplit('-',1)[0],[]).append('data:image/webp;base64,'+base64.b64encode(buf.getvalue()).decode())
json.dump(pack,open('final/subculture.json','w'))
json.dump({j:1.0 for j in order},open('final/subculture-sizes.json','w'),indent=2)
json.dump({"canvas":[CW,CH],"body_height_px":BODY,"pelvis_x":CW//2,"floor":"lowest pixel on bottom row","jobs":{j:{"body_src_px":round((ankle[j]-crown[j])/S[j],1),"scale":round(BODY/((ankle[j]-crown[j])/S[j]),4)} for j in order}},open('final/normalization.json','w'),indent=1)
# previews
sc=0.42; tw=int(CW*sc); th=int(CH*sc)
G=Image.new('RGB',(6*tw,10*(th+16)),(235,240,235));d=ImageDraw.Draw(G)
for r,j in enumerate(order):
    for f in range(6):
        im=Image.open(f'final/{j}-{f+1}.webp').resize((tw,th)); x,y=f*tw,r*(th+16)
        G.paste(im,(x,y),im); d.line([(x+tw//2,y),(x+tw//2,y+th)],fill=(120,170,255)); d.line([(x,y+th-1),(x+tw,y+th-1)],fill=(0,170,0)); d.rectangle([x,y,x+tw-1,y+th-1],outline=(210,120,120))
        d.text((x+3,y+th+2),f'{j} {f+1}',fill=(0,0,0))
G.save('final/preview-all.png')
sc=0.5; P=Image.new('RGB',(10*int(CW*0.32),int(CH*sc)+40),'white');d=ImageDraw.Draw(P)
for i,j in enumerate(order):
    im=Image.open(f'final/{j}-1.webp'); im=im.resize((int(CW*sc),int(CH*sc)))
    x=i*int(CW*0.32)-int(CW*sc*0.34); P.paste(im,(x,0),im); d.text((i*int(CW*0.32)+10,int(CH*sc)+8),j,fill=(0,0,0))
P.save('final/preview-idle.png')
