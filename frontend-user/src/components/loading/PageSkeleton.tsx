import { Skeleton } from "@/components/ui/skeleton";

/** Title, summary, content: the outline shared by the latency and subscription pages. */
export default function PageSkeleton() {
	return (
		<div
			role="status"
			aria-busy="true"
			className="mx-auto w-full max-w-6xl space-y-4"
		>
			<Skeleton className="h-9 w-56 rounded-full" />
			<Skeleton className="h-24 rounded-lg" />
			<Skeleton className="h-72 rounded-lg" />
		</div>
	);
}
