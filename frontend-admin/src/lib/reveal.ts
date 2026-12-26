import { flushSync } from "react-dom"

/** Changes the theme; the new look opens as a circle from the control that was used. */
export function reveal(change: () => void, from: Element) {
    if (
        typeof document.startViewTransition !== "function" ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
        change()
        return
    }
    const root = document.documentElement
    const box = from.getBoundingClientRect()
    const x = box.left + box.width / 2
    const y = box.top + box.height / 2
    const radius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
    )
    root.dataset.reveal = ""
    const transition = document.startViewTransition(() => flushSync(change))
    transition.ready
        .then(() =>
            root.animate(
                { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
                {
                    duration: 560,
                    easing: "cubic-bezier(0.4, 0, 0.2, 1)",
                    pseudoElement: "::view-transition-new(root)",
                },
            ),
        )
        .catch(() => undefined)
    transition.finished
        .catch(() => undefined)
        .finally(() => {
            delete root.dataset.reveal
        })
}