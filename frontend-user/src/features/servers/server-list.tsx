import type { CSSProperties } from "react";
import ServerCard from "@/components/ServerCard";
import ServerCardInline from "@/components/ServerCardInline";
import { cardTilt } from "@/features/motion/card-tilt";
import { cn } from "@/lib/utils";
import type { NezhaServer } from "@/types/nezha-api";
import { ServerEmptyState } from "./server-states";

export function ServerList({
	hasServers,
	filteredServers,
	inline,
	now,
}: {
	hasServers: boolean;
	filteredServers: NezhaServer[];
	inline: string;
	now: number;
}) {
	if (!hasServers) return <ServerEmptyState />;
	if (filteredServers.length === 0) return <ServerEmptyState filtered />;

	const isInline = inline === "1";
	const Item = isInline ? ServerCardInline : ServerCard;
	return (
		<section
			key={inline}
			ref={isInline ? undefined : cardTilt}
			className={
				isInline
					? "flex flex-col gap-2 overflow-x-scroll p-px scrollbar-hidden mt-6 server-inline-list"
					: "grid grid-cols-1 gap-2 md:grid-cols-2 mt-6 server-card-list"
			}
		>
			{filteredServers.map((serverInfo, index) => (
				<div
					key={serverInfo.id}
					data-server-id={serverInfo.id}
					style={{ "--i": Math.min(index, 10) + 2 } as CSSProperties}
					className={cn(
						!isInline && "nz-tilt",
						!isInline && index >= 10 && "nz-deferred-card",
						isInline && index >= 12 && "nz-deferred-card-inline",
					)}
				>
					<Item now={now} serverInfo={serverInfo} />
				</div>
			))}
		</section>
	);
}
