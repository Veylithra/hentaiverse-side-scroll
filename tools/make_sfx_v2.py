# v2 효과음: Gemini와 상의한 설계(고음 4~6kHz 위 깎기, 잔향 없음, 짧게 끊기)대로 합성
import numpy as np, wave, json, os
SR = 44100
OUT = '/home/claude/work/hentaiverse-side-scroll/assets/sounds/v2'
rng = np.random.default_rng(7)
def T(d): return np.arange(int(SR * d)) / SR
def env(t, a, d): return np.where(t < a, t / max(a, 1e-6), np.exp(-(t - a) / d))
def sweep(t, f0, f1, k):  # 지수 피치 하강
    f = f1 + (f0 - f1) * np.exp(-t * k); return np.sin(2 * np.pi * np.cumsum(f) / SR)
def tri(t, f): ph = (np.cumsum(np.broadcast_to(f, t.shape)) / SR) % 1; return 4 * np.abs(ph - .5) - 1
def noise(n): return rng.standard_normal(n)
def lp(x, fc):  # 1차 로우패스 2번(12dB/oct)
    a = np.exp(-2 * np.pi * fc / SR)
    for _ in range(2):
        y = np.zeros_like(x); s = 0.
        for i, v in enumerate(x): s = (1 - a) * v + a * s; y[i] = s
        x = y
    return x
def hp(x, fc): return x - lp(x, fc)
def bp_sweep(x, fcs):  # 시간에 따라 중심이 움직이는 대역 통과(간단 상태변수 필터)
    y = np.zeros_like(x); low = band = 0.; q = .7
    for i, v in enumerate(x):
        f = 2 * np.sin(np.pi * fcs[i] / SR); high = v - low - q * band; band += f * high; low += f * band; y[i] = band
    return y
def pink(n): w = noise(n); return lp(w, 1800) * 2 + w * .15
def place(base, x, at):
    i = int(at * SR); base[i:i + len(x)] += x[:len(base) - i]; return base
def fin(x, cut=5000, gain=.8, fade=.004):
    x = lp(x, cut); n = int(fade * SR); x[-n:] *= np.linspace(1, 0, n)
    p = np.max(np.abs(x)) or 1; return np.tanh(x / p * 1.3) / np.tanh(1.3) * gain
def marimba(t, f, at, dur=.22, vol=.5):
    y = np.zeros_like(t); m = t >= at; tt = t[m] - at
    y[m] = (np.sin(2*np.pi*f*tt) + .35*np.sin(2*np.pi*f*4*tt)*np.exp(-tt*40)) * env(tt, .002, dur/4) * vol; return y
S = {}
# ── 타격 ──
t = T(.15); S['hit'] = fin(tri(t, 80 + 170*np.exp(-t*40)) * env(t, .002, .03) + lp(noise(len(t)), 2500) * env(t, .0005, .008) * .6, 4500, .75)
t = T(.25); k = lp(noise(len(t)), 1500); S['hitHeavy'] = fin(np.sin(2*np.pi*np.cumsum(45 + 135*np.exp(-t*25))/SR) * env(t, .002, .07) * 1.2 + bp_sweep(noise(len(t)), np.full(len(t), 800.)) * env(t, .0005, .012) * 1.5 + k * env(t, .0005, .01) * .4, 4000, .85)
t = T(.32); S['crit'] = fin(np.sin(2*np.pi*np.cumsum(45 + 135*np.exp(-t*25))/SR) * env(t, .002, .06) + marimba(t, 523.3, .03, .25, .45) + marimba(t, 659.3, .06, .25, .4) + marimba(t, 784, .09, .25, .38), 5500, .8)
# ── 속성 타격 ──
t = T(.25); S['fire'] = fin(bp_sweep(pink(len(t)), 300 + 900*np.exp(-t*12)) * env(t, .004, .09) * 2 + np.sin(2*np.pi*np.cumsum(60 + 80*np.exp(-t*20))/SR) * env(t, .002, .06) * .8, 3500, .75)
t = T(.25); crack = sum(place(np.zeros(len(t)), bp_sweep(noise(int(.02*SR)), np.full(int(.02*SR), 1400. + 300*k_)) * np.exp(-np.arange(int(.02*SR))/SR/.006), .01 + .03*k_) for k_ in range(4))
S['cold'] = fin(crack * 1.4 + np.sin(2*np.pi*np.cumsum(90 + 120*np.exp(-t*30))/SR) * env(t, .002, .04) * .7, 3300, .72)
t = T(.25); buzz = np.sign(np.sin(2*np.pi*np.cumsum(70 + 40*rng.random(len(t)))/SR)) * (rng.random(len(t)) < .55)
S['elec'] = fin(lp(buzz.astype(float), 2200) * env(t, .002, .06) + bp_sweep(noise(len(t)), np.full(len(t), 1600.)) * env(t, .001, .03) * .8, 4000, .7)
t = T(.25); S['wind'] = fin(bp_sweep(noise(len(t)), 500 + 1100*np.sin(np.pi*np.minimum(1, t/.25))) * np.sin(np.pi*np.minimum(1, t/.25))**1.5 * 2, 3500, .65)
t = T(.3); harp = sum(np.sin(2*np.pi*f*t) * env(t, .003, .09) * v for f, v in [(880, .5), (1318.5, .3), (1760, .12)])
S['holy'] = fin(harp + marimba(t, 1760, .0, .2, .18) + np.sin(2*np.pi*np.cumsum(70 + 60*np.exp(-t*30))/SR) * env(t, .002, .04) * .5, 5500, .7)
t = T(.28); pizz = np.sin(2*np.pi*98*t) * env(t, .003, .07) + .4*np.sin(2*np.pi*196*t) * env(t, .003, .04)
S['dark'] = fin(pizz + np.sin(2*np.pi*np.cumsum(40 + 60*np.exp(-t*20))/SR) * env(t, .002, .08) * .9, 2500, .78)
# ── 시전(0.4초): 점점 차오르다 짧게 끝 ──
def swell(t, length=.4): return np.sin(np.pi*np.minimum(1, t/length))**1.2
t = T(.4); S['castFire'] = fin(bp_sweep(pink(len(t)), 250 + 600*t/.4) * swell(t) * 2.2 + .25*np.sin(2*np.pi*164.8*t)*swell(t), 3500, .6)
t = T(.4); fr = sum(bp_sweep(noise(len(t)), np.full(len(t), f)) for f in (1800., 2600.)) * (rng.random(len(t)) < .25)
S['castCold'] = fin(fr * swell(t) * 1.6 + .3*np.sin(2*np.pi*440*t)*swell(t), 3000, .55)
t = T(.4); S['castElec'] = fin(np.sin(2*np.pi*np.cumsum(90 + 140*t/.4)/SR) * swell(t) * (0.7 + .3*np.sign(np.sin(2*np.pi*31*t))) + bp_sweep(noise(len(t)), np.full(len(t), 1200.)) * swell(t) * (rng.random(len(t)) < .1) * .8, 3800, .55)
t = T(.4); S['castWind'] = fin(bp_sweep(noise(len(t)), 300 + 900*np.sin(np.pi*np.minimum(1, t/.4))) * swell(t) * 2.2, 3200, .55)
t = T(.45); organ = sum(np.sin(2*np.pi*f*t) * v for f, v in [(261.6, .5), (329.6, .35), (392, .35), (523.3, .2)])
S['castHoly'] = fin(organ * swell(t, .45), 3800, .55)
t = T(.45); pad = sum(np.sin(2*np.pi*f*t + .3*np.sin(2*np.pi*.7*t)) * v for f, v in [(73.4, .6), (110, .35), (146.8, .2)])
S['castDark'] = fin(pad * swell(t, .45) * (1 + .2*np.sin(2*np.pi*5*t)), 1800, .62)
t = T(.3); stac = sum(np.sin(2*np.pi*f*(t-at)) * env(np.maximum(0, t-at), .003, .04) * (t >= at) * .5 for f, at in [(392, 0), (523.3, .07), (659.3, .14)])
S['castPhys'] = fin(stac + bp_sweep(noise(len(t)), 600 + 800*t/.3) * swell(t, .3) * .6, 4000, .6)
# ── 휘두름·피격·쓰러짐 ──
t = T(.2); S['swing'] = fin(bp_sweep(pink(len(t)), 600 + 800*np.sin(np.pi*np.minimum(1, t/.18)) - 200*t/.2) * np.where(t < .05, t/.05, np.exp(-(t-.05)/.05)) * 2.5, 3500, .6)
t = T(.25); S['monsterSwing'] = fin(bp_sweep(pink(len(t)), 150 + 250*np.sin(np.pi*np.minimum(1, t/.25))) * np.sin(np.pi*np.minimum(1, t/.25)) * 3, 1500, .6)
t = T(.2); S['monsterHit'] = fin(np.sin(2*np.pi*np.cumsum(60 + 80*np.exp(-t*30))/SR) * env(t, .002, .05) * 1.2 + lp(noise(len(t)), 500) * env(t, .0005, .015) * 1.2, 900, .85)
t = T(.3); S['thud'] = fin(np.sin(2*np.pi*np.cumsum(50 + 70*np.exp(-t*18))/SR) * env(t, .003, .09) + lp(noise(len(t)), 700) * env(t, .002, .03) * .8, 1200, .8)
t = T(.45); S['kill'] = fin(sum(np.sin(2*np.pi*f*np.maximum(0, t-at)) * env(np.maximum(0, t-at), .01, .12) * (t >= at) * .5 * (1 + .1*np.sin(2*np.pi*5*t)) for f, at in [(784, 0), (587.3, .13)]), 3500, .6)
# 라운드 시작: 플루트+피치카토 4음 팡파르
t = T(1.6); fl = np.zeros(len(t))
for f, at, d in [(523.3, 0, .18), (659.3, .2, .18), (784, .4, .18), (1046.5, .6, .7)]:
    m = (t >= at); tt = t[m] - at; fl[m] += (np.sin(2*np.pi*f*tt) + .15*np.sin(2*np.pi*2*f*tt)) * np.minimum(1, tt/.03) * np.exp(-np.maximum(0, tt-d)/.12) * .45
    fl[m] += np.sin(2*np.pi*f/2*tt) * env(tt, .003, .06) * .3
S['round'] = fin(fl, 5000, .55)
t = T(.3); S['potion'] = fin(sum(np.sin(2*np.pi*np.cumsum(700 + 500*np.minimum(1, (t-at).clip(0)/.03))/SR) * env(np.maximum(0, t-at), .002, .025) * (t >= at) for at in (0, .08, .15)), 3500, .55)
t = T(.3); S['scroll'] = fin(bp_sweep(noise(len(t)), np.full(len(t), 2200.)) * (rng.random(len(t)) < .35) * swell(t, .3) * 1.5 + bp_sweep(noise(len(t)), np.full(len(t), 900.)) * swell(t, .3) * .5, 3200, .45)
t = T(.15); S['gem'] = fin(np.sin(2*np.pi*1568*t) * env(t, .002, .04) + .3*np.sin(2*np.pi*3136*t) * env(t, .002, .015), 5500, .45)
for k, x in S.items():
    a = (np.clip(x, -1, 1) * 32767).astype(np.int16)
    with wave.open(f'{OUT}/{k}.wav', 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(a.tobytes())
json.dump({"label": "v2 Gemini 설계", "note": "Gemini와 상의한 사운드 설계(고음 억제·잔향 없음·짧게)로 만든 묶음. Gemini에서 만든 실제 소리 파일이 생기면 같은 이름으로 바꿔 넣으면 됩니다.", "volume": {}}, open(f'{OUT}/pack.json', 'w'), ensure_ascii=False, indent=2)
print(len(S), sum(os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT)) // 1024, 'KB')
