# Blender -> SourHouse3D. Exports the visible meshes of the scene as one piece: a .sourmodel file with the GLB and its description.
# In Blender: Scripting > Open > Run. Without a window: blender --background chair.blend --python blender-export.py
# Before: 1 unit = 1 metre, the piece stands on the grid, its front looks along -Y (what View > Viewpoint > Front shows).
import json, os, tempfile, zipfile
import bpy
from mathutils import Vector

OUT = "my-chair.sourmodel"          # beside the .blend file, or a full path
PACKAGE = {"id": "my-chair", "version": "1.0.0", "name": {"de": "Mein Stuhl", "en": "My chair"},
           "author": "your name", "license": "CC0-1.0"}
MODEL = {"id": "chair", "name": {"de": "Stuhl", "en": "Chair"}, "category": "dining", "keywords": ["stuhl", "chair"],
         "place": "floor",          # or "wall", "ceiling"
         "resize": []}              # e.g. ["width"], and "keep": {"width": [60, 60]} for ends that must not stretch
# Only for materials that shall look like SourHouse3D's own, or have a better name than in Blender: "id" is the material's name in Blender.
SURFACES = []                       # e.g. [{"id": "Seat", "name": {"de": "Sitz", "en": "Seat"}, "material": "fabric", "color": "#6b7a86"}]

graph = bpy.context.evaluated_depsgraph_get()
low, high, triangles = Vector((1e9,) * 3), Vector((-1e9,) * 3), 0
bpy.ops.object.select_all(action="DESELECT")
for o in bpy.context.scene.objects:
    if o.type == "LIGHT" and o.visible_get():
        o.select_set(True)
    if o.type not in {"MESH", "CURVE", "SURFACE", "META", "FONT"} or not o.visible_get():
        continue
    o.select_set(True)
    parent = o.parent
    while parent:                   # an empty that carries things has to come along
        parent.select_set(True)
        parent = parent.parent
    if o.name.lower().split(".")[0].split("_")[0].split(" ")[0] == "plan":
        continue                    # the outline for the floor plan is not part of the piece
    if not o.material_slots or not any(s.material for s in o.material_slots):
        print(f"NOTE: {o.name} has no material: nobody can give it another colour by name")
    shape = o.evaluated_get(graph)
    mesh = shape.to_mesh()
    mesh.calc_loop_triangles()
    triangles += len(mesh.loop_triangles)
    for v in mesh.vertices:
        p = shape.matrix_world @ v.co
        low, high = Vector(map(min, low, p)), Vector(map(max, high, p))
    shape.to_mesh_clear()
if triangles == 0:
    raise SystemExit("ERROR: there is no visible mesh in the scene")

size = [max(1, round(s * 1000, 1)) for s in high - low]     # Blender: x width, y depth, z height, in metres
print(f"{size[0]} x {size[1]} x {size[2]} mm (width x depth x height), {triangles} triangles")
if max(size) > 6000 or max(size) < 20:
    print("NOTE: is that the real size? 1 Blender unit is 1 metre")
if triangles > 20000:
    print("NOTE: that is a lot for one piece; the modifier Decimate makes it lighter")

glb = os.path.join(tempfile.mkdtemp(), "model.glb")
bpy.ops.export_scene.gltf(
    filepath=glb, export_format="GLB", use_selection=True,
    export_yup=True, export_apply=True,                     # y up; modifiers carried out
    export_extras=True, export_lights=True,                 # custom properties; lamps
    export_animations=False, export_skins=False, export_morph=False, export_cameras=False,
    export_draco_mesh_compression_enable=False, export_image_format="AUTO")

pack = {"format": "sourhouse-models/1", **PACKAGE, "models": [{
    **MODEL, "size": {"width": size[0], "depth": size[1], "height": size[2]}, "glb": "model.glb",
    **({"surfaces": SURFACES} if SURFACES else {})}]}
out = OUT if os.path.isabs(OUT) else os.path.join(bpy.path.abspath("//") or os.getcwd(), OUT)
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("models.json", json.dumps(pack, ensure_ascii=False, indent=1))
    z.write(glb, "model.glb")
print("written:", out)
