# Product photographs for the practice street, modelled and rendered from nothing.
# usage: python studio.py <out dir> <name>[-window|-bench] [<name> ...]
# A plain name is a cut-out on nothing. "-window" is the department store's photograph, in window
# light. "-bench" is the hardware shop's, snapped on the counter with a flash.
import math, os, sys
import bpy, bmesh
from mathutils import Vector

OUT = sys.argv[1]
NAMES = sys.argv[2:]
SIZE = int(os.environ.get("SIZE", "900"))
SAMPLES = int(os.environ.get("SAMPLES", "160"))


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = SAMPLES
    s.cycles.use_denoising = True
    s.cycles.caustics_reflective = False
    s.cycles.caustics_refractive = False
    s.render.film_transparent = True
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGBA"
    s.view_settings.view_transform = "AgX"
    s.view_settings.look = "AgX - Medium High Contrast"
    s.view_settings.exposure = -0.3
    w = bpy.data.worlds.new("w")
    s.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.9, 0.92, 0.95, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.34
    return s


def mat(name, color, rough=0.4, metal=0.0, coat=0.0, bump=None, brushed=False, noise=None, emit=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    if emit:
        b.inputs["Emission Color"].default_value = (*color, 1)
        b.inputs["Emission Strength"].default_value = emit
    if brushed:
        b.inputs["Anisotropic"].default_value = 0.75
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = brushed if isinstance(brushed, tuple) else (4, 4, 260)
        n = nt.nodes.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = 3
        r = nt.nodes.new("ShaderNodeMapRange")
        r.inputs["To Min"].default_value = max(rough - 0.09, 0.04)
        r.inputs["To Max"].default_value = rough + 0.12
        nt.links.new(tc.outputs["Object"], mp.inputs[0])
        nt.links.new(mp.outputs[0], n.inputs[0])
        nt.links.new(n.outputs[0], r.inputs[0])
        nt.links.new(r.outputs[0], b.inputs["Roughness"])
    if noise:
        # noise: (second colour, scale, stretch, bump strength)
        c2, scale, stretch, strength = noise
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = stretch
        n = nt.nodes.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = 8
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.35
        ramp.color_ramp.elements[1].position = 0.68
        ramp.color_ramp.elements[0].color = (*color, 1)
        ramp.color_ramp.elements[1].color = (*c2, 1)
        nt.links.new(tc.outputs["Object"], mp.inputs[0])
        nt.links.new(mp.outputs[0], n.inputs[0])
        nt.links.new(n.outputs[0], ramp.inputs[0])
        nt.links.new(ramp.outputs[0], b.inputs["Base Color"])
        if strength:
            bp = nt.nodes.new("ShaderNodeBump")
            bp.inputs["Strength"].default_value = strength
            bp.inputs["Distance"].default_value = 0.02
            nt.links.new(n.outputs[0], bp.inputs["Height"])
            nt.links.new(bp.outputs[0], b.inputs["Normal"])
    return m


def link(obj, m):
    bpy.context.scene.collection.objects.link(obj)
    if m:
        obj.data.materials.append(m)
    return obj


def smooth(obj, angle=35):
    for p in obj.data.polygons:
        p.use_smooth = True
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
    obj.select_set(False)
    return obj


def rounded(points, r=0.02, steps=5):
    """Round every inner corner of an open outline."""
    out = [points[0]]
    for a, b, c in zip(points, points[1:], points[2:]):
        a, b, c = Vector(a), Vector(b), Vector(c)
        u, v = a - b, c - b
        d = min(r, u.length * 0.45, v.length * 0.45)
        p, q = b + u.normalized() * d, b + v.normalized() * d
        for i in range(steps + 1):
            t = i / steps
            out.append(tuple((1 - t) ** 2 * p + 2 * t * (1 - t) * b + t * t * q))
    out.append(points[-1])
    return out


def lathe(name, profile, m, segs=160, r=0.02, angle=35):
    """Spin an outline of (radius, height) round the upright axis."""
    prof = rounded(profile, r) if r else profile
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    rings = []
    for rad, z in prof:
        if rad < 1e-5:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((rad * math.cos(2 * math.pi * i / segs), rad * math.sin(2 * math.pi * i / segs), z)) for i in range(segs)])
    for a, b in zip(rings, rings[1:]):
        for i in range(segs):
            j = (i + 1) % segs
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                bm.faces.new((a[0], b[j], b[i]))
            elif len(b) == 1:
                bm.faces.new((a[i], a[j], b[0]))
            else:
                bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    return smooth(link(bpy.data.objects.new(name, me), m), angle)


def tube(name, pts, radius, m, flat=1.0, cyclic=False):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.resolution_u = 24
    cu.bevel_depth = radius
    cu.bevel_resolution = 8
    cu.use_fill_caps = True
    sp = cu.splines.new("BEZIER")
    sp.bezier_points.add(len(pts) - 1)
    for bp, p in zip(sp.bezier_points, pts):
        bp.co = p[:3]
        bp.radius = p[3] if len(p) > 3 else 1
        bp.handle_left_type = bp.handle_right_type = "AUTO"
    sp.use_cyclic_u = cyclic
    o = link(bpy.data.objects.new(name, cu), m)
    if flat != 1.0:
        o.scale.z = flat
    return o


def box(name, size, loc, m, bevel=0.02, rot=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    bm.to_mesh(me)
    bm.free()
    o = link(bpy.data.objects.new(name, me), m)
    o.location = loc
    o.rotation_euler = rot
    if bevel:
        md = o.modifiers.new("b", "BEVEL")
        md.width = bevel
        md.segments = 4
    return smooth(o, 40) if bevel else o


def area(loc, size, power, target=(0, 0, 0.6), color=(1, 1, 1), size_y=None):
    l = bpy.data.lights.new("a", "AREA")
    l.shape = "RECTANGLE"
    l.size = size
    l.size_y = size_y or size
    l.energy = power
    l.color = color
    o = bpy.data.objects.new("a", l)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(o)
    return o


def camera(loc, target, lens=85):
    global AIM
    AIM = (Vector(loc), Vector(target), lens)
    c = bpy.data.cameras.new("c")
    c.lens = lens
    o = bpy.data.objects.new("c", c)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(o)
    bpy.context.scene.camera = o
    return o


def table():
    me = bpy.data.meshes.new("floor")
    me.from_pydata([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)])
    o = link(bpy.data.objects.new("floor", me), mat("floor", (0.8, 0.8, 0.8), 0.9))
    o.is_shadow_catcher = True


def studio():
    table()
    area((-3.2, -1.6, 3.6), 2.6, 230)
    area((3.4, -0.6, 2.4), 1.1, 90, size_y=3.4)
    area((0.4, 3.2, 3.2), 2.8, 150)
    # Two dark flags, so shiny metal has an edge to show.
    for x in (-2.6, 2.7):
        f = box("flag", (0.05, 2.2, 3), (x, 1.4, 1.4), mat("flag", (0.01, 0.01, 0.01), 1), 0)
        f.visible_camera = False
        f.visible_shadow = False
        # Without this the table picks up a grey line where the flag stands on it.
        f.visible_diffuse = False


def retake(turn, rise, near=1.0, lens=1.0, lean=0.0):
    """Moves the camera round the same thing: degrees round it, how high, how close, how crooked."""
    loc, target, mm = AIM
    away = loc - target
    d = away.length * near
    a = math.atan2(away.y, away.x) + math.radians(turn)
    up = math.radians(rise)
    c = camera(target + Vector((d * math.cos(up) * math.cos(a), d * math.cos(up) * math.sin(a), d * math.sin(up))), target, mm * lens)
    c.rotation_euler.rotate_axis("Z", math.radians(lean))


def window():
    """A pale plaster corner with the sun coming through a window, low and from the left."""
    s = bpy.context.scene
    s.render.film_transparent = False
    s.view_settings.exposure = 0.25
    plaster = mat("plaster", (0.55, 0.555, 0.47), 0.9, noise=((0.61, 0.61, 0.525), 5, (1, 1, 1), 0.1))
    me = bpy.data.meshes.new("sweep")
    bm = bmesh.new()
    rows = []
    for i in range(33):
        t = i / 32
        if t < 0.3:
            y, z = -9 + t / 0.3 * 11.2, 0
        elif t < 0.6:
            a = (t - 0.3) / 0.3 * math.pi / 2
            y, z = 2.2 + 1.6 * math.sin(a), 1.6 - 1.6 * math.cos(a)
        else:
            y, z = 3.8, 1.6 + (t - 0.6) / 0.4 * 9
        rows.append([bm.verts.new((x, y, z)) for x in (-12, 12)])
    for a, b in zip(rows, rows[1:]):
        bm.faces.new((a[0], a[1], b[1], b[0]))
    bm.to_mesh(me)
    bm.free()
    smooth(link(bpy.data.objects.new("sweep", me), plaster), 60)
    w = s.world.node_tree.nodes["Background"]
    w.inputs[0].default_value = (0.93, 0.95, 0.94, 1)
    w.inputs[1].default_value = 0.62
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy, sun.angle, sun.color = 4.6, 0.02, (1, 0.88, 0.7)
    so = bpy.data.objects.new("sun", sun)
    toward = Vector((0.82, 0.62, -0.5)).normalized()
    so.rotation_euler = toward.to_track_quat("-Z", "Y").to_euler()
    s.collection.objects.link(so)
    # The window: a big board with four panes cut out of it, standing across the light.
    middle = Vector((0.15, 0.1, 1.15)) - toward * 7
    turn = toward.to_track_quat("-Z", "Y")
    frame = bpy.data.objects.new("frame", None)
    s.collection.objects.link(frame)
    frame.location, frame.rotation_mode, frame.rotation_quaternion = middle, "QUATERNION", turn
    dark = mat("dark", (0.02, 0.02, 0.02), 1)
    for size, at in (
        ((8, 9, 0.05), (-5.75, 0, 0)), ((8, 9, 0.05), (5.75, 0, 0)), ((3.6, 5, 0.05), (0, 4.6, 0)), ((3.6, 5, 0.05), (0, -4.45, 0)),
        ((0.13, 4.4, 0.05), (0, 0, 0)), ((3.6, 0.13, 0.05), (0, 0.15, 0)),
    ):
        b = box("bar", size, at, dark, 0)
        b.parent = frame
        b.visible_camera = b.visible_glossy = b.visible_diffuse = False
    area((-3.4, -4.5, 3), 3, 70)
    retake(-14, max(math.degrees(math.asin((AIM[0] - AIM[1]).normalized().z)) * 0.62, 9), 1.12)


def bench():
    """The shop counter: old boards, a phone and its flash."""
    s = bpy.context.scene
    s.render.film_transparent = False
    s.view_settings.look = "AgX - High Contrast"
    s.view_settings.exposure = 0.05
    import random
    random.seed(11)
    for i in range(-9, 12):
        tone = random.uniform(0.75, 1.15)
        wood = mat("board", (0.17 * tone, 0.13 * tone, 0.095 * tone), 0.6, noise=((0.44 * tone, 0.37 * tone, 0.29 * tone), 2.6, (0.5, 10, 10), 0.3))
        o = box("board", (30, 0.985, 0.2), (random.uniform(-4, 4), i * 1.0 + 0.3, -0.1), wood, 0.02)
        o.rotation_euler.z = 0
    w = s.world.node_tree.nodes["Background"]
    w.inputs[0].default_value = (1, 0.9, 0.76, 1)
    w.inputs[1].default_value = 0.4
    base = math.degrees(math.asin((AIM[0] - AIM[1]).normalized().z))
    retake(24, max(base + 17, 40), 1.02, 1.0, -4)
    loc = AIM[0] - Vector((0, 0, 0))
    near = loc + (AIM[1] - loc) * 0.42
    area(tuple(near + Vector((0.5, 0.3, 0.7))), 0.3, 520, tuple(AIM[1]), (1, 0.99, 0.97))
    area((4, 5, 5), 2.5, 120, (0, 0, 0.5), (1, 0.86, 0.68))


STEEL = lambda **k: mat("steel", (0.72, 0.72, 0.73), 0.2, 1.0, **k)
BRASS = lambda: mat("brass", (0.83, 0.58, 0.2), 0.2, 1.0, brushed=(3, 3, 90))
BLACK = lambda rough=0.38: mat("black", (0.012, 0.012, 0.013), rough)
WOOD = lambda s=(1, 14, 14): mat("wood", (0.36, 0.17, 0.07), 0.45, noise=((0.56, 0.31, 0.14), 3, s, 0.08))


def pan(body, inner, handle, wood):
    lathe("pan", [(0, 0.0), (0.98, 0.0), (1.3, 0.34), (1.33, 0.35), (1.34, 0.33), (1.02, -0.05), (0, -0.05)][::-1], body, r=0.05)
    lathe("inner", [(0, 0.004), (0.975, 0.004), (1.285, 0.335)], inner, r=0.05)
    a = tube("h", [(1.27, 0, 0.27, 1.2), (1.6, 0, 0.42, 1.0), (2.2, 0, 0.56, 1.15), (3.0, 0, 0.58, 1.35)], 0.1, handle, flat=0.8)
    if wood:
        tube("collar", [(1.2, 0, 0.22), (1.55, 0, 0.33)], 0.075, STEEL())
    for y in (-0.05, 0.05):
        o = lathe("rivet", [(0, 0.03), (0.03, 0.02), (0.04, 0)], STEEL(), 24)
        o.location = (1.17, y, 0.24)
        o.rotation_euler = (0, -0.9, 0)
    ob = [o for o in bpy.context.scene.objects if o.type in ("MESH", "CURVE") and o.name not in ("floor",) and not o.name.startswith("flag")]
    e = bpy.data.objects.new("turn", None)
    bpy.context.scene.collection.objects.link(e)
    for o in ob:
        o.parent = e
    e.rotation_euler = (0, 0, math.radians(-38))
    e.location = (-0.5, 0.35, 0.05)
    camera((0.35, -8.6, 5.6), (0.3, -0.05, 0.12), 80)


def flask(body, cap, cream):
    lathe("body", [(0, 0), (0.44, 0), (0.46, 0.04), (0.46, 1.62), (0.4, 1.8), (0.31, 1.88), (0.31, 1.93), (0, 1.93)], body, r=0.05)
    lathe("band", [(0.464, 0.0), (0.468, 0.02), (0.468, 0.09), (0.464, 0.11)], STEEL(brushed=True), r=0)
    if cream:
        lathe("cap", [(0.33, 1.9), (0.34, 1.92), (0.34, 2.16), (0.3, 2.2), (0, 2.2)], cap, r=0.03)
        tube("loop", [(0.0, -0.26, 2.18), (0, -0.2, 2.45), (0, 0.2, 2.45), (0, 0.26, 2.18)], 0.045, cap)
    else:
        lathe("cap", [(0.36, 1.9), (0.375, 1.92), (0.36, 2.42), (0.33, 2.47), (0, 2.47)], cap, r=0.04)
        lathe("ring", [(0.32, 1.86), (0.385, 1.87), (0.385, 1.92), (0.32, 1.93)], BLACK(), r=0.01)
    camera((0.9, -8.4, 2.6), (0, 0, 1.2), 88)


def lamp(shade, metal, dome):
    lathe("base", [(0, 0), (0.55, 0), (0.57, 0.03), (0.55, 0.09), (0, 0.1)], metal, r=0.02)
    if dome:
        tube("stem", [(-0.25, 0, 0.08), (-0.25, 0, 1.1), (-0.12, 0, 1.75), (0.3, 0, 1.98), (0.62, 0, 1.8)], 0.032, metal)
        s = lathe("shade", [(0.06, 0.34), (0.2, 0.33), (0.38, 0.22), (0.5, 0.02), (0.49, 0.02), (0.37, 0.2), (0.19, 0.31), (0, 0.32)], shade, r=0.03)
        s.location = (0.62, 0, 1.48)
        s.rotation_euler = (0, 0.22, 0)
        b = lathe("bulb", [(0, -0.02), (0.1, 0.02), (0.13, 0.1), (0.08, 0.22), (0, 0.24)], mat("bulb", (1, 0.86, 0.6), 0.3, emit=9), 48)
        b.location = (0.62, 0, 1.5)
    else:
        lathe("stem", [(0.03, 0.09), (0.03, 1.35)], metal, 48, 0)
        lathe("shade", [(0.62, 1.2), (0.36, 2.0), (0.352, 2.0), (0.61, 1.2)], shade, r=0)
        b = lathe("bulb", [(0, 1.32), (0.12, 1.4), (0.12, 1.55), (0, 1.66)], mat("bulb", (1, 0.86, 0.6), 0.3, emit=16), 48)
    camera((0.8, -8.6, 2.5), (0.15 if dome else 0, 0, 1.03), 84)


def kettle(body, knob, enamel):
    lathe("body", [(0, 0), (0.92, 0), (0.98, 0.05), (0.96, 0.3), (0.78, 0.86), (0.5, 1.08), (0.46, 1.1), (0, 1.1)], body, r=0.1)
    lathe("lid", [(0.47, 1.1), (0.46, 1.13), (0.2, 1.21), (0, 1.22)], body, r=0.03)
    lathe("knob", [(0.05, 1.2), (0.05, 1.27), (0.12, 1.32), (0.12, 1.38), (0, 1.42)], knob, 64, 0.03)
    tube("spout", [(0.72, 0, 0.5, 1.35), (1.05, 0, 0.72, 1.05), (1.24, 0, 1.02, 0.8)], 0.14, body)
    tube("handle", [(-0.66, 0, 0.98), (-0.6, 0, 1.6), (0, 0, 1.95), (0.6, 0, 1.6), (0.66, 0, 0.98)], 0.035, STEEL())
    tube("grip", [(-0.42, 0, 1.8), (0, 0, 1.955), (0.42, 0, 1.8)], 0.075, knob)
    if enamel:
        lathe("rim", [(0.985, 0.03), (0.992, 0.05), (0.985, 0.08)], mat("rim", (0.02, 0.05, 0.16), 0.25), r=0)
    camera((0.9, -8.6, 3.0), (0.12, 0, 0.92), 84)


def tin(paper, band, lid, dots):
    lathe("tin", [(0, 0), (0.6, 0), (0.6, 0.03), (0.585, 0.05), (0.585, 1.5), (0.6, 1.52), (0.6, 1.55), (0, 1.55)], paper, r=0.012)
    lathe("lid", [(0.605, 1.42), (0.615, 1.43), (0.615, 1.62), (0.59, 1.65), (0.54, 1.62), (0, 1.62)], lid, r=0.012)
    lathe("band", [(0.5865, 0.34), (0.588, 0.35), (0.588, 0.9), (0.5865, 0.91)], band, r=0)
    # A ring of beans scattered at the foot.
    bean = mat("bean", (0.09, 0.035, 0.015) if not dots else (0.2, 0.09, 0.035), 0.32)
    import random
    random.seed(4)
    for i in range(26):
        me = bpy.data.meshes.new("bean")
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=16, radius=0.075)
        for v in bm.verts:
            v.co = Vector((v.co.x * 1.35, v.co.y * 0.92, v.co.z * 0.62))
            if v.co.z > 0 and abs(v.co.y) < 0.012:
                v.co.z -= 0.02
        bm.to_mesh(me)
        bm.free()
        o = smooth(link(bpy.data.objects.new("bean", me), bean), 80)
        a = random.uniform(-2.9, -0.2)
        d = random.uniform(0.72, 1.25)
        o.location = (d * math.cos(a) * 1.1, d * math.sin(a) * 0.8, 0.046)
        o.rotation_euler = (random.uniform(-0.2, 0.2), random.uniform(-0.2, 0.2), random.uniform(0, 6))
    camera((0.8, -8.4, 3.0), (0, -0.1, 0.78), 90)


def mug(glaze, inner):
    lathe("mug", [(0, 0), (0.4, 0), (0.5, 0.06), (0.52, 0.9), (0.5, 0.92), (0.47, 0.9), (0.45, 0.1), (0, 0.07)], glaze, r=0.03)
    tube("ear", [(0.49, 0, 0.72), (0.8, 0, 0.72), (0.84, 0, 0.42), (0.49, 0, 0.24)], 0.062, glaze)
    camera((0.9, -7.6, 3.4), (0.13, 0, 0.42), 108)


def vase(glaze):
    lathe("vase", [(0, 0), (0.36, 0), (0.62, 0.42), (0.6, 0.82), (0.26, 1.28), (0.19, 1.5), (0.27, 1.72), (0.24, 1.72), (0.15, 1.5), (0.15, 1.3)], glaze, r=0.16)
    camera((0.7, -8.4, 2.4), (0, 0, 0.86), 100)


def bowl(glaze, inner):
    lathe("bowl", [(0, 0.0), (0.34, 0.0), (0.34, 0.07), (0.78, 0.3), (0.95, 0.62), (0.92, 0.62), (0.74, 0.33), (0.3, 0.12), (0, 0.1)], glaze, r=0.05)
    camera((0.6, -8.2, 4.2), (0, 0, 0.26), 105)


def candle(glass, wax):
    lathe("jar", [(0, 0), (0.44, 0), (0.46, 0.04), (0.46, 0.95), (0.44, 0.96), (0.43, 0.95), (0.43, 0.82), (0, 0.82)], glass, r=0.02)
    lathe("wax", [(0, 0.83), (0.2, 0.832), (0.43, 0.85)], wax, r=0)
    tube("wick", [(0, 0, 0.82), (0.005, 0, 0.9), (0.02, 0, 0.98)], 0.012, BLACK(0.9))
    lathe("label", [(0.4615, 0.28), (0.463, 0.29), (0.463, 0.66), (0.4615, 0.67)], mat("label", (0.85, 0.83, 0.78), 0.8), r=0)
    camera((0.7, -8.0, 3.2), (0, 0, 0.45), 118)


def moka(metal, grip):
    lathe("foot", [(0, 0), (0.5, 0), (0.52, 0.03), (0.4, 0.62), (0.42, 0.66), (0, 0.66)], metal, 8, 0.01, 20)
    lathe("top", [(0.4, 0.66), (0.42, 0.7), (0.38, 0.78), (0.52, 1.42), (0.5, 1.44), (0, 1.52)], metal, 8, 0.01, 20)
    lathe("knob", [(0.04, 1.5), (0.04, 1.56), (0.09, 1.6), (0.08, 1.7), (0, 1.72)], grip, 32, 0.02)
    tube("ear", [(-0.46, 0, 1.3), (-0.8, 0, 1.36), (-0.88, 0, 0.98), (-0.8, 0, 0.72)], 0.06, grip)
    tube("lip", [(0.42, 0, 1.2, 1.6), (0.56, 0, 1.4, 0.7)], 0.07, metal)
    camera((0.7, -8.4, 2.9), (-0.1, 0, 0.82), 98)


def saucepan(metal, knob):
    lathe("pan", [(0, 0), (0.8, 0), (0.84, 0.05), (0.84, 0.72), (0.87, 0.74), (0.86, 0.75), (0, 0.75)], metal, r=0.05)
    lathe("lid", [(0.85, 0.75), (0.84, 0.78), (0.4, 0.92), (0, 0.95)], metal, r=0.03)
    lathe("knob", [(0.05, 0.93), (0.05, 1.0), (0.14, 1.04), (0.14, 1.09), (0, 1.11)], knob, 48, 0.02)
    tube("h", [(0.82, 0, 0.55), (1.1, 0, 0.66), (1.9, 0, 0.74)], 0.075, metal, flat=0.9)
    for o in list(bpy.context.scene.objects):
        if o.name[:3] in ("pan", "lid", "kno", "h"):
            o.rotation_euler.z = math.radians(-28)
    camera((0.6, -8.6, 3.6), (0.38, -0.2, 0.44), 88)


def stool(seat):
    lathe("seat", [(0, 0.98), (0.62, 0.98), (0.66, 1.02), (0.66, 1.08), (0.6, 1.11), (0, 1.09)], seat, r=0.03)
    for i in range(3):
        a = 2 * math.pi * i / 3 + 0.5
        tube("leg", [(0.4 * math.cos(a), 0.4 * math.sin(a), 1.0, 1.1), (0.66 * math.cos(a), 0.66 * math.sin(a), 0.02, 0.75)], 0.06, seat)
    camera((0.7, -8.4, 2.8), (0, 0, 0.56), 92)


def jar(glass, lid):
    lathe("jar", [(0, 0), (0.5, 0), (0.55, 0.06), (0.55, 0.95), (0.44, 1.1), (0.44, 1.18), (0, 1.18)], glass, r=0.05)
    lathe("lid", [(0.47, 1.16), (0.49, 1.18), (0.49, 1.34), (0.46, 1.37), (0, 1.37)], lid, r=0.02)
    camera((0.7, -8.4, 2.8), (0, 0, 0.68), 104)


def sponges(foam, scour, paper):
    # Ten of them, two stacks of five, held by a paper band.
    turn = 0.42
    ax = (math.cos(turn), math.sin(turn))
    for i in range(10):
        side, up = (-0.53 if i % 2 else 0.53), 0.17 + (i // 2) * 0.262
        sway = 0.012 * ((i * 7) % 5 - 2)
        x, y = side * ax[0] + sway, side * ax[1]
        box(f"foam{i}", (1.02, 0.7, 0.185), (x, y, up - 0.02), foam, 0.04, (0, 0, turn))
        box(f"scour{i}", (1.02, 0.7, 0.06), (x, y, up + 0.098), scour, 0.015, (0, 0, turn))
    box("band", (0.62, 0.74, 1.35), (0, 0, 0.675), paper, 0.02, (0, 0, turn))
    camera((0.9, -8.4, 3.6), (0, 0, 0.64), 88)


def casserole(enamel, knob):
    lathe("pot", [(0, 0), (0.82, 0), (0.95, 0.1), (0.98, 0.78), (1.0, 0.8), (0, 0.8)], enamel, r=0.07)
    lathe("lid", [(1.01, 0.79), (1.01, 0.84), (0.9, 0.92), (0.4, 1.05), (0, 1.08)], enamel, r=0.05)
    lathe("knob", [(0.06, 1.06), (0.06, 1.12), (0.17, 1.16), (0.17, 1.22), (0, 1.25)], knob, 64, 0.02)
    for k in (-1, 1):
        tube("ear", [(k * 0.94, -0.26, 0.66), (k * 1.2, -0.2, 0.68), (k * 1.2, 0.2, 0.68), (k * 0.94, 0.26, 0.66)], 0.065, enamel)
    camera((0.8, -8.6, 3.4), (0, 0, 0.52), 82)


def mill(wood, metal):
    lathe("mill", [(0, 0), (0.34, 0), (0.36, 0.05), (0.3, 0.22), (0.2, 0.62), (0.2, 0.9), (0.27, 1.18), (0.28, 1.28), (0, 1.28)], wood, r=0.06)
    lathe("ring", [(0.25, 1.27), (0.265, 1.29), (0.25, 1.33), (0, 1.33)], metal, r=0.01)
    lathe("head", [(0, 1.32), (0.26, 1.33), (0.29, 1.42), (0.25, 1.62), (0.12, 1.74), (0, 1.76)], wood, r=0.06)
    lathe("nut", [(0, 1.75), (0.045, 1.76), (0.055, 1.82), (0, 1.87)], metal, 48, 0.02)
    camera((0.8, -8.4, 2.6), (0, 0, 0.93), 92)


def teapot(glaze, grip):
    lathe("pot", [(0, 0), (0.42, 0), (0.44, 0.05), (0.78, 0.4), (0.74, 0.78), (0.38, 1.02), (0.36, 1.04), (0, 1.04)], glaze, r=0.18)
    lathe("lid", [(0.37, 1.02), (0.36, 1.07), (0.16, 1.14), (0, 1.15)], glaze, r=0.03)
    lathe("knob", [(0.05, 1.13), (0.05, 1.18), (0.1, 1.23), (0.08, 1.3), (0, 1.31)], grip, 48, 0.03)
    tube("spout", [(0.66, 0, 0.42, 1.5), (0.98, 0, 0.66, 1.0), (1.18, 0, 0.98, 0.72)], 0.11, glaze)
    tube("ear", [(-0.62, 0, 0.84), (-1.02, 0, 0.92), (-1.14, 0, 0.56), (-0.72, 0, 0.34)], 0.06, glaze)
    camera((0.8, -8.4, 3.0), (0.02, 0, 0.6), 90)


def board(wood, cord):
    o = box("board", (2.5, 1.35, 0.14), (0, 0, 0.075), wood, 0.05)
    h = lathe("hole", [(0, 0.08), (0.09, 0.08), (0.09, 0.152), (0, 0.152)], mat("shadow", (0.03, 0.016, 0.008), 1), 48, 0)
    h.location = (1.02, 0, 0)
    c = tube("cord", [(1.02, 0, 0.16), (1.3, -0.12, 0.17), (1.62, 0.02, 0.03), (1.42, 0.2, 0.05), (1.03, 0.03, 0.17)], 0.028, cord)
    e = bpy.data.objects.new("turn", None)
    bpy.context.scene.collection.objects.link(e)
    for x in (o, h, c):
        x.parent = e
    e.rotation_euler = (0, 0, math.radians(-24))
    camera((0.3, -8.6, 5.4), (0.08, 0, 0.05), 92)


def rolls(paper, core):
    def roll(x, y, z):
        o = lathe("roll", [(0.13, 0), (0.13, 0.62), (0.16, 0.64), (0.36, 0.64), (0.38, 0.62), (0.38, 0.02), (0.36, 0), (0.13, 0)], paper, 96, 0.015)
        o.location = (x, y, z)
        t = lathe("core", [(0.128, 0.005), (0.128, 0.635)], core, 64, 0)
        t.location = (x, y, z)
    for layer, places in enumerate(((-0.8, 0, 0.8), (-0.4, 0.4), (0,))):
        for x in places:
            for y in (-0.4, 0.4) if layer < 2 else (0,):
                roll(x, y, layer * 0.645)
    camera((0.9, -8.6, 3.4), (0, 0, 0.92), 78)


def tubs(body, lid):
    for i, (w, d, x) in enumerate(((1.9, 1.25, 0), (1.62, 1.08, 0.03), (1.34, 0.9, -0.04))):
        z = i * 0.6
        box("tub", (w, d, 0.5), (x, 0, z + 0.25), body, 0.09, (0, 0, 0.22))
        box("lid", (w * 1.05, d * 1.06, 0.09), (x, 0, z + 0.54), lid, 0.035, (0, 0, 0.22))
    camera((0.9, -8.6, 3.4), (0, 0, 0.86), 80)


def torch(body, glass):
    parts = [
        lathe("body", [(0, 0), (0.17, 0), (0.19, 0.03), (0.19, 1.25), (0.2, 1.3), (0.33, 1.58), (0.34, 1.86), (0.31, 1.88), (0.29, 1.84), (0, 1.8)], body, r=0.02),
        lathe("glass", [(0, 1.82), (0.29, 1.83)], glass, r=0),
        box("switch", (0.12, 0.05, 0.3), (0, -0.19, 1.0), mat("red", (0.6, 0.03, 0.02), 0.4), 0.02),
    ]
    for i in range(7):
        parts.append(lathe("grip", [(0.19, 0.18 + i * 0.08), (0.205, 0.2 + i * 0.08), (0.19, 0.23 + i * 0.08)], body, 96, 0))
    e = bpy.data.objects.new("turn", None)
    bpy.context.scene.collection.objects.link(e)
    for o in parts:
        o.parent = e
    e.rotation_euler = (0, math.radians(86), math.radians(-32))
    e.location = (-0.78, 0.5, 0.21)
    camera((0.4, -8.6, 3.6), (0.02, 0, 0.18), 104)


def bulb(glass, metal):
    lathe("glass", [(0.2, 0.44), (0.24, 0.52), (0.52, 1.0), (0.5, 1.32), (0.26, 1.56), (0, 1.6)], glass, r=0.16)
    lathe("cap", [(0, 0), (0.08, 0.01), (0.17, 0.08), (0.2, 0.12), (0.2, 0.44), (0.21, 0.46), (0, 0.46)], metal, r=0.01)
    for i in range(4):
        lathe("thread", [(0.2, 0.13 + i * 0.075), (0.222, 0.16 + i * 0.075), (0.2, 0.19 + i * 0.075)], metal, 96, 0)
    camera((0.7, -8.4, 2.5), (0, 0, 0.8), 104)


def bucket(metal, wood):
    lathe("bucket", [(0, 0.05), (0.56, 0.05), (0.58, 0), (0.6, 0.06), (0.84, 1.18), (0.88, 1.2), (0.86, 1.23), (0.82, 1.2), (0.57, 0.1), (0, 0.09)], metal, r=0.012)
    for z, r in ((0.3, 0.655), (0.9, 0.785)):
        lathe("rib", [(r - 0.004, z - 0.03), (r + 0.018, z), (r + 0.008, z + 0.03)], metal, r=0)
    tube("bail", [(-0.86, 0, 1.12), (-0.78, -0.12, 1.62), (0, -0.2, 1.98), (0.78, -0.12, 1.62), (0.86, 0, 1.12)], 0.022, metal)
    tube("grip", [(-0.24, -0.19, 1.945), (0, -0.2, 1.985), (0.24, -0.19, 1.945)], 0.06, wood)
    camera((0.8, -8.6, 3.2), (0, 0, 0.94), 80)


def string(fibre):
    # One long thread wound round and round, the way a ball of string is.
    n, pts = 2600, []
    for i in range(n):
        a = i * 0.33
        tilt = i * 0.0212
        v = Vector((math.cos(a), math.sin(a), 0.16 * math.sin(a * 0.5)))
        v.rotate(__import__("mathutils").Euler((tilt, tilt * 0.618, 0)))
        pts.append(v.normalized() * (0.6 + 0.035 * math.sin(i * 1.7)) + Vector((0, 0, 0.63)))
    pts += [Vector((0.55, -0.35, 0.22)), Vector((0.72, -0.62, 0.03)), Vector((1.05, -0.5, 0.025)), Vector((1.3, -0.72, 0.025)), Vector((1.62, -0.5, 0.025))]
    cu = bpy.data.curves.new("string", "CURVE")
    cu.dimensions, cu.bevel_depth, cu.bevel_resolution, cu.resolution_u = "3D", 0.027, 3, 3
    sp = cu.splines.new("NURBS")
    sp.points.add(len(pts) - 1)
    for q, p in zip(sp.points, pts):
        q.co = (*p, 1)
    sp.use_endpoint_u = True
    sp.order_u = 4
    link(bpy.data.objects.new("string", cu), fibre)
    lathe("core", [(0, 0.05), (0.4, 0.2), (0.59, 0.63), (0.4, 1.06), (0, 1.21)], fibre, 48, 0.1)
    camera((0.7, -8.4, 3.2), (0.22, 0, 0.58), 100)


def hammer(metal, wood):
    parts = [
        tube("shaft", [(0, 0, 0, 1.05), (0, 0, 0.7, 1.0), (0, 0, 1.5, 0.8), (0, 0, 2.5, 0.72)], 0.13, wood),
        box("neck", (0.3, 0.3, 0.42), (0, 0, 2.42), metal, 0.05),
        tube("claw", [(-0.1, 0, 2.5, 1.0), (-0.45, 0, 2.52, 0.9), (-0.82, 0, 2.36, 0.5), (-1.0, 0, 2.18, 0.25)], 0.14, metal),
        tube("face", [(0.1, 0, 2.46, 0.8), (0.42, 0, 2.46, 0.8)], 0.15, metal),
    ]
    head = lathe("head", [(0, 0), (0.17, 0), (0.2, 0.03), (0.2, 0.24), (0.16, 0.28), (0, 0.28)], metal, 64, 0.02)
    head.rotation_euler, head.location = (0, math.pi / 2, 0), (0.38, 0, 2.46)
    parts.append(head)
    e = bpy.data.objects.new("turn", None)
    bpy.context.scene.collection.objects.link(e)
    for o in parts:
        o.parent = e
    e.rotation_euler = (math.radians(90), 0, math.radians(58))
    e.location = (-1.06, 0.62, 0.2)
    camera((0.2, -8.6, 5.6), (0.06, 0.02, 0.1), 84)


def can(paint, rose):
    lathe("body", [(0, 0), (0.62, 0), (0.64, 0.05), (0.62, 0.95), (0.6, 0.98), (0, 0.98)], paint, r=0.03)
    lathe("top", [(0.6, 0.97), (0.42, 1.16), (0.36, 1.18), (0.36, 1.14), (0, 1.0)], paint, r=0.03)
    tube("spout", [(0.56, 0, 0.18, 1.5), (0.95, 0, 0.62, 1.05), (1.42, 0, 1.24, 0.8)], 0.085, paint)
    r = lathe("rose", [(0, 0), (0.07, 0), (0.24, 0.24), (0.24, 0.28), (0, 0.31)], rose, 64, 0.01)
    r.location, r.rotation_euler = (1.4, 0, 1.22), (0, math.radians(38), 0)
    tube("hoop", [(-0.6, 0, 0.3), (-1.08, 0, 0.72), (-0.86, 0, 1.38), (-0.2, 0, 1.52), (0.3, 0, 1.12)], 0.045, paint)
    camera((0.7, -8.6, 2.9), (0.16, 0, 0.74), 80)


def soap(bar, dish):
    lathe("dish", [(0, 0), (0.7, 0), (0.98, 0.14), (0.96, 0.18), (0.7, 0.06), (0, 0.06)], dish, r=0.04)
    box("bar", (1.15, 0.72, 0.34), (0, 0, 0.25), bar, 0.13, (0.04, 0, 0.5))
    box("stamp", (0.5, 0.2, 0.01), (0, 0, 0.424), dish, 0.004, (0.04, 0, 0.5))
    camera((0.6, -8.2, 4.0), (0, 0, 0.2), 108)


def orb(metal):
    lathe("orb", [(0.7 * math.sin(math.pi * i / 64), 0.7 - 0.7 * math.cos(math.pi * i / 64)) for i in range(65)], metal, r=0)
    camera((0.6, -8.4, 2.6), (0, 0, 0.7), 96)


def paintbrush(wood, metal, hair):
    parts = [
        tube("handle", [(0, 0, 0, 0.55), (0, 0, 0.35, 0.95), (0, 0, 0.8, 0.8), (0, 0, 1.35, 1.7)], 0.11, wood),
        box("ferrule", (0.5, 0.17, 0.42), (0, 0, 1.52), metal, 0.02),
    ]
    import random
    random.seed(5)
    for i in range(420):
        x, y = random.uniform(-0.235, 0.235), random.uniform(-0.07, 0.07)
        parts.append(tube("hair", [(x, y, 1.68, 1), (x * 1.06, y * 1.1, 2.05, 1), (x * 1.0, y * 0.5, 2.4 + random.uniform(-0.05, 0.02), 0.4)], 0.011, hair))
    e = bpy.data.objects.new("turn", None)
    bpy.context.scene.collection.objects.link(e)
    for o in parts:
        o.parent = e
    e.rotation_euler = (math.radians(90), 0, math.radians(52))
    e.location = (-0.98, 0.66, 0.17)
    camera((0.2, -8.6, 5.4), (0, 0, 0.1), 92)


CERAMIC = lambda c, c2=None: mat("glaze", c, 0.22, coat=0.5, noise=((c2 or c), 9, (1, 1, 1), 0.02))
SET = {
    "pan": lambda: pan(STEEL(brushed=(60, 60, 1)), STEEL(brushed=(60, 60, 1)), STEEL(), False),
    "pan-dark": lambda: pan(BLACK(0.5), BLACK(0.33), WOOD((1.2, 9, 9)), True),
    "flask": lambda: flask(mat("green", (0.018, 0.075, 0.05), 0.36, noise=((0.028, 0.1, 0.066), 90, (1, 1, 1), 0.05)), STEEL(brushed=True), False),
    "bottle": lambda: flask(mat("cream", (0.78, 0.71, 0.58), 0.5), mat("cap", (0.05, 0.05, 0.05), 0.5), True),
    "lamp": lambda: lamp(BRASS(), BRASS(), True),
    "lamp-shade": lambda: lamp(mat("linen", (0.86, 0.8, 0.68), 0.95, emit=0.35), BLACK(), False),
    "kettle": lambda: kettle(STEEL(), BLACK(), False),
    "kettle-enamel": lambda: kettle(mat("enamel", (0.045, 0.13, 0.34), 0.12, coat=1.0), WOOD((14, 1, 14)), True),
    "coffee": lambda: tin(mat("paper", (0.86, 0.8, 0.66), 0.6), mat("band", (0.55, 0.13, 0.05), 0.55), STEEL(brushed=True), True),
    "coffee-dark": lambda: tin(mat("paper", (0.03, 0.03, 0.035), 0.55), mat("band", (0.83, 0.55, 0.1), 0.5), STEEL(brushed=True), False),
    "pan-copper": lambda: pan(mat("copper", (0.86, 0.36, 0.2), 0.18, 1.0, brushed=(60, 60, 1)), STEEL(brushed=(60, 60, 1)), BRASS(), False),
    "flask-red": lambda: flask(mat("red", (0.36, 0.022, 0.014), 0.34, noise=((0.44, 0.04, 0.025), 90, (1, 1, 1), 0.05)), BLACK(0.5), False),
    "lamp-black": lambda: lamp(mat("ink", (0.012, 0.03, 0.05), 0.3, coat=0.6), mat("ink", (0.012, 0.03, 0.05), 0.3, coat=0.6), True),
    "kettle-cream": lambda: kettle(mat("enamel", (0.8, 0.74, 0.6), 0.12, coat=1.0), BLACK(), True),
    "coffee-half": lambda: tin(mat("paper", (0.045, 0.13, 0.1), 0.6), mat("band", (0.86, 0.8, 0.66), 0.55), STEEL(brushed=True), True),
    "mug": lambda: mug(CERAMIC((0.62, 0.6, 0.55), (0.75, 0.73, 0.68)), None),
    "vase": lambda: vase(CERAMIC((0.5, 0.17, 0.07), (0.62, 0.25, 0.11))),
    "bowl": lambda: bowl(CERAMIC((0.07, 0.16, 0.2), (0.13, 0.26, 0.3)), None),
    "candle": lambda: candle(mat("smoke", (0.03, 0.03, 0.03), 0.12, coat=1), mat("wax", (0.9, 0.85, 0.72), 0.55)),
    "moka": lambda: moka(STEEL(), BLACK()),
    "saucepan": lambda: saucepan(mat("copper", (0.86, 0.36, 0.2), 0.16, 1.0, brushed=(40, 40, 2)), BRASS()),
    "stool": lambda: stool(WOOD((2, 2, 16))),
    "sponges": lambda: sponges(
        mat("foam", (0.9, 0.6, 0.06), 0.95, noise=((0.72, 0.42, 0.03), 60, (1, 1, 1), 0.35)),
        mat("scour", (0.03, 0.16, 0.05), 0.95, noise=((0.05, 0.25, 0.08), 90, (1, 1, 1), 0.4)),
        mat("paper", (0.84, 0.8, 0.7), 0.8),
    ),
    "casserole": lambda: casserole(mat("red", (0.3, 0.018, 0.012), 0.16, coat=1.0), BRASS()),
    "mill": lambda: mill(WOOD((9, 9, 1)), STEEL()),
    "teapot": lambda: teapot(CERAMIC((0.055, 0.1, 0.085), (0.09, 0.15, 0.125)), CERAMIC((0.055, 0.1, 0.085))),
    "board": lambda: board(WOOD((1, 11, 11)), mat("cord", (0.32, 0.15, 0.06), 0.8)),
    "rolls": lambda: rolls(mat("tissue", (0.85, 0.85, 0.84), 0.95, noise=((0.78, 0.78, 0.77), 40, (1, 1, 1), 0.15)), mat("tubecard", (0.5, 0.36, 0.22), 0.9)),
    "tubs": lambda: tubs(mat("clear", (0.42, 0.58, 0.66), 0.28), mat("bluelid", (0.01, 0.12, 0.42), 0.35)),
    "torch": lambda: torch(BLACK(0.45), mat("lens", (1, 0.93, 0.78), 0.1, emit=5)),
    "bulb": lambda: bulb(mat("frost", (0.93, 0.9, 0.83), 0.22, coat=0.6, emit=0.25), BRASS()),
    "bucket": lambda: bucket(mat("zinc", (0.5, 0.53, 0.55), 0.38, 1.0, noise=((0.66, 0.68, 0.7), 11, (1, 1, 1), 0.05)), WOOD((1, 14, 14))),
    "string": lambda: string(mat("jute", (0.5, 0.34, 0.17), 0.95, noise=((0.62, 0.45, 0.25), 60, (1, 1, 1), 0.3))),
    "hammer": lambda: hammer(STEEL(), WOOD((9, 9, 1))),
    "can": lambda: can(mat("paint", (0.045, 0.14, 0.11), 0.3, coat=0.5), BRASS()),
    "soap": lambda: soap(mat("soap", (0.72, 0.5, 0.4), 0.42), CERAMIC((0.8, 0.79, 0.76))),
    "orb": lambda: orb(STEEL()),
    "paintbrush": lambda: paintbrush(mat("beech", (0.6, 0.36, 0.17), 0.35, coat=0.4), STEEL(), mat("hair", (0.2, 0.12, 0.06), 0.6)),
    "jar": lambda: jar(CERAMIC((0.8, 0.78, 0.72)), WOOD((3, 12, 12))),
}

for name in NAMES:
    s = fresh()
    s.render.resolution_x = s.render.resolution_y = SIZE
    thing, _, place = name.rpartition("-") if name.endswith(("-window", "-bench")) else (name, "", "")
    SET[thing]()
    {"window": window, "bench": bench}.get(place, studio)()
    s.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)
    print("made", name, flush=True)
