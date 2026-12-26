import { useEffect, useRef, useState } from "react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import { videoOf } from "./wallpaper";

/** Motion costs battery and data, so it gives way to either wish to save them. */
function useMotionAllowed() {
	const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
	const { connection } = navigator as Navigator & {
		connection?: { saveData?: boolean; effectiveType?: string };
	};
	const slow = /2g|3g/.test(connection?.effectiveType ?? "");
	return !reduced && !connection?.saveData && !slow;
}

function Video({ src }: { src: string }) {
	const ref = useRef<HTMLVideoElement>(null);
	// Until enough is there to play without stopping, the still frame stays.
	const [ready, setReady] = useState(false);
	useEffect(() => {
		const video = ref.current;
		if (!video) return;
		// React does not render the attribute, and without it autoplay is refused.
		video.muted = true;
		const update = () => {
			if (document.hidden) video.pause();
			else void video.play()?.catch(() => undefined);
		};
		update();
		document.addEventListener("visibilitychange", update);
		return () => document.removeEventListener("visibilitychange", update);
	}, []);
	return (
		<video
			ref={ref}
			src={src}
			muted
			loop
			playsInline
			preload="auto"
			aria-hidden="true"
			tabIndex={-1}
			onCanPlayThrough={() => setReady(true)}
			className={cn(
				"absolute inset-0 size-full object-cover transition-opacity duration-1000",
				!ready && "opacity-0",
			)}
		/>
	);
}

/** The page background: phones may have a wallpaper of their own. */
export function WallpaperLayer({
	image,
	mobileImage,
}: {
	image?: string;
	mobileImage?: string;
}) {
	const wide = useMediaQuery("(min-width: 640px)");
	const motion = useMotionAllowed();
	const url = wide ? image : mobileImage || image;
	const video = motion ? videoOf(url) : undefined;

	useEffect(() => {
		const { classList } = document.documentElement;
		classList.toggle("nz-has-wallpaper", Boolean(url));
		classList.toggle("nz-has-video", Boolean(video));
	}, [url, video]);

	if (!url) return null;
	return (
		<div
			data-testid="wallpaper"
			className={cn(
				"nz-bg-layer fixed inset-0 z-0 min-h-lvh bg-cover bg-center bg-no-repeat",
				!video && "dark:brightness-75",
			)}
			style={{ backgroundImage: `url(${url})` }}
		>
			{video && <Video key={video} src={video} />}
		</div>
	);
}
