import * as THREE from "three";
import TextureFilterType from "../../../shared/graphics/material/types/textureFilterType";

const textureLoader = new THREE.TextureLoader();
textureLoader.setCrossOrigin("anonymous");
const staticImageLoader = new THREE.ImageLoader().setCrossOrigin("anonymous");
const loadedTextures: { [textureId: string]: THREE.Texture } = {};
const loadedRenderTargets: { [renderTargetId: string]: THREE.WebGLRenderTarget } = {};
const staticImageLoads: { [texturePath: string]: Promise<THREE.Texture> } = {};

// ImageBitmaps decode off the main thread; <img> decoding would stall frames during play. Reliability
// cutoffs follow three.js's GLTFLoader (Safari >= 17, Firefox >= 98).
const sourceImageLoader: THREE.ImageBitmapLoader | THREE.ImageLoader = imageBitmapsAreReliable()
    ? new THREE.ImageBitmapLoader().setCrossOrigin("anonymous")
    : new THREE.ImageLoader().setCrossOrigin("anonymous");

const TextureFactory =
{
    // A fixed texture that is based on an image asset (cannot be modified during runtime), at once: it draws black until
    // its image has come, which loadStaticImageTexture waits for.
    getStaticImageTexture: (texturePath: string): THREE.Texture =>
    {
        // A failure is reported where the image is waited for.
        TextureFactory.loadStaticImageTexture(texturePath).catch(() => {});
        return loadedTextures[texturePath];
    },
    // The same texture once its image has come. An image that failed to is asked for again.
    loadStaticImageTexture: (texturePath: string): Promise<THREE.Texture> =>
    {
        loadedTextures[texturePath] ??= new THREE.Texture();
        staticImageLoads[texturePath] ??= loadStaticImage(texturePath, loadedTextures[texturePath]);
        return staticImageLoads[texturePath];
    },
    // The texture loaded under an id or a path, if there is one. It stays its loader's, to unload at any time.
    getLoadedTexture: (textureId: string): THREE.Texture | undefined =>
    {
        const texture = loadedTextures[textureId];
        return (texture?.image != undefined) ? texture : undefined;
    },
    // An image's texture for a scene other than the game's (see RoomPreviewUtil), set up as a static one is. Not
    // cached, whatever else shows the image; the caller owns and disposes it.
    createDetachedImageTexture: async (texturePath: string): Promise<THREE.Texture> =>
    {
        return await textureLoader.loadAsync(texturePath);
    },
    // An image to be drawn onto a dynamic texture (see TextureUtil). Set up differently from a static
    // texture, so never load the same path as both.
    loadSourceImageTexture: async (imagePath: string): Promise<THREE.Texture> =>
    {
        const loadedTexture = loadedTextures[imagePath];
        if (loadedTexture != undefined)
            return loadedTexture;

        const newTexture = createSourceTexture(await sourceImageLoader.loadAsync(imagePath));
        loadedTextures[imagePath] = newTexture;
        return newTexture;
    },
    // Like loadSourceImageTexture but for a caller-drawn canvas (sRGB). Not cached; the caller owns
    // and disposes it.
    createSourceCanvasTexture: (canvas: HTMLCanvasElement): THREE.Texture =>
    {
        const newTexture = createSourceTexture(canvas);
        newTexture.colorSpace = THREE.SRGBColorSpace;
        return newTexture;
    },
    // A texture whose image is drawn onto a 2D canvas at load time (e.g. a procedurally
    // generated sprite). Cached by textureId, and disposed via unload/unloadAll like any other. sRGB and
    // straight alpha unless told otherwise.
    loadCanvasTexture: (textureId: string, width: number, height: number,
        draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
        options?: {colorSpace?: THREE.ColorSpace, premultiplyAlpha?: boolean}): THREE.Texture =>
    {
        const loadedTexture = loadedTextures[textureId];
        if (loadedTexture != undefined)
            return loadedTexture;

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (ctx == null)
            throw new Error(`Failed to acquire a 2D canvas context (textureId = ${textureId})`);
        draw(ctx, width, height);

        const newTexture = new THREE.CanvasTexture(canvas);
        newTexture.colorSpace = options?.colorSpace ?? THREE.SRGBColorSpace;
        newTexture.premultiplyAlpha = options?.premultiplyAlpha ?? false;
        loadedTextures[textureId] = newTexture;
        return newTexture;
    },
    // An empty texture upon which images can be freely rendered during runtime. RedFormat keeps only
    // the coverage of what is drawn (see TextureUtil).
    loadDynamicEmptyTexture: (textureId: string, width: number, height: number,
        format: THREE.PixelFormat = THREE.RGBFormat, filterType: TextureFilterType = "nearest"): THREE.Texture =>
    {
        const loadedTexture = loadedTextures[textureId];
        if (loadedTexture != undefined)
        {
            if (loadedTexture.width != width || loadedTexture.height != height)
                throw new Error(`You are trying to load two different textures with the same ID but different sizes (textureId: ${textureId}, original size: (${width}, ${height}), new size: (${loadedTexture.width}, ${loadedTexture.height}))`);
            return loadedTexture;
        }

        if (loadedRenderTargets[textureId] != undefined)
            throw new Error(`RenderTarget with the same textureId already exists (textureId: ${textureId})`);

        const filter = (filterType == "linear") ? THREE.LinearFilter : THREE.NearestFilter;
        // Only ever filled by flat copies (see TextureUtil), which need no depth buffer.
        const rt = new THREE.WebGLRenderTarget(width, height, {
            format,
            magFilter: filter,
            minFilter: filter,
            depthBuffer: false,
        });
        loadedRenderTargets[textureId] = rt;

        const newTexture = rt.texture;
        loadedTextures[textureId] = newTexture;
        return newTexture;
    },
    unloadAll: (): void =>
    {
        const idsTemp: string[] = [];
        for (const id of Object.keys(loadedTextures))
            idsTemp.push(id);
        for (const id of idsTemp)
            TextureFactory.unload(id);
    },
    unload: (textureId: string): void =>
    {
        const texture = loadedTextures[textureId];
        if (texture == undefined)
        {
            console.error(`Texture is already unloaded (textureId = ${textureId})`);
            return;
        }
        texture.dispose();
        // Frees decoded pixels immediately. Safe only because THREE.Cache is off.
        if (typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap)
            texture.image.close();
        delete loadedTextures[textureId];
        delete staticImageLoads[textureId];

        const rt = loadedRenderTargets[textureId];
        if (rt != undefined)
        {
            rt.dispose();
            delete loadedRenderTargets[textureId];
        }
    },
}

async function loadStaticImage(texturePath: string, texture: THREE.Texture): Promise<THREE.Texture>
{
    try
    {
        texture.image = await staticImageLoader.loadAsync(texturePath);
    }
    catch (err)
    {
        // Unless the texture was unloaded meanwhile, and the path asked for anew.
        if (loadedTextures[texturePath] == texture)
            delete staticImageLoads[texturePath];
        throw err;
    }
    texture.needsUpdate = true;
    return texture;
}

// No flipY (costly for <img>/canvas, impossible for ImageBitmap; the drawing quad mirrors its UVs
// instead, see TextureUtil) and no mipmaps (source images are already about the drawn size).
function createSourceTexture(image: ImageBitmap | HTMLImageElement | HTMLCanvasElement): THREE.Texture
{
    const texture = new THREE.Texture(image);
    texture.flipY = false;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
}

function imageBitmapsAreReliable(): boolean
{
    if (typeof createImageBitmap === "undefined" || typeof navigator === "undefined")
        return false;

    const userAgent = navigator.userAgent;
    const isSafari = /^((?!chrome|android).)*safari/i.test(userAgent);
    const safariVersion = parseInt(userAgent.match(/Version\/(\d+)/)?.[1] ?? "-1");
    const isFirefox = userAgent.includes("Firefox");
    const firefoxVersion = parseInt(userAgent.match(/Firefox\/(\d+)\./)?.[1] ?? "-1");
    return !(isSafari && safariVersion < 17) && !(isFirefox && firefoxVersion < 98);
}

export default TextureFactory;