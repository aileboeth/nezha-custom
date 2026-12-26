import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ban, Check, ImagePlus, Image as Picture } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { reveal } from "@/features/motion/reveal";
import { useLoginUser } from "@/hooks/use-login-user";
import { useTheme } from "@/hooks/use-theme";
import {
	readRuntimeConfig,
	refreshRuntimeConfig,
	useRuntimeConfig,
} from "@/lib/runtime-config";
import { cn } from "@/lib/utils";
import {
	choosePersonalWallpaper,
	getOwnWallpaper,
	getPersonalWallpaper,
	keepOwnWallpaper,
	readWallpaperFile,
	type Slot,
	saveSiteWallpaper,
	type Tone,
	toneOf,
	WALLPAPERS,
} from "./wallpaper";

function Tile({
	label,
	active,
	onClick,
	image,
	children,
}: {
	label: string;
	active: boolean;
	onClick: () => void;
	image?: string;
	children?: React.ReactNode;
}) {
	return (
		<button
			type="button"
			aria-pressed={active}
			onClick={onClick}
			className="group text-center text-xs outline-none text-muted-foreground aria-pressed:font-medium aria-pressed:text-foreground"
		>
			<span
				className={cn(
					"relative mb-1 flex aspect-[16/10] items-center justify-center rounded-lg bg-muted bg-cover bg-center ring-1 ring-border transition-shadow group-hover:ring-foreground/40 group-focus-visible:ring-2 group-focus-visible:ring-foreground",
					active && "ring-2 ring-foreground",
				)}
				style={image ? { backgroundImage: `url(${image})` } : undefined}
			>
				{children}
				{active && (
					<span className="absolute right-1 bottom-1 rounded-full bg-foreground p-0.5 text-background">
						<Check className="size-2.5" />
					</span>
				)}
			</span>
			{label}
		</button>
	);
}

const SLOTS: { slot: Slot; label: string }[] = [
	{ slot: "desktop", label: "电脑" },
	{ slot: "mobile", label: "手机" },
];

/** A choice stays in this browser; an admin can also make it everyone's default. */
export function WallpaperPicker() {
	const { backgroundImage } = useRuntimeConfig();
	const { setTheme } = useTheme();
	const { isAuthenticated } = useLoginUser();
	const client = useQueryClient();
	const input = useRef<HTMLInputElement>(null);
	const [message, setMessage] = useState<{ text: string; bad?: boolean }>();
	const [progress, setProgress] = useState(0);
	const personal = getPersonalWallpaper();
	const own = getOwnWallpaper();
	const ownActive = Boolean(own && backgroundImage === own.url);

	const apply = (tone?: Tone) => {
		reveal(() => {
			refreshRuntimeConfig();
			const next = tone ?? toneOf(readRuntimeConfig().backgroundImage);
			if (next) setTheme(next);
		});
	};
	const choose = (url: string | undefined) => {
		setMessage(undefined);
		choosePersonalWallpaper(url);
		apply();
	};

	const open = useMutation({
		mutationFn: async (file: File) => {
			const files = await readWallpaperFile(file);
			await keepOwnWallpaper(files);
			return files.tone;
		},
		onMutate: () => setMessage(undefined),
		onSuccess: apply,
		onError: (cause) => setMessage({ text: cause.message, bad: true }),
	});

	const share = useMutation({
		mutationFn: (slot: Slot) =>
			saveSiteWallpaper(slot, backgroundImage ?? "", setProgress),
		onMutate: () => {
			setProgress(0);
			setMessage(undefined);
		},
		onSuccess: async (_, slot) => {
			await client.invalidateQueries({ queryKey: ["setting"] });
			setMessage({
				text: `已设为${slot === "mobile" ? "手机" : "电脑"}的全站默认`,
			});
		},
		onError: (cause) =>
			setMessage({ text: `没有保存成功：${cause.message}`, bad: true }),
	});
	const busy = open.isPending || share.isPending;

	return (
		<Popover>
			<PopoverTrigger asChild>
				<Button
					variant="outline"
					size="sm"
					aria-label="换壁纸"
					title="换壁纸"
					className={cn("rounded-full bg-white px-[9px] dark:bg-black", {
						"bg-white/70 dark:bg-black/70": backgroundImage,
					})}
				>
					<Picture className="size-4" />
				</Button>
			</PopoverTrigger>
			<PopoverContent align="end" className="w-[300px] space-y-3 p-3">
				<div className="grid grid-cols-3 gap-2">
					{WALLPAPERS.map((item) => (
						<Tile
							key={item.url}
							label={item.name}
							image={item.url}
							active={backgroundImage === item.url}
							onClick={() => choose(item.url)}
						/>
					))}
					<Tile
						label="不用壁纸"
						active={!backgroundImage}
						onClick={() => choose("")}
					>
						<Ban className="size-4" />
					</Tile>
					{own && (
						<Tile
							label={own.video ? "我的视频" : "我的图片"}
							image={own.url}
							active={ownActive}
							onClick={() => choose(own.url)}
						/>
					)}
					<Tile
						label={open.isPending ? "处理中…" : own ? "换一个" : "上传"}
						active={false}
						onClick={() => !busy && input.current?.click()}
					>
						<ImagePlus className="size-4" />
					</Tile>
				</div>
				<p className="text-xs text-muted-foreground">
					可以上传图片、GIF 或视频（MP4 / WebM，最大 200 MB）
				</p>
				<input
					ref={input}
					type="file"
					accept="image/*,video/mp4,video/webm"
					aria-label="选择图片或视频"
					className="hidden"
					onChange={(event) => {
						const file = event.target.files?.[0];
						event.target.value = "";
						if (file) open.mutate(file);
					}}
				/>
				{message && (
					<p
						role={message.bad ? "alert" : "status"}
						className={cn(
							"text-xs",
							message.bad
								? "text-red-600 dark:text-red-400"
								: "text-emerald-600 dark:text-emerald-400",
						)}
					>
						{message.text}
					</p>
				)}
				{personal !== undefined && (
					<div className="space-y-2">
						{isAuthenticated && (
							<div className="flex gap-2">
								{SLOTS.map(({ slot, label }) => (
									<Button
										key={slot}
										size="sm"
										className="h-8 flex-1 text-xs tabular-nums"
										disabled={busy}
										onClick={() => share.mutate(slot)}
									>
										{share.isPending && share.variables === slot
											? `上传中 ${Math.round(progress * 100)}%`
											: `设为${label}默认`}
									</Button>
								))}
							</div>
						)}
						<Button
							variant="outline"
							size="sm"
							className="h-8 w-full text-xs"
							disabled={busy}
							onClick={() => choose(undefined)}
						>
							恢复全站默认
						</Button>
					</div>
				)}
			</PopoverContent>
		</Popover>
	);
}
