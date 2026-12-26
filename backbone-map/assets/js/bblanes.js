'use strict';

/* Separa em faixas lado a lado as rotas que passam pelo mesmo lugar. Só muda o desenho: o traçado salvo fica igual. */
(function () {
	const MAX_ZOOM = 15;   // acima disso a conta usa este zoom, com as medidas proporcionais
	const NEAR = 5;        // pixels: mais perto que isso é o mesmo caminho
	const SHARED = 30;     // pixels: trecho comum mínimo, para um cruzamento não contar
	const PARALLEL = 0.85; // cosseno mínimo entre os sentidos
	const SPACE = 3;       // pixels livres entre as faixas
	const TOTAL = 42;      // largura máxima do conjunto
	// Acima destes limites refaz com menos detalhe e, na terceira vez, desiste: melhor juntar que travar a página.
	const MATCHES = 600000, VISITS = 6000000, TRIES = 3;

	const unitVector = (x, y) => { const size = Math.hypot(x, y); return size ? {x: x / size, y: y / size} : {x: 0, y: 0}; };
	const dot = (a, b) => a.x * b.x + a.y * b.y;

	/* Pontos a cada "step", mantendo os vértices. Cada um guarda os sentidos de chegada e saída e a perpendicular. */
	const sample = (parts, step, tolerance) => {
		const list = [];
		parts.forEach((points, part) => {
			const line = L.LineUtil.simplify(points, tolerance), first = list.length;
			line.forEach((point, i) => {
				const last = line[i - 1];
				const pieces = last ? Math.max(1, Math.ceil(Math.hypot(point.x - last.x, point.y - last.y) / step)) : 1;
				for (let k = 1; k <= pieces; k++) {
					const f = k / pieces;
					list.push(last ? {x: last.x + (point.x - last.x) * f, y: last.y + (point.y - last.y) * f, part} : {x: point.x, y: point.y, part});
				}
			});
			for (let i = first; i < list.length; i++) {
				const s = list[i], next = list[i + 1];
				s.in = i > first ? list[i - 1].out : null;
				s.out = next ? unitVector(next.x - s.x, next.y - s.y) : s.in;
				s.in = s.in || s.out || {x: 0, y: 0};
				s.out = s.out || s.in;
				s.d = i > first ? list[i - 1].d + Math.hypot(s.x - list[i - 1].x, s.y - list[i - 1].y) : 0;
				const way = unitVector(s.in.x + s.out.x, s.in.y + s.out.y);
				s.normal = {x: -way.y, y: way.x};
			}
		});
		return list;
	};

	/* routes: [{id, width, parts: [[{x, y}]]}], "unit" = tamanho de um pixel da tela. Devolve id -> partes, ou null se passar do limite. */
	const arrange = (routes, unit, tolerance = 0.5 * unit) => {
		let length = 0;
		for (const {parts} of routes) for (const part of parts) for (let i = 1; i < part.length; i++) length += Math.hypot(part[i].x - part[i - 1].x, part[i].y - part[i - 1].y);
		const step = Math.max(8, length / 200000), size = step * 2, near = NEAR * unit;
		const samples = routes.map((route) => sample(route.parts, step, tolerance));
		const cell = (x, y) => Math.floor(x / size) * 0x200000 + Math.floor(y / size);

		const grid = new Map();
		samples.forEach((list, r) => {
			for (let i = 1; i < list.length; i++) {
				if (list[i].part !== list[i - 1].part) continue;
				const key = cell((list[i].x + list[i - 1].x) / 2, (list[i].y + list[i - 1].y) / 2);
				grid.has(key) ? grid.get(key).push([r, i - 1]) : grid.set(key, [[r, i - 1]]);
			}
		});

		/* Ponto mais próximo de cada outra rota paralela em volta de "s". */
		let visits = 0;
		const around = (r, s) => {
			let found = null;
			for (let cx = -1; cx <= 1; cx++) for (let cy = -1; cy <= 1; cy++) {
				const pieces = grid.get(cell(s.x + cx * size, s.y + cy * size)) || [];
				visits += pieces.length;
				if (visits > VISITS) return null;
				for (const [other, i] of pieces) {
					if (other === r) continue;
					const a = samples[other][i], b = samples[other][i + 1], dx = b.x - a.x, dy = b.y - a.y, square = dx * dx + dy * dy;
					if (!square) continue;
					const t = Math.max(0, Math.min(1, ((s.x - a.x) * dx + (s.y - a.y) * dy) / square)), x = a.x + dx * t, y = a.y + dy * t;
					const gap = Math.hypot(s.x - x, s.y - y);
					if (gap > near || gap >= (found?.get(other)?.gap ?? Infinity)) continue;
					const before = dot(s.in, a.out), after = dot(s.out, a.out), way = Math.abs(before) > Math.abs(after) ? before : after;
					if (Math.abs(way) < PARALLEL) continue;
					(found = found || new Map()).set(other, {gap, x, y, way: Math.sign(way),
						normal: unitVector(a.normal.x * (1 - t) + b.normal.x * t, a.normal.y * (1 - t) + b.normal.y * t)});
				}
			}
			return found;
		};

		// Trechos em comum: une falhas pequenas e descarta os curtos.
		const runs = [], members = samples.map(() => new Map());
		let compared = 0;
		for (const [r, list] of samples.entries()) {
			const hits = new Map();
			for (const [i, s] of list.entries()) {
				const found = around(r, s);
				if (visits > VISITS) return null;
				if (!found) continue;
				compared += found.size;
				if (compared > MATCHES) return null;
				for (const [other, hit] of found) {
					hits.has(other) || hits.set(other, []);
					hits.get(other).push([i, hit]);
				}
			}
			for (const [other, found] of hits) {
				for (let from = 0, to; from < found.length; from = to + 1) {
					to = from;
					while (to + 1 < found.length && found[to + 1][0] - found[to][0] <= 3 && list[found[to + 1][0]].part === list[found[to][0]].part) to++;
					const start = found[from][0], end = found[to][0];
					if (list[end].d - list[start].d < SHARED * unit) continue;
					const run = {r, other, start, end, first: found[from][1], last: found[to][1], way: 0};
					for (let k = from, i = start; i <= end; i++) {
						let hit = null;
						if (found[k][0] === i) { hit = found[k++][1]; run.way += hit.way; }
						else {
							const side = found[k][1].way;
							hit = {x: list[i].x, y: list[i].y, normal: {x: list[i].normal.x * side, y: list[i].normal.y * side}};
						}
						members[r].has(i) || members[r].set(i, new Map());
						members[r].get(i).set(other, hit);
					}
					runs.push(run);
				}
			}
		}
		if (!runs.length) return new Map();

		// Sentido comum entre rotas desenhadas em sentidos contrários, começando pelas que mais andam juntas.
		const parent = routes.map((_, r) => r), flip = routes.map(() => 1);
		const root = (r) => {
			let sign = 1;
			while (parent[r] !== r) { sign *= flip[r]; r = parent[r]; }
			return [r, sign];
		};
		for (const run of [...runs].sort((a, b) => Math.abs(b.way) - Math.abs(a.way))) {
			const [a, signA] = root(run.r), [b, signB] = root(run.other);
			if (a !== b) { parent[a] = b; flip[a] = signA * signB * (run.way < 0 ? -1 : 1); }
		}
		const sense = routes.map((_, r) => root(r)[1]);

		// Quem sai para um lado fica na faixa desse lado, para as linhas não se cruzarem na separação.
		const score = routes.map(() => 0);
		for (const {r, other, start, end, first, last} of runs) {
			for (const [i, hit] of [[start - 3, first], [end + 3, last]]) {
				const s = samples[r][i];
				if (!s || s.part !== samples[r][start].part) continue;
				const side = ((s.x - hit.x) * hit.normal.x + (s.y - hit.y) * hit.normal.y) * sense[other];
				if (Math.abs(side) < near) continue;
				score[r] += Math.sign(side);
				score[other] -= Math.sign(side);
			}
		}
		const rank = [];
		routes.map((_, r) => r).sort((a, b) => score[a] - score[b] || a - b).forEach((r, place) => { rank[r] = place; });

		const result = new Map();
		samples.forEach((list, r) => {
			if (!members[r].size) return;
			const moves = list.map((s, i) => {
				const others = members[r].get(i);
				if (!others) return {x: 0, y: 0};
				const all = [r, ...others.keys()].sort((a, b) => rank[a] - rank[b]), guide = all[0];
				const base = guide === r ? s : others.get(guide);
				const lane = Math.min(Math.max(...all.map((o) => routes[o].width)) + SPACE, TOTAL / all.length) * unit;
				const offset = (all.indexOf(r) - (all.length - 1) / 2) * lane * sense[guide];
				return {x: base.x + base.normal.x * offset - s.x, y: base.y + base.normal.y * offset - s.y};
			});
			// Média com os vizinhos: a linha entra e sai da faixa aos poucos.
			const points = routes[r].parts.map(() => []);
			list.forEach((s, i) => {
				let x = 0, y = 0, count = 0;
				for (let k = i - 1; k <= i + 1; k++) if (list[k]?.part === s.part) { x += moves[k].x; y += moves[k].y; count++; }
				points[s.part].push({x: s.x + x / count, y: s.y + y / count, others: members[r].has(i) ? [...members[r].get(i).keys()].map((o) => routes[o].id) : []});
			});
			result.set(routes[r].id, points);
		});
		return result;
	};

	class RouteLanes {
		constructor(map) {
			this.map = map;
			this.cache = new Map();
			this.routes = [];
		}

		/* routes: [{id, width, geom}] */
		set(routes) {
			this.routes = routes;
			this.cache.clear();
		}

		/* id -> partes com latlng e quem mais passa em cada ponto, só das rotas que dividem algum trecho. */
		get() {
			if (this.routes.length < 2) return new Map();
			const zoom = this.map.getZoom();
			if (!this.cache.has(zoom)) {
				let result = null;
				for (let i = 0; !result && i < TRIES; i++) {
					const base = Math.max(0, Math.min(zoom, MAX_ZOOM) - i), unit = 2 ** (base - zoom);
					result = arrange(this.routes.map(({id, width, geom}) =>
						({id, width, parts: geom.map((part) => part.map((point) => this.map.project(point, base)))})), unit, 0.5 * unit * 2 ** i);
					for (const parts of result?.values() || []) for (const part of parts) for (const point of part) point.latlng = this.map.unproject(L.point(point.x, point.y), base);
				}
				this.cache.set(zoom, result || new Map());
			}
			return this.cache.get(zoom);
		}

		/* Todas as rotas que passam no ponto clicado da rota "id", ela primeiro. */
		at(id, latlng) {
			const pixel = (point) => this.map.latLngToLayerPoint(point), target = pixel(latlng);
			let best = null, gap = Infinity;
			for (const part of this.get().get(id) || []) {
				for (let i = 1; i < part.length; i++) {
					const a = part[i - 1], b = part[i];
					const distance = L.LineUtil.pointToSegmentDistance(target, pixel(a.latlng), pixel(b.latlng));
					if (distance < gap) { gap = distance; best = a.others.length > b.others.length ? a : b; }
				}
			}
			return [id, ...(best?.others || [])];
		}
	}

	RouteLanes.arrange = arrange;
	window.RouteLanes = RouteLanes;
})();
