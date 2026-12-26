import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useRef,
} from "react";
import { dragSheet } from "@/features/motion/sheet-drag";
import { cn } from "@/lib/utils";

interface CustomModalDialogProps {
	open: boolean;
	onClose: () => void;
	labelledBy: string;
	className?: string;
	/** Where the dialog grows out of, e.g. the button that opened it. */
	origin?: DOMRect;
	children: ReactNode;
}

const DialogClose = createContext<() => void>(() => {});

/** Closes the surrounding dialog with its exit animation. */
export const useDialogClose = () => useContext(DialogClose);

const isPhone = () => window.matchMedia?.("(max-width: 640px)").matches;

/** Plays the way out; without animations it is over at once. */
function leave(dialog: HTMLDialogElement, done: () => void) {
	if (
		typeof dialog.animate !== "function" ||
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	) {
		done();
		return;
	}
	const timing: KeyframeAnimationOptions = {
		duration: 170,
		easing: "ease-in",
		fill: "forwards",
	};
	const backdrop = dialog.animate(
		{ opacity: [1, 0] },
		{ ...timing, pseudoElement: "::backdrop" },
	);
	const panel = dialog.animate(
		isPhone() ? { translate: "0 100%" } : { opacity: 0, scale: 0.92 },
		timing,
	);
	panel.onfinish = () => {
		done();
		panel.cancel();
		backdrop.cancel();
	};
}

/**
 * Accessible native modal <dialog> following modern-web-guidance:
 * - Opened via showModal() so browser provides inert page, focus trap, top layer, Esc handling
 * - Uses declarative closedby="any" for light-dismiss with pointer-bounds fallback when unsupported (Safari)
 * - Prevents background scroll via CSS overscroll-behavior on dialog:modal & dialog::backdrop
 */
export function CustomModalDialog({
	open,
	onClose,
	labelledBy,
	className,
	origin,
	children,
}: CustomModalDialogProps) {
	const dialogRef = useRef<HTMLDialogElement>(null);
	const leaving = useRef(false);

	const requestClose = useCallback(() => {
		const dialog = dialogRef.current;
		if (!dialog?.open || leaving.current) return;
		leaving.current = true;
		leave(dialog, () => {
			leaving.current = false;
			dialog.close();
		});
	}, []);

	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) return;

		if (open) {
			if (!dialog.open) {
				dialog.showModal();
				// Otherwise the close button starts out with a focus ring.
				dialog.focus();
				if (origin) {
					// offset*: the layout position, whatever the entrance is doing.
					const x = origin.x + origin.width / 2 - dialog.offsetLeft;
					const y = origin.y + origin.height / 2 - dialog.offsetTop;
					dialog.style.transformOrigin = `${x}px ${y}px`;
				}
			}
		} else if (dialog.open) {
			dialog.close();
		}
	}, [open, origin]);

	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) return;

		const handleClose = () => {
			dialog.returnValue = "";
			onClose();
		};
		// Esc and a click outside both arrive here first.
		const handleCancel = (event: Event) => {
			if (event.target !== dialog) return;
			event.preventDefault();
			requestClose();
		};
		dialog.addEventListener("close", handleClose);
		dialog.addEventListener("cancel", handleCancel);

		// Fallback light-dismiss for browsers without native closedby support (e.g., Safari)
		let cleanupFallback: (() => void) | undefined;
		if (!("closedBy" in HTMLDialogElement.prototype)) {
			const isOutside = (e: PointerEvent) => {
				const rect = dialog.getBoundingClientRect();
				return (
					e.clientX < rect.left ||
					e.clientX > rect.right ||
					e.clientY < rect.top ||
					e.clientY > rect.bottom
				);
			};
			let pressedOutside = false;
			const onPointerDown = (e: PointerEvent) => {
				pressedOutside = isOutside(e);
			};
			const onPointerUp = (e: PointerEvent) => {
				if (pressedOutside && isOutside(e)) requestClose();
				pressedOutside = false;
			};
			dialog.addEventListener("pointerdown", onPointerDown);
			dialog.addEventListener("pointerup", onPointerUp);
			cleanupFallback = () => {
				dialog.removeEventListener("pointerdown", onPointerDown);
				dialog.removeEventListener("pointerup", onPointerUp);
			};
		}

		return () => {
			dialog.removeEventListener("close", handleClose);
			dialog.removeEventListener("cancel", handleCancel);
			cleanupFallback?.();
		};
	}, [onClose, requestClose]);

	return (
		<dialog
			ref={dialogRef}
			tabIndex={-1}
			aria-labelledby={labelledBy}
			{...({ closedby: "any" } as Record<string, string>)}
			className={cn("nz-custom-modal", className)}
		>
			{open && (
				<DialogClose.Provider value={requestClose}>
					<div
						className="nz-sheet-grip"
						aria-hidden="true"
						onPointerDown={(event) => dragSheet(event, dialogRef.current)}
					/>
					{children}
				</DialogClose.Provider>
			)}
		</dialog>
	);
}
