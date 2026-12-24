import { CreditCard } from "lucide-react";
import bilibili from "@/assets/brand-icons/bilibili.svg";
import claude from "@/assets/brand-icons/claude.svg";
import cloudflare from "@/assets/brand-icons/cloudflare.svg";
import copilot from "@/assets/brand-icons/copilot.svg";
import cursor from "@/assets/brand-icons/cursor.svg";
import deepseek from "@/assets/brand-icons/deepseek.svg";
import dropbox from "@/assets/brand-icons/dropbox.svg";
import gemini from "@/assets/brand-icons/gemini.svg";
import github from "@/assets/brand-icons/github.svg";
import googledrive from "@/assets/brand-icons/googledrive.svg";
import grok from "@/assets/brand-icons/grok.svg";
import icloud from "@/assets/brand-icons/icloud.svg";
import midjourney from "@/assets/brand-icons/midjourney.svg";
import namecheap from "@/assets/brand-icons/namecheap.svg";
import netflix from "@/assets/brand-icons/netflix.svg";
import notion from "@/assets/brand-icons/notion.svg";
import openai from "@/assets/brand-icons/openai.svg";
import openrouter from "@/assets/brand-icons/openrouter.svg";
import perplexity from "@/assets/brand-icons/perplexity.svg";
import poe from "@/assets/brand-icons/poe.svg";
import spotify from "@/assets/brand-icons/spotify.svg";
import suno from "@/assets/brand-icons/suno.svg";
import telegram from "@/assets/brand-icons/telegram.svg";
import youtube from "@/assets/brand-icons/youtube.svg";
import { cn } from "@/lib/utils";

interface Brand {
	key: string;
	name: string;
	category: string;
	src: string;
	/** Single-colour marks are painted with this colour; "ink" follows the text colour. */
	color?: string;
	match: RegExp;
}

export const BRANDS: Brand[] = [
	{
		key: "claude",
		name: "Claude",
		category: "AI",
		src: claude,
		match: /claude|anthropic/i,
	},
	{
		key: "openai",
		name: "ChatGPT",
		category: "AI",
		src: openai,
		color: "ink",
		match: /chat ?gpt|openai|codex|sora/i,
	},
	{
		key: "gemini",
		name: "Gemini",
		category: "AI",
		src: gemini,
		match: /gemini|google ai|google one/i,
	},
	{
		key: "cursor",
		name: "Cursor",
		category: "AI",
		src: cursor,
		color: "ink",
		match: /cursor/i,
	},
	{
		key: "copilot",
		name: "GitHub Copilot",
		category: "AI",
		src: copilot,
		color: "ink",
		match: /copilot/i,
	},
	{
		key: "grok",
		name: "Grok",
		category: "AI",
		src: grok,
		color: "ink",
		match: /grok|xai/i,
	},
	{
		key: "perplexity",
		name: "Perplexity",
		category: "AI",
		src: perplexity,
		match: /perplexity/i,
	},
	{
		key: "deepseek",
		name: "DeepSeek",
		category: "AI",
		src: deepseek,
		match: /deepseek|深度求索/i,
	},
	{
		key: "openrouter",
		name: "OpenRouter",
		category: "AI",
		src: openrouter,
		color: "ink",
		match: /openrouter/i,
	},
	{
		key: "midjourney",
		name: "Midjourney",
		category: "AI",
		src: midjourney,
		color: "ink",
		match: /midjourney/i,
	},
	{
		key: "suno",
		name: "Suno",
		category: "AI",
		src: suno,
		color: "ink",
		match: /suno/i,
	},
	{
		key: "poe",
		name: "Poe",
		category: "AI",
		src: poe,
		color: "#7d5fff",
		match: /\bpoe\b/i,
	},
	{
		key: "cloudflare",
		name: "Cloudflare",
		category: "域名",
		src: cloudflare,
		color: "#f38020",
		match: /cloudflare/i,
	},
	{
		key: "namecheap",
		name: "Namecheap",
		category: "域名",
		src: namecheap,
		color: "#de3723",
		match: /namecheap/i,
	},
	{
		key: "github",
		name: "GitHub",
		category: "工具",
		src: github,
		color: "ink",
		match: /github/i,
	},
	{
		key: "notion",
		name: "Notion",
		category: "工具",
		src: notion,
		color: "ink",
		match: /notion/i,
	},
	{
		key: "telegram",
		name: "Telegram",
		category: "工具",
		src: telegram,
		color: "#26a5e4",
		match: /telegram/i,
	},
	{
		key: "dropbox",
		name: "Dropbox",
		category: "网盘",
		src: dropbox,
		color: "#0061ff",
		match: /dropbox/i,
	},
	{
		key: "googledrive",
		name: "Google Drive",
		category: "网盘",
		src: googledrive,
		color: "#4285f4",
		match: /google ?drive/i,
	},
	{
		key: "icloud",
		name: "iCloud",
		category: "网盘",
		src: icloud,
		color: "#3693f3",
		match: /icloud|apple/i,
	},
	{
		key: "youtube",
		name: "YouTube",
		category: "影音",
		src: youtube,
		color: "#ff0000",
		match: /youtube|油管/i,
	},
	{
		key: "netflix",
		name: "Netflix",
		category: "影音",
		src: netflix,
		color: "#e50914",
		match: /netflix|奈飞/i,
	},
	{
		key: "spotify",
		name: "Spotify",
		category: "影音",
		src: spotify,
		color: "#1db954",
		match: /spotify/i,
	},
	{
		key: "bilibili",
		name: "哔哩哔哩",
		category: "影音",
		src: bilibili,
		color: "#00a1d6",
		match: /bilibili|哔哩|b站/i,
	},
];

const BY_KEY = new Map(BRANDS.map((brand) => [brand.key, brand]));

export function detectBrand(name: string): Brand | undefined {
	return BRANDS.find((brand) => brand.match.test(name));
}

export function BrandIcon({
	icon,
	className,
}: {
	icon: string;
	className?: string;
}) {
	const brand = BY_KEY.get(icon);
	if (!brand) {
		return (
			<CreditCard
				aria-hidden="true"
				strokeWidth={1.75}
				className={cn("size-5 text-muted-foreground", className)}
			/>
		);
	}
	if (!brand.color) {
		return (
			<img
				src={brand.src}
				alt=""
				draggable={false}
				className={cn("size-5", className)}
			/>
		);
	}
	return (
		<span
			aria-hidden="true"
			className={cn("inline-block size-5 bg-foreground", className)}
			style={{
				backgroundColor: brand.color === "ink" ? undefined : brand.color,
				mask: `url("${brand.src}") center / contain no-repeat`,
			}}
		/>
	);
}
