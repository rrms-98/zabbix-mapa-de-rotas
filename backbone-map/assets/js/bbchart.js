'use strict';

/* Gráfico do painel da rota. Tráfego: duas áreas na mesma escala. Potência: RX e TX, cada uma na sua faixa. */
(function () {
	const TOP = 14, BOTTOM = 20;
	const KINDS = {
		traffic: [['in', '↓ Download', 'Download'], ['out', '↑ Upload', 'Upload']],
		light: [['in', 'Potência RX', 'RX'], ['out', 'Potência TX', 'TX']],
		charge: [['in', 'Carga da bateria', 'Carga']],
		temp: [['out', 'Temperatura', 'Temperatura']],
		amps: [['in', 'Corrente', 'Corrente']],
		volts: [['in', 'Tensão de saída', 'Saída'], ['out', 'Tensão da bateria', 'Bateria']],
		mains: [['in', 'Tensão da rede', 'Rede']],
		load: [['in', 'Uso dos retificadores', 'Uso']]
	};
	// Leituras da bateria e da fonte. "low": o que interessa é o menor valor do período, e não o maior.
	const READS = {
		charge: {title: 'Carga', unit: '%', low: true, scale: () => [0, 100]},
		temp: {title: 'Temperatura', unit: '°C', scale: (lo, hi) => around(lo, hi, 4)},
		amps: {title: 'Corrente', unit: 'A', scale: (lo, hi) => [0, roundTop(hi, 1)]},
		volts: {title: 'Tensão', unit: 'V', low: true, scale: (lo, hi) => around(lo, hi, 4)},
		mains: {title: 'Tensão da rede', unit: 'V', low: true, scale: (lo, hi) => around(lo, hi, 10)},
		load: {title: 'Uso', unit: '%', scale: () => [0, 100]}
	};
	// Faixa dos valores com folga, em números inteiros e com o meio também inteiro.
	const around = (lo, hi, least) => {
		const from = Math.floor(lo - .5), size = Math.max(least, Math.ceil(hi + .5) - from);
		return [from, from + size + size % 2];
	};
	const RANGES = {1: {label: '1 h', title: 'Última hora'}, 6: {label: '6 h', title: 'Últimas 6 horas'}, 24: {label: '24 h', title: 'Últimas 24 horas'}, 168: {label: '7 dias', title: 'Últimos 7 dias'}, 720: {label: '30 dias', title: 'Últimos 30 dias'}};

	const dbm = (value) => `${value.toFixed(1).replace('-0.0', '0.0')} dBm`;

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
	const roundTop = (value, least = 1000) => {
		const base = 10 ** Math.floor(Math.log10(Math.max(value, least)));
		return [1, 2, 4, 6, 8, 10].find((n) => n * base >= value) * base;
	};
	// Curva que passa por todos os pontos sem inventar pico: entre dois valores ela nunca sai da faixa deles.
	const smooth = (p) => {
		const n = p.length, slope = [], turn = [];
		for (let i = 0; i < n - 1; i++) slope.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0] || 1));
		for (let i = 0; i < n; i++) {
			const a = slope[i - 1] ?? slope[0], b = slope[i] ?? slope[n - 2];
			turn.push(a * b <= 0 ? 0 : 2 * a * b / (a + b));
		}
		return p.slice(1).reduce((path, [x, y], i) => {
			const [x0, y0] = p[i], third = (x - x0) / 3;
			return `${path}C${[x0 + third, y0 + turn[i] * third, x - third, y - turn[i + 1] * third, x, y].map((v) => v.toFixed(1)).join(',')}`;
		}, p[0].map((v) => v.toFixed(1)).join(','));
	};
	const clock = (time, options) => new Date(time * 1000).toLocaleString('pt-BR', options);

	let count = 0; // cada gráfico tem o próprio degradê: com o mesmo nome, um escondido apagaria o do outro

	class TrafficChart {
		static RANGES = RANGES;
		static bps = bps;

		/* ranges: false deixa a escolha do período para quem usa, com setHours().
		   rich: desenho do painel do rack, com os valores do eixo ao lado, linha suave e só as séries que existem. "top" e "body" podem ir para lugares separados. */
		constructor(load, {height = 158, ranges = true, rich = false} = {}) {
			this.rich = rich;
			this.gutter = rich ? 62 : 0;
			this.id = ++count;
			this.load = load;
			this.hours = 6;
			this.w = 336;
			this.h = height;
			try { if (RANGES[localStorage.getItem('bbmap.range')]) this.hours = +localStorage.getItem('bbmap.range'); } catch (e) { /* sem armazenamento */ }
			this.tiles = {};
			const tiles = html('div', 'bb-flow-tiles', ...['in', 'out'].map((role) => {
				const now = html('b', '', '–'), more = html('small', ''), name = html('em', '');
				this.tiles[role] = {now, more, name};
				return this.tiles[role].box = html('div', 'bb-flow-' + role, html('span', '', html('i', ''), name), now, more);
			}));
			this.top = tiles;
			this.svg = svg('svg', {viewBox: `0 0 ${this.w} ${this.h}`, role: 'img', tabindex: 0});
			this.tip = html('div', 'bb-flow-tip');
			this.tip.hidden = true;
			this.note = html('div', 'bb-flow-note bb-muted');
			const choice = ranges ? BbUi.choices({label: 'Período do gráfico', kind: 'segments', options: RANGES, value: String(this.hours), onchange: (hours) => this.setHours(hours)}) : '';
			this.node = html('div', 'bb-flow', tiles, this.body = html('div', 'bb-flow-plot', this.plot = html('div', '', this.svg), this.tip, this.note), choice);
			new ResizeObserver(([{contentRect}]) => this.resize(Math.round(contentRect.width))).observe(this.plot);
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
				this.point(this.x(this.times[Math.max(0, Math.min(this.times.length - 1, at))]) / this.w);
			});
			this.at = null;
		}

		setHours(hours) {
			this.hours = +hours;
			try { localStorage.setItem('bbmap.range', hours); } catch (e) { /* sem armazenamento */ }
			this.refresh(true);
		}

		/* Desenha no tamanho real do painel: as letras não esticam junto. */
		resize(width) {
			if (!width || width === this.w) return;
			this.w = width;
			this.svg.setAttribute('viewBox', `0 0 ${this.w} ${this.h}`);
			if (this.data) this.draw(this.note.textContent);
		}

		/* Mostra a porta. Chamado de novo a cada atualização do estado, sem piscar. normal: potência RX de referência. */
		show(kind, ids, now, normal = null) {
			const key = `${kind}/${ids.in || ''}/${ids.out || ''}/${normal}`, changed = key !== this.key;
			this.kind = kind;
			this.series = this.rich ? KINDS[kind].filter(([role]) => ids[role]) : KINDS[kind];
			if (this.rich) for (const [role, {box}] of Object.entries(this.tiles)) box.hidden = !ids[role];
			this.normal = normal;
			this.key = key;
			this.ids = ids;
			for (const [role, name] of this.series) {
				this.tiles[role].name.textContent = name;
				const [, value, unit] = this.rich && /^(\S+) (\S+)$/.exec(now[role] || '') || [null, now[role] || '–'];
				this.tiles[role].now.replaceChildren(value, ...unit ? [html('span', 'bb-unit', ' ' + unit)] : []);
			}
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
				// O sentido da corrente está na situação da bateria: aqui vai só o tamanho.
				if (this.kind === 'amps') data.in = data.in.map(([time, ...values]) => { const [mean, ...ends] = values.map(Math.abs); return [time, mean, Math.max(...ends), Math.min(...ends)]; });
				this.data = data;
				this.draw(data.in.length || data.out.length ? '' : 'Sem histórico neste período.');
			}
			catch (e) {
				// Um erro passageiro não apaga o gráfico que já está na tela.
				if (turn === this.turn && !this.data) this.draw(e.message);
			}
		}

		/* Como escrever um valor deste gráfico. */
		format() {
			const read = READS[this.kind];
			return read ? (value) => `${value.toLocaleString('pt-BR', {maximumFractionDigits: 1})} ${read.unit}` : this.kind === 'light' ? dbm : bps;
		}

		x(time) { return (time - this.data.from) / (this.data.to - this.data.from) * (this.w - this.gutter) + this.gutter; }
		y(role, value) {
			const {lo, hi, top, height} = this.scales[role];
			return top + height * (1 - (value - lo) / (hi - lo));
		}

		/* Tráfego divide a mesma escala, a partir do zero. Potência tem uma faixa para cada: RX e TX ficam longe demais uma da outra. */
		measure(data) {
			if (this.kind === 'traffic') {
				const hi = roundTop(Math.max(...this.series.flatMap(([role]) => data[role].map((p) => p[1])), 0));
				const scale = {lo: 0, hi, top: TOP, height: this.h - TOP - BOTTOM, marks: [0, hi / 2, hi]};
				this.scales = {in: scale, out: scale};
				return;
			}
			if (READS[this.kind]) {
				const values = this.series.flatMap(([role]) => data[role].map((p) => p[1])), [lo, hi] = READS[this.kind].scale(Math.min(...values), Math.max(...values));
				const scale = {lo, hi, top: TOP, height: this.h - TOP - BOTTOM, marks: [lo, (lo + hi) / 2, hi]};
				this.scales = {in: scale, out: scale};
				return;
			}
			this.scales = {};
			const shown = this.series.filter(([role]) => data[role].length), gap = 20;
			shown.forEach(([role], i) => {
				const values = data[role].map((p) => p[1]);
				if (role === 'in' && this.normal !== null) values.push(this.normal);
				let lo = Math.floor(Math.min(...values) - .3), hi = Math.ceil(Math.max(...values) + .3);
				if (hi - lo < 3) { lo--; hi = Math.max(hi, lo + 3); }
				const height = (this.h - TOP - BOTTOM - gap * (shown.length - 1)) / shown.length;
				this.scales[role] = {lo, hi, top: TOP + i * (height + gap), height, marks: [lo, hi]};
			});
		}

		nearest(at) {
			const part = (at * this.w - this.gutter) / (this.w - this.gutter), time = this.data.from + part * (this.data.to - this.data.from);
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
			for (const [role] of this.series) this.tiles[role].more.textContent = this.rich ? '\u00a0' : '\u00a0\n\u00a0';
			if (note) { this.svg.setAttribute('aria-label', note); this.point(null); return; }
			const {data} = this, light = this.kind === 'light', read = READS[this.kind], low = light || read?.low, format_ = this.format();
			this.measure(data);
			const scales = new Set(Object.values(this.scales));
			this.times = [...new Set(this.series.flatMap(([role]) => data[role].map((p) => p[0])))].sort((a, b) => a - b);

			const defs = svg('defs');
			this.svg.append(defs);
			const level = (scale, value) => scale.top + scale.height * (1 - (value - scale.lo) / (scale.hi - scale.lo));
			for (const scale of scales) for (const value of scale.marks) {
				this.svg.append(svg('line', {class: 'bb-flow-grid', x1: this.gutter, x2: this.w, y1: level(scale, value), y2: level(scale, value)}));
			}
			const said = [];
			for (const [role, , name] of this.series) {
				const points = data[role];
				if (!points.length) continue;
				const floor = this.y(role, this.scales[role].lo);
				defs.append(svg('linearGradient', {id: `bb-flow-${this.id}-${role}`, class: 'bb-flow-' + role, x1: 0, x2: 0, y1: 0, y2: 1},
					svg('stop', {offset: 0, 'stop-opacity': .5}), svg('stop', {offset: 1, 'stop-opacity': .03})));
				// Medida no desenho, e não na linha: numa linha reta o degradê pela linha não aparece.
				if (this.rich) defs.append(svg('linearGradient', {id: `bb-flow-${this.id}-${role}-line`, class: 'bb-flow-' + role, gradientUnits: 'userSpaceOnUse', x1: this.gutter, x2: this.w, y1: 0, y2: 0}, svg('stop', {class: 'bb-flow-far', offset: 0}), svg('stop', {offset: 1})));
				const group = svg('g', {class: 'bb-flow-' + role});
				for (const piece of this.pieces(points)) {
					const line = this.rich ? smooth(piece.map((p) => [this.x(p[0]), this.y(role, p[1])])) : piece.map((p) => `${this.x(p[0]).toFixed(1)},${this.y(role, p[1]).toFixed(1)}`).join('L');
					if (piece.length === 1) { group.append(svg('circle', {cx: this.x(piece[0][0]), cy: this.y(role, piece[0][1]), r: 2})); continue; }
					const end = piece[piece.length - 1];
					group.append(svg('path', {class: 'bb-flow-area', fill: `url(#bb-flow-${this.id}-${role})`, d: `M${line}L${this.x(end[0]).toFixed(1)},${floor}L${this.x(piece[0][0]).toFixed(1)},${floor}Z`}),
						svg('path', {class: 'bb-flow-line', d: 'M' + line, ...this.rich && {style: `stroke:url(#bb-flow-${this.id}-${role}-line)`}}));
				}
				if (this.rich) {
					const [time, value] = points[points.length - 1], at = {cx: this.x(time), cy: this.y(role, value)};
					group.append(svg('circle', {...at, r: 8, opacity: .25}), svg('circle', {...at, r: 3.5}));
				}
				this.svg.append(group);
				const mean = points.reduce((sum, p) => sum + p[1], 0) / points.length, peak = low ? Math.min(...points.map((p) => p[3])) : Math.max(...points.map((p) => p[2])), edge = low ? 'mínimo' : 'pico';
				this.tiles[role].more.textContent = `média ${format_(mean)}${this.rich ? ' · ' : '\n'}${edge} ${format_(peak)}`;
				said.push(`${name}: média ${format_(mean)}, ${edge} ${format_(peak)}`);
			}
			if (light && this.normal !== null && this.scales.in) {
				const y = this.y('in', this.normal);
				this.svg.append(svg('line', {class: 'bb-flow-normal', x1: this.gutter, x2: this.w, y1: y, y2: y}),
					svg('text', {class: 'bb-flow-axis', x: this.w, y: y - 3, 'text-anchor': 'end'}, 'normal ' + dbm(this.normal)));
			}
			for (const [role, , name] of this.series) {
				const scale = this.scales[role];
				if (!scale || (!light && role !== this.series[0][0])) continue;
				if (this.rich) {
					for (const value of scale.marks) this.svg.append(svg('text', {class: 'bb-flow-axis', x: this.gutter - 10, y: this.y(role, value) + 4, 'text-anchor': 'end'}, light ? `${value} dBm` : read ? format_(value) : value ? bps(value) : '0'));
					continue;
				}
				for (const value of light ? scale.marks : scale.marks.slice(1)) {
					this.svg.append(svg('text', {class: 'bb-flow-axis', x: 0, y: this.y(role, value) - 3}, light ? `${value === scale.hi ? name + ' ' : ''}${value} dBm` : bps(value)));
				}
			}
			const format = this.hours > 24 ? {day: '2-digit', month: '2-digit'} : {hour: '2-digit', minute: '2-digit'};
			[0, 1 / 3, 2 / 3, 1].forEach((part, i) => this.svg.append(svg('text', {class: 'bb-flow-axis', x: this.gutter + part * (this.w - this.gutter), y: this.h - 5,
				'text-anchor': ['start', 'middle', 'middle', 'end'][i]}, clock(data.from + part * (data.to - data.from), format))));
			this.svg.setAttribute('aria-label', `${light ? 'Potência óptica' : read ? read.title : 'Tráfego'}, ${RANGES[this.hours].title.toLowerCase()}. ${said.join('. ')}`);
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
			this.mark.append(svg('line', {class: 'bb-flow-cross', x1: x, x2: x, y1: TOP, y2: this.h - BOTTOM}));
			const rows = [];
			// Entrada e saída podem ser coletadas com alguns segundos de diferença.
			const near = (this.data.to - this.data.from) / 60;
			for (const [role, , name] of this.series) {
				const p = this.data[role].reduce((best, q) => !best || Math.abs(q[0] - time) < Math.abs(best[0] - time) ? q : best, null);
				if (!p || Math.abs(p[0] - time) > near) continue;
				this.mark.append(svg('circle', {class: 'bb-flow-dot bb-flow-' + role, cx: x, cy: this.y(role, p[1]), r: 4}));
				rows.push(html('div', 'bb-flow-' + role, html('i', ''), html('span', '', name), html('b', '', this.format()(p[1]))));
			}
			this.tip.replaceChildren(html('div', 'bb-muted', clock(time, {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'})), ...rows);
			const left = x / this.w * 100;
			this.tip.style.left = left > 50 ? 'auto' : `calc(${left}% + 10px)`;
			this.tip.style.right = left > 50 ? `calc(${100 - left}% + 10px)` : 'auto';
		}
	}

	/* Miniatura do tráfego para o cartão: só o desenho, sem eixo. Falha na coleta aparece como espaço vazio. */
	/* tight: a escala é a faixa dos valores, e não a partir do zero (temperatura). */
	const spark = (node, points, from, to, tight = false) => {
		const all = points.map((p) => p[1]), low = tight ? Math.min(...all) - 1 : 0;
		const width = 120, height = 30, top = tight ? Math.max(...all, low + 4) : Math.max(...all, 1);
		const steps = points.slice(1).map((p, i) => p[0] - points[i][0]).sort((a, b) => a - b);
		const gap = 3 * (steps[steps.length >> 1] || 0), pieces = [];
		points.forEach((p, i) => { i && p[0] - points[i - 1][0] <= gap ? pieces[pieces.length - 1].push(p) : pieces.push([p]); });
		const x = (p) => ((p[0] - from) / (to - from) * width).toFixed(1), y = (p) => (height - 1 - (p[1] - low) / (top - low) * (height - 4)).toFixed(1);
		node.replaceChildren(...pieces.filter((piece) => piece.length > 1).flatMap((piece) => {
			const line = 'M' + piece.map((p) => `${x(p)},${y(p)}`).join('L');
			return [svg('path', {class: 'bb-spark-area', d: `${line}L${x(piece[piece.length - 1])},${height}L${x(piece[0])},${height}Z`}), svg('path', {class: 'bb-spark-line', d: line})];
		}));
	};
	const sparkNode = () => svg('svg', {class: 'bb-spark', viewBox: '0 0 120 30', preserveAspectRatio: 'none', 'aria-hidden': 'true'});

	window.BbSpark = {node: sparkNode, draw: spark};
	window.TrafficChart = TrafficChart;
})();
