'use strict';

/* Gráfico de download e upload do painel da rota: duas áreas em gradiente na mesma escala. */
(function () {
	const W = 336, H = 158, TOP = 14, BOTTOM = 20, PLOT = H - TOP - BOTTOM;
	const SERIES = [['in', 'Download', '↓'], ['out', 'Upload', '↑']];
	const RANGES = {1: {label: '1 h', title: 'Última hora'}, 6: {label: '6 h', title: 'Últimas 6 horas'}, 24: {label: '24 h', title: 'Últimas 24 horas'}, 168: {label: '7 dias', title: 'Últimos 7 dias'}};

	const html = (tag, cls, ...children) => {
		const node = document.createElement(tag);
		if (cls) node.className = cls;
		node.append(...children);
		return node;
	};
	const svg = (tag, props = {}, ...children) => {
		const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
		for (const [key, value] of Object.entries(props)) node.setAttribute(key, value);
		node.append(...children);
		return node;
	};
	const bps = (value) => {
		const units = ['bps', 'Kbps', 'Mbps', 'Gbps', 'Tbps'];
		let i = 0;
		while (value >= 999.5 && i < units.length - 1) { value /= 1000; i++; }
		return `${i && value < 99.95 ? +value.toFixed(value < 9.995 ? 2 : 1) : Math.round(value)} ${units[i]}`;
	};
	// Topo da escala em número redondo, com o meio também redondo.
	const roundTop = (value) => {
		const base = 10 ** Math.floor(Math.log10(Math.max(value, 1000)));
		return [1, 2, 4, 6, 8, 10].find((n) => n * base >= value) * base;
	};
	const clock = (time, options) => new Date(time * 1000).toLocaleString('pt-BR', options);

	class TrafficChart {
		constructor(load) {
			this.load = load;
			this.hours = 6;
			try { if (RANGES[localStorage.getItem('bbmap.range')]) this.hours = +localStorage.getItem('bbmap.range'); } catch (e) { /* sem armazenamento */ }
			this.tiles = {};
			const tiles = html('div', 'bb-flow-tiles', ...SERIES.map(([role, name, arrow]) => {
				const now = html('b', '', '–'), more = html('small', '');
				this.tiles[role] = {now, more};
				return html('div', 'bb-flow-' + role, html('span', '', html('i', ''), `${arrow} ${name}`), now, more);
			}));
			this.svg = svg('svg', {viewBox: `0 0 ${W} ${H}`, role: 'img', tabindex: 0});
			this.tip = html('div', 'bb-flow-tip');
			this.tip.hidden = true;
			this.note = html('div', 'bb-flow-note bb-muted');
			const ranges = BbUi.choices({label: 'Período do gráfico', kind: 'segments', options: RANGES, value: String(this.hours), onchange: (hours) => {
				this.hours = +hours;
				try { localStorage.setItem('bbmap.range', hours); } catch (e) { /* sem armazenamento */ }
				this.refresh(true);
			}});
			this.node = html('div', 'bb-flow', tiles, html('div', 'bb-flow-plot', this.svg, this.tip, this.note), ranges);
			this.svg.addEventListener('pointermove', (e) => {
				const box = this.svg.getBoundingClientRect();
				this.point((e.clientX - box.left) / box.width);
			});
			this.svg.addEventListener('pointerleave', () => this.point(null));
			this.svg.addEventListener('blur', () => this.point(null));
			this.svg.addEventListener('keydown', (e) => {
				const step = {ArrowLeft: -1, ArrowRight: 1}[e.key];
				if (!step || !this.times?.length) return;
				e.preventDefault();
				const at = this.at === null ? this.times.length - 1 : this.nearest(this.at) + step;
				this.point(this.x(this.times[Math.max(0, Math.min(this.times.length - 1, at))]) / W);
			});
			this.at = null;
		}

		/* Mostra a porta. Chamado de novo a cada atualização do estado, sem piscar. */
		show(ids, now) {
			const key = `${ids.in || ''}/${ids.out || ''}`, changed = key !== this.key;
			this.key = key;
			this.ids = ids;
			for (const [role] of SERIES) this.tiles[role].now.textContent = now[role] || '–';
			this.refresh(changed);
			return this.node;
		}

		async refresh(changed) {
			if (!changed && Date.now() - this.asked < (this.hours > 24 ? 300000 : 25000)) return;
			this.asked = Date.now();
			const turn = this.turn = (this.turn || 0) + 1;
			if (changed) { this.data = null; this.draw('Carregando…'); }
			try {
				const data = await this.load({...Object.fromEntries(Object.entries(this.ids).filter(([, id]) => id)), hours: this.hours});
				if (turn !== this.turn) return;
				this.data = data;
				this.draw(data.in.length || data.out.length ? '' : 'Sem histórico neste período.');
			}
			catch (e) {
				// Um erro passageiro não apaga o gráfico que já está na tela.
				if (turn === this.turn && !this.data) this.draw(e.message);
			}
		}

		x(time) { return (time - this.data.from) / (this.data.to - this.data.from) * W; }
		y(value) { return TOP + PLOT * (1 - value / this.top); }

		nearest(at) {
			const time = this.data.from + at * (this.data.to - this.data.from);
			let best = 0;
			this.times.forEach((t, i) => { if (Math.abs(t - time) < Math.abs(this.times[best] - time)) best = i; });
			return best;
		}

		/* Separa onde faltou coleta, para não ligar os pontos por cima do buraco. */
		pieces(points) {
			const gaps = points.slice(1).map((p, i) => p[0] - points[i][0]).sort((a, b) => a - b);
			const limit = 3 * (gaps[gaps.length >> 1] || 0), pieces = [];
			points.forEach((p, i) => { if (!i || p[0] - points[i - 1][0] > limit) pieces.push([p]); else pieces[pieces.length - 1].push(p); });
			return pieces;
		}

		draw(note) {
			this.svg.replaceChildren();
			this.note.textContent = note;
			this.times = [];
			for (const [role] of SERIES) this.tiles[role].more.textContent = '\u00a0\n\u00a0';
			if (note) { this.svg.setAttribute('aria-label', note); this.point(null); return; }
			const {data} = this;
			this.top = roundTop(Math.max(...SERIES.flatMap(([role]) => data[role].map((p) => p[1])), 0));
			this.times = [...new Set(SERIES.flatMap(([role]) => data[role].map((p) => p[0])))].sort((a, b) => a - b);

			const defs = svg('defs');
			this.svg.append(defs);
			for (const value of [0, this.top / 2, this.top]) {
				this.svg.append(svg('line', {class: 'bb-flow-grid', x1: 0, x2: W, y1: this.y(value), y2: this.y(value)}));
			}
			const said = [];
			for (const [role, name] of SERIES) {
				const points = data[role];
				if (!points.length) continue;
				defs.append(svg('linearGradient', {id: 'bb-flow-' + role, class: 'bb-flow-' + role, x1: 0, x2: 0, y1: 0, y2: 1},
					svg('stop', {offset: 0, 'stop-opacity': .5}), svg('stop', {offset: 1, 'stop-opacity': .03})));
				const group = svg('g', {class: 'bb-flow-' + role});
				for (const piece of this.pieces(points)) {
					const line = piece.map((p) => `${this.x(p[0]).toFixed(1)},${this.y(p[1]).toFixed(1)}`).join('L');
					if (piece.length === 1) { group.append(svg('circle', {cx: this.x(piece[0][0]), cy: this.y(piece[0][1]), r: 2})); continue; }
					const end = piece[piece.length - 1];
					group.append(svg('path', {class: 'bb-flow-area', fill: `url(#bb-flow-${role})`, d: `M${line}L${this.x(end[0]).toFixed(1)},${this.y(0)}L${this.x(piece[0][0]).toFixed(1)},${this.y(0)}Z`}),
						svg('path', {class: 'bb-flow-line', d: 'M' + line}));
				}
				this.svg.append(group);
				const mean = points.reduce((sum, p) => sum + p[1], 0) / points.length, peak = Math.max(...points.map((p) => p[2]));
				this.tiles[role].more.textContent = `média ${bps(mean)}\npico ${bps(peak)}`;
				said.push(`${name}: média ${bps(mean)}, pico ${bps(peak)}`);
			}
			for (const value of [this.top / 2, this.top]) this.svg.append(svg('text', {class: 'bb-flow-axis', x: 0, y: this.y(value) - 3}, bps(value)));
			const format = this.hours > 24 ? {day: '2-digit', month: '2-digit'} : {hour: '2-digit', minute: '2-digit'};
			[0, 1 / 3, 2 / 3, 1].forEach((part, i) => this.svg.append(svg('text', {class: 'bb-flow-axis', x: part * W, y: H - 5,
				'text-anchor': ['start', 'middle', 'middle', 'end'][i]}, clock(data.from + part * (data.to - data.from), format))));
			this.svg.setAttribute('aria-label', `Tráfego, ${RANGES[this.hours].title.toLowerCase()}. ${said.join('. ')}`);
			this.mark = svg('g');
			this.svg.append(this.mark);
			this.point(this.at);
		}

		/* Linha e valores na posição do mouse (0 a 1), ou nada. */
		point(at) {
			this.at = at;
			this.mark?.replaceChildren();
			this.tip.hidden = at === null || !this.times?.length;
			if (this.tip.hidden) return;
			const time = this.times[this.nearest(at)], x = this.x(time);
			this.mark.append(svg('line', {class: 'bb-flow-cross', x1: x, x2: x, y1: TOP, y2: this.y(0)}));
			const rows = [];
			// Entrada e saída podem ser coletadas com alguns segundos de diferença.
			const near = (this.data.to - this.data.from) / 60;
			for (const [role, name] of SERIES) {
				const p = this.data[role].reduce((best, q) => !best || Math.abs(q[0] - time) < Math.abs(best[0] - time) ? q : best, null);
				if (!p || Math.abs(p[0] - time) > near) continue;
				this.mark.append(svg('circle', {class: 'bb-flow-dot bb-flow-' + role, cx: x, cy: this.y(p[1]), r: 4}));
				rows.push(html('div', 'bb-flow-' + role, html('i', ''), html('span', '', name), html('b', '', bps(p[1]))));
			}
			this.tip.replaceChildren(html('div', 'bb-muted', clock(time, {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'})), ...rows);
			const left = x / W * 100;
			this.tip.style.left = left > 50 ? 'auto' : `calc(${left}% + 10px)`;
			this.tip.style.right = left > 50 ? `calc(${100 - left}% + 10px)` : 'auto';
		}
	}

	window.TrafficChart = TrafficChart;
})();
