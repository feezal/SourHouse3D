// A small house and a furniture library as Sweet Home 3D writes them, made up here, for the unit tests and the browser tests.
import {strToU8, zipSync} from 'fflate';

/** A box from (0,0,0) to (x,y,z), faces outwards, with a group and a material per call. */
export function box(x: number, y: number, z: number, material: string, group: string, from: number): string {
    const v = [[0, 0, 0], [x, 0, 0], [x, 0, z], [0, 0, z], [0, y, 0], [x, y, 0], [x, y, z], [0, y, z]];
    const f = [[1, 2, 3, 4], [8, 7, 6, 5], [4, 3, 7, 8], [2, 1, 5, 6], [3, 2, 6, 7], [1, 4, 8, 5]];
    return `g ${group}\nusemtl ${material}\n${v.map(p => `v ${p.join(' ')}`).join('\n')}\n${f.map(q => `f ${q.map(i => i + from).join(' ')}`).join('\n')}\n`;
}
export const MTL = 'newmtl oak\nKd 0.6 0.4 0.2\nnewmtl steel\nKd 0.5 0.5 0.5\nKs 0.9 0.9 0.9\nNs 90\nnewmtl pane\nKd 0.8 0.9 1\nd 0.3\n';
export const TABLE = `mtllib table.mtl\n${box(2, 1, 1, 'oak', 'top', 0)}${box(1, 0.5, 0.5, 'steel', 'legs', 8)}`;
const DOOR = `mtllib table.mtl\n${box(1, 2, 0.2, 'steel', 'frame', 0)}${box(0.9, 1.9, 0.05, 'oak', 'sweethome3d_opening_on_hinge_1', 8)}`;
const WINDOW = `mtllib table.mtl\n${box(1, 1, 0.1, 'steel', 'frame', 0)}${box(0.9, 0.9, 0.02, 'pane', 'sweethome3d_window_pane_on_hinge_1', 8)}`;

// 6 × 4 m, axes; a partition at x = 3.5 m that ends 2 cm short of the lower wall; the last corner is 1 cm open
export const HOME = `<?xml version='1.0'?><home version='7200' name='/tmp/test.sh3d' wallHeight='250.0'>
<compass x='0' y='0' diameter='100' northDirection='0.5235988' longitude='0.2' latitude='0.9'/>
<level id='l1' name='Oben' elevation='280' floorThickness='30' height='250' elevationIndex='0'/>
<level id='l0' name='Unten' elevation='0' floorThickness='30' height='250' elevationIndex='0'/>
<level id='garden' name='Garten' elevation='0' floorThickness='1' height='50' elevationIndex='1'/>
<furnitureGroup id='g' name='Gruppe' level='l0' x='0' y='0' width='1' depth='1' height='1'>
<pieceOfFurniture id='table' level='l0' name='Tisch' catalogId='x#table' model='1/table.obj' icon='0' x='200' y='250' width='160' depth='80' height='75' angle='1.5707964'><material name='oak' color='FF336699'/><property name='device' value='abc'/></pieceOfFurniture></furnitureGroup>
<pieceOfFurniture id='table2' level='l0' name='Tisch' catalogId='x#table' model='1/table.obj' icon='0' x='450' y='250' width='160' depth='80' height='75'><material name='steel' color='00000000'/></pieceOfFurniture>
<pieceOfFurniture id='roof' level='l1' name='Dach' model='1/table.obj' x='300' y='200' elevation='250' width='600' depth='300' height='10' pitch='0.5235988'/>
<pieceOfFurniture id='stairs' level='l0' name='Treppe' model='1/table.obj' x='80' y='300' width='100' depth='200' height='280' staircaseCutOutShape='M0,0 v1 h1 v-1 z'/>
<pieceOfFurniture id='gone' level='l0' name='Weg' model='9/none.obj' x='80' y='300' width='100' depth='200' height='280'/>
<doorOrWindow id='door' level='l0' name='Door' model='2/door.obj' x='350' y='140' width='90' depth='20' height='210' angle='1.5707964'><sash xAxis='0' yAxis='0' width='1' startAngle='0' endAngle='-1.5707964'/></doorOrWindow>
<doorOrWindow id='window' level='l0' name='Fenster' model='3/window.obj' x='150' y='2' elevation='90' width='120' depth='40' height='130' wallThickness='0.75' wallDistance='0.1'/>
<doorOrWindow id='loose' level='l0' name='Fenster' model='3/window.obj' x='900' y='900' elevation='90' width='120' depth='40' height='130'/>
<light id='lamp' level='l0' name='Lampe' model='1/table.obj' x='150' y='150' elevation='200' width='40' depth='40' height='50' power='0.25'><lightSource x='0.5' y='0.5' z='0.2' color='FF888888' diameter='0.1'/></light>
<wall id='top' level='l0' wallAtEnd='right' xStart='0' yStart='0' xEnd='600' yEnd='0' height='250' thickness='30' leftSideColor='FFEEDDCC' rightSideColor='FF112233'/>
<wall id='right' level='l0' xStart='600' yStart='0' xEnd='600' yEnd='400' height='250' thickness='30'/>
<wall id='bottom' level='l0' xStart='600' yStart='400' xEnd='0' yEnd='400' height='250' thickness='30'/>
<wall id='left' level='l0' xStart='0' yStart='399' xEnd='0' yEnd='0' height='250' thickness='30'/>
<wall id='part' level='l0' xStart='350' yStart='0' xEnd='350' yEnd='383' height='250' thickness='10'/>
<wall id='gable' level='l1' xStart='0' yStart='0' xEnd='600' yEnd='0' height='100' heightAtEnd='300' thickness='30' arcExtent='1.5707964'/>
<room id='living' level='l0' name='Wohnen' floorColor='FFAA8866'><point x='15' y='15'/><point x='345' y='15'/><point x='345' y='385'/><point x='15' y='385'/></room>
<room id='terrace' level='garden' name='Terrasse'><point x='0' y='450'/><point x='300' y='450'/><point x='300' y='700'/><point x='0' y='700'/></room>
<dimensionLine id='dim' level='l0' xStart='0' yStart='0' xEnd='600' yEnd='0' offset='-40'/>
<label id='lab' level='l0' x='1' y='1'><text>x</text></label>
</home>`;
export const sh3d = (xml = HOME) => zipSync({
    'Home.xml': strToU8(xml), '1/table.obj': strToU8(TABLE), '1/table.mtl': strToU8(MTL), '2/door.obj': strToU8(DOOR), '2/table.mtl': strToU8(MTL), '3/window.obj': strToU8(WINDOW), '3/table.mtl': strToU8(MTL),
});
/** A table whose materials have no names that say anything: a top, a post, a foot, and a screw inside the top that nobody sees. */
export const namelessTable = () => {
    const at = (text: string, x: number, y: number, z: number) => text.replace(/^v (\S+) (\S+) (\S+)$/gm, (_, a: string, b: string, c: string) => `v ${Number(a) + x} ${Number(b) + y} ${Number(c) + z}`);
    const colour = (name: string, kd: string) => `newmtl ${name}\nKd ${kd}\n`;
    return zipSync({
        't.obj': strToU8(`mtllib t.mtl\n${at(box(2, 0.1, 1, 'Material__93', 'a', 0), 0, 0.9, 0)}${at(box(0.2, 0.8, 0.2, 'Material__12', 'b', 8), 0.9, 0.1, 0.4)}${at(box(1, 0.1, 0.8, 'Material__7', 'c', 16), 0.5, 0, 0.1)}${at(box(0.02, 0.02, 0.02, 'Material__1', 'd', 24), 1, 0.92, 0.5)}`),
        't.mtl': strToU8(colour('Material__93', '0.6 0.4 0.2') + colour('Material__12', '0.5 0.5 0.5') + colour('Material__7', '0.1 0.1 0.1') + colour('Material__1', '1 0 0')),
    });
};
/** One lamp, and one piece whose model is missing. */
export const library = () => zipSync({
    'PluginFurnitureCatalog.properties': strToU8('id=x\nname#1=Lamp\ncategory#1=Lights\nmodel#1=/m/table.obj\nwidth#1=40\ndepth#1=20\nheight#1=50\nlightSourceX#1=10\nlightSourceY#1=10\nlightSourceZ#1=25\nlightSourceColor#1=#FFEEDD\nmodel#2=/none.obj\nwidth#2=1\ndepth#2=1\nheight#2=1\n'),
    'PluginFurnitureCatalog_de.properties': strToU8('name#1=Lampe\n'), 'm/table.obj': strToU8(TABLE), 'm/table.mtl': strToU8(MTL),
});
