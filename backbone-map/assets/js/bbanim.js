'use strict';

/* Animação das rotas: um canvas por cima do mapa, redesenhado só enquanto há algo se movendo. */
(function () {
	const DEFAULTS = {up: 'dots', speed: 'normal', dir: 'ab', size: 2, color: '#ffffff', down: 'blink', down_speed: 'normal', unlinked: false};
	const SPEED = {slow: 20, normal: 45, fast: 100};
	// Ciclos por segundo. Fica abaixo de 3 para não incomodar quem é sensível a luz piscando.
	const RATE = {slow: 0.5, normal: 1, fast: 1.8};
	const FRAME = 1000 / 30;

	/* Recorta o segmento na área visível (Liang-Barsky); devolve as frações de início e fim. */
	const clip = (x1, y1, x2, y2, w, h, pad) => {
		let from = 0, to = 1;
		const dx = x2 - x1, dy = y2 - y1;
		for (const [p, q] of [[-dx, x1 + pad], [dx, w + pad - x1], [-dy, y1 + pad], [dy, h + pad - y1]]) {
			if (p === 0) { if (q < 0) return null; }
			else if (p < 0) from = Math.max(from, q / p);
			else to = Math.min(to, q / p);
		}
		return from < to ? [from, to] : null;
	};

	/* Pontos na tela -> trechos visíveis, cada um com a distância desde o começo da rota. */
	const trace = (parts, w, h) => {
		const runs = [];
		let distance = 0;
		for (const part of parts) {
			let run = null, last = part[0];
			for (let i = 1; i < part.length; i++) {
				const point = part[i], length = Math.hypot(point.x - last.x, point.y - last.y);
				if (length < 2 && i < part.length - 1) continue;
				if (length > 0) {
					const cut = clip(last.x, last.y, point.x, point.y, w, h, 30);
					if (cut) {
						const at = (f) => ({x: last.x + (point.x - last.x) * f, y: last.y + (point.y - last.y) * f, d: distance + length * f});
						if (!run || cut[0] > 0) runs.push(run = [at(cut[0])]);
						run.push(at(cut[1]));
						if (cut[1] < 1) run = null;
					}
					else run = null;
				}
				distance += length;
				last = point;
			}
		}
		return {runs, length: distance};
	};

	const stroke = (ctx, runs, width, color, alpha) => {
		ctx.globalAlpha = alpha;
		ctx.strokeStyle = color;
		ctx.lineWidth = width;
		ctx.beginPath();
		for (const run of runs) run.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
		ctx.stroke();
	};

	/* Chama draw(x, y, ângulo) a cada "gap" pixels, deslocado por "phase". */
	const along = (runs, gap, phase, draw) => {
		for (const run of runs) {
			for (let i = 1; i < run.length; i++) {
				const a = run[i - 1], b = run[i], length = b.d - a.d;
				if (length <= 0) continue;
				for (let d = Math.ceil((a.d - phase) / gap) * gap + phase; d < b.d; d += gap) {
					const f = (d - a.d) / length;
					draw(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, Math.atan2(b.y - a.y, b.x - a.x));
				}
			}
		}
	};

	/* O mesmo caminho deslocado para a direita de quem segue o desenho (negativo = esquerda). Fica guardado até a próxima projeção. */
	const beside = (path, offset) => {
		path.sides = path.sides || new Map();
		if (!path.sides.has(offset)) path.sides.set(offset, path.runs.map((run) => run.map((p, i) => {
			const a = run[Math.max(0, i - 1)], b = run[Math.min(run.length - 1, i + 1)], size = Math.hypot(b.x - a.x, b.y - a.y) || 1;
			return {x: p.x - (b.y - a.y) / size * offset, y: p.y + (b.x - a.x) / size * offset, d: p.d};
		})));
		return path.sides.get(offset);
	};

	const dashes = (ctx, runs, phase, width, color, size) => {
		const dash = 8 + size * 4;
		ctx.lineCap = 'butt';
		ctx.setLineDash([dash, dash]);
		for (const run of runs) {
			ctx.lineDashOffset = run[0].d - phase;
			stroke(ctx, [run], width, color, 0.9);
		}
		ctx.setLineDash([]);
		ctx.lineCap = 'round';
	};

	const middle = (path, w, h) => {
		const find = (target) => {
			for (const run of path.runs) {
				for (let i = 1; i < run.length; i++) {
					const a = run[i - 1], b = run[i];
					if (target >= a.d && target <= b.d && b.d > a.d) {
						const f = (target - a.d) / (b.d - a.d), x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f;
						if (x >= 0 && y >= 0 && x <= w && y <= h) return {x, y};
					}
				}
			}
			return null;
		};
		const run = path.runs.reduce((best, r) => !best || r[r.length - 1].d - r[0].d > best[best.length - 1].d - best[0].d ? r : best, null);
		return find(path.length / 2) || (run && find((run[0].d + run[run.length - 1].d) / 2));
	};

	/* route: {path, width, color, down, cfg, phase, cycle, w, h, tight}. "tight" = há outra rota colada ao lado. */
	const paint = (ctx, route) => {
		const {path, width, color, cfg} = route, runs = path.runs;
		if (!runs.length) return;
		ctx.save();
		ctx.lineCap = ctx.lineJoin = 'round';
		const wave = (1 - Math.cos(route.cycle * 2 * Math.PI)) / 2;

		if (route.down) {
			if (cfg.down === 'blink') stroke(ctx, runs, width + 1, color, wave);
			else if (cfg.down === 'pulse') {
				const step = route.cycle % 1;
				stroke(ctx, runs, width + step * (8 + cfg.size * 5), color, 0.6 * (1 - step));
				stroke(ctx, runs, width, color, 1);
			}
			else if (cfg.down === 'dash') dashes(ctx, runs, route.phase, Math.max(2, width * 0.6), '#ffffff', cfg.size);
			else if (cfg.down === 'rings') {
				const at = middle(path, route.w, route.h);
				if (at) {
					ctx.strokeStyle = ctx.fillStyle = color;
					ctx.lineWidth = 3;
					for (const shift of [0, 0.5]) {
						const step = (route.cycle / 2 + shift) % 1;
						ctx.globalAlpha = 1 - step;
						ctx.beginPath();
						ctx.arc(at.x, at.y, 5 + step * (16 + cfg.size * 8), 0, 7);
						ctx.stroke();
					}
					ctx.globalAlpha = 1;
					ctx.beginPath();
					ctx.arc(at.x, at.y, 6 + cfg.size, 0, 7);
					ctx.fill();
					ctx.strokeStyle = '#fff';
					ctx.lineWidth = 2;
					ctx.beginPath();
					ctx.moveTo(at.x - 3, at.y - 3); ctx.lineTo(at.x + 3, at.y + 3);
					ctx.moveTo(at.x + 3, at.y - 3); ctx.lineTo(at.x - 3, at.y + 3);
					ctx.stroke();
				}
			}
			ctx.restore();
			return;
		}

		const both = cfg.dir === 'both', ways = both ? [1, -1] : [cfg.dir === 'ba' ? -1 : 1];
		if (cfg.up === 'glow') stroke(ctx, runs, width + 3 + cfg.size * 4, color, 0.1 + wave * 0.4);
		else if (cfg.up === 'dash' && both) {
			// Duas pistas, uma para cada sentido, sobre a rota um pouco mais larga.
			const total = route.tight ? width + 1 : Math.max(6, width + 2 + cfg.size * 1.5);
			stroke(ctx, runs, total, color, 1);
			for (const way of ways) dashes(ctx, beside(path, way * total / 4), route.phase * way, Math.max(1.5, total / 2 - 1.5), cfg.color, cfg.size);
		}
		else if (cfg.up === 'dash') dashes(ctx, runs, route.phase * ways[0], Math.max(1.5, width * 0.5), cfg.color, cfg.size);
		else for (const way of ways) {
			const gap = 50 + cfg.size * 10, phase = route.phase * way + (way < 0 ? gap / 2 : 0);
			const track = both ? beside(path, way * (route.tight ? 1 : width / 2 + cfg.size)) : runs;
			ctx.fillStyle = cfg.color;
			ctx.strokeStyle = color;
			ctx.lineWidth = 1.5;
			if (cfg.up === 'dots') {
				const radius = Math.max(width / 2, 1.5) + cfg.size * 0.8;
				along(track, gap, phase, (x, y) => {
					ctx.globalAlpha = 0.35;
					ctx.beginPath(); ctx.arc(x, y, radius * 1.9, 0, 7); ctx.fill();
					ctx.globalAlpha = 1;
					ctx.beginPath(); ctx.arc(x, y, radius, 0, 7); ctx.fill(); ctx.stroke();
				});
			}
			else if (cfg.up === 'arrows') {
				const s = width / 2 + 2 + cfg.size * 1.5;
				along(track, gap, phase, (x, y, angle) => {
					ctx.save();
					ctx.translate(x, y);
					ctx.rotate(way < 0 ? angle + Math.PI : angle);
					ctx.beginPath();
					ctx.moveTo(s, 0); ctx.lineTo(-s * 0.8, -s * 0.9); ctx.lineTo(-s * 0.3, 0); ctx.lineTo(-s * 0.8, s * 0.9);
					ctx.closePath();
					ctx.fill(); ctx.stroke();
					ctx.restore();
				});
			}
		}
		ctx.restore();
	};

	const advance = (route, seconds) => {
		const {cfg} = route;
		const name = route.down ? cfg.down_speed : cfg.speed;
		// "Conforme o tráfego": parada quase total sem uso, bem rápida perto de 100%.
		route.phase += seconds * (name === 'traffic' ? 8 + Math.min(100, route.util || 0) * 1.4 : SPEED[name] || SPEED.normal);
		route.cycle += seconds * (name === 'traffic' ? 0.3 + Math.min(100, route.util || 0) * 0.015 : RATE[name] || RATE.normal) * (route.down ? 1 : 0.6);
	};

	const fitCanvas = (canvas, w, h) => {
		const ratio = Math.min(2, window.devicePixelRatio || 1);
		if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
			canvas.width = Math.round(w * ratio);
			canvas.height = Math.round(h * ratio);
			canvas.style.width = w + 'px';
			canvas.style.height = h + 'px';
		}
		const ctx = canvas.getContext('2d');
		ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
		ctx.clearRect(0, 0, w, h);
		return ctx;
	};

	class RouteAnimation {
		constructor(map) {
			this.map = map;
			this.routes = new Map();
			this.enabled = true;
			const pane = map.createPane('bbanim');
			pane.style.zIndex = 450;
			pane.style.pointerEvents = 'none';
			this.canvas = L.DomUtil.create('canvas', 'leaflet-zoom-hide', pane);
			map.on('zoomstart', () => { this.zooming = true; this.canvas.style.visibility = 'hidden'; });
			map.on('zoomend', () => { this.zooming = false; this.canvas.style.visibility = ''; this.project(); });
			map.on('move resize viewreset', () => this.zooming || this.project());
			document.addEventListener('visibilitychange', () => this.start());
		}

		/* routes: [{id, geom, width, color, down, util, cfg}] */
		set(routes) {
			const old = this.routes;
			this.routes = new Map(routes.map((route) => {
				const same = old.get(route.id);
				return [route.id, {...route, phase: same?.phase || 0, cycle: same?.cycle || 0}];
			}));
			this.project();
		}

		project() {
			const size = this.map.getSize();
			for (const route of this.routes.values()) {
				route.path = trace(route.geom.map((part) => part.map((point) => this.map.latLngToContainerPoint(point))), size.x, size.y);
				route.w = size.x;
				route.h = size.y;
			}
			this.draw();
			this.start();
		}

		draw() {
			const size = this.map.getSize();
			L.DomUtil.setPosition(this.canvas, this.map.containerPointToLayerPoint([0, 0]));
			const ctx = fitCanvas(this.canvas, size.x, size.y);
			if (this.enabled) for (const route of this.routes.values()) paint(ctx, route);
		}

		start() {
			const wanted = this.enabled && !document.hidden && this.routes.size > 0;
			if (!wanted || this.timer) return;
			let last = performance.now();
			const tick = (now) => {
				if (!this.enabled || document.hidden || !this.routes.size) { this.timer = null; this.draw(); return; }
				this.timer = requestAnimationFrame(tick);
				if (now - last < FRAME - 2) return;
				const seconds = Math.min(0.1, (now - last) / 1000);
				last = now;
				for (const route of this.routes.values()) advance(route, seconds);
				if (!this.zooming) this.draw();
			};
			this.timer = requestAnimationFrame(tick);
		}

		/* Desenha a prévia num canvas pequeno enquanto ele estiver na página. */
		static preview(canvas, get, w = 280, h = 46) {
			const points = Array.from({length: 40}, (_, i) => ({x: 10 + i * (w - 20) / 39, y: h / 2 + Math.sin(i / 6.2) * h * 0.24}));
			const route = {path: trace([points], w, h), phase: 0, cycle: 0, w, h};
			let last = performance.now();
			const tick = (now) => {
				if (!canvas.isConnected) return;
				requestAnimationFrame(tick);
				if (now - last < FRAME - 2) return;
				Object.assign(route, get());
				advance(route, Math.min(0.1, (now - last) / 1000));
				last = now;
				const ctx = fitCanvas(canvas, w, h);
				ctx.lineCap = 'round';
				const faint = route.down && route.cfg.down === 'blink';
				if (route.down && ['none', 'rings'].includes(route.cfg.down)) ctx.setLineDash([10, 8]);
				stroke(ctx, route.path.runs, route.width, route.color, faint ? 0.25 : 1);
				ctx.setLineDash([]);
				paint(ctx, route);
			};
			requestAnimationFrame(tick);
		}
	}

	RouteAnimation.DEFAULTS = DEFAULTS;
	window.RouteAnimation = RouteAnimation;
})();
