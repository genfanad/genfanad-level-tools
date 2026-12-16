const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const editor = require('../server/tools/editor.js');
const buildings = require('../server/tools/buildings.js');

const WS = 'ws';
const SIZE = 40;
const W = 5, H = 3;
const SOURCE = { type: 'area', minx: 2, miny: 2, maxx: 2 + W, maxy: 2 + H };
const DEST = { x: 20, y: 20 };
const SHAPES = ['tl', 'tr', 'bl', 'br'];

const ROTATE = {
    none: ([x, y]) => [x, y],
    right: ([x, y]) => [H - y, x],
    left: ([x, y]) => [y, W - x],
};

// Where each corner sits inside its tile, as the renderer draws it.
const CORNER_POINT = { tl: [0.25, 0.25], tr: [0.75, 0.25], bl: [0.25, 0.75], br: [0.75, 0.75], full: [0.5, 0.5] };
const WALL_POINTS = {
    plusx: [[0, 0], [1, 0]],
    plusy: [[0, 0], [0, 1]],
    diaga: [[0, 0], [1, 1]],
    diagb: [[1, 0], [0, 1]],
};

const routes = {};
const app = { get: () => {}, post: (route, handler) => { routes[route.split('/')[1]] = handler; } };
editor.init(app);
buildings.init(app);

const start_dir = process.cwd();
let tmp;

test.beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'level-tools-'));
    process.chdir(tmp);
    fs.mkdirSync(`tmp/${WS}`, { recursive: true });
    let mesh = [];
    for (let x = 0; x <= SIZE; x++) {
        mesh[x] = [];
        for (let y = 0; y <= SIZE; y++) mesh[x][y] = { elevation: 20, orientation: 'diagb' };
    }
    write('mesh', mesh);
    write('objects', {});
    write('metadata', { wSIZE: SIZE, MIN_X: 0, MIN_Y: 0 });
});

test.afterEach(() => {
    process.chdir(start_dir);
    fs.rmSync(tmp, { recursive: true, force: true });
});

function read(name) { return JSON.parse(fs.readFileSync(`tmp/${WS}/${name}.json`)); }
function write(name, value) { fs.writeFileSync(`tmp/${WS}/${name}.json`, JSON.stringify(value)); }
function call(route, body) { routes[route]({ params: { workspace: WS }, body }, { send: () => {} }); }

function at(x, y) { return { type: 'tile', x: SOURCE.minx + x, y: SOURCE.miny + y }; }
function floor(x, y, level, shape, type) { call('draw-floor', { selection: at(x, y), level, shape, type }); }
function roof(x, y, level, shape, type) { call('draw-roof', { selection: at(x, y), level, shape, type }); }
function wall(from, to, level, type) {
    call('draw-wall', { level, type, selection: {
        type: 'line',
        from: { x: SOURCE.minx + from[0], y: SOURCE.miny + from[1] },
        to: { x: SOURCE.minx + to[0], y: SOURCE.miny + to[1] },
    } });
}

function copy(layers = { buildings: true }, route = 'copy') { call(route, { selection: SOURCE, layers }); }
function paste(direction, layers = { buildings: true }, selection = DEST) {
    if (direction == 'none') call('paste', { selection, layers });
    else call('paste-rotated', { selection, layers, counterclockwise: direction == 'left' });
}

function floorCorners(f) {
    return f.orientation == 'diaga'
        ? { bl: f.texture1, tr: f.texture2 }
        : { tl: f.texture1, br: f.texture2 };
}

// Every building piece on tiles in [min, max), as points relative to the origin.
function pieces(min, max, origin, transform) {
    let mesh = read('mesh');
    let result = [];
    for (let x = min; x < max; x++) for (let y = min; y < max; y++) {
        let tile = mesh[x][y];
        let add = (kind, type, points) => {
            let moved = points.map(([px, py]) => transform([x + px - origin.x, y + py - origin.y]).join(','));
            result.push(`${kind} ${type} ${moved.join(' -> ')}`);
        };
        let addFloor = (kind, f) => {
            let corners = floorCorners(f);
            for (let c in corners) if (corners[c]) add(kind, corners[c], [CORNER_POINT[c]]);
        };

        addFloor('ground', tile);
        for (let level in tile.buildings) {
            let l = tile.buildings[level];
            if (l.floor) addFloor(level + ' floor', l.floor);
            if (l.roof) add(level + ' roof', l.roof.type, [CORNER_POINT[l.roof.position]]);
            for (let w of l.walls || []) {
                let points = WALL_POINTS[w.position];
                add(level + ' wall', w.type, w.invert ? [points[1], points[0]] : points);
            }
        }
    }
    return result.sort();
}

function assertPasted(direction) {
    let expected = pieces(0, 15, { x: SOURCE.minx, y: SOURCE.miny }, ROTATE[direction]);
    assert.ok(expected.length > 0);
    assert.deepStrictEqual(pieces(15, SIZE, DEST, ROTATE.none), expected);
}

for (let direction of ['none', 'right', 'left']) {
    let name = direction == 'none' ? 'paste' : `paste rotated ${direction}`;

    for (let shape of SHAPES) {
        test(`${name}: ${shape} ground floor corner`, () => {
            floor(1, 0, '0', shape, 'wood.png');
            copy();
            paste(direction);
            assertPasted(direction);
        });

        test(`${name}: ${shape} upper floor corner`, () => {
            floor(1, 0, '1', shape, 'wood.png');
            copy();
            paste(direction);
            assertPasted(direction);
        });

        test(`${name}: ${shape} roof corner`, () => {
            roof(1, 0, '0', shape, 'thatch');
            copy();
            paste(direction);
            assertPasted(direction);
        });
    }

    test(`${name}: tiles split between two floor textures`, () => {
        floor(0, 0, '0', 'tl', 'wood.png');
        floor(0, 0, '0', 'br', 'stone.png');
        floor(3, 1, '0', 'tr', 'wood.png');
        floor(3, 1, '0', 'bl', 'stone.png');
        copy();
        paste(direction);
        assertPasted(direction);
    });

    test(`${name}: walls keep their place and facing`, () => {
        wall([1, 1], [2, 1], '0', 'a');
        wall([1, 1], [1, 2], '0', 'b');
        wall([1, 1], [2, 2], '0', 'c');
        wall([3, 1], [2, 2], '0', 'd');
        wall([4, 1], [3, 1], '1', 'e');
        wall([4, 2], [4, 1], '1', 'f');
        wall([4, 2], [3, 1], '1', 'g');
        wall([0, 2], [1, 1], '1', 'h');
        copy();
        paste(direction);
        assertPasted(direction);
    });

    test(`${name}: top level of a tall building`, () => {
        floor(2, 1, '3', 'tr', 'wood.png');
        roof(2, 1, '2', 'bl', 'thatch');
        wall([2, 1], [3, 1], '3', 'a');
        copy();
        paste(direction);
        assertPasted(direction);
    });

    test(`${name}: cut keeps corners`, () => {
        floor(1, 0, '0', 'tr', 'wood.png');
        roof(1, 0, '0', 'tr', 'thatch');
        let expected = pieces(0, 15, { x: SOURCE.minx, y: SOURCE.miny }, ROTATE[direction]);
        copy({ buildings: true }, 'cut');
        paste(direction);
        assert.deepStrictEqual(pieces(15, SIZE, DEST, ROTATE.none), expected);
    });

    test(`${name}: replaces the corner already at the destination`, () => {
        floor(1, 0, '0', 'tl', 'wood.png');
        copy();
        let mesh = read('mesh');
        for (let x = 15; x < SIZE; x++) for (let y = 15; y < SIZE; y++) mesh[x][y].orientation = 'diaga';
        write('mesh', mesh);
        paste(direction);
        assertPasted(direction);
    });

    test(`${name}: leaves building corners alone when the buildings layer is off`, () => {
        floor(1, 0, '0', 'tr', 'wood.png');
        copy({ height: true });
        paste(direction, { height: true });
        assert.deepStrictEqual(pieces(15, SIZE, DEST, ROTATE.none), []);
        assert.ok(read('mesh').slice(15).every(row => row.every(t => t.orientation == 'diagb')));
    });
}

function pastedObject(direction, rotation) {
    let object = { object: 'chair', x: SOURCE.minx + 1, y: SOURCE.miny, gx: SOURCE.minx + 1, gy: SOURCE.miny };
    if (rotation) object.rotation = rotation;
    write('objects', { [`${object.x},${object.y}`]: object });
    copy({ scenery: true });
    paste(direction, { scenery: true });
    return Object.values(read('objects')).find(o => o.x >= 15);
}

test('scenery turns with the paste in both directions', () => {
    for (let [direction, x, y, turns] of [
        ['right', 2, 1, { 0: 270, 90: undefined, 180: 90, 270: 180 }],
        ['left', 0, 3, { 0: 90, 90: 180, 180: 270, 270: undefined }],
    ]) {
        for (let from in turns) {
            let o = pastedObject(direction, Number(from));
            assert.deepStrictEqual([o.x - DEST.x, o.y - DEST.y], [x, y], direction);
            assert.strictEqual(o.rotation, turns[from], `${direction} from ${from}`);
        }
    }
});
