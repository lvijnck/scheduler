"""The house of the JJ Dakwerken scroll story, in one continuous shot. Renders the frames with Blender Cycles.

  pip install bpy numpy pillow                              (bpy 5.3 needs Python 3.13)
  python tools/fetch_assets.py assets3d                     plants, sky and wood (CC0)
  python tools/roof_model.py --view wide --frames 0,30      quick test
  python tools/roof_model.py --view wide --out render/wide  all frames as transparent PNG; also --view tall
  python tools/bake_frames.py                               PNG -> public/roof

The timeline runs from t = -24 to 104 over FRAMES frames. Until t = 0 the camera rises from the garden (the hero of the
page) to the model; then the house opens and is built up layer by layer. Frames in which the garden fades out are
rendered twice, with and without it, and bake_frames.py blends them.
Useful places: M.update(...) = materials, garden() = surroundings, pose(t) = which layer moves when, camera(t) = path.
"""
import argparse, os
ap=argparse.ArgumentParser(); ap.add_argument('--view',choices=('wide','tall'),default='wide'); ap.add_argument('--frames',default='all'); ap.add_argument('--scale',type=float,default=1); ap.add_argument('--samples',type=int,default=48); ap.add_argument('--out',default='render'); ap.add_argument('--assets',default='assets3d'); ap.add_argument('--gpu',action='store_true')
ARGS=ap.parse_args()
FRAMES=120; T0,T1=-24,104; GARDEN=(-17,-3)  # the garden fades out between these times
SIZE=dict(wide=(1600,900),tall=(720,1280))[ARGS.view]

# ===================== helpers: materials and mesh building =====================
import bpy, bmesh, math, random, sys
import numpy as np
from mathutils import Vector, Matrix
CFG=dict(b1='#857c72',b2='#544d46',mortar='#8b8378',bw=.44,bh=.052,roofc='#2f3238',wood='#5c3f2b',tilew=.26,tilee=.33,rough=1.0,sun_el=15,sun_rot=214,sun_i=.55,sky=.16,annex=True,glow=.07)
CFG.update(globals().get('OPT',{}))
random.seed(4); rng=np.random.default_rng(4)
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene; C=S.collection

# ---------- materials ----------
def lin(h):
    h=h.lstrip('#'); c=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    return tuple((x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4) for x in c)+(1,)
def mat(name,col,rough=.6,metal=0,var=0,noise=0,nscale=4,bump=0,bscale=30,spec=.5):
    m=bpy.data.materials.new(name); m.use_nodes=True; n=m.node_tree.nodes; l=m.node_tree.links
    b=n['Principled BSDF']; b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    if 'Specular IOR Level' in b.inputs: b.inputs['Specular IOR Level'].default_value=spec
    b.inputs['Base Color'].default_value=lin(col)
    if var or noise:
        hsv=n.new('ShaderNodeHueSaturation'); hsv.inputs['Color'].default_value=lin(col)
        add=n.new('ShaderNodeMath'); add.operation='ADD'; add.inputs[0].default_value=1; add.inputs[1].default_value=0
        val=add.outputs[0]
        if var:
            a=n.new('ShaderNodeAttribute'); a.attribute_name='rnd'
            mr=n.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value=1-var; mr.inputs['To Max'].default_value=1+var
            l.new(a.outputs['Fac'],mr.inputs['Value']); val=mr.outputs[0]
        if noise:
            tc=n.new('ShaderNodeTexCoord'); no=n.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=nscale; no.inputs['Detail'].default_value=6
            l.new(tc.outputs['Object'],no.inputs['Vector'])
            mr2=n.new('ShaderNodeMapRange'); mr2.inputs['From Min'].default_value=.3; mr2.inputs['From Max'].default_value=.7; mr2.inputs['To Min'].default_value=1-noise; mr2.inputs['To Max'].default_value=1+noise
            l.new(no.outputs[0],mr2.inputs['Value'])
            mu=n.new('ShaderNodeMath'); mu.operation='MULTIPLY'; l.new(val,mu.inputs[0]); l.new(mr2.outputs[0],mu.inputs[1]); val=mu.outputs[0]
        l.new(val,hsv.inputs['Value']); l.new(hsv.outputs[0],b.inputs['Base Color'])
    if bump:
        tc=n.new('ShaderNodeTexCoord'); no=n.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=bscale; no.inputs['Detail'].default_value=8
        l.new(tc.outputs['Object'],no.inputs['Vector'])
        bu=n.new('ShaderNodeBump'); bu.inputs['Strength'].default_value=bump; bu.inputs['Distance'].default_value=.01
        l.new(no.outputs[0],bu.inputs['Height']); l.new(bu.outputs[0],b.inputs['Normal'])
    return m
def boxmap(name,color,rough,scale,sat=1,val=1,var=0):
    """A photographed material, projected from all sides."""
    m=bpy.data.materials.new(name); m.use_nodes=True; n=m.node_tree.nodes; l=m.node_tree.links; b=n['Principled BSDF']; tc=n.new('ShaderNodeTexCoord'); mp=n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=scale; l.new(tc.outputs['Object'],mp.inputs[0])
    def tex(path,data):
        t=n.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(os.path.abspath(path)); t.projection='BOX'; t.projection_blend=.1; l.new(mp.outputs[0],t.inputs[0])
        if data: t.image.colorspace_settings.name='Non-Color'
        return t.outputs[0]
    h=n.new('ShaderNodeHueSaturation'); h.inputs['Saturation'].default_value=sat; h.inputs['Value'].default_value=val; l.new(tex(color,False),h.inputs['Color']); l.new(h.outputs[0],b.inputs['Base Color']); l.new(tex(rough,True),b.inputs['Roughness']); return m
def brick(name,c1,c2,mortar):
    m=bpy.data.materials.new(name); m.use_nodes=True; n=m.node_tree.nodes; l=m.node_tree.links; b=n['Principled BSDF']
    b.inputs['Roughness'].default_value=.88
    tc=n.new('ShaderNodeTexCoord'); g=n.new('ShaderNodeNewGeometry')
    sp=n.new('ShaderNodeSeparateXYZ'); l.new(tc.outputs['Object'],sp.inputs[0])
    sn=n.new('ShaderNodeSeparateXYZ'); l.new(g.outputs['Normal'],sn.inputs[0])
    ab=n.new('ShaderNodeMath'); ab.operation='ABSOLUTE'; l.new(sn.outputs[0],ab.inputs[0])
    gt=n.new('ShaderNodeMath'); gt.operation='GREATER_THAN'; gt.inputs[1].default_value=.5; l.new(ab.outputs[0],gt.inputs[0])
    mx=n.new('ShaderNodeMix'); mx.data_type='FLOAT'; l.new(gt.outputs[0],mx.inputs[0]); l.new(sp.outputs[0],mx.inputs[2]); l.new(sp.outputs[1],mx.inputs[3])
    co=n.new('ShaderNodeCombineXYZ'); l.new(mx.outputs[0],co.inputs[0]); l.new(sp.outputs[2],co.inputs[1])
    br=n.new('ShaderNodeTexBrick'); l.new(co.outputs[0],br.inputs['Vector'])
    for k,v in dict(Scale=1,**{'Brick Width':CFG['bw'],'Row Height':CFG['bh'],'Mortar Size':.0045,'Mortar Smooth':.3,'Bias':0}).items(): br.inputs[k].default_value=v
    br.inputs['Color1'].default_value=lin(c1); br.inputs['Color2'].default_value=lin(c2); br.inputs['Mortar'].default_value=lin(mortar)
    no=n.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=2.2; no.inputs['Detail'].default_value=8; l.new(tc.outputs['Object'],no.inputs['Vector'])
    mr=n.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value=.3; mr.inputs['From Max'].default_value=.7; mr.inputs['To Min'].default_value=.72; mr.inputs['To Max'].default_value=1.2; l.new(no.outputs[0],mr.inputs['Value'])
    h=n.new('ShaderNodeHueSaturation'); l.new(br.outputs['Color'],h.inputs['Color']); l.new(mr.outputs[0],h.inputs['Value']); l.new(h.outputs[0],b.inputs['Base Color'])
    n2=n.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value=60; l.new(tc.outputs['Object'],n2.inputs['Vector'])
    iv=n.new('ShaderNodeMath'); iv.operation='MULTIPLY_ADD'; iv.inputs[1].default_value=-1; l.new(br.outputs['Fac'],iv.inputs[0])
    sc=n.new('ShaderNodeMath'); sc.operation='MULTIPLY'; sc.inputs[1].default_value=.35; l.new(n2.outputs[0],sc.inputs[0]); l.new(sc.outputs[0],iv.inputs[2])
    bu=n.new('ShaderNodeBump'); bu.inputs['Strength'].default_value=.8; bu.inputs['Distance'].default_value=.008; l.new(iv.outputs[0],bu.inputs['Height']); l.new(bu.outputs[0],b.inputs['Normal'])
    return m
M=dict(
 brick=brick('brick',CFG['b1'],CFG['b2'],CFG['mortar']),
 roof=mat('roof',CFG['roofc'],.5,0,.24,.12,1.5,.35,60),
 roofred=mat('roofred','#8c4a34',.75,0,.32,.2,2,.4,50),
 zinc=mat('zinc','#9aa1a8',.38,.85,0,.08,3,.05,20),
 dark=mat('dark','#24272e',.4,.1,0,.05,3),
 frame=mat('frame','#1e2126',.35),
 glass=mat('glass','#0c1118',.02,0,spec=1),
 wood=mat('wood',CFG['wood'],.6,0,.28,.2,3,.3,25),
 epdm=mat('epdm','#3a3c40',.8,0,0,.12,1.2,.3,14),
 stone=mat('stone','#8d9094',.75,0,.1,.1,4,.2,40),
 sill=mat('sill','#5d6167',.6,0,0,.08),
 pave=mat('pave','#9a9a98',.8,0,.1,.12,2,.2,30),
 grass=mat('grass','#364826',.95,0,.3,.25,.6),
 leaf=mat('leaf','#3f5230',.6,0,.45,0),
 hedge=mat('hedge','#2f4429',.65,0,.4,0),
 trunk=mat('trunk','#4b3b2f',.9,0,0,.2),
 white=mat('white','#e6e4df',.7),
 door=mat('door','#7d1f17',.35),
)
def noisewood(m):
    n=m.node_tree.nodes
    return m
g=bpy.data.materials.new('glass2'); g.use_nodes=True; _n=g.node_tree.nodes; _l=g.node_tree.links; _n.clear()
_o=_n.new('ShaderNodeOutputMaterial'); _t=_n.new('ShaderNodeBsdfTransparent'); _t.inputs[0].default_value=(.95,.97,.98,1); _g=_n.new('ShaderNodeBsdfGlossy'); _g.inputs['Roughness'].default_value=.0
_x=_n.new('ShaderNodeMixShader'); _lw=_n.new('ShaderNodeFresnel'); _lw.inputs[0].default_value=2.1; _gg=_n.new('ShaderNodeNewGeometry'); _mm=_n.new('ShaderNodeMath'); _mm.operation='MULTIPLY_ADD'; _mm.inputs[1].default_value=-1; _mm.inputs[2].default_value=1; _l.new(_gg.outputs['Backfacing'],_mm.inputs[0]); _m2=_n.new('ShaderNodeMath'); _m2.operation='MULTIPLY'; _l.new(_lw.outputs[0],_m2.inputs[0]); _l.new(_mm.outputs[0],_m2.inputs[1]); _l.new(_m2.outputs[0],_x.inputs[0]); _l.new(_t.outputs[0],_x.inputs[1]); _l.new(_g.outputs[0],_x.inputs[2]); _l.new(_x.outputs[0],_o.inputs[0]); M['glass2']=g
M['room']=mat('room','#3a322b',.9); _b=M['room'].node_tree.nodes['Principled BSDF']; _b.inputs['Emission Color'].default_value=(1,.72,.46,1); _b.inputs['Emission Strength'].default_value=CFG['glow']
# ---------- mesh helpers ----------
def mesh(name,v,f,m,rnd=None,smooth=False):
    me=bpy.data.meshes.new(name); me.from_pydata([tuple(map(float,p)) for p in v],[],[tuple(map(int,q)) for q in f]); me.materials.append(M[m] if isinstance(m,str) else m)
    if rnd is not None:
        a=me.attributes.new('rnd','FLOAT','FACE'); a.data.foreach_set('value',np.asarray(rnd,dtype=np.float32))
    if smooth: me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    me.update(); o=bpy.data.objects.new(name,me); C.objects.link(o); return o
BF=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
def box(x0,x1,y0,y1,z0,z1,m,bev=0,name='box'):
    v=[(x0,y0,z0),(x1,y0,z0),(x1,y1,z0),(x0,y1,z0),(x0,y0,z1),(x1,y0,z1),(x1,y1,z1),(x0,y1,z1)]
    o=mesh(name,v,BF,m)
    if bev:
        b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=2
    return o
def boxes(lst,m,rnd=None,bev=0):
    v=[];f=[];r=[]
    for i,p in enumerate(lst):
        k=len(v); v+=p; f+=[tuple(a+k for a in q) for q in BF]; r+=[rnd[i] if rnd is not None else random.random()]*6
    o=mesh('boxes',v,f,m,r)
    if bev:
        b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=1
    return o
def obox(P,u,v,n,a0,a1,b0,b1,c0,c1):
    q=lambda a,b,c:P+u*a+v*b+n*c
    return [q(a0,b0,c0),q(a1,b0,c0),q(a1,b1,c0),q(a0,b1,c0),q(a0,b0,c1),q(a1,b0,c1),q(a1,b1,c1),q(a0,b1,c1)]
def prism(pts,axis,a0,a1,m,name='prism'):
    # pts are 2D (h,z); axis is the extrusion axis
    k=len(pts); f3=(lambda h,z,a:(a,h,z)) if axis=='x' else (lambda h,z,a:(h,a,z))
    v=[f3(h,z,a0) for h,z in pts]+[f3(h,z,a1) for h,z in pts]
    f=[tuple(range(k)),tuple(range(2*k-1,k-1,-1))]+[(i,k+i,k+(i+1)%k,(i+1)%k) for i in range(k)]
    o=mesh(name,v,f,m); bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(o.data); bm.free(); return o
def cyl(p,q,r,m,seg=20,arc=None):
    p=Vector(p);q=Vector(q);d=(q-p).normalized(); up=Vector((0,0,1)) if abs(d.z)<.9 else Vector((0,1,0))
    s=d.cross(up).normalized(); t=s.cross(d).normalized(); a0,a1=arc or (0,2*math.pi)
    n=seg+1; v=[]
    for e in (p,q):
        for i in range(n):
            a=a0+(a1-a0)*i/seg; v.append(e+s*r*math.cos(a)+t*r*math.sin(a))
    f=[(i,i+1,n+i+1,n+i) for i in range(seg)]
    return mesh('cyl',v,f,m,smooth=True)
def tiles(P,u,v,n,Lu,Lv,m,w=.26,e=.33,th=.02,lift=.032,cut=None,profile=None,rough=1.0,offset=True):
    P=Vector(P);u=Vector(u).normalized();v=Vector(v).normalized();n=Vector(n).normalized(); L=[];R=[]
    V=[];F=[];Rn=[]
    for j in range(int(math.ceil(Lv/e))):
        off=(w/2 if (j%2 and offset) else 0)
        for i in range(-1,int(math.ceil(Lu/w))+1):
            a0=max(i*w+off,0); a1=min((i+1)*w+off,Lu)
            if a1-a0<.02: continue
            b0=j*e; b1=min((j+1)*e+.05,Lv+.02)
            c=P+u*((a0+a1)/2)+v*((b0+b1)/2)
            if cut and cut(c): continue
            dz=random.gauss(0,.0022)*rough; tw=random.gauss(0,.002)*rough; g=.0025; r=random.random()
            if profile:
                K=14; k=len(V)
                for (b,h) in ((b0,lift+dz),(b1,dz)):
                    for s in range(K+1):
                        t=s/K; V.append(P+u*(a0+(a1-a0)*t)+v*b+n*(h+profile(t)))
                for s in range(K+1): V.append(P+u*(a0+(a1-a0)*s/K)+v*b0+n*(lift+dz+profile(s/K)-th))
                for s in range(K):
                    F.append((k+s,k+s+1,k+K+1+s+1,k+K+1+s)); F.append((k+2*K+2+s,k+2*K+2+s+1,k+s+1,k+s)); Rn+=[r,r]
                continue
            q=lambda a,b,c_:P+u*a+v*b+n*c_
            pts=[q(a0+g,b0,lift-th+dz-tw),q(a1-g,b0,lift-th+dz+tw),q(a1-g,b1,-th+dz),q(a0+g,b1,-th+dz),q(a0+g,b0,lift+dz-tw),q(a1-g,b0,lift+dz+tw),q(a1-g,b1,dz),q(a0+g,b1,dz)]
            L.append(pts); R.append(r)
    if profile: return mesh('ptiles',V,F,m,Rn,smooth=True)
    o=boxes(L,m,R); b=o.modifiers.new('b','BEVEL'); b.width=.004; b.segments=1; return o
def cutbox(o,x0,x1,y0,y1,z0,z1):
    c=box(x0,x1,y0,y1,z0,z1,'brick',name='cut'); c.hide_render=True; c.hide_viewport=True
    b=o.modifiers.new('bo','BOOLEAN'); b.object=c; b.operation='DIFFERENCE'; b.solver='EXACT'
def window(face,a0,a1,z0,z1,d,nx=2,nz=1,depth=.12,sill=True,mat_='frame',room=True):
    """face 'f': plane y=d facing -y, a = x; 'l': plane x=d facing -x, a = y; 'r': facing +x"""
    fr=.042
    def B(p0,p1,q0,q1,r0,r1,m,bev=.004):  # p along wall, q depth inward from wall face, r height
        if face=='f': return box(p0,p1,d+q0,d+q1,r0,r1,m,bev)
        if face=='l': return box(d+q0,d+q1,p0,p1,r0,r1,m,bev)
        return box(d-q1,d-q0,p0,p1,r0,r1,m,bev)
    D=depth
    B(a0,a1,D,D+.07,z0,z0+fr,mat_);B(a0,a1,D,D+.07,z1-fr,z1,mat_)
    for i in range(nx+1):
        x=a0+(a1-a0)*i/nx; w=fr if i in(0,nx) else fr*.9
        x0=a0 if i==0 else (a1-fr if i==nx else x-w/2); B(x0,x0+w,D,D+.07,z0,z1,mat_)
    for k in range(1,nz):
        z=z0+(z1-z0)*k/nz; B(a0,a1,D,D+.065,z-fr/2,z+fr/2,mat_)
    B(a0+.02,a1-.02,D+.035,D+.045,z0+.02,z1-.02,'glass2' if room else 'glass',0)
    if room:
        cw=min(.38,(a1-a0)*.13)
        for c0 in (a0+.03,a1-cw-.03):
            for q in range(11): B(c0+cw*q/11,c0+cw*(q+1.1)/11,.33+.025*(q%2),.36+.025*(q%2),z0+.03,z1-.02,'curtain',.012)
    if sill: B(a0-.06,a1+.06,-.05,D,z0-.06,z0-.005,'sill')

# ===================== the house, layer by layer =====================
import time
A=ARGS.assets; WOOD=(f'{A}/wood_color.jpg',f'{A}/wood_rough.jpg')
M.update(
 wall=mat('wall','#d9d3c8',.92,0,0,.025,.7,.25,140), chim=mat('chim','#33353a',.5,.3,0,.05,2),
 tim=mat('tim','#c79f6e',.7,0,.16,.14,5,.2,30), ins=mat('ins','#d9c08a',.95,0,.08,.16,3,.5,22), mem=mat('mem','#5d6167',.65,0,0,.06,2,.1,30),
 tile=mat('tile','#34373c',.5,0,.10,.07,1.2,.12,90), clad=boxmap('clad',*WOOD,(.9,.9,.9),.72,.85), floor=boxmap('floor',*WOOD,(.5,.5,.5),.7,.8), plas=mat('plas','#d9d3c8',.92,0,0,.02,2), inner=mat('inner','#e8e0d4',.9), sofa=mat('sofa','#8a8378',.95,0,0,.05,20,.3,200), curtain=mat('curtain','#ece7de',.9),
 zinc=mat('zinc','#8f959b',.36,.8,0,.06,3,.04,20), dark=mat('dark','#26282b',.42,.4), frame=mat('frame','#17181a',.4), glass=mat('glass','#1d2a36',.05,spec=1), epdm=mat('epdm','#3b3d41',.8,0,0,.08,1.5,.2,14))
def lamp(x,y,z,power,size=.9):
    l=bpy.data.lights.new('lamp','AREA'); l.energy=power; l.color=(1,.66,.36); l.shape='DISK'; l.size=size; o=bpy.data.objects.new('lamp',l); o.location=(x,y,z); C.objects.link(o)
def group(name,fn):
    before=set(C.objects); fn(); e=bpy.data.objects.new(name,None); C.objects.link(e)
    for o in set(C.objects)-before-{e}:
        if o.parent is None: o.parent=e
    return e
X0,X1=-4.8,4.8; Y0,Y1=0.0,6.2; HE=2.75; P=math.radians(43); T=math.tan(P); cs,sn=math.cos(P),math.sin(P); YM=(Y0+Y1)/2; OV=.36; ZR=HE+(YM-Y0)*T
Lv=(YM-Y0+OV)/cs; xa,xb=X0-.16,X1+.16
def frameof(side):  # origin at eave, along +x, up the slope, normal
    sg=1 if side==0 else -1; return Vector((xa,(Y0-OV) if side==0 else (Y1+OV),HE-OV*T)),Vector((1,0,0)),Vector((0,sg*cs,sn)),Vector((0,-sg*sn,cs))
LX=xb-xa
# ---- static house ----
def house():
    pr=prism([(Y0,0),(Y1,0),(Y1,HE),(Y0,HE)],'x',X0,X1,'wall','box'); cutbox(pr,X0+.32,X1-.32,Y0+.32,Y1-.32,.03,HE-.16)
    for (a0,a1,nx) in ((-3.95,-.55,3),(1.05,3.75,2)): cutbox(pr,a0,a1,-.5,.45,.03,2.3); window('f',a0,a1,.03,2.3,0,nx,1,.14,False)
    cutbox(pr,X0-.5,X0+.45,1.5,4.5,.03,2.3); window('l',1.5,4.5,.03,2.3,X0,2,1,.14,False)
    # gable walls: only the left one is closed to the ridge, thin so that the attic reads as open
    for x in (X0,X1-.22):
        g=prism([(Y0,HE),(Y1,HE),(YM,ZR-.02)],'x',x,x+.22,'wall','gable')
        if x==X0: cutbox(g,x-.3,x+.5,YM-.62,YM+.62,HE+.32,HE+1.75); window('l',YM-.62,YM+.62,HE+.32,HE+1.75,x,2,1,.09,True,room=False)
    box(X0+.22,X1-.22,Y0+.1,Y1-.1,HE-.02,HE+.03,'tim')
    # a living room and a kitchen
    x0,x1,y0,y1=X0+.32,X1-.32,Y0+.32,Y1-.32
    box(x0,x1,y0,y1,.02,.04,'floor'); box(x0,x1,y1-.03,y1-.005,.04,HE-.17,'inner'); box(.2,.3,y0+1.6,y1,.04,HE-.17,'inner')
    for a in ((-3.4,-1.1,3.3,4.2,.12,.46),(-3.4,-1.1,4.0,4.25,.46,.86),(-3.45,-3.2,3.3,4.25,.12,.64),(-1.3,-1.05,3.3,4.25,.12,.64)): box(*a,'sofa',.05)
    box(-2.8,-1.7,2.1,2.7,.3,.34,'floor',.01); box(-2.6,-1.9,2.25,2.55,.05,.3,'dark',.01)
    box(1.2,3.6,2.6,3.4,.04,.94,'inner',.01); box(1.15,3.65,2.55,3.45,.94,.98,'dark',.005); box(.9,4.4,y1-.65,y1-.03,.04,2.2,'floor',.005)
    for x in (1.8,2.4,3.0): cyl((x,3,1.75),(x,3,HE-.17),.006,'dark',8); cyl((x,3,1.6),(x,3,1.78),.09,'dark')
    box(-2.9,-1.6,y1-.06,y1-.035,1.2,2.0,'dark',.004)
    lamp(-2.3,2.9,2.5,85); lamp(2.4,2.8,2.5,75); lamp(-3.6,4.9,2.4,30,.4)
def rafters():
    for side in (0,1):
        O,u,v,n=frameof(side); xs=np.arange(.3,LX-.2,.62)
        boxes([obox(O,u,v,n,x,x+.075,.05,Lv+.02,0,.19) for x in xs],'tim',bev=.004)
        boxes([obox(O,u,v,n,.24,LX-.24,Lv*.52,Lv*.52+.1,-.17,0)],'tim',bev=.004)
    box(xa+.1,xb-.1,YM-.05,YM+.05,ZR-.12,ZR+.2,'tim',.004)
    for y in (Y0+.02,Y1-.14): box(X0+.24,X1-.24,y,y+.12,HE,HE+.1,'tim',.004)
    for x in np.arange(X0+.55,X1-.3,1.24): box(x,x+.07,Y0+1.62,Y1-1.62,HE+1.3,HE+1.44,'tim',.004)
def insul():
    for side in (0,1):
        O,u,v,n=frameof(side); xs=list(np.arange(.3,LX-.2,.62))
        for a,b in zip(xs[:-1],xs[1:]):
            m=Lv*.5; boxes([obox(O,u,v,n,a+.08,b-.004,.42,m-.006,.015,.185),obox(O,u,v,n,a+.08,b-.004,m+.006,Lv-.04,.015,.185)],'ins',bev=.012)
def membrane():
    for side in (0,1):
        O,u,v,n=frameof(side); z=.2
        for k in range(4): boxes([obox(O,u,v,n,0,LX,k*Lv/4,(k+1)*Lv/4+(.05 if k<3 else 0),z+.004*(3-k),z+.012+.004*(3-k))],'mem')
TE=.24  # visible length of a tile
def battens():
    for side in (0,1):
        O,u,v,n=frameof(side); boxes([obox(O,u,v,n,x+.01,x+.06,0,Lv,.226,.25) for x in np.arange(.3,LX-.2,.62)],'tim')
        boxes([obox(O,u,v,n,0,LX,b,b+.045,.25,.278) for b in np.arange(.02,Lv-.05,TE)],'tim')
RL=(1.2,2.15,.42)  # rooflight: x from the left verge, width .95; from the ridge fraction
rx0,rx1=6.5,7.45; rv0,rv1=1.6,3.1
G={}
G['house']=group('house',house); G['raf']=group('raf',rafters); G['ins']=group('ins',insul); G['mem']=group('mem',membrane); G['bat']=group('bat',battens)
rows=[]
nrow=int(math.ceil(Lv/TE))
for side in (0,1):
    O,u,v,n=frameof(side)
    for j in range(nrow):
        def one(j=j,side=side,O=O,u=u,v=v,n=n):
            hole=(lambda c:False) if side else (lambda c: rx0-.12<(c-O).dot(u)<rx1+.12 and rv0-.12<(c-O).dot(v)<rv1+.12)
            off=O+v*(j*TE)+n*.283; L=[];R=[]
            sh=.11 if j%2 else 0
            for i in range(-1,int(LX/.22)+1):
                a0=max(i*.22+sh,0); a1=min((i+1)*.22+sh,LX)
                if a1-a0<.03: continue
                b1=min(TE+.05,Lv-j*TE+.01); c=off+u*((a0+a1)/2)+v*(b1/2)
                if hole(c): continue
                d=random.gauss(0,.0008); q=lambda a,b,w: off+u*a+v*b+n*w
                L.append([q(a0+.002,0,.012+d),q(a1-.002,0,.012+d),q(a1-.002,b1,-.006+d),q(a0+.002,b1,-.006+d),q(a0+.002,0,.026+d),q(a1-.002,0,.026+d),q(a1-.002,b1,.008+d),q(a0+.002,b1,.008+d)]); R.append(random.random())
            if L: o=boxes(L,'tile',R); b=o.modifiers.new('b','BEVEL'); b.width=.002; b.segments=1
        rows.append((side,j,group(f'row{side}_{j}',one)))
def ridgecap():
    z=ZR+.30/cs-.055; x=xa
    i=0
    while x<xb-.05: cyl((x,YM,z-.06),(min(xb,x+.36),YM,z-.06),.085+.002*(i%2),'tile',16,(-.15,math.pi+.15)); x+=.35; i+=1
    box(xa,xb,YM-.09,YM+.09,z-.26,z-.03,'tile')
    for side in (0,1):  # verge boards along the sloping edges
        O,u,v,n=frameof(side)
        boxes([obox(O,u,v,n,0,LX,-.03,-.004,.17,.292)],'dark')  # closes the eave
        for a,b in ((-.035,.0),(LX,LX+.035)): boxes([obox(O,u,v,n,a,b,-.02,Lv+.1,.02,.335)],'dark')
G['ridge']=group('ridge',ridgecap)
def light():
    O,u,v,n=frameof(0); boxes([obox(O,u,v,n,rx0-.17,rx1+.17,rv0-.28,rv1+.2,.27,.318)],'dark'); boxes([obox(O,u,v,n,rx0,rx1,rv0,rv1,.29,.41)],'frame',bev=.008); boxes([obox(O,u,v,n,rx0+.075,rx1-.075,rv0+.075,rv1-.075,.40,.415)],'glass')
G['light']=group('light',light)
CX,CY=-2.5,YM+.35
def chimney(): box(CX-.36,CX+.36,CY,CY+.62,HE+1.2,ZR+1.35,'chim'); box(CX-.43,CX+.43,CY-.07,CY+.69,ZR+1.35,ZR+1.45,'dark',.008); [cyl((CX+a,CY+.31,ZR+1.44),(CX+a,CY+.31,ZR+1.72),.09,'dark') for a in (-.16,.16)]
G['chim']=group('chim',chimney)
def flash(): box(CX-.385,CX+.385,CY-.025,CY+.645,ZR-.42,ZR+.3,'zinc',.004)
G['flash']=group('flash',flash)
zg=HE-OV*T+.12
def gutter(p,q,r=.075):
    cyl(p,q,r,'zinc',18,(math.pi,2*math.pi)); cyl(p,q,r-.006,'zinc',18,(math.pi,2*math.pi)); d=(Vector(q)-Vector(p)).normalized(); s=d.cross(Vector((0,0,1)))
    for sg in(-1,1): cyl(Vector(p)+s*r*sg,Vector(q)+s*r*sg,.011,'zinc',8)
    for e in (p,q):
        e=Vector(e); vv=[e]+[e+s*r*math.cos(a)+Vector((0,0,1))*r*math.sin(a) for a in np.linspace(math.pi,2*math.pi,12)]; mesh('cap',vv,[(0,i,i+1) for i in range(1,12)],'zinc')
def gut():
    for y in (Y0-OV-.07,Y1+OV+.07): gutter((xa,y,zg),(xb,y,zg))
    y=Y0-OV-.07; x=X0+.28; cyl((x,y,zg-.05),(x,y,zg-.17),.04,'zinc'); cyl((x,y,zg-.15),(x,-.06,zg-.5),.04,'zinc'); cyl((x,-.06,zg-.47),(x,-.06,0),.04,'zinc')
    for z in (.5,1.6): cyl((x,-.06,z),(x,-.06,z+.035),.049,'zinc')
G['gut']=group('gut',gut)
# ---- annex: body grows, roof and cladding follow ----
AX0,AX1,AY0,AY1,AH=X1,X1+3.7,.9,5.3,2.6
def abody():
    b=box(AX0,AX1-.05,AY0+.05,AY1,0,AH,'plas',name='ab'); cutbox(b,AX0+.25,AX1-.35,AY0+.4,AY1-.3,.03,AH-.15); cutbox(b,AX0+.55,AX1-.55,AY0-.4,AY0+.5,.03,2.2); window('f',AX0+.55,AX1-.55,.03,2.2,AY0+.02,2,1,.1,False); box(AX0+.25,AX1-.35,AY0+.4,AY1-.3,.02,.04,'floor'); box(AX0+1.0,AX1-1.0,AY0+1.9,AY0+2.8,.7,.75,'floor',.01); lamp((AX0+AX1)/2,AY0+2.2,2.35,60)
G['abody']=group('abody',abody)
def aroof():
    box(AX0,AX1+.14,AY0-.14,AY1+.1,AH,AH+.3,'dark',.008); mesh('e',[(AX0,AY0-.03,AH+.302),(AX1+.03,AY0-.03,AH+.302),(AX1+.03,AY1,AH+.302),(AX0,AY1,AH+.302)],[(0,1,2,3)],'epdm')
    box(AX0,AX1+.16,AY0-.16,AY0-.03,AH+.3,AH+.335,'zinc',.004); box(AX1+.03,AX1+.16,AY0-.16,AY1+.12,AH+.3,AH+.335,'zinc',.004); box(AX0,AX1+.16,AY1-.01,AY1+.12,AH+.3,AH+.335,'zinc',.004)
    cx,cy,w,z=AX0+1.6,AY0+2.1,1.0,AH+.3; box(cx-w/2-.07,cx+w/2+.07,cy-w/2-.07,cy+w/2+.07,z,z+.17,'plas',.015); n=20; V=[];F=[]
    for i in range(n+1):
        for j in range(n+1): a=i/n*2-1;b=j/n*2-1; V.append((cx+a*w/2,cy+b*w/2,z+.17+.22*((1-a**4)*(1-b**4))**.6))
    for i in range(n):
        for j in range(n): q=i*(n+1)+j; F.append((q,q+n+1,q+n+2,q+1))
    dm=mat('dm','#cfdbe2',.08,spec=1); mesh('dome',V,F,dm,smooth=True)
G['aroof']=group('aroof',aroof)
slat=[]
for k in range(13):
    def sl(k=k):
        z0=.06+k*.2; z1=min(z0+.185,AH-.01)
        for a,b in ((AX0+.01,AX0+.55),(AX1-.55,AX1)) if z0<2.2 else ((AX0+.01,AX1),): 
            for h in (0,.1): 
                if z0+h+.085<AH: box(a,b,AY0,AY0+.045,z0+h,z0+h+.086,'clad')
        for h in (0,.1):
            if z0+h+.085<AH: box(AX1-.045,AX1,AY0,AY1,z0+h,z0+h+.086,'clad')
    slat.append(group(f'slat{k}',sl))
# ---- garden: only in the first shot ----
def leaves(points,normals,size,m):
    k=len(points); a=rng.normal(size=(k,3)); a/=np.linalg.norm(a,axis=1)[:,None]; b=np.cross(a,normals+rng.normal(size=(k,3))*.6); b/=np.linalg.norm(b,axis=1)[:,None]
    sz=(size*rng.uniform(.6,1.3,k))[:,None]; q=np.stack([points-a*sz,points-b*sz*.55,points+a*sz,points+b*sz*.55],1).reshape(-1,3)
    mesh('leaves',q,np.arange(k*4).reshape(-1,4),m,rng.random(k))
def ball(c,r,k,m='leaf',size=.03,squash=1):
    n=rng.normal(size=(k,3)); n/=np.linalg.norm(n,axis=1)[:,None]; lump=1+.07*np.sin(n[:,0]*7+c[0])*np.cos(n[:,2]*6+c[1])
    p=np.array(c)+n*(r*lump*rng.uniform(.9,1.03,k))[:,None]*np.array([1,1,squash]); leaves(p,n,size,m)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r*.93,location=c,segments=24,ring_count=16); o=bpy.context.object; o.scale=(1,1,squash); o.data.materials.append(M['core'])
def hedge(x0,x1,y0,y1,h):
    area=(x1-x0)*h+(x1-x0)*(y1-y0)+(y1-y0)*h*2; P=[];N=[]
    for w,nr,f in (((x1-x0)*h,(0,-1,0),lambda a,b:(x0+(x1-x0)*a,y0+0*a,h*b)),((x1-x0)*(y1-y0),(0,0,1),lambda a,b:(x0+(x1-x0)*a,y0+(y1-y0)*b,h+0*a)),((y1-y0)*h,(-1,0,0),lambda a,b:(x0+0*a,y0+(y1-y0)*a,h*b)),((y1-y0)*h,(1,0,0),lambda a,b:(x1+0*a,y0+(y1-y0)*a,h*b))):
        k=int(w*900); a,b=rng.random(k),rng.random(k); q=np.stack(f(a,b),1).astype(float); P.append(q+rng.normal(size=q.shape)*.035); N.append(np.tile(np.array(nr,float),(k,1)))
    leaves(np.concatenate(P),np.concatenate(N),.05,'hedge'); box(x0+.05,x1-.05,y0+.05,y1-.05,0,h-.05,'core')
def tree(x,y,h,r):
    cyl((x,y,0),(x,y,h),.13,'trunk'); 
    for q in range(18):
        a=rng.uniform(0,6.28); d=r*.62*(q>0); ball((x+math.cos(a)*d,y+math.sin(a)*d,h+rng.uniform(-.35,.75)*r),r*rng.uniform(.3,.6),2600,'leaf',.06,.9)
def plant(asset,name):
    """The mesh of a photographed plant. Every copy shares it, so a thousand plants cost little."""
    with bpy.data.libraries.load(os.path.abspath(f'{A}/{asset}/{asset}.blend')) as (_,to): to.objects=[name]
    return to.objects[0].data
def put(data,x,y,scale,z=0):
    o=bpy.data.objects.new('plant',data); C.objects.link(o); o.location=(x,y,z); o.scale=(scale,)*3; o.rotation_euler=(0,0,rng.uniform(0,6.28))
def garden():
    M.update(core=mat('core','#1c2616',.95),pave=mat('pave','#aaa69e',.75,0,.05,.07,1.5,.12,60),soil=mat('soil','#3a3026',1,0,0,.3,6,.6,40),turf=mat('turf','#33431c',1,0,0,.3,.8),grass=mat('grass','#5d7a2e',.6,0,.38),hedge=mat('hedge','#4a6331',.6,0,.45))
    bpy.ops.mesh.primitive_plane_add(size=240,location=(0,60,.0)); bpy.context.object.data.materials.append(M['turf'])
    boxes([[(a,b,.0),(a+1.19,b,.0),(a+1.19,b+1.19,.0),(a,b+1.19,.0),(a,b,.05),(a+1.19,b,.05),(a+1.19,b+1.19,.05),(a,b+1.19,.05)] for a in np.arange(-4.9,9.4,1.2) for b in (-3.0,-1.8,-.6)],'pave',bev=.006)
    k=900000; x=rng.uniform(-24,24,k); y=-3.05-rng.random(k)**1.5*24; m=k//3; x[:m]=rng.uniform(-30,-5.2,m); y[:m]=rng.uniform(-3,14,m)
    x[m:m+m//2]=rng.uniform(8.6,30,m//2); y[m:m+m//2]=rng.uniform(-3,14,m//2)
    h=rng.uniform(.03,.06,k); dx,dy=rng.normal(size=(2,k))*.016; a=rng.uniform(0,3.14,k); wx,wy=np.cos(a)*.0035,np.sin(a)*.0035
    mesh('blades',np.stack([np.stack([x-wx,y-wy,0*x],1),np.stack([x+wx,y+wy,0*x],1),np.stack([x+dx,y+dy,h],1)],1).reshape(-1,3),np.arange(k*3).reshape(-1,3),'grass',rng.random(k))
    hedge(-45,45,15,16.2,1.9)
    shrubs=[plant('searsia_lucida',f'searsia_lucida_{q}_LOD1') for q in 'abcde']; tufts=[plant('grass_medium_01',f'grass_medium_01_{q}_LOD0') for q in ('tall_a','tall_b','tall_c','large_a','mid_a')]
    small=plant('tree_small_02','tree_small_02_LOD1'); big=plant('jacaranda_tree','jacaranda_tree_LOD1')
    # planted beds: along the left gable, in front of the wall between the windows, beside the annex
    for x0,x1,y0,y1,n_shrub,n_tuft in ((-6.6,-5.15,-.4,6.4,9,170),(-.45,.95,-.75,-.08,2,60),(8.75,10.6,-1.2,4.6,9,150),(-6.6,-5.1,-3,-.5,2,70)):
        box(x0,x1,y0,y1,.0,.03,'soil')
        for _ in range(n_shrub): put(shrubs[rng.integers(5)],rng.uniform(x0+.3,x1-.3),rng.uniform(y0+.2,y1-.1),rng.uniform(.45,.8))
        for _ in range(n_tuft): put(tufts[rng.integers(5)],rng.uniform(x0,x1),rng.uniform(y0,y1),rng.uniform(1.0,2.0))
    put(small,9.9,-.6,1.25); put(small,12.6,6.5,1.7)
    for x,y,z in ((16,24,.62),(-20,34,.42),(4,34,.6),(31,30,.7),(-34,40,.5)): put(big,x,y,z)
JOBS=[(f,T0+f*(T1-T0)/(FRAMES-1)) for f in (range(FRAMES) if ARGS.frames=='all' else map(int,ARGS.frames.split(',')))]
G['garden']=group('garden',garden if any(t<GARDEN[1] for _,t in JOBS) else lambda:None)  # slow, so only when it shows
# ---- light ----
w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; nt=w.node_tree; bg=nt.nodes['Background']; env=nt.nodes.new('ShaderNodeTexEnvironment'); env.image=bpy.data.images.load(os.path.abspath(f'{A}/sky.hdr')); turn=nt.nodes.new('ShaderNodeMapping'); turn.inputs['Rotation'].default_value=(0,0,math.radians(150)); tc=nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(tc.outputs['Generated'],turn.inputs[0]); nt.links.new(turn.outputs[0],env.inputs[0]); nt.links.new(env.outputs[0],bg.inputs[0]); bg.inputs[1].default_value=.8
sl=bpy.data.lights.new('sun','SUN'); sl.energy=4; sl.angle=math.radians(1.2); sl.color=(1,.86,.70); so=bpy.data.objects.new('sun',sl); C.objects.link(so); so.rotation_euler=(math.radians(61),0,math.radians(-58))
bpy.ops.mesh.primitive_plane_add(size=80,location=(0,0,.012)); pl=bpy.context.object; pl.is_shadow_catcher=True
# ---- timeline ----
ss=lambda x:0 if x<=0 else 1 if x>=1 else x*x*x*(x*(6*x-15)+10)
def seg(t,a,b): return ss((t-a)/(b-a))
def lerp(a,b,k): return a+(b-a)*k
KEY=dict(hero=0,open=16,ins=30,bat=46,tile=64,zinc=78,annex=94,end=104); NF=105
def pose(t):
    op=seg(t,2,16)                       # everything lifts
    lift=lambda name,h,a,b: setattr(G[name],'location',(0,0,h*(op-seg(t,a,b))))
    lift('ins',1.15,18,29); lift('mem',2.05,32,40); lift('bat',2.75,36,45)
    H=3.75
    for side,j,e in rows:
        a=48+j*.5; o=max(0,op-seg(t,a,a+6.5)); e.location=(0,0,H*o)
    lift('ridge',H+.35,58,64); 
    zz=op-seg(t,66,74); G['light'].location=(0,-sn*0,(H+.95)*zz); G['flash'].location=(0,0,.95*(op-seg(t,68,75))*1.0+0); G['gut'].location=(0,-.7*(op-seg(t,69,77)),.1*(op-seg(t,69,77)))
    G['chim'].location=(0,0,0)
    # annex folds into the base while the roof is open
    away=1-seg(t,3,13); g=max(away,seg(t,79,85)); G['abody'].scale=(1,1,max(.001,g)); G['abody'].hide_render=g<.004
    for o in G['abody'].children_recursive: o.hide_render=g<.004 or o.name.startswith('cut')
    r=max(1-seg(t,2,11),seg(t,80,88)); vis=t>80.2 or t<9; G['aroof'].location=(0,0,2.4*(1-r))
    for o in G['aroof'].children_recursive: o.hide_render=not vis
    for k,e in enumerate(slat):
        s_=max(1-seg(t,1+(11-k)*.35,5+(11-k)*.35),seg(t,85+k*.5,88.5+k*.5)); e.location=(.28*(1-s_),-.42*(1-s_),0)
        for o in e.children_recursive: o.hide_render=s_<.02
def smoothkeys(t,ks):
    for (a,va),(b,vb) in zip(ks[:-1],ks[1:]):
        if t<=b: return lerp(va,vb,ss((t-a)/(b-a)))
    return ks[-1][1]
cam=bpy.data.cameras.new('c'); cam.type='PERSP'; cam.lens=85; cam.clip_end=300; co=bpy.data.objects.new('c',cam); C.objects.link(co); S.camera=co
KEYS=dict(  # azimuth, elevation, size of the view, look-at x, look-at z, shift x, shift y, lens
 wide=[(-24,24,0,57,.4,1.65,-.03,.125,34),(0,31,17,65,1.7,2.6,-.13,-.015,55),(16,47,23,72,0,4.8,-.13,-.02,60),(46,36,25,70,0,4.6,-.13,-.02,60),(64,30,25,66,0,3.7,-.13,-.02,60),(78,38,25,64,.2,3.0,-.13,-.02,60),(94,22,22,67,2.0,2.8,-.13,-.02,60),(104,28,17,66,1.8,2.6,-.13,-.02,55)],
 tall=[(-24,24,0,64,1.6,1.65,0,.24,34),(0,31,17,76,2.0,2.6,0,-.17,55),(16,47,23,76,0,4.7,0,-.17,60),(46,36,25,74,0,4.4,0,-.17,60),(64,30,25,71,0,3.6,0,-.17,60),(78,38,25,71,.2,3.0,0,-.17,60),(94,22,22,80,2.0,2.8,0,-.17,60),(104,28,17,79,2.0,2.6,0,-.17,55)])[ARGS.view]
def camera(t):
    az,el,d,cx,cz,sx,sy,lens=[smoothkeys(t,[(k[0],k[i]) for k in KEYS]) for i in range(1,9)]; az,el=math.radians(az),math.radians(el); cam.lens=lens; d*=lens/85
    c=Vector((cx,2.5,cz)); co.location=c+Vector((-math.sin(az)*math.cos(el),-math.cos(az)*math.cos(el),math.sin(el)))*d; co.rotation_euler=(c-co.location).to_track_quat('-Z','Y').to_euler(); cam.shift_x=sx; cam.shift_y=sy
    evening=seg(t,-20,-4); sl.energy=lerp(4,3.1,evening); bg.inputs[1].default_value=lerp(.8,.5,evening)  # so that the windows glow
r=S.render; r.engine='CYCLES'; S.cycles.device='GPU' if ARGS.gpu else 'CPU'; S.cycles.use_adaptive_sampling=True; S.cycles.adaptive_threshold=.06; S.cycles.use_denoising=True; S.cycles.denoising_prefilter='FAST'; S.cycles.denoising_quality='BALANCED'; S.render.threads_mode='AUTO'; S.cycles.max_bounces=6; S.cycles.diffuse_bounces=3; S.cycles.glossy_bounces=3; S.cycles.transmission_bounces=4; S.cycles.transparent_max_bounces=24; S.cycles.sample_clamp_indirect=6
r.film_transparent=True; r.use_persistent_data=True; S.view_settings.view_transform='AgX'; S.view_settings.look='AgX - Medium High Contrast'; S.view_settings.exposure=.12; r.image_settings.file_format='PNG'; r.image_settings.color_mode='RGBA'
if ARGS.gpu:
    p=bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type='METAL'; p.get_devices()
    for d in p.devices: d.use=d.type=='METAL'
def frame(t,path,with_garden):
    if os.path.exists(path): return  # so that several processes, or a second run, can share the work
    open(path,'w').close()
    pose(t); camera(t); pl.hide_render=with_garden
    for o in G['garden'].children_recursive: o.hide_render=not with_garden
    S.cycles.samples=ARGS.samples; r.resolution_x,r.resolution_y=[round(x*ARGS.scale) for x in SIZE]; r.filepath=os.path.abspath(path); q=time.time(); bpy.ops.render.render(write_still=True); print('DONE',path,round(time.time()-q,1),flush=True)

# ===================== render =====================
if __name__=='__main__':
    os.makedirs(ARGS.out,exist_ok=True); S.cycles.adaptive_threshold=.05
    for f,t in JOBS:
        if t<GARDEN[1]: frame(t,f'{ARGS.out}/{f:03d}-garden.png',True)
        if t>GARDEN[0]: frame(t,f'{ARGS.out}/{f:03d}.png',False)
