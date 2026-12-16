/**
 * General purpose tools (cut/copy/paste)
 */
var undo = require('./undo.js');
var WORKSPACE = require('../workspace.js');

function selection(workspace, params) {
    return WORKSPACE.getSelection(workspace);
}

function saveSelection(workspace, params) {
    let old_selection = WORKSPACE.getSelection(workspace) || {};
    undo.commandPerformed(workspace,{
        command: "Load from clipboard",
        files: {
            '/selection.json': old_selection
        },
    })

    let selection = params.selection;
    if (!selection || !selection.mesh) return;

    WORKSPACE.writeSelection(workspace, selection);
}

function KEY(x,y) { return x + ',' + y }

function copy(workspace, params, remove_existing = false) {
    let mesh = WORKSPACE.readMesh(workspace);
    let objects = WORKSPACE.readObjects(workspace);
    let old_selection = WORKSPACE.getSelection(workspace) || {};

    undo.commandPerformed(workspace,{
        command: remove_existing ? 'Cut Area' : 'Copy Area',
        files: {
            '/mesh.json': mesh,
            '/objects.json': objects,
            '/selection.json': old_selection
        },
    })

    let selection = {
        mesh: []
    };

    selection.w = params.selection.maxx - params.selection.minx;
    selection.h = params.selection.maxy - params.selection.miny;

    let minx = params.selection.minx;
    let miny = params.selection.miny;

    let indexed_objects = {};
    let original_keys = {};
    for (let i in objects) {
        indexed_objects[ KEY(objects[i].x,objects[i].y) ] = objects[i];
        original_keys[KEY(objects[i].x,objects[i].y)] = i;
    }

    for (let x = 0; x < selection.w; x++) {
        let row = [];
        for (let y = 0; y < selection.h; y++) {
            let contents = {};
            let tile = mesh[x + minx][y + miny];
            if (params.layers['color']) {
                contents.color = tile.color;
                if (remove_existing) tile.color = { r: 255, g: 255, b: 255};
            }
            if (params.layers['height']) {
                contents.elevation = tile.elevation;
                if (remove_existing) tile.elevation = 0;
            }
            if (params.layers['buildings']) {
                contents.texture1 = tile.texture1;
                contents.texture2 = tile.texture2;
                contents.orientation = tile.orientation;
                contents.buildings = tile.buildings;

                if (remove_existing) {
                    delete tile.texture1;
                    delete tile.texture2;
                    delete tile.buildings;
                }
            }
            if (params.layers['scenery']) {
                let key = KEY(x + minx, y + miny);
                if (indexed_objects[key]) {
                    let o = indexed_objects[key];
                    if (remove_existing) {
                        delete objects[original_keys[key]];
                    }

                    o.x = x;
                    o.y = y;
                    o.gx = x;
                    o.gy = y;

                    contents.object = o;
                }
            }

            row.push(contents);
        }
        selection.mesh.push(row);
    }

    if (remove_existing) {
        WORKSPACE.writeObjects(workspace, objects);
        WORKSPACE.writeMesh(workspace, mesh);
    }

    WORKSPACE.writeSelection(workspace, selection);
}

const CORNERS_CLOCKWISE = ['tl', 'tr', 'br', 'bl'];

function rotateRoof(roof, counterclockwise) {
    let corner = CORNERS_CLOCKWISE.indexOf(roof.position);
    if (corner < 0) return roof;
    let position = CORNERS_CLOCKWISE[(corner + (counterclockwise ? 3 : 1)) % 4];
    return Object.assign({}, roof, { position: position });
}

// Works on anything with texture1/texture2/orientation: ground tiles and upper floors.
// diaga splits a tile into bl (texture1) and tr (texture2), diagb into tl and br.
function rotateFloor(floor, counterclockwise) {
    let diaga = floor.orientation == 'diaga';
    let swap = diaga == counterclockwise;
    return {
        texture1: swap ? floor.texture2 : floor.texture1,
        texture2: swap ? floor.texture1 : floor.texture2,
        orientation: diaga ? 'diagb' : 'diaga',
    };
}

function setGround(tile, floor) {
    for (let key of ['texture1', 'texture2', 'orientation']) {
        if (floor[key]) tile[key] = floor[key]; else delete tile[key];
    }
}

// Rotates the selection by transposing width and height
function paste_rotated(workspace, params) {
    let counterclockwise = !!params.counterclockwise;
    let selection = WORKSPACE.getSelection(workspace);
    if (!selection) return;

    let mesh = WORKSPACE.readMesh(workspace);
    let objects = WORKSPACE.readObjects(workspace);

    let metadata = WORKSPACE.getMetadata(workspace);

    undo.commandPerformed(workspace,{
        command: 'Paste Area Rotated',
        files: {
            '/mesh.json': mesh,
            '/objects.json': objects,
        },
    })

    let minx = params.selection.x;
    let miny = params.selection.y;
    
    let target = (x, y) => counterclockwise
        ? [x + minx, selection.w - y - 1 + miny]
        : [selection.h - x - 1 + minx, y + miny];

    // Iterate, note the transposed parameters
    for (let x = 0; x < selection.h; x++) {
        for (let y = 0; y < selection.w; y++) {

            let sel = selection.mesh[y][x];
            let [tx, ty] = target(x, y);
            let tile = mesh[tx][ty];

            if (params.layers['color'] && sel.color) {
                tile.color = sel.color;
            }
            if (params.layers['height'] && sel.elevation) {
                tile.elevation = sel.elevation;
            }
            
            if (params.layers['buildings']) {
                setGround(tile, rotateFloor(sel, counterclockwise));
                delete tile.buildings;
            }
            
            if (params.layers['scenery']) {
                let key = KEY(tx, ty);
                if (objects[key]) {
                    delete objects[key];
                }
                if (sel.object) {
                    let no = sel.object;
                    no.x = tx;
                    no.y = ty;

                    let new_rotation = (Number(sel.object.rotation || 0) + (counterclockwise ? 90 : 270)) % 360;

                    if (new_rotation) no.rotation = new_rotation;
                    else delete no.rotation;
                    
                    no.gx = no.x + metadata.MIN_X;
                    no.gy = no.y + metadata.MIN_Y;

                    objects[key] = no;
                }
            }
        }
    }

    // Walls break everything.
    if (params.layers['buildings']) {
        for (let x = 0; x < selection.h; x++) {
            for (let y = 0; y < selection.w; y++) {
                let sel = selection.mesh[y][x];

                let [tx, ty] = target(x, y);

                if (!sel.buildings) continue;

                let add_tile_building = (x,y,level,type,value) => {
                    let tile = mesh[x][y];
                    if (!tile.buildings) tile.buildings = {};
                    if (!tile.buildings['level' + level]) tile.buildings['level' + level] = {};

                    if (type == 'walls') {
                        if (!tile.buildings['level' + level].walls) tile.buildings['level' + level].walls = [];
                        tile.buildings['level' + level].walls.push(value);
                    } else {
                        tile.buildings['level' + level][type] = value;
                    }
                }

                for (let level = 0; level < 4; level++) {
                    let l = sel.buildings['level' + level];
                    if (!l) continue;

                    if (l.roof) add_tile_building(tx, ty, level, 'roof', rotateRoof(l.roof, counterclockwise));
                    if (l.floor) add_tile_building(tx, ty, level, 'floor', rotateFloor(l.floor, counterclockwise));

                    if (l.walls) {
                        for (let w of l.walls) {
                            if (counterclockwise) {
                                if (w.position == 'plusx') {
                                    add_tile_building(tx, ty, level, 'walls', { position: 'plusy', type: w.type, invert: !w.invert });
                                } else if (w.position == 'plusy') {
                                    add_tile_building(tx, ty + 1, level, 'walls', { position: 'plusx', type: w.type, invert: w.invert });
                                } else if (w.position == 'diaga') {
                                    add_tile_building(tx, ty, level, 'walls', { position: 'diagb', type: w.type, invert: !w.invert });
                                } else if (w.position == 'diagb') {
                                    add_tile_building(tx, ty, level, 'walls', { position: 'diaga', type: w.type, invert: w.invert });
                                }
                            } else if (w.position == 'plusx') {
                                add_tile_building(tx + 1, ty, level, 'walls', { position: 'plusy', type: w.type, invert: w.invert });
                            } else if (w.position == 'plusy') {
                                add_tile_building(tx, ty, level, 'walls', { position: 'plusx', type: w.type, invert: !w.invert });
                            } else if (w.position == 'diaga') {
                                add_tile_building(tx, ty, level, 'walls', { position: 'diagb', type: w.type, invert: w.invert });
                            } else if (w.position == 'diagb') {
                                add_tile_building(tx, ty, level, 'walls', { position: 'diaga', type: w.type, invert: !w.invert });
                            }
                        }
                    }
                }
            }
        }
    }

    WORKSPACE.writeObjects(workspace, objects);
    WORKSPACE.writeMesh(workspace, mesh);
}

function paste(workspace, params) {
    let selection = WORKSPACE.getSelection(workspace);
    if (!selection) return;

    let mesh = WORKSPACE.readMesh(workspace);
    let objects = WORKSPACE.readObjects(workspace);

    let metadata = WORKSPACE.getMetadata(workspace);

    undo.commandPerformed(workspace,{
        command: 'Paste Area',
        files: {
            '/mesh.json': mesh,
            '/objects.json': objects,
        },
    })

    let minx = params.selection.x;
    let miny = params.selection.y;

    for (let x = 0; x < selection.w; x++) {
        for (let y = 0; y < selection.h; y++) {
            let sel = selection.mesh[x][y];
            let tile = mesh[x + minx][y + miny];
            if (params.layers['color'] && sel.color) {
                tile.color = sel.color;
            }
            if (params.layers['height'] && sel.elevation) {
                tile.elevation = sel.elevation;
            }
            if (params.layers['buildings']) {
                setGround(tile, sel);
                if (sel.buildings) tile.buildings = sel.buildings; else delete tile.buildings;
            }
            if (params.layers['scenery']) {
                let key = KEY(x + minx,y + miny);
                if (objects[key]) {
                    delete objects[key];
                }
                if (sel.object) {
                    let no = sel.object;
                    no.x = x + minx;
                    no.y = y + miny;
                    no.gx = no.x + metadata.MIN_X;
                    no.gy = no.y + metadata.MIN_Y;

                    objects[key] = no;
                }
            }
        }
    }

    WORKSPACE.writeObjects(workspace, objects);
    WORKSPACE.writeMesh(workspace, mesh);
}

exports.init = (app) => {
    app.post('/cut/:workspace', (req, res) => {
        res.send(copy(req.params.workspace, req.body, true));
    })
    app.post('/copy/:workspace', (req, res) => {
        res.send(copy(req.params.workspace, req.body, false));
    })
    app.post('/paste/:workspace', (req, res) => {
        res.send(paste(req.params.workspace, req.body));
    })
    app.post('/paste-rotated/:workspace', (req, res) => {
        res.send(paste_rotated(req.params.workspace, req.body));
    })
    app.get('/selection/:workspace', (req, res) => {
        res.send(selection(req.params.workspace));
    })
    app.post('/selection/:workspace', (req, res) => {
        res.send(saveSelection(req.params.workspace, req.body));
    })
    return app;
}