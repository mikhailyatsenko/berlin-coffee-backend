import { randomUUID } from "node:crypto";
import ImageKit from "imagekit";
import type { FileObject, FolderObject } from "imagekit/dist/libs/interfaces";
import sharp from "sharp";
import { config } from "../config/config.js";

// Инициализация ImageKit
const imagekit = new ImageKit(config.imagekit);

/** listFiles returns folders too; this keeps only the files. */
const isFile = (item: FileObject | FolderObject): item is FileObject =>
  item.type === "file";

/**
 * An upload we stopped waiting for. It may still land later: `settled`
 * resolves once the abandoned request has actually finished, either way.
 */
export class UploadTimeoutError extends Error {
  constructor(
    message: string,
    readonly settled: Promise<void>,
  ) {
    super(message);
    this.name = "UploadTimeoutError";
  }
}

/**
 * Stops waiting for a promise after `ms`. The ImageKit SDK (axios underneath)
 * has no timeout or abort option, so the request itself cannot be cancelled;
 * it is only abandoned, and the UploadTimeoutError says when it is really over.
 */
function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  what: string,
): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new UploadTimeoutError(
            `${what} timed out after ${ms} ms`,
            promise.then(
              () => {},
              () => {},
            ),
          ),
        ),
      ms,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Rate limiting, shared by every ImageKit call in this module: each one waits
// through awaitRateLimit, the only reader and writer of lastRequestTime.
let lastRequestTime = 0;
const MIN_REQUEST_INTERVAL = 50; // 50ms between requests (20 requests per second)

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Waits out the rate-limit window, if one is still running. */
async function awaitRateLimit(): Promise<void> {
  const now = Date.now();
  const timeSinceLastRequest = now - lastRequestTime;
  if (timeSinceLastRequest < MIN_REQUEST_INTERVAL) {
    await delay(MIN_REQUEST_INTERVAL - timeSinceLastRequest);
  }
  lastRequestTime = Date.now();
}

/**
 * withTimeout, but the bound is a shared deadline rather than a fixed duration.
 * Once the deadline has passed, `call` isn't made at all.
 */
function withDeadline<T>(
  call: () => Promise<T>,
  deadline: Date,
  what: string,
): Promise<T> {
  const remainingMs = deadline.getTime() - Date.now();
  if (remainingMs <= 0) {
    return Promise.reject(
      new Error(`${what}: the timeout ran out before ImageKit was called`),
    );
  }
  return withTimeout(call(), remainingMs, what);
}

/** A Place's own photo folder: the gallery Place pages list, and where the card image (main.jpg) lives. */
export function placePhotoFolder(placeId: string): string {
  return `places-main-img/${placeId}`;
}

/** How long a Place page waits for ImageKit to list the photos. */
const PLACE_IMAGES_TIMEOUT_MS = 10_000;

/**
 * Lists the files in a Place's photo folder. A failed or unanswered request
 * throws, so that the caller can tell it from a folder with no photos.
 * @param placeId - Place ID
 * @returns Promise<string[]> - Full file paths, folders skipped
 */
export async function getPlaceImages(placeId: string): Promise<string[]> {
  await awaitRateLimit();

  try {
    const result = await withTimeout(
      imagekit.listFiles({ path: placePhotoFolder(placeId) }),
      PLACE_IMAGES_TIMEOUT_MS,
      "ImageKit listing of a Place's photos",
    );
    return result.filter(isFile).map((file) => file.filePath);
  } catch (error) {
    // The status is named here because printing the cause doesn't show it.
    const status = imageKitStatus(error);
    throw new Error(
      `Failed to list photos of place ${placeId} in ImageKit${status ? ` (HTTP ${status})` : ""}`,
      { cause: error },
    );
  }
}

/**
 * One Review's Photo folder, holding `image_1.jpg`, `image_2.jpg`, ..., with a
 * gap for every Photo removed.
 */
export function reviewPhotoFolder(placeId: string, reviewId: string): string {
  return `3welle/review-images/${placeId}/${reviewId}`;
}

/**
 * Lists the file names in one Review's Photo folder, e.g. `image_1.jpg`.
 * A failed request throws: the repair script must not mistake an ImageKit error
 * for a folder with no Photos.
 * @param placeId - Place the review belongs to
 * @param reviewId - Interaction id of the Review
 * @returns Promise<string[]> - File names, folders skipped
 */
export async function listReviewPhotoNames(
  placeId: string,
  reviewId: string,
): Promise<string[]> {
  await awaitRateLimit();

  const result = await imagekit.listFiles({
    path: reviewPhotoFolder(placeId, reviewId),
  });

  return result.filter(isFile).map((file) => file.name);
}

/**
 * Uploads avatar to ImageKit with resizing and compression.
 *
 * Every upload gets a new, timestamped file name, so the avatar URL changes
 * and the CDN never serves the previous picture from its cache. Deleting the
 * previous file is the caller's job, once the new URL is saved.
 *
 * @param fileBuffer - File buffer
 * @param userId - User ID
 * @returns Promise<string> - ImageKit file path
 */
export async function uploadAvatar(
  fileBuffer: Buffer,
  userId: string,
): Promise<string> {
  try {
    await awaitRateLimit();

    // Process image with Sharp: resize to 640px max dimension and convert to JPEG
    const processedBuffer = await sharp(fileBuffer)
      .resize(640, 640, {
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({
        quality: 85,
        progressive: true,
        mozjpeg: true,
      })
      .toBuffer();

    const result = await imagekit.upload({
      file: processedBuffer,
      fileName: `avatar-${userId}-${Date.now()}.jpeg`,
      folder: `3welle/avatars/${userId}`,
      useUniqueFileName: false,
    });

    return result.filePath;
  } catch (error) {
    // Logged once, with this cause, by formatError.
    throw new Error("Failed to upload avatar to ImageKit", { cause: error });
  }
}

/**
 * Uploads a single Photo of a Review to ImageKit.
 *
 * The folder and the file name are built here, on the server: the client-side
 * upload signature cannot be scoped to a path, so the only way to keep review
 * images inside their own folder is to never let the client pick it.
 *
 * File names must stay `image_1.jpg`, `image_2.jpg`, ... — the frontend derives
 * review image URLs from the numbers the API returns (see reviewPhotos.ts).
 *
 * The rate-limit wait and the resize run on the clock of `deadline`, not
 * before it: the caller's lease is measured from the same moment, so time
 * spent here cannot eat into the margin the lease keeps past the timeout.
 * Once the deadline has passed, ImageKit is not called at all.
 *
 * @param fileBuffer - Decoded file buffer
 * @param placeId - Place the review belongs to
 * @param reviewId - Interaction id of the review
 * @param index - The Photo's number, from 1
 * @param deadline - When the ImageKit call is abandoned
 * @returns Promise<string> - ImageKit file path
 */
export async function uploadReviewImage(
  fileBuffer: Buffer,
  placeId: string,
  reviewId: string,
  index: number,
  deadline: Date,
): Promise<string> {
  try {
    await awaitRateLimit();

    const processedBuffer = await sharp(fileBuffer)
      .resize(1440, 1440, {
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({
        quality: 82,
        progressive: true,
        mozjpeg: true,
      })
      .toBuffer();

    const remainingMs = deadline.getTime() - Date.now();
    if (remainingMs <= 0) {
      throw new Error(
        `Processing image_${index}.jpg used up the upload timeout before ImageKit was called`,
      );
    }

    const result = await withTimeout(
      imagekit.upload({
        file: processedBuffer,
        fileName: `image_${index}.jpg`,
        folder: reviewPhotoFolder(placeId, reviewId),
        useUniqueFileName: false,
      }),
      remainingMs,
      `ImageKit upload of image_${index}.jpg`,
    );

    return result.filePath;
  } catch (error) {
    // The caller needs to know when an abandoned upload is really over.
    if (error instanceof UploadTimeoutError) throw error;
    // Logged once, with this cause, by formatError.
    throw new Error("Failed to upload review image to ImageKit", {
      cause: error,
    });
  }
}

/** The ImageKit URL endpoint without a trailing slash. */
function imagekitEndpoint(): string {
  return config.imagekit.urlEndpoint.replace(/\/+$/, "");
}

/**
 * Turns a stored avatar URL into its ImageKit file path, e.g.
 * `/3welle/avatars/<userId>/avatar-<userId>-<timestamp>.jpeg`. Returns null for
 * a URL that isn't served by our ImageKit endpoint, such as a Google avatar:
 * there is no file of ours to delete.
 */
export function avatarFilePath(avatarUrl: string): string | null {
  const endpoint = imagekitEndpoint();
  if (!avatarUrl.startsWith(`${endpoint}/`)) return null;
  const path = avatarUrl.slice(endpoint.length).split(/[?#]/)[0];
  return `/${path.replace(/^\/+/, "")}`;
}

/** The public URL of an avatar file path; the inverse of avatarFilePath. */
export function avatarUrlFor(filePath: string): string {
  return `${imagekitEndpoint()}/${filePath.replace(/^\/+/, "")}`;
}

/**
 * Deletes an avatar file by its ImageKit path (see avatarFilePath). A missing
 * file counts as deleted; any ImageKit error is thrown, so a caller that must
 * know the file is gone can tell.
 */
export async function deleteAvatar(filePath: string): Promise<void> {
  try {
    await deleteImageKitFile(filePath);
  } catch (error) {
    throw new Error(`Failed to delete avatar ${filePath} from ImageKit`, {
      cause: error,
    });
  }
}

/**
 * Deletes one file from ImageKit by its path. A path already gone is not an
 * error: the goal state -- the file absent -- already holds, which is what
 * lets a retried delete of a Place suggestion photo or a Photo stay safe.
 *
 * With a `deadline`, each ImageKit call is abandoned once it has passed and the
 * next one isn't made. A delete abandoned that way may still land, but only on
 * the file found here: it goes by the file's id, not its path.
 */
export async function deleteImageKitFile(
  filePath: string,
  deadline?: Date,
): Promise<void> {
  const bounded = <T>(call: () => Promise<T>, what: string) =>
    deadline ? withDeadline(call, deadline, what) : call();

  await awaitRateLimit();
  const files = await bounded(
    () =>
      imagekit.listFiles({
        path: filePath.slice(0, filePath.lastIndexOf("/")),
      }),
    `ImageKit listing to find ${filePath}`,
  );
  const file = files.find(
    (item): item is FileObject => isFile(item) && item.filePath === filePath,
  );
  if (!file) return;

  await awaitRateLimit();
  await bounded(
    () => imagekit.deleteFile(file.fileId),
    `ImageKit delete of ${filePath}`,
  );
}

/**
 * The HTTP status ImageKit refused a request with, if it answered at all. The
 * SDK rejects with the response body, not an Error; the status sits on a
 * non-enumerable `$ResponseMetadata`.
 */
function imageKitStatus(error: unknown): number | undefined {
  return (
    error as { $ResponseMetadata?: { statusCode?: number } } | null | undefined
  )?.$ResponseMetadata?.statusCode;
}

/**
 * Deletes an ImageKit folder and everything in it. A missing folder counts as
 * deleted (ImageKit answers 404 for it); any other ImageKit error is thrown,
 * so a caller that must know the files are gone can stop before it forgets
 * them.
 */
export async function deleteImageKitFolder(folderPath: string): Promise<void> {
  await awaitRateLimit();
  try {
    await imagekit.deleteFolder(folderPath);
  } catch (error) {
    if (imageKitStatus(error) === 404) return;
    throw new Error(`Failed to delete ImageKit folder ${folderPath}`, {
      cause: error,
    });
  }
}

/**
 * deleteImageKitFolder for callers that go on regardless: logs a failure and
 * returns false instead of throwing.
 */
export async function tryDeleteImageKitFolder(
  folderPath: string,
): Promise<boolean> {
  try {
    await deleteImageKitFolder(folderPath);
    return true;
  } catch (error) {
    // The thrown Error names the folder and carries ImageKit's answer as cause.
    console.error("Error deleting folder from ImageKit:", error);
    return false;
  }
}

/** A Place suggestion's own ImageKit folder, holding its photos until Publish or Reject decides them. */
export function placeSuggestionPhotoFolder(suggestionId: string): string {
  return `3welle/place-suggestions/${suggestionId}`;
}

/**
 * Uploads one Photo of a Place suggestion to ImageKit, compressed the same way
 * as Review Photos.
 *
 * Unlike Review Photos, the file name carries no meaning: the suggestion's
 * photo order lives in the `photos` array on the document (appended to only
 * after the file is confirmed stored), not in a positional file name. Two
 * uploads can therefore never collide over the same name, which is what lets
 * this skip the lease Review Photos need to keep `image_N.jpg` contiguous.
 *
 * @param fileBuffer - Decoded file buffer
 * @param suggestionId - The suggestion this photo is attached to
 * @param deadline - When the ImageKit call is abandoned
 * @returns Promise<string> - ImageKit file path
 */
export async function uploadPlaceSuggestionPhoto(
  fileBuffer: Buffer,
  suggestionId: string,
  deadline: Date,
): Promise<string> {
  try {
    await awaitRateLimit();

    const processedBuffer = await sharp(fileBuffer)
      .resize(1440, 1440, {
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({
        quality: 82,
        progressive: true,
        mozjpeg: true,
      })
      .toBuffer();

    const result = await withDeadline(
      () =>
        imagekit.upload({
          file: processedBuffer,
          fileName: `${randomUUID()}.jpg`,
          folder: placeSuggestionPhotoFolder(suggestionId),
          useUniqueFileName: false,
        }),
      deadline,
      "ImageKit upload of a suggestion photo",
    );

    return result.filePath;
  } catch (error) {
    if (error instanceof UploadTimeoutError) throw error;
    // Logged once, with this cause, by formatError.
    throw new Error("Failed to upload suggestion photo to ImageKit", {
      cause: error,
    });
  }
}

/**
 * Copies one Place suggestion photo, kept at Publish, into the Place's own
 * photo folder. The card image is additionally renamed to main.jpg there, the
 * name every Place page requests regardless of what `properties.image` holds.
 *
 * Copies rather than moves: the suggestion's own copy is left in place, so a
 * later photo's failure in the same Publish call never leaves this one
 * stranded with no original to retry from. The originals (kept and dropped
 * alike) are cleared together once, by deleting the whole suggestion folder
 * after every kept photo has landed.
 */
export async function copyPlaceSuggestionPhotoToPlace(
  photoPath: string,
  placeId: string,
  asCardImage: boolean,
  deadline: Date,
): Promise<void> {
  const destinationFolder = placePhotoFolder(placeId);

  await awaitRateLimit();
  await withDeadline(
    () =>
      imagekit.copyFile({
        sourceFilePath: photoPath,
        destinationPath: destinationFolder,
      }),
    deadline,
    `ImageKit copy of ${photoPath}`,
  );

  if (asCardImage) {
    const fileName = photoPath.slice(photoPath.lastIndexOf("/") + 1);
    await awaitRateLimit();
    await withDeadline(
      () =>
        imagekit.renameFile({
          filePath: `${destinationFolder}/${fileName}`,
          newFileName: "main.jpg",
          purgeCache: false,
        }),
      deadline,
      "ImageKit rename of the card image",
    );
  }
}
