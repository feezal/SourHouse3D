// The commands: pure functions on a draft, `store.update(t('…'), d => void moveWallLine(d, …))`, or in store.preview during a drag.
// They read the same from a finished document, and they work without the room reconciler.
//
//   draw      addWallChain, addRectangle, splitWall, mergeCollinear
//   house     addHouseBlock, setEavesHeight, shapeForHeight, addLevel, removeLevel, setLevelHeight, setFloorToFloor
//   reshape   moveWallLine, wallLineRange, moveCorner, setWallLength, setRoomSize, setDistance, setThickness, setOpeningType
//   roof      setRoofKind, roofKindOf, setKneeInside, setRidge, setPitch
//   dormers   putDormerWindows, setWindowCount, spreadWindows, liftWindows, widenWindows, usualFoot
//   anything  remove, duplicate, copyEntities / pasteEntities, translate, mirror, turn, centreOf, align, distribute, besideStep
//   between   takeOver, partsOn, clearParts, wallsCollide: from another house
//   underlay  addUnderlay, calibrate, straighten, movePicture, removeUnderlay
//   pictures  hangPicture, takeDownPicture, adjustPicture
//   measure   measuresOf, wallLength, faceSpan, itemClearance
//   chains    setSpan, spanEnds, spanRefs, setDimensionLength, dimensionWalls
//   surfaces  surfacesOf, facesOfRooms, finishAt, paintSurface, paintAll, sharedFinish, wholeRoom
//   ramps     setSloped, turnSlope, slopeFor, setSlopeLength, setSlopeRise, roofAsRamp, roofToRamp, followSlopes
//   hints     hiddenWindows, ridersOf
//   off       canBeOff, isOff, switchable, setOff
//   imported  isRailingModel, railingFromModel; isModelStair, modelStair, modelStairs, stairsFromModels, modelsBack
//   stairs    takeStairLook, stairLooks, usualLook
export * from './railing-model.ts';
export * from './stair-model.ts';
export * from './reshape.ts';
export * from './walls.ts';
export * from './house.ts';
export * from './dormers.ts';
export * from './edit.ts';
export * from './align.ts';
export * from './beside.ts';
export * from './between.ts';
export * from './covers.ts';
export * from './measures.ts';
export * from './off.ts';
export * from './opening-kind.ts';
export * from './pictures.ts';
export * from './slopes.ts';
export * from './stretch.ts';
export * from './surfaces.ts';
export * from './underlay.ts';
export {axisAt, axisLength, axisPoints, openingsOf, outerSide, outerWalls, plainWalls, otherEnd, type End} from './lines.ts';
