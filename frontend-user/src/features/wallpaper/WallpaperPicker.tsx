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
import { Segmented } from "@/features/panels/ToolPanel";
import { useLoginUser } from "@/hooks/use-login-user";
import { fetchSetting } from "@/lib/nezha-api";
import { useRuntimeConfig } from "@/lib/runtime-config";
import { cn } from "@/lib/utils";
import {
	readWallpaperFile,
	type Slot,
	saveSiteWallpaper,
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

const SLOTS = [
	["desktop", "电脑"],
	["mobile", "手机"],
] as const;

/** Sets the wallpaper of the site. Only an admin gets to see the button. */
export function WallpaperPicker() {
	const { data } = useLoginUser();
	const isAdmin = Boolean(data?.data?.id) && !data?.data?.role;
	return isAdmin ? <Picker /> : null;
}

function Picker() {
	const { backgroundImage, mobileBackgroundImage } = useRuntimeConfig();
	const client = useQueryClient();
	const input = useRef<HTMLInputElement>(null);
	const [slot, setSlot] = useState<Slot>("desktop");
	const [progress, setProgress] = useState(0);
	const current = slot === "mobile" ? mobileBackgroundImage : backgroundImage;
	const isUpload = Boolean(current?.startsWith("/api/v1/wallpaper/"));

	const save = useMutation({
		mutationFn: async (source: string | File) => {
			setProgress(0);
			await saveSiteWallpaper(
				slot,
				typeof source === "string" ? source : await readWallpaperFile(source),
				setProgress,
			);
			const setting = await fetchSetting();
			reveal(() => client.setQueryData(["setting"], setting));
		},
	});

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
				<Segmented
					label="设备"
					options={SLOTS}
					value={slot}
					onChange={(next) => {
						setSlot(next);
						save.reset();
					}}
				/>
				<fieldset disabled={save.isPending} className="grid grid-cols-3 gap-2">
					{WALLPAPERS.map((item) => (
						<Tile
							key={item.url}
							label={item.name}
							image={item.url}
							active={current === item.url}
							onClick={() => save.mutate(item.url)}
						/>
					))}
					<Tile
						label={slot === "mobile" ? "和电脑一样" : "不用壁纸"}
						active={!current}
						onClick={() => save.mutate("")}
					>
						<Ban className="size-4" />
					</Tile>
					<Tile
						label={isUpload ? "换一个" : "上传"}
						image={isUpload ? current : undefined}
						active={isUpload}
						onClick={() => input.current?.click()}
					>
						{!isUpload && <ImagePlus className="size-4" />}
					</Tile>
				</fieldset>
				<input
					ref={input}
					type="file"
					accept="image/*,video/mp4,video/webm"
					aria-label="选择图片或视频"
					className="hidden"
					onChange={(event) => {
						const file = event.target.files?.[0];
						event.target.value = "";
						if (file) save.mutate(file);
					}}
				/>
				<p
					role={save.isError ? "alert" : "status"}
					className={cn(
						"text-xs text-muted-foreground tabular-nums",
						save.isError && "text-red-600 dark:text-red-400",
						save.isSuccess && "text-emerald-600 dark:text-emerald-400",
					)}
				>
					{save.isError
						? `没有保存成功：${save.error.message}`
						: save.isPending
							? progress > 0
								? `上传中 ${Math.round(progress * 100)}%，先别关页面`
								: "处理中…"
							: save.isSuccess
								? "已保存，所有人看到的都换了"
								: "点了就对所有人生效。可以上传图片、GIF 或视频（MP4 / WebM，最大 200 MB）"}
				</p>
			</PopoverContent>
		</Popover>
	);
}
