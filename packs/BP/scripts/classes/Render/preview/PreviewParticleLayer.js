import { BlockVerificationLevel } from "../../Enums/BlockVerificationLevel";
import { CellFlags } from "../../Verifier/CellFlags";
import { CubeFaceLibrary } from "../model/CubeFaceLibrary";
import { blockModelResolver } from "../model/BlockModelResolver";
import { UNRESOLVED_FACE_STYLE, WATER_MATERIAL, particleStyleOf } from "../VerificationStyle";
import { FaceParticleSpawner } from "./FaceParticleSpawner";

export const NOT_LOADED = -1;

const PLAIN_CUBE_FACES = CubeFaceLibrary.createPlainCubeFaces();

export class PreviewParticleLayer {
    #showsBlockPreview;
    #spawner = new FaceParticleSpawner();
    #missedFaces = 0;

    constructor(showsBlockPreview) {
        this.#showsBlockPreview = showsBlockPreview;
    }

    // Returns how many faces it drew, or NOT_LOADED.
    draw(cell) {
        const style = particleStyleOf(cell.verificationLevel, this.#showsBlockPreview);
        if (!style || !cell.block)
            return 0;
        const culls = this.#cullMasks(cell);
        this.#spawner.startBlock(cell.dimension, cell.origin, cell.lifetimeSeconds);
        this.#missedFaces = 0;
        let faceCount = 0;
        for (const layer of this.#faceLayers(cell, style.material))
            faceCount += this.#drawLayer(cell, layer, style, culls);
        // A face can stick out into the next chunk, so one that's missing doesn't mean that all of them are.
        return faceCount === 0 && this.#missedFaces > 0 ? NOT_LOADED : faceCount;
    }

    #cullMasks(cell) {
        if (this.#isMarkerCube(cell.verificationLevel))
            return { opaque: 0, marker: 0 };
        const opaque = CellFlags.opaqueMask(cell.occlusionMask);
        return { opaque, marker: opaque | CellFlags.markerMask(cell.occlusionMask) };
    }

    #faceLayers(cell, material) {
        if (!this.#showsBlockPreview || cell.verificationLevel !== BlockVerificationLevel.Missing)
            return [{ faces: PLAIN_CUBE_FACES, material, isMarker: true }];
        const layers = [{
            faces: blockModelResolver.facesOf(cell.block),
            material: blockModelResolver.isWater(cell.block) ? WATER_MATERIAL : material
        }];
        if (cell.block.isWaterlogged)
            layers.push({ faces: blockModelResolver.waterloggedFaces(), material: WATER_MATERIAL });
        return layers;
    }

    #drawLayer(cell, layer, style, culls) {
        const layerCull = layer.isMarker ? culls.marker : culls.opaque;
        let faceCount = 0;
        for (const face of layer.faces) {
            const unresolved = face.missing === true;
            if (this.#isCulled(face, unresolved ? culls.marker : layerCull))
                continue;
            try {
                let isLoaded;
                if (unresolved)
                    isLoaded = this.#spawner.spawnFace(face, UNRESOLVED_FACE_STYLE.color, UNRESOLVED_FACE_STYLE.material, style.scale);
                else
                    isLoaded = this.#spawner.spawnFace(face, style.color, layer.material, style.scale);
                if (isLoaded)
                    faceCount++;
                else
                    this.#missedFaces++;
            } catch (error) {
                console.warn(`Failed to render face for block ${cell.block.typeId} at ${JSON.stringify(cell.origin)} with verification level ${cell.verificationLevel}:`, error, error.stack);
            }
        }
        return faceCount;
    }

    #isCulled(face, cullMask) {
        return face.cull !== void 0 && ((cullMask >> face.cull) & 1) === 1;
    }

    #isMarkerCube(verificationLevel) {
        return verificationLevel === BlockVerificationLevel.Missing && !this.#showsBlockPreview;
    }
}
