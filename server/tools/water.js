/**
 * Water tool: per-tile designer water settings stored in tile.water on
 * water tiles (texture1/texture2 == water.png):
 *   flowX, flowY, flowSpeed  direction (any vector, normalised at compile) + wu/sec
 *   body                     'sea' | 'lake' | 'river' | 'pool' (shore bake class)
 *   edge                     'natural' | 'artificial' (shore line style)
 *   tint                     {r,g,b} 0..255 replaces the body palette
 *   anim                     0..1 animation intensity (0 = still, absent = 1)
 * The content compile copies these into water_info (collisions.js) and the
 * water bake / client shader read them from there.
 * On land tiles it sets one flag, tile.beach: the flat tiles a beach's sand
 * may cover. The shore bake gives sand only to them and to shores beside
 * them; land without it (cliffs) stays bare.
 *
 * Image round trip (workspace folder, same size as the mesh):
 *   water_flow.png  R/G = direction (128 = 0), B = speed / 4 wu/s, A = 255 on water
 *   water_tint.png  RGB = tint; exactly (128,128,128) = no tint
 *   water_anim.png  grey = intensity (white = 1, black = still)
 *   water_body.png  G/B = body: sea (0,0,255) lake (0,255,0) river (0,255,255)
 *                   pool (0,128,128); R = edge: 0 auto, 255 artificial, 128 natural
 *   water_beach.png on land: white = beach, black = none (water left clear)
 */
var Jimp = require("jimp");
var fs = require('fs-extra');
var undo = require('./undo.js');
var WORKSPACE = require('../workspace.js');

const WATER = 'water.png';
const BODIES = ['sea', 'lake', 'river', 'pool'];
const EDGES = ['natural', 'artificial'];
const MAX_SPEED = 4.0;
const EMPTY = Jimp.rgbaToInt(0, 0, 0, 0);

const BODY_COLOR = { sea: [0, 255], lake: [255, 0], river: [255, 255], pool: [128, 128] };
const EDGE_RED = { artificial: 255, natural: 128 };

function isWater(tile) {
    return !!tile && (tile.texture1 === WATER || tile.texture2 === WATER);
}

function inBounds(size, x, y) {
    return x >= 0 && y >= 0 && x < size && y < size;
}

/** Visits every tile of a tile / area / line selection. Lines are walked in
 *  unit steps (they are snapped to 45 degrees by the editor) and widened by
 *  `width` tiles so one drag covers a river's full width. */
function forEachSelected(size, selection, width, visit) {
    if (selection.type === 'tile') {
        if (inBounds(size, selection.x, selection.y)) visit(selection.x, selection.y);
    } else if (selection.type === 'area') {
        for (let x = selection.minx; x < selection.maxx; x++) {
            for (let y = selection.miny; y < selection.maxy; y++) {
                if (inBounds(size, x, y)) visit(x, y);
            }
        }
    } else if (selection.type === 'line') {
        let fx = Math.round(selection.from.x), fy = Math.round(selection.from.y);
        let tx = Math.round(selection.to.x), ty = Math.round(selection.to.y);
        let steps = Math.max(Math.abs(tx - fx), Math.abs(ty - fy));
        let r = Math.max(0, Math.floor((Number(width) || 1) / 2));
        let seen = {};
        for (let i = 0; i <= steps; i++) {
            let cx = steps === 0 ? fx : Math.round(fx + (tx - fx) * i / steps);
            let cy = steps === 0 ? fy : Math.round(fy + (ty - fy) * i / steps);
            for (let dx = -r; dx <= r; dx++) {
                for (let dy = -r; dy <= r; dy++) {
                    let x = cx + dx, y = cy + dy;
                    if (!inBounds(size, x, y) || seen[x + ',' + y]) continue;
                    seen[x + ',' + y] = true;
                    visit(x, y);
                }
            }
        }
    }
}

function lineDirection(selection) {
    let dx = selection.to.x - selection.from.x, dy = selection.to.y - selection.from.y;
    let len = Math.sqrt(dx * dx + dy * dy);
    if (len < 0.001) return null;
    return [dx / len, dy / len];
}

function cleanTint(t) {
    if (!t) return null;
    let c = (v) => Math.max(0, Math.min(255, Math.round(Number(v) || 0)));
    return { r: c(t.r), g: c(t.g), b: c(t.b) };
}

/**
 * body: { selection, width, props: { flowX, flowY, flowSpeed, body, edge,
 *         tint, anim, beach }, clear: [key...], clearAll, autoDirection }
 * Only keys present in props are written; keys listed in clear are removed.
 * beach (true / false) is written on the land tiles of the selection, the
 * rest on its water tiles.
 */
function paint(workspace, body) {
    let metadata = WORKSPACE.getMetadata(workspace);
    let mesh = WORKSPACE.readMesh(workspace);
    let size = metadata.wSIZE;

    undo.commandPerformed(workspace, {
        command: "Water Paint",
        files: { '/mesh.json': mesh },
    });

    let props = body.props || {};
    let clear = body.clear || [];
    let dir = null;
    if (body.autoDirection && body.selection && body.selection.type === 'line') {
        dir = lineDirection(body.selection);
    }

    let painted = 0, skipped = 0;
    forEachSelected(size, body.selection, body.width, (x, y) => {
        let tile = mesh[x] && mesh[x][y];
        if (tile && !isWater(tile)) {
            if (body.clearAll || props.beach === false || clear.includes('beach')) {
                if (tile.beach) { delete tile.beach; painted++; } else skipped++;
            } else if (props.beach) { tile.beach = true; painted++; }
            else skipped++;
            return;
        }
        if (!isWater(tile)) { skipped++; return; }
        if (body.clearAll) {
            if (tile.water) { delete tile.water; painted++; }
            return;
        }
        let w = tile.water || {};
        if (dir) {
            w.flowX = Math.round(dir[0] * 1000) / 1000;
            w.flowY = Math.round(dir[1] * 1000) / 1000;
        } else if (props.flowX !== undefined || props.flowY !== undefined) {
            w.flowX = Number(props.flowX) || 0;
            w.flowY = Number(props.flowY) || 0;
        }
        if (props.flowSpeed !== undefined) w.flowSpeed = Math.max(0, Number(props.flowSpeed) || 0);
        if (props.body !== undefined) {
            if (BODIES.includes(props.body)) w.body = props.body; else delete w.body;
        }
        if (props.edge !== undefined) {
            if (EDGES.includes(props.edge)) w.edge = props.edge; else delete w.edge;
        }
        if (props.tint !== undefined) {
            let t = cleanTint(props.tint);
            if (t) w.tint = t; else delete w.tint;
        }
        if (props.anim !== undefined) {
            let a = Math.max(0, Math.min(1, Number(props.anim)));
            if (isNaN(a) || a >= 0.995) delete w.anim; else w.anim = Math.round(a * 100) / 100;
        }
        for (let k of clear) {
            if (k === 'flow') { delete w.flowX; delete w.flowY; delete w.flowSpeed; }
            else delete w[k];
        }
        if (Object.keys(w).length === 0) delete tile.water; else tile.water = w;
        painted++;
    });

    WORKSPACE.writeMesh(workspace, mesh);
    return { painted, skipped };
}

function writeImage(workspace, filename, mesh, size, func) {
    let img = new Jimp(size, size);
    for (let x = 0; x < size; x++) {
        for (let y = 0; y < size; y++) {
            img.setPixelColor(func(mesh[x][y]), x, y);
        }
    }
    img.write(WORKSPACE.getBasePath(workspace) + '/' + filename + '.png');
}

function saveImages(workspace) {
    let metadata = WORKSPACE.getMetadata(workspace);
    let mesh = WORKSPACE.readMesh(workspace);
    let size = metadata.wSIZE;

    writeImage(workspace, 'water_flow', mesh, size, (tile) => {
        if (!isWater(tile)) return EMPTY;
        let w = tile.water || {};
        let fx = Number(w.flowX) || 0, fy = Number(w.flowY) || 0, speed = Number(w.flowSpeed) || 0;
        let len = Math.sqrt(fx * fx + fy * fy);
        if (len < 0.001 || speed <= 0) return Jimp.rgbaToInt(128, 128, 0, 255);
        return Jimp.rgbaToInt(
            128 + Math.round(127 * fx / len),
            128 + Math.round(127 * fy / len),
            Math.round(255 * Math.min(speed, MAX_SPEED) / MAX_SPEED), 255);
    });
    writeImage(workspace, 'water_tint', mesh, size, (tile) => {
        if (!isWater(tile)) return EMPTY;
        let t = tile.water && tile.water.tint;
        if (!t) return Jimp.rgbaToInt(128, 128, 128, 255);
        return Jimp.rgbaToInt(t.r, t.g, t.b, 255);
    });
    writeImage(workspace, 'water_anim', mesh, size, (tile) => {
        if (!isWater(tile)) return EMPTY;
        let a = tile.water && tile.water.anim !== undefined ? Number(tile.water.anim) : 1;
        let v = Math.round(255 * Math.max(0, Math.min(1, a)));
        return Jimp.rgbaToInt(v, v, v, 255);
    });
    writeImage(workspace, 'water_body', mesh, size, (tile) => {
        if (!isWater(tile)) return EMPTY;
        let w = tile.water || {};
        let gb = BODY_COLOR[w.body] || [0, 0];
        return Jimp.rgbaToInt(EDGE_RED[w.edge] || 0, gb[0], gb[1], 255);
    });
    writeImage(workspace, 'water_beach', mesh, size, (tile) => {
        if (!tile || isWater(tile)) return EMPTY;
        let v = tile.beach ? 255 : 0;
        return Jimp.rgbaToInt(v, v, v, 255);
    });
    return true;
}

async function readImage(workspace, filename, size, func) {
    let path = WORKSPACE.getBasePath(workspace) + '/' + filename + '.png';
    if (!fs.existsSync(path)) return false;
    let image = await Jimp.read(path);
    for (let x = 0; x < size; x++) {
        for (let y = 0; y < size; y++) {
            func(x, y, Jimp.intToRGBA(image.getPixelColor(x, y)));
        }
    }
    return true;
}

function nearest(v, options) {
    let best = null, bestD = Infinity;
    for (let k in options) {
        let d = Math.abs(options[k][0] - v[0]) + Math.abs(options[k][1] - v[1]);
        if (d < bestD) { bestD = d; best = k; }
    }
    return bestD < 96 ? best : null;
}

async function loadImages(workspace) {
    let metadata = WORKSPACE.getMetadata(workspace);
    let mesh = WORKSPACE.readMesh(workspace);
    let size = metadata.wSIZE;

    undo.commandPerformed(workspace, {
        command: "Load water images",
        files: { '/mesh.json': mesh },
    });

    let water = (x, y) => {
        let tile = mesh[x][y];
        if (!isWater(tile)) return null;
        if (!tile.water) tile.water = {};
        return tile.water;
    };
    let loaded = [];
    if (await readImage(workspace, 'water_flow', size, (x, y, c) => {
        let w = water(x, y); if (!w || c.a === 0) return;
        let dx = (c.r - 128) / 127, dy = (c.g - 128) / 127;
        let speed = c.b / 255 * MAX_SPEED;
        let len = Math.sqrt(dx * dx + dy * dy);
        if (len < 0.1 || speed < 0.01) { delete w.flowX; delete w.flowY; delete w.flowSpeed; return; }
        w.flowX = Math.round(dx / len * 1000) / 1000;
        w.flowY = Math.round(dy / len * 1000) / 1000;
        w.flowSpeed = Math.round(speed * 100) / 100;
    })) loaded.push('water_flow');
    if (await readImage(workspace, 'water_tint', size, (x, y, c) => {
        let w = water(x, y); if (!w || c.a === 0) return;
        if (c.r === 128 && c.g === 128 && c.b === 128) delete w.tint;
        else w.tint = { r: c.r, g: c.g, b: c.b };
    })) loaded.push('water_tint');
    if (await readImage(workspace, 'water_anim', size, (x, y, c) => {
        let w = water(x, y); if (!w || c.a === 0) return;
        let a = c.r / 255;
        if (a >= 0.995) delete w.anim; else w.anim = Math.round(a * 100) / 100;
    })) loaded.push('water_anim');
    if (await readImage(workspace, 'water_body', size, (x, y, c) => {
        let w = water(x, y); if (!w || c.a === 0) return;
        let body = nearest([c.g, c.b], BODY_COLOR);
        if (body && (c.g > 64 || c.b > 64)) w.body = body; else delete w.body;
        if (c.r > 192) w.edge = 'artificial';
        else if (c.r > 64) w.edge = 'natural';
        else delete w.edge;
    })) loaded.push('water_body');
    if (await readImage(workspace, 'water_beach', size, (x, y, c) => {
        let tile = mesh[x][y];
        if (!tile || isWater(tile) || c.a === 0) return;
        if (c.r > 127) tile.beach = true; else delete tile.beach;
    })) loaded.push('water_beach');

    for (let x = 0; x < size; x++) {
        for (let y = 0; y < size; y++) {
            let tile = mesh[x][y];
            if (tile && tile.water && Object.keys(tile.water).length === 0) delete tile.water;
        }
    }

    WORKSPACE.writeMesh(workspace, mesh);
    return { loaded };
}

exports.paint = paint;
exports.saveImages = saveImages;
exports.loadImages = loadImages;

exports.init = (app) => {
    app.post('/paint/:workspace', (req, res) => {
        res.send(paint(req.params.workspace, req.body));
    });
    app.get('/images/save/:workspace', (req, res) => {
        res.send(saveImages(req.params.workspace));
    });
    app.get('/images/load/:workspace', async (req, res) => {
        res.send(await loadImages(req.params.workspace));
    });
    return app;
}
