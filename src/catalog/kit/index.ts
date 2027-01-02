// The kit: how the furniture of the catalogue is put together. Pure (no three.js, no DOM), used by all sets.
//
//   build: ({w, d, h}, p) => {
//       const m = new Model();
//       m.slot('fabric').cushion([0, 0.2, 0], [w, 0.2, d]);          // at = middle of the UNDERSIDE, size = [x, y, z]
//       m.slot('legs').leg([0.3, 0.2, 0.3], [0.33, 0, 0.33], 0.018, 0.01);
//       m.group({at: [0, 0.4, -0.3], tilt: 12}, () => { … });        // moved and turned together; groups nest
//       m.slot('glass', {glass: true}).box(…);                       // flags of the part: glass, glow, doubleSided
//       m.slot('cloth', {motion, pivot, state}).box(…);              // a part that moves: drawn closed, where it is in the item
//       return m.parts();
//   }
//
// Conventions: metres and degrees; local axes of an item (X width, Y up from its underside, Z depth, FRONT = +Z).
//   `at`   is the middle of a shape's underside, so things are stacked by adding heights (lathe, sphere, cushion too).
//   poses  turn (clockwise from above), tilt (top leans back), roll (top leans right): about `at`.
//   size   is always the overall size: a cushion's crown and bulge are inside it.
//   UVs    are metres; wood grain runs along u, and u follows the longest side of a box, bar or leg.
//
// Shaper (m.slot('…')) — every method returns the shaper, so calls chain:
//   box(at, size, {r})                    rounded box, r = 3 mm by default; r: 0 = sharp. 108 triangles up to r 12 mm, 300 up to 5 cm
//   cushion(at, size, {r, crown, bulge, under})  filled box: seats, backs, mattresses, poufs (≈ 500–1000 triangles)
//   pillow(at, size)                      scatter cushion or bed pillow, standing, face to the front; tilt: 90 lays it down
//   slab(at, size, {corner, r})           plate with corners rounded in plan: table tops, seats, boards
//   extrude(at, outline, h, {axis, r, holes})    any outline; axis 'y' lies flat (x, z), 'z' faces the front (x, y), 'x' the side (z, y)
//   cylinder(at, r, h, {top, edge})       post, disc, cone; `top` = upper radius, `squash` = depth ÷ width
//   lathe(at, [[r, y], …])                turned shape: vases, bowls, lamp feet. Outside from the bottom up; go on down for the inside
//   sphere(at, r, {squash, from, to})     `from`/`to` degrees of latitude: half balls
//   tube(path, r, {closed, scale, up})       round section along points; bar(path, w, h) an edged one. roundPath() rounds the corners
//   leg(top, foot, rTop, rFoot, {square}) tapered, may lean
//   shade(at, rLow, rTop, h)              lamp shade, open above and below
//   slats(at, size, count, 'x'|'y'|'z')   bars side by side, filling the size
//   handle(at, 'bar'|'bow'|'knob'|'edge', length, {vertical})    on a front that looks to +Z
//   drape(at, size, folds)                curtain
//   surface(nu, nv, f, {thickness})       any bent sheet: seat shells, duvets, leaves
//   wrap(line, {low, top, wall, lean})    padded wall along a line in plan: tub chairs, bent backs, headboards
//   add(mesh, at, pose)                   a mesh of one's own (shapes.ts has all of the above as plain functions)
// Outlines and curves: rectOutline(w, d, r | [r…]), ellipseOutline, superOutline (soft rectangle), roundPath, spline.
//
// Plan symbols: new Plan().body(rectPath(0, 0, w, d, 0.04)).soft(…).line(linePath([x, y], …)).dash(…).paths
//   rectPath(x, y, w, d, r) and ellipsePath(x, y, rx, ry) by their middle; polyPath(points), arcPath(x, y, r, from, to).
//
// Finishes: fabric(colour, weave), leather, wood(species, upright), lacquer, plastic, metal(kind), painted(colour), plain(material id, colour).
//
// Look at the result: `npx vite`, then /catalog.html?set=<set> (dev/catalog.ts), or node scripts/catalog-shot.mjs.
// Budget: 500–6,000 triangles a piece. test/catalog-kit.ts has checks for a whole set (size, winding, slots, budget).
export {Model, Shaper} from './model.ts';
export type {GroupPose, Pose, SlotFlags} from './model.ts';
export {
    cushion, cylinder, ellipseOutline, extrude, lathe, pillow, rectOutline, roundPath, roundedBox, smooth, sphere, spline,
    superOutline, surface, sweep, wrap,
} from './shapes.ts';
export type {CushionOpts, ExtrudeOpts, P2, SurfaceOpts, SweepOpts, WrapOpts} from './shapes.ts';
export {Plan, arcPath, ellipsePath, linePath, polyPath, rectPath} from './symbols.ts';
// cabinet.ts (imported on its own) has carcasses, fronts with their joints, drawers, rows of books; clothes.ts what hangs on hooks and rails.
export {fabric, lacquer, leather, metal, painted, plain, plastic, wood} from './finishes.ts';
