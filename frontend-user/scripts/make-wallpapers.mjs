// Draws the built-in wallpapers: node scripts/make-wallpapers.mjs
// Plain gradients and paths only, so they stay a few KB and sharp on any screen.
import { mkdirSync, writeFileSync } from "node:fs";

const W = 1920;
const H = 1080;
const out = new URL("../public/wallpapers/", import.meta.url);
mkdirSync(out, { recursive: true });

const random = (seed) => () => {
	seed = (seed * 16807) % 2147483647;
	return seed / 2147483647;
};

const gradient = (id, stops, attrs = 'x1="0" y1="0" x2="0" y2="1"') =>
	`<linearGradient id="${id}" ${attrs}>${stops
		.map(
			([offset, color, opacity = 1]) =>
				`<stop offset="${offset}" stop-color="${color}" stop-opacity="${opacity}"/>`,
		)
		.join("")}</linearGradient>`;

const glow = (id, color, opacity) =>
	`<radialGradient id="${id}"><stop offset="0" stop-color="${color}" stop-opacity="${opacity}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`;

/** A mountain line from midpoint displacement; `rough` 0..1 goes from dune to rock. */
function ridge(seed, base, height, rough) {
	const next = random(seed);
	let points = [next(), next(), next(), next(), next()];
	let scale = 0.5;
	for (let i = 0; i < 5; i += 1) {
		points = points.flatMap((p, index) =>
			index === points.length - 1
				? [p]
				: [p, (p + points[index + 1]) / 2 + (next() - 0.5) * scale * rough],
		);
		scale *= 0.55;
	}
	const step = W / (points.length - 1);
	const line = points
		.map((p, i) => `${Math.round(i * step)} ${Math.round(base - p * height)}`)
		.join("L");
	return `M0 ${H}L${line}L${W} ${H}Z`;
}

function ridges(seed, colors, { top, bottom, height, rough }) {
	return colors
		.map(([from, to], i) => {
			const base = top + ((bottom - top) * i) / (colors.length - 1);
			return `<defs>${gradient(`r${i}`, [
				[0, from],
				[1, to],
			])}</defs><path d="${ridge(seed + i * 97, base, height, rough)}" fill="url(#r${i})"/>`;
		})
		.join("");
}

function stars(seed, count, color) {
	const next = random(seed);
	return Array.from({ length: count }, () => {
		const x = Math.round(next() * W);
		const y = Math.round(next() ** 1.4 * H * 0.6);
		return `<circle cx="${x}" cy="${y}" r="${(0.5 + next() * 1.1).toFixed(1)}" fill="${color}" opacity="${(0.2 + next() * 0.6).toFixed(2)}"/>`;
	}).join("");
}

const save = (name, defs, body) =>
	writeFileSync(
		new URL(`${name}.svg`, out),
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><defs>${defs}</defs>${body}</svg>\n`,
	);
const fill = (id) => `<rect width="${W}" height="${H}" fill="url(#${id})"/>`;

save(
	"moon",
	gradient("sky", [
		[0, "#050608"],
		[0.6, "#14171d"],
		[1, "#2a2f38"],
	]) + glow("halo", "#dfe6f2", 0.34),
	`${fill("sky")}${stars(11, 130, "#fff")}<circle cx="1430" cy="330" r="520" fill="url(#halo)"/><circle cx="1430" cy="330" r="150" fill="#eef1f6"/>${ridges(
		5,
		[
			["#4a515e", "#23272f"],
			["#2b3038", "#14171c"],
			["#15181d", "#0a0b0e"],
			["#07080a", "#030304"],
		],
		{ top: 800, bottom: 1080, height: 330, rough: 1 },
	)}`,
);

const ribbon = (y, amp, width, id, opacity) =>
	`<path d="M-100 ${y}C300 ${y - amp} 620 ${y + amp} 1000 ${y - amp * 0.4}S1640 ${y - amp * 1.3} 2020 ${y + amp * 0.3}V${y + width}C1640 ${y + width - amp} 1380 ${y + width + amp * 0.5} 1000 ${y + width}S300 ${y + width - amp * 0.6} -100 ${y + width + amp * 0.4}Z" fill="url(#${id})" opacity="${opacity}"/>`;
save(
	"aurora",
	gradient("sky", [
		[0, "#030a12"],
		[0.65, "#08212b"],
		[1, "#0d3338"],
	]) +
		gradient("a", [
			[0, "#3df5b4", 0],
			[0.25, "#3df5b4", 0.75],
			[1, "#1b8f9c", 0],
		]) +
		gradient("b", [
			[0, "#5ea8ff", 0],
			[0.3, "#5ea8ff", 0.6],
			[1, "#5b3df5", 0],
		]),
	`${fill("sky")}${stars(23, 150, "#d8fff4")}${ribbon(210, 130, 470, "b", 0.6)}${ribbon(330, 150, 420, "a", 0.7)}${ribbon(420, 90, 300, "a", 0.35)}${ridges(
		41,
		[
			["#0d2f36", "#071c22"],
			["#06171c", "#030c10"],
			["#02080b", "#010405"],
		],
		{ top: 880, bottom: 1090, height: 240, rough: 0.9 },
	)}`,
);

save(
	"dusk",
	gradient("sky", [
		[0, "#15122b"],
		[0.45, "#4b2a5e"],
		[0.72, "#c25a63"],
		[1, "#f5a65b"],
	]) + glow("sun", "#ffd9a0", 0.85),
	`${fill("sky")}${stars(7, 60, "#fff")}<circle cx="560" cy="770" r="460" fill="url(#sun)"/><circle cx="560" cy="770" r="92" fill="#ffe9c7"/>${ridges(
		17,
		[
			["#9a4a63", "#6d3458"],
			["#5b2c52", "#3a1e40"],
			["#2f1a37", "#1b1025"],
			["#140c1c", "#0a0610"],
		],
		{ top: 900, bottom: 1090, height: 260, rough: 0.8 },
	)}`,
);

save(
	"mist",
	gradient("sky", [
		[0, "#eef3f8"],
		[0.6, "#dbe6ef"],
		[1, "#c6d6e2"],
	]) + glow("sun", "#ffffff", 0.95),
	`${fill("sky")}<circle cx="1380" cy="300" r="480" fill="url(#sun)"/>${ridges(
		61,
		[
			["#c3d3df", "#dfe8ef"],
			["#a7bdcd", "#d2dee7"],
			["#86a2b6", "#bccdd9"],
			["#63849b", "#9db4c4"],
		],
		{ top: 740, bottom: 1080, height: 330, rough: 0.9 },
	)}`,
);

save(
	"bloom",
	gradient(
		"sky",
		[
			[0, "#fdf0f3"],
			[0.5, "#f6e3f0"],
			[1, "#dfe4fb"],
		],
		'x1="0" y1="0" x2="1" y2="1"',
	) +
		glow("p", "#ff9fb8", 0.6) +
		glow("v", "#a99bff", 0.55) +
		glow("o", "#ffc79a", 0.6),
	`${fill("sky")}<circle cx="1560" cy="220" r="620" fill="url(#p)"/><circle cx="260" cy="980" r="700" fill="url(#v)"/><circle cx="1180" cy="1040" r="560" fill="url(#o)"/>`,
);

const cloud = (x, y, s, opacity) =>
	`<g transform="translate(${x} ${y}) scale(${s})" opacity="${opacity}" fill="url(#c)"><path d="M40 160C-30 160-30 78 40 78 46 20 128-6 172 40 214-14 318 4 322 78 402 72 410 160 340 160Z"/></g>`;
save(
	"sky",
	gradient("sky", [
		[0, "#7fb9ea"],
		[0.55, "#b9dcf5"],
		[1, "#eaf5fb"],
	]) +
		gradient("c", [
			[0, "#ffffff"],
			[1, "#ffffff", 0.35],
		]),
	`${fill("sky")}${cloud(1240, 150, 1.7, 0.85)}${cloud(150, 470, 1.25, 0.7)}${cloud(860, 640, 2.1, 0.75)}${cloud(1560, 760, 1.4, 0.7)}${cloud(-120, 860, 2.3, 0.8)}`,
);
console.log("wallpapers written");
