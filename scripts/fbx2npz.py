import bpy,sys,numpy as np,json
src,out=sys.argv[sys.argv.index('--')+1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=src)
d={}
for o in bpy.data.objects:
    print('OBJ',o.type,o.name,len(o.data.vertices) if o.type=='MESH' else '')
    if o.type!='MESH':continue
    m=o.data;M=np.array(o.matrix_world);n=len(m.vertices);co=np.empty(n*3);m.vertices.foreach_get('co',co);co=co.reshape(-1,3)@M[:3,:3].T+M[:3,3]
    m.calc_loop_triangles();lt=m.loop_triangles;tri=np.array([t.vertices[:] for t in lt]);tl=np.array([t.loops[:] for t in lt]);mat=np.array([t.material_index for t in lt]);uv=np.array([l.uv[:] for l in m.uv_layers[0].data])
    ks=m.shape_keys.key_blocks if m.shape_keys else [];names=[k.name for k in ks];sk=[]
    for k in ks:
        a=np.empty(n*3);k.data.foreach_get('co',a);sk.append(a.reshape(-1,3)@M[:3,:3].T+M[:3,3])
    p=o.name+'|';d[p+'co']=co;d[p+'tri']=tri;d[p+'uv']=uv[tl];d[p+'mat']=mat;d[p+'mats']=np.array([x.name if x else '' for x in m.materials]);d[p+'keys']=np.array(names);d[p+'sk']=np.array(sk)
    vg=[g.name for g in o.vertex_groups];W=np.zeros((n,len(vg)),np.float32)
    for v in m.vertices:
        for g in v.groups:W[v.index,g.group]=g.weight
    d[p+'vg']=np.array(vg);d[p+'W']=W;print('MATS',[x.name for x in m.materials],'KEYS',len(names),names)
for o in bpy.data.objects:
    if o.type=='ARMATURE':
        for b in o.data.bones:d['bone|'+b.name]=np.array(o.matrix_world@b.head_local)
np.savez_compressed(out,**d)
