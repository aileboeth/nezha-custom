import { requestJson } from "@/lib/http";
import { getCsrfToken } from "@/lib/nezha-api";
import { safeLocalStorage } from "@/lib/storage";
import { loadOwnFiles, type OwnFiles, saveOwnFiles } from "./own-files";

export type Tone = "light" | "dark";
/** Wide screens and phones each have their own site default. */
export type Slot = "desktop" | "mobile";

/** Built in, drawn by scripts/make-wallpapers.mjs. */
export const WALLPAPERS: { url: string; name: string; tone: Tone }[] = [
	{ url: "/wallpapers/moon.svg", name: "月下", tone: "dark" },
	{ url: "/wallpapers/aurora.svg", name: "极光", tone: "dark" },
	{ url: "/wallpapers/dusk.svg", name: "日暮", tone: "dark" },
	{ url: "/wallpapers/mist.svg", name: "晨雾", tone: "light" },
	{ url: "/wallpapers/bloom.svg", name: "花影", tone: "light" },
	{ url: "/wallpapers/sky.svg", name: "晴空", tone: "light" },
];

/** Same limit as the dashboard. */
export const MAX_FILE_BYTES = 200 * 1024 * 1024;
const PART_BYTES = 1000 * 1024;
const PARALLEL_PARTS = 4;
const MAX_EDGE = 3840;

const STORAGE_KEY = "nz-wallpaper";
/** Stored instead of a URL when the visitor's own file is in use. */
const OWN = "own";

let own: { url: string; video?: string; tone: Tone } | undefined;
let ownFiles: OwnFiles | undefined;

function publishOwn(files: OwnFiles) {
	if (own) {
		URL.revokeObjectURL(own.url);
		if (own.video) URL.revokeObjectURL(own.video);
	}
	ownFiles = files;
	own = {
		url: URL.createObjectURL(files.image),
		video: files.video && URL.createObjectURL(files.video),
		tone: files.tone,
	};
}

/**
 * This browser's own choice: undefined = the site's default, "" = no wallpaper
 * (or its file is still being read), otherwise a URL.
 */
export function getPersonalWallpaper(): string | undefined {
	const stored = safeLocalStorage.getItem(STORAGE_KEY) ?? undefined;
	return stored === OWN ? (own?.url ?? "") : stored;
}

export function choosePersonalWallpaper(url: string | undefined) {
	if (url === undefined) safeLocalStorage.removeItem(STORAGE_KEY);
	else
		safeLocalStorage.setItem(STORAGE_KEY, own && url === own.url ? OWN : url);
}

export async function keepOwnWallpaper(files: OwnFiles) {
	await saveOwnFiles(files);
	publishOwn(files);
	safeLocalStorage.setItem(STORAGE_KEY, OWN);
}

/** Reads the visitor's own file at startup; resolves to true when it matters. */
export async function restoreOwnWallpaper(): Promise<boolean> {
	if (own || safeLocalStorage.getItem(STORAGE_KEY) !== OWN) return false;
	const files = await loadOwnFiles().catch(() => undefined);
	if (files) publishOwn(files);
	// Cleared by the browser: go back to the site's default.
	else safeLocalStorage.removeItem(STORAGE_KEY);
	return true;
}

/** The own file, for its tile in the picker, whether or not it is in use. */
export const getOwnWallpaper = () => own;

/** Whether light or dark cards read better on a wallpaper; undefined = unknown. */
export function toneOf(url: string | undefined): Tone | undefined {
	if (!url) return undefined;
	if (own && url === own.url) return own.tone;
	return (
		WALLPAPERS.find((item) => item.url === url)?.tone ??
		(/[?&]tone=(light|dark)\b/.exec(url)?.[1] as Tone | undefined)
	);
}

/** The video of an animated wallpaper; its URL itself is the still frame. */
export function videoOf(url: string | undefined): string | undefined {
	if (!url) return undefined;
	if (own && url === own.url) return own.video;
	const match =
		/^(\/api\/v1\/wallpaper\/\w+)\?(v=\d+).*&video=(mp4|webm)\b/.exec(url);
	return match ? `${match[1]}.${match[3]}?${match[2]}` : undefined;
}

type Drawable = HTMLVideoElement | ImageBitmap;

function draw(source: Drawable, width: number, height: number) {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext("2d", { willReadFrequently: width < 64 });
	if (!context) throw new Error("这个浏览器处理不了图片");
	context.drawImage(source, 0, 0, width, height);
	return { canvas, context };
}

function averageTone(source: Drawable): Tone {
	const { data } = draw(source, 16, 16).context.getImageData(0, 0, 16, 16);
	let sum = 0;
	for (let i = 0; i < data.length; i += 4)
		sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
	return sum / (data.length / 4) > 140 ? "light" : "dark";
}

async function encode(source: Drawable, width: number, height: number) {
	const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
	const { canvas } = draw(
		source,
		Math.round(width * scale),
		Math.round(height * scale),
	);
	const toBlob = (type: string) =>
		new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.88));
	// Safari has no WebP encoder and silently answers with PNG.
	const webp = await toBlob("image/webp");
	const blob = webp?.type === "image/webp" ? webp : await toBlob("image/jpeg");
	if (!blob) throw new Error("这张图片处理失败了，换一张试试");
	return blob;
}

/** Animated pictures would lose their motion on a canvas. */
async function isAnimated(file: File) {
	if (file.type === "image/gif") return true;
	const head = new Uint8Array(await file.slice(0, 64).arrayBuffer());
	return String.fromCharCode(...head).includes("ANIM");
}

function readVideo(file: File): Promise<OwnFiles> {
	return new Promise((resolve, reject) => {
		const video = document.createElement("video");
		const url = URL.createObjectURL(file);
		const finish = (settle: () => void) => {
			clearTimeout(timer);
			video.onerror = null;
			video.onseeked = null;
			URL.revokeObjectURL(url);
			settle();
		};
		const fail = () =>
			finish(() =>
				reject(
					new Error("这个视频浏览器放不了，请用 H.264 编码的 MP4，或者 WebM"),
				),
			);
		const timer = setTimeout(fail, 20_000);
		video.muted = true;
		video.playsInline = true;
		video.preload = "auto";
		video.onerror = fail;
		video.onloadeddata = () => {
			video.onloadeddata = null;
			// The very first frame is often black.
			video.currentTime = Number.isFinite(video.duration)
				? Math.min(1, video.duration / 2)
				: 0.1;
		};
		video.onseeked = async () => {
			if (!video.videoWidth) return fail();
			try {
				const image = await encode(video, video.videoWidth, video.videoHeight);
				const tone = averageTone(video);
				finish(() => resolve({ image, video: file, tone }));
			} catch (error) {
				finish(() => reject(error));
			}
		};
		video.src = url;
	});
}

/** Turns a picked file into a still picture, plus the video if it is one. */
export async function readWallpaperFile(file: File): Promise<OwnFiles> {
	if (file.size > MAX_FILE_BYTES)
		throw new Error(
			`文件有 ${Math.round(file.size / 1048576)} MB，最大只能 200 MB`,
		);
	if (file.type.startsWith("video/")) return readVideo(file);
	const bitmap = await createImageBitmap(file).catch(() => {
		throw new Error("这个文件打不开，请用 JPG、PNG、WebP、GIF、MP4 或 WebM");
	});
	try {
		return {
			image: (await isAnimated(file))
				? file
				: await encode(bitmap, bitmap.width, bitmap.height),
			tone: averageTone(bitmap),
		};
	} finally {
		bitmap.close();
	}
}

const post = (path: string, body: BodyInit, type: string) =>
	requestJson(`/api/v1/setting/wallpaper${path}`, {
		method: "POST",
		headers: { "Content-Type": type, "X-CSRF-Token": getCsrfToken() },
		body,
	});

async function upload(file: Blob, onSent: (bytes: number) => void) {
	const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");
	const send = async (offset: number) => {
		const part = file.slice(offset, offset + PART_BYTES);
		const path = `/part?upload=${id}&offset=${offset}`;
		const attempt = () => post(path, part, "application/octet-stream");
		// Over a hundred requests for a big file: one hiccup must not cost them all.
		await attempt().catch(attempt);
		onSent(part.size);
	};
	await send(0);
	let next = PART_BYTES;
	await Promise.all(
		Array.from({ length: PARALLEL_PARTS }, async () => {
			while (next < file.size) {
				const offset = next;
				next += PART_BYTES;
				await send(offset);
			}
		}),
	);
	return id;
}

/** Admin only: what everyone sees who has not picked a wallpaper of their own. */
export async function saveSiteWallpaper(
	slot: Slot,
	url: string,
	onProgress: (fraction: number) => void,
) {
	const finish = (body: object) =>
		post("", JSON.stringify({ slot, ...body }), "application/json");
	if (!own || url !== own.url || !ownFiles) return finish({ url });

	const { image, video, tone } = ownFiles;
	const total = image.size + (video?.size ?? 0);
	let sent = 0;
	const onSent = (bytes: number) => {
		sent += bytes;
		onProgress(sent / total);
	};
	const imageId = await upload(image, onSent);
	const videoId = video && (await upload(video, onSent));
	return finish({ image: imageId, video: videoId, tone });
}
