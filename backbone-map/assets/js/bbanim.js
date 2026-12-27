'use strict';

/* Animação das rotas: um canvas por cima do mapa, redesenhado só enquanto há algo se movendo. */
(function () {
	const DEFAULTS = {up: 'dots', speed: 'normal', dir: 'ab', size: 2, color: '#ffffff', down: 'blink', down_speed: 'normal', unlinked: false};
	const SPEED = {slow: 20, normal: 45, fast: 100};
	// Ciclos por segundo. Fica abaixo de 3 para não incomodar quem é sensível a luz piscando.
	const RATE = {slow: 0.5, normal: 1, fast: 1.8};
	const FRAME = 1000 / 60;
	const LAG = 28; // milissegundos entre quadros: acima disso, em média, usa o desenho leve a 30 por segundo
	const EDGE = 'rgba(20, 32, 43, .75)';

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

	/* Pedaço da rota entre duas distâncias, acrescentado ao caminho aberto em "ctx". */
	const slice = (ctx, run, from, to, start) => {
		let i = start;
		while (i < run.length - 1 && run[i].d <= from) i++;
		const at = (d) => {
			const a = run[i - 1], b = run[i], f = b.d > a.d ? (d - a.d) / (b.d - a.d) : 0;
			return [a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f];
		};
		ctx.moveTo(...at(from));
		const first = i;
		while (i < run.length - 1 && run[i].d < to) { ctx.lineTo(run[i].x, run[i].y); i++; }
		ctx.lineTo(...at(to));
		return first;
	};

	/* Feixes que correm pela rota: a ponta forte vai na frente e a cauda some atrás, então o sentido aparece até num print. */
	const beams = (ctx, runs, phase, way, width, color, size, gap, layers) => {
		const long = Math.min(gap * 0.6, 26 + size * 10);
		ctx.lineCap = 'butt';
		ctx.strokeStyle = color;
		ctx.lineWidth = width;
		// Camadas com a mesma ponta e cada vez mais curtas: somadas, formam o degradê. Só os pedaços acesos são desenhados.
		for (let layer = 0; layer < layers; layer++) {
			const piece = long * (1 - layer / layers);
			ctx.globalAlpha = (0.2 + layer * 0.12) * (layers < 5 ? 1.8 : 1);
			ctx.beginPath();
			for (const run of runs) {
				const begin = run[0].d, end = run[run.length - 1].d;
				let index = 1;
				for (let head = Math.ceil((begin - long - phase) / gap) * gap + phase; head < end + long; head += gap) {
					const from = Math.max(begin, way > 0 ? head - piece : head), to = Math.min(end, way > 0 ? head : head + piece);
					if (from < to) index = slice(ctx, run, from, to, index);
				}
			}
			ctx.stroke();
		}
		ctx.lineCap = 'round';
		ctx.globalAlpha = 1;
		// Ponta clara com a borda da cor escolhida.
		ctx.fillStyle = color;
		ctx.beginPath();
		along(runs, gap, phase, (x, y) => { ctx.moveTo(x, y); ctx.arc(x, y, width / 2 + 1.2, 0, 7); });
		ctx.fill();
		ctx.fillStyle = '#ffffff';
		ctx.beginPath();
		along(runs, gap, phase, (x, y) => { ctx.moveTo(x, y); ctx.arc(x, y, width / 4 + 0.4, 0, 7); });
		ctx.fill();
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

	/* route: {path, width, color, down, cfg, phase, cycle, w, h} */
	const paint = (ctx, route, light = false) => {
		const {path, width, color, cfg} = route, runs = path.runs;
		if (!runs.length) return;
		ctx.save();
		ctx.lineCap = ctx.lineJoin = 'round';
		const wave = (1 - Math.cos(route.cycle * 2 * Math.PI)) / 2;

		if (route.down) {
			if (cfg.down === 'blink') {
				stroke(ctx, runs, width + 5 + cfg.size * 3, color, 0.3 * wave);
				stroke(ctx, runs, width + 1, color, wave);
			}
			else if (cfg.down === 'pulse') {
				// Duas ondas alternadas, que saem rápido e param aos poucos.
				for (const shift of [0, 0.5]) {
					const step = (route.cycle / 2 + shift) % 1;
					stroke(ctx, runs, width + (1 - (1 - step) ** 2) * (10 + cfg.size * 5), color, 0.45 * (1 - step) ** 1.5);
				}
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
						ctx.arc(at.x, at.y, 5 + (1 - (1 - step) ** 2) * (16 + cfg.size * 8), 0, 7);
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
		if (cfg.up === 'glow') {
			stroke(ctx, runs, width + 4 + cfg.size * 4, color, 0.12 + wave * 0.38);
			stroke(ctx, runs, Math.max(1, width * 0.4), '#ffffff', 0.1 + wave * 0.5);
		}
		else if (cfg.up === 'dash') {
			// Espaço de sobra entre os feixes: a cor da rota, que diz o estado, continua aparecendo.
			const gap = (both ? 110 : 70) + cfg.size * 16;
			for (const way of ways) beams(ctx, runs, route.phase * way + (way < 0 && both ? gap / 2 : 0), way, Math.max(2, width), cfg.color, cfg.size, gap, light ? 2 : 5);
		}
		else for (const way of ways) {
			const gap = 50 + cfg.size * 10, phase = route.phase * way + (way < 0 ? gap / 2 : 0);
			ctx.fillStyle = cfg.color;
			// Borda escura e fina: destaca o efeito da cor da rota e do mapa.
			ctx.strokeStyle = EDGE;
			ctx.lineWidth = 1;
			if (cfg.up === 'dots') {
				const radius = Math.max(width / 2, 1.5) + 0.6 + cfg.size * 0.7;
				along(runs, gap, phase, (x, y) => {
					for (const [far, alpha] of [[2.4, 0.16], [1.7, 0.28]]) {
						ctx.globalAlpha = alpha;
						ctx.beginPath(); ctx.arc(x, y, radius * far, 0, 7); ctx.fill();
					}
					ctx.globalAlpha = 1;
					ctx.beginPath(); ctx.arc(x, y, radius, 0, 7); ctx.fill(); ctx.stroke();
				});
			}
			else if (cfg.up === 'arrows') {
				const s = width / 2 + 3 + cfg.size * 1.5;
				along(runs, gap, phase, (x, y, angle) => {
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
			map.on('zoomend', () => { this.zooming = this.light = false; this.lag = 0; this.canvas.style.visibility = ''; this.project(); });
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
			if (this.enabled) for (const route of this.routes.values()) paint(ctx, route, this.light);
		}

		start() {
			const wanted = this.enabled && !document.hidden && this.routes.size > 0;
			if (!wanted || this.timer) return;
			let last = performance.now();
			const tick = (now) => {
				if (!this.enabled || document.hidden || !this.routes.size) { this.timer = null; this.draw(); return; }
				this.timer = requestAnimationFrame(tick);
				if (now - last < (this.light ? FRAME * 2 : FRAME) - 2) return;
				// Média, para um engasgo só não mudar o desenho.
				this.lag = (this.lag || FRAME) * 0.95 + Math.min(100, now - last) * 0.05;
				if (this.lag > LAG) this.light = true;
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
