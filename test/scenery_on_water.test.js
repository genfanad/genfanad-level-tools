// Floating scenery: the On water box places and saves `on_water` on a placed
// object (true floats as placed; a depth in tiles sinks it that much while
// floating), and clearing it removes the property.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const scenery = require('../server/tools/scenery.js');

const WS = 'ws';
const routes = {};
const app = { get: () => {}, post: (route, handler) => { routes[route] = handler; } };
scenery.init(app);
const call = (route, body) => new Promise((resolve) => routes[route]({ params: { workspace: WS }, body }, { send: resolve }));

const start_dir = process.cwd();
let tmp;

test.beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'level-tools-'));
    process.chdir(tmp);
    fs.mkdirSync(`tmp/${WS}`, { recursive: true });
    fs.writeFileSync(`tmp/${WS}/objects.json`, '{}');
    fs.writeFileSync(`tmp/${WS}/metadata.json`, JSON.stringify({ wSIZE: 40, MIN_X: 100, MIN_Y: 200 }));
});

test.afterEach(() => {
    process.chdir(start_dir);
    fs.rmSync(tmp, { recursive: true, force: true });
});

const objects = () => JSON.parse(fs.readFileSync(`tmp/${WS}/objects.json`));

test('placing with On water ticked floats the object as placed', async () => {
    await call('/instance/place/:workspace', { object: 'boat', x: 3, y: 4, on_water: true });
    assert.strictEqual(objects()['103,204'].on_water, true);
});

test('placing with a depth floats it that much deeper', async () => {
    await call('/instance/place/:workspace', { object: 'crate', x: 3, y: 4, on_water: 0.35 });
    assert.strictEqual(objects()['103,204'].on_water, 0.35);
});

test('placing without it leaves no property', async () => {
    await call('/instance/place/:workspace', { object: 'crate', x: 3, y: 4 });
    assert.ok(!('on_water' in objects()['103,204']));
});

test('saving On water sets, changes and clears it, keeping the rest', async () => {
    await call('/instance/place/:workspace', { object: 'crate', x: 3, y: 4, rotation: 90 });
    await call('/instance/modify/:workspace', { id: '103,204', on_water: true });
    assert.strictEqual(objects()['103,204'].on_water, true);
    await call('/instance/modify/:workspace', { id: '103,204', on_water: 0.35 });
    assert.strictEqual(objects()['103,204'].on_water, 0.35);
    await call('/instance/modify/:workspace', { id: '103,204', on_water: false });
    const o = objects()['103,204'];
    assert.ok(!('on_water' in o));
    assert.strictEqual(o.rotation, 90);
    assert.strictEqual(o.object, 'crate');
});
