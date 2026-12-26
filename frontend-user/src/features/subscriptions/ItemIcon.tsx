import ServerFlag from "@/components/ServerFlag";
import { cn } from "@/lib/utils";
import { BrandIcon } from "./brands";
import type { PayItem } from "./items";

/** A server shows its flag, a subscription its brand. */
export function ItemIcon({
	item,
	small,
	className,
}: {
	item: Pick<PayItem, "kind" | "country" | "icon">;
	small?: boolean;
	className?: string;
}) {
	return (
		<span
			className={cn(
				"flex shrink-0 items-center justify-center bg-card ring-1 ring-border",
				small ? "size-7 rounded-lg" : "size-10 rounded-xl",
				className,
			)}
		>
			{item.kind === "server" ? (
				<ServerFlag
					country_code={item.country}
					className={small ? "text-sm" : "text-lg"}
				/>
			) : (
				<BrandIcon icon={item.icon} className={small ? "size-4" : "size-5"} />
			)}
		</span>
	);
}
