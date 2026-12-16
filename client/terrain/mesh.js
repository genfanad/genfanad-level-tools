// A rewrite of the terrain code to be more modular.
// TODO: Fix the missing roof configurations (diagonally joined roofs)
// TODO: possible performance optimization: texture atlases to reduce texture swaps

class TerrainMesh {
    constructor(metadata, params, raw, mesh, walls, roofs, wireframe, collision, music, location, water) {
        this.metadata = metadata;
        this.params = params;
        this.raw = raw;

        this.scene = undefined;
        this.showRoofs = true;

        this.mesh = mesh;
        this.walls = walls;
        this.roofs = roofs;
        this.wireframe = wireframe;
        this.collision = collision;
        this.music = music;
        this.location = location;
        this.water = water;
    }

    toggleRoofs() {
        this.setIndoorStatus(!this.showRoofs);
    }

    setIndoorStatus(indoors) {
        if (indoors && this.showRoofs) {
            if (this.scene) this.scene.remove(this.roofs);
            this.showRoofs = false;
        } else if (!indoors && !this.showRoofs) {
            if (this.scene) this.scene.add(this.roofs);
            this.showRoofs = true;
        }
    }

    addToScene(scene) {
        if (this.scene) throw "Already in scene";

        this.scene = scene;
        this.scene.add(this.mesh);
        this.scene.add(this.wireframe);
        this.scene.add(this.walls);
        if (this.showRoofs) this.scene.add(this.roofs);
    }

    removeFromScene() {
        if (!this.scene) throw "Not in a scene.";

        this.scene.remove(this.mesh);
        this.scene.remove(this.wireframe);
        this.scene.remove(this.walls);
        if (this.showRoofs) this.scene.remove(this.roofs);
        delete this.scene;
    }

    /*isInside(localX, localY) {
        let xx = Math.floor(localX), yy = Math.floor(localY);
        if (xx < 0 || yy < 0 || xx >= wSIZE || yy >= wSIZE) return false;
        return this.mesh[xx][yy].indoor || false;
    }*/

    // TODO: Make this better?
    heightAt(x,y) {
        let xx = MOD(Math.floor(x),this.metadata.wSIZE);
        let yy = MOD(Math.floor(y),this.metadata.wSIZE);

        if (this.raw[xx][yy].override) {
            return this.raw[xx][yy].override;
        }

        let xxp = xx + 1 > this.metadata.wSIZE ? xx : xx + 1, yyp = yy + 1 > this.metadata.wSIZE ? yy : yy + 1;
        let px = 1.0 - (x - xx) / 1.0, py = 1.0 - (y - yy) / 1.0;

        let p0 = this.elevation(xx,yy);
        let p1 = this.elevation(xxp,yy);
        let p2 = this.elevation(xx,yyp);
        let p3 = this.elevation(xxp,yyp);

        let h0 = p0 * px + p1 * (1 - px);
        let h1 = p2 * px + p3 * (1 - px);
        let h = h0 * py + h1 * (1 - py);
        return h;
    }

    tileHeights(x,y) {
        let xx = MOD(Math.floor(x),this.metadata.wSIZE);
        let yy = MOD(Math.floor(y),this.metadata.wSIZE);

        let xxp = xx + 1 > this.metadata.wSIZE ? xx : xx + 1, yyp = yy + 1 > this.metadata.wSIZE ? yy : yy + 1;

        let t = this.raw[xx][yy];
        if (t.overhang == 'x') {
            xxp = xx;
        } else if (t.overhang == 'y') {
            yyp = yy;
        } else if (t.overhang == 'xy') {
            xxp = xx;
            yyp = yy;
        }

        let p0 = this.elevation(xx,yy);
        let p1 = this.elevation(xxp,yy);
        let p2 = this.elevation(xx,yyp);
        let p3 = this.elevation(xxp,yyp);
        return [p0,p1,p2,p3];
    }

    elevation(xx, yy) {
        return this.raw[xx][yy].elevation || 0.0;
    }

    getTile(x, y) {
        return this.raw[Math.floor(x)][Math.floor(y)];
    }
}

function MOD(x,y) {
    return ((x%y)+y)%y;
}

const TEXTURE_LIGHT = new THREE.Color(1,1,1);
const TEXTURE_SHADOW = new THREE.Color(0.7,0.7,0.7);

let u0 = new THREE.Vector2(0,0);
let u1 = new THREE.Vector2(1,0);
let u2 = new THREE.Vector2(1,1);
let u3 = new THREE.Vector2(0,1);

let uHalf = new THREE.Vector2(0.5,1);
let uHalfLeft = new THREE.Vector2(-0.5,1);

const diaga_uvs_0 = [u3, u0, u1];
const diaga_uvs_1 = [u3, u1, u2];
const diagb_uvs_0 = [u3, u0, u2];
const diagb_uvs_1 = [u2, u0, u1];

const DEFAULT_COLOR = new THREE.Color(); 
const SHADOW_COLOR = new THREE.Color(0.7,0.7,0.7);

const UNIQUE_COLORS = [
    new THREE.Color(1.0,0.0,0.0),
    new THREE.Color(0.0,1.0,0.0),
    new THREE.Color(0.0,0.0,1.0),

    new THREE.Color(0.5,0.0,0.0),
    new THREE.Color(0.0,0.5,0.0),
    new THREE.Color(0.0,0.0,0.5),

    new THREE.Color(1.0,1.0,0.0),
    new THREE.Color(0.0,1.0,1.0),
    new THREE.Color(1.0,0.0,1.0),

    new THREE.Color(0.5,0.5,0.0),
    new THREE.Color(0.0,0.5,0.5),
    new THREE.Color(0.5,0.0,0.5),

    new THREE.Color(1.0,0.5,0.0),
    new THREE.Color(0.0,1.0,0.5),
    new THREE.Color(0.5,0.0,1.0),
    
    new THREE.Color(0.5,1.0,0.0),
    new THREE.Color(0.0,0.5,1.0),
    new THREE.Color(1.0,0.0,0.5),
]

function face(v0, v1, v2, material, shade) {
    let face = new THREE.Face3(v0, v1, v2);
    face.materialIndex = material;
    if (shade) {
        face.vertexColors[0] = shade;
        face.vertexColors[1] = shade;
        face.vertexColors[2] = shade;
    }
    return face;
}

function createWaterShader(texture) {
    let uniforms = {
        texture: { type: "t", value: texture },
        u_time: DATA.shader_uniforms.u_time,
    }

    let shaderMaterial = new THREE.ShaderMaterial({
        uniforms: uniforms,
        vertexShader: 
            " attribute vec2 flow; " +
            " varying vec2 vFlow; " +

            " varying vec3 vColor; " +
            " varying vec2 vUv; " +
            " varying vec3 vPosition; " +
            " void main() " +
            " {" +
            " vUv = uv; vColor = color; vPosition = position; vFlow = flow; " +
            " vec4 modelViewPosition = modelViewMatrix * vec4(position, 1.0);" +
            " gl_Position = projectionMatrix * modelViewPosition; " +
            " }",
        fragmentShader: DATA.water_shader,
        vertexColors: THREE.VertexColors
    });
    return shaderMaterial;
}

class MeshLoader {
    constructor() {}

    useMetadata(metadata) {
        this.metadata = metadata;
    }

    useWallDefinitions(walls) {
        this.walls = walls;
    }

    useRoofDefinitions(roofs) {
        this.roofs = roofs;
    }

    useTextureManager(textureManager) {
        this.textureManager = textureManager;
    }

    /**
     * Iterates over all tiles in the mesh and populates a vertex for
     * every x/y coordinate in the mesh.
     */
    prepareVertices(mesh) {
        let geo = new THREE.Geometry();
        let curId = 0;

        let vertices = [];
        for (let x = 0; x <= this.metadata.wSIZE; x++) {
            if (!mesh[x]) mesh[x] = [];

            vertices[x] = [];
            for (let y = 0; y <= this.metadata.wSIZE; y++) {
                if (!mesh[x][y]) mesh[x][y] = { color: {r:255, g:255,b:255} };

                let tile = mesh[x][y];

                // Defaulting
                if (!tile.draw) tile.draw = 'blend';
                if (!tile.orientation) tile.orientation = 'diagb';

                if (tile.color) {
                    tile.threeColor = new THREE.Color(tile.color.r / 255, tile.color.g / 255, tile.color.b / 255);
                    tile.threeShadowColor = 
                        new THREE.Color(
                            0.7 * tile.color.r / 255, 
                            0.7 * tile.color.g / 255,
                            0.7 * tile.color.b / 255);
                } else {
                    tile.threeColor = new THREE.Color(1.0,1.0,1.0);
                    tile.threeShadowColor = new THREE.Color(1.0,1.0,1.0);
                }

                if (tile.water) {
                    let w = tile.water;
                    let flowX = w.flowX || 0.0;
                    let flowY = w.flowY || 0.0;
            
                    // normalize vector.
                    let len = Math.sqrt(flowX * flowX + flowY * flowY);
                    flowX /= len;
                    flowY /= len;
            
                    let speed = w.flowSpeed || 0.0;
                    flowX *= speed;
                    flowY *= speed;

                    tile.waterFlow = [flowX, flowY];
            
                    let depth = w.depth || 0;
            
                    let r = 128 + Math.floor(127 * flowX / WATER_ENCODE_RANGE);
                    let g = 128 + Math.floor(127 * flowY / WATER_ENCODE_RANGE);
                    let b = Math.floor(255 * depth / 3.0);

                    tile.threeWaterColor = new THREE.Color(r / 255.0, g / 255.0, b / 255.0, 1.0);
                } else {
                    tile.threeWaterColor = new THREE.Color(1.0,1.0,1.0)
                }

                if (!tile.color && !tile.texture1 && !tile.texture2) tile.draw = 'none';

                let pos = new THREE.Vector3(x, tile.elevation || 0.0, y);

                let info = { 
                    vector: pos,
                    index: curId++,
                    additional_vertices: [],
                };
                vertices[x][y] = info;
                geo.vertices.push(pos);

                if (tile.overhang) {
                    console.log(tile.overhang);
                    let v10 = new THREE.Vector3(x + 1.0, tile.elevation || 0.0, y);
                    let v11 = new THREE.Vector3(x + 1.0, tile.elevation || 0.0, y + 1.0);
                    let v01 = new THREE.Vector3(x, tile.elevation || 0.0, y + 1.0);
                    info.additional_vertices.push([curId++, v10]);
                    info.additional_vertices.push([curId++, v11]);
                    info.additional_vertices.push([curId++, v01]);
                    geo.vertices.push(v10);
                    geo.vertices.push(v11);
                    geo.vertices.push(v01);
                }
            }
        }
        return { geometry: geo, vertices: vertices };
    }

    materialIndex(materials, materialMap, type, texture, prefix) {
        if (!texture) return 0;
        if (materialMap[texture]) return materialMap[texture];

        let material;
        let map = this.textureManager.get(prefix + texture);
        map.wrapS = THREE.RepeatWrapping;
        map.wrapT = THREE.RepeatWrapping;

        if (window.DATA && texture == 'water.png') {
            material = createWaterShader(
                //this.textureManager.get('uv.png')
                map
            );
        } else if (type == 'lambert') {
            material = new THREE.MeshLambertMaterial( { 
                vertexColors: THREE.VertexColors,
                map: map,
                side: THREE.FrontSide
            });
        } else if (type == 'basic') {
            material = new THREE.MeshBasicMaterial({
                vertexColors: THREE.VertexColors,
                map: map,
                transparent: true,
                alphaTest: 0.5,
                side: THREE.DoubleSide
            });
        } else if (type == 'wireframe') {
            material = new THREE.MeshBasicMaterial({
                color: 'yellow',
                wireframe: true,
                alphaTest: 0.5,
                side: THREE.DoubleSide
            });
        }
        materialMap[texture] = materials.length;
        materials.push(material);

        return materialMap[texture];
    }
    
    // Figures out the neighbor vertex colors for t00.
    computeVertexColors(t00, t01, t10, t11) {
        // BLEND MODE
        if (t00.blend_colors) {
            return {
                "00": !t00.shadow ? t00.threeColor : t00.threeShadowColor,
                "01": !t01.shadow ? t01.threeColor : t01.threeShadowColor,
                "10": !t10.shadow ? t10.threeColor : t10.threeShadowColor,
                "11": !t11.shadow ? t11.threeColor : t11.threeShadowColor,
    
                "w00": t00.threeWaterColor,
                "w01": t01.threeWaterColor,
                "w10": t10.threeWaterColor,
                "w11": t11.threeWaterColor,
    
                // TODO: do we want texture coloring?
                "t00": !t00.shadow ? TEXTURE_LIGHT : TEXTURE_SHADOW,
                "t01": !t01.shadow ? TEXTURE_LIGHT : TEXTURE_SHADOW,
                "t10": !t10.shadow ? TEXTURE_LIGHT : TEXTURE_SHADOW,
                "t11": !t11.shadow ? TEXTURE_LIGHT : TEXTURE_SHADOW,
            }
        } else {
            // Pixelated mode.
            return {
                "00": !t00.shadow ? t00.threeColor : t00.threeShadowColor,
                "01": !t01.shadow ? t00.threeColor : t00.threeShadowColor,
                "10": !t10.shadow ? t00.threeColor : t00.threeShadowColor,
                "11": !t11.shadow ? t00.threeColor : t00.threeShadowColor,
    
                "w00": t00.threeWaterColor,
                "w01": t01.threeWaterColor,
                "w10": t10.threeWaterColor,
                "w11": t11.threeWaterColor,
    
                // TODO: do we want texture coloring?
                "t00": !t00.shadow ? TEXTURE_LIGHT : TEXTURE_SHADOW,
                "t01": !t01.shadow ? TEXTURE_LIGHT : TEXTURE_SHADOW,
                "t10": !t10.shadow ? TEXTURE_LIGHT : TEXTURE_SHADOW,
                "t11": !t11.shadow ? TEXTURE_LIGHT : TEXTURE_SHADOW,
            }
        }
    }

    /**
     * Iterates over all tiles and actually creates the terrain faces
     * for those tiles.
     */
    populateGeometry(tiles, preparedVertices) {
        // Keep track of which material each texutre corresponds to.
        let materials = [];
        let materialMap = {};
        materials.push(new THREE.MeshLambertMaterial( { 
            vertexColors: THREE.VertexColors,
            side: THREE.FrontSide,
            //wireframe: true,
        }));

        // Extract for simpler code
        let vertices = preparedVertices.vertices;
        let geometry = preparedVertices.geometry;

        let flow = [];

        for (let x = 0; x < this.metadata.wSIZE; x++) {
            for (let y = 0; y < this.metadata.wSIZE; y++) {
                let tile = tiles[x][y];
                //  tile.draw == none -> do not draw this tile
                if (tile.draw == 'none') continue;

                let v00 = vertices[x][y].index;
                let v10 = vertices[x + 1][y].index;
                let v11 = vertices[x + 1][y + 1].index;
                let v01 = vertices[x][y + 1].index;

                if (tile.overhang == 'x') {
                    v10 = vertices[x][y].additional_vertices[0][0];
                    v11 = vertices[x][y].additional_vertices[1][0];
                  } else if (tile.overhang == 'y') {
                    v11 = vertices[x][y].additional_vertices[1][0];
                    v01 = vertices[x][y].additional_vertices[2][0];
                  } else if (tile.overhang == 'xy') {
                    v10 = vertices[x][y].additional_vertices[0][0];
                    v11 = vertices[x][y].additional_vertices[1][0];
                    v01 = vertices[x][y].additional_vertices[2][0];
                  }

                let face1, face2;

                let material1 = this.materialIndex(materials, materialMap, 'lambert', tile.texture1, 'buildings/floors/');
                let material2 = this.materialIndex(materials, materialMap, 'lambert', tile.texture2, 'buildings/floors/');

                let vertexColors = this.computeVertexColors(tiles[x][y], tiles[x][y+1], tiles[x+1][y], tiles[x+1][y+1]);

                let draw1 = true;
                let draw2 = true;

                if (material1 == 0 && !tile.color) draw1 = false;
                if (material2 == 0 && !tile.color) draw2 = false; 

                if (tile.orientation == 'diaga') {
                    face1 = new THREE.Face3(v00,v01,v11);
                    face2 = new THREE.Face3(v00,v11,v10);

                    let prefix1 = tile.texture1 == 'water.png' ? "w" : material1 == 0 ? "" : "t";
                    face1.vertexColors[0] = vertexColors[prefix1 + "00"];
                    face1.vertexColors[1] = vertexColors[prefix1 + "01"];
                    face1.vertexColors[2] = vertexColors[prefix1 + "11"];

                    let prefix2 = tile.texture2 == 'water.png' ? "w" : material2 == 0 ? "" : "t";
                    face2.vertexColors[0] = vertexColors[prefix2 + "00"];
                    face2.vertexColors[1] = vertexColors[prefix2 + "11"];
                    face2.vertexColors[2] = vertexColors[prefix2 + "10"];
                    
                    if (draw1) {
                        geometry.faceVertexUvs[0].push(diaga_uvs_0);
                    }
                    if (draw2) {
                        geometry.faceVertexUvs[0].push(diaga_uvs_1);
                    }
                } else {
                    face1 = new THREE.Face3(v00,v01,v10);
                    face2 = new THREE.Face3(v10,v01,v11);
                    
                    let prefix1 = tile.texture1 == 'water.png' ? "w" : material1 == 0 ? "" : "t";
                    face1.vertexColors[0] = vertexColors[prefix1 + "00"];
                    face1.vertexColors[1] = vertexColors[prefix1 + "01"];
                    face1.vertexColors[2] = vertexColors[prefix1 + "10"];

                    let prefix2 = tile.texture2 == 'water.png' ? "w" : material2 == 0 ? "" : "t";
                    face2.vertexColors[0] = vertexColors[prefix2 + "10"];
                    face2.vertexColors[1] = vertexColors[prefix2 + "01"];
                    face2.vertexColors[2] = vertexColors[prefix2 + "11"];

                    if (draw1) {
                        geometry.faceVertexUvs[0].push(diagb_uvs_0);
                    } 
                    if (draw2) {
                        geometry.faceVertexUvs[0].push(diagb_uvs_1);
                    }
                }

                face1.materialIndex = material1;
                face2.materialIndex = material2;

                if (draw1) {
                    geometry.faces.push(face1);
                    for (let i = 0; i < 3; i++) {
                        flow.push(tile.waterFlow ? tile.waterFlow[0] : 0.0);
                        flow.push(tile.waterFlow ? tile.waterFlow[1] : 0.0);
                    }
                } 
                if (draw2) {
                    geometry.faces.push(face2);
                    for (let i = 0; i < 3; i++) {
                        flow.push(tile.waterFlow ? tile.waterFlow[0] : 0.0);
                        flow.push(tile.waterFlow ? tile.waterFlow[1] : 0.0);
                    }
                }
            }
        }

        geometry.computeFaceNormals();
        geometry.computeVertexNormals();

        let buffergeometry = new THREE.BufferGeometry().fromGeometry(geometry);
        buffergeometry.addAttribute('flow', new THREE.Float32BufferAttribute(Float32Array.from(flow), 2));

        let mesh = new THREE.Mesh(buffergeometry, materials);
        mesh.matrixAutoUpdate = false;
        return mesh;
    }

    generateWalls(tiles, name, yOff, W) {
        let materials = [];
        materials.push(new THREE.MeshLambertMaterial( { 
            vertexColors: THREE.VertexColors,
            side: THREE.FrontSide,
            //wireframe: true,
        }));
        let materialMap = {};

        // Precompute the materials and tiles.
        let protofaces = {};
        for (let x = 0; x <= this.metadata.wSIZE; x++) {
            for (let y = 0; y <= this.metadata.wSIZE; y++) {
                let tile = tiles[x][y];
                tile.x = x;
                tile.y = y;
    
                if (!tile.buildings) continue;
                if (!tile.buildings[name]) continue;
    
                if (tile.buildings[name].walls) {
                    for (let i in tile.buildings[name].walls) {
                        let w = tile.buildings[name].walls[i];
                        let p = this.walls[w.type];
    
                        // "color" tiles that need wall vertices defined.
                        if (p && p.type == 'polygon') {
                            if (!protofaces[p.texture]) protofaces[p.texture] = [];
    
                            let protoface;
                            if (w.position == 'plusx' && x < this.metadata.wSIZE) {
                                protoface = [tile, tiles[x+1][y], 'light'] ;
                            } else if (w.position == 'plusy' && y < this.metadata.wSIZE) {
                                protoface = [tile, tiles[x][y+1], 'dark'] ;
                            } else if (w.position == 'diaga' && x < this.metadata.wSIZE && y < this.metadata.wSIZE) {
                                protoface = [tile, tiles[x+1][y+1], 'light'] ;
                            } else if (w.position == 'diagb' && x < this.metadata.wSIZE && y < this.metadata.wSIZE) {
                                protoface = [tiles[x+1][y], tiles[x][y+1], 'dark'] ;
                            }

                            if (w.invert) {
                                protofaces[p.texture].push([protoface[1], protoface[0], protoface[2]]);
                            } else {
                                protofaces[p.texture].push(protoface);
                            }
                        }
                    }
                }
            }
        }
    
        // Generate the vertices
        let geometry = new THREE.Geometry();
        let id = 0;
    
        for (let type in protofaces) {
            let pf = protofaces[type];

            // todo: add prefix walls/
            let material = this.materialIndex(materials, materialMap, 'basic', type, 'buildings/walls/');

            for (let i in pf) {
                let t0 = pf[i][0];
                let t1 = pf[i][1];

                let t0elevation = (t0.hasOwnProperty('building_base_elevation') ? t0.building_base_elevation : t0.elevation) || 0.0;
                let t1elevation = (t1.hasOwnProperty('building_base_elevation') ? t1.building_base_elevation : t1.elevation) || 0.0;
    
                geometry.vertices.push(new THREE.Vector3(t0.x, t0elevation + yOff, t0.y));
                let i1 = id++;
    
                geometry.vertices.push(new THREE.Vector3(t0.x, t0elevation + yOff + WALL_HEIGHT, t0.y));
                let i2 = id++;
    
                geometry.vertices.push(new THREE.Vector3(t1.x, t1elevation + yOff, t1.y));
                let i3 = id++;
    
                geometry.vertices.push(new THREE.Vector3(t1.x, t1elevation + yOff + WALL_HEIGHT, t1.y));
                let i4 = id++;

                // i1 -> (0,0) -> u0, i2 -> (0,1) -> u3, i3 -> (1,0) -> u1, i4 -> (1,1) -> u2
                geometry.faces.push(face(i1, i3, i2, material, 
                    pf[i][2] == 'dark' ? SHADOW_COLOR : DEFAULT_COLOR));
                geometry.faceVertexUvs[0].push([u0,u1,u3]);
    
                geometry.faces.push(face(i4, i3, i2, material, 
                    pf[i][2] == 'dark' ? SHADOW_COLOR : DEFAULT_COLOR));
                geometry.faceVertexUvs[0].push([u2,u1,u3]);
            }
        }

        let mesh = new THREE.Mesh(new THREE.BufferGeometry().fromGeometry(geometry), materials);
        mesh.matrixAutoUpdate = false;
        W.add(mesh);
    }
    
    generateCollisionVisualization(tiles) {
        let geo = new THREE.Geometry();
        let vertices = geo.vertices;

        let c = 0;

        for (let x = 0; x < this.metadata.wSIZE; x++) {
            for (let y = 0; y < this.metadata.wSIZE; y++) {
                let tile = tiles[x][y];
                let pos = new THREE.Vector3(x, 0.05 + (tile.elevation || 0.0), y);
                vertices.push(pos);
                tile.vertex = c++;
            }
        }

        for (let x = 0; x < this.metadata.wSIZE; x++) {
            for (let y = 0; y < this.metadata.wSIZE; y++) {
                let tile = tiles[x][y];

                if (!tile.walkabilityOverriden) {
                    continue;
                }

                let v00 = tiles[x][y].vertex;
                let v10 = tiles[x + 1][y].vertex;
                let v11 = tiles[x + 1][y + 1].vertex;
                let v01 = tiles[x][y + 1].vertex;

                if (v00 === undefined || v10 === undefined ||
                    v11 === undefined || v01 === undefined) continue;

                let face1, face2;
                if (tile.orientation == 'diaga') {
                    face1 = new THREE.Face3(v00,v01,v11);
                    face2 = new THREE.Face3(v00,v11,v10);
                } else {
                    face1 = new THREE.Face3(v00,v01,v10);
                    face2 = new THREE.Face3(v10,v01,v11);
                }

                geo.faces.push(face1);
                geo.faces.push(face2);
            }
        }

        let buffergeometry = new THREE.BufferGeometry().fromGeometry(geo);
        return buffergeometry;
    }

    generateMusicVisualization(tiles) {
        let geo = new THREE.Geometry();
        let vertices = geo.vertices;

        let c = 0;

        let colors = {};
        let next_color = 0;

        for (let x = 0; x < this.metadata.wSIZE; x++) {
            for (let y = 0; y < this.metadata.wSIZE; y++) {
                let tile = tiles[x][y];
                let pos = new THREE.Vector3(x, 0.05 + (tile.elevation || 0.0), y);
                vertices.push(pos);
                tile.vertex = c++;
            }
        }

        for (let x = 0; x < this.metadata.wSIZE; x++) {
            for (let y = 0; y < this.metadata.wSIZE; y++) {
                let tile = tiles[x][y];

                if (!tile.music) {
                    continue;
                }

                let color = colors[tile.music];
                if (!color) {
                    color = UNIQUE_COLORS[next_color++];
                    colors[tile.music] = color;
                }

                let v00 = tiles[x][y].vertex;
                let v10 = tiles[x + 1][y].vertex;
                let v11 = tiles[x + 1][y + 1].vertex;
                let v01 = tiles[x][y + 1].vertex;

                if (v00 === undefined || v10 === undefined ||
                    v11 === undefined || v01 === undefined) continue;

                let face1, face2;
                if (tile.orientation == 'diaga') {
                    face1 = new THREE.Face3(v00,v01,v11);
                    face2 = new THREE.Face3(v00,v11,v10);
                } else {
                    face1 = new THREE.Face3(v00,v01,v10);
                    face2 = new THREE.Face3(v10,v01,v11);
                }

                face1.vertexColors[0] = color;
                face1.vertexColors[1] = color;
                face1.vertexColors[2] = color;

                face2.vertexColors[0] = color;
                face2.vertexColors[1] = color;
                face2.vertexColors[2] = color;

                geo.faces.push(face1);
                geo.faces.push(face2);
            }
        }

        let buffergeometry = new THREE.BufferGeometry().fromGeometry(geo);
        return buffergeometry;
    }

    generateLocationVisualization(tiles) {
        let geo = new THREE.Geometry();
        let vertices = geo.vertices;

        let c = 0;

        let colors = {};
        let next_color = 0;

        for (let x = 0; x < this.metadata.wSIZE; x++) {
            for (let y = 0; y < this.metadata.wSIZE; y++) {
                let tile = tiles[x][y];
                let pos = new THREE.Vector3(x, 0.05 + (tile.elevation || 0.0), y);
                vertices.push(pos);
                tile.vertex = c++;
            }
        }

        for (let x = 0; x < this.metadata.wSIZE; x++) {
            for (let y = 0; y < this.metadata.wSIZE; y++) {
                let tile = tiles[x][y];

                if (!tile.location) {
                    continue;
                }

                let color = colors[tile.location];
                if (!color) {
                    color = UNIQUE_COLORS[next_color++];
                    colors[tile.location] = color;
                }

                let v00 = tiles[x][y].vertex;
                let v10 = tiles[x + 1][y].vertex;
                let v11 = tiles[x + 1][y + 1].vertex;
                let v01 = tiles[x][y + 1].vertex;

                if (v00 === undefined || v10 === undefined ||
                    v11 === undefined || v01 === undefined) continue;

                let face1, face2;
                if (tile.orientation == 'diaga') {
                    face1 = new THREE.Face3(v00,v01,v11);
                    face2 = new THREE.Face3(v00,v11,v10);
                } else {
                    face1 = new THREE.Face3(v00,v01,v10);
                    face2 = new THREE.Face3(v10,v01,v11);
                }

                face1.vertexColors[0] = color;
                face1.vertexColors[1] = color;
                face1.vertexColors[2] = color;

                face2.vertexColors[0] = color;
                face2.vertexColors[1] = color;
                face2.vertexColors[2] = color;

                geo.faces.push(face1);
                geo.faces.push(face2);
            }
        }

        let buffergeometry = new THREE.BufferGeometry().fromGeometry(geo);
        return buffergeometry;
    }

    isRoof(tile, name) {
        if (!tile.buildings) return false;
        if (!tile.buildings[name]) return false;
        if (tile.buildings[name].roof || tile.buildings[name].walls) return true;
        return false;
    }

    roofPosition(tiles,level,x,y) {
        let tile = tiles[x][y];
        if (!tile.buildings) return undefined;
        if (!tile.buildings[level]) return undefined;
        if (!tile.buildings[level].roof) return undefined;
        
        let e = tile.buildings[level].roof.position;
        return e;
    }

    // Returns true if the roof is an 'edge' or 'inner' point
    // this impl is actually broken due to the left edge of the map not knowing about the neighbor
    shouldBeElevated(tiles,level,x,y) {
        let left = x > 0 ? x - 1 : x;
        let up = y > 0 ? y - 1 : y;

        let neighbors = 0;

        let tl = this.roofPosition(tiles,level,left,up);
        if (tl == 'full' || tl == 'br') neighbors++;

        let tr = this.roofPosition(tiles,level,x,up);
        if (tr == 'full' || tr == 'bl') neighbors++;

        let br = this.roofPosition(tiles,level,x,y);
        if (br == 'full' || br == 'tl') neighbors++;

        let bl = this.roofPosition(tiles,level,left,y);
        if (bl == 'full' || bl == 'tr') neighbors++;

        return neighbors == 4;
    }

    // TODO: Roofs of one-tile-wide break the entire roof layer.
    generateRoofs(tiles, name, yOff, W) {
        let materials = [];
        materials.push(new THREE.MeshLambertMaterial( { 
            vertexColors: THREE.VertexColors,
            side: THREE.FrontSide,
            //wireframe: true,
        }));
        let materialMap = {};

        let geometry = new THREE.Geometry();
        let curId = 0;
        for (let x = 0; x <= this.metadata.wSIZE; x++) {
            for (let y = 0; y <= this.metadata.wSIZE; y++) {
                let tile = tiles[x][y];
                tile.x = x;
                tile.y = y;

                if (!tile.buildings) continue;
                if (!tile.buildings[name]) continue;
                if (!tile.buildings[name].roof) continue;

                // skip unnecessary roof
                if (tile.buildings[name].roof.type == 'empty') continue;

                let tt = this.roofs[tile.buildings[name].roof.type];
                if (!tt) {
                    continue;
                }

                let elevation = tile.hasOwnProperty('building_base_elevation') ? tile.building_base_elevation : tile.elevation;

                let e0 = false, e1 = false, e2 = false, e3 = false;
                let ecount = 0;
                let v0 = new THREE.Vector3(x, elevation + yOff, y);
                if (this.shouldBeElevated(tiles,name,x,y)) { v0.y += ROOF_HEIGHT; e0 = true; ecount++; }
                let v1 = new THREE.Vector3(x+1, elevation + yOff, y);
                if (this.shouldBeElevated(tiles,name,x+1,y)) { v1.y += ROOF_HEIGHT; e1 = true; ecount++; }
                let v2 = new THREE.Vector3(x+1, elevation + yOff, y+1);
                if (this.shouldBeElevated(tiles,name,x+1,y+1)) { v2.y += ROOF_HEIGHT; e2 = true; ecount++; }
                let v3 = new THREE.Vector3(x, elevation + yOff, y+1);
                if (this.shouldBeElevated(tiles,name,x,y+1)) { v3.y += ROOF_HEIGHT; e3 = true; ecount++; }

                geometry.vertices.push(v0); let A = curId++;
                geometry.vertices.push(v1); let B = curId++;
                geometry.vertices.push(v2); let C = curId++;
                geometry.vertices.push(v3); let D = curId++;

                // todo: add prefix roofs/
                let topIndex = this.materialIndex(
                    materials, materialMap, 'basic', 
                    tt.top, 'buildings/roofs/');
                let sideIndex = this.materialIndex(
                    materials, materialMap, 'basic', 
                    tt.side, 'buildings/roofs/');

                // this is almost definitely wrong?
                let flipFaces = false;
                if (ecount == 1 && (e1 || e3)) flipFaces = true;
                if (ecount == 3 && (!e0 || !e2)) flipFaces = true;

                if (tile.buildings[name].roof.position == 'full') {
                    //console.log([ecount, e0, e1, e2, e3]);
                    if (flipFaces) {
                        if (e0 && e1 && e3) {
                            geometry.faces.push(face(A, B, D, topIndex));
                            geometry.faceVertexUvs[0].push([u0, u1, u3]);
                        } else {
                            geometry.faces.push(face(A, B, D, sideIndex));
                            if (ecount == 3) {
                                geometry.faceVertexUvs[0].push([u0, uHalfLeft, uHalf]);
                            } else if (e3) {
                                geometry.faceVertexUvs[0].push([u1,u0,u2]);
                            } else if (e1) {
                                geometry.faceVertexUvs[0].push([u0,u3,u1]);
                            } else {
                                console.log("Sadness.");
                            }
                        }

                        if (e1 && e2 && e3) {
                            geometry.faces.push(face(B, C, D, topIndex));
                            geometry.faceVertexUvs[0].push([u1, u2, u3]);
                        } else {
                            geometry.faces.push(face(B, C, D, sideIndex));
                            if (ecount == 3) {
                                geometry.faceVertexUvs[0].push([uHalf, u0,uHalfLeft]);
                            } else if (e1) {
                                geometry.faceVertexUvs[0].push([u2,u1,u0]);
                            } else if (e3) {
                                geometry.faceVertexUvs[0].push([u1, u0, u3]);
                            } else {
                                console.log("Sadness.");
                            }
                        }
                    } else {
                        if (e0 && e1 && e2) {
                            geometry.faces.push(face(A, B, C,topIndex));
                            geometry.faceVertexUvs[0].push([u0, u1, u2]);
                        } else {
                            geometry.faces.push(face(A, B, C,sideIndex));
                            if (ecount == 1) {
                                if (e0) {
                                    geometry.faceVertexUvs[0].push([u2,u1,u0]);   
                                } else if (e2) {
                                    geometry.faceVertexUvs[0].push([u1,u0,u3]);
                                } else {
                                    console.log("Sadness");
                                }
                            } else if (ecount == 2) {
                                if (e0 && e1) {
                                    geometry.faceVertexUvs[0].push([u3,u2,u1]);
                                } else if (e1 && e2) {
                                    geometry.faceVertexUvs[0].push([u0,u3,u2]);
                                } else if (e2 && e3) {
                                    geometry.faceVertexUvs[0].push([u1,u0,u3]);
                                } else if (e0 && e3) {
                                    geometry.faceVertexUvs[0].push([u2, u1, u0]);
                                } else {
                                    console.log("Sadness");
                                }
                            } else if (ecount == 3) {
                                if (!e1) {
                                    geometry.faceVertexUvs[0].push([uHalf, u0, uHalfLeft]);
                                } else {
                                    console.log("Sadness");
                                }
                            }
                        }

                        if (e0 && e2 && e3) {
                            geometry.faces.push(face(A, C, D, topIndex));
                            geometry.faceVertexUvs[0].push([u0, u2, u3]);
                        } else {
                            geometry.faces.push(face(A, C, D, sideIndex));
                            if (ecount == 1) {
                                if (e0) {
                                    geometry.faceVertexUvs[0].push([u3, u1, u0]);
                                } else if (e2) {
                                    geometry.faceVertexUvs[0].push([u0, u2, u1]);
                                } else {
                                    console.log("Sadness");
                                }
                            } else if (ecount == 2) {
                                if (e0 && e1) {
                                    geometry.faceVertexUvs[0].push([u3,u1,u0]);
                                } else if (e1 && e2) {
                                    geometry.faceVertexUvs[0].push([u0,u2,u1]);
                                } else if (e2 && e3) {
                                    geometry.faceVertexUvs[0].push([u1,u3,u2]);
                                } else if (e0 && e3) {
                                    geometry.faceVertexUvs[0].push([u2, u0, u3]);
                                } else {
                                    console.log("Sadness");
                                }
                            } else if (ecount == 3) {
                                if (!e3) {
                                    geometry.faceVertexUvs[0].push([uHalfLeft, uHalf, u0]);
                                } else {
                                    console.log("Sadness");
                                }
                            }
                        }
                    }
                } else if (tile.buildings[name].roof.position == 'tl') {
                    geometry.faces.push(face(A, B, D, sideIndex));
                    geometry.faceVertexUvs[0].push([uHalf, u1, u0]);
                } else if (tile.buildings[name].roof.position == 'tr') {
                    geometry.faces.push(face(A, B, C, sideIndex));
                    geometry.faceVertexUvs[0].push([u0, uHalf, u1]);
                } else if (tile.buildings[name].roof.position == 'bl') {
                    geometry.faces.push(face(A, C, D, sideIndex));
                    geometry.faceVertexUvs[0].push([u1, u0, uHalf]);
                } else if (tile.buildings[name].roof.position == 'br') {
                    geometry.faces.push(face(B, C, D, sideIndex));
                    geometry.faceVertexUvs[0].push([u0, uHalf, u1]);
                }
            }
        }

        let mesh = new THREE.Mesh(geometry, materials);
        mesh.matrixAutoUpdate = false;
        W.add(mesh);
    }

    generateFloors(tiles, name, yOff, W) {
        let materials = [];
        materials.push(new THREE.MeshLambertMaterial( { 
            vertexColors: THREE.VertexColors,
            side: THREE.FrontSide,
            //wireframe: true,
        }));
        let materialMap = {};

        let geometry = new THREE.Geometry();
        let curId = 0;
        for (let x = 0; x <= this.metadata.wSIZE; x++) for (let y = 0; y <= this.metadata.wSIZE; y++) {
            let tile = tiles[x][y];
            tile.x = x;
            tile.y = y;

            if (!tile.buildings) continue;
            if (!tile.buildings[name]) continue;
            if (!tile.buildings[name].floor) continue;
            let floor = tile.buildings[name].floor;

            let elevation = tile.hasOwnProperty('building_base_elevation') ? tile.building_base_elevation : tile.elevation;

            geometry.vertices.push(new THREE.Vector3(x, elevation + yOff, y)); let v00 = curId++;
            geometry.vertices.push(new THREE.Vector3(x+1, elevation + yOff, y)); let v10 = curId++;
            geometry.vertices.push(new THREE.Vector3(x+1, elevation + yOff, y+1)); let v11 = curId++;
            geometry.vertices.push(new THREE.Vector3(x, elevation + yOff, y+1)); let v01 = curId++;

            let material1 = this.materialIndex(materials, materialMap, 'basic', floor.texture1, 'buildings/floors/');
            let material2 = this.materialIndex(materials, materialMap, 'basic', floor.texture2, 'buildings/floors/');

            let face1, face2;
            if (floor.orientation == 'diaga') {
                face1 = new THREE.Face3(v00,v01,v11);
                face2 = new THREE.Face3(v00,v11,v10);

                if (material1) geometry.faceVertexUvs[0].push(diaga_uvs_0);
                if (material2) geometry.faceVertexUvs[0].push(diaga_uvs_1);
            } else {
                face1 = new THREE.Face3(v00,v01,v10);
                face2 = new THREE.Face3(v10,v01,v11);
                
                if (material1) geometry.faceVertexUvs[0].push(diagb_uvs_0);
                if (material2) geometry.faceVertexUvs[0].push(diagb_uvs_1);
            }

            face1.materialIndex = material1;
            face2.materialIndex = material2;

            if (material1) geometry.faces.push(face1);
            if (material2) geometry.faces.push(face2);
        }

        let mesh = new THREE.Mesh(geometry, materials);
        mesh.matrixAutoUpdate = false;
        W.add(mesh);
    }

    generateLevel(tiles, level, group) {
        let name = "level" + level; // 0-3
        let yOff = level * WALL_HEIGHT;
    
        this.generateFloors(tiles, name, yOff, group);
        this.generateWalls(tiles, name, yOff, group);
        this.generateRoofs(tiles, name, yOff, group);
    }

    // Creates the level meshes in the walls and roofs groups.
    // Wall group always visible, while roofs disappear/fade when you're indoors.
    generateBuildings(tiles, W, R) {
        this.generateLevel(tiles, 0, W);

        this.generateLevel(tiles, 1, R);
        this.generateLevel(tiles, 2, R);
        this.generateLevel(tiles, 3, R);
    }

    createMesh(params, mesh) {
        if (!this.textureManager) throw "Texture manager missing."
        if (!this.walls) throw "Wall definitions missing."
        if (!this.roofs) throw "Roof definitions missing."

        let preparedVertices = this.prepareVertices(mesh);
        let threeMesh = this.populateGeometry(mesh, preparedVertices);

        let geo = new THREE.WireframeGeometry(threeMesh.geometry);
        let mat = new THREE.LineBasicMaterial( { 
            color: 0x000000,
         } );
        let wireframe = new THREE.LineSegments( geo, mat );

        let col_geo = this.generateCollisionVisualization(mesh, preparedVertices);
        let col_mat = new THREE.MeshBasicMaterial( {
            color: 0xff0000
        })
        let collision = new THREE.Mesh(col_geo, col_mat);

        let mus_geo = this.generateMusicVisualization(mesh, preparedVertices);
        let mus_mat = new THREE.MeshBasicMaterial( {vertexColors: true } );
        let music = new THREE.Mesh(mus_geo, mus_mat);

        let loc_geo = this.generateLocationVisualization(mesh, preparedVertices);
        let loc_mat = new THREE.MeshBasicMaterial( {vertexColors: true } );
        let loc = new THREE.Mesh(loc_geo, loc_mat);

        let water = this.generateWaterVisualization(mesh);

        let walls = new THREE.Group();
        let roofs = new THREE.Group();
        this.generateBuildings(mesh, walls, roofs);

        if (params.offset) {
            let x = params.offset.mx * this.metadata.wSIZE;
            let z = params.offset.my * this.metadata.wSIZE;
            let k = params.offset.mx + "," + params.offset.my;
            threeMesh.name = "mesh-" + k;
            threeMesh.position.set(x, 0, z);
            threeMesh.updateMatrix();

            walls.position.set(x, 0, z);
            walls.name = "walls-" + k;
            walls.updateMatrix();

            roofs.position.set(x, 0, z);
            roofs.name = "roofs-" + k;
            roofs.updateMatrix();
        }

        return {
            terrain: new TerrainMesh(this.metadata, params, mesh, threeMesh, walls, roofs, wireframe, collision, music, loc, water)
        }
    }

    /**
     * Water layer overlay: every water tile gets a translucent quad coloured
     * by its body class (or its tint), tiles with flow get an arrow scaled by
     * speed, still tiles (anim 0) get a dark cross, and land marked beach
     * gets a sand quad.
     */
    generateWaterVisualization(tiles) {
        let group = new THREE.Group();
        let quads = new THREE.Geometry();
        let lines = { vertices: [], colors: [] };
        let bodyColors = {
            sea: new THREE.Color(0.15, 0.35, 1.0),
            lake: new THREE.Color(0.2, 0.9, 0.3),
            river: new THREE.Color(0.2, 0.9, 0.95),
            pool: new THREE.Color(0.7, 0.2, 0.8),
            auto: new THREE.Color(0.6, 0.6, 0.6),
        };
        let arrowColor = new THREE.Color(1.0, 1.0, 1.0);
        let stillColor = new THREE.Color(0.1, 0.1, 0.1);
        let edgeColor = new THREE.Color(1.0, 0.3, 0.1);
        let beachColor = new THREE.Color(1.0, 0.85, 0.35);

        let isWater = (t) => t && (t.texture1 == 'water.png' || t.texture2 == 'water.png');
        let elevationAt = (x, y) => {
            let t = tiles[x] && tiles[x][y];
            return (t && t.elevation) || 0.0;
        };

        for (let x = 0; x < this.metadata.wSIZE; x++) {
            for (let y = 0; y < this.metadata.wSIZE; y++) {
                let tile = tiles[x][y];
                let beach = !!(tile && tile.beach && !isWater(tile));
                if (!isWater(tile) && !beach) continue;
                let w = (!beach && tile.water) || {};
                let lift = 0.08;
                let e00 = elevationAt(x, y) + lift, e10 = elevationAt(x + 1, y) + lift;
                let e01 = elevationAt(x, y + 1) + lift, e11 = elevationAt(x + 1, y + 1) + lift;

                let color = beach ? beachColor : w.tint
                    ? new THREE.Color(w.tint.r / 255, w.tint.g / 255, w.tint.b / 255)
                    : (bodyColors[w.body] || bodyColors.auto);
                let base = quads.vertices.length;
                quads.vertices.push(
                    new THREE.Vector3(x, e00, y),
                    new THREE.Vector3(x + 1, e10, y),
                    new THREE.Vector3(x + 1, e11, y + 1),
                    new THREE.Vector3(x, e01, y + 1));
                let f1 = new THREE.Face3(base, base + 2, base + 1);
                let f2 = new THREE.Face3(base, base + 3, base + 2);
                for (let f of [f1, f2]) {
                    f.vertexColors[0] = color; f.vertexColors[1] = color; f.vertexColors[2] = color;
                    quads.faces.push(f);
                }

                let cx = x + 0.5, cy = y + 0.5;
                let ce = (e00 + e10 + e01 + e11) / 4 + 0.04;
                let fx = Number(w.flowX) || 0, fy = Number(w.flowY) || 0, speed = Number(w.flowSpeed) || 0;
                let len = Math.sqrt(fx * fx + fy * fy);
                if (len > 0.001 && speed > 0) {
                    fx /= len; fy /= len;
                    let l = 0.18 + 0.3 * Math.min(1, speed / 3.0);
                    let tipX = cx + fx * l, tipY = cy + fy * l;
                    let tailX = cx - fx * l, tailY = cy - fy * l;
                    let headL = 0.14;
                    let push = (ax, ay, bx, by, c) => {
                        lines.vertices.push(new THREE.Vector3(ax, ce, ay), new THREE.Vector3(bx, ce, by));
                        lines.colors.push(c, c);
                    };
                    push(tailX, tailY, tipX, tipY, arrowColor);
                    push(tipX, tipY, tipX - fx * headL - fy * headL * 0.7, tipY - fy * headL + fx * headL * 0.7, arrowColor);
                    push(tipX, tipY, tipX - fx * headL + fy * headL * 0.7, tipY - fy * headL - fx * headL * 0.7, arrowColor);
                }
                if (w.anim !== undefined && Number(w.anim) <= 0.001) {
                    lines.vertices.push(new THREE.Vector3(cx - 0.2, ce, cy - 0.2), new THREE.Vector3(cx + 0.2, ce, cy + 0.2));
                    lines.vertices.push(new THREE.Vector3(cx - 0.2, ce, cy + 0.2), new THREE.Vector3(cx + 0.2, ce, cy - 0.2));
                    lines.colors.push(stillColor, stillColor, stillColor, stillColor);
                }
                if (w.edge == 'artificial') {
                    lines.vertices.push(new THREE.Vector3(x + 0.1, ce, y + 0.1), new THREE.Vector3(x + 0.9, ce, y + 0.1));
                    lines.vertices.push(new THREE.Vector3(x + 0.9, ce, y + 0.1), new THREE.Vector3(x + 0.9, ce, y + 0.9));
                    lines.vertices.push(new THREE.Vector3(x + 0.9, ce, y + 0.9), new THREE.Vector3(x + 0.1, ce, y + 0.9));
                    lines.vertices.push(new THREE.Vector3(x + 0.1, ce, y + 0.9), new THREE.Vector3(x + 0.1, ce, y + 0.1));
                    for (let i = 0; i < 8; i++) lines.colors.push(edgeColor);
                }
            }
        }

        if (quads.faces.length) {
            let quadMesh = new THREE.Mesh(
                new THREE.BufferGeometry().fromGeometry(quads),
                new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.45, depthWrite: false }));
            group.add(quadMesh);
        }
        if (lines.vertices.length) {
            let positions = [], colors = [];
            for (let v of lines.vertices) positions.push(v.x, v.y, v.z);
            for (let c of lines.colors) colors.push(c.r, c.g, c.b);
            let lineGeo = new THREE.BufferGeometry();
            lineGeo.addAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
            lineGeo.addAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
            let lineSegments = new THREE.LineSegments(lineGeo,
                new THREE.LineBasicMaterial({ vertexColors: true }));
            group.add(lineSegments);
        }
        return group;
    }
}

var BGE;

/*function exportCollada(mesh, name) {
    var exporter = new THREE.ColladaExporter();

    var { data, textures } = exporter.parse(mesh);

    const zip = new JSZip();
    zip.file( 'myCollada.dae', data );
    textures.forEach( tex => zip.file( `textures/${ tex.name }.${ tex.ext }`, tex.data ) );
    
    zip.generateAsync({type:"blob"}).then((blob) => {
        saveAs(blob, "hello.zip");
    }, (err) => {
        console.log(":(> " + err);
    })
}*/