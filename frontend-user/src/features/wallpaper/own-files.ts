/** The visitor's own wallpaper: a 4K video is far too big for localStorage. */
export interface OwnFiles {
	/** The picture itself, or the still frame of the video. */
	image: Blob;
	video?: Blob;
	tone: "light" | "dark";
}

const STORE = "files";
const KEY = "wallpaper";

function run<T>(
	mode: IDBTransactionMode,
	action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
	return new Promise((resolve, reject) => {
		const open = indexedDB.open("nz-wallpaper", 1);
		open.onupgradeneeded = () => open.result.createObjectStore(STORE);
		open.onerror = () => reject(open.error);
		open.onsuccess = () => {
			const db = open.result;
			const transaction = db.transaction(STORE, mode);
			const request = action(transaction.objectStore(STORE));
			transaction.oncomplete = () => {
				db.close();
				resolve(request.result);
			};
			transaction.onabort = () => {
				db.close();
				reject(transaction.error);
			};
		};
	});
}

export const loadOwnFiles = () =>
	run<OwnFiles | undefined>("readonly", (store) => store.get(KEY));

export const saveOwnFiles = (files: OwnFiles) =>
	run("readwrite", (store) => store.put(files, KEY)).catch(() => {
		throw new Error("浏览器存储空间不够，这个文件存不下");
	});
