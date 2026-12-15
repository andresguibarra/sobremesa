"""La Cortadora: arma la máquina en Blender, exporta GLB y renderiza vista previa.
Uso: python3 cortadora.py <carpeta_salida> [--samples N]
"""
import bpy, bmesh, math, sys, os
from mathutils import Vector

OUT = sys.argv[1] if len(sys.argv) > 1 else "out"
SAMPLES = int(sys.argv[sys.argv.index("--samples") + 1]) if "--samples" in sys.argv else 48
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene

# ---------- materiales ----------
def mat(name, build):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    build(nt, bsdf)
    return m

def rusty(nt, b):
    tc = nt.nodes.new("ShaderNodeTexCoord")
    n = nt.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 9; n.inputs["Detail"].default_value = 12
    n2 = nt.nodes.new("ShaderNodeTexNoise"); n2.inputs["Scale"].default_value = 40; n2.inputs["Detail"].default_value = 6
    nt.links.new(tc.outputs["Object"], n.inputs[0]); nt.links.new(tc.outputs["Object"], n2.inputs[0])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = .45; ramp.color_ramp.elements[0].color = (.06, .055, .05, 1)
    ramp.color_ramp.elements[1].position = .62; ramp.color_ramp.elements[1].color = (.32, .12, .04, 1)
    nt.links.new(n.outputs["Fac"], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], b.inputs["Base Color"])
    mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs[3].default_value = .9; mr.inputs[4].default_value = .1
    nt.links.new(n.outputs["Fac"], mr.inputs[0]); nt.links.new(mr.outputs[0], b.inputs["Metallic"])
    r = nt.nodes.new("ShaderNodeMapRange"); r.inputs[3].default_value = .35; r.inputs[4].default_value = .9
    nt.links.new(n2.outputs["Fac"], r.inputs[0]); nt.links.new(r.outputs[0], b.inputs["Roughness"])
    bump = nt.nodes.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = .35
    nt.links.new(n2.outputs["Fac"], bump.inputs["Height"]); nt.links.new(bump.outputs[0], b.inputs["Normal"])

def steel(nt, b):
    b.inputs["Base Color"].default_value = (.75, .76, .78, 1); b.inputs["Metallic"].default_value = 1
    n = nt.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 120
    r = nt.nodes.new("ShaderNodeMapRange"); r.inputs[3].default_value = .12; r.inputs[4].default_value = .32
    nt.links.new(n.outputs["Fac"], r.inputs[0]); nt.links.new(r.outputs[0], b.inputs["Roughness"])

def bloody_steel(nt, b):
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ"); nt.links.new(tc.outputs["Object"], sep.inputs[0])
    n = nt.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 14; n.inputs["Detail"].default_value = 8
    nt.links.new(tc.outputs["Object"], n.inputs[0])
    add = nt.nodes.new("ShaderNodeMath"); add.operation = "ADD"
    mul = nt.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY"; mul.inputs[1].default_value = -6
    nt.links.new(sep.outputs[2], mul.inputs[0]); nt.links.new(mul.outputs[0], add.inputs[0]); nt.links.new(n.outputs["Fac"], add.inputs[1])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = .55; ramp.color_ramp.elements[0].color = (.72, .73, .75, 1)
    ramp.color_ramp.elements[1].position = .68; ramp.color_ramp.elements[1].color = (.09, .004, .003, 1)
    nt.links.new(add.outputs[0], ramp.inputs[0]); nt.links.new(ramp.outputs[0], b.inputs["Base Color"])
    mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs[3].default_value = 1; mr.inputs[4].default_value = .2
    nt.links.new(add.outputs[0], mr.inputs[0]); mr.inputs[1].default_value = .55; mr.inputs[2].default_value = .62
    nt.links.new(mr.outputs[0], b.inputs["Metallic"])
    b.inputs["Roughness"].default_value = .18

def brass(nt, b):
    b.inputs["Base Color"].default_value = (.62, .42, .16, 1); b.inputs["Metallic"].default_value = 1; b.inputs["Roughness"].default_value = .32

def red_knob(nt, b):
    b.inputs["Base Color"].default_value = (.55, .02, .015, 1); b.inputs["Roughness"].default_value = .25
    b.inputs["Coat Weight"].default_value = .6

def leather(nt, b):
    n = nt.nodes.new("ShaderNodeTexVoronoi"); n.inputs["Scale"].default_value = 160
    b.inputs["Base Color"].default_value = (.09, .045, .025, 1); b.inputs["Roughness"].default_value = .7
    bump = nt.nodes.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = .2
    nt.links.new(n.outputs["Distance"], bump.inputs["Height"]); nt.links.new(bump.outputs[0], b.inputs["Normal"])

def wood(nt, b, sc=(1, 14, 1)):
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = sc
    nt.links.new(tc.outputs["Object"], mp.inputs[0])
    w = nt.nodes.new("ShaderNodeTexWave"); w.inputs["Scale"].default_value = 3; w.inputs["Distortion"].default_value = 6; w.inputs["Detail"].default_value = 8
    nt.links.new(mp.outputs[0], w.inputs[0])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (.07, .03, .015, 1); ramp.color_ramp.elements[1].color = (.24, .12, .05, 1)
    nt.links.new(w.outputs["Fac"], ramp.inputs[0]); nt.links.new(ramp.outputs[0], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = .6

def glass(nt, b):
    b.inputs["Base Color"].default_value = (.9, .95, .9, 1); b.inputs["Transmission Weight"].default_value = 1; b.inputs["Roughness"].default_value = .05

def dial(nt, b):
    b.inputs["Base Color"].default_value = (.85, .8, .65, 1); b.inputs["Roughness"].default_value = .5

def blood(nt, b):
    b.inputs["Base Color"].default_value = (.05, .0, .0, 1); b.inputs["Roughness"].default_value = .05
    b.inputs["Coat Weight"].default_value = 1

M = {k: mat(k, f) for k, f in dict(Hierro=rusty, Acero=steel, Cuchilla=bloody_steel, Bronce=brass,
     Perilla=red_knob, Cuero=leather, Madera=wood, Mesa=lambda nt, b: wood(nt, b, (.6, 5, .6)), Vidrio=glass, Dial=dial, Sangre=blood).items()}

# ---------- helpers ----------
def setmat(o, m):
    o.data.materials.clear(); o.data.materials.append(M[m])

def bevel(o, w=.006, seg=3):
    mod = o.modifiers.new("bev", "BEVEL"); mod.width = w; mod.segments = seg; mod.limit_method = "ANGLE"

def box(name, size, loc, m, bev=.006):
    bpy.ops.mesh.primitive_cube_add(location=loc)
    o = bpy.context.object; o.name = name; o.scale = (size[0] / 2, size[1] / 2, size[2] / 2)
    bpy.ops.object.transform_apply(scale=True); setmat(o, m)
    if bev: bevel(o, bev)
    return o

def cyl(name, r, d, loc, m, rot=(0, 0, 0), verts=32):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d, location=loc, rotation=rot, vertices=verts)
    o = bpy.context.object; o.name = name; setmat(o, m); return o

def sphere(name, r, loc, m):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=16, ring_count=8)
    o = bpy.context.object; o.name = name; setmat(o, m); bpy.ops.object.shade_smooth(); return o

def parent(c, p):
    c.parent = p; c.matrix_parent_inverse = p.matrix_world.inverted()

def boolean(target, cutter):
    mod = target.modifiers.new("cut", "BOOLEAN"); mod.object = cutter; mod.operation = "DIFFERENCE"
    bpy.context.view_layer.objects.active = target
    for m in list(target.modifiers):
        if m.type == "BOOLEAN": bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.data.objects.remove(cutter)

# ---------- la máquina ----------
root = bpy.data.objects.new("Cortadora", None); scn.collection.objects.link(root)
W, D, H = .46, .32, .2  # cuerpo
body = box("Cuerpo", (W, D, H), (0, 0, H / 2 + .03), "Hierro", .012)
# agujero para la mano (frente = -Y)
bpy.ops.mesh.primitive_cylinder_add(radius=.062, depth=D * .9, location=(0, -D * .1, .03 + H * .45), rotation=(math.pi / 2, 0, 0), vertices=48)
cut = bpy.context.object; cut.scale = (1.35, 1, 1); bpy.ops.object.transform_apply(scale=True)
bpy.ops.object.select_all(action="DESELECT")
boolean(body, cut)
# ranura de la cuchilla arriba
bpy.ops.mesh.primitive_cube_add(location=(0, .02, .03 + H)); slot = bpy.context.object
slot.scale = (.17, .008, .06); bpy.ops.object.transform_apply(scale=True)
boolean(body, slot)
# aro de cuero en la boca
bpy.ops.mesh.primitive_torus_add(major_radius=.075, minor_radius=.014, location=(0, -D / 2 - .004, .03 + H * .45), rotation=(math.pi / 2, 0, 0))
rim = bpy.context.object; rim.name = "AroCuero"; rim.scale = (1.3, 1, 1); setmat(rim, "Cuero"); bpy.ops.object.shade_smooth()
# patas
for sx in (-1, 1):
    for sy in (-1, 1):
        box(f"Pata", (.05, .05, .035), (sx * (W / 2 - .03), sy * (D / 2 - .03), .0175), "Hierro", .005)
# zócalo de madera
box("Tabla", (W + .12, D + .12, .025), (0, 0, -.0125), "Madera", .004)
# remaches en los bordes del frente y costados
for i in range(9):
    x = -W / 2 + .03 + i * (W - .06) / 8
    for z in (.045, .03 + H - .015):
        sphere("Remache", .007, (x, -D / 2 - .002, z), "Hierro")
for i in range(6):
    y = -D / 2 + .03 + i * (D - .06) / 5
    for sx in (-1, 1):
        sphere("Remache", .007, (sx * (W / 2 + .002), y, .03 + H - .015), "Hierro")
# placa con nombre
box("Placa", (.16, .006, .035), (0, -D / 2 - .004, .03 + H * .12 + .012), "Bronce", .003)

# guías de la cuchilla
top = .03 + H
for sx in (-1, 1):
    g = box("Guia", (.03, .05, .36), (sx * .2, .02, top + .18), "Hierro", .006)
box("Travesano", (.46, .06, .04), (0, .02, top + .36 + .02), "Hierro", .008)
for sx in (-1, 1):
    cyl("Polea", .028, .02, (sx * .12, .02, top + .4), "Acero", rot=(math.pi / 2, 0, 0))

# cuchilla (pivote propio para animar en el juego)
blade_root = bpy.data.objects.new("Cuchilla", None); scn.collection.objects.link(blade_root)
blade_root.location = (0, .02, top + .2)
bm = bmesh.new()
pts = [(-.17, .1), (.17, .1), (.17, -.02), (-.17, -.11)]  # filo en diagonal
vs = [bm.verts.new((x, -.004, z)) for x, z in pts] + [bm.verts.new((x, .004, z)) for x, z in pts]
bm.faces.new(vs[0:4][::-1]); bm.faces.new(vs[4:8])
for i in range(4):
    j = (i + 1) % 4
    bm.faces.new((vs[i], vs[j], vs[j + 4], vs[i + 4]))
me = bpy.data.meshes.new("HojaMesh"); bm.to_mesh(me); bm.free()
hoja = bpy.data.objects.new("Hoja", me); scn.collection.objects.link(hoja)
hoja.location = blade_root.location; setmat(hoja, "Cuchilla"); bevel(hoja, .002, 2)
pesa = box("Pesa", (.36, .05, .06), (0, .02, top + .2 + .13), "Hierro", .008)
cuerda = cyl("Cadena", .005, .14, (0, .02, top + .2 + .16 + .07), "Acero")
for o in (hoja, pesa, cuerda): parent(o, blade_root)

# palanca a la derecha (pivote en el eje)
lever_root = bpy.data.objects.new("Palanca", None); scn.collection.objects.link(lever_root)
lever_root.location = (W / 2 + .03, 0, .03 + H * .6)
cyl("Eje", .025, .04, lever_root.location, "Bronce", rot=(0, math.pi / 2, 0))
barra = cyl("Barra", .011, .3, (W / 2 + .045, 0, .03 + H * .6 + .15), "Acero")
perilla = sphere("PerillaRoja", .03, (W / 2 + .045, 0, .03 + H * .6 + .31), "Perilla")
for o in (barra, perilla): parent(o, lever_root)
lever_root.rotation_euler = (math.radians(-25), 0, 0)

# manómetro
gx, gz = -W / 2 + .07, .03 + H * .62
cyl("Manometro", .045, .03, (gx, -D / 2 - .015, gz), "Bronce", rot=(math.pi / 2, 0, 0), verts=48)
cyl("Esfera", .039, .004, (gx, -D / 2 - .031, gz), "Dial", rot=(math.pi / 2, 0, 0), verts=48)
cyl("VidrioManometro", .04, .004, (gx, -D / 2 - .036, gz), "Vidrio", rot=(math.pi / 2, 0, 0), verts=48)
for k in range(9):
    a = math.radians(-135 + k * 33.75)
    t = box("Marca", (.002, .002, .008), (gx + math.sin(a) * .03, -D / 2 - .034, gz + math.cos(a) * .03), "Perilla" if k > 6 else "Hierro", 0)
    t.rotation_euler = (0, a, 0)
needle_root = bpy.data.objects.new("Aguja", None); scn.collection.objects.link(needle_root)
needle_root.location = (gx, -D / 2 - .035, gz)
ag = box("AgujaMesh", (.003, .002, .034), (gx, -D / 2 - .035, gz + .014), "Perilla", 0)
parent(ag, needle_root); needle_root.rotation_euler = (0, math.radians(70), 0)

# caños y válvula de vapor atrás
cyl("Cano", .018, .25, (-.12, D / 2 + .02, .03 + H + .08), "Hierro")
bpy.ops.mesh.primitive_torus_add(major_radius=.06, minor_radius=.018, location=(-.06, D / 2 + .02, .03 + H + .205), rotation=(math.pi / 2, 0, 0))
codo = bpy.context.object; codo.name = "Codo"; setmat(codo, "Hierro")
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="DESELECT"); bpy.ops.object.mode_set(mode="OBJECT")
for v in codo.data.vertices:
    v.select = v.co.z < -.001 or v.co.x < -.001
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.delete(type="VERT"); bpy.ops.object.mode_set(mode="OBJECT")
cyl("Valvula", .03, .02, (0, D / 2 + .02, .03 + H + .14), "Perilla", rot=(math.pi / 2, 0, 0), verts=12)

# sangre seca en la boca y la tabla
for i, (x, y, r) in enumerate([(.02, -D / 2 - .05, .05), (-.05, -D / 2 - .09, .028), (.08, -D / 2 - .07, .02), (.0, -D / 2 - .12, .015)]):
    c = cyl("Charco", r, .002, (x, y, .001), "Sangre", verts=24); c.scale = (1, .7 + .2 * (i % 2), 1)
for x, z in [(.03, .03 + H * .45 - .07), (-.02, .03 + H * .45 - .075)]:
    d = box("Chorreado", (.012, .002, .05), (x, -D / 2 - .007, z - .02), "Sangre", 0)

for o in bpy.data.objects:
    if o.type == "MESH" and o.parent is None and o.name not in ("Tabla",):
        parent(o, root)
    if o.type == "EMPTY" and o is not root:
        parent(o, root)
root.location = (0, 0, .0125)
for o in bpy.data.objects:
    if o.type == "MESH" and o.data.materials and o.data.materials[0].name not in ("Madera", "Sangre"):
        if o.name.startswith(("Remache", "Polea", "Eje", "Barra", "Perilla", "Cadena", "Cano", "Codo", "Manometro", "Esfera", "Vidrio", "Valvula")):
            bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.shade_smooth(); o.select_set(False)

# ---------- export GLB (solo la máquina) ----------
bpy.ops.object.select_all(action="DESELECT")
root.select_set(True)
for o in root.children_recursive: o.select_set(True)
bpy.data.objects["Tabla"].select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "cortadora.glb"), use_selection=True, export_apply=True, export_yup=True)

# ---------- escena de vista previa ----------
bpy.ops.mesh.primitive_plane_add(size=4, location=(0, 0, -.026)); mesa = bpy.context.object; setmat(mesa, "Mesa")
# vela
cyl("Vela", .025, .12, (-.42, -.25, .06 - .026), "Dial", verts=24)
bpy.ops.object.light_add(type="POINT", location=(-.42, -.25, .16)); vela = bpy.context.object
vela.data.energy = 18; vela.data.color = (1, .62, .3); vela.data.shadow_soft_size = .02
sphere("Llama", .012, (-.42, -.25, .145), "Perilla").data.materials[0] = mat("Fuego", lambda nt, b: (b.inputs["Emission Color"].__setattr__("default_value", (1, .55, .15, 1)), b.inputs["Emission Strength"].__setattr__("default_value", 30)))
bpy.ops.object.light_add(type="AREA", location=(.6, .7, .9)); rim = bpy.context.object
rim.data.energy = 25; rim.data.size = .6; rim.data.color = (.55, .65, 1); rim.rotation_euler = (math.radians(-50), math.radians(30), math.radians(140))
bpy.ops.object.light_add(type="SPOT", location=(0, -.3, 1.3)); top = bpy.context.object
top.data.energy = 40; top.data.spot_size = math.radians(45); top.data.color = (1, .85, .7); top.data.shadow_soft_size = .1
top.rotation_euler = (math.radians(12), 0, 0)

w = bpy.data.worlds.new("W"); scn.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (.008, .005, .005, 1)

bpy.ops.object.camera_add(location=(.62, -.95, .55)); cam = bpy.context.object; scn.camera = cam
cam.data.lens = 42; cam.data.dof.use_dof = True; cam.data.dof.aperture_fstop = 4
cam.data.dof.focus_distance = 1.1
tgt = bpy.data.objects.new("T", None); scn.collection.objects.link(tgt); tgt.location = (0, 0, .2)
c = cam.constraints.new("TRACK_TO"); c.target = tgt

scn.render.engine = "CYCLES"; scn.cycles.device = "CPU"; scn.cycles.samples = SAMPLES
scn.cycles.use_denoising = True
scn.render.resolution_x, scn.render.resolution_y = 1200, 800
scn.view_settings.view_transform = "AgX"; scn.view_settings.look = "AgX - Punchy" if "AgX - Punchy" in [l for l in bpy.types.ColorManagedViewSettings.bl_rna.properties["look"].enum_items.keys()] else "None"
scn.render.image_settings.file_format = "PNG"

def shot(name, loc, tgtz=.2, lens=42):
    cam.location = loc; tgt.location.z = tgtz; cam.data.lens = lens
    cam.data.dof.focus_distance = (Vector(loc) - Vector((0, 0, tgtz))).length
    scn.render.filepath = os.path.join(OUT, name); bpy.ops.render.render(write_still=True)

shot("cortadora_frente.png", (.95, -1.35, .75), .3, 40)
if "--extra" in sys.argv:
    shot("cortadora_detalle.png", (-.25, -.55, .32), .17, 55)
print("OK")
