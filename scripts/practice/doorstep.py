# The doorstep where every errand ends. usage: python doorstep.py <out dir> <scene> [<scene> ...]
# p0 to p13 are that many parcels on the step. "near" makes three pictures from one close camera: the
# parcel shut, the same parcel open, and the open one's front wall alone, so that whatever was
# bought can stand inside it.
import math, os, random, sys
args = sys.argv[1:]
sys.argv = [sys.argv[0], args[0]]
import bpy
from mathutils import Vector
from studio import *  # noqa: the modelling helpers

W, H = int(os.environ.get("W", "1600")), int(os.environ.get("H", "1000"))


def node_mat(name, build):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    build(m.node_tree, m.node_tree.nodes["Principled BSDF"])
    return m


def bricks(nt, b):
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Rotation"].default_value = (math.pi / 2, 0, 0)
    br = nt.nodes.new("ShaderNodeTexBrick")
    br.inputs["Scale"].default_value = 1.0
    br.inputs["Brick Width"].default_value = 0.44
    br.inputs["Row Height"].default_value = 0.15
    br.inputs["Mortar Size"].default_value = 0.011
    br.inputs["Mortar Smooth"].default_value = 0.3
    br.inputs["Color1"].default_value = (0.74, 0.73, 0.7, 1)
    br.inputs["Color2"].default_value = (0.66, 0.65, 0.62, 1)
    br.inputs["Mortar"].default_value = (0.55, 0.54, 0.51, 1)
    n = nt.nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = 26
    n.inputs["Detail"].default_value = 8
    bp = nt.nodes.new("ShaderNodeBump")
    bp.inputs["Strength"].default_value = 0.55
    bp.inputs["Distance"].default_value = 0.03
    bp.invert = True
    bp2 = nt.nodes.new("ShaderNodeBump")
    bp2.inputs["Strength"].default_value = 0.18
    bp2.inputs["Distance"].default_value = 0.02
    nt.links.new(tc.outputs["Object"], mp.inputs[0])
    nt.links.new(mp.outputs[0], br.inputs[0])
    nt.links.new(tc.outputs["Object"], n.inputs[0])
    nt.links.new(br.outputs["Color"], b.inputs["Base Color"])
    nt.links.new(br.outputs["Fac"], bp.inputs["Height"])
    nt.links.new(n.outputs[0], bp2.inputs["Height"])
    nt.links.new(bp.outputs[0], bp2.inputs["Normal"])
    nt.links.new(bp2.outputs[0], b.inputs["Normal"])
    b.inputs["Roughness"].default_value = 0.8


def tiles(nt, b):
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Rotation"].default_value = (0, 0, math.pi / 4)
    ch = nt.nodes.new("ShaderNodeTexChecker")
    ch.inputs["Scale"].default_value = 2.7
    ch.inputs["Color1"].default_value = (0.78, 0.76, 0.72, 1)
    ch.inputs["Color2"].default_value = (0.014, 0.014, 0.015, 1)
    n = nt.nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = 5
    r = nt.nodes.new("ShaderNodeMapRange")
    r.inputs["To Min"].default_value = 0.16
    r.inputs["To Max"].default_value = 0.42
    nt.links.new(tc.outputs["Object"], mp.inputs[0])
    nt.links.new(mp.outputs[0], ch.inputs[0])
    nt.links.new(ch.outputs[0], b.inputs["Base Color"])
    nt.links.new(tc.outputs["Object"], n.inputs[0])
    nt.links.new(n.outputs[0], r.inputs[0])
    nt.links.new(r.outputs[0], b.inputs["Roughness"])


CARD = TAPE = PAPER = INK = None


def carton(size, loc, turn):
    w, d, h = size
    e = bpy.data.objects.new("carton", None)
    bpy.context.scene.collection.objects.link(e)
    parts = [
        box("c", (w, d, h), (0, 0, h / 2), CARD, 0.012),
        box("t", (w * 1.002, 0.1, 0.004), (0, 0, h + 0.001), TAPE, 0),
        box("t2", (0.004, 0.1, h * 0.28), (w / 2 + 0.001, 0, h * 0.86), TAPE, 0),
        box("t3", (0.004, 0.1, h * 0.28), (-w / 2 - 0.001, 0, h * 0.86), TAPE, 0),
        box("seam", (w * 0.996, 0.004, 0.003), (0, 0, h + 0.0016), INK, 0),
    ]
    lw, lh = min(w * 0.42, 0.4), min(h * 0.55, 0.28)
    lx, lz = w * 0.2, h * 0.56
    parts.append(box("l", (lw, 0.004, lh), (lx, -d / 2 - 0.002, lz), PAPER, 0))
    random.seed(int(w * 1000 + h * 77))
    x = lx - lw * 0.4
    while x < lx + lw * 0.38:
        b = random.choice([0.006, 0.012, 0.018])
        parts.append(box("b", (b, 0.002, lh * 0.45), (x, -d / 2 - 0.0045, lz - lh * 0.16), INK, 0))
        x += b + random.choice([0.008, 0.014])
    parts.append(box("b", (lw * 0.55, 0.002, lh * 0.08), (lx - lw * 0.13, -d / 2 - 0.0045, lz + lh * 0.3), INK, 0))
    for o in parts:
        o.parent = e
    e.location = loc
    e.rotation_euler = (0, 0, math.radians(turn))


def opened(size, loc, turn):
    """The same carton with its flaps up and paper inside. Gives back the parts that stand in front."""
    w, d, h = size
    t = 0.014
    e = bpy.data.objects.new("carton", None)
    bpy.context.scene.collection.objects.link(e)
    inner = mat("inner", (0.36, 0.22, 0.115), 0.92)
    parts = [
        box("floor", (w, d, t), (0, 0, t / 2), inner, 0),
        box("back", (w, t, h), (0, d / 2, h / 2), CARD, 0.004),
        box("left", (t, d, h), (-w / 2, 0, h / 2), CARD, 0.004),
        box("right", (t, d, h), (w / 2, 0, h / 2), CARD, 0.004),
    ]

    def flap(name, wide, deep, at, rot):
        o = box(name, (wide, deep, t * 0.8), (0, 0, 0), CARD, 0.004)
        for v in o.data.vertices:
            v.co.y += deep / 2
        o.location, o.rotation_euler = at, rot
        return o

    parts.append(flap("backflap", w * 0.98, d * 0.46, (0, d / 2, h), (math.radians(62), 0, 0)))
    parts.append(flap("leftflap", d * 0.96, w * 0.3, (-w / 2, 0, h), (math.radians(28), 0, math.pi / 2)))
    parts.append(flap("rightflap", d * 0.96, w * 0.3, (w / 2, 0, h), (math.radians(20), 0, -math.pi / 2)))
    # Crumpled paper, packed high round the edges and low in the middle.
    import bmesh
    from mathutils import noise
    me = bpy.data.meshes.new("tissue")
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=150, y_segments=110, size=0.5)
    for v in bm.verts:
        x, y = v.co.x * w * 0.97, v.co.y * d * 0.97
        rim = max(abs(v.co.x), abs(v.co.y)) * 2
        q = Vector((x * 4.4, y * 4.4, 3.1))
        crease = abs(noise.noise(q)) + 0.5 * abs(noise.noise(q * 2.3)) + 0.25 * abs(noise.noise(q * 5.1))
        v.co = Vector((x, y, h * (0.42 + 0.5 * rim ** 2.2) + 0.13 * (crease - 0.35)))
    bm.to_mesh(me)
    bm.free()
    tissue = bpy.data.objects.new("tissue", me)
    link(tissue, mat("tissue", (0.86, 0.85, 0.82), 0.85))
    smooth(tissue, 24)
    parts.append(tissue)
    front = [box("front", (w, t, h), (0, -d / 2, h / 2), CARD, 0.004), flap("frontflap", w * 0.98, d * 0.4, (0, -d / 2, h), (math.radians(-34), 0, math.pi))]
    lw, lh = min(w * 0.42, 0.4), min(h * 0.55, 0.28)
    lx, lz = w * 0.2, h * 0.4
    front.append(box("l", (lw, 0.004, lh * 0.8), (lx, -d / 2 - 0.0095, lz), PAPER, 0))
    random.seed(int(w * 1000 + h * 77))
    x = lx - lw * 0.4
    while x < lx + lw * 0.38:
        b = random.choice([0.006, 0.012, 0.018])
        front.append(box("b", (b, 0.002, lh * 0.4), (x, -d / 2 - 0.0125, lz - lh * 0.1), INK, 0))
        x += b + random.choice([0.008, 0.014])
    for o in parts + front:
        o.parent = e
    e.location = loc
    e.rotation_euler = (0, 0, math.radians(turn))
    return front


B = (0.92, 0.7, 0.44)
STACK = [
    (B, (0.1, -0.98, 0.3), 7), (B, (-0.9, -0.9, 0.3), -6), (B, (1.1, -0.88, 0.3), -4),
    (B, (-0.4, -0.94, 0.745), 3), (B, (0.62, -0.92, 0.745), -8), (B, (0.12, -0.92, 1.19), 11),
    (B, (-1.6, -1.9, 0.0), 24), (B, (1.66, -1.95, 0.0), -19), (B, (1.6, -1.9, 0.445), -34),
    (B, (-1.56, -1.88, 0.445), 12), (B, (0.16, -0.9, 1.635), -7), (B, (-0.75, -2.35, 0.0), -12),
    (B, (1.63, -1.92, 0.89), -10),
]


def pile(name):
    if name == "two":
        return STACK[:1] + [((0.7, 0.56, 0.36), (0.04, -0.96, 0.745), -9)]
    return STACK[: int(name[1:])]


def door():
    global CARD, TAPE, PAPER, INK
    CARD = mat("card", (0.44, 0.26, 0.13), 0.88, noise=((0.5, 0.31, 0.165), 34, (1, 1, 1), 0.04))
    TAPE = mat("tape", (0.5, 0.33, 0.17), 0.3)
    PAPER = mat("paper", (0.88, 0.88, 0.86), 0.7)
    INK = mat("ink", (0.012, 0.012, 0.012), 0.7)
    gloss = mat("gloss", (0.007, 0.007, 0.008), 0.16, coat=0.7)
    white = mat("white", (0.82, 0.81, 0.78), 0.4)
    stone = mat("stone", (0.6, 0.58, 0.54), 0.7, noise=((0.72, 0.7, 0.66), 7, (1, 1, 1), 0.1))
    brass = mat("brass", (0.9, 0.6, 0.18), 0.17, 1.0)
    # The wall, in two halves and a lintel so the doorway is open.
    wall = node_mat("wall", bricks)
    for x in (-4.55, 4.55):
        o = box("wall", (6.6, 0.3, 7), (0, 0, 0), wall, 0)
        o.location = (x, 0.15, 3.4)
    o = box("wall", (2.6, 0.3, 2), (0, 0, 0), wall, 0)
    o.location = (0, 0.15, 5.9)
    # Frame.
    for x in (-1.22, 1.22):
        box("post", (0.34, 0.4, 4.9), (x, -0.02, 2.55), white, 0.03)
        box("plinth", (0.4, 0.46, 0.5), (x, -0.02, 0.55), white, 0.02)
    box("head", (2.9, 0.46, 0.3), (0, -0.03, 4.95), white, 0.03)
    # Door and its panels.
    box("door", (2.1, 0.12, 4.5), (0, 0.16, 2.55), gloss, 0.02)
    for x in (-0.5, 0.5):
        for z, h in ((1.02, 0.95), (2.86, 1.6), (4.2, 0.62)):
            box("mould", (0.78, 0.05, h), (x, 0.1, z), gloss, 0.025)
            box("panel", (0.62, 0.05, h - 0.16), (x, 0.075, z), gloss, 0.03)
    # Letterbox, knob, knocker and the house number.
    box("letter", (0.72, 0.05, 0.2), (0, 0.07, 1.78), brass, 0.02)
    box("flap", (0.58, 0.03, 0.11), (0, 0.04, 1.78), brass, 0.012)
    k = lathe("knob", [(0.05, 0), (0.05, 0.1), (0.12, 0.15), (0.13, 0.21), (0.08, 0.27), (0, 0.28)], brass, 64, 0.02)
    k.location, k.rotation_euler = (0.86, 0.1, 2.1), (math.pi / 2, 0, 0)
    p = lathe("rose", [(0, 0), (0.13, 0), (0.12, 0.05), (0, 0.07)], brass, 64, 0.01)
    p.location, p.rotation_euler = (0, 0.1, 3.36), (math.pi / 2, 0, 0)
    tube("ring", [(-0.17, 0.02, 3.12), (0, 0.02, 3.32), (0.17, 0.02, 3.12), (0, 0.0, 2.9)], 0.03, brass, cyclic=True)
    # Step, mat and tiled path.
    box("step", (3.6, 1.7, 0.3), (0, -0.72, 0.15), stone, 0.04)
    box("mat", (1.7, 0.86, 0.035), (0, -0.98, 0.31), mat("coir", (0.03, 0.026, 0.02), 1, noise=((0.06, 0.05, 0.035), 160, (1, 1, 1), 0.6)), 0.01)
    f = box("path", (15, 9, 0.1), (0, 0, 0), node_mat("tiles", tiles), 0)
    f.location = (0, -4.2, -0.05)
    # Two clipped trees in black pots.
    for x in (-2.35, 2.35):
        pot = lathe("pot", [(0, 0), (0.36, 0), (0.46, 0.7), (0.5, 0.72), (0.5, 0.82), (0.43, 0.82), (0.42, 0.7), (0, 0.7)], gloss, r=0.02)
        pot.location = (x, -0.72, 0)
        tube("trunk", [(x, -0.72, 0.6), (x + 0.02, -0.72, 1.3)], 0.045, WOOD((9, 9, 1)))
        me = bpy.data.meshes.new("leaf")
        me.from_pydata([(-0.035, 0, 0), (0, -0.018, 0.02), (0.035, 0, 0), (0, 0.075, 0.012)], [], [(0, 1, 3), (1, 2, 3)])
        green = mat("leaf", (0.018, 0.06, 0.014), 0.45, noise=((0.05, 0.13, 0.03), 9, (1, 1, 1), 0))
        me.materials.append(green)
        core = lathe("core", [(0, -0.5), (0.35, -0.36), (0.5, 0), (0.35, 0.36), (0, 0.5)], mat("shade", (0.006, 0.016, 0.005), 1), 32, 0.2)
        core.location = (x, -0.72, 1.72)
        random.seed(int(x * 10))
        for i in range(5200):
            z = random.uniform(-1, 1)
            a = random.uniform(0, 2 * math.pi)
            r = math.sqrt(1 - z * z)
            v = Vector((r * math.cos(a), r * math.sin(a), z))
            o = bpy.data.objects.new("leaf", me)
            o.location = Vector((x, -0.72, 1.72)) + v * random.uniform(0.46, 0.57)
            o.rotation_euler = (v.to_track_quat("Z", "Y").to_euler().x + random.uniform(-0.9, 0.9), v.to_track_quat("Z", "Y").to_euler().y + random.uniform(-0.9, 0.9), random.uniform(0, 6))
            k = random.uniform(1.2, 2.0)
            o.scale = (k, k, k)
            bpy.context.scene.collection.objects.link(o)


def daylight(s, year=0.0):
    bg = s.world.node_tree.nodes["Background"]
    high = (1 - math.cos(2 * math.pi * year)) / 2
    bg.inputs[0].default_value = (0.72, 0.82, 1, 1)
    bg.inputs[1].default_value = 0.52 + 0.2 * high
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy, sun.angle, sun.color = 4.4 + 0.7 * high, 0.02, (1, 0.88 + 0.08 * high, 0.7 + 0.22 * high)
    so = bpy.data.objects.new("sun", sun)
    so.rotation_euler = (math.radians(58 - 20 * high), 0, math.radians(-44 + 62 * year))
    s.collection.objects.link(so)


def shoot(name, mode="RGB"):
    s = bpy.context.scene
    s.render.image_settings.color_mode = mode
    s.render.filepath = os.path.join(args[0], "door-" + name + ".png")
    bpy.ops.render.render(write_still=True)
    print("made", name, flush=True)


for scene in args[1:]:
    s = fresh()
    s.render.film_transparent = False
    s.render.resolution_x, s.render.resolution_y = W, H
    door()
    daylight(s, (int(scene[1:]) - 1) / 13 if scene[0] == "p" and scene != "p0" else 0)
    if scene != "near":
        for c in pile(scene):
            carton(*c)
        camera((0, -11.2, 2.15), (0, 0, 1.78), 52)
        shoot(scene)
        continue
    spot = ((1.24, 0.8, 0.56), (0, -0.98, 0.33), -5)
    camera((0.1, -6.2, 2.75), (0.02, -0.85, 1.06), 58)
    kept = set(s.collection.objects)
    carton(*spot)
    shoot("shut")
    for o in set(s.collection.objects) - kept:
        bpy.data.objects.remove(o)
    front = opened(*spot)
    shoot("open")
    s.render.film_transparent = True
    for o in s.collection.objects:
        if o not in front:
            o.visible_camera = False
    shoot("front", "RGBA")
